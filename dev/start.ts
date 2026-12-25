// Runs the whole app on one machine: database endpoint, API and site.
//   npm run dev              uses the invented series
//   npm run dev -- --real    uses the real TVmaze
import { createServer } from "node:http";
import { createServer as createSite } from "vite";
import { startFakeTvmaze } from "./fake-tvmaze.ts";
import { startSqlServer } from "./sql-server.ts";

const real = process.argv.includes("--real");
const database = process.env.DEV_DATABASE_URL ?? "postgres://postgres@127.0.0.1:5432/tvtracker";

const second = new URL(database);
second.pathname += "_2";
const sql = await startSqlServer([database, second.href]);
process.env.SQL_ENDPOINT = sql.url;
process.env.DATABASE_URL = database;
process.env.APP_KEY ??= "dev";
process.env.PROFILES = JSON.stringify([
  { id: "one", name: "One", database: new URL(database).pathname.slice(1) },
  { id: "two", name: "Two", database: second.pathname.slice(1) },
]);
if (!real) {
  const tvmaze = await startFakeTvmaze(8788);
  process.env.TVMAZE_URL = tvmaze.url;
  process.env.VITE_TVMAZE_URL = tvmaze.url;
  process.env.VITE_CATALOG_URL = `${tvmaze.url}/catalog.json`;
}
process.env.VITE_API_URL = "http://localhost:8787";

const { default: handler } = await import("../api/index.ts");
createServer(async (incoming, outgoing) => {
  let body = "";
  for await (const chunk of incoming) body += chunk;
  const response = await handler(
    new Request(`http://localhost:8787${incoming.url}`, {
      method: incoming.method,
      headers: incoming.headers as Record<string, string>,
      body: body || undefined,
    }),
  );
  outgoing.writeHead(response.status, Object.fromEntries(response.headers));
  outgoing.end(await response.text());
}).listen(8787, "127.0.0.1");

const site = await createSite({ server: { port: 5173, strictPort: true } });
await site.listen();
console.log("Site on http://localhost:5173, password:", process.env.APP_KEY);
