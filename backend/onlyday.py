"""Onlyday keeps one live plan per account. Closed days are immutable snapshots."""
from copy import deepcopy
from datetime import date, datetime, time, timedelta, timezone
from uuid import uuid4
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
from typing import Literal

from fastapi import HTTPException
from pydantic import BaseModel, Field, model_validator
import weekly

ONE_DAY = timedelta(days=1)


def require(condition, message):
    if not condition:
        raise HTTPException(409, message)


class Settings(BaseModel):
    zone: str = "America/Lima"
    start: time = time(5)
    end: time = time(8)
    reminders: list[int] = Field(default=[30], max_length=8)

    @model_validator(mode="after")
    def validate_window(self):
        try:
            ZoneInfo(self.zone)
        except (ZoneInfoNotFoundError, ValueError):
            raise ValueError("Выберите часовой пояс")
        if self.start >= self.end or self.start.tzinfo or self.end.tzinfo:
            raise ValueError("Начало должно быть раньше окончания")
        if any(t.second or t.microsecond for t in (self.start, self.end)):
            raise ValueError("Укажите время с точностью до минуты")
        if any(n < 1 or n > 720 for n in self.reminders):
            raise ValueError("Напоминания — от 1 до 720 минут")
        self.reminders = sorted(set(self.reminders), reverse=True)
        return self


class Decision(BaseModel):
    id: str | None = None
    name: str = Field(min_length=1, max_length=1000)
    folder: str = ""
    local_sphere: str = ""
    sphere: str = ""
    priority: Literal[1, 2, 3] | None = None
    weight: bool = False
    weekly_quota: int = Field(default=0, ge=0, le=7, strict=True)
    weekdays: list[int] = Field(default_factory=lambda: list(range(7)), max_length=7)

    @model_validator(mode="after")
    def validate_decision(self):
        self.name = self.name.strip()
        require(self.name and all(0 <= d <= 6 for d in self.weekdays), "Проверьте название и расписание")
        require(not self.sphere or self.priority, "Укажите приоритет для синхронизации")
        require(not self.weekly_quota or self.local_sphere or self.sphere, "Выберите сферу для недельной нормы")
        return self


class Action(BaseModel):
    revision: int
    action: Literal["start", "confirm", "add", "mark", "refuse", "pause", "resume",
                    "save", "archive", "folder", "rename", "removeFolder", "order", "settings",
                    "sphere", "editSphere", "removeSphere"]
    ids: list[str] = Field(default_factory=list, max_length=1000)
    day: date | None = None
    until: date | None = None
    name: str = Field(default="", max_length=80)
    target: str = ""
    tracker_id: str = ""
    done: bool = True
    decision: Decision | None = None
    settings: Settings | None = None


def empty(uid, days=0, circles=0, trial=0):
    return {"_id": uid, "revision": 0, "settings": Settings().model_dump(mode="json"),
            "days": days, "circles": circles, "trial": trial, "catalog": [], "folders": [], "spheres": [],
            "current": None, "pending": [], "sent": [], "events": [], "weekly_plans": []}


def local_now(state, now):
    return now.astimezone(ZoneInfo(state["settings"]["zone"]))


def window(state, key):
    return time.fromisoformat(state["settings"][key])


def active(item, day):
    return not item.get("archived") and (not item.get("until") or item["until"] < day.isoformat())


def planned(state, day):
    return [item["id"] for item in state["catalog"] if active(item, day) and day.weekday() in item["weekdays"]]


def new_day(day):
    return {"date": day.isoformat(), "mode": "waiting", "items": [], "paused": [], "spent": 0}


def charge(state, day, cost):
    if not cost or day.get("reset") or day["date"] <= state.get("trial_end", ""):
        return
    limit = 1 + state["days"] // 100
    if cost > state["circles"] or day["spent"] + cost > limit:
        state["days"] = state["circles"] = 0
        day["reset"] = True
        state["events"].append(f"{day['date']} · Серия обнулена. Пропусков: {cost}.")
    else:
        state["circles"] -= cost
        day["spent"] += cost
        state["events"].append(f"{day['date']} · Списано кругов: {cost}. Осталось: {state['circles']}.")


def close_day(state):
    day = state["current"]
    items = day["items"]
    missed = sum(item["status"] != "done" for item in items)
    for item in items:
        if item["status"] == "open":
            item["status"] = "missed"
    perfect = bool(items) and not missed and day["mode"] in ("manual", "auto")
    day["earned"] = perfect and any(item["weight"] for item in items)
    if day["earned"]:
        state["days"] += 1
        if state["days"] % 10 == 0:
            state["circles"] += 1
    charge(state, day, missed - sum(item["status"] == "refused" for item in items))
    day["earned_circle"] = day["earned"] and state["days"] % 10 == 0
    day["days"] = state["days"]
    day["circles"] = state["circles"]
    state["pending"].append(day)
    return perfect or day["mode"] == "rest"


def closing_preview(state):
    """Simulate the real settlement without modifying the active day or sending alerts."""
    preview = {key: state[key] for key in ("days", "circles")}
    preview.update(current=deepcopy(state["current"]), trial_end=state.get("trial_end", ""),
                   pending=[], events=[])
    close_day(preview)
    day = preview["current"]
    return {**day, "additional_spend": day["spent"] - state["current"]["spent"]}


def take(state, ids):
    day = state["current"]
    already = {item["id"] for item in day["items"]}
    catalog = {item["id"]: item for item in state["catalog"] if not item.get("archived")}
    require(set(ids) <= catalog.keys(), "Решение больше недоступно")
    links = {s["id"]: s["tracker_id"] for s in state.get("spheres", [])}
    for key in ids:
        if key not in already:
            item = catalog[key]
            local = item.get("local_sphere", "")
            tracker = links.get(local, item.get("sphere", "")) if item["priority"] else ""
            day["items"].append({
                "id": key, "name": item["name"], "weight": item["weight"], "priority": item["priority"],
                "local_sphere": local, "sphere": tracker, "status": "open",
            })
            already.add(key)


def advance(state, now):
    """The cutoff closes the previous day and resolves the new plan, even without a login."""
    today = now.date()
    current = state["current"]
    if not current:
        return
    while True:
        day = date.fromisoformat(current["date"])
        next_day = day + ONE_DAY
        if next_day > today or (next_day == today and now.time() < window(state, "end")):
            return
        success = close_day(state)
        current = state["current"] = new_day(next_day)
        ids = planned(state, next_day)
        if not ids:
            current["mode"] = "rest"
            current["paused"] = [i["id"] for i in state["catalog"] if not active(i, next_day) and not i.get("archived")]
        elif success:
            current["mode"] = "auto"
            take(state, ids)
        else:
            current["mode"] = "missed"
            charge(state, current, 1)


def reorder(items, ids):
    by_id = {item["id"]: item for item in items}
    require(len(ids) == len(items) and set(ids) == set(by_id), "Список изменился, обновите страницу")
    items[:] = [by_id[key] for key in ids]


def apply(state, action, now, spheres):
    today = now.date()
    day = state["current"]
    kind = action.action
    catalog = state["catalog"]
    by_id = {item["id"]: item for item in catalog}
    ids = action.ids
    local_spheres = state.setdefault("spheres", [])
    if kind in ("sphere", "editSphere", "removeSphere"):
        name = action.name.strip()
        selected = next((s for s in local_spheres if s["id"] == action.target), None)
        if kind == "removeSphere":
            require(selected, "Сфера недоступна")
            require(not any(i.get("local_sphere") == action.target for i in catalog),
                    "Сначала перенесите решения в другую сферу или уберите привязку")
            local_spheres.remove(selected)
            return
        require(name, "Введите название сферы")
        require(not action.tracker_id or action.tracker_id in spheres, "Сфера Pro Трекинга недоступна")
        require(not any(s["name"].casefold() == name.casefold() and s != selected for s in local_spheres),
                "Такая сфера уже есть")
        if kind == "sphere":
            selected = {"id": str(uuid4())}
            local_spheres.append(selected)
        require(selected, "Сфера недоступна")
        if action.tracker_id:
            require(not any(i.get("local_sphere") == selected["id"] and i.get("weekly_quota")
                            and i.get("priority") not in (1, 2) for i in catalog),
                    "Для недельных норм в Pro Трекинге выберите приоритет 1 или 2")
        selected.update(name=name, tracker_id=action.tracker_id)
        weekly.record_plan_change(state, today)
        return
    if kind == "settings":
        require(action.settings, "Заполните настройки")
        adjusted = now.astimezone(ZoneInfo(action.settings.zone))
        require(not day or adjusted.date().isoformat() >= day["date"], "Новый часовой пояс возвращает уже закрытый день")
        state["settings"] = action.settings.model_dump(mode="json")
        return
    if kind == "start":
        require(not day and any(not i.get("archived") for i in catalog), "Сначала добавьте решения")
        state["current"] = new_day(today)
        first = today + ONE_DAY if now.time() >= window(state, "end") else today
        state["trial_end"] = (first + timedelta(days=state["trial"] - 1)).isoformat()
        if now.time() >= window(state, "end"):
            state["current"]["mode"] = "rest"
            state["current"]["initial"] = True
        return
    if kind == "save":
        data = action.decision
        require(data, "Заполните решение")
        require(not data.local_sphere or data.local_sphere in {s["id"] for s in local_spheres},
                "Выберите сферу Pro Привычки")
        require(not data.sphere or data.sphere in spheres, "Выберите свою сферу")
        linked = data.sphere or next((s["tracker_id"] for s in local_spheres
                                      if s["id"] == data.local_sphere), "")
        require(not (data.weekly_quota and linked and data.priority not in (1, 2)),
                "Для недельных норм в Pro Трекинге выберите приоритет 1 или 2")
        if data.local_sphere:
            data.sphere = ""
        require(not data.folder or data.folder in {f["id"] for f in state["folders"]}, "Папка недоступна")
        if data.id:
            require(data.id in by_id, "Решение удалено")
            if "weekly_quota" not in data.model_fields_set:
                data.weekly_quota = by_id[data.id].get("weekly_quota", 0)
                require(not data.weekly_quota or data.local_sphere or data.sphere, "Выберите сферу для недельной нормы")
                require(not (data.weekly_quota and linked and data.priority not in (1, 2)),
                        "Для недельных норм в Pro Трекинге выберите приоритет 1 или 2")
            by_id[data.id].update(data.model_dump())
        else:
            catalog.append({**data.model_dump(), "id": str(uuid4())})
        weekly.record_plan_change(state, today)
        return
    if kind in ("folder", "rename", "removeFolder"):
        name = action.name.strip()
        folders = state["folders"]
        if kind == "folder":
            require(name, "Введите название папки")
            require(not any(f["name"].casefold() == name.casefold() for f in folders), "Такая папка уже есть")
            folders.append({"id": str(uuid4()), "name": name})
        else:
            folder = next((f for f in folders if f["id"] == action.target), None)
            require(folder, "Папка недоступна")
            if kind == "rename":
                require(name, "Введите название папки")
                require(not any(f["name"].casefold() == name.casefold() and f != folder for f in folders),
                        "Такая папка уже есть")
                folder["name"] = name
            else:
                folders.remove(folder)
                for item in catalog:
                    if item["folder"] == action.target:
                        item["folder"] = ""
        return
    if kind in ("pause", "resume", "archive"):
        require(ids and set(ids) <= by_id.keys(), "Выберите решения")
        require(kind != "pause" or action.until and action.until >= today, "Укажите дату паузы")
        for key in ids:
            if kind == "archive":
                by_id[key]["archived"] = not by_id[key].get("archived", False)
            else:
                by_id[key]["until"] = action.until.isoformat() if kind == "pause" else None
        if kind == "archive":
            weekly.record_plan_change(state, today)
        return
    if kind == "order" and action.target == "catalog":
        reorder(catalog, ids)
        return
    require(day, "Сначала начните учёт")
    if kind == "confirm":
        require(action.day == today and window(state, "start") <= now.time() < window(state, "end"),
                "ЗВС доступна только в выбранное время")
        require(day["date"] < today.isoformat() or day["mode"] == "waiting", "ЗВС уже проведена")
        if day["date"] < today.isoformat():
            close_day(state)
            state["current"] = new_day(today)
        plan = state["current"]
        plan["paused"] = [i["id"] for i in catalog if not i.get("archived") and i["id"] not in ids
                          and (not active(i, today) or today.weekday() in i["weekdays"])]
        plan["mode"] = "manual" if ids else "rest"
        take(state, ids)
        return
    require(action.day and action.day.isoformat() == day["date"], "День уже закрыт")
    if kind == "add":
        require(day["date"] == today.isoformat() and day["mode"] != "waiting", "Сначала проведите ЗВС")
        take(state, ids)
        day["paused"] = [key for key in day["paused"] if key not in ids]
        if day["mode"] == "rest":
            day["mode"] = "late" if day.get("initial") else "manual"
    elif kind == "order":
        reorder(day["items"], ids)
    elif kind in ("mark", "refuse"):
        item = next((i for i in day["items"] if i["id"] == action.target), None)
        require(item and item["status"] != "refused", "Решение уже закрыто")
        if kind == "refuse":
            require(item["status"] == "open", "Сначала снимите отметку")
            item["status"] = "refused"
            charge(state, day, 1)
        else:
            item["status"] = "done" if action.done else "open"



def reminders(state, now):
    current = state["current"]
    if not current or not planned(state, now.date()):
        return []
    today = now.date().isoformat()
    if current["date"] == today and current["mode"] != "waiting":
        return []
    end = datetime.combine(now.date(), window(state, "end"), now.tzinfo)
    left = (end - now).total_seconds()
    return [n for n in state["settings"]["reminders"] if 0 < left <= n * 60 and
            left > n * 60 - 60 and f"{today}:{n}" not in state["sent"]]


async def flush(db, state):
    """Retryable archive writes, with a stable account/day key."""
    if not state["pending"]:
        return
    for day in state["pending"]:
        await db.onlyday_history.update_one(
            {"_id": state["_id"] + ":" + day["date"]},
            {"$setOnInsert": {**day, "user_id": state["_id"]}}, upsert=True)
    await db.onlyday.update_one({"_id": state["_id"], "revision": state["revision"]},
                                {"$set": {"pending": []}})
    state["pending"] = []


async def process(db, uid, action=None, notify=None, instant=None):
    for _ in range(5):
        state = await db.onlyday.find_one({"_id": uid})
        if not state:
            await db.onlyday.update_one({"_id": uid}, {"$setOnInsert": empty(uid)}, upsert=True)
            continue
        await flush(db, state)
        now = local_now(state, instant or datetime.now(timezone.utc))
        if action:
            require(action.revision == state["revision"], "Данные изменились. Обновите список")
        old = state["revision"]
        advance(state, now)
        if action:
            spheres = await db.spheres.find({"user_id": uid, "workspace": "life"}, {"_id": 0, "id": 1}).to_list(1000)
            apply(state, action, now, {s["id"] for s in spheres})
            now = local_now(state, now)
            advance(state, now)
        alerts = reminders(state, now) if notify else []
        for minutes in alerts:
            state["sent"].append(f"{now.date()}:{minutes}")
        if action or state["pending"] or alerts or state["events"]:
            state["revision"] += 1
            state["sent"] = state["sent"][-16:]
            messages = state["events"]
            if notify:
                state["events"] = []
            updated = await db.onlyday.replace_one({"_id": uid, "revision": old}, state)
            if not updated.matched_count:
                continue
            await flush(db, state)
            if notify:
                for message in messages:
                    await notify(message)
                for minutes in alerts:
                    await notify(f"Pro Привычки · До окончания ЗВС {minutes} мин. Завершите вчерашний день и выберите решения.")
        return state, now
    raise HTTPException(409, "Параллельное изменение. Повторите попытку")


async def view(db, uid, action=None):
    state, now = await process(db, uid, action)
    today = now.date()
    current = state["current"]
    preview = closing_preview(state) if current and current["date"] < today.isoformat() else None
    history = await db.onlyday_history.find({"user_id": uid}, {"_id": 0, "user_id": 0}).sort("date", -1).to_list(None)
    spheres = await db.spheres.find({"user_id": uid, "workspace": "life"}, {"_id": 0, "name": 1, "id": 1}).sort("order").to_list(1000)
    return {**{k: state[k] for k in ("revision", "settings", "days", "circles", "catalog", "folders", "current", "trial")},
            "closing_preview": preview, "history": history,
            "weekly": weekly.weekly_view(state, weekly.merged_days(history, state), today), "spheres": state.get("spheres", []), "tracker_spheres": spheres,
            "today": today.isoformat(),
            "now": now.isoformat(), "trial_end": state.get("trial_end"),
            "limit": 1 + state["days"] // 100, "planned": planned(state, today),
            "waiting": bool(current and (current["date"] < today.isoformat() or current["mode"] == "waiting")),
            "can_confirm": window(state, "start") <= now.time() < window(state, "end")}


async def enrich(db, uid, indicators):
    """The manual counter stays in Mongo. Derive the automatic component from completed snapshots."""
    linked = [i for i in indicators if i.get("decision_priorities")]
    if not linked:
        return indicators
    state = await db.onlyday.find_one({"_id": uid}, {"current": 1, "pending": 1, "settings": 1, "weekly_plans": 1})
    if not state:
        return indicators
    today = local_now(state, datetime.now(timezone.utc)).date()
    def period_start(ind):
        if ind.get("start_date"):
            return date.fromisoformat(ind["start_date"])
        period = ind.get("goal_period")
        if period == "week":
            return today - timedelta(days=today.weekday())
        if period == "month":
            return today.replace(day=1)
        if period == "quarter":
            return date(today.year, (today.month - 1) // 3 * 3 + 1, 1)
        if period == "custom" and ind.get("goal_period_days"):
            first = date(today.year, 1, 1)
            return today - timedelta(days=(today - first).days % ind["goal_period_days"])
        return date(today.year, 1, 1)

    dates = {i["id"]: period_start(i) for i in linked}
    # Include ISO boundary dates (e.g. December 29–31 can belong to next year).
    earliest = (min(dates.values()) - timedelta(days=7)).isoformat()
    history = await db.onlyday_history.find({"user_id": uid, "date": {"$gte": earliest}},
                                            {"_id": 0, "items": 1, "date": 1}).to_list(None)
    days = weekly.merged_days(history, state)
    for ind in linked:
        start = dates[ind["id"]]
        period = ind.get("goal_period", "year")
        if period == "custom" and ind.get("goal_period_days"):
            end = start + timedelta(days=ind["goal_period_days"])
        elif period == "week":
            end = start + timedelta(days=7 - start.weekday())
        elif period in ("month", "quarter"):
            step = 3 if period == "quarter" else 1
            month = (start.month - 1) // step * step + step + 1
            end = date(start.year, month, 1) if month <= 12 else date(start.year + 1, 1, 1)
        else:
            end = date(start.year + 1, 1, 1)
        count = weekly.automatic_count(state, days, ind, start, end, today, annual=period == "year")
        ind["automatic_value"] = count
        ind["accumulated_value"] += count
    return indicators
