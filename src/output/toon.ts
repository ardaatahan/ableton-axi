// TOON (Token-Oriented Object Notation) emitter. All stdout flows through
// this module so every command stays consistent (AXI principle 1).

export function print(text: string): void {
  process.stdout.write(text + "\n");
}

/**
 * Escapes one value so it can never break the one-record-per-line shape:
 * anything containing a comma, quote, backslash, or line break is quoted,
 * with quotes doubled (CSV style) and line breaks written as \n / \r
 * escapes. Track, clip and device names in Live can contain any of these.
 * An empty string is written as "" so it reads differently from a missing
 * value: Live reports an unsaved set and an unnamed clip with an empty name.
 */
export function toonValue(value: unknown): string {
  if (value === null || value === undefined) return "";
  // Live stores most values as 32-bit floats, which arrive as doubles such as
  // 0.8500000238418579; 7 significant digits is all a float32 holds.
  if (typeof value === "number" && !Number.isInteger(value)) return String(Number(value.toPrecision(7)));
  const s = String(value);
  if (s === "") return '""';
  if (!/[,"\r\n\\]/.test(s)) return s;
  const escaped = s
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '""')
    .replace(/\r/g, "\\r")
    .replace(/\n/g, "\\n");
  return '"' + escaped + '"';
}

export interface ListOptions {
  /** Total collection size when rows are a subset; renders "N of M total". */
  total?: number;
}

export function emitList(
  name: string,
  rows: Array<Record<string, unknown>>,
  fields: string[],
  opts: ListOptions = {},
): string {
  const count =
    opts.total !== undefined && opts.total !== rows.length
      ? `${rows.length} of ${opts.total} total`
      : String(rows.length);
  const header = `${name}[${count}]{${fields.join(",")}}:`;
  const lines = rows.map(
    (row) => "  " + fields.map((f) => toonValue(row[f])).join(","),
  );
  return [header, ...lines].join("\n");
}

/** A named block of pre-formatted lines, e.g. help[2]: or next[3]:. */
export function emitBlock(name: string, lines: string[]): string {
  return [`${name}[${lines.length}]:`, ...lines.map((l) => "  " + l)].join("\n");
}

export function emitKV(pairs: Array<[string, unknown]>): string {
  return pairs.map(([k, v]) => `${k}: ${toonValue(v)}`.trimEnd()).join("\n");
}
