// Output-shaping flags shared by every Live command: field selection,
// full-text expansion, a --json escape hatch and a --quiet mode.

import type { FlagSpec } from "./spec.js";
import type { Parsed } from "./args.js";

export const FIELDS_FLAG: FlagSpec = {
  name: "fields",
  type: "string",
  description: "comma-separated columns for list output (default: chosen per command)",
};

export const FULL_FLAG: FlagSpec = {
  name: "full",
  type: "boolean",
  description: "show full untruncated values and every list column",
};

export const JSON_FLAG: FlagSpec = {
  name: "json",
  type: "boolean",
  description: "print Live's raw result as JSON instead of TOON",
};

export const QUIET_FLAG: FlagSpec = {
  name: "quiet",
  type: "boolean",
  description: "suppress the trailing next-step hints",
};

export const OUTPUT_FLAGS: FlagSpec[] = [FIELDS_FLAG, FULL_FLAG, JSON_FLAG, QUIET_FLAG];

export interface OutputOptions {
  fields?: string[];
  full: boolean;
  json: boolean;
  quiet: boolean;
}

export function parseOutputFlags(parsed: Parsed): OutputOptions {
  const rawFields = parsed.flags["fields"];
  const fields = typeof rawFields === "string" && rawFields.trim() ? rawFields.split(",").map((f) => f.trim()) : undefined;
  return {
    fields,
    full: Boolean(parsed.flags["full"]),
    json: Boolean(parsed.flags["json"]),
    quiet: Boolean(parsed.flags["quiet"]),
  };
}
