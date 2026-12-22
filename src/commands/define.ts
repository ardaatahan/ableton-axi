// Turns a declarative Live command (which Remote Script command it sends, and
// how each argument maps onto that command's params) into a CommandModule:
// one definition drives parsing, --help, the home view and SKILL.md.

import type { CommandModule } from "../cli/router.js";
import type { ArgSpec, FlagSpec } from "../cli/spec.js";
import type { Parsed } from "../cli/args.js";
import { FIELDS_FLAG, OUTPUT_FLAGS, parseOutputFlags, type OutputOptions } from "../cli/flags.js";
import { AbletonClient, LiveCommandError } from "../ableton/client.js";
import { parseValue, type ParamType } from "../ableton/values.js";
import { UsageError } from "../output/errors.js";
import { renderJson, renderObject } from "../output/shape.js";
import { print } from "../output/toon.js";
import { helpBlock } from "../output/suggest.js";

export interface ParamSpec {
  /** The Remote Script's param name. */
  key: string;
  type: ParamType;
  description: string;
  /** Positional arguments come first, in order; everything else is a flag. */
  positional?: boolean;
  /** Name shown in help for a positional, e.g. "track". */
  label?: string;
  /** Positionals are required unless marked optional. */
  optional?: boolean;
  /** Flag name when it differs from the kebab-cased key. */
  flag?: string;
  values?: string[];
}

export interface RenderContext {
  out: OutputOptions;
  params: Record<string, unknown>;
}

export interface LiveCommand {
  name: string;
  summary: string;
  /** The ableton-mcp tool this command mirrors. */
  mcpTool: string;
  /** The Remote Script command type sent over the socket. */
  remote: string;
  params: ParamSpec[];
  examples: string[];
  writes?: boolean;
  /** False for a read that answers with one record: it takes no --fields. */
  rows?: boolean;
  /** Extra arguments with their own parsing (e.g. variadic notes). */
  extraArgs?: ArgSpec[];
  extraFlags?: FlagSpec[];
  extraParams?: (parsed: Parsed, rest: string[]) => Record<string, unknown>;
  /** Runs instead of a single send, for commands that take several steps. */
  execute?: (client: AbletonClient, params: Record<string, unknown>) => Promise<unknown>;
  render?: (result: any, ctx: RenderContext) => void;
  next?: (params: Record<string, unknown>, result: any) => string[];
}

export function flagName(p: ParamSpec): string {
  return p.flag ?? p.key.replace(/_/g, "-");
}

export function usageLine(def: LiveCommand): string {
  const args = def.params.filter((p) => p.positional).map((p) => (p.optional ? `[${p.label ?? p.key}]` : `<${p.label ?? p.key}>`));
  for (const a of def.extraArgs ?? []) args.push(a.required ? `<${a.name}>` : `[${a.name}]`);
  return [def.name, ...args].join(" ");
}

export function buildParams(def: LiveCommand, parsed: Parsed): Record<string, unknown> {
  const params: Record<string, unknown> = {};
  const positional = def.params.filter((p) => p.positional);
  const given = parsed.positionals;
  positional.forEach((p, i) => {
    const raw = given[i];
    if (raw === undefined) {
      if (!p.optional) throw new UsageError(`missing required argument <${p.label ?? p.key}> for '${def.name}'`, `usage: ableton-axi ${usageLine(def)}`);
      return;
    }
    params[p.key] = parseValue(raw, p.type, `<${p.label ?? p.key}>`);
  });
  const rest = given.slice(positional.length);
  if (rest.length > 0 && !def.extraParams) {
    throw new UsageError(`unexpected argument '${rest[0]}' for '${def.name}'`, `usage: ableton-axi ${usageLine(def)}`);
  }
  for (const p of def.params.filter((q) => !q.positional)) {
    const raw = parsed.flags[flagName(p)];
    if (typeof raw === "string") params[p.key] = parseValue(raw, p.type, `--${flagName(p)}`);
  }
  if (def.extraParams) Object.assign(params, def.extraParams(parsed, rest));
  return params;
}

// Where each identity a guarded write asks for comes from.
const IDENTITY_READS: Record<string, (track: unknown) => string> = {
  target_id: (t) => `ableton-axi track identity ${t}`,
  device_id: (t) => `ableton-axi device chain ${t}`,
  parameter_id: (t) => `ableton-axi device chain ${t}`,
  chain_id: (t) => `ableton-axi device rack ${t}`,
  clip_id: (t) => `ableton-axi track identity ${t} --slot <slot>`,
  destination_slot_id: (t) => `ableton-axi track identity ${t} --slot <slot>`,
  cue_id: () => "ableton-axi arrangement locators",
  scene_id: () => "ableton-axi structure get",
};

function suggestionFor(def: LiveCommand, params: Record<string, unknown>, err: LiveCommandError): string {
  const code = (err.details as { code?: string } | undefined)?.code;
  const track = params["track_index"] ?? 0;
  if (code === "stale_target") return "the target changed since it was read; read its identity again and retry";
  if (code === "safety_refused")
    return "the Remote Script's safety settings refuse this (deleting is off by default); they live in ~/.config/ableton-mcp/safety.json, e.g. {\"allow\": {\"delete\": true}}";
  if (/stop playback/i.test(err.message)) return "run 'ableton-axi transport stop' first (firing a clip starts the transport)";
  if (code === "identity_required") {
    const action = typeof params["action"] === "string" ? params["action"] : "";
    // structure edit carries every identity flag; each action needs only its own.
    const relevant = (key: string) =>
      !action ||
      (key === "scene_id" ? action.includes("scene") : key === "clip_id" ? action.includes("clip") : key === "destination_slot_id" ? action === "duplicate_clip" : true);
    const missing = def.params.filter((p) => p.key in IDENTITY_READS && params[p.key] === undefined && relevant(p.key));
    if (missing.length > 0) {
      const reads = [...new Set(missing.map((p) => IDENTITY_READS[p.key]!(track)))];
      return `pass ${missing.map((p) => `--${flagName(p)}`).join(", ")} from a fresh read: ${reads.join(" / ")}`;
    }
  }
  return typeof params["track_index"] === "number"
    ? `'ableton-axi track info ${track}' shows that track's clips and devices`
    : `'ableton-axi ${def.name} --help' shows the arguments`;
}

export function toModule(def: LiveCommand): CommandModule {
  const args: ArgSpec[] = def.params
    .filter((p) => p.positional)
    .map((p) => ({ name: p.label ?? p.key, required: !p.optional, description: p.description }));
  args.push(...(def.extraArgs ?? []));
  const flags: FlagSpec[] = def.params
    .filter((p) => !p.positional)
    .map((p) => ({ name: flagName(p), type: "string" as const, values: p.values ?? (p.type === "bool" ? ["true", "false"] : undefined), description: p.description }));
  flags.push(...(def.extraFlags ?? []));
  // A write never takes --fields: a wrong column is only found in Live's
  // answer, and by then a usage error would hide that the change was made.
  if (!def.writes && def.rows !== false) flags.push(FIELDS_FLAG);
  flags.push(...OUTPUT_FLAGS);

  return {
    spec: { name: def.name, summary: def.summary, args, flags, examples: def.examples },
    async run(parsed) {
      const out = parseOutputFlags(parsed);
      const params = buildParams(def, parsed);
      const client = new AbletonClient();
      let result: unknown;
      try {
        result = def.execute ? await def.execute(client, params) : await client.send(def.remote, params, { writes: def.writes });
      } catch (err) {
        if (err instanceof LiveCommandError && !err.suggestion) err.suggestion = suggestionFor(def, params, err);
        throw err;
      } finally {
        client.close();
      }
      if (out.json) {
        renderJson(result);
        return 0;
      }
      if (def.render) def.render(result, { out, params });
      else renderObject(result, { full: out.full, fields: out.fields });
      if (!out.quiet && def.next) {
        const hints = def.next(params, result);
        if (hints.length > 0) print(helpBlock(hints));
      }
      return 0;
    },
  };
}
