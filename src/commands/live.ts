// Every ableton-mcp tool that reaches Live, as an ableton-axi command. Each
// entry names the MCP tool it mirrors (`mcpTool`) and the Remote Script
// command it sends (`remote`); params use the Remote Script's own names, so
// `--json` output and `call` line up with the MCP's documentation.

import type { LiveCommand, ParamSpec } from "./define.js";
import { NOTE_SYNTAX, parseNote, parseValue } from "../ableton/values.js";
import { AxiError, UsageError } from "../output/errors.js";
import { emitKV, print } from "../output/toon.js";
import { checkFields, renderObject } from "../output/shape.js";
import { SCRIPT_VERSION } from "../ableton/client.js";
import {
  renderBrowserTree,
  renderClipNotes,
  renderDeviceChain,
  renderDeviceParameters,
  renderNamedList,
  renderSessionInfo,
  renderTrackInfo,
  renderTracksOverview,
  table,
} from "./render.js";

const TRACK: ParamSpec = { key: "track_index", label: "track", type: "int", positional: true, description: "track index (0-based)" };
const SLOT: ParamSpec = { key: "clip_index", label: "slot", type: "int", positional: true, description: "Session clip slot index (0-based)" };
const TRACK_TYPE: ParamSpec = { key: "track_type", flag: "type", type: "string", values: ["track", "return", "master"], description: "which track list the index points into (default track)" };
const TARGET_ID: ParamSpec = { key: "target_id", type: "string", description: "track identity from a read (track identity/mixer/routing/chain); required for guarded writes" };
const EXPECTED_NAME: ParamSpec = { key: "expected_track_name", flag: "expected-name", type: "string", description: "refuse unless the track still has this name" };
const DEVICE_SELECTOR: ParamSpec[] = [
  { key: "device_path", type: "int-list", description: "device path from 'device chain', e.g. 0 or 0,1,2 (device/chain indices alternate)" },
  { key: "device_index", type: "int", description: "top-level device index (alternative to --device-path)" },
  { key: "device_id", type: "string", description: "device identity from 'device chain'; required for writes" },
  { key: "expected_class", type: "string", description: "refuse unless the device has this class name" },
];

const t = (params: Record<string, unknown>) => params["track_index"];
const s = (params: Record<string, unknown>) => params["clip_index"];

export const LIVE_COMMANDS: LiveCommand[] = [
  // ── session ─────────────────────────────────────────────────────────────
  {
    name: "session info",
    summary: "Tempo, signature, track counts, transport and master state",
    mcpTool: "get_session_info",
    rows: false,
    remote: "get_session_info",
    params: [],
    examples: ["ableton-axi session info"],
    render: renderSessionInfo,
    next: () => ["ableton-axi track list"],
  },
  {
    name: "session snapshot",
    summary: "Full project state: every track, clip, device (large; prefer track info)",
    mcpTool: "get_session_snapshot",
    remote: "get_session_snapshot",
    params: [
      { key: "include_notes", flag: "notes", type: "bool", description: "include MIDI notes (default true)" },
      { key: "include_params", flag: "params", type: "bool", description: "include device parameters (default true)" },
    ],
    examples: ["ableton-axi session snapshot --notes false --params false"],
  },
  {
    name: "session script",
    summary: "Remote Script version and capabilities (the handshake)",
    mcpTool: "get_remote_script_info",
    rows: false,
    remote: "get_script_info",
    params: [],
    examples: ["ableton-axi session script"],
    render: (r: any, ctx) => {
      const caps: string[] = Array.isArray(r?.capabilities) ? r.capabilities : [];
      const head: Array<[string, unknown]> = Object.entries(r ?? {}).filter(([k, v]) => k !== "capabilities" && v !== null && v !== undefined);
      head.push(["expected_version", SCRIPT_VERSION], ["up_to_date", String(r?.script_version) === SCRIPT_VERSION]);
      print(emitKV(head));
      print(emitKV([["capabilities", ctx.out.full ? caps : `${caps.length} commands (--full lists them)`]]));
    },
    next: () => ["ableton-axi call <command> --params '{...}'"],
  },

  // ── transport ───────────────────────────────────────────────────────────
  {
    name: "transport play",
    summary: "Start playback",
    mcpTool: "start_playback",
    remote: "start_playback",
    params: [],
    writes: true,
    examples: ["ableton-axi transport play"],
    next: () => ["ableton-axi transport stop"],
  },
  {
    name: "transport stop",
    summary: "Stop playback",
    mcpTool: "stop_playback",
    remote: "stop_playback",
    params: [],
    writes: true,
    examples: ["ableton-axi transport stop"],
  },
  {
    name: "transport tempo",
    summary: "Set the tempo in BPM (20-999)",
    mcpTool: "set_tempo",
    remote: "set_tempo",
    params: [{ key: "tempo", label: "bpm", type: "number", positional: true, description: "beats per minute, 20..999" }],
    writes: true,
    examples: ["ableton-axi transport tempo 128"],
  },
  {
    name: "transport get",
    summary: "Transport and song settings (metronome, groove, swing, key, loop)",
    mcpTool: "get_transport",
    rows: false,
    remote: "get_transport",
    params: [],
    examples: ["ableton-axi transport get"],
    render: (r, ctx) => renderObject(r, { full: ctx.out.full, omit: ctx.out.full ? [] : ["supported_settings"] }),
  },
  {
    name: "transport set",
    summary: "Change song settings: tempo, time signature, metronome, overdub, groove, swing, key",
    mcpTool: "set_song_settings",
    remote: "set_song_settings",
    params: [
      { key: "tempo", type: "number", description: "BPM, 20..999" },
      { key: "signature_numerator", flag: "numerator", type: "int", description: "time signature numerator, 1..99" },
      { key: "signature_denominator", flag: "denominator", type: "int", values: ["1", "2", "4", "8", "16"], description: "time signature denominator" },
      { key: "metronome", type: "bool", description: "metronome on/off" },
      { key: "overdub", type: "bool", description: "session overdub on/off" },
      { key: "arrangement_overdub", type: "bool", description: "arrangement overdub on/off" },
      { key: "scale_mode", type: "bool", description: "scale mode on/off" },
      { key: "groove_amount", flag: "groove", type: "number", description: "global groove amount, 0..1.31" },
      { key: "swing_amount", flag: "swing", type: "number", description: "swing amount, 0..1" },
      { key: "root_note", type: "int", description: "song key root, 0 (C) .. 11 (B)" },
    ],
    writes: true,
    examples: ["ableton-axi transport set --numerator 3 --denominator 4", "ableton-axi transport set --metronome true --swing 0.2"],
    render: (r, ctx) => renderObject(r, { full: ctx.out.full, omit: ctx.out.full ? [] : ["supported_settings"] }),
  },
  {
    name: "transport stop-clips",
    summary: "Stop all playing clips",
    mcpTool: "stop_all_clips",
    remote: "stop_all_clips",
    params: [],
    writes: true,
    examples: ["ableton-axi transport stop-clips"],
  },
  {
    name: "transport jump-to-cue",
    summary: "Move the playhead to a locator (playback must be stopped)",
    mcpTool: "jump_to_cue",
    remote: "jump_to_cue",
    params: [
      { key: "cue_index", label: "cue", type: "int", positional: true, description: "locator index from 'arrangement locators'" },
      { key: "cue_id", type: "string", description: "locator identity from 'arrangement locators' (required by Live)" },
    ],
    writes: true,
    examples: ["ableton-axi transport jump-to-cue 0 --cue-id <target_id>"],
  },
  {
    name: "transport seek",
    summary: "Move the arrangement playhead to a beat (playback must be stopped)",
    mcpTool: "set_arrangement_time",
    remote: "set_current_song_time",
    params: [{ key: "time", label: "beat", type: "number", positional: true, description: "beats from the arrangement start, e.g. 8 = bar 3 in 4/4" }],
    writes: true,
    examples: ["ableton-axi transport seek 16"],
  },

  // ── track ───────────────────────────────────────────────────────────────
  {
    name: "track list",
    summary: "All tracks: index, name, type, clip and device counts, mute/solo/arm",
    mcpTool: "get_tracks_overview",
    remote: "get_tracks_overview",
    params: [{ key: "limit", type: "int", description: "max tracks, 1..128 (default 128)" }],
    examples: ["ableton-axi track list"],
    render: renderTracksOverview,
    next: () => ["ableton-axi track info <track>"],
  },
  {
    name: "track info",
    summary: "One track: mixer state, clips in its slots, devices",
    mcpTool: "get_track_info",
    remote: "get_track_info",
    params: [TRACK],
    examples: ["ableton-axi track info 0"],
    render: renderTrackInfo,
    next: (p) => [`ableton-axi clip notes ${t(p)} <slot>`],
  },
  {
    name: "track create-midi",
    summary: "Create a MIDI track",
    mcpTool: "create_midi_track",
    remote: "create_midi_track",
    params: [{ key: "index", type: "int", description: "insert position (default -1 = end)" }],
    writes: true,
    examples: ["ableton-axi track create-midi"],
    next: (_p, r) => [`ableton-axi clip create ${r?.index ?? "<track>"} 0 --length 4`],
  },
  {
    name: "track create-audio",
    summary: "Create an audio track",
    mcpTool: "create_audio_track",
    remote: "create_audio_track",
    params: [{ key: "index", type: "int", description: "insert position (default -1 = end)" }],
    writes: true,
    examples: ["ableton-axi track create-audio"],
    next: (_p, r) => [`ableton-axi clip create-audio ${r?.index ?? "<track>"} 0 /absolute/path.wav`],
  },
  {
    name: "track rename",
    summary: "Rename a track",
    mcpTool: "set_track_name",
    remote: "set_track_name",
    params: [TRACK, { key: "name", type: "string", positional: true, description: "new track name" }],
    writes: true,
    examples: ['ableton-axi track rename 0 "Bass"'],
  },
  {
    name: "track identity",
    summary: "Opaque track (and slot/clip) identities needed by guarded writes",
    mcpTool: "get_target_identity",
    rows: false,
    remote: "get_target_identity",
    params: [{ ...TRACK, optional: true, description: "track index (default 0)" }, TRACK_TYPE, { key: "clip_index", flag: "slot", type: "int", description: "also return this slot's and its clip's identity" }],
    examples: ["ableton-axi track identity 0 --slot 0"],
  },
  {
    name: "track mixer",
    summary: "Mixer state of a track/return/master (volume, dB, pan, sends) and its identity",
    mcpTool: "get_mixer_state",
    remote: "get_mixer_state",
    params: [{ ...TRACK, optional: true, description: "track index (default 0)" }, TRACK_TYPE],
    examples: ["ableton-axi track mixer 0", "ableton-axi track mixer --type master"],
    next: (p) => [`ableton-axi track set-mixer ${t(p) ?? 0} --target-id <target_id> --volume-db -6`],
  },
  {
    name: "track set-mixer",
    summary: "Guarded mixer write: volume or volume dB, pan, sends, mute/solo/arm",
    mcpTool: "set_track_mixer",
    remote: "set_track_mixer",
    params: [
      TRACK,
      TRACK_TYPE,
      TARGET_ID,
      EXPECTED_NAME,
      { key: "volume", type: "number", description: "volume in Live parameter units" },
      { key: "volume_db", type: "db", description: "volume in dB, or 'silence' / '-inf'" },
      { key: "panning", type: "number", description: "pan, -1..1" },
      { key: "sends", type: "json", description: "send levels by index, e.g. '{\"0\": 0.5}'" },
      { key: "mute", type: "bool", description: "mute" },
      { key: "solo", type: "bool", description: "solo" },
      { key: "arm", type: "bool", description: "record arm" },
      { key: "exclusive_solo", type: "bool", description: "unsolo other tracks (needs --solo true)" },
    ],
    writes: true,
    examples: ["ableton-axi track set-mixer 0 --target-id <target_id> --volume-db -6 --panning -0.2"],
  },
  {
    name: "track routing",
    summary: "Current and available input/output routing of a track",
    mcpTool: "get_track_routing",
    remote: "get_track_routing",
    params: [{ ...TRACK, optional: true, description: "track index (default 0)" }, TRACK_TYPE],
    examples: ["ableton-axi track routing 0"],
  },
  {
    name: "track set-routing",
    summary: "Guarded routing write (exact names from 'track routing')",
    mcpTool: "set_track_routing",
    remote: "set_track_routing",
    params: [
      TRACK,
      TRACK_TYPE,
      TARGET_ID,
      EXPECTED_NAME,
      { key: "input_type", type: "string", description: "input routing type name" },
      { key: "input_channel", type: "string", description: "input routing channel name" },
      { key: "output_type", type: "string", description: "output routing type name" },
      { key: "output_channel", type: "string", description: "output routing channel name" },
    ],
    writes: true,
    examples: ['ableton-axi track set-routing 0 --target-id <target_id> --output-type "Master"'],
  },

  // ── clip ────────────────────────────────────────────────────────────────
  {
    name: "clip create",
    summary: "Create an empty MIDI clip in a Session slot",
    mcpTool: "create_clip",
    remote: "create_clip",
    params: [TRACK, SLOT, { key: "length", type: "number", description: "length in beats (default 4)" }],
    writes: true,
    examples: ["ableton-axi clip create 0 0 --length 4"],
    next: (p) => [`ableton-axi clip add-notes ${t(p)} ${s(p)} 60:0:1:100 64:1:1:100`],
  },
  {
    name: "clip create-audio",
    summary: "Create an audio clip from a file (audio track, empty slot, Live 12.0.5+)",
    mcpTool: "create_audio_clip",
    remote: "create_audio_clip",
    params: [TRACK, SLOT, { key: "path", type: "string", positional: true, description: "absolute path to an audio file" }],
    writes: true,
    examples: ["ableton-axi clip create-audio 1 0 /Users/me/kick.wav"],
  },
  {
    name: "clip add-notes",
    summary: `Add MIDI notes to a Session clip (additive), each as ${NOTE_SYNTAX}`,
    mcpTool: "add_notes_to_clip",
    remote: "add_notes_to_clip",
    params: [TRACK, SLOT],
    extraArgs: [{ name: "notes...", required: false, description: `notes as ${NOTE_SYNTAX} in beats; velocity defaults to 100` }],
    extraFlags: [{ name: "notes-json", type: "string", description: "notes as a JSON array of objects (pitch, start_time, duration, velocity, mute, probability, velocity_deviation, release_velocity)" }],
    extraParams: (parsed, rest) => {
      const notes: unknown[] = rest.map(parseNote);
      const raw = parsed.flags["notes-json"];
      if (typeof raw === "string") {
        const extra = parseValue(raw, "json", "--notes-json");
        if (!Array.isArray(extra)) throw new UsageError("--notes-json must be a JSON array of note objects");
        notes.push(...extra);
      }
      if (notes.length === 0) throw new UsageError("no notes given", `pass notes as ${NOTE_SYNTAX}, e.g. 'ableton-axi clip add-notes 0 0 60:0:1:100 64:1:1'`);
      return { notes };
    },
    writes: true,
    examples: ["ableton-axi clip add-notes 0 0 60:0:1:100 64:1:1:100 67:2:2", `ableton-axi clip add-notes 0 0 --notes-json '[{"pitch":60,"start_time":0,"duration":1,"probability":0.5}]'`],
    next: (p) => [`ableton-axi clip fire ${t(p)} ${s(p)}`],
  },
  {
    name: "clip notes",
    summary: "Read every MIDI note in a Session clip",
    mcpTool: "get_clip_notes",
    remote: "get_clip_notes",
    params: [TRACK, SLOT],
    examples: ["ableton-axi clip notes 0 0"],
    render: renderClipNotes,
  },
  {
    name: "clip clear-notes",
    summary: "Remove all MIDI notes from a Session clip",
    mcpTool: "clear_notes_from_clip",
    remote: "clear_notes_from_clip",
    params: [TRACK, SLOT],
    writes: true,
    examples: ["ableton-axi clip clear-notes 0 0"],
  },
  {
    name: "clip rename",
    summary: "Rename a Session clip",
    mcpTool: "set_clip_name",
    remote: "set_clip_name",
    params: [TRACK, SLOT, { key: "name", type: "string", positional: true, description: "new clip name" }],
    writes: true,
    examples: ['ableton-axi clip rename 0 0 "Verse"'],
  },
  {
    name: "clip fire",
    summary: "Launch a Session clip",
    mcpTool: "fire_clip",
    remote: "fire_clip",
    params: [TRACK, SLOT],
    writes: true,
    examples: ["ableton-axi clip fire 0 0"],
    next: (p) => [`ableton-axi clip stop ${t(p)} ${s(p)}`],
  },
  {
    name: "clip stop",
    summary: "Stop a Session clip",
    mcpTool: "stop_clip",
    remote: "stop_clip",
    params: [TRACK, SLOT],
    writes: true,
    examples: ["ableton-axi clip stop 0 0"],
  },
  {
    name: "clip delete",
    summary: "Delete the clip in a Session slot (off unless the safety config allows deletion)",
    mcpTool: "delete_clip",
    remote: "delete_clip",
    params: [TRACK, SLOT],
    writes: true,
    examples: ["ableton-axi clip delete 0 0"],
  },
  {
    name: "clip get-notes",
    summary: "Read notes with stable note IDs from a Session or Arrangement clip",
    mcpTool: "get_notes",
    remote: "get_notes",
    params: [TRACK, SLOT, { key: "location", type: "string", values: ["session", "arrangement"], description: "where the clip lives (default session)" }],
    examples: ["ableton-axi clip get-notes 0 0", "ableton-axi clip get-notes 0 2 --location arrangement"],
    extraParams: (parsed) => (parsed.flags["location"] ? {} : { location: "session" }),
    render: renderNamedList("notes", ["note_id", "pitch", "start_time", "duration", "velocity", "mute"]),
  },
  {
    name: "clip modify-notes",
    summary: "Change notes in place by note_id (guarded; IDs from 'clip get-notes')",
    mcpTool: "modify_notes",
    remote: "modify_notes",
    params: [
      TRACK,
      SLOT,
      { key: "location", type: "string", values: ["session", "arrangement"], description: "where the clip lives (default session)" },
      TARGET_ID,
      { key: "clip_id", type: "string", description: "clip identity from 'clip get-notes'" },
      { key: "notes", type: "json", description: "JSON array of {note_id, changed fields}" },
    ],
    extraParams: (parsed) => (parsed.flags["location"] ? {} : { location: "session" }),
    writes: true,
    examples: [`ableton-axi clip modify-notes 0 0 --target-id <id> --clip-id <id> --notes '[{"note_id":1,"velocity":80}]'`],
  },

  // ── device ──────────────────────────────────────────────────────────────
  {
    name: "device load",
    summary: "Load an instrument, effect or preset onto a track by browser URI",
    mcpTool: "load_instrument_or_effect",
    remote: "load_browser_item",
    params: [TRACK, { key: "item_uri", label: "uri", type: "string", positional: true, description: "browser item URI (from 'browser search' or 'browser items')" }],
    writes: true,
    examples: ["ableton-axi device load 0 'query:Synths#Operator'"],
    next: (p) => [`ableton-axi track info ${t(p)}`],
  },
  {
    name: "device load-drum-kit",
    summary: "Load a drum rack, then the first loadable kit found at a browser path",
    mcpTool: "load_drum_kit",
    remote: "load_browser_item",
    params: [
      TRACK,
      { key: "rack_uri", type: "string", positional: true, description: "drum rack URI" },
      { key: "kit_path", type: "string", positional: true, description: "browser path holding kits, e.g. drums/acoustic" },
    ],
    writes: true,
    examples: ["ableton-axi device load-drum-kit 0 '<rack uri>' drums/acoustic"],
    execute: async (client, p) => {
      const rack = (await client.send("load_browser_item", { track_index: p["track_index"], item_uri: p["rack_uri"] }, { writes: true })) as any;
      if (!rack?.loaded) throw new AxiError(`Live did not load the drum rack '${p["rack_uri"]}'`, "find a rack URI with 'ableton-axi browser search \"drum rack\"'");
      const kits = (await client.send("get_browser_items_at_path", { path: p["kit_path"] })) as any;
      if (kits?.error) throw new AxiError(`loaded the drum rack but found no kits: ${kits.error}`, "list the kit folders with 'ableton-axi browser tree --category drums'");
      // A kit folder such as 'drums' lists the empty Drum Rack first; loading it
      // again adds no kit and Live never reports the load as finished.
      const kit = (Array.isArray(kits?.items) ? kits.items : []).find((i: any) => i.is_loadable && i.uri !== p["rack_uri"]);
      if (!kit) throw new AxiError(`loaded the drum rack but no loadable kit is at '${p["kit_path"]}'`, `list it with 'ableton-axi browser items ${p["kit_path"]}'`);
      await client.send("load_browser_item", { track_index: p["track_index"], item_uri: kit.uri }, { writes: true });
      return { rack_loaded: true, kit: kit.name, kit_uri: kit.uri, track_index: p["track_index"] };
    },
  },
  {
    name: "device params",
    summary: "All parameters of a top-level device (index, name, value, min, max)",
    mcpTool: "get_device_parameters",
    remote: "get_device_parameters",
    params: [TRACK, { key: "device_index", label: "device", type: "int", positional: true, description: "device index in the track's chain" }],
    examples: ["ableton-axi device params 0 0"],
    render: renderDeviceParameters,
    next: (p) => [`ableton-axi device set-param ${t(p)} ${p["device_index"]} <param> <value>`],
  },
  {
    name: "device set-param",
    summary: "Set one parameter of a top-level device (Live parameter units)",
    mcpTool: "set_device_parameter",
    remote: "set_device_parameter",
    params: [
      TRACK,
      { key: "device_index", label: "device", type: "int", positional: true, description: "device index in the track's chain" },
      { key: "parameter_index", label: "param", type: "int", positional: true, description: "parameter index from 'device params'" },
      { key: "value", type: "number", positional: true, description: "new value in Live parameter units" },
    ],
    writes: true,
    examples: ["ableton-axi device set-param 0 0 3 0.75"],
  },
  {
    name: "device chain",
    summary: "Nested devices, rack chains, parameters and identities on a track",
    mcpTool: "get_device_chain",
    remote: "get_device_chain",
    params: [{ ...TRACK, optional: true, description: "track index (default 0)" }, TRACK_TYPE],
    examples: ["ableton-axi device chain 0", "ableton-axi device chain 0 --full", "ableton-axi device chain --type master"],
    render: renderDeviceChain,
    next: (p, r) =>
      Array.isArray(r?.devices) && r.devices.length > 0
        ? [`ableton-axi device chain ${p["track_index"] ?? 0} --full`]
        : [`ableton-axi device load ${p["track_index"] ?? 0} <uri>`],
  },
  {
    name: "device set-value",
    summary: "Guarded parameter write by identity, as a value or a display value (e.g. '1 kHz')",
    mcpTool: "set_device_parameter_value",
    remote: "set_device_parameter_value",
    params: [
      TRACK,
      TRACK_TYPE,
      TARGET_ID,
      EXPECTED_NAME,
      ...DEVICE_SELECTOR,
      { key: "parameter_index", type: "int", description: "parameter index" },
      { key: "parameter_id", type: "string", description: "parameter identity from 'device chain'" },
      { key: "value", type: "number", description: "new value (give this or --display-value)" },
      { key: "display_value", type: "string", description: "new value as Live displays it, e.g. '250 ms'" },
    ],
    writes: true,
    examples: ["ableton-axi device set-value 0 --target-id <id> --device-path 0 --device-id <id> --parameter-index 5 --parameter-id <id> --display-value '1 kHz'"],
  },
  {
    name: "device rack",
    summary: "A rack's chains and nested parameters",
    mcpTool: "get_rack",
    remote: "get_rack",
    params: [{ ...TRACK, optional: true, description: "track index (default 0)" }, TRACK_TYPE, ...DEVICE_SELECTOR.slice(0, 2)],
    examples: ["ableton-axi device rack 0 --device-path 0"],
  },
  {
    name: "device set-rack-chain",
    summary: "Guarded rack chain write: mute, solo, volume, panning",
    mcpTool: "set_rack_chain",
    remote: "set_rack_chain",
    params: [
      TRACK,
      TRACK_TYPE,
      TARGET_ID,
      EXPECTED_NAME,
      ...DEVICE_SELECTOR,
      { key: "chain_index", type: "int", description: "chain index in the rack" },
      { key: "chain_id", type: "string", description: "chain identity from 'device rack'" },
      { key: "mute", type: "bool", description: "chain mute" },
      { key: "solo", type: "bool", description: "chain solo" },
      { key: "volume", type: "number", description: "chain volume" },
      { key: "panning", type: "number", description: "chain pan" },
    ],
    writes: true,
    examples: ["ableton-axi device set-rack-chain 0 --target-id <id> --device-path 0 --device-id <id> --chain-index 1 --chain-id <id> --mute true"],
  },
  {
    name: "device simpler",
    summary: "Read a Simpler's voices, retrigger and playback mode",
    mcpTool: "get_simpler",
    rows: false,
    remote: "get_simpler",
    params: [{ ...TRACK, optional: true, description: "track index (default 0)" }, TRACK_TYPE, ...DEVICE_SELECTOR.slice(0, 2)],
    examples: ["ableton-axi device simpler 0 --device-path 0"],
  },
  {
    name: "device edit-simpler",
    summary: "Guarded Simpler write: voices (1-32), retrigger, playback mode (0-2)",
    mcpTool: "edit_simpler",
    remote: "edit_simpler",
    params: [
      TRACK,
      TRACK_TYPE,
      TARGET_ID,
      EXPECTED_NAME,
      ...DEVICE_SELECTOR,
      { key: "voices", type: "int", description: "polyphony, 1..32" },
      { key: "retrigger", type: "bool", description: "retrigger on/off" },
      { key: "playback_mode", type: "int", values: ["0", "1", "2"], description: "0 classic, 1 one-shot, 2 slicing" },
    ],
    writes: true,
    examples: ["ableton-axi device edit-simpler 0 --target-id <id> --device-path 0 --device-id <id> --voices 4"],
  },

  // ── browser ─────────────────────────────────────────────────────────────
  {
    name: "browser tree",
    summary: "Folders of Live's browser, by category",
    mcpTool: "get_browser_tree",
    rows: false,
    remote: "get_browser_tree",
    params: [{ key: "category_type", flag: "category", type: "string", values: ["all", "instruments", "sounds", "drums", "audio_effects", "midi_effects"], description: "which categories (default all)" }],
    extraParams: (parsed) => (parsed.flags["category"] ? {} : { category_type: "all" }),
    examples: ["ableton-axi browser tree --category instruments"],
    render: renderBrowserTree,
    next: () => ["ableton-axi browser items <path>"],
  },
  {
    name: "browser items",
    summary: "Items at a browser path, with their URIs",
    mcpTool: "get_browser_items_at_path",
    remote: "get_browser_items_at_path",
    params: [{ key: "path", type: "string", positional: true, description: "category/folder/subfolder, e.g. instruments/Operator" }],
    examples: ["ableton-axi browser items instruments"],
    render: renderNamedList("items", ["name", "is_folder", "is_loadable", "uri"]),
    next: () => ["ableton-axi device load <track> <uri>"],
  },
  {
    name: "browser search",
    summary: "Search the browser by name (bounded)",
    mcpTool: "search_browser",
    remote: "search_browser",
    params: [
      { key: "query", type: "string", positional: true, description: "text to match in item names" },
      { key: "category", type: "string", values: ["instruments", "sounds", "drums", "audio_effects", "midi_effects", "plugins", "packs", "samples", "max_for_live", "user_library"], description: "limit to one category" },
      { key: "max_results", type: "int", description: "1..100 (default 20)" },
      { key: "max_nodes", type: "int", description: "1..1500 (default 1500)" },
      { key: "max_depth", type: "int", description: "0..12 (default 12)" },
      { key: "max_ms", type: "number", description: "time budget in ms, 10..5000 (default 2000)" },
    ],
    examples: ['ableton-axi browser search "Operator" --category instruments --max-depth 1'],
    render: renderNamedList("results", ["name", "path", "is_loadable", "uri"]),
    // Live walks the browser depth-first at a few hundred items per second, so
    // a deep search often stops at its time budget before reaching top-level
    // devices; a shallow search in one category finds them at once.
    next: (p, r) =>
      Array.isArray(r?.results) && r.results.length > 0
        ? ["ableton-axi device load <track> <uri>"]
        : [`ableton-axi browser search ${JSON.stringify(String(p["query"]))} --category ${p["category"] ?? "instruments"} --max-depth 1`, "ableton-axi browser tree --category instruments"],
  },

  // ── arrangement ─────────────────────────────────────────────────────────
  {
    name: "arrangement show",
    summary: "Switch Live's main window to the Arrangement view",
    mcpTool: "switch_to_arrangement_view",
    remote: "switch_to_arrangement_view",
    params: [],
    writes: true,
    examples: ["ableton-axi arrangement show"],
  },
  {
    name: "arrangement clips",
    summary: "Clips placed in the Arrangement timeline of a track",
    mcpTool: "get_arrangement_clips",
    remote: "get_arrangement_clips",
    params: [TRACK],
    examples: ["ableton-axi arrangement clips 0"],
    render: renderNamedList("clips", ["name", "start_time", "end_time", "length", "is_playing"]),
  },
  {
    name: "arrangement add-clip",
    summary: "Copy a Session clip into the Arrangement at a beat",
    mcpTool: "duplicate_to_arrangement",
    remote: "duplicate_session_clip_to_arrangement",
    params: [TRACK, SLOT, { key: "destination_time", label: "beat", type: "number", positional: true, description: "arrangement position in beats" }],
    writes: true,
    examples: ["ableton-axi arrangement add-clip 0 0 16"],
    next: (p) => [`ableton-axi arrangement clips ${t(p)}`],
  },
  {
    name: "arrangement rename-clip",
    summary: "Rename an Arrangement clip (index in start-time order)",
    mcpTool: "set_arrangement_clip_name",
    remote: "set_arrangement_clip_name",
    params: [TRACK, { key: "clip_index", label: "clip", type: "int", positional: true, description: "index from 'arrangement clips'" }, { key: "name", type: "string", positional: true, description: "new name" }],
    writes: true,
    examples: ['ableton-axi arrangement rename-clip 0 0 "Intro"'],
  },
  {
    name: "arrangement check-sync",
    summary: "Read-only check of Arrangement clips for off-grid starts, gaps and overlaps",
    mcpTool: "check_arrangement_sync",
    remote: "check_arrangement_sync",
    params: [{ key: "bar_beats", type: "number", description: "beats per bar for the grid (default 4)" }],
    examples: ["ableton-axi arrangement check-sync"],
  },
  {
    name: "arrangement locators",
    summary: "Locators (cue points) with their identities",
    mcpTool: "get_locators",
    remote: "get_locators",
    params: [],
    examples: ["ableton-axi arrangement locators"],
    render: renderNamedList("locators", ["cue_index", "name", "time", "target_id"]),
  },
  {
    name: "arrangement add-locator",
    summary: "Create (or rename) a locator at a beat",
    mcpTool: "create_locator",
    remote: "create_locator",
    params: [{ key: "name", type: "string", positional: true, description: "locator label" }, { key: "time", label: "beat", type: "number", positional: true, description: "beat position" }],
    writes: true,
    examples: ['ableton-axi arrangement add-locator "Chorus" 32'],
  },

  // ── structure ───────────────────────────────────────────────────────────
  {
    name: "structure get",
    summary: "Tracks and scenes with identities, for structural edits",
    mcpTool: "get_structure",
    remote: "get_structure",
    params: [{ key: "limit", type: "int", description: "max tracks/scenes, 1..128" }],
    examples: ["ableton-axi structure get"],
    render: (r: any, ctx) => {
      const tracks = r?.tracks ?? [];
      const scenes = r?.scenes ?? [];
      checkFields(ctx.out.fields, [tracks, scenes]);
      if (r?.truncated) print(emitKV([["truncated", true]]));
      table("tracks", tracks, ctx, ["track_index", "name", "target_id"], { empty: "tracks" });
      table("scenes", scenes, ctx, ["scene_index", "name", "target_id"], { empty: "scenes" });
    },
  },
  {
    name: "structure edit",
    summary: "Guarded create/duplicate/rename/delete of tracks, scenes and clips",
    mcpTool: "edit_structure",
    remote: "edit_structure",
    params: [
      {
        key: "action",
        type: "string",
        positional: true,
        values: ["create_track", "create_scene", "duplicate_track", "duplicate_scene", "duplicate_clip", "delete_track", "delete_scene", "delete_clip", "rename_track", "rename_scene", "rename_clip"],
        description: "create_track|create_scene|duplicate_track|duplicate_scene|duplicate_clip|delete_track|delete_scene|delete_clip|rename_track|rename_scene|rename_clip",
      },
      { key: "track_index", flag: "track", type: "int", description: "track index (track and clip actions)" },
      TARGET_ID,
      EXPECTED_NAME,
      { key: "scene_index", flag: "scene", type: "int", description: "scene index (scene actions)" },
      { key: "scene_id", type: "string", description: "scene identity from 'structure get'" },
      { key: "clip_index", flag: "slot", type: "int", description: "slot index (clip actions)" },
      { key: "clip_id", type: "string", description: "clip identity from 'track identity --slot'" },
      { key: "destination_index", type: "int", description: "empty destination slot (duplicate_clip)" },
      { key: "destination_slot_id", type: "string", description: "destination slot identity (duplicate_clip)" },
      { key: "kind", type: "string", values: ["midi", "audio"], description: "track kind (create_track)" },
      { key: "name", type: "string", description: "name (create_track, rename_*)" },
      { key: "clip_length", type: "number", description: "MIDI clip length for create_track" },
    ],
    writes: true,
    examples: ["ableton-axi structure edit create_track --kind midi --name Lead", "ableton-axi structure edit rename_scene --scene 0 --scene-id <id> --name Verse"],
  },
];
