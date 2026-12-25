import useSWR from "swr";
import { request } from "../lib/api.ts";
import type { Profile } from "../lib/profile.ts";
import { Loading, Problem } from "./ui.tsx";

export const Avatar = ({ name }: { name: string }) => (
  <span className="avatar" aria-hidden="true">
    {name.slice(0, 1).toUpperCase()}
  </span>
);

type Props = { current: Profile | null; onPick: (profile: Profile) => void };

export function ProfileGate({ current, onPick }: Props) {
  // An array key keeps it out of the refresh that follows every change.
  const { data, error, mutate } = useSWR(["profiles"], () => request<Profile[]>("/profiles"));
  return (
    <main className="gate">
      <div className="profiles">
        <h1>Who is watching?</h1>
        {error && !data ? (
          <Problem error={error as Error} onRetry={() => void mutate()} />
        ) : !data ? (
          <Loading />
        ) : (
          <ul>
            {data.map((profile) => (
              <li key={profile.id}>
                <button type="button" aria-current={profile.id === current?.id || undefined} onClick={() => onPick(profile)}>
                  <Avatar name={profile.name} />
                  {profile.name}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}
