import { ChartNoAxesColumn, Compass, LibraryBig, Play, Settings } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { mutate } from "swr";
import { KeyGate } from "./components/KeyGate.tsx";
import { SettingsDialog } from "./components/SettingsDialog.tsx";
import { ToastProvider } from "./components/Toast.tsx";
import { WatchProvider } from "./components/Watch.tsx";
import { api, hasKey, setKey } from "./lib/api.ts";
import { refresh } from "./lib/data.ts";
import { localDay } from "./lib/format.ts";
import { useRoute } from "./lib/router.ts";
import { Browse } from "./pages/Browse.tsx";
import { Library } from "./pages/Library.tsx";
import { ShowPage } from "./pages/ShowPage.tsx";
import { Trends } from "./pages/Trends.tsx";
import { WatchNext } from "./pages/WatchNext.tsx";

const TABS = [
  { path: "/", label: "Watch next", Icon: Play },
  { path: "/library", label: "Library", Icon: LibraryBig },
  { path: "/trends", label: "Trends", Icon: ChartNoAxesColumn },
  { path: "/browse", label: "Browse", Icon: Compass },
];

function Page({ path }: { path: string }) {
  const show = /^\/show\/(\d+)$/.exec(path);
  if (show) return <ShowPage key={show[1]} id={Number(show[1])} />;
  if (path === "/library") return <Library />;
  if (path === "/trends") return <Trends />;
  if (path === "/browse") return <Browse />;
  return <WatchNext />;
}

/** Asks TVmaze for new episodes: once a day, also when the app was left open overnight. */
function useDailySync(active: boolean) {
  const lastDay = useRef<string | null>(null);

  const syncOnce = useEffectEvent(async () => {
    const today = localDay();
    if (!active || document.hidden || lastDay.current === today) return;
    lastDay.current = today;
    let changed = false;
    try {
      // The server checks ten series at a time.
      for (let round = 0; round < 60; round++) {
        const { updated, more } = await api.sync();
        changed ||= updated > 0;
        if (!more) break;
      }
    } catch {
      // The library still works with the episodes it already has.
    }
    if (changed) await refresh();
  });

  useEffect(() => {
    void syncOnce();
    const onVisible = () => void syncOnce();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [active]);
}

export function App() {
  const [unlocked, setUnlocked] = useState(hasKey);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const { path } = useRoute();
  const section = path.startsWith("/show/") ? "/library" : path;
  const main = useRef<HTMLElement>(null);
  const previousPath = useRef(path);

  function lock() {
    setKey(null);
    setSettingsOpen(false);
    setUnlocked(false);
    void mutate(() => true, undefined, { revalidate: false });
  }

  useEffect(() => {
    window.addEventListener("rerun-locked", lock);
    return () => window.removeEventListener("rerun-locked", lock);
  }, []);

  // A new page starts at the top, and screen readers move there too.
  useEffect(() => {
    if (previousPath.current === path) return;
    previousPath.current = path;
    window.scrollTo(0, 0);
    main.current?.focus({ preventScroll: true });
  }, [path]);

  useDailySync(unlocked);

  if (!unlocked) return <KeyGate onUnlock={() => setUnlocked(true)} />;

  return (
    <ToastProvider>
      <a className="skip-link" href="#main" onClick={(event) => (event.preventDefault(), main.current?.focus())}>
        Skip to content
      </a>
      <header className="top">
        <div className="top-inner">
          <a className="logo" href="#/">
            <img src="./icon.svg" alt="" width={28} height={28} />
            TV Time
          </a>
          <nav className="tabs" aria-label="Main">
            {TABS.map(({ path: target, label, Icon }) => (
              <a key={target} href={`#${target}`} aria-current={section === target ? "page" : undefined}>
                <Icon size={18} aria-hidden="true" />
                <span>{label}</span>
              </a>
            ))}
          </nav>
          <button
            type="button"
            className="icon-button tip-left"
            aria-label="Settings"
            data-tip="Settings"
            onClick={() => setSettingsOpen(true)}
          >
            <Settings size={20} aria-hidden="true" />
          </button>
        </div>
      </header>
      <main ref={main} id="main" tabIndex={-1}>
        <WatchProvider>
          <Page path={path} />
        </WatchProvider>
      </main>
      <footer className="credit">
        Series data and pictures from <a href="https://www.tvmaze.com">TVmaze</a>, under{" "}
        <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA</a>.
      </footer>
      {settingsOpen && <SettingsDialog onClose={() => setSettingsOpen(false)} onLock={lock} />}
    </ToastProvider>
  );
}
