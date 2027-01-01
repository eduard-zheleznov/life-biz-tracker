import React from "react";

const labelDate = value => new Date(value + "T12:00:00Z").toLocaleDateString("ru-RU", {
  day: "numeric", month: "short", timeZone: "UTC",
});
const labels = {success: "Успешная неделя", met: "Нормы выполнены", pending: "В процессе", missed: "Не достигнут минимум", untracked: "Нет учёта"};
const tone = {success: "text-emerald-700", met: "text-emerald-700", pending: "text-slate-600", missed: "text-rose-700", untracked: "text-slate-600"};

function Group({ group, data, counts = true }) {
  const name = data.tracker_spheres.find(s => s.id === group.tracker_id)?.name || group.name;
  return <div className="weekly-group space-y-2">
    <div className="flex flex-wrap justify-between items-baseline gap-1">
      <h3 className="min-w-0">{name}</h3>
      {counts && <span className={"text-xs font-medium " + tone[group.status]}>{labels[group.status]}</span>}
    </div>
    {group.items.map(item => <div key={item.id}>
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="weekly-name">{item.name}</span>
        <strong className="tabular-nums shrink-0">{counts ? item.done + " / " : ""}{item.quota}{!counts && " ×"}</strong>
      </div>
      {counts && <progress className={item.done >= item.quota ? "complete" : ""} value={Math.min(item.done, item.quota)}
        max={item.quota} aria-label={item.name + " — недельная норма"} />}
    </div>)}
    {counts && group.status === "met" && <p className="muted">Зачёт после закрытия воскресенья.</p>}
  </div>;
}

export default function WeeklyProgress({ data, compact = false }) {
  const weekly = data.weekly;
  if (!weekly || (!weekly.current.groups.length && weekly.next_groups === null && !weekly.history.length)) return null;
  const current = weekly.current;
  const latest = weekly.history[0];
  return <section className="panel space-y-3" aria-label="Недельные нормы">
    <div className="flex justify-between items-baseline flex-wrap gap-1">
      <h2>Недельные нормы</h2>
      <span className="muted">{labelDate(current.start)} — {labelDate(current.end)}</span>
    </div>
    {current.groups.length ? current.groups.map(group => <Group key={group.id} data={data} group={group} />)
      : <p className="muted">На эту неделю нормы не заданы. Она не считается неудачной.</p>}
    {latest && !latest.closed && <details className="history-log">
      <summary>Предыдущая неделя ещё открыта</summary>
      {latest.groups.map(group => <Group key={group.id} group={group} data={data} />)}
    </details>}
    {weekly.next_groups !== null && <details className="history-log" open={!current.groups.length}>
      <summary>Изменения с {labelDate(weekly.next_start)}</summary>
      {weekly.next_groups.length ? weekly.next_groups.map(group => <Group key={group.id} group={group} data={data} counts={false} />)
        : <p className="muted">Нормы отключатся со следующей недели.</p>}
    </details>}
    {!compact && <>
      <div className="weekly-group space-y-2">
        <h3>Успешные недели · {weekly.year}</h3>
        {weekly.annual.length ? weekly.annual.map(group => <div key={group.id} className="flex items-baseline justify-between gap-2">
          <span className="text-sm weekly-name">{data.tracker_spheres.find(s => "tracker:" + s.id === group.id)?.name || group.name}</span>
          <strong className="tabular-nums shrink-0">{group.success} / {weekly.year_weeks}</strong>
        </div>) : <p className="muted">Пока нет зачтённых недель.</p>}
        <p className="muted">Успешная неделя — все нормы сферы достигнуты. Паузы не добавляют выполнений; недельная история не меняется при редактировании норм.</p>
      </div>
      {weekly.history.length > 0 && <details className="history-log">
        <summary>История недель</summary>
        {weekly.history.map(week => <details key={week.start}>
          <summary>{labelDate(week.start)} — {labelDate(week.end)} · {week.year} · {week.groups.filter(g => g.status === "success").length} из {week.groups.length}</summary>
          {week.groups.map(group => <Group key={group.id} group={group} data={data} />)}
        </details>)}
      </details>}
    </>}
    {compact && current.groups.length > 0 && <p className="muted">Учитываются отметки с понедельника по воскресенье.</p>}
  </section>;
}
