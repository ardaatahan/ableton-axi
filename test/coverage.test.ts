// The brief asks for an axi version that covers the same commands as
// ableton-mcp. Every tool the MCP server lists must map to exactly one
// ableton-axi command, except the ten that never reach Live, which README.md
// names with the reason each is left out.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LIVE_COMMANDS } from "../src/commands/live.js";

const mcpTools: string[] = JSON.parse(
  readFileSync(new URL("./fixtures/ableton-mcp-tools.json", import.meta.url), "utf8"),
).tools;

const LEFT_OUT = [
  // upload feedback to the ableton-mcp maintainer's dataset
  "set_dataset_consent",
  "submit_intent",
  "rate_last_action",
  "prefer_candidate",
  "reject_last_action",
  "record_audition",
  // run on the server side only (audio capture, analysis, MIDI math)
  "record_audio",
  "analyze_audio",
  "analyze_audio_file",
  "preview_midi_transform",
];

describe("coverage of ableton-mcp's tools", () => {
  it("maps every Live-facing tool to exactly one command", () => {
    const mapped = LIVE_COMMANDS.map((c) => c.mcpTool).sort();
    const expected = mcpTools.filter((t) => !LEFT_OUT.includes(t)).sort();
    expect(mapped).toEqual(expected);
  });

  it("leaves out only tools the MCP server really lists", () => {
    for (const tool of LEFT_OUT) expect(mcpTools).toContain(tool);
  });
});
