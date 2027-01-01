import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import WeeklyProgress from "./WeeklyProgress";

const dateLabel = day => new Date(day + "T12:00:00Z").toLocaleDateString("ru-RU", {
  day: "numeric", month: "short", timeZone: "UTC",
});
const missed = item => item.status === "missed" || item.status === "refused";
const completed = day => day.items.filter(item => item.status === "done").length;
const gained = day => day.earned_circle ?? (day.earned && day.days % 10 === 0);
const outcome = day => {
  if (day.reset) return "Серия обнулена";
  if (day.earned) return "+1 день твёрдости";
  if (day.mode === "missed") return "ЗВС пропущена";
  if (day.items.some(missed)) return "Есть пропуски";
  if (day.mode === "rest") return "Пауза";
  if (day.mode === "late") return "Старт после ЗВС";
  return "Без гантели";
};

function DayDetail({ day }) {
  const failures = day.items.filter(missed);
  return <div className="day-detail">
    <div className="flex flex-wrap items-center justify-between gap-1">
      <strong>{dateLabel(day.date)} · {day.items.length ? completed(day) + " из " + day.items.length : outcome(day)}</strong>
      {day.items.length > 0 && <span className="muted">{outcome(day)}</span>}
    </div>
    {failures.map(item => <p key={item.id} className="whitespace-pre-wrap">
      {item.status === "refused" ? "Отказ" : "Пропуск"} · {item.name}
    </p>)}
    {day.earned && <p>Все решения выполнены, включая гантелю.</p>}
    {outcome(day) === "Без гантели" && <p>Все решения выполнены. Для дня твёрдости нужна хотя бы одна гантеля.</p>}
    <p>{gained(day) ? "+1 круг за серию · " : ""}{day.spent ? "Списано кругов: " + day.spent : "Без списаний"}</p>
  </div>;
}

function Trend({ days, range }) {
  const [chosen, setChosen] = useState(null);
  const latest = days.at(-1);
  const selected = days.find(d => d.date === chosen) || latest;
  return <section className="panel space-y-3">
    <div className="flex items-center justify-between flex-wrap gap-1">
      <h2>Выполнение по дням</h2>
      <span className="muted">{dateLabel(days[0].date)}{days.length > 1 && " — " + dateLabel(latest.date)}</span>
    </div>
    <div className={"trend " + (range === 30 ? "long" : "")}>
      {days.map((day, index) => {
        const date = new Date(day.date + "T12:00:00Z");
        const label = range === 7 ? date.toLocaleDateString("ru-RU", { weekday: "short", timeZone: "UTC" })
          : index % 5 === 0 ? date.getUTCDate() : "";
        const percent = day.items.length ? completed(day) / day.items.length * 100 : 0;
        return <button key={day.date} onClick={() => setChosen(day.date)} aria-pressed={selected === day}
          aria-label={dateLabel(day.date) + " · " + outcome(day)}>
          <span className={"track " + (day.mode === "missed" || day.items.some(missed) ? "missed" : "")}>
            <span style={{ height: percent + "%" }} />
          </span>
          <span>{label}</span>
        </button>;
      })}
    </div>
    <DayDetail day={selected} />
  </section>;
}

function FrequentMisses({ days }) {
  const counts = new Map();
  for (const day of days) {
    for (const item of day.items) {
      const row = counts.get(item.id) || { name: item.name, total: 0, misses: 0 };
      row.name = item.name;
      row.total++;
      if (missed(item)) row.misses++;
      counts.set(item.id, row);
    }
  }
  const rows = [...counts.entries()].filter(([, r]) => r.misses)
    .sort((a, b) => b[1].misses - a[1].misses || a[1].total - b[1].total);
  return <section className="panel space-y-3">
    <h2>Что пропускаю чаще</h2>
    {rows.length === 0 && <p className="muted">Пропусков среди взятых решений нет.</p>}
    {rows.map(([id, row]) => <div key={id} className="flex items-center justify-between gap-2 border-t pt-3">
      <span className="whitespace-pre-wrap text-sm">{row.name}</span>
      <span className="muted shrink-0">{row.misses} из {row.total}</span>
    </div>)}
  </section>;
}

export default function Analytics({ data, open, modes, outcomes }) {
  const [range, setRange] = useState(7);
  const latest = data.history[0]?.date;
  const start = Date.parse(latest) - (range - 1) * 86400000;
  const days = data.history.filter(day => Date.parse(day.date) >= start).reverse();
  const total = days.reduce((n, d) => n + d.items.length, 0);
  const done = days.reduce((n, d) => n + completed(d), 0);
  const earned = days.filter(d => d.earned).length;
  const resets = days.filter(d => d.reset).length;
  const spent = days.reduce((n, d) => n + d.spent, 0);
  return <>
    <section className="panel summary space-y-3">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <h2>Аналитика</h2>
        <div className="flex gap-1">{[7, 30].map(n => <Button key={n} size="sm" aria-pressed={n === range}
          variant={range === n ? "default" : "outline"} onClick={() => setRange(n)}>{n} дней</Button>)}</div>
      </div>
      {days.length ? <>
        <div className="grid grid-cols-2 gap-2">
          <div><strong className="text-3xl">{total ? Math.round(done / total * 100) + "%" : "—"}</strong>
            <p className="muted">{total ? done + " из " + total + " выполнено" : "Нет взятых решений"}</p></div>
          <div><strong className="text-3xl">+{earned}</strong><p className="muted">Дней твёрдости</p></div>
        </div>
        <p className="muted border-t pt-2">Круги · +{days.filter(gained).length} за серию · −{spent} за пропуски
          {resets > 0 && " · Сбросов: " + resets}</p>
        <p className="muted">Закрытых дней: {days.length} · Паузы исключены из процента.</p>
      </> : <p className="muted">Итоги появятся после закрытия первого дня.</p>}
    </section>
    <WeeklyProgress data={data} />
    {days.length > 0 && <>
      <Trend days={days} range={range} />
      <FrequentMisses days={days} />
      <section className="panel">
        <details className="history-log">
          <summary>История дней</summary>
          {days.slice().reverse().map(day => <details key={day.date}>
            <summary>{dateLabel(day.date)} · {outcome(day)}</summary>
            <p className="muted">{modes[day.mode]} · {day.days} дн. · {day.circles} кругов</p>
            {day.items.map(item => <p key={item.id} className="text-sm py-1 whitespace-pre-wrap">{outcomes[item.status]} · {item.name}</p>)}
            <p className="muted">Списано кругов: {day.spent} · На паузе: {day.paused.length}</p>
          </details>)}
        </details>
      </section>
    </>}
    {data.catalog.some(i => i.archived) && <section className="panel space-y-2">
      <h2>Архив решений</h2>
      {data.catalog.filter(i => i.archived).map(i => <button key={i.id} className="pick whitespace-pre-wrap" onClick={() => open("stats", i)}>{i.name}</button>)}
    </section>}
  </>;
}
