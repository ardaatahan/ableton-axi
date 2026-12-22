// `call`: sends any Remote Script command by name, including the ones
// ableton-mcp never exposed as tools (inspect_rack, map_rack_magnitude,
// get_browser_item, ...). `commands` lists what the running script accepts.

import type { CommandModule } from "../cli/router.js";
import { FIELDS_FLAG, OUTPUT_FLAGS, parseOutputFlags } from "../cli/flags.js";
import { LiveCommandError, sendOnce } from "../ableton/client.js";
import { parseValue } from "../ableton/values.js";
import { UsageError } from "../output/errors.js";
import { renderJson, renderObject } from "../output/shape.js";
import { emitList, print } from "../output/toon.js";
import { helpBlock } from "../output/suggest.js";
import { LIVE_COMMANDS } from "./live.js";

export const call: CommandModule = {
  spec: {
    name: "call",
    summary: "Send any Remote Script command by name with JSON params (escape hatch)",
    args: [{ name: "command", required: true, description: "Remote Script command type, e.g. inspect_rack (see 'ableton-axi commands')" }],
    flags: [
      { name: "params", type: "string", description: "JSON object of command params" },
      { name: "writes", type: "boolean", description: "the command changes Live: wait up to 15 s instead of 10 s" },
      FIELDS_FLAG,
      ...OUTPUT_FLAGS,
    ],
    examples: ["ableton-axi call get_session_info", `ableton-axi call inspect_rack --params '{"track_index":0,"device_index":0}'`],
  },
  async run(parsed) {
    const out = parseOutputFlags(parsed);
    const command = parsed.positionals[0]!;
    const raw = parsed.flags["params"];
    const params = typeof raw === "string" ? parseValue(raw, "json", "--params") : {};
    if (!params || typeof params !== "object" || Array.isArray(params)) throw new UsageError("--params must be a JSON object", `e.g. --params '{"track_index":0}'`);
    if (parsed.flags["writes"] && out.fields) throw new UsageError("--fields cannot be used with --writes", "drop --fields; the answer to a write is short");
    let result: unknown;
    try {
      result = await sendOnce(command, params as Record<string, unknown>, { writes: Boolean(parsed.flags["writes"]) });
    } catch (err) {
      if (err instanceof LiveCommandError && !err.suggestion) err.suggestion = "'ableton-axi commands' lists what the running script accepts; the message comes from the Remote Script";
      throw err;
    }
    if (out.json) renderJson(result);
    else renderObject(result, { full: out.full, fields: out.fields });
    return 0;
  },
};

export const commandsList: CommandModule = {
  spec: {
    name: "commands",
    summary: "Remote Script commands the running script accepts, with the ableton-axi command for each",
    flags: [...OUTPUT_FLAGS],
    examples: ["ableton-axi commands"],
  },
  async run(parsed) {
    const out = parseOutputFlags(parsed);
    const info = (await sendOnce("get_script_info")) as { capabilities?: string[]; script_version?: string };
    const caps = Array.isArray(info.capabilities) ? info.capabilities : [];
    const byRemote = new Map<string, string>();
    for (const def of LIVE_COMMANDS) if (!byRemote.has(def.remote)) byRemote.set(def.remote, `ableton-axi ${def.name}`);
    const rows = caps.map((c) => ({ command: c, axi: byRemote.get(c) ?? "call" }));
    if (out.json) {
      renderJson(rows);
      return 0;
    }
    print(`script_version: ${info.script_version ?? "unknown"}`);
    print(emitList("commands", rows, ["command", "axi"]));
    if (!out.quiet) print(helpBlock(["ableton-axi call <command> --params '{...}'"]));
    return 0;
  },
};
