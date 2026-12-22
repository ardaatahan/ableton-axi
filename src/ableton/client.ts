// TCP client for the AbletonMCP Remote Script, the bridge that runs inside
// Live. The wire format is the one ableton-mcp's own server speaks: one JSON
// object {type, params} per request, and one JSON object back,
// {status: "success", result} or {status: "error", message}. Neither side
// sends a delimiter, so a response is complete exactly when the bytes
// received so far parse as JSON.

import { Socket } from "node:net";
import { AxiError, UsageError } from "../output/errors.js";

export const DEFAULT_HOST = "127.0.0.1";
export const DEFAULT_PORT = 9877;
/** The Remote Script version (ableton-mcp commit b13266a) this command set was
 * written and tested against; `session script` reports whether Live runs it. */
export const SCRIPT_VERSION = "1.9.0";

/** The Remote Script's own queue gives up on a command after 10 s (60 s for an
 * audio import); waiting a little longer than that means a timeout here is
 * reported only after Live itself has given up. */
const READ_TIMEOUT_MS = 10_000;
const WRITE_TIMEOUT_MS = 15_000;
const LONG_TIMEOUT_MS: Record<string, number> = { create_audio_clip: 65_000 };
const CONNECT_TIMEOUT_MS = 5_000;

export interface Endpoint {
  host: string;
  port: number;
}

export function endpointFromEnv(env: NodeJS.ProcessEnv = process.env): Endpoint {
  const port = Number(env["ABLETON_PORT"] || DEFAULT_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new UsageError(`ABLETON_PORT must be a port number, got '${env["ABLETON_PORT"]}'`, `unset it to use the default, ${DEFAULT_PORT}`);
  }
  return { host: env["ABLETON_HOST"] || DEFAULT_HOST, port };
}

export function notReachable(endpoint: Endpoint, detail: string): AxiError {
  return new AxiError(
    `cannot reach Ableton Live on ${endpoint.host}:${endpoint.port} (${detail})`,
    "open Live and pick AbletonMCP as a Control Surface in Settings > Tempo & MIDI (Link, Tempo & MIDI in older Live); install the script first if it is not listed (see README)",
  );
}

/** Live answered the command with status "error"; the socket stays usable. */
export class LiveCommandError extends AxiError {
  constructor(command: string, message: string, readonly details?: unknown) {
    super(`Live refused ${command}: ${message}`);
  }
}

export class AbletonClient {
  private socket: Socket | null = null;
  private buffer = Buffer.alloc(0);
  private waiting: ((err: Error | null) => void) | null = null;

  constructor(readonly endpoint: Endpoint = endpointFromEnv()) {}

  private connect(): Promise<Socket> {
    if (this.socket) return Promise.resolve(this.socket);
    return new Promise((resolve, reject) => {
      const socket = new Socket();
      const timer = setTimeout(() => {
        socket.destroy();
        reject(notReachable(this.endpoint, "connection timed out"));
      }, CONNECT_TIMEOUT_MS);
      socket.once("error", (err: NodeJS.ErrnoException) => {
        clearTimeout(timer);
        reject(notReachable(this.endpoint, err.code === "ECONNREFUSED" ? "nothing is listening" : err.message));
      });
      socket.connect(this.endpoint.port, this.endpoint.host, () => {
        clearTimeout(timer);
        socket.removeAllListeners("error");
        socket.on("data", (chunk: Buffer) => {
          this.buffer = Buffer.concat([this.buffer, chunk]);
          this.waiting?.(null);
        });
        socket.on("error", (err) => this.waiting?.(err));
        socket.on("close", () => {
          this.socket = null;
          this.waiting?.(new Error("Live closed the connection"));
        });
        this.socket = socket;
        resolve(socket);
      });
    });
  }

  /** Sends one command and resolves with its `result`. */
  async send(command: string, params: Record<string, unknown> = {}, opts: { writes?: boolean } = {}): Promise<unknown> {
    const socket = await this.connect();
    this.buffer = Buffer.alloc(0);
    const timeoutMs = LONG_TIMEOUT_MS[command] ?? (opts.writes ? WRITE_TIMEOUT_MS : READ_TIMEOUT_MS);
    socket.write(JSON.stringify({ type: command, params }));
    const recovery = opts.writes
      ? "the change may or may not have happened: read the state (e.g. 'ableton-axi session info') before repeating it"
      : "check that Live is responsive, then retry";

    const response = await new Promise<Record<string, unknown>>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiting = null;
        this.close();
        reject(
          new AxiError(
            `no answer from Live to ${command} within ${timeoutMs / 1000}s`,
            recovery,
          ),
        );
      }, timeoutMs);
      const check = (err: Error | null) => {
        if (err) {
          clearTimeout(timer);
          this.waiting = null;
          reject(new AxiError(`connection to Live lost during ${command}: ${err.message}`, recovery));
          return;
        }
        let parsed: unknown;
        try {
          parsed = JSON.parse(this.buffer.toString("utf8"));
        } catch {
          return;
        }
        clearTimeout(timer);
        this.waiting = null;
        resolve(parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : { status: "error", message: "malformed response" });
      };
      this.waiting = check;
      check(null);
    });

    if (response["status"] === "error") {
      throw new LiveCommandError(command, String(response["message"] ?? "unknown error"), response["error"]);
    }
    return response["result"] ?? {};
  }

  close(): void {
    this.socket?.destroy();
    this.socket = null;
  }
}

/** One command on a fresh connection, closed afterwards. */
export async function sendOnce(command: string, params: Record<string, unknown> = {}, opts: { writes?: boolean } = {}): Promise<unknown> {
  const client = new AbletonClient();
  try {
    return await client.send(command, params, opts);
  } finally {
    client.close();
  }
}
