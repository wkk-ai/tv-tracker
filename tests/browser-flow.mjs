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
await p.getByRole("heading", { name: "Watch next" }).waitFor(); ok("login", true);
// find + add
await p.getByRole("link", { name: "Find" }).click(); await p.getByLabel("Series name").pressSequentially("referee! ");
await p.getByRole("button", { name: "Add Referee!" }).click(); await p.getByText("Referee! added").waitFor(); ok("add", true);
await p.getByRole("button", { name: "Open" }).click(); await p.getByRole("heading", { name: "Referee!" }).waitFor(); ok("open from toast", true);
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
await b.close();
