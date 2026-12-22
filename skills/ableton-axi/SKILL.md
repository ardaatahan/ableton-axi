---
name: ableton-axi
description: "Read and control an open Ableton Live set - transport, tracks, clips, MIDI notes, devices, browser and arrangement - through the AbletonMCP Remote Script, with no MCP server in between. Use when asked to look at, play, write or change music in Ableton Live."
---

# ableton-axi

Read and control an open Ableton Live set - transport, tracks, clips, MIDI notes, devices, browser and arrangement - through the AbletonMCP Remote Script, with no MCP server in between. Built against AXI spec axi/1.0-2026-07 and AbletonMCP Remote Script 1.9.0. Live must be running with AbletonMCP selected as a Control Surface.

If `ableton-axi` is not on the PATH, install it from https://github.com/ardaatahan/ableton-axi (its README has the steps). It is not on npm, so never run it with `npx`.

```
commands[56]{command,summary}:
  session info,"Tempo, signature, track counts, transport and master state"
  session snapshot,"Full project state: every track, clip, device (large; prefer track info)"
  session script,Remote Script version and capabilities (the handshake)
  transport play,Start playback
  transport stop,Stop playback
  transport tempo <bpm>,Set the tempo in BPM (20-999)
  transport get,"Transport and song settings (metronome, groove, swing, key, loop)"
  transport set,"Change song settings: tempo, time signature, metronome, overdub, groove, swing, key"
  transport stop-clips,Stop all playing clips
  transport jump-to-cue <cue>,Move the playhead to a locator (playback must be stopped)
  transport seek <beat>,Move the arrangement playhead to a beat (playback must be stopped)
  track list,"All tracks: index, name, type, clip and device counts, mute/solo/arm"
  track info <track>,"One track: mixer state, clips in its slots, devices"
  track create-midi,Create a MIDI track
  track create-audio,Create an audio track
  track rename <track> <name>,Rename a track
  "track identity [track]",Opaque track (and slot/clip) identities needed by guarded writes
  "track mixer [track]","Mixer state of a track/return/master (volume, dB, pan, sends) and its identity"
  track set-mixer <track>,"Guarded mixer write: volume or volume dB, pan, sends, mute/solo/arm"
  "track routing [track]",Current and available input/output routing of a track
  track set-routing <track>,Guarded routing write (exact names from 'track routing')
  clip create <track> <slot>,Create an empty MIDI clip in a Session slot
  clip create-audio <track> <slot> <path>,"Create an audio clip from a file (audio track, empty slot, Live 12.0.5+)"
  "clip add-notes <track> <slot> [notes...]","Add MIDI notes to a Session clip (additive), each as pitch:start:duration[:velocity]"
  clip notes <track> <slot>,Read every MIDI note in a Session clip
  clip clear-notes <track> <slot>,Remove all MIDI notes from a Session clip
  clip rename <track> <slot> <name>,Rename a Session clip
  clip fire <track> <slot>,Launch a Session clip
  clip stop <track> <slot>,Stop a Session clip
  clip delete <track> <slot>,Delete the clip in a Session slot (off unless the safety config allows deletion)
  clip get-notes <track> <slot>,Read notes with stable note IDs from a Session or Arrangement clip
  clip modify-notes <track> <slot>,Change notes in place by note_id (guarded; IDs from 'clip get-notes')
  device load <track> <uri>,"Load an instrument, effect or preset onto a track by browser URI"
  device load-drum-kit <track> <rack_uri> <kit_path>,"Load a drum rack, then the first loadable kit found at a browser path"
  device params <track> <device>,"All parameters of a top-level device (index, name, value, min, max)"
  device set-param <track> <device> <param> <value>,Set one parameter of a top-level device (Live parameter units)
  "device chain [track]","Nested devices, rack chains, parameters and identities on a track"
  device set-value <track>,"Guarded parameter write by identity, as a value or a display value (e.g. '1 kHz')"
  "device rack [track]",A rack's chains and nested parameters
  device set-rack-chain <track>,"Guarded rack chain write: mute, solo, volume, panning"
  "device simpler [track]","Read a Simpler's voices, retrigger and playback mode"
  device edit-simpler <track>,"Guarded Simpler write: voices (1-32), retrigger, playback mode (0-2)"
  browser tree,"Folders of Live's browser, by category"
  browser items <path>,"Items at a browser path, with their URIs"
  browser search <query>,Search the browser by name (bounded)
  arrangement show,Switch Live's main window to the Arrangement view
  arrangement clips <track>,Clips placed in the Arrangement timeline of a track
  arrangement add-clip <track> <slot> <beat>,Copy a Session clip into the Arrangement at a beat
  arrangement rename-clip <track> <clip> <name>,Rename an Arrangement clip (index in start-time order)
  arrangement check-sync,"Read-only check of Arrangement clips for off-grid starts, gaps and overlaps"
  arrangement locators,Locators (cue points) with their identities
  arrangement add-locator <name> <beat>,Create (or rename) a locator at a beat
  structure get,"Tracks and scenes with identities, for structural edits"
  structure edit <action>,"Guarded create/duplicate/rename/delete of tracks, scenes and clips"
  commands,Remote Script commands the running script accepts
  call <command>,Send any Remote Script command with --params JSON (escape hatch)
conventions[5]:
  indices are 0-based: track, slot (Session clip slot), device; times are in beats
  notes: pitch:start:duration[:velocity], e.g. 60:0:1:100; velocity defaults to 100
  guarded writes (set-mixer, set-routing, set-value, structure edit, ...) need --target-id from a read
  output is TOON; --json raw result, --quiet no hints, --full untruncated; list reads take --fields a,b
  exit codes: 0 ok, 1 error (Live refused or unreachable), 2 usage error
```

Every command supports `--help`. `ableton-axi` with no arguments shows the live session.
