// Stands in for Neon's HTTP SQL endpoint on a developer machine, backed by a normal Postgres.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import pg from "pg";

// Neon returns dates as plain text. Do the same instead of building JavaScript dates.
pg.types.setTypeParser(1082, (value) => value);

/** Serves one or more databases. As with Neon, the caller names the database in the connection string it sends. */
export async function startSqlServer(connectionStrings: string[], port = 0) {
  const schema = await readFile(new URL("../db/schema.sql", import.meta.url), "utf8");
  const pools = new Map(connectionStrings.map((text) => [new URL(text).pathname, new pg.Pool({ connectionString: text })]));
  for (const pool of pools.values()) await pool.query(schema);
  const server = createServer(async (request, response) => {
    // Only the API calls this. Refusing browsers keeps other websites away from the local database.
    if (request.headers.origin) return void response.writeHead(403).end();
    let text = "";
    for await (const chunk of request) text += chunk;
    const { query, params } = JSON.parse(text) as { query: string; params: unknown[] };
    const pool = pools.get(new URL(String(request.headers["neon-connection-string"])).pathname);
    try {
      if (!pool) throw new Error("Unknown database");
      const result = await pool.query(query, params);
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify({ rows: result.rows }));
    } catch (error) {
      const { message, code } = error as pg.DatabaseError;
      response.writeHead(400, { "content-type": "application/json" });
      response.end(JSON.stringify({ message, code }));
    }
  });
  await new Promise<void>((resolve) => server.listen(port, "127.0.0.1", resolve));
  const address = server.address() as { port: number };
  return {
    url: `http://127.0.0.1:${address.port}/sql`,
    pools: [...pools.values()],
    async stop() {
      await new Promise((resolve) => server.close(resolve));
      await Promise.all([...pools.values()].map((pool) => pool.end()));
    },
  };
}
