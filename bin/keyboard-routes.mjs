#!/usr/bin/env node
import { parseArgs } from "node:util";
import { runRoutes } from "../src/routes.mjs";

const usage = `Usage: keyboard-routes ROUTES.json [--route NAME] [--out DIR]

Replays keyboard-only routes and prints a JSON report with the focus trail of each route.
Exit codes: 0 every route passed, 1 a route failed, 2 the routes could not run.`;

try {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { route: { type: "string" }, out: { type: "string" }, help: { type: "boolean", short: "h" } },
  });
  if (values.help || positionals.length !== 1) {
    console.log(usage);
    process.exit(values.help ? 0 : 2);
  }
  const report = await runRoutes(positionals[0], { route: values.route, outDir: values.out });
  console.log(JSON.stringify(report, null, 2));
  process.exit(report.status === "pass" ? 0 : 1);
} catch (error) {
  console.log(JSON.stringify({ status: "error", error: error.message }, null, 2));
  process.exit(2);
}
