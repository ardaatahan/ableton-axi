// Per-command TOON shapes for Live results whose raw form is mostly noise for
// an agent: empty clip slots, null meters, nested clip objects. Every renderer
// keeps Live's own field names, and --json always prints the raw result.

import type { RenderContext } from "./define.js";
import { emitKV, emitList, print } from "../output/toon.js";
import { autoFields, pickFields, renderObject, truncateRow } from "../output/shape.js";

/** Drops null/undefined values; Live reports unsupported properties as null. */
function present(pairs: Array<[string, unknown]>): Array<[string, unknown]> {
  return pairs.filter(([, v]) => v !== null && v !== undefined);
}

function round(value: unknown, digits = 3): unknown {
  return typeof value === "number" && !Number.isInteger(value) ? Number(value.toFixed(digits)) : value;
}

export function table(name: string, rows: Array<Record<string, unknown>>, ctx: RenderContext, preferred: string[], opts: { total?: number; empty?: string } = {}): void {
  if (rows.length === 0) {
    print(`${name}: 0 ${opts.empty ?? "found"}`);
    return;
  }
  const shaped = rows.map((r) => truncateRow(r, ctx.out.full));
  const fields = ctx.out.fields ?? (ctx.out.full ? Object.keys(shaped[0]!) : autoFields(shaped, preferred, preferred.length || 6));
  print(emitList(name, shaped.map((r) => pickFields(r, fields)), fields, { total: opts.total }));
}

export function renderSessionInfo(r: any): void {
  const master = r.master_track ?? {};
  print(
    emitKV(
      present([
        ["name", r.name],
        ["tempo", round(r.tempo)],
        ["signature", `${r.signature_numerator}/${r.signature_denominator}`],
        ["track_count", r.track_count],
        ["return_track_count", r.return_track_count],
        ["is_playing", r.is_playing],
        ["current_song_time", round(r.current_song_time)],
        ["song_length", round(r.song_length)],
        ["loop", r.loop ? `on (start ${round(r.loop_start)}, length ${round(r.loop_length)})` : "off"],
        ["root_note", r.root_note],
        ["scale_name", r.scale_name],
        ["master.volume", round(master.volume)],
        ["master.panning", round(master.panning)],
        ["master.output_meter_level", round(master.output_meter_level)],
      ]),
    ),
  );
}

export function renderTrackInfo(r: any, ctx: RenderContext): void {
  print(
    emitKV(
      present([
        ["index", r.index],
        ["name", r.name],
        ["type", r.is_midi_track ? "midi" : r.is_audio_track ? "audio" : "other"],
        ["mute", r.mute],
        ["solo", r.solo],
        ["arm", r.arm],
        ["volume", round(r.volume)],
        ["panning", round(r.panning)],
        ["output_meter_level", round(r.output_meter_level)],
      ]),
    ),
  );
  const slots: any[] = Array.isArray(r.clip_slots) ? r.clip_slots : [];
  const clips = slots
    .filter((s) => s.has_clip && s.clip)
    .map((s) => ({ slot: s.index, name: s.clip.name, length: round(s.clip.length), is_playing: s.clip.is_playing, midi_clip_type: s.clip.midi_clip_type }));
  table("clips", clips, ctx, ["slot", "name", "length", "is_playing"], { total: undefined, empty: `clips in ${slots.length} slots` });
  if (clips.length > 0) print(`slots: ${slots.length}`);
  table("devices", Array.isArray(r.devices) ? r.devices : [], ctx, ["index", "name", "class_name", "type"], { empty: "devices" });
}

export function renderTracksOverview(r: any, ctx: RenderContext): void {
  print(emitKV(present([["tempo", round(r.tempo)], ["track_count", r.track_count], ["truncated", r.truncated ? true : null]])));
  table("tracks", Array.isArray(r.tracks) ? r.tracks : [], ctx, ["track_index", "name", "type", "clips", "devices", "mute", "solo", "arm"], { empty: "tracks" });
}

export function renderClipNotes(r: any, ctx: RenderContext): void {
  print(
    emitKV(
      present([
        ["clip_name", r.clip_name],
        ["length", round(r.length)],
        ["note_count", r.note_count],
        ["midi_clip_type", r.midi_clip_type],
        ["notes_may_not_match_ui", r.notes_may_not_match_ui ? true : null],
      ]),
    ),
  );
  const notes = (Array.isArray(r.notes) ? r.notes : []).map((n: any) => ({ ...n, start_time: round(n.start_time, 4), duration: round(n.duration, 4) }));
  table("notes", notes, ctx, ["pitch", "start_time", "duration", "velocity", "mute"], { empty: "notes" });
}

export function renderDeviceParameters(r: any, ctx: RenderContext): void {
  const device = r.device ?? {};
  const params = Array.isArray(device.parameters) ? device.parameters : [];
  const head = Object.fromEntries(Object.entries(device).filter(([k]) => k !== "parameters"));
  renderObject(head, { full: ctx.out.full });
  table(
    "parameters",
    params.map((p: any) => ({ ...p, value: round(p.value), min: round(p.min), max: round(p.max) })),
    ctx,
    ["index", "name", "value", "min", "max", "display_value"],
    { empty: "parameters" },
  );
}

export function renderNamedList(key: string, preferred: string[]) {
  return (r: any, ctx: RenderContext): void => {
    const rows = Array.isArray(r?.[key]) ? r[key] : [];
    const rest = Object.fromEntries(Object.entries(r ?? {}).filter(([k]) => k !== key));
    if (Object.keys(rest).length > 0) renderObject(rest, { full: ctx.out.full });
    table(key, rows, ctx, preferred, { empty: key });
  };
}

interface TreeNode {
  name?: string;
  path?: string;
  has_more?: boolean;
  children?: TreeNode[];
}

/** Browser folders as indented `name (path)` lines: the tree is nested, and a
 * flat table would repeat every parent path on each row. */
export function renderBrowserTree(r: any): void {
  const categories: TreeNode[] = Array.isArray(r?.categories) ? r.categories : [];
  if (categories.length === 0) {
    const available = Array.isArray(r?.available_categories) ? r.available_categories.join(", ") : "";
    print(`categories: 0 found${available ? ` (available: ${available})` : ""}`);
    return;
  }
  const lines: string[] = [];
  const walk = (node: TreeNode, depth: number) => {
    lines.push(`${"  ".repeat(depth + 1)}${node.name ?? "?"}${node.path ? ` (${node.path})` : ""}${node.has_more ? " ..." : ""}`);
    for (const child of node.children ?? []) walk(child, depth + 1);
  };
  for (const c of categories) walk(c, 0);
  print(`tree[${r.total_folders ?? lines.length} folders]:`);
  print(lines.join("\n"));
}
