// The CLI end to end against a stand-in for the Remote Script socket that
// answers with results recorded from Live 12.4 and Remote Script 1.9.0
// (test/fixtures/live). Each test names the intent it owns.

import { afterEach, describe, expect, it } from "vitest";
import { fixture, runCli, startFakeLive, type FakeLive, type Reply } from "./support/fake-live.js";

const ok = (name: string): Reply => ({ status: "success", result: fixture(name) });
const refusal = (name: string): Reply => fixture(name) as Reply;

let live: FakeLive | undefined;
afterEach(async () => {
  await live?.close();
  live = undefined;
});

describe("the brief's Ableton jobs", () => {
  // Source: the brief's token check jobs - read session info, create a MIDI
  // track, add a clip with notes, set tempo, start and stop playback.
  it("sends each job's Remote Script command with its params and prints Live's answer", async () => {
    live = await startFakeLive({
      get_session_info: ok("get_session_info"),
      create_midi_track: ok("create_midi_track"),
      create_clip: ok("create_clip"),
      add_notes_to_clip: ok("add_notes_to_clip"),
      set_tempo: ok("set_tempo"),
      start_playback: ok("start_playback"),
      stop_playback: ok("stop_playback"),
    });
    const port = live.port;

    const info = await runCli(port, "session", "info");
    expect(info.stdout).toContain("tempo: 124");
    expect(info.stdout).toContain("track_count: 5");
    const track = await runCli(port, "track", "create-midi");
    expect(track.stdout).toMatch(/^index: 5$/m);
    expect(track.stdout).toMatch(/^name: 6-MIDI$/m);
    const clip = await runCli(port, "clip", "create", "5", "0", "--length", "4");
    const notes = await runCli(port, "clip", "add-notes", "5", "0", "60:0:1:100", "64:1:1:100", "67:2:1:100", "72:3:1");
    expect(notes.stdout).toMatch(/^note_count: 4$/m);
    const tempo = await runCli(port, "transport", "tempo", "124");
    const play = await runCli(port, "transport", "play");
    expect(play.stdout).toMatch(/^is_playing: true$/m);
    const stop = await runCli(port, "transport", "stop");
    expect(stop.stdout).toMatch(/^is_playing: false$/m);

    for (const r of [info, track, clip, notes, tempo, play, stop]) {
      expect(r.status).toBe(0);
      expect(r.stderr).toBe("");
    }
    expect(live.received).toEqual([
      { type: "get_session_info", params: {} },
      { type: "create_midi_track", params: {} },
      { type: "create_clip", params: { track_index: 5, clip_index: 0, length: 4 } },
      {
        type: "add_notes_to_clip",
        params: {
          track_index: 5,
          clip_index: 0,
          notes: [
            { pitch: 60, start_time: 0, duration: 1, velocity: 100 },
            { pitch: 64, start_time: 1, duration: 1, velocity: 100 },
            { pitch: 67, start_time: 2, duration: 1, velocity: 100 },
            { pitch: 72, start_time: 3, duration: 1, velocity: 100 },
          ],
        },
      },
      { type: "set_tempo", params: { tempo: 124 } },
      { type: "start_playback", params: {} },
      { type: "stop_playback", params: {} },
    ]);
  });

  // Source: note syntax rule 2 (test/notes.property.test.ts) at the layer that
  // can see the socket: a refused note means nothing is sent to Live at all.
  it("sends nothing when one note is out of range", async () => {
    live = await startFakeLive({ add_notes_to_clip: ok("add_notes_to_clip") });
    const r = await runCli(live.port, "clip", "add-notes", "5", "0", "60:0:1", "128:1:1");
    expect(r.status).toBe(2);
    expect(r.stdout).toContain("error: invalid note '128:1:1': pitch must be a whole number 0..127");
    expect(live.received).toEqual([]);
  });
});

describe("errors from Live", () => {
  // Source: the AXI error contract (exit 1, Live's message, a next step).
  it("exits 1 with Live's message and points at the track's slots", async () => {
    live = await startFakeLive({ get_clip_notes: refusal("error-empty-slot") });
    const r = await runCli(live.port, "clip", "notes", "4", "5");
    expect(r.status).toBe(1);
    expect(r.stdout).toBe(
      "error: Live refused get_clip_notes: No clip in slot\n" + "suggestion: 'ableton-axi track info 4' shows that track's clips and devices\n",
    );
  });

  // Source: the live run, where a guarded write without its identity got
  // only "Read the target identity" and no way to find it.
  it("names the missing identity flag and the read that gives it", async () => {
    live = await startFakeLive({ set_track_mixer: refusal("error-identity-required") });
    const r = await runCli(live.port, "track", "set-mixer", "4", "--volume-db", "-6");
    expect(r.status).toBe(1);
    expect(r.stdout).toContain("suggestion: pass --target-id from a fresh read: ableton-axi track identity 4");
  });
});

describe("fixes from the live run", () => {
  // Source: bug found against Live - --volume-db went out as text and the
  // Remote Script refused it with "volume_db must be a number".
  it("sends --volume-db as a number, and the silence words as words", async () => {
    live = await startFakeLive({ set_track_mixer: ok("set_track_mixer") });
    const id = "bdafc1daa2874deab525a7d638222f60";
    const db = await runCli(live.port, "track", "set-mixer", "4", "--target-id", id, "--volume-db", "-6");
    const silent = await runCli(live.port, "track", "set-mixer", "4", "--target-id", id, "--volume-db", "silence");
    expect(db.status).toBe(0);
    expect(silent.status).toBe(0);
    expect(live.received.map((r) => r.params["volume_db"])).toEqual([-6, "silence"]);
  });

  // Source: bug found against Live - the 'drums' folder lists the empty Drum
  // Rack first, so the kit step reloaded the rack and Live never finished.
  it("loads the first kit in the folder, not the rack it just loaded", async () => {
    live = await startFakeLive({
      load_browser_item: ok("load_browser_item"),
      get_browser_items_at_path: ok("get_browser_items_at_path"),
    });
    const r = await runCli(live.port, "device", "load-drum-kit", "7", "query:Drums#Drum%20Rack", "drums");
    expect(r.status).toBe(0);
    expect(live.received.map((q) => q.params["item_uri"] ?? q.params["path"])).toEqual([
      "query:Drums#Drum%20Rack",
      "drums",
      "query:Drums#FileId_5484",
    ]);
  });
});
