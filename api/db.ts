// Small SQL client over Neon's HTTP endpoint. No driver, so the deployed bundle stays tiny.
// Every query returns one JSON document in a column called "data".

import { connectionString } from "./profiles.ts";

type SqlReply = { rows?: { data: unknown }[]; message?: string; code?: string };

export class SqlError extends Error {
  code: string | undefined;
  constructor(message: string, code?: string) {
    super(message);
    this.code = code;
  }
}

export async function queryJson<T>(sql: string, params: unknown[] = []): Promise<T> {
  const connection = connectionString();
  // SQL_ENDPOINT is only set on a developer machine, where a local Postgres stands in for Neon.
  const endpoint = process.env.SQL_ENDPOINT ?? `https://${new URL(connection).hostname}/sql`;
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json", "Neon-Connection-String": connection },
    body: JSON.stringify({ query: sql, params }),
    signal: AbortSignal.timeout(20_000),
  });
  const reply = (await response.json()) as SqlReply;
  if (!response.ok) throw new SqlError(reply.message ?? `SQL HTTP ${response.status}`, reply.code);
  return (reply.rows?.[0]?.data ?? null) as T;
}
