// Clicks through the main actions in a real browser. Start "npm run dev" and "node dev/seed.ts" first.
import { chromium } from "playwright-core";
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
const p = await ctx.newPage(); p.setDefaultTimeout(5000);
p.on("console", (m) => m.type() === "error" && console.log("CONSOLE", m.text())); p.on("pageerror", (e) => console.log("PAGEERROR", e.message));
const ok = (name, cond) => console.log(cond ? "ok  " : "FAIL", name);
const toast = () => p.locator(".toast").innerText();
await p.goto("http://localhost:5173/");
await p.getByLabel("Password").fill("wrong"); await p.getByRole("button", { name: "Open" }).click();
await p.getByText("Wrong password").waitFor(); ok("wrong password message", true);
await p.getByLabel("Password").fill("dev"); await p.getByRole("button", { name: "Open" }).click();
await p.getByRole("heading", { name: "Who is watching?" }).waitFor(); ok("login asks who is watching", true);
await p.getByRole("button", { name: "One" }).click(); await p.getByRole("heading", { name: "Watch next" }).waitFor(); ok("first profile", true);
await p.reload(); await p.getByRole("heading", { name: "Watch next" }).waitFor(); ok("profile remembered", true);
// find + add
await p.getByRole("link", { name: "Browse", exact: true }).click(); await p.getByRole("button", { name: "Add Referee!" }).waitFor();
await p.getByLabel("Genre").selectOption("Sports"); ok("genre", (await p.locator(".pick").count()) === 1); await p.getByLabel("Genre").selectOption("");
await p.getByLabel("Series name").pressSequentially("referee! ");
await p.getByRole("button", { name: "Add Referee!" }).click(); await p.getByText("Referee! added").waitFor(); ok("add", true);
await p.getByRole("button", { name: "Open", exact: true }).click(); await p.getByRole("heading", { name: "Referee!" }).waitFor(); ok("open from toast", true);
// mark one
await p.getByRole("button", { name: "Mark S01E01 as watched" }).click(); await p.getByText("S01E01 marked").waitFor(); 
await p.locator(".show-stats").getByText("1 of 34").waitFor(); ok("mark one", true);
// redate
await p.getByRole("button", { name: "Change date" }).click(); await p.getByText("I don’t remember").click();
await p.getByRole("button", { name: "Save date" }).click(); await p.getByText("seen, no date").waitFor(); ok("redate", true);
// double tap counts once, and a lost answer is repeated without counting twice
await p.getByRole("button", { name: "Mark S01E02 as watched" }).dblclick(); await p.waitForTimeout(1500);
ok("double tap counts once", (await p.getByRole("group", { name: "S01E02 viewings" }).innerText()).trim() === "1×");
let lost = 0;
await p.route("**/shows/9/watches*", async (route) => { if (route.request().method() === "POST" && lost++ === 0) { await route.fetch(); await route.abort(); } else await route.continue(); });
await p.getByRole("button", { name: "Mark S01E03 as watched" }).click(); await p.getByText("S01E03 marked").waitFor();
await p.waitForTimeout(1200); ok("lost answer counts once", (await p.getByRole("group", { name: "S01E03 viewings" }).innerText()).trim() === "1×");
await p.unroute("**/shows/9/watches*");
await p.route("**/shows/9/watches*", (route) => route.abort());
await p.getByRole("button", { name: "Mark S01E04 as watched" }).click(); await p.getByRole("button", { name: "Try again" }).waitFor();
ok("failed mark is taken back", await p.getByRole("button", { name: "Mark S01E04 as watched" }).isVisible());
await p.unroute("**/shows/9/watches*"); await p.waitForTimeout(1000);
await p.getByRole("button", { name: "Try again" }).click(); await p.getByText("S01E04 marked").waitFor(); ok("try again", true);
// two failures are repeated together
await p.waitForTimeout(1200); await p.route("**/shows/9/watches*", (route) => route.abort());
await p.getByRole("button", { name: "Mark S01E05 as watched" }).click(); await p.getByRole("button", { name: "Mark S01E06 as watched" }).click();
await p.getByText("2 changes not saved").waitFor(); await p.unroute("**/shows/9/watches*"); await p.waitForTimeout(1200);
await p.getByRole("button", { name: "Try again" }).click(); await p.locator(".show-stats").getByText("6 of 34").waitFor(); ok("two failures repeated", true);
// a removal whose answer got lost must not be repeated, or it takes an older viewing too
await p.waitForTimeout(1200); await p.getByRole("group", { name: "S01E05 viewings" }).getByRole("button").last().click(); await p.getByText("S01E05 marked, 2× now").waitFor(); await p.waitForTimeout(1200);
await p.route("**/shows/9/watches*", async (route) => { await route.fetch(); await route.abort(); });
await p.getByRole("group", { name: "S01E05 viewings" }).getByRole("button").first().click(); await p.locator(".toast").getByText("marked").waitFor({ state: "detached" });
await p.waitForTimeout(1500); await p.unroute("**/shows/9/watches*");
ok("lost removal is not repeated", (await p.getByRole("button", { name: "Try again" }).count()) === 0 && (await p.getByRole("group", { name: "S01E05 viewings" }).innerText()).trim() === "1×");
// whole series
await p.getByRole("button", { name: "Mark all watched" }).click(); await p.getByRole("button", { name: "Mark as watched" }).click();
await p.locator(".show-stats").getByText("34 of 34").waitFor(); ok("whole series " + (await toast()).replace(/\n/g, " | "), true);
await p.getByRole("button", { name: "Mark all again" }).click(); await p.getByRole("button", { name: "Count it again" }).click();
await p.locator(".show-stats dd.again").waitFor(); ok("second time: " + (await p.locator(".show-stats").innerText()).replace(/\n/g, " "), true);
await p.getByRole("button", { name: "Undo", exact: true }).click(); await p.locator(".show-stats dd", { hasText: "1×" }).waitFor(); ok("undo", true);
await p.getByRole("button", { name: "Start rewatch" }).click(); await p.getByRole("button", { name: "Mark S01E01 watched", exact: true }).first().waitFor(); ok("rewatch mode", true);
await p.getByRole("link", { name: "Watch next" }).click(); await p.getByText("Rewatch", { exact: true }).waitFor(); ok("in watch next", true);
await p.goBack(); await p.getByRole("button", { name: "Remove series" }).click(); await p.locator("dialog").getByRole("button", { name: "Remove series" }).click();
await p.getByRole("heading", { name: "Library" }).waitFor(); await p.getByText("Referee! removed").waitFor(); ok("remove", (await p.getByText("Referee!", { exact: true }).count()) === 0);
await p.getByRole("button", { name: "Settings" }).click(); await p.getByLabel("Dark").check();
const dl = p.waitForEvent("download"); await p.getByRole("button", { name: "Download my history" }).click(); ok("download " + (await dl).suggestedFilename(), true);
// a first visit: pick from posters, read about one, and mark one as seen at once
const first = await b.newContext({ viewport: { width: 390, height: 844 } }); const q = await first.newPage(); q.setDefaultTimeout(5000);
await q.addInitScript(() => localStorage.setItem("rerun-key", "dev"));
await q.addInitScript(() => localStorage.setItem("rerun-profile", JSON.stringify({ id: "two", name: "Two" })));
const mine = []; // An empty library, whatever the test database holds.
await q.route("**/library?*", async (route) => { const answer = await route.fetch(); const all = await answer.json(); await route.fulfill({ response: answer, json: all.filter((show) => mine.includes(show.id)) }); });
await q.goto("http://localhost:5173/"); await q.getByRole("heading", { name: "Pick what you watch" }).waitFor(); ok("empty app offers posters", (await q.locator(".pick").count()) > 5);
mine.push(9); await q.getByRole("button", { name: /^Referee!/ }).click(); await q.getByText("34 episodes, 18 h 8 min").waitFor(); ok("details", true);
await q.getByRole("button", { name: "Seen it all" }).click(); await q.getByText("Referee!: 34 episodes marked").waitFor(); ok("seen it all", true);
await q.getByRole("button", { name: "Done, 1 series" }).click(); await q.getByRole("heading", { name: "Watch next" }).waitFor(); ok("done picking", true);
await q.evaluate(() => fetch("http://localhost:8787/shows/9", { method: "DELETE", headers: { "x-app-key": "dev", "x-profile": "two" } }));
// switching profiles in one browser: separate series and theme, and the last choice stays
const both = await b.newContext({ viewport: { width: 390, height: 844 }, colorScheme: "light" }); const s = await both.newPage(); s.setDefaultTimeout(5000);
const theme = () => s.evaluate(() => document.documentElement.dataset.theme ?? "auto"); const sent = []; s.on("request", (r) => r.url().includes(":8787") && r.method() !== "OPTIONS" && sent.push(r.headers()["x-profile"]));
await s.goto("http://localhost:5173/"); await s.evaluate(() => { localStorage.setItem("rerun-key", "dev"); localStorage.setItem("rerun-theme", "dark"); }); await s.reload();
await s.getByRole("button", { name: "One" }).click(); await s.getByRole("heading", { name: "Watch next" }).waitFor(); ok("old theme goes to the first who picks", (await theme()) === "dark");
await s.getByRole("link", { name: "Library" }).click(); await s.getByRole("heading", { name: "Library" }).waitFor(); await s.locator(".posters li").first().waitFor(); ok("one has series", true);
await s.getByRole("button", { name: /Switch profile, now One/ }).click(); sent.length = 0; await s.getByRole("button", { name: "Two" }).click();
await s.getByRole("heading", { name: "Pick what you watch" }).waitFor(); ok("two starts empty, with a theme of its own", (await theme()) === "auto");
await s.waitForLoadState("networkidle"); ok("after switching, every request is for two", sent.length > 2 && sent.every((id) => id === "two"));
await s.reload(); await s.getByRole("button", { name: /now Two/ }).waitFor(); ok("two is remembered", true);
await s.evaluate(() => localStorage.setItem("rerun-profile", JSON.stringify({ id: "gone", name: "Gone" }))); await s.reload();
await s.getByRole("heading", { name: "Who is watching?" }).waitFor(); ok("a removed profile asks again", true);
await b.close();
