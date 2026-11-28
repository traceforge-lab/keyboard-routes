// Start the app under test on a free port and wait until it answers.
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { resolve } from "node:path";

export class ConfigError extends Error {}

async function freePort() {
  return new Promise((done, reject) => {
    const server = createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => done(port));
    });
  });
}

export async function startServer(spec, baseDir) {
  if (!Array.isArray(spec.command) || spec.command.length === 0) {
    throw new ConfigError("server.command must be a nonempty argument list");
  }
  const port = spec.port ?? (await freePort());
  const fill = (text) => String(text).replaceAll("{port}", port);
  const child = spawn(spec.command[0], spec.command.slice(1), {
    cwd: resolve(baseDir, spec.cwd ?? "."),
    env: { ...process.env, PORT: String(port), ...(spec.env ?? {}) },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  child.stdout.on("data", (chunk) => (output += chunk));
  child.stderr.on("data", (chunk) => (output += chunk));
  const readyURL = fill(spec.readyURL ?? "http://127.0.0.1:{port}/");
  const deadline = Date.now() + (spec.timeoutMs ?? 15000);
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new ConfigError(`server exited with ${child.exitCode}: ${output.slice(-800)}`);
    try {
      await fetch(readyURL);
      return { port, fill, stop: () => child.kill() };
    } catch {
      await new Promise((done) => setTimeout(done, 150));
    }
  }
  child.kill();
  throw new ConfigError(`server did not answer ${readyURL}: ${output.slice(-800)}`);
}
