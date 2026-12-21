// Turns a declarative Live command (which Remote Script command it sends, and
// how each argument maps onto that command's params) into a CommandModule:
// one definition drives parsing, --help, the home view and SKILL.md.

import type { CommandModule } from "../cli/router.js";
import type { ArgSpec, FlagSpec } from "../cli/spec.js";
import type { Parsed } from "../cli/args.js";
import { OUTPUT_FLAGS, parseOutputFlags, type OutputOptions } from "../cli/flags.js";
import { AbletonClient } from "../ableton/client.js";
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

export function toModule(def: LiveCommand): CommandModule {
  const args: ArgSpec[] = def.params
    .filter((p) => p.positional)
    .map((p) => ({ name: p.label ?? p.key, required: !p.optional, description: p.description }));
  args.push(...(def.extraArgs ?? []));
  const flags: FlagSpec[] = def.params
    .filter((p) => !p.positional)
    .map((p) => ({ name: flagName(p), type: "string" as const, values: p.values ?? (p.type === "bool" ? ["true", "false"] : undefined), description: p.description }));
  flags.push(...(def.extraFlags ?? []), ...OUTPUT_FLAGS);

  return {
    spec: { name: def.name, summary: def.summary, args, flags, examples: def.examples },
    async run(parsed) {
      const out = parseOutputFlags(parsed);
      const params = buildParams(def, parsed);
      const client = new AbletonClient();
      let result: unknown;
      try {
        result = def.execute ? await def.execute(client, params) : await client.send(def.remote, params, { writes: def.writes });
      } finally {
        client.close();
      }
      if (out.json) {
        renderJson(result);
        return 0;
      }
      if (def.render) def.render(result, { out, params });
      else renderObject(result, { full: out.full });
      if (!out.quiet && def.next) {
        const hints = def.next(params, result);
        if (hints.length > 0) print(helpBlock(hints));
      }
      return 0;
    },
  };
}
