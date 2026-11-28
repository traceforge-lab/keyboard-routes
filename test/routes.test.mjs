import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { loadPlaywright } from "../src/playwright.mjs";
import { ConfigError, loadRoutes, runRoutes } from "../src/routes.mjs";

const examples = new URL("../examples/app/", import.meta.url).pathname;
const hasBrowser = await loadPlaywright().then((pw) => Boolean(pw.chromium), () => false);
const browser = { skip: !hasBrowser && "Playwright is not installed" };
const out = () => mkdtemp(join(tmpdir(), "kr-"));

test("unknown steps are rejected before a browser starts", async () => {
  const dir = await out();
  const file = join(dir, "r.json");
  await writeFile(file, JSON.stringify({ baseURL: "http://x", routes: [{ name: "a", steps: [{ click: "#x" }] }] }));
  await assert.rejects(loadRoutes(file), ConfigError);
});

test("the accessible example passes every route", browser, async () => {
  const report = await runRoutes(join(examples, "routes.json"), { outDir: await out() });
  assert.equal(report.status, "pass", JSON.stringify(report.routes.map((r) => r.failure)));
  const menu = report.routes.find((route) => route.route === "account-menu");
  assert.equal(menu.trail.at(-1).focus, 'button#menu-button "Conta"');
});

test("the buggy dialog leaks focus and does not return it", browser, async () => {
  const report = await runRoutes(join(examples, "routes-buggy.json"), { outDir: await out() });
  const byName = Object.fromEntries(report.routes.map((route) => [route.route, route]));
  assert.equal(byName["cancel-dialog"].failure.kind, "focus_escaped");
  assert.equal(byName["dialog-returns-focus"].failure.kind, "focus_lost");
  assert.match(byName["dialog-returns-focus"].reproduce, /Tab → Tab → Enter → Enter$/);
  assert.equal(byName["account-menu"].status, "pass");
  assert.ok(byName["cancel-dialog"].screenshot);
});

test("unreachable targets and missing focus indicators are reported", browser, async () => {
  const dir = await out();
  await writeFile(join(dir, "page.html"), `<!doctype html><style>*:focus{outline:none}</style>
    <button id="a">A</button><span id="b" class="fake">B</span>`);
  await writeFile(join(dir, "r.json"), JSON.stringify({
    baseURL: `file://${dir}/`,
    requireVisibleFocus: true,
    routes: [
      { name: "no-ring", path: "page.html", steps: [{ tabTo: "#a" }] },
      { name: "span", path: "page.html", steps: [{ tabTo: "#b", max: 3 }] },
    ],
  }));
  const report = await runRoutes(join(dir, "r.json"), { outDir: dir });
  assert.equal(report.routes[0].failure.kind, "no_visible_focus");
  assert.equal(report.routes[1].failure.kind, "unreachable");
});
