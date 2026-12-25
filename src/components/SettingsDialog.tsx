import { useState } from "react";
import { request } from "../lib/api.ts";
import { localDay } from "../lib/format.ts";
import { currentProfile, setTheme as saveTheme } from "../lib/profile.ts";
import { useToast } from "./Toast.tsx";
import { Dialog } from "./ui.tsx";

const THEMES = [
  { value: "auto", label: "Automatic" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

export function SettingsDialog({ onClose, onLock }: { onClose: () => void; onLock: () => void }) {
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme ?? "auto");
  const [busy, setBusy] = useState(false);
  const notify = useToast();

  async function download() {
    setBusy(true);
    try {
      const data = await request<unknown>("/export");
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `tv-time-${currentProfile()?.id}-${localDay()}.json`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      onClose();
      notify((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog title="Settings" onClose={onClose}>
      <fieldset className="segmented">
        <legend>Theme</legend>
        {THEMES.map(({ value, label }) => (
          <label key={value}>
            <input
              type="radio"
              name="theme"
              value={value}
              checked={theme === value}
              onChange={() => {
                setTheme(value);
                saveTheme(value);
              }}
            />
            <span>{label}</span>
          </label>
        ))}
      </fieldset>
      <div className="dialog-actions">
        <button type="button" className="button" onClick={download} disabled={busy}>
          {busy ? "Preparing…" : "Download my history"}
        </button>
        <button type="button" className="button" onClick={onLock}>
          Log out
        </button>
      </div>
    </Dialog>
  );
}
