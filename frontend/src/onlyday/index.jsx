import React, { useEffect, useState, useRef, useCallback } from "react";
import { createRoot } from "react-dom/client";
import { Check, ChevronDown, ChevronUp, CircleCheck, Clock3, Dumbbell, Folder, History, LifeBuoy, ListChecks, LogOut, Pause, Pencil, Plus, Settings } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { registerServiceWorker } from "@/lib/pwa";
import "@/index.css";
import "./onlyday.css";

const weekdays = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
const modes = { late: "Начало учёта после ЗВС", waiting: "Ожидает ЗВС", rest: "Пауза", manual: "ЗВС проведена", auto: "Автоматическая ЗВС", missed: "ЗВС пропущена" };
const outcomes = { done: "Выполнено", refused: "Отказ", missed: "Пропуск", open: "В процессе", paused: "Пауза" };
const tiers = [[600, "Архитектор жизни"], [350, "Вдохновляющий лидер"], [160, "Держатель великих решений"], [70, "Создатель побед"], [30, "Мастер своего дня"], [10, "Хранитель обещаний"], [1, "Испытатель силы слова"]];
const blank = { name: "", weight: false, folder: "", sphere: "", priority: null, weekdays: [0, 1, 2, 3, 4, 5, 6] };
const tokenKey = "onlyday:token";
const formatDate = (date) => date.split("-").reverse().join(".");
const shiftDate = (day, offset) => {
  const date = new Date(day + "T12:00:00Z");
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
};
const clock = (time) => time.slice(0, 5);
const folderName = (data, id) => data.folders.find(f => f.id === id)?.name || "Без папки";
const sphereName = (data, id) => data.spheres.find(s => s.id === id)?.name || "Без сферы";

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
      <h1>Onlyday</h1>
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
    {item.sphere && <span>{sphereName(data, item.sphere)} · №{item.priority}</span>}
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
    <section className="panel space-y-3">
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
        <progress value={done} max={Math.max(1, total)} aria-label="Выполнено" />
        {data.waiting && <Button className="w-full" disabled={!data.can_confirm}
          onClick={() => open("zvs")}>
          <Clock3 />{data.can_confirm ? "Провести ЗВС" : "ЗВС · " + hours}
        </Button>}
        {elapsed && <Button variant="outline" className="w-full" onClick={() => setTab("catalog")}><Plus />Взять из каталога</Button>}
      </>}
    </section>
    {day && <section className="space-y-2">
      {["open", "done", "refused"].map(status => {
        const items = day.items.filter(i => i.status === status);
        return items.length > 0 && <div key={status} className="space-y-2">
          {status !== "open" && <h3>{outcomes[status]}</h3>}
          {items.map(item => <article className="panel task" key={item.id}>
            <button className="task-main" disabled={status === "refused"} onClick={() => update("mark", item)}
              aria-pressed={status === "done"}>
              <span className={"check " + status}>{status === "done" && <Check size={16} />}</span>
              <span className="space-y-1"><span className="block">{item.name}</span><Details item={item} data={data} /></span>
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

function Zvs({ data, run }) {
  const yesterday = data.current.date < data.today;
  const [step, setStep] = useState(yesterday ? 1 : 2);
  const [chosen, setChosen] = useState(data.planned);
  const [extra, setExtra] = useState(false);
  const [paused, setPaused] = useState(null);
  const items = data.catalog.filter(i => !i.archived);
  const remaining = data.current.items.filter(i => i.status !== "done").length;
  const toggle = id => setChosen(chosen.includes(id) ? chosen.filter(x => x !== id) : [...chosen, id]);
  if (paused) return <PauseForm data={data} ids={paused} run={async (action, fields) => {
    if (await run(action, fields, false)) {
      setChosen(chosen.filter(id => !paused.includes(id)));
      setPaused(null);
    }
  }} />;
  return <>
    <DialogTitle>{step === 1 ? "Завершить вчерашний день" : "Решения на сегодня"}</DialogTitle>
    {step === 1 ? <>
      {data.current.items.map(i => <button key={i.id} className="pick" disabled={i.status === "refused"}
        onClick={() => run("mark", { day: data.current.date, target: i.id, done: i.status !== "done" }, false)}>
        <span className={"check " + i.status}>{i.status === "done" && <Check size={16} />}</span>
        {i.name}
      </button>)}
      <p className="muted">{remaining ? "Не выполнено: " + remaining + ". При подтверждении учитывается один круг за каждый пропуск." : "Все решения закрыты."}</p>
      <Button onClick={() => setStep(2)}>Далее</Button>
    </> : <>
      <p className="muted">Отметьте решения, которые берёте на день. Остальные запланированные будут на паузе сегодня.</p>
      {items.filter(i => extra || data.planned.includes(i.id) || chosen.includes(i.id)).map(i =>
        <div key={i.id} className="flex gap-1 items-center">
          <button className="pick flex-1" aria-pressed={chosen.includes(i.id)} onClick={() => toggle(i.id)}>
            <span className={"check " + (chosen.includes(i.id) ? "done" : "")}>{chosen.includes(i.id) && <Check size={16} />}</span>
            <span>{i.name}<Details data={data} item={i} /></span>
          </button>
          <Button variant="ghost" size="icon" aria-label="Пауза" onClick={() => setPaused([i.id])}><Pause /></Button>
        </div>)}
      {data.planned.length > 0 && <Button variant="outline" onClick={() => setPaused(data.planned)}>Пауза для всех</Button>}
      <Button variant="outline" onClick={() => setExtra(!extra)}>{extra ? "Только запланированные" : "Показать весь каталог"}</Button>
      <Button onClick={() => run("confirm", { day: data.today, ids: items.filter(i => chosen.includes(i.id)).map(i => i.id) })}>
        {chosen.length ? "Подтвердить ЗВС · " + chosen.length : "Подтвердить день на паузе"}
      </Button>
      {yesterday && <Button variant="ghost" onClick={() => setStep(1)}>Назад</Button>}
    </>}
  </>;
}


function Edit({ item, data, run }) {
  const [draft, set] = useState(item);
  const change = changes => set({ ...draft, ...changes });
  return <form className="grid gap-4" onSubmit={event => {
    event.preventDefault();
    run("save", { decision: draft });
  }}>
    <DialogTitle>{item.id ? "Изменить решение" : "Новое решение"}</DialogTitle>
    <label>Я принимаю решение
      <Textarea required autoFocus maxLength={1000} rows={3} value={draft.name}
        onChange={e => change({ name: e.target.value })} placeholder="Например, гулять 30 минут" />
    </label>
    <label className="flex gap-2 items-center">
      <input type="checkbox" checked={draft.weight} onChange={e => change({ weight: e.target.checked })} />
      <Dumbbell size={18} /> Решение-гантеля
    </label>
    <label>Папка<select value={draft.folder} onChange={e => change({ folder: e.target.value })}>
      <option value="">Без папки</option>
      {data.folders.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
    </select></label>
    <label>Сфера жизни<select value={draft.sphere} onChange={e => change({
      sphere: e.target.value, priority: e.target.value ? draft.priority || 1 : null,
    })}>
      <option value="">Без привязки к трекеру</option>
      {data.spheres.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
    </select></label>
    {draft.sphere && <label>Приоритет<select value={draft.priority} onChange={e => change({ priority: Number(e.target.value) })}>
      <option value={1}>№1 · Максимальное влияние</option>
      <option value={2}>№2 · Среднее влияние</option>
      <option value={3}>№3 · Небольшое влияние</option>
    </select></label>}
    <div className="space-y-2">
      <h3>Предлагать в дни</h3>
      <div className="flex flex-wrap gap-1">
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
    <Button disabled={!draft.name.trim()}>Сохранить</Button>
  </form>;
}

function PauseForm({ data, ids, run }) {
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
    <Button disabled={!until || until < data.today} onClick={() => run("pause", { ids, until })}>Поставить на паузу</Button>
  </>;
}

function Catalog({ data, run, open }) {
  const [folder, setFolder] = useState("*");
  const [selected, select] = useState([]);
  const [ordering, order] = useState(false);
  const items = data.catalog.filter(i => !i.archived);
  const list = items.filter(i => folder === "*" || (folder === "pause" ? i.until >= data.today : i.folder === folder));
  const taken = new Set(data.current?.items.map(i => i.id));
  const visible = ordering ? items : list;
  const selectedIds = list.filter(i => selected.includes(i.id)).map(i => i.id);
  const currentFolder = data.folders.find(f => f.id === folder);
  const move = ids => run("order", { target: "catalog", ids: [...ids, ...data.catalog.filter(i => i.archived).map(i => i.id)] });
  return <>
    <section className="panel space-y-3">
      <div className="flex justify-between items-center">
        <h2>Каталог</h2>
        <Button onClick={() => open("edit", { ...blank, folder: currentFolder?.id || "" })}><Plus />Решение</Button>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => open("folder")}><Folder />Папка</Button>
        <Button variant="outline" size="sm" onClick={() => order(!ordering)}>{ordering ? "Готово" : "Порядок по умолчанию"}</Button>
      </div>
      {!ordering && <>
        <select aria-label="Папка" value={folder} onChange={e => { setFolder(e.target.value); select([]); }}>
          <option value="*">Все решения · {items.length}</option>
          <option value="pause">На паузе</option><option value="">Без папки</option>
          {data.folders.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
        </select>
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
      <div className="flex items-start gap-3">
        {!ordering && <input type="checkbox" aria-label={"Выбрать " + item.name} checked={selected.includes(item.id)}
          onChange={e => select(e.target.checked ? [...selected, item.id] : selected.filter(id => id !== item.id))} />}
        <button className="flex-1 text-left min-w-0 space-y-1" onClick={() => open("stats", item)}>
          <span className="block">{item.name}</span><Details data={data} item={item} />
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
    <DialogTitle>{item.name}</DialogTitle>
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

function Archive({ data, open }) {
  return <>
    <section className="panel space-y-2">
      <h2>История</h2>
      <p className="muted">Дни твёрдости и круги после завершения дня</p>
      {data.history.map(day => <details key={day.date}>
        <summary>{formatDate(day.date)} · {day.items.filter(i => i.status === "done").length} из {day.items.length}
          <span className="block muted">{modes[day.mode]} · {day.days} дн. · {day.circles} кругов</span>
        </summary>
        {day.items.map(i => <p className="text-sm py-1" key={i.id}>{outcomes[i.status]} · {i.name}</p>)}
        <p className="muted">{day.reset ? "Серия обнулена" : day.earned ? "День твёрдости +1" : "Без прибавки"} · Списано: {day.spent}</p>
      </details>)}
      {!data.history.length && <p>Пока нет завершённых дней</p>}
    </section>
    {data.catalog.some(i => i.archived) && <section className="panel space-y-2">
      <h2>Архив решений</h2>
      {data.catalog.filter(i => i.archived).map(i => <button key={i.id} className="pick" onClick={() => open("stats", i)}>{i.name}</button>)}
    </section>}
  </>;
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
      <label>Начало ЗВС<Input type="time" required value={clock(form.start)} onChange={e => change("start", e.target.value)} /></label>
      <label>Конец ЗВС<Input type="time" required value={clock(form.end)} onChange={e => change("end", e.target.value)} /></label>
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
    <Button className="w-full">Сохранить</Button>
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
      setData(await request("onlyday", { revision: data.revision, action, ...fields }));
      if (dismiss) close();
      if (action === "save" && !data.current) setTab("day");
      if (action === "settings" || action === "add") setTab("day");
      return true;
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
  const props = { data, run, open, setTab };
  const tier = tiers.find(([threshold]) => data.days >= threshold)?.[1];
  const tabs = [["day", "Сегодня", CircleCheck], ["catalog", "Каталог", ListChecks], ["history", "История", History], ["settings", "Настройки", Settings]];
  const message = error && <p role="alert">{error} <button className="underline" onClick={refresh}>Обновить</button></p>;
  return <main className="shell">
    <header>
      <div className="flex items-center gap-2">
        <img src="/onlyday-192.png" alt="" className="w-9 rounded-xl" />
        <h1>Onlyday</h1>
      </div>
      <a href="https://tracker.biz-vip.pro" className="text-blue-700 text-xs">Pro Трекинг ↗</a>
    </header>
    <section className="panel space-y-3">
      <div className="flex items-center gap-2 justify-between">
        <div><strong className="text-3xl tabular-nums">{data.days}</strong><p className="muted">Дней твёрдости</p></div>
        <div className="text-right"><strong className="text-3xl inline-flex gap-2 items-center"><LifeBuoy size={23} className="text-blue-600" />{data.circles}</strong>
          <p className="muted">Лимит {data.limit} в день</p></div>
      </div>
      <div className="flex items-center justify-between text-xs text-slate-600">
        <span>{tier || "Начало серии"}</span><span>До круга · {10 - data.days % 10} дн.</span>
      </div>
      {!data.current && data.trial > 0 && <p className="text-xs text-emerald-700">Первые {data.trial} дней после «Начать учёт» без списаний и сброса</p>}
      {data.trial_end >= data.today && <p className="text-xs text-emerald-700">Без списаний по {formatDate(data.trial_end)} включительно</p>}
    </section>
    {!navigator.onLine && <p role="alert">Нет сети. Отметки сохраняются только после ответа сервера.</p>}
    {!dialog && message}
    {tab === "day" && <Day {...props} />}
    {tab === "catalog" && <Catalog {...props} />}
    {tab === "history" && <Archive {...props} />}
    {tab === "settings" && <Preferences {...props} logout={() => {
      localStorage.removeItem(tokenKey); setData(null); setTab("day");
    }} />}
    <nav>{tabs.map(([key, title, Icon]) => <button key={key} aria-current={key === tab ? "page" : undefined}
      onClick={() => { setTab(key); setError(""); }}><Icon size={20} />{title}</button>)}</nav>
    <Dialog open={!!dialog} onOpenChange={v => { if (!v) close(); }}>
      <DialogContent className="sheet" aria-describedby={undefined}>
        {message}
        {dialog?.type === "edit" && <Edit {...props} item={dialog.item} />}
        {dialog?.type === "pause" && <PauseForm {...props} ids={dialog.item} />}
        {dialog?.type === "zvs" && data.waiting && <Zvs {...props} />}
        {dialog?.type === "zvs" && !data.waiting && <DialogTitle>Окно ЗВС закрыто</DialogTitle>}
        {dialog?.type === "stats" && <Stats {...props} item={dialog.item} />}
        {dialog?.type === "folder" && <form className="space-y-3" onSubmit={e => {
          e.preventDefault();
          run(dialog.item ? "rename" : "folder", { name: e.currentTarget.folder.value, target: dialog.item?.id });
        }}>
          <DialogTitle>{dialog.item ? "Переименовать папку" : "Новая папка"}</DialogTitle>
          <Input required autoFocus name="folder" maxLength={80} defaultValue={dialog.item?.name} placeholder="Название папки" />
          <Button>Сохранить</Button>
        </form>}
        {dialog?.type === "refuse" && <>
          <DialogTitle>Отказаться от решения?</DialogTitle>
          <p>{dialog.item.name}</p>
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
