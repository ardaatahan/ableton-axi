// Command-line text to the typed values the Remote Script validates. Each
// parser fails with a UsageError naming the argument, so nothing reaches Live
// unless every argument converted.

import { UsageError } from "../output/errors.js";

export type ParamType = "int" | "number" | "db" | "string" | "bool" | "json" | "int-list";

export function parseValue(raw: string, type: ParamType, label: string): unknown {
  switch (type) {
    case "int": {
      if (!/^-?\d+$/.test(raw.trim())) throw new UsageError(`${label} must be a whole number, got '${raw}'`);
      return Number(raw);
    }
    case "number": {
      const n = Number(raw);
      if (raw.trim() === "" || !Number.isFinite(n)) throw new UsageError(`${label} must be a number, got '${raw}'`);
      return n;
    }
    case "db": {
      // The Remote Script takes a number of dB, or the words for the bottom of the fader.
      if (raw === "-inf" || raw === "silence") return raw;
      return parseValue(raw, "number", label);
    }
    case "bool": {
      if (raw !== "true" && raw !== "false") throw new UsageError(`${label} must be true or false, got '${raw}'`);
      return raw === "true";
    }
    case "json": {
      try {
        return JSON.parse(raw);
      } catch {
        throw new UsageError(`${label} is not valid JSON`, `pass a JSON value, e.g. '{"0": 0.5}'`);
      }
    }
    case "int-list": {
      const parts = raw.trim().replace(/^\[|\]$/g, "").split(",").map((p) => p.trim()).filter(Boolean);
      if (parts.length === 0 || parts.some((p) => !/^\d+$/.test(p))) {
        throw new UsageError(`${label} must be comma-separated indices, e.g. 0,1`);
      }
      return parts.map(Number);
    }
    default:
      return raw;
  }
}

export interface Note {
  pitch: number;
  start_time: number;
  duration: number;
  velocity: number;
}

export const NOTE_SYNTAX = "pitch:start:duration[:velocity]";

/**
 * Parses the compact note form `pitch:start:duration[:velocity]` (beats from
 * the clip start; velocity defaults to 100, as in add_notes_to_clip). Ranges
 * match the ones add_notes_to_clip documents, so a note the Remote Script
 * would refuse is refused here before anything is sent.
 */
export function parseNote(spec: string): Note {
  const parts = spec.split(":");
  const fail = (why: string) =>
    new UsageError(`invalid note '${spec}': ${why}`, `write notes as ${NOTE_SYNTAX}, e.g. 60:0:1:100 (middle C on beat 1 for one beat)`);
  if (parts.length < 3 || parts.length > 4) throw fail("expected 3 or 4 numbers separated by ':'");
  const nums = parts.map((p) => (p.trim() === "" ? NaN : Number(p)));
  const [pitch, start, duration, velocity = 100] = nums as [number, number, number, number?];
  if (!Number.isInteger(pitch) || pitch < 0 || pitch > 127) throw fail("pitch must be a whole number 0..127");
  if (!Number.isFinite(start) || start < 0) throw fail("start must be a number of beats >= 0");
  if (!Number.isFinite(duration) || duration <= 0) throw fail("duration must be a number of beats > 0");
  if (!Number.isFinite(velocity) || velocity < 0 || velocity > 127) throw fail("velocity must be 0..127");
  return { pitch, start_time: start, duration, velocity };
}
