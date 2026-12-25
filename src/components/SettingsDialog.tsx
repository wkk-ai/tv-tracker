import { useState } from "react";
import { request } from "../lib/api.ts";
import { localDay } from "../lib/format.ts";
import { useToast } from "./Toast.tsx";
import { Dialog } from "./ui.tsx";

const THEMES = [
  { value: "auto", label: "Automatic" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

function applyTheme(theme: string) {
  if (theme === "auto") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem("rerun-theme", theme);
  } catch {
    // The choice then lasts until the page closes.
  }
}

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
      link.download = `rerun-${localDay()}.json`;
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
        <legend>Colours</legend>
        {THEMES.map(({ value, label }) => (
          <label key={value}>
            <input
              type="radio"
              name="theme"
              value={value}
              checked={theme === value}
              onChange={() => {
                setTheme(value);
                applyTheme(value);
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
          Lock this device
        </button>
      </div>
    </Dialog>
  );
}
