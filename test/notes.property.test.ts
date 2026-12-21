// Rules for the compact note form `pitch:start:duration[:velocity]` that
// `clip add-notes` accepts. Source: the brief's job "add a clip with notes",
// with the ranges add_notes_to_clip documents in ableton-mcp (pitch 0..127,
// start >= 0, duration > 0, velocity 0..127; nothing is clamped).
//
// Rule 1: every note written with values inside those ranges reaches Live as
// exactly the four numbers typed.
// Rule 2: a note with any one value outside them is refused with a usage
// error, so nothing is sent to Live.
//
// The fixed seed makes every run try the same cases.

import { describe, expect, it } from "vitest";
import { parseNote } from "../src/ableton/values.js";
import { UsageError } from "../src/output/errors.js";

const SEED = 0x5eed_ab1e;
const CASES = 5_000;

// mulberry32, a public-domain 32-bit PRNG: the same seed gives the same
// cases on every machine and Node version.
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Rand = () => number;
const pick = <T>(r: Rand, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]!;
const int = (r: Rand, lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));

// Beat values the way real clips hold them: on the 1/16 and triplet grids,
// unquantized doubles, and the extremes of the range.
function beats(r: Rand, allowZero: boolean): number {
  switch (int(r, 0, 5)) {
    case 0:
      return int(r, allowZero ? 0 : 1, 256) / 16;
    case 1:
      return int(r, allowZero ? 0 : 1, 96) / 3;
    case 2:
      return r() * 64 + (allowZero ? 0 : Number.EPSILON);
    case 3:
      return pick(r, allowZero ? [0, 0.1 + 0.2, 1e-9, 4096] : [Number.MIN_VALUE, 0.1 + 0.2, 1e-9, 4096]);
    case 4:
      return int(r, allowZero ? 0 : 1, 2000);
    default:
      return Math.fround(r() * 32) || (allowZero ? 0 : 0.5);
  }
}

function validNote(r: Rand) {
  return {
    pitch: pick(r, [0, 127, int(r, 0, 127), int(r, 24, 96)]),
    start_time: beats(r, true),
    duration: beats(r, false),
    velocity: pick(r, [0, 127, 100, int(r, 0, 127), r() * 127]),
  };
}

const format = (n: { pitch: number; start_time: number; duration: number; velocity: number }) =>
  `${n.pitch}:${n.start_time}:${n.duration}:${n.velocity}`;

function refuses(spec: string): boolean {
  try {
    parseNote(spec);
    return false;
  } catch (err) {
    return err instanceof UsageError;
  }
}

describe("note syntax rule 1: valid notes reach Live unchanged", () => {
  it(`round-trips ${CASES} generated notes (seed ${SEED.toString(16)})`, () => {
    const r = rng(SEED);
    for (let i = 0; i < CASES; i++) {
      const note = validNote(r);
      expect(parseNote(format(note)), format(note)).toEqual(note);
    }
  });

  it("leaves velocity at 100 when the fourth number is omitted", () => {
    expect(parseNote("60:0:1")).toEqual({ pitch: 60, start_time: 0, duration: 1, velocity: 100 });
  });

  it("accepts every whole pitch 0..127 and refuses the whole pitches just outside", () => {
    for (let p = -3; p <= 130; p++) {
      const ok = p >= 0 && p <= 127;
      expect(refuses(`${p}:0:1:100`), `pitch ${p}`).toBe(!ok);
    }
  });
});

describe("note syntax rule 2: an out-of-range value is refused", () => {
  // Each case breaks exactly one field of an otherwise valid note.
  const breakers: Array<[string, (r: Rand) => string, (n: ReturnType<typeof validNote>, bad: string) => string]> = [
    ["pitch above 127", (r) => String(int(r, 128, 100000)), (n, b) => `${b}:${n.start_time}:${n.duration}:${n.velocity}`],
    ["negative pitch", (r) => String(-int(r, 1, 1000)), (n, b) => `${b}:${n.start_time}:${n.duration}:${n.velocity}`],
    ["fractional pitch", (r) => String(int(r, 0, 126) + pick(r, [0.5, 0.25, 0.1])), (n, b) => `${b}:${n.start_time}:${n.duration}:${n.velocity}`],
    ["negative start", (r) => String(-(beats(r, false))), (n, b) => `${n.pitch}:${b}:${n.duration}:${n.velocity}`],
    ["zero or negative duration", (r) => String(pick(r, [0, -0, -beats(r, false)])), (n, b) => `${n.pitch}:${n.start_time}:${b}:${n.velocity}`],
    ["velocity above 127", (r) => String(pick(r, [128, 127.5, 127 + int(r, 1, 1000) / 16, 1e6])), (n, b) => `${n.pitch}:${n.start_time}:${n.duration}:${b}`],
    ["negative velocity", (r) => String(-beats(r, false)), (n, b) => `${n.pitch}:${n.start_time}:${n.duration}:${b}`],
    ["non-number", (r) => pick(r, ["", "x", "NaN", "Infinity", "-Infinity", "1/4"]), (n, b) => `${n.pitch}:${b}:${n.duration}:${n.velocity}`],
  ];

  for (const [name, bad, place] of breakers) {
    it(`refuses a ${name} in 1000 generated notes`, () => {
      const r = rng(SEED ^ name.length);
      for (let i = 0; i < 1000; i++) {
        const spec = place(validNote(r), bad(r));
        expect(refuses(spec), spec).toBe(true);
      }
    });
  }

  it("refuses notes with too few or too many parts", () => {
    for (const spec of ["60", "60:0", "60:0:1:100:5", ""]) expect(refuses(spec), spec).toBe(true);
  });
});
