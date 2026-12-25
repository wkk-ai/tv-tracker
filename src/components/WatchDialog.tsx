import { useState, type FormEvent } from "react";
import { localDay } from "../lib/format.ts";
import type { WatchDate } from "../lib/types.ts";
import { Dialog } from "./ui.tsx";

type Choice = "today" | "aired" | "pick" | "unknown";

type Props = {
  title: string;
  confirm: string;
  /** Air dates only make sense the first time through. */
  firstTime: boolean;
  initial?: Choice;
  onClose: () => void;
  onConfirm: (date: WatchDate) => void;
};

export function WatchDialog({ title, confirm, firstTime, initial = "today", onClose, onConfirm }: Props) {
  const today = localDay();
  const [choice, setChoice] = useState<Choice>(initial);
  const [day, setDay] = useState(today);

  const options: { value: Choice; label: string; hint?: string }[] = [
    { value: "today", label: "Today" },
    ...(firstTime ? [{ value: "aired" as const, label: "As each episode came out" }] : []),
    { value: "pick", label: "On another day" },
    { value: "unknown", label: "I don’t remember", hint: "Counts in the total, not in the charts" },
  ];

  function submit(event: FormEvent) {
    event.preventDefault();
    onConfirm({ today, aired: "aired", pick: day, unknown: null }[choice]);
  }

  return (
    <Dialog title={title} onClose={onClose}>
      <form onSubmit={submit}>
        <fieldset className="choices">
          <legend>When did you watch?</legend>
          {options.map(({ value, label, hint }) => (
            <label key={value}>
              <input type="radio" name="when" checked={choice === value} onChange={() => setChoice(value)} />
              <span>
                {label}
                {hint && <small>{hint}</small>}
              </span>
            </label>
          ))}
        </fieldset>
        {choice === "pick" && (
          <label className="date-field">
            Day
            <input
              type="date"
              value={day}
              min="1930-01-01"
              max={today}
              required
              onChange={(event) => setDay(event.target.value)}
            />
          </label>
        )}
        <div className="dialog-actions">
          <button type="submit" className="button primary">
            {confirm}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
