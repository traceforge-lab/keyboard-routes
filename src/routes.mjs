// Replay keyboard-only routes and record every focus change.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { loadPlaywright } from "./playwright.mjs";
import { ConfigError, startServer } from "./server.mjs";

export { ConfigError };

const STEPS = ["tabTo", "press", "type", "expectFocus", "expectFocusWithin", "trap", "expectText", "expectVisible", "expectHidden"];

export async function loadRoutes(path) {
  let config;
  try {
    config = JSON.parse(await readFile(path, "utf8"));
  } catch (error) {
    throw new ConfigError(`${path}: ${error.message}`);
  }
  if (!Array.isArray(config.routes) || config.routes.length === 0) throw new ConfigError(`${path}: 'routes' must be a nonempty list`);
  if (!config.baseURL && !config.server) throw new ConfigError(`${path}: set 'baseURL' or a 'server' to start`);
  for (const route of config.routes) {
    if (!route.name) throw new ConfigError("every route needs a 'name'");
    (route.steps ?? []).forEach((step, index) => {
      if (!STEPS.some((name) => name in step)) {
        throw new ConfigError(`${route.name} step ${index + 1}: expected one of ${STEPS.join(", ")}`);
      }
    });
  }
  return config;
}

// Runs in the page: describe the focused element, or null when focus is on the document.
function focusInfo() {
  const el = document.activeElement;
  if (!el || el === document.body || el === document.documentElement) return null;
  const byIds = (ids) => ids.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? "").join(" ");
  const name =
    el.getAttribute("aria-label") ||
    (el.getAttribute("aria-labelledby") && byIds(el.getAttribute("aria-labelledby"))) ||
    (el.labels?.[0]?.textContent) ||
    el.textContent ||
    el.getAttribute("placeholder") ||
    el.getAttribute("title") ||
    "";
  let label = el.tagName.toLowerCase();
  if (el.id) label += `#${el.id}`;
  const style = getComputedStyle(el);
  const outline = style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0;
  const shadow = style.boxShadow && style.boxShadow !== "none";
  return {
    label,
    role: el.getAttribute("role") ?? null,
    name: name.replace(/\s+/g, " ").trim().slice(0, 60),
    visibleFocus: Boolean(outline || shadow),
  };
}

const show = (focus) => (focus ? `${focus.label}${focus.name ? ` "${focus.name}"` : ""}` : "(document body)");

export async function runRoutes(routesPath, options = {}) {
  const file = resolve(routesPath);
  const config = await loadRoutes(file);
  const baseDir = dirname(file);
  const outDir = resolve(options.outDir ?? join(process.cwd(), "keyboard-routes-report"));
  await mkdir(outDir, { recursive: true });
  const server = config.server ? await startServer(config.server, baseDir) : null;
  const baseURL = server ? server.fill(config.baseURL ?? "http://127.0.0.1:{port}") : config.baseURL;
  const { chromium } = await loadPlaywright();
  const browser = await chromium.launch();
  const results = [];
  const only = options.route;

  try {
    for (const route of config.routes) {
      if (only && route.name !== only) continue;
      const context = await browser.newContext({ baseURL, viewport: route.viewport ?? config.viewport ?? { width: 1280, height: 800 } });
      const page = await context.newPage();
      const trail = [];
      const warnings = [];
      const result = { route: route.name, status: "pass" };
      let current = null;

      const focus = () => page.evaluate(focusInfo);
      const record = async (key) => {
        current = await focus();
        trail.push({ key, focus: show(current) });
        if (current && !current.visibleFocus && !warnings.some((warning) => warning.element === current.label)) {
          warnings.push({ kind: "no_visible_focus", element: current.label, after: trail.length });
        }
        return current;
      };
      const press = async (key) => {
        const before = current;
        await page.keyboard.press(key);
        await page.waitForTimeout(config.settleMs ?? 50);
        const after = await record(key);
        if (!["Tab", "Shift+Tab"].includes(key) && before && !after && !config.allowFocusLoss) {
          throw new RouteFailure("focus_lost", `focus moved to the document body after ${key} (was on ${show(before)})`);
        }
        return after;
      };
      const matches = (selector) => page.evaluate((sel) => document.activeElement?.matches(sel) ?? false, selector);
      const within = (selector) => page.evaluate((sel) => Boolean(document.activeElement?.closest(sel)), selector);
      const poll = async (check, timeout = 1000) => {
        const deadline = Date.now() + timeout;
        while (!(await check())) {
          if (Date.now() > deadline) return false;
          await page.waitForTimeout(50);
        }
        return true;
      };

      try {
        await page.goto(route.path ?? "/", { waitUntil: "load" });
        if (route.waitFor) await page.waitForSelector(route.waitFor);
        for (const [index, step] of (route.steps ?? []).entries()) {
          result.step = index + 1;
          if ("tabTo" in step) {
            const key = step.shift ? "Shift+Tab" : "Tab";
            const max = step.max ?? 25;
            let found = await matches(step.tabTo);
            for (let count = 0; !found && count < max; count += 1) {
              await press(key);
              found = await matches(step.tabTo);
            }
            if (!found) throw new RouteFailure("unreachable", `${step.tabTo} was not reached within ${max} ${key} presses`);
          } else if ("press" in step) {
            for (let count = 0; count < (step.times ?? 1); count += 1) await press(step.press);
          } else if ("type" in step) {
            await page.keyboard.type(String(step.type));
            trail.push({ key: `type ${JSON.stringify(step.type)}`, focus: show(current) });
          } else if ("expectFocus" in step) {
            if (!(await poll(() => matches(step.expectFocus)))) {
              throw new RouteFailure("wrong_focus", `expected focus on ${step.expectFocus}, found ${show(await focus())}`);
            }
          } else if ("expectFocusWithin" in step) {
            if (!(await poll(() => within(step.expectFocusWithin)))) {
              throw new RouteFailure("wrong_focus", `expected focus inside ${step.expectFocusWithin}, found ${show(await focus())}`);
            }
          } else if ("trap" in step) {
            const presses = step.presses ?? 6;
            for (const key of [...Array(presses).fill("Tab"), ...Array(presses).fill("Shift+Tab")]) {
              await press(key);
              if (!(await within(step.trap))) {
                throw new RouteFailure("focus_escaped", `focus left ${step.trap} after ${key}: now on ${show(current)}`);
              }
            }
          } else if ("expectText" in step) {
            const { selector, contains, equals } = step.expectText;
            const ok = await poll(async () => {
              const text = ((await page.locator(selector).first().textContent().catch(() => null)) ?? "").trim();
              return (contains === undefined || text.includes(contains)) && (equals === undefined || text === equals);
            });
            if (!ok) throw new RouteFailure("assertion", `${selector} text did not match ${JSON.stringify(step.expectText)}`);
          } else if ("expectVisible" in step) {
            if (!(await poll(() => page.locator(step.expectVisible).first().isVisible()))) {
              throw new RouteFailure("assertion", `${step.expectVisible} is not visible`);
            }
          } else if ("expectHidden" in step) {
            if (!(await poll(() => page.locator(step.expectHidden).first().isHidden()))) {
              throw new RouteFailure("assertion", `${step.expectHidden} is still visible`);
            }
          }
        }
        delete result.step;
      } catch (error) {
        result.status = "fail";
        result.failure = error instanceof RouteFailure ? { kind: error.kind, message: error.message } : { kind: "error", message: error.message.split("\n")[0] };
        result.screenshot = `${route.name.replace(/[^\w.-]+/g, "_")}.png`;
        await page.screenshot({ path: join(outDir, result.screenshot) }).catch(() => delete result.screenshot);
      }
      if (config.requireVisibleFocus && warnings.length && result.status === "pass") {
        result.status = "fail";
        result.failure = { kind: "no_visible_focus", message: `no visible focus indicator on ${warnings.map((w) => w.element).join(", ")}` };
      }
      result.reproduce = `${route.path ?? "/"}: ${trail.map((entry) => entry.key).join(" → ") || "(no keys)"}`;
      result.trail = trail;
      if (warnings.length) result.warnings = warnings;
      results.push(result);
      await context.close();
    }
  } finally {
    await browser.close();
    server?.stop();
  }
  if (only && results.length === 0) throw new ConfigError(`no route named '${only}'`);
  const failed = results.filter((result) => result.status === "fail");
  const report = {
    status: failed.length ? "fail" : "pass",
    summary: { routes: results.length, passed: results.length - failed.length, failed: failed.length },
    routes: results,
    reportDir: outDir,
  };
  await writeFile(join(outDir, "report.json"), JSON.stringify(report, null, 2));
  return report;
}

export class RouteFailure extends Error {
  constructor(kind, message) {
    super(message);
    this.kind = kind;
  }
}
