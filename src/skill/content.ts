// Single source for the static parts of the home view, `--help` and the
// generated SKILL.md, so the three never drift. The live home view
// (src/commands/home.ts) adds the current session on top of this.

import { homedir } from "node:os";
import { emitList } from "../output/toon.js";
import { helpBlock } from "../output/suggest.js";
import { LIVE_COMMANDS } from "../commands/live.js";
import { usageLine } from "../commands/define.js";
import { NOTE_SYNTAX } from "../ableton/values.js";

export const DESCRIPTION =
  "AXI CLI for Ableton Live through the AbletonMCP Remote Script - token-efficient TOON access to the session, transport, tracks, clips, notes, devices, browser and arrangement, with no MCP server in between.";

export const SPEC_VERSION = "axi/1.0-2026-07";

export function collapseHome(path: string): string {
  const home = homedir();
  return path.startsWith(home) ? "~" + path.slice(home.length) : path;
}

export const COMMANDS: Array<{ command: string; summary: string }> = [
  ...LIVE_COMMANDS.map((def) => ({ command: usageLine(def), summary: def.summary })),
  { command: "commands", summary: "Remote Script commands the running script accepts" },
  { command: "call <command>", summary: "Send any Remote Script command with --params JSON (escape hatch)" },
];

export const CONVENTIONS = [
  "indices are 0-based: track, slot (Session clip slot), device; times are in beats",
  `notes: ${NOTE_SYNTAX}, e.g. 60:0:1:100; velocity defaults to 100`,
  "guarded writes (set-mixer, set-routing, set-value, structure edit, ...) need --target-id from a read",
  "output is TOON; --json raw result, --quiet no hints, --fields a,b list columns, --full untruncated",
  "exit codes: 0 ok, 1 error (Live refused or unreachable), 2 usage error",
];

export function commandTable(): string {
  return emitList("commands", COMMANDS, ["command", "summary"]);
}

export function conventionsBlock(): string {
  return [`conventions[${CONVENTIONS.length}]:`, ...CONVENTIONS.map((c) => "  " + c)].join("\n");
}

/** Shown when Live cannot be reached: what to do first, then everything else. */
export function offlineHome(binPath: string, reason: string): string {
  return [
    `ableton-axi: ${collapseHome(binPath)} - ${DESCRIPTION}`,
    `live: not connected (${reason})`,
    commandTable(),
    helpBlock([
      "install the AbletonMCP Remote Script into <User Library>/Remote Scripts/AbletonMCP (see README)",
      "in Live: Settings > Tempo & MIDI (Link, Tempo & MIDI in older Live) > Control Surface: AbletonMCP, Input/Output: None",
      "ableton-axi --help",
    ]),
  ].join("\n");
}

export function rootHelpText(): string {
  const flags = emitList(
    "flags",
    [
      { flag: "--help", default: "", description: "show help for any command" },
      { flag: "--version", default: "", description: "print the tool version" },
    ],
    ["flag", "default", "description"],
  );
  return [
    `ableton-axi: ${DESCRIPTION}`,
    commandTable(),
    flags,
    conventionsBlock(),
    "env[2]:",
    "  ABLETON_HOST (default 127.0.0.1)",
    "  ABLETON_PORT (default 9877)",
    "examples[3]:",
    "  ableton-axi session info",
    "  ableton-axi clip add-notes 0 0 60:0:1:100 64:1:1",
    "  ableton-axi transport play",
  ].join("\n");
}

export function renderSkill(): string {
  const frontmatter = ["---", "name: ableton-axi", `description: "${DESCRIPTION.replace(/"/g, "'")}"`, "---"].join("\n");
  const body = [
    "# ableton-axi",
    "",
    `${DESCRIPTION} Built against AXI spec ${SPEC_VERSION} and AbletonMCP Remote Script 1.9.0. Live must be running with AbletonMCP selected as a Control Surface.`,
    "",
    "```",
    commandTable(),
    conventionsBlock(),
    "```",
    "",
    "Every command supports `--help`. `ableton-axi` with no arguments shows the live session.",
  ].join("\n");
  return [frontmatter, "", body, ""].join("\n");
}
