export type Profile = { id: string; name: string };

const PROFILE = "rerun-profile";
const OLD_THEME = "rerun-theme";
const themeKey = (profile: Profile) => `rerun-theme:${profile.id}`; // index.html reads it too.

/** Private browsing can block storage. The choice then lasts until the page closes. */
function stored(name: string): string | null {
  try {
    return localStorage.getItem(name);
  } catch {
    return null;
  }
}
function store(name: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(name);
    else localStorage.setItem(name, value);
  } catch {
    // See above.
  }
}

function lastProfile(): Profile | null {
  try {
    const found = JSON.parse(stored(PROFILE) ?? "null") as Partial<Profile> | null;
    return found?.id && found.name ? { id: found.id, name: found.name } : null;
  } catch {
    return null;
  }
}

// Read once: another tab that switches profile must not change where this one saves.
let profile = lastProfile();

export const currentProfile = () => profile;

export function setProfile(next: Profile | null) {
  profile = next;
  store(PROFILE, next && JSON.stringify(next));
  if (!next) return;
  // The theme from before profiles goes to whoever picks first on this browser.
  const old = stored(OLD_THEME);
  if (old && !stored(themeKey(next))) store(themeKey(next), old);
  store(OLD_THEME, null);
  showTheme(stored(themeKey(next)));
}

function showTheme(theme: string | null) {
  if (theme === "light" || theme === "dark") document.documentElement.dataset.theme = theme;
  else delete document.documentElement.dataset.theme;
}

export function setTheme(theme: string) {
  showTheme(theme);
  if (profile) store(themeKey(profile), theme);
}
