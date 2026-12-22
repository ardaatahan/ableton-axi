// A stand-in for the AbletonMCP Remote Script's socket: one JSON request in,
// one JSON response out, the same framing the real script uses (no delimiter;
// a message ends where the JSON parses). Responses come from fixtures recorded
// from a real Live session, so tests see the shapes Live really returns.

import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createServer, type AddressInfo, type Server } from "node:net";
import { fileURLToPath } from "node:url";

export interface Received {
  type: string;
  params: Record<string, unknown>;
}

export type Reply = { status: "success"; result: unknown } | { status: "error"; message: string } | "hang-up";

export interface FakeLive {
  port: number;
  received: Received[];
  close(): Promise<void>;
}

/** Loads a result recorded from Live with `ableton-axi <command> --json`. */
export function fixture(name: string): unknown {
  return JSON.parse(readFileSync(new URL(`../fixtures/live/${name}.json`, import.meta.url), "utf8"));
}

export async function startFakeLive(replies: Record<string, Reply>): Promise<FakeLive> {
  const received: Received[] = [];
  const server: Server = createServer((socket) => {
    let buffer = "";
    socket.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      let request: Received;
      try {
        request = JSON.parse(buffer);
      } catch {
        return;
      }
      buffer = "";
      received.push({ type: request.type, params: request.params ?? {} });
      const reply = replies[request.type] ?? { status: "error", message: `Unknown command: ${request.type}` };
      if (reply === "hang-up") socket.destroy();
      else socket.write(JSON.stringify(reply));
    });
    socket.on("error", () => {});
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    port: (server.address() as AddressInfo).port,
    received,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

/** A port with nothing listening: bound once by the OS, then released. */
export async function closedPort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return port;
}

const bin = fileURLToPath(new URL("../../bin/ableton-axi.js", import.meta.url));

export interface RunResult {
  status: number | null;
  stdout: string;
  stderr: string;
}

// Asynchronous on purpose: a synchronous spawn would block this process's
// event loop, and with it the fake Live server the CLI is talking to.
export function runCli(port: number | string, ...args: string[]): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [bin, ...args], {
      env: { ...process.env, ABLETON_HOST: "127.0.0.1", ABLETON_PORT: String(port) },
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    child.on("error", reject);
    child.on("close", (status) => resolve({ status, stdout, stderr }));
  });
}
