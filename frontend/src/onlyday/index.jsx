import React, { useEffect, useState, useRef, useCallback } from "react";
import { createRoot } from "react-dom/client";
import { Check, ChevronDown, ChevronUp, CircleCheck, Clock3, Dumbbell, Folder, ChartColumn, LifeBuoy, ListChecks, LogOut, Pause, Pencil, Plus, Settings } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { registerServiceWorker } from "@/lib/pwa";
import "@/index.css";
import "./onlyday.css";
import Analytics from "./Analytics";
import WeeklyProgress from "./WeeklyProgress";

const weekdays = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
const modes = { late: "Начало учёта после ЗВС", waiting: "Ожидает ЗВС", rest: "Пауза", manual: "ЗВС проведена", auto: "Автоматическая ЗВС", missed: "ЗВС пропущена" };
const outcomes = { done: "Выполнено", refused: "Отказ", missed: "Пропуск", open: "В процессе", paused: "Пауза" };
const tiers = [[600, "Архитектор жизни"], [350, "Вдохновляющий лидер"], [160, "Держатель великих решений"], [70, "Создатель побед"], [30, "Мастер своего дня"], [10, "Хранитель обещаний"], [1, "Испытатель силы слова"]];
const blank = { name: "", weight: false, folder: "", local_sphere: "", sphere: "", priority: null, weekly_quota: 0, weekdays: [0, 1, 2, 3, 4, 5, 6] };
const tokenKey = "onlyday:token";
const formatDate = (date) => date.split("-").reverse().join(".");
const shiftDate = (day, offset) => {
  const date = new Date(day + "T12:00:00Z");
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
};
const clock = (time) => time.slice(0, 5);
const folderName = (data, id) => data.folders.find(f => f.id === id)?.name || "Без папки";
const trackerName = (data, id) => data.tracker_spheres.find(s => s.id === id)?.name;
const localSphere = (data, id) => data.spheres.find(s => s.id === id);

async function request(path, body) {
  const response = await fetch("/api/" + path, {
    method: body ? "POST" : "GET",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + localStorage.getItem(tokenKey) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  const result = await response.json();
  if (!response.ok) {
    if (response.status === 401 && path === "onlyday") localStorage.removeItem(tokenKey);
    throw new Error(typeof result.detail === "string" ? result.detail : "Проверьте введённые данные");
  }
  return result;
}

function Login({ login, error, busy }) {
  return <main className="login">
    <form className="panel space-y-4" onSubmit={event => {
      event.preventDefault();
      login(Object.fromEntries(new FormData(event.currentTarget)));
    }}>
      <img src="/onlyday-192.png" alt="" className="rounded-2xl w-14" />
      <h1>Pro Привычки</h1>
      <p className="muted">Войдите с логином и паролем Pro Трекинга</p>
      <label>Логин<Input required name="username" autoComplete="username" /></label>
      <label>Пароль<Input required name="password" type="password" autoComplete="current-password" /></label>
      {error && <p role="alert">{error}</p>}
      <Button className="w-full" disabled={busy}>Войти</Button>
    </form>
  </main>;
}

function Order({ items, item, move }) {
  const index = items.findIndex(i => i.id === item.id);
  const change = delta => {
    const ids = items.map(i => i.id);
    [ids[index], ids[index + delta]] = [ids[index + delta], ids[index]];
    move(ids);
  };
  return <div className="flex">
    <Button variant="ghost" size="icon" aria-label="Выше" disabled={index === 0} onClick={() => change(-1)}><ChevronUp /></Button>
    <Button variant="ghost" size="icon" aria-label="Ниже" disabled={index === items.length - 1} onClick={() => change(1)}><ChevronDown /></Button>
  </div>;
}

function Details({ item, data }) {
  return <span className="flex items-center flex-wrap gap-2 text-xs text-slate-500">
    {item.weight && <span className="inline-flex items-center gap-1 text-blue-700"><Dumbbell size={14} />Гантеля</span>}
    {item.local_sphere && <span>{localSphere(data, item.local_sphere)?.name}</span>}
    {item.priority && <span>№{item.priority}</span>}
    {!!item.weekly_quota && <span className="text-blue-700">{item.weekly_quota} × в неделю</span>}
    {item.priority && (item.sphere || (!item.status && localSphere(data, item.local_sphere)?.tracker_id)) &&
      <span className="text-blue-700">Pro Трекинг</span>}
    {item.until >= data.today && <span className="text-amber-700">Пауза по {formatDate(item.until)}</span>}
  </span>;
}

function Day({ data, run, open, setTab }) {
  const day = data.current;
  const done = day?.items.filter(i => i.status === "done").length || 0;
  const total = day?.items.length || 0;
  const hours = clock(data.settings.start) + "–" + clock(data.settings.end);
  const previous = day && day.date < data.today;
  const elapsed = day && !data.waiting;
  const update = (action, item) => run(action, { day: day.date, target: item.id, done: item.status !== "done" });
  return <>
    <section className="panel day-panel space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2>{previous ? "Вчера" : "Сегодня"}</h2>
        <span className="muted">{formatDate(day?.date || data.today)}</span>
      </div>
      {!day && <>
        <p>{data.catalog.some(i => !i.archived) ? "Учёт начнётся после нажатия кнопки. Если время ЗВС уже прошло, первый полный день — завтра." : "Добавьте решения в каталог и начните учёт, когда будете готовы."}</p>
        <Button className="w-full" onClick={() => data.catalog.some(i => !i.archived) ? run("start") : open("edit", blank)}>
          {data.catalog.some(i => !i.archived) ? "Начать учёт" : "Создать первое решение"}
        </Button>
      </>}
      {day && <>
        <div className="flex items-center justify-between text-sm">
          <span className={day.mode === "missed" ? "text-rose-700" : "text-slate-600"}>{modes[day.mode]}</span>
          <strong className="tabular-nums">{done} из {total}</strong>
        </div>
        {total > 0 && done === total && <p className="text-emerald-700 text-sm font-medium">Все решения выполнены</p>}
        <progress className={total && done === total ? "complete" : ""} value={done} max={Math.max(1, total)} aria-label="Выполнено" />
        {previous && <p className="muted">Отметки за вчера доступны до подтверждения ЗВС, максимум до {clock(data.settings.end)}.</p>}
        {data.waiting && <Button className="w-full" disabled={!data.can_confirm}
          onClick={() => open("zvs")}>
          <Clock3 />{data.can_confirm ? "Провести ЗВС" : "ЗВС · " + hours}
        </Button>}
        {elapsed && <Button variant="outline" className="w-full" onClick={() => setTab("catalog")}><Plus />Взять из каталога</Button>}
      </>}
    </section>
    <WeeklyProgress data={data} compact />
    {day && <section className="space-y-2">
      {["open", "done", "refused"].map(status => {
        const items = day.items.filter(i => i.status === status);
        return items.length > 0 && <div key={status} className="space-y-2">
          {status !== "open" && <h3>{outcomes[status]}</h3>}
          {items.map(item => <article className="panel task" key={item.id}>
            <button className="task-main task-row" disabled={status === "refused"} onClick={() => update("mark", item)}
              aria-pressed={status === "done"}>
              <span className={"check " + status}>{status === "done" && <Check size={16} />}</span>
              <span className="space-y-1 min-w-0"><span className="decision-title">{item.name}</span><Details item={item} data={data} /></span>
            </button>
            {status === "open" && <div className="flex items-center justify-between pl-8">
              <Button variant="ghost" size="sm" onClick={() => open("refuse", item)}>Отказаться</Button>
              <Order items={day.items} item={item} move={ids => run("order", { ids, day: day.date })} />
            </div>}
          </article>)}
        </div>;
      })}
    </section>}
  </>;
}

function ClosingSummary({ data }) {
  const day = data.closing_preview;
  const done = day.items.filter(i => i.status === "done").length;
  const missed = day.items.length - done;
  let reason = "Все решения выполнены, включая гантелю.";
  if (day.mode === "missed") reason = "ЗВС была пропущена.";
  else if (missed) reason = "Не выполнено решений: " + missed + ".";
  else if (day.mode === "late") reason = "Учёт начался после окончания ЗВС.";
  else if (!day.items.length) reason = "День без взятых решений.";
  else if (!day.earned) reason = "Все решения выполнены, но среди них не было гантели.";
  return <div className="closing-summary space-y-2">
    <div className="flex items-center justify-between gap-2">
      <strong className="text-2xl">{done} из {day.items.length}</strong>
      <span className="text-sm">{day.reset ? "Серия обнулится" : day.earned ? "+1 день твёрдости" : "Без прибавки"}</span>
    </div>
    <p className="muted">{reason}</p>
    <p className="text-sm font-medium">
      {day.reset ? "После подтверждения дни и круги обнулятся." :
        day.additional_spend ? "Спишется кругов: " + day.additional_spend :
        day.earned_circle ? "Начислится 1 круг" : "Без новых списаний"}
      {day.spent > day.additional_spend && " · Уже списано: " + (day.spent - day.additional_spend)}
    </p>
    <p className="muted">После подтверждения · {day.days} дн. · {day.circles} кругов</p>
  </div>;
}

function Zvs({ data, run, busy }) {
  const yesterday = !!data.closing_preview;
  const [step, setStep] = useState(yesterday ? 1 : 2);
  const [chosen, setChosen] = useState(data.planned);
  const [selection, setSelection] = useState(null);
  const [paused, setPaused] = useState(null);
  const items = data.catalog.filter(i => !i.archived);
  const today = items.filter(i => chosen.includes(i.id));
  const onPause = items.filter(i => !chosen.includes(i.id) && (i.until >= data.today || data.planned.includes(i.id)));
  const later = items.filter(i => !chosen.includes(i.id) && !onPause.includes(i));
  const groups = [["Сегодня", today], ["На паузе", onPause], ["Не сегодня", later]];
  const toggle = (ids, id) => ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id];
  const move = next => {
    setStep(next);
    setSelection(null);
  };
  if (paused) return <PauseForm data={data} ids={paused} cancel={() => setPaused(null)}
    run={async (action, fields) => {
      if (await run(action, fields, false)) {
        setChosen(chosen.filter(id => !paused.includes(id)));
        setPaused(null);
        setSelection(null);
      }
    }} />;
  if (step === 1) return <>
    <DialogTitle>Завершение дня · {formatDate(data.current.date)}</DialogTitle>
    <ClosingSummary data={data} />
    {data.current.items.map(i => <button key={i.id} className="pick" disabled={busy || i.status === "refused"}
      onClick={() => run("mark", { day: data.current.date, target: i.id, done: i.status !== "done" }, false)}>
      <span className={"check " + i.status}>{i.status === "done" && <Check size={16} />}</span>
      <span className="min-w-0"><span className="decision-title">{i.name}</span><Details data={data} item={i} /></span>
    </button>)}
    <Button className="zvs-action" disabled={busy} onClick={() => move(2)}>Далее</Button>
  </>;
  if (step === 3) return <>
    <DialogTitle>Начать новый день?</DialogTitle>
    <p>На сегодня взято решений: <strong>{today.length}</strong>. {today.length ?
      "После подтверждения их можно будет снять только через отказ. Добавлять новые можно в течение дня." :
      "Сегодня будет день на паузе."}</p>
    {yesterday && <ClosingSummary data={data} />}
    <Button disabled={busy} onClick={() => run("confirm", { day: data.today, ids: today.map(i => i.id) })}>Начать новый день</Button>
    <Button variant="outline" disabled={busy} onClick={() => move(2)}>Вернуться к ЗВС</Button>
  </>;
  return <>
    <DialogTitle>Зарядка Временем Силы</DialogTitle>
    <div className="zvs-totals">
      {groups.map(([name, list]) => <div key={name}><strong>{list.length}</strong><span>{name}</span></div>)}
    </div>
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" size="sm" onClick={() => setSelection(selection ? null : [])}>
        {selection ? "Отменить выбор" : "Выбрать несколько"}
      </Button>
      {selection && <Button variant="ghost" size="sm" onClick={() => setSelection(items.map(i => i.id))}>Выбрать все</Button>}
      {!selection && data.planned.length > 0 && <Button variant="ghost" size="sm" onClick={() => setPaused(data.planned)}>Пауза для всех</Button>}
    </div>
    {groups.map(([name, list]) => <section key={name} className="space-y-2">
      <h3>{name} · {list.length}</h3>
      {list.map(i => {
        const selected = (selection || chosen).includes(i.id);
        return <div key={i.id} className="flex gap-1 items-center">
          <button className="pick flex-1" aria-pressed={selected}
            onClick={() => selection ? setSelection(toggle(selection, i.id)) : setChosen(toggle(chosen, i.id))}>
            <span className={"check " + (selected ? "done" : "")}>{selected && <Check size={16} />}</span>
            <span className="min-w-0"><span className="decision-title">{i.name}</span><Details data={data} item={i} />
              {name === "На паузе" && !i.until && <span className="muted">До завтра</span>}
            </span>
          </button>
          {!selection && <Button variant="ghost" size="icon" aria-label={"Пауза · " + i.name} onClick={() => setPaused([i.id])}><Pause /></Button>}
        </div>;
      })}
    </section>)}
    <div className="zvs-action flex gap-2">
      {selection ? <Button className="flex-1" disabled={!selection.length} onClick={() => setPaused(selection)}>На паузу · {selection.length}</Button> : <>
        {yesterday && <Button variant="outline" onClick={() => move(1)}>Назад</Button>}
        <Button className="flex-1" onClick={() => move(3)}>Начать новый день</Button>
      </>}
    </div>
  </>;
}

function TrackerLink({ data, value, onChange }) {
  return <label>Связь с Pro Трекингом
    <select value={value} onChange={event => onChange(event.target.value)}>
      <option value="">Без синхронизации</option>
      {data.tracker_spheres.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
    </select>
  </label>;
}

function GroupForm({ data, run, group, item, onCreated }) {
  const isSphere = group === "sphere";
  const [name, setName] = useState(item?.name || "");
  const [tracker, setTracker] = useState(item?.tracker_id || "");
  const submit = async () => {
    const action = item ? (isSphere ? "editSphere" : "rename") : group;
    const result = await run(action, { name, target: item?.id, tracker_id: tracker }, !onCreated);
    if (result && onCreated) onCreated((isSphere ? result.spheres : result.folders).at(-1).id);
  };
  return <div className="space-y-3">
    <label>{isSphere ? "Название сферы" : "Название папки"}
      <Input autoFocus maxLength={80} value={name} onChange={e => setName(e.target.value)}
        onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); if (name.trim()) submit(); } }} />
    </label>
    {isSphere && <>
      <TrackerLink data={data} value={tracker} onChange={setTracker} />
      <p className="muted">Связь действует для решений, взятых после сохранения. Для подсчёта выберите приоритет.</p>
    </>}
    <Button type="button" disabled={!name.trim()} onClick={submit}>{item ? "Сохранить" : "Создать"}</Button>
  </div>;
}

function Edit({ item, data, run }) {
  const [draft, set] = useState(item);
  const change = changes => set({ ...draft, ...changes });
  const [creating, create] = useState(null);
  const local = localSphere(data, draft.local_sphere);
  const title = useRef(null);
  const [tooLong, setTooLong] = useState(false);
  useEffect(() => {
    title.current.textContent = item.name;
    title.current.focus({ preventScroll: true });
  }, [item]);
  const updateTitle = event => {
    const name = event.currentTarget.innerText;
    setTooLong(name.length > 1000);
    change({ name });
  };
  const newGroup = group => <Button type="button" size="sm" variant="ghost" className="text-blue-700"
    onClick={() => create(creating === group ? null : group)}>
    <Plus />{creating === group ? "Отменить" : group === "folder" ? "Создать папку" : "Создать сферу"}
  </Button>;
  return <form className="grid gap-4" onSubmit={event => {
    event.preventDefault();
    if (!creating && !tooLong && draft.name.trim()) run("save", { decision: draft });
  }}>
    <DialogTitle>{item.id ? "Изменить решение" : "Новое решение"}</DialogTitle>
    <label onClick={() => title.current.focus()}>Я принимаю решение</label>
    <div className="task-row title-editor">
      <span className="check" aria-hidden="true" />
      <span id="decision-name" ref={title} className="decision-title" contentEditable="plaintext-only"
        role="textbox" aria-label="Я принимаю решение" aria-multiline="true" onInput={updateTitle}
        data-placeholder="Например, гулять 30 минут" />
      <Pencil size={16} className="text-slate-400 justify-self-center mt-1" aria-hidden="true" />
    </div>
    {tooLong && <p role="alert">Не больше 1000 символов.</p>}
    <label className="flex gap-2 items-center">
      <input type="checkbox" checked={draft.weight} onChange={e => change({ weight: e.target.checked })} />
      <Dumbbell size={18} /> Решение-гантеля
    </label>
    <div>
      <div className="flex items-center justify-between"><label htmlFor="folder">Папка</label>{newGroup("folder")}</div>
      <select id="folder" value={draft.folder} onChange={e => change({ folder: e.target.value })}>
        <option value="">Без папки</option>
        {data.folders.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
      </select>
    </div>
    {creating === "folder" && <GroupForm group="folder" data={data} run={run} onCreated={folder => {
      change({ folder }); create(null);
    }} />}
    <div>
      <div className="flex items-center justify-between"><label htmlFor="sphere">Сфера</label>{newGroup("sphere")}</div>
      <select id="sphere" value={draft.local_sphere || ""} onChange={e => change({ local_sphere: e.target.value, sphere: "" })}>
        <option value="">Без сферы</option>
        {data.spheres.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
      {local && <p className="muted mt-1">{local.tracker_id ? "Pro Трекинг · " + trackerName(data, local.tracker_id) : "Только в Pro Привычках"}</p>}
      {draft.sphere && !local && <p className="muted mt-1">Сохранённая связь · {trackerName(data, draft.sphere)}</p>}
    </div>
    {creating === "sphere" && <GroupForm group="sphere" data={data} run={run} onCreated={local_sphere => {
      change({ local_sphere, sphere: "" }); create(null);
    }} />}
    <label>Приоритет<select value={draft.priority || ""} onChange={e => change({ priority: Number(e.target.value) || null })}>
      <option value="" disabled={!!draft.sphere}>Без приоритета</option>
      <option value={1}>№1 · Максимальное влияние</option>
      <option value={2}>№2 · Среднее влияние</option>
      <option value={3}>№3 · Небольшое влияние</option>
    </select></label>
    {local?.tracker_id && !draft.priority && <p className="muted">Для синхронизации укажите приоритет.</p>}
    <div className="weekly-edit space-y-2">
      <label>Недельная норма
        <select aria-label="Недельная норма" value={draft.weekly_quota || 0}
          onChange={e => change({ weekly_quota: Number(e.target.value) })}>
          <option value={0}>Без недельной нормы</option>
          {[1, 2, 3, 4, 5, 6, 7].map(n => <option key={n} value={n}>{n} {n === 1 ? "раз" : n <= 4 ? "раза" : "раз"} в неделю</option>)}
        </select>
      </label>
      <p className="muted">С {data.weekly?.next_start ? formatDate(data.weekly.next_start) : "следующего понедельника"}. Можно выбирать удобные дни; учитываются только фактические отметки. Уже взятое на день решение остаётся обязательством.</p>
      {!!draft.weekly_quota && (local?.tracker_id || draft.sphere) && <p className="muted">В Pro Трекинге: +1 к категории №1 за успешную неделю всей сферы, вместо отдельных отметок нормируемых решений.</p>}
      {!!draft.weekly_quota && !draft.local_sphere && !draft.sphere && <p role="alert">Выберите сферу для недельной нормы.</p>}
      {!!draft.weekly_quota && (local?.tracker_id || draft.sphere) && ![1, 2].includes(draft.priority) &&
        <p role="alert">Для связанной недельной нормы выберите приоритет №1 или №2.</p>}
    </div>
    <div className="space-y-2">
      <h3>Предлагать в дни</h3>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1">
        {["Ежедневно", "Будни", "Выходные", "Вручную"].map((name, n) =>
          <Button key={name} type="button" variant="secondary" size="sm" onClick={() =>
            change({ weekdays: [blank.weekdays, [0, 1, 2, 3, 4], [5, 6], []][n] })}>{name}</Button>)}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {weekdays.map((name, n) => <Button key={name} type="button" size="sm" className="px-0"
          variant={draft.weekdays.includes(n) ? "default" : "outline"} aria-pressed={draft.weekdays.includes(n)}
          onClick={() => change({ weekdays: draft.weekdays.includes(n)
            ? draft.weekdays.filter(d => d !== n) : [...draft.weekdays, n] })}>{name}</Button>)}
      </div>
    </div>
    <Button disabled={!draft.name.trim() || !!creating || tooLong || (!!draft.weekly_quota && !draft.local_sphere && !draft.sphere) || (!!draft.weekly_quota && !!(local?.tracker_id || draft.sphere) && ![1, 2].includes(draft.priority))}>Сохранить</Button>
  </form>;
}

function PauseForm({ data, ids, run, cancel }) {
  const [until, setUntil] = useState(data.today);
  const sunday = 7 - (new Date(data.today + "T12:00:00Z").getUTCDay() || 7);
  return <>
    <DialogTitle>Пауза · {ids.length} реш.</DialogTitle>
    <div className="flex flex-wrap gap-2">
      {["До завтра", "На 2 дня", "На 3 дня", "До конца недели", "На неделю"].map((name, i) => {
        const date = shiftDate(data.today, [0, 1, 2, sunday, 6][i]);
        return <Button key={name} size="sm" variant={date === until ? "default" : "outline"} onClick={() => setUntil(date)}>{name}</Button>;
      })}
    </div>
    <label>Последний день паузы<Input type="date" min={data.today} value={until} onChange={e => setUntil(e.target.value)} /></label>
    {until && <p className="muted">Вернётся в расписание с {formatDate(shiftDate(until, 1))}. Уже взятые решения остаются на день.</p>}
    {cancel && <Button variant="outline" onClick={cancel}>Вернуться к выбору</Button>}
    <Button disabled={!until || until < data.today} onClick={() => run("pause", { ids, until })}>Поставить на паузу</Button>
  </>;
}

function Catalog({ data, run, open }) {
  const [folder, setFolder] = useState("*");
  const [sphere, setSphere] = useState("*");
  const [selected, select] = useState([]);
  const [ordering, order] = useState(false);
  const items = data.catalog.filter(i => !i.archived);
  const list = items.filter(i => (sphere === "*" || (i.local_sphere || "") === sphere) &&
    (folder === "*" || (folder === "pause" ? i.until >= data.today : i.folder === folder)));
  const taken = new Set(data.current?.items.map(i => i.id));
  const visible = ordering ? items : list;
  const selectedIds = list.filter(i => selected.includes(i.id)).map(i => i.id);
  const currentFolder = data.folders.find(f => f.id === folder);
  const currentSphere = localSphere(data, sphere);
  const move = ids => run("order", { target: "catalog", ids: [...ids, ...data.catalog.filter(i => i.archived).map(i => i.id)] });
  return <>
    <section className="panel space-y-3">
      <div className="flex justify-between items-center">
        <h2>Каталог</h2>
        <Button onClick={() => open("edit", { ...blank, folder: currentFolder?.id || "", local_sphere: currentSphere?.id || "" })}><Plus />Решение</Button>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => open("folder")}><Folder />Папка</Button>
        <Button variant="outline" size="sm" onClick={() => open("sphere")}><Plus />Сфера</Button>
        <Button variant="outline" size="sm" onClick={() => order(!ordering)}>{ordering ? "Готово" : "Порядок по умолчанию"}</Button>
      </div>
      {!ordering && <>
        <select aria-label="Папка" value={folder} onChange={e => { setFolder(e.target.value); select([]); }}>
          <option value="*">Все решения · {items.length}</option>
          <option value="pause">На паузе</option><option value="">Без папки</option>
          {data.folders.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
        </select>
        {data.spheres.length > 0 && <select aria-label="Сфера" value={sphere} onChange={e => { setSphere(e.target.value); select([]); }}>
          <option value="*">Все сферы</option><option value="">Без сферы</option>
          {data.spheres.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>}
        {currentSphere && <div className="flex gap-1 flex-wrap">
          <Button size="sm" variant="ghost" onClick={() => open("sphere", currentSphere)}>Настроить сферу</Button>
          <Button size="sm" variant="ghost" onClick={async () => {
            if (confirm("Удалить сферу?") && await run("removeSphere", { target: sphere })) setSphere("*");
          }}>Удалить сферу</Button>
        </div>}
        {currentFolder && <div className="flex gap-1">
          <Button size="sm" variant="ghost" onClick={() => open("folder", currentFolder)}>Переименовать</Button>
          <Button size="sm" variant="ghost" onClick={() => { if (confirm("Удалить папку? Решения останутся в каталоге.")) {
            run("removeFolder", { target: folder }); setFolder("*");
          } }}>Удалить папку</Button>
        </div>}
        {list.length > 0 && <div className="flex flex-wrap items-center gap-2">
          <Button variant="ghost" size="sm" onClick={() => select(selectedIds.length === list.length ? [] : list.map(i => i.id))}>
            {selectedIds.length === list.length ? "Снять выбор" : "Выбрать все"}
          </Button>
          {selectedIds.length > 0 && <Button size="sm" onClick={() => open("pause", selectedIds)}>Пауза · {selectedIds.length}</Button>}
        </div>}
      </>}
    </section>
    {visible.map(item => <article className="panel task" key={item.id}>
      <div className={ordering ? "flex items-start gap-3" : "task-row"}>
        {!ordering && <input type="checkbox" aria-label={"Выбрать " + item.name} checked={selected.includes(item.id)}
          onChange={e => select(e.target.checked ? [...selected, item.id] : selected.filter(id => id !== item.id))} />}
        <button className="flex-1 text-left min-w-0 space-y-1" onClick={() => open("stats", item)}>
          <span className="decision-title">{item.name}</span><Details data={data} item={item} />
          <span className="muted block">{folderName(data, item.folder)} · {item.weekdays.length === 7 ? "Ежедневно" :
            item.weekdays.map(n => weekdays[n]).join(" ") || "Вручную"}</span>
        </button>
        {ordering ? <Order item={item} items={visible} move={move} /> :
          <Button size="icon" variant="ghost" aria-label="Изменить" onClick={() => open("edit", item)}><Pencil /></Button>}
      </div>
      {!ordering && <div className="flex gap-1 flex-wrap">
        {item.until >= data.today
          ? <Button variant="secondary" size="sm" onClick={() => run("resume", { ids: [item.id] })}>Снять паузу</Button>
          : <Button variant="secondary" size="sm" onClick={() => open("pause", [item.id])}>Пауза</Button>}
        {data.current && !data.waiting && <Button size="sm" disabled={taken.has(item.id)}
          onClick={() => run("add", { ids: [item.id], day: data.today })}>{taken.has(item.id) ? "Взято" : "Взять сегодня"}</Button>}
      </div>}
    </article>)}
    {!visible.length && <p className="muted text-center py-6">Здесь пока нет решений</p>}
  </>;
}


function Stats({ item, data, run }) {
  const [range, setRange] = useState(7);
  const history = [data.current, ...data.history].filter(Boolean);
  const timeline = new Map(history.map(d => [d.date, d.items.find(i => i.id === item.id)?.status ||
    (d.paused.includes(item.id) ? "paused" : "")]));
  const summary = [...timeline.values()];
  const cells = Array.from({ length: range }, (_, n) => shiftDate(data.today, n - range + 1));
  return <>
    <DialogTitle className="whitespace-pre-wrap">{item.name}</DialogTitle>
    <Details item={item} data={data} />
    <div className="grid grid-cols-2 gap-2">
      {["done", "paused", "refused", "missed"].map(code => <div key={code} className="rounded-xl bg-slate-50 p-3">
        <strong className="text-xl">{summary.filter(s => s === code).length}</strong>
        <p className="muted">{outcomes[code]}</p>
      </div>)}
    </div>
    <div className="flex gap-1">
      {[7, 30, 365].map((n, i) => <Button size="sm" key={n} variant={range === n ? "default" : "outline"}
        onClick={() => setRange(n)}>{["Неделя", "Месяц", "Год"][i]}</Button>)}
    </div>
    <div className="grid gap-1" style={{ gridTemplateColumns: "repeat(" + (range === 365 ? 26 : 7) + ",1fr)" }}>
      {cells.map(date => <span key={date} title={formatDate(date) + " · " + (outcomes[timeline.get(date)] || "Нет данных")}
        className={"cell " + (timeline.get(date) || "")}>{range < 365 && Number(date.slice(-2))}</span>)}
    </div>
    <Button variant="outline" onClick={() => run("archive", { ids: [item.id] })}>
      {item.archived ? "Вернуть в каталог" : "В архив"}
    </Button>
  </>;
}

function TimeField({ label, value, change }) {
  const [hours, minutes] = clock(value).split(":");
  const options = length => Array.from({ length }, (_, index) => String(index).padStart(2, "0"))
    .map(number => <option key={number} value={number}>{number}</option>);
  return <fieldset className="min-w-0">
    <legend>{label}</legend>
    <div className="time-field">
      <select aria-label={label + " · часы"} value={hours} onChange={e => change(e.target.value + ":" + minutes)}>
        {options(24)}
      </select>
      <span aria-hidden="true">:</span>
      <select aria-label={label + " · минуты"} value={minutes} onChange={e => change(hours + ":" + e.target.value)}>
        {options(60)}
      </select>
    </div>
  </fieldset>;
}

function Preferences({ data, run, logout }) {
  const [form, set] = useState(data.settings);
  const change = (key, value) => set({ ...form, [key]: value });
  const zones = Intl.supportedValuesOf?.("timeZone") || ["America/Lima", "Europe/Moscow", "Asia/Yekaterinburg", "Asia/Vladivostok"];
  return <form className="panel space-y-4" onSubmit={e => { e.preventDefault(); run("settings", { settings: form }); }}>
    <h2>Настройки</h2>
    <label>Часовой пояс<select value={form.zone} onChange={e => change("zone", e.target.value)}>
      {[...new Set([form.zone, "America/Lima", "Europe/Moscow", "UTC", ...zones])].map(z => <option key={z}>{z}</option>)}
    </select></label>
    <div className="grid grid-cols-2 gap-2">
      <TimeField label="Начало ЗВС" value={form.start} change={value => change("start", value)} />
      <TimeField label="Конец ЗВС" value={form.end} change={value => change("end", value)} />
    </div>
    <h3>Telegram · до окончания ЗВС</h3>
    <div className="flex flex-wrap gap-2">
      {[120, 60, 30, 15, 5].map(n => <Button type="button" key={n} size="sm"
        variant={form.reminders.includes(n) ? "default" : "outline"} aria-pressed={form.reminders.includes(n)}
        onClick={() => change("reminders", form.reminders.includes(n) ? form.reminders.filter(x => x !== n) : [...form.reminders, n])}>
        {n >= 60 ? n / 60 + " ч" : n + " мин"}
      </Button>)}
    </div>
    <p className="muted">Используется Telegram из Pro Трекинга. О списании и сбросе сообщим отдельно.</p>
    {clock(form.start) >= clock(form.end) && <p role="alert">Начало ЗВС должно быть раньше окончания.</p>}
    <Button className="w-full" disabled={clock(form.start) >= clock(form.end)}>Сохранить</Button>
    <a className="block text-sm text-blue-700" href="https://tracker.biz-vip.pro/settings">Настройки Pro Трекинга ↗</a>
    <Button variant="outline" type="button" onClick={logout}><LogOut />Выйти</Button>
  </form>;
}

function Onlyday() {
  const [data, setData] = useState(null);
  const [tab, setTab] = useState("day");
  const [dialog, setDialog] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const open = (type, item) => { setError(""); setDialog({ type, item }); };
  const close = () => setDialog(null);
  const refresh = useCallback(async () => {
    if (lock.current || !localStorage.getItem(tokenKey)) return;
    lock.current = true;
    try {
      setData(await request("onlyday"));
      setError("");
    } catch (e) {
      setError(e.message);
      if (!localStorage.getItem(tokenKey)) setData(null);
    } finally {
      lock.current = false;
    }
  }, []);
  useEffect(() => {
    refresh();
    const timer = setInterval(() => { if (!document.hidden) refresh(); }, 30000);
    window.addEventListener("online", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [refresh]);
  const login = async credentials => {
    setBusy(true);
    try {
      const result = await request("auth/login", credentials);
      localStorage.setItem(tokenKey, result.token);
      await refresh();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const run = async (action, fields = {}, dismiss = true) => {
    if (lock.current) {
      setError("Дождитесь обновления и повторите действие");
      return;
    }
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await request("onlyday", { revision: data.revision, action, ...fields });
      setData(result);
      if (dismiss) close();
      if (action === "save" && !data.current && tab !== "catalog") setTab("day");
      if (action === "settings" || action === "add") setTab("day");
      return result;
    } catch (e) {
      setError(e.message);
      if (!localStorage.getItem(tokenKey)) setData(null);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  if (!data && !localStorage.getItem(tokenKey)) return <Login login={login} error={error} busy={busy} />;
  if (!data) return <main className="login"><div>{error || "Загрузка…"}{error && <Button onClick={refresh}>Повторить</Button>}</div></main>;
  const props = { data, run, open, setTab, busy };
  const tier = tiers.find(([threshold]) => data.days >= threshold)?.[1];
  const tabs = [["day", "Сегодня", CircleCheck], ["catalog", "Каталог", ListChecks], ["history", "Аналитика", ChartColumn], ["settings", "Настройки", Settings]];
  const message = error && <p role="alert">{error} <button className="underline" onClick={refresh}>Обновить</button></p>;
  return <main className="shell">
    <header>
      <div className="flex items-center gap-2">
        <img src="/onlyday-192.png" alt="" className="w-9 rounded-xl" />
        <h1>Pro Привычки</h1>
      </div>
      <a href="https://tracker.biz-vip.pro" className="text-blue-700 text-xs">Pro Трекинг ↗</a>
    </header>
    {tab !== "history" && <section className="panel summary space-y-3">
      <div className="flex items-center gap-2 justify-between">
        <div><strong className="text-3xl tabular-nums">{data.days}</strong><p className="muted">Дней твёрдости</p></div>
        <div className="text-right"><strong className="text-3xl inline-flex gap-2 items-center"><LifeBuoy size={23} className="text-blue-600" />{data.circles}</strong>
          <p className="muted">Лимит {data.limit} в день</p></div>
      </div>
      <div className="flex items-center justify-between text-xs text-slate-600">
        <span>{tier || "Начало серии"}</span><span>До круга · {10 - data.days % 10} дн.</span>
      </div>
      <div className="circle-progress" aria-hidden="true">
        {Array.from({ length: 10 }, (_, i) => <span key={i} className={i < data.days % 10 ? "filled" : ""} />)}
      </div>
    </section>}
    {!navigator.onLine && <p role="alert">Нет сети. Отметки сохраняются только после ответа сервера.</p>}
    {!dialog && message}
    {tab === "day" && <Day {...props} />}
    {tab === "catalog" && <Catalog {...props} />}
    {tab === "history" && <Analytics {...props} modes={modes} outcomes={outcomes} />}
    {tab === "settings" && <Preferences {...props} logout={() => {
      localStorage.removeItem(tokenKey); setData(null); setTab("day");
    }} />}
    <nav>{tabs.map(([key, title, Icon]) => <button key={key} aria-current={key === tab ? "page" : undefined}
      onClick={() => { setTab(key); setError(""); }}><Icon size={20} />{title}</button>)}</nav>
    <Dialog open={!!dialog} onOpenChange={v => { if (!v) close(); }}>
      <DialogContent className={dialog?.type === "edit" ? "sheet edit-sheet" : dialog?.type === "zvs" ? "sheet zvs-sheet" : "sheet"} aria-describedby={undefined}>
        {message}
        {dialog?.type === "edit" && <Edit {...props} item={dialog.item} />}
        {dialog?.type === "pause" && <PauseForm {...props} ids={dialog.item} />}
        {dialog?.type === "zvs" && data.waiting && <Zvs {...props} />}
        {dialog?.type === "zvs" && !data.waiting && <DialogTitle>Окно ЗВС закрыто</DialogTitle>}
        {dialog?.type === "stats" && <Stats {...props} item={dialog.item} />}
        {["folder", "sphere"].includes(dialog?.type) && <>
          <DialogTitle>{dialog.item ? "Редактирование" : dialog.type === "folder" ? "Новая папка" : "Новая сфера"}</DialogTitle>
          <GroupForm group={dialog.type} item={dialog.item} data={data} run={run} />
        </>}
        {dialog?.type === "refuse" && <>
          <DialogTitle>Отказаться от решения?</DialogTitle>
          <p className="whitespace-pre-wrap">{dialog.item.name}</p>
          <p className="muted">{data.current.date <= data.trial_end ? "Пропуск в тестовый период без списания." :
            "Это пропуск. Один круг спишется сразу. При нехватке или превышении лимита серия обнулится."}</p>
          <Button variant="destructive" onClick={() => run("refuse", { day: data.current.date, target: dialog.item.id })}>Подтвердить отказ</Button>
        </>}
        {busy && <span className="muted">Сохраняем…</span>}
      </DialogContent>
    </Dialog>
  </main>;
}

createRoot(document.getElementById("root")).render(<Onlyday />);
registerServiceWorker();
