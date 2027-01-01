"""Versioned weekly targets. Daily commitments and their settlement stay independent."""
from datetime import date, timedelta
from copy import deepcopy

WEEK = timedelta(days=7)


def monday(day):
    return day - timedelta(days=day.weekday())


def week_iso_year(year):
    return monday(date(year, 1, 4))


def plan_from_catalog(state):
    spheres = {s["id"]: s for s in state.get("spheres", [])}
    groups = {}
    for item in state.get("catalog", []):
        quota = item.get("weekly_quota") or 0
        if not quota or item.get("archived"):
            continue
        local = spheres.get(item.get("local_sphere"), {})
        tracker = local.get("tracker_id", "") if local else item.get("sphere", "")
        # A linked group produces one category-1 result for the combined 1+2 indicator.
        # Unlinked habits can still have a quota but do not sync.
        key = "tracker:" + tracker if tracker else "local:" + (local.get("id") or "unassigned")
        group = groups.setdefault(key, {
            "id": key, "name": local.get("name") or ("Связанная сфера" if tracker else "Без сферы"),
            "tracker_id": tracker, "items": [],
        })
        group["items"].append({"id": item["id"], "name": item["name"], "quota": quota})
    for group in groups.values():
        group["items"].sort(key=lambda i: i["id"])
    return sorted(groups.values(), key=lambda g: g["id"])


def groups_for(state, week):
    versions = state.get("weekly_plans", [])
    key = week.isoformat()
    matches = [v for v in versions if v["from"] <= key]
    return max(matches, key=lambda v: v["from"])["groups"] if matches else []


def record_plan_change(state, today):
    """All edits take effect next Monday; never mutate the current or past plans."""
    effective = monday(today) + WEEK
    groups = plan_from_catalog(state)
    prior = groups_for(state, effective - WEEK)
    versions = state.setdefault("weekly_plans", [])
    versions[:] = [v for v in versions if v["from"] != effective.isoformat()]
    if groups != prior:
        versions.append({"from": effective.isoformat(), "groups": deepcopy(groups)})
        versions.sort(key=lambda v: v["from"])


def merged_days(history, state):
    days = {day["date"]: day for day in history}
    days.update({day["date"]: day for day in state.get("pending", [])})
    if state.get("current"):
        days[state["current"]["date"]] = state["current"]
    return days


def result_for_week(state, days, week, today):
    groups = groups_for(state, week)
    end = week + WEEK
    # The previous Sunday's plan can still be checked off during Monday's ZVS.
    # Its score is shown but remains provisional until that day is archived.
    current = state.get("current")
    closed = end <= today and not (current and current["date"] < end.isoformat())
    counts = {}
    tracked = False
    for offset in range(7):
        day = week + timedelta(days=offset)
        if day > today:
            break
        entry = days.get(day.isoformat())
        tracked = tracked or entry is not None
        items = (entry or {}).get("items", [])
        for item_id in {i["id"] for i in items if i["status"] == "done"}:
            counts[item_id] = counts.get(item_id, 0) + 1
    result = []
    for group in groups:
        rows = [{**row, "done": counts.get(row["id"], 0)} for row in group["items"]]
        met = all(row["done"] >= row["quota"] for row in rows)
        status = ("success" if met else "missed" if tracked else "untracked") if closed else ("met" if met else "pending")
        result.append({**group, "items": rows, "status": status})
    return {"start": week.isoformat(), "end": (end - timedelta(days=1)).isoformat(),
            "year": week.isocalendar().year, "number": week.isocalendar().week,
            "closed": closed, "groups": result}


def results(state, days, today, start=None):
    versions = state.get("weekly_plans", [])
    if not versions:
        return []
    first = date.fromisoformat(min(v["from"] for v in versions))
    if start:
        first = max(first, monday(start))
    weeks = []
    while first <= today:
        result = result_for_week(state, days, first, today)
        if result["groups"]:
            weeks.append(result)
        first += WEEK
    return weeks


def weekly_view(state, days, today):
    current_week = monday(today)
    all_weeks = results(state, days, today)
    year = today.year
    groups = {}
    for week in all_weeks:
        if week["year"] != year:
            continue
        for group in week["groups"]:
            item = groups.setdefault(group["id"], {"id": group["id"], "name": group["name"],
                                                      "success": 0, "configured": 0})
            item["name"] = group["name"]
            item["configured"] += group["status"] != "untracked"
            item["success"] += group["status"] == "success"
    next_week = current_week + WEEK
    next_plan = groups_for(state, next_week)
    current = result_for_week(state, days, current_week, today)
    return {"current": current, "history": [w for w in reversed(all_weeks) if w["start"] != current["start"]],
            "year": year, "year_weeks": (week_iso_year(year + 1) - week_iso_year(year)).days // 7,
            "annual": list(groups.values()), "next_start": next_week.isoformat(),
            "next_groups": next_plan if next_plan != groups_for(state, current_week) else None}


def automatic_count(state, days, ind, start, end, today, *, annual=False):
    """One success per linked scope/week; never two counts for the same quota item."""
    ordinary = 0
    for key, day in days.items():
        if not start.isoformat() <= key < end.isoformat():
            continue
        week = monday(date.fromisoformat(key))
        quota_ids = {item["id"] for g in groups_for(state, week) if g["tracker_id"] for item in g["items"]}
        ordinary += sum(1 for item in day["items"] if item["status"] == "done"
                        and item["id"] not in quota_ids
                        and item["sphere"] == ind["sphere_id"]
                        and item["priority"] in ind["decision_priorities"])
    if 1 not in ind["decision_priorities"]:
        return ordinary
    # ISO week year for yearly goals; first 1–3 January may belong to prior year.
    # Other periods (including explicit partial-year starts) credit by Sunday.
    iso_annual = annual and start == date(start.year, 1, 1) and end == date(end.year, 1, 1)
    first = week_iso_year(start.year) if iso_annual else start
    last = week_iso_year(end.year) if iso_annual else end
    credit_key = "start" if iso_annual else "end"
    successes = sum(1 for week in results(state, days, today, first)
                    if first.isoformat() <= week[credit_key] < last.isoformat()
                    for group in week["groups"]
                    if group["tracker_id"] == ind["sphere_id"] and group["status"] == "success")
    return ordinary + successes
