// Each profile has a database of its own, so nothing one person saves can reach the other.
// PROFILES is set at deploy time, which keeps the names out of the public code:
//   [{"id":"one","name":"One","database":"neondb"},{"id":"two","name":"Two","database":"two"}]
import { AsyncLocalStorage } from "node:async_hooks";

export type Profile = { id: string; name: string; database: string };

const current = new AsyncLocalStorage<Profile>();

export function profiles(): Profile[] {
  const list = JSON.parse(process.env.PROFILES ?? "[]") as Profile[];
  if (list.length === 0) throw new Error("PROFILES is not set");
  return list;
}

/** Everything inside "action" reads and writes this profile's database only. */
export const asProfile = <T>(profile: Profile, action: () => Promise<T>) => current.run(profile, action);

/** The address of the current profile's database. Fails rather than guess whose it is. */
export function connectionString(): string {
  const profile = current.getStore();
  if (!profile) throw new Error("No profile chosen for this query");
  const url = new URL(process.env.DATABASE_URL ?? "");
  url.pathname = `/${profile.database}`;
  return url.href;
}
