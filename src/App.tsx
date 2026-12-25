import { ChartNoAxesColumn, LibraryBig, Play, Search, Settings } from "lucide-react";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { mutate } from "swr";
import { KeyGate } from "./components/KeyGate.tsx";
import { SettingsDialog } from "./components/SettingsDialog.tsx";
import { ToastProvider } from "./components/Toast.tsx";
import { WatchProvider } from "./components/Watch.tsx";
import { Loading } from "./components/ui.tsx";
import { api, hasKey, setKey } from "./lib/api.ts";
import { refresh } from "./lib/data.ts";
import { useRoute } from "./lib/router.ts";
import { Find } from "./pages/Find.tsx";
import { Library } from "./pages/Library.tsx";
import { ShowPage } from "./pages/ShowPage.tsx";
import { WatchNext } from "./pages/WatchNext.tsx";

const Trends = lazy(() => import("./pages/Trends.tsx"));

const TABS = [
  { path: "/", label: "Watch next", Icon: Play },
  { path: "/library", label: "Library", Icon: LibraryBig },
  { path: "/trends", label: "Trends", Icon: ChartNoAxesColumn },
  { path: "/find", label: "Find", Icon: Search },
];

function Page({ path }: { path: string }) {
  const show = /^\/show\/(\d+)$/.exec(path);
  if (show) return <ShowPage key={show[1]} id={Number(show[1])} />;
  if (path === "/library") return <Library />;
  if (path === "/trends") return <Trends />;
  if (path === "/find") return <Find />;
  return <WatchNext />;
}

/** Asks TVmaze for new episodes, once each time the app opens. */
function useDailySync(active: boolean) {
  const started = useRef(false);
  useEffect(() => {
    if (!active || started.current) return;
    started.current = true;
    api.sync().then(
      ({ updated }) => (updated > 0 ? refresh() : undefined),
      () => undefined, // The library still works with yesterday's episode list.
    );
  }, [active]);
}

export function App() {
  const [unlocked, setUnlocked] = useState(hasKey);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const { path } = useRoute();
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
            Rerun
          </a>
          <nav className="tabs" aria-label="Main">
            {TABS.map(({ path: target, label, Icon }) => (
              <a key={target} href={`#${target}`} aria-current={path === target ? "page" : undefined}>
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
      <main ref={main} tabIndex={-1}>
        <WatchProvider>
          <Suspense fallback={<Loading />}>
            <Page path={path} />
          </Suspense>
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
