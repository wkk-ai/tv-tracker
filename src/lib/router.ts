import { useSyncExternalStore } from "react";

// Addresses live after the "#", because GitHub Pages only serves one page.
const subscribe = (listener: () => void) => {
  window.addEventListener("hashchange", listener);
  return () => window.removeEventListener("hashchange", listener);
};
const current = () => window.location.hash.slice(1) || "/";

export function useRoute() {
  const [path = "/", query = ""] = useSyncExternalStore(subscribe, current).split("?");
  return { path, query: new URLSearchParams(query) };
}

/** Changes one value in the address without adding a step to the Back button. */
export function setQuery(name: string, value: string | null) {
  const [path = "/", query = ""] = current().split("?");
  const params = new URLSearchParams(query);
  if (value) params.set(name, value);
  else params.delete(name);
  const text = params.toString();
  window.history.replaceState(null, "", `#${path}${text ? `?${text}` : ""}`);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}
