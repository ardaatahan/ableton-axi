// Generic TOON shaping for Live results: per-cell truncation, column choice
// for tables, and a fallback renderer for any result object. Explicit
// --fields always wins; preferred columns are used only when the rows really
// have them, so a wrong guess never hides data.

import { emitKV, emitList, print } from "./toon.js";
import { helpBlock } from "./suggest.js";

const DEFAULT_TRUNCATE = 500;

export function truncateRow(row: Record<string, unknown>, full: boolean): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    if (typeof value === "string" && !full && value.length > DEFAULT_TRUNCATE) {
      out[key] = `${value.slice(0, DEFAULT_TRUNCATE)} ... (+${value.length - DEFAULT_TRUNCATE} chars, --full to expand)`;
    } else if (Array.isArray(value)) {
      // Short lists of plain values (a device path such as [0, 1]) read better
      // inline, in the same comma form the flags take.
      const plain = value.every((v) => v === null || typeof v !== "object");
      out[key] = plain && (full || value.length <= 8) ? value.join(",") : full ? JSON.stringify(value) : `[${value.length} items]`;
    } else if (value !== null && typeof value === "object") {
      const json = JSON.stringify(value);
      out[key] = full ? json : json.length > 200 ? `${json.slice(0, 200)}...` : json;
    } else {
      out[key] = value;
    }
  }
  return out;
}

export function pickFields(row: Record<string, unknown>, fields: string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const field of fields) out[field] = row[field] ?? null;
  return out;
}

// Index, id and name columns say which row is which, so a capped column list
// keeps them first; Live often puts its index last (e.g. send_index).
const IDENTIFYING = /(^|_)(index|id)$|^name$/;

export function autoFields(rows: Array<Record<string, unknown>>, preferred: string[], max = 5): string[] {
  if (rows.length === 0) return preferred.slice(0, max);
  const keys = Object.keys(rows[0]!);
  const present = preferred.filter((f) => keys.includes(f));
  if (present.length > 0) return present.slice(0, max);
  return [...keys.filter((k) => IDENTIFYING.test(k)), ...keys.filter((k) => !IDENTIFYING.test(k))].slice(0, max);
}

export interface RenderObjectOptions {
  full?: boolean;
  fields?: string[];
  quiet?: boolean;
  omit?: string[];
  suggestions?: string[];
}

/** Renders an arbitrary detail object: scalar fields as `key: value`,
 * array-of-object fields as their own named tables, small nested objects
 * flattened to `key.sub: value`, everything else summarized. */
export function renderObject(data: unknown, opts: RenderObjectOptions = {}): void {
  if (data === null || data === undefined) {
    print("(empty)");
    return;
  }
  if (typeof data !== "object") {
    print(String(data));
    return;
  }
  const obj = data as Record<string, unknown>;
  const omit = new Set(opts.omit ?? []);
  const scalarPairs: Array<[string, unknown]> = [];
  const blocks: string[] = [];

  for (const [key, value] of Object.entries(obj)) {
    if (omit.has(key) || value === null || value === undefined) continue;
    if (Array.isArray(value)) {
      if (value.length === 0) {
        scalarPairs.push([key, "[]"]);
      } else if (value[0] !== null && typeof value[0] === "object") {
        const rows = (value as Array<Record<string, unknown>>).map((r) => truncateRow(r, Boolean(opts.full)));
        const fields = opts.fields ?? (opts.full ? Object.keys(rows[0]!) : autoFields(rows, [], 6));
        blocks.push(emitList(key, rows.map((r) => pickFields(r, fields)), fields));
      } else {
        // Numbers in the comma form the flags take (a device path is --device-path 0,1).
        scalarPairs.push([key, value.every((v) => typeof v === "number") ? value.join(",") : (value as unknown[]).join(", ")]);
      }
      continue;
    }
    if (typeof value === "object") {
      const nested = value as Record<string, unknown>;
      const nestedKeys = Object.keys(nested);
      const isFlat = nestedKeys.length > 0 && nestedKeys.length <= 8 && nestedKeys.every((k) => typeof nested[k] !== "object");
      if (isFlat) {
        for (const k of nestedKeys) scalarPairs.push([`${key}.${k}`, nested[k]]);
      } else {
        const json = JSON.stringify(nested);
        blocks.push(`${key}: ${json.length > 800 && !opts.full ? `${json.slice(0, 800)}... (--full to expand)` : json}`);
      }
      continue;
    }
    if (typeof value === "string" && !opts.full && value.length > DEFAULT_TRUNCATE) {
      scalarPairs.push([key, `${value.slice(0, DEFAULT_TRUNCATE)} ... (+${value.length - DEFAULT_TRUNCATE} chars, --full to expand)`]);
      continue;
    }
    scalarPairs.push([key, value]);
  }

  if (scalarPairs.length > 0) print(emitKV(scalarPairs));
  for (const block of blocks) print(block);
  if (!opts.quiet && opts.suggestions && opts.suggestions.length > 0) print(helpBlock(opts.suggestions));
}

export function renderJson(data: unknown): void {
  print(JSON.stringify(data, null, 2));
}
