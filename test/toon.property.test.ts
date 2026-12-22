// Property: whatever text or number Live reports, the TOON that ableton-axi
// prints for it decodes back to the same value. The decoder is the reference
// one from the TOON project, so the two sides cannot share a mistake.

import { decode } from "@toon-format/toon";
import { describe, expect, it } from "vitest";
import { emitKV, emitList } from "../src/output/toon.js";
import { rng } from "./support/random.js";

const SEED = 0x5eedab1e;
const CASES = 5_000;

const PIECES = ["a", "Z", "7", "0", "-", "+", ".", "e", "#", ":", ",", '"', "\\", "[", "]", "{", "}", " ", "\n", "\r", "\t", "\u0001", "true", "null", "é", "🎹"];

describe("TOON output", () => {
  it(`decodes to the same text and numbers (seed ${SEED.toString(16)}, ${CASES} cases)`, () => {
    const random = rng(SEED);
    for (let i = 0; i < CASES; i++) {
      const text = Array.from({ length: Math.floor(random() * 6) }, () => PIECES[Math.floor(random() * PIECES.length)]).join("");
      // Live's values are 32-bit floats, which 7 significant digits identify.
      const number = Number(((random() - 0.5) * 10 ** Math.floor(random() * 8)).toPrecision(7));
      const row = { text, number, missing: null, on: random() < 0.5 };
      expect(decode(emitKV([["text", text], ["number", number]]))).toEqual({ text, number });
      expect(decode(emitList("rows", [row, row], Object.keys(row)))).toEqual({ rows: [row, row] });
      expect(decode(emitKV([["list", [text, number]]]))).toEqual({ list: [text, number] });
    }
  });
});
