// TOON (Token-Oriented Object Notation) emitter. All stdout flows through
// this module so every command stays consistent (AXI principle 1).

export function print(text: string): void {
  process.stdout.write(text + "\n");
}

// TOON spec section 7.2: strings that would otherwise read as another type or
// as structure. Names in Live can be any of these ("808", "true", "-6 dB").
const READS_AS_OTHER_TYPE = /^(?:true|false|null)$|^[+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/;
const READS_AS_STRUCTURE = /^$|^[ \t]|[ \t]$|^[-#]|[:"\\[\]{},\u0000-\u001f]/;

const ESCAPES: Record<string, string> = { "\\": "\\\\", '"': '\\"', "\n": "\\n", "\r": "\\r", "\t": "\\t" };

function quote(s: string): string {
  return `"${s.replace(/[\\"\u0000-\u001f]/g, (c) => ESCAPES[c] ?? `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`)}"`;
}

export function toonValue(value: unknown): string {
  if (value === null || value === undefined) return "null";
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return "null";
    // Live stores most values as 32-bit floats, which arrive as doubles such as
    // 0.8500000238418579; 7 significant digits is all a float32 holds.
    return String(Number.isInteger(value) ? value : Number(value.toPrecision(7)));
  }
  const s = String(value);
  if (typeof value === "boolean") return s;
  return READS_AS_OTHER_TYPE.test(s) || READS_AS_STRUCTURE.test(s) ? quote(s) : s;
}

function toonKey(key: string): string {
  return /^[A-Za-z_][A-Za-z0-9_.]*$/.test(key) ? key : quote(key);
}

export function emitList(name: string, rows: Array<Record<string, unknown>>, fields: string[]): string {
  const header = `${toonKey(name)}[${rows.length}]{${fields.map(toonKey).join(",")}}:`;
  const lines = rows.map(
    (row) => "  " + fields.map((f) => toonValue(row[f])).join(","),
  );
  return [header, ...lines].join("\n");
}

/** A named block of pre-formatted lines, e.g. help[2]: or next[3]:. */
export function emitBlock(name: string, lines: string[]): string {
  return [`${name}[${lines.length}]:`, ...lines.map((l) => "  " + l)].join("\n");
}

/** `key: value` lines; an array of plain values becomes `key[N]: a,b`. */
export function emitKV(pairs: Array<[string, unknown]>): string {
  return pairs
    .map(([k, v]) => {
      if (!Array.isArray(v)) return `${toonKey(k)}: ${toonValue(v)}`;
      return v.length === 0 ? `${toonKey(k)}: []` : `${toonKey(k)}[${v.length}]: ${v.map(toonValue).join(",")}`;
    })
    .join("\n");
}
