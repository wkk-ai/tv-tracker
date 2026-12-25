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
await p.getByRole("link", { name: "Find" }).click(); await p.getByLabel("Series name").fill("referee");
await p.getByRole("button", { name: "Add Referee!" }).click(); await p.getByText("Referee! added").waitFor(); ok("add", true);
await p.getByRole("button", { name: "Open" }).click(); await p.getByRole("heading", { name: "Referee!" }).waitFor(); ok("open from toast", true);
// mark one
await p.getByRole("button", { name: "Mark S01E01 as watched" }).click(); await p.getByText("S01E01 marked").waitFor(); 
await p.locator(".show-stats").getByText("1 of 34").waitFor(); ok("mark one", true);
// redate
await p.getByRole("button", { name: "Change date" }).click(); await p.getByText("I don’t remember").click();
await p.getByRole("button", { name: "Save date" }).click(); await p.getByText("seen, no date").waitFor(); ok("redate", true);
// whole series
await p.getByRole("button", { name: "Watched it all" }).click(); await p.getByRole("button", { name: "Mark as watched" }).click();
await p.locator(".show-stats").getByText("34 of 34").waitFor(); ok("whole series " + (await toast()).replace(/\n/g, " | "), true);
await p.getByRole("button", { name: "Watched it all again" }).click(); await p.getByRole("button", { name: "Count it again" }).click();
await p.locator(".show-stats dd.again").waitFor(); ok("second time: " + (await p.locator(".show-stats").innerText()).replace(/\n/g, " "), true);
await p.getByRole("button", { name: "Undo" }).click(); await p.locator(".show-stats dd", { hasText: "1×" }).waitFor(); ok("undo", true);
await p.getByRole("button", { name: "Rewatch one by one" }).click(); await p.getByRole("button", { name: "Watched S01E01" , exact: true}).first().waitFor(); ok("rewatch mode", true);
await p.getByRole("link", { name: "Watch next" }).click(); await p.getByText("watching again").waitFor(); ok("in watch next", true);
await p.goBack(); await p.getByRole("button", { name: "Remove series" }).click(); await p.locator("dialog").getByRole("button", { name: "Remove series" }).click();
await p.getByRole("heading", { name: "Library" }).waitFor(); await p.getByText("Referee! removed").waitFor(); ok("remove", (await p.getByText("Referee!", { exact: true }).count()) === 0);
await p.getByRole("button", { name: "Settings" }).click(); await p.getByLabel("Dark").check();
const dl = p.waitForEvent("download"); await p.getByRole("button", { name: "Download my history" }).click(); ok("download " + (await dl).suggestedFilename(), true);
await b.close();
