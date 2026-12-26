import { Input } from "./ui/input";
import { Label } from "./ui/label";

export default function GoalStart({ value, onChange }) {
  return (
    <div className="space-y-1">
      <Label htmlFor="goal-start" className="text-xs">Дата начала</Label>
      <Input
        id="goal-start"
        type="date"
        min="0001-01-01"
        max="9998-12-31"
        className="h-10 min-w-0 text-base"
        value={value || ""}
        onChange={(event) => onChange(event.target.value || null)}
      />
      <p className="text-xs text-muted-foreground">
        {value ? "До этой даты показатель не участвует в отчётах." : "Без даты отсчёт идёт с начала текущего периода."}
      </p>
    </div>
  );
}
