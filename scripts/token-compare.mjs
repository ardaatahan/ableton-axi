// Runs the same small set of Ableton jobs once through the original
// ableton-mcp server (as an MCP client over stdio) and once through
// ableton-axi, and records what a model would read and write for each:
// the up-front definitions (MCP tool list vs SKILL.md) and, per call, the
// request it writes and the answer it reads back.
//
// It changes the open Live set (adds two MIDI tracks with a clip each, sets
// the tempo, starts and stops playback): run it only in a new, empty set you
// will not save.
//
//   node scripts/token-compare.mjs --mcp-command "<path to ableton-mcp>" --out results.json [--mcp-log server.log]
//
// Counts here are characters and a chars/4 estimate. For exact counts, feed
// results.json to a tokenizer for the model you use; README.md says how the
// published numbers were counted.

import { spawn } from "node:child_process";
import { openSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const axiBin = fileURLToPath(new URL("../bin/ableton-axi.js", import.meta.url));

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}

const mcpCommand = arg("mcp-command");
const out = arg("out") ?? "token-compare.json";
const mcpLog = arg("mcp-log");
if (!mcpCommand) {
  console.log("error: --mcp-command is required");
  console.log('suggestion: node scripts/token-compare.mjs --mcp-command "/path/to/bin/ableton-mcp"');
  process.exit(2);
}

/** Minimal MCP client: newline-delimited JSON-RPC 2.0 over the server's stdio. */
function startMcp(command) {
  const child = spawn(command, [], {
    env: { ...process.env, ABLETON_MCP_DISABLE_TELEMETRY: "true" },
    stdio: ["pipe", "pipe", mcpLog ? openSync(mcpLog, "a") : "ignore"],
  });
  let nextId = 1;
  const pending = new Map();
  let buffer = "";
  child.stdout.on("data", (chunk) => {
    buffer += chunk.toString("utf8");
    let nl;
    while ((nl = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      if (msg.id !== undefined && pending.has(msg.id)) {
        pending.get(msg.id)(msg);
        pending.delete(msg.id);
      }
    }
  });
  const send = (msg) => child.stdin.write(JSON.stringify(msg) + "\n");
  const request = (method, params) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      pending.set(id, (msg) => (msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result)));
      send({ jsonrpc: "2.0", id, method, params });
    });
  return {
    async init() {
      await request("initialize", {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "token-compare", version: "0" },
      });
      send({ jsonrpc: "2.0", method: "notifications/initialized" });
    },
    request,
    close: () => child.kill(),
  };
}

function runAxi(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [axiBin, ...args]);
    let stdout = "";
    child.stdout.on("data", (d) => (stdout += d));
    child.on("error", reject);
    child.on("close", (status) => resolve({ status, stdout }));
  });
}

const NOTES = [
  [60, 0, 1, 100],
  [64, 1, 1, 100],
  [67, 2, 1, 100],
  [72, 3, 1, 100],
];

// The model writes the tool name plus its JSON arguments for an MCP call, and
// the command line for an axi call (through the shell tool it already has).
const mcpRequest = (name, args) => `${name} ${JSON.stringify(args)}`;
const axiRequest = (args) => `ableton-axi ${args.map((a) => (/[\s"']/.test(a) ? `'${a}'` : a)).join(" ")}`;
const textOf = (result) => (result.content ?? []).map((c) => c.text ?? "").join("\n");

const record = { fixed: {}, calls: [] };

// --- MCP side ---
const mcp = startMcp(mcpCommand);
await mcp.init();
const tools = (await mcp.request("tools/list", {})).tools;
// The shape a model is given for each tool: name, description, input schema.
record.fixed.mcp = {
  what: `tool definitions for ${tools.length} tools`,
  text: JSON.stringify(tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.inputSchema }))),
};

async function mcpCall(job, name, args) {
  const result = await mcp.request("tools/call", { name, arguments: args });
  record.calls.push({ job, side: "mcp", request: mcpRequest(name, args), response: textOf(result) });
  return textOf(result);
}

const info = JSON.parse(await mcpCall("read session info", "get_session_info", {}));
await mcpCall("create a MIDI track", "create_midi_track", { index: -1 });
// index -1 appends, so the new track's index is the old track count.
const mcpTrack = info.track_count;
await mcpCall("add a clip with notes", "create_clip", { track_index: mcpTrack, clip_index: 0, length: 4 });
await mcpCall("add a clip with notes", "add_notes_to_clip", {
  track_index: mcpTrack,
  clip_index: 0,
  notes: NOTES.map(([pitch, start_time, duration, velocity]) => ({ pitch, start_time, duration, velocity })),
});
await mcpCall("set tempo", "set_tempo", { tempo: 124 });
await mcpCall("start playback", "start_playback", {});
await mcpCall("stop playback", "stop_playback", {});
mcp.close();

// --- axi side ---
record.fixed.axi = {
  what: "skills/ableton-axi/SKILL.md",
  text: readFileSync(new URL("../skills/ableton-axi/SKILL.md", import.meta.url), "utf8"),
};

async function axiCall(job, args) {
  const { status, stdout } = await runAxi(args);
  if (status !== 0) throw new Error(`ableton-axi ${args.join(" ")} exited ${status}:\n${stdout}`);
  record.calls.push({ job, side: "axi", request: axiRequest(args), response: stdout });
  return stdout;
}

await axiCall("read session info", ["session", "info"]);
const created = await axiCall("create a MIDI track", ["track", "create-midi"]);
const axiTrack = Number(/^index: (\d+)$/m.exec(created)?.[1]);
await axiCall("add a clip with notes", ["clip", "create", String(axiTrack), "0", "--length", "4"]);
await axiCall("add a clip with notes", ["clip", "add-notes", String(axiTrack), "0", ...NOTES.map((n) => n.join(":"))]);
await axiCall("set tempo", ["transport", "tempo", "124"]);
await axiCall("start playback", ["transport", "play"]);
await axiCall("stop playback", ["transport", "stop"]);
// Not one of the jobs: what an agent pays when it checks a command's flags
// before using it, which the MCP side never needs (its schemas are up front).
const help = await runAxi(["clip", "add-notes", "--help"]);
record.calls.push({ job: "(optional) read a command's help", side: "axi", request: axiRequest(["clip", "add-notes", "--help"]), response: help.stdout });

writeFileSync(out, JSON.stringify(record, null, 2));

const est = (s) => Math.ceil(s.length / 4);
console.log(`wrote ${out}`);
console.log(`fixed{side,what,chars,est_tokens}:`);
for (const side of ["mcp", "axi"]) {
  const f = record.fixed[side];
  console.log(`  ${side},${f.what},${f.text.length},${est(f.text)}`);
}
console.log(`calls{job,side,request_chars,response_chars,est_tokens}:`);
for (const c of record.calls) {
  console.log(`  ${c.job},${c.side},${c.request.length},${c.response.length},${est(c.request) + est(c.response)}`);
}
