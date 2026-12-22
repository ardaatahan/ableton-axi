# ableton-axi

An [AXI](https://axi.md) command-line version of [ableton-mcp](https://github.com/ahujasid/ableton-mcp): the same Ableton Live commands, as short shell commands with compact [TOON](https://toonformat.dev) output, so an agent can drive Live through the shell tool it already has instead of loading an MCP server's tool definitions.

ableton-axi talks straight to ableton-mcp's Remote Script, the part that runs inside Live. It needs no MCP server and has no runtime dependencies.

## Install

Requires Node.js 20 or newer.

```sh
git clone https://github.com/ardaatahan/ableton-axi.git
cd ableton-axi
npm ci
npm run build
npm link              # puts ableton-axi on your PATH
ableton-axi --version
```

ableton-axi is not on npm, so `npx ableton-axi` does not run this tool.

To let an agent find it when a task is about Live, add the skill (it needs `ableton-axi` on the `PATH`):

```sh
npx skills add ardaatahan/ableton-axi --skill ableton-axi
```

There is no session-start hook: the skill costs an agent nothing in sessions that are not about music.

## Set up Live

ableton-axi uses ableton-mcp's Remote Script (version 1.9.0), unchanged. It was tested with Live 12.4 on macOS.

1. Install the script. With [uv](https://docs.astral.sh/uv/), ableton-mcp's own installer copies it into Live's User Library:

   ```sh
   uvx --from ableton-mcp@1.5.0 ableton-mcp-install-script
   ```

   Or copy [`AbletonMCP_Remote_Script/__init__.py`](https://github.com/ahujasid/ableton-mcp/blob/b13266a/AbletonMCP_Remote_Script/__init__.py) to `<User Library>/Remote Scripts/AbletonMCP/__init__.py` yourself. The User Library is `~/Music/Ableton/User Library` on macOS and `Documents\Ableton\User Library` on Windows by default.
2. Restart Live.
3. In Live, open Settings › Tempo & MIDI (Link, Tempo & MIDI in older versions) and set a Control Surface to `AbletonMCP`, with Input and Output set to None.

The script listens on `127.0.0.1:9877`. Run `ableton-axi` with no arguments to check the connection: it shows the open set, or the setup steps when Live cannot be reached. `ABLETON_HOST` and `ABLETON_PORT` override the address.

## Commands

```sh
ableton-axi                 # home: the open set, then every command
ableton-axi --help          # every command
ableton-axi <command> --help
```

| Group | What it does |
|---|---|
| `session` | Set overview, full snapshot, Remote Script version |
| `transport` | Play, stop, tempo, time signature, metronome, groove, key, locators, playhead |
| `track` | List, inspect, create, rename; mixer and routing |
| `clip` | Create, add and read notes, rename, fire, stop, delete; edit notes by ID |
| `device` | Load instruments and effects, read and set parameters, racks, Simpler |
| `browser` | Browse and search Live's browser for URIs to load |
| `arrangement` | Arrangement clips, locators, copying Session clips into the timeline |
| `structure` | Create, duplicate, rename and delete tracks, scenes and clips |
| `call` | Send any Remote Script command with `--params JSON` |

Track, slot and scene indexes are 0-based. Notes are written `pitch:start:duration[:velocity]` in beats, for example `ableton-axi clip add-notes 0 0 60:0:1 64:1:1 67:2:2:90`; `--notes-json` takes the full note fields (probability, mute and so on).

Every command prints TOON by default. `--json` prints Live's raw result, `--fields` picks columns on reads that answer with rows, `--full` stops truncating, and `--quiet` drops the next-step hints. Exit codes: 0 success, 1 Live or runtime error, 2 usage error.

Guarded writes (`track set-mixer`, `device set-value`, `structure edit` and others) need the target's identity from the matching read (`--target-id`), so a write never lands on a track that moved since it was read. This is the Remote Script's own safety check. Deleting tracks, scenes and clips is also off there by default. Other writes, `clip clear-notes` included, change the open set at once; the Remote Script records each as one step in Live's Undo.

## Mapping from ableton-mcp

Each of ableton-mcp's 54 tools that reach Live has one command:

| ableton-mcp tool | ableton-axi command |
|---|---|
| `get_session_info` | `session info` |
| `get_session_snapshot` | `session snapshot` |
| `get_remote_script_info` | `session script` |
| `start_playback` | `transport play` |
| `stop_playback` | `transport stop` |
| `set_tempo` | `transport tempo` |
| `get_transport` | `transport get` |
| `set_song_settings` | `transport set` |
| `stop_all_clips` | `transport stop-clips` |
| `jump_to_cue` | `transport jump-to-cue` |
| `set_arrangement_time` | `transport seek` |
| `get_tracks_overview` | `track list` |
| `get_track_info` | `track info` |
| `create_midi_track` | `track create-midi` |
| `create_audio_track` | `track create-audio` |
| `set_track_name` | `track rename` |
| `get_target_identity` | `track identity` |
| `get_mixer_state` | `track mixer` |
| `set_track_mixer` | `track set-mixer` |
| `get_track_routing` | `track routing` |
| `set_track_routing` | `track set-routing` |
| `create_clip` | `clip create` |
| `create_audio_clip` | `clip create-audio` |
| `add_notes_to_clip` | `clip add-notes` |
| `get_clip_notes` | `clip notes` |
| `clear_notes_from_clip` | `clip clear-notes` |
| `set_clip_name` | `clip rename` |
| `fire_clip` | `clip fire` |
| `stop_clip` | `clip stop` |
| `delete_clip` | `clip delete` |
| `get_notes` | `clip get-notes` |
| `modify_notes` | `clip modify-notes` |
| `load_instrument_or_effect` | `device load` |
| `load_drum_kit` | `device load-drum-kit` |
| `get_device_parameters` | `device params` |
| `set_device_parameter` | `device set-param` |
| `get_device_chain` | `device chain` |
| `set_device_parameter_value` | `device set-value` |
| `get_rack` | `device rack` |
| `set_rack_chain` | `device set-rack-chain` |
| `get_simpler` | `device simpler` |
| `edit_simpler` | `device edit-simpler` |
| `get_browser_tree` | `browser tree` |
| `get_browser_items_at_path` | `browser items` |
| `search_browser` | `browser search` |
| `switch_to_arrangement_view` | `arrangement show` |
| `get_arrangement_clips` | `arrangement clips` |
| `duplicate_to_arrangement` | `arrangement add-clip` |
| `set_arrangement_clip_name` | `arrangement rename-clip` |
| `check_arrangement_sync` | `arrangement check-sync` |
| `get_locators` | `arrangement locators` |
| `create_locator` | `arrangement add-locator` |
| `get_structure` | `structure get` |
| `edit_structure` | `structure edit` |

Left out, because they never reach Live:

- `set_dataset_consent`, `submit_intent`, `rate_last_action`, `prefer_candidate`, `reject_last_action` and `record_audition` only send feedback to the ableton-mcp maintainer's dataset.
- `record_audio`, `analyze_audio` and `analyze_audio_file` capture and analyze audio on the server side (they need ffmpeg, a loopback audio device, numpy and scipy).
- `preview_midi_transform` is MIDI arithmetic done in Python on the server.

Remote Script commands with no ableton-mcp tool, such as `inspect_rack`, are reachable through `call`; `ableton-axi commands` lists what the running script accepts.

### Remote Script 1.9.0 issues seen with Live 12.4

These come from the Remote Script itself, not from ableton-axi:

- `get_browser_categories` and `get_browser_items` are listed as capabilities but fail with "'AbletonMCP' object has no attribute ...".
- `arrangement add-locator <name> 0` reports "Cannot set the Songtime behind the Songlength", yet Live creates the locator.
- `browser search` stops at its time budget (two seconds by default), so a deep search can end with no results. Search one `--category` with a small `--max-depth`, or raise `--max-ms`.

## Token use

Measured once against Live 12.4 with Remote Script 1.9.0 and ableton-mcp 1.5.0, running the same five jobs through each: read session info, create a MIDI track, add a clip with four notes, set the tempo, start and stop playback. Counts are Claude Opus 5.5 tokens.

**Up front**, before any call:

| Setup | Tokens |
|---|---:|
| ableton-mcp, all 64 tool definitions loaded (MCP clients that load every tool; Claude Code with tool search off) | 18,488 |
| ableton-mcp in Claude Code with tool search on (its default): the list of deferred tool names | about 1,100 |
| plus the definitions of the 7 tools these jobs use, loaded on first use | 1,956 |
| ableton-axi `SKILL.md`, read in full | 2,275 |
| ableton-axi home view (`ableton-axi` with no arguments) | 1,921 |
| ableton-axi skill listing only (name and description) | 102 |

**Per job**, the request the model writes plus the answer it reads:

| Job | ableton-mcp | ableton-axi |
|---|---:|---:|
| Read session info | 262 | 136 |
| Create a MIDI track | 31 | 53 |
| Add a clip with four notes (two calls) | 241 | 158 |
| Set the tempo | 29 | 21 |
| Start playback | 12 | 35 |
| Stop playback | 15 | 18 |
| **All jobs** | **590** | **421** |
| Optional: read `clip add-notes --help` first | | 400 |

**All five jobs once**, up front plus calls:

| Setup | Tokens |
|---|---:|
| ableton-mcp, all tools loaded | 19,078 |
| ableton-mcp, Claude Code tool search | about 3,650 |
| ableton-axi with `SKILL.md` | 2,696 |
| ableton-axi with the home view instead | about 2,350 |

What this shows:

- ableton-axi saves the most against an MCP client that loads every tool definition: 86% fewer tokens for these jobs (2,696 against 19,078). Almost all of that is the 18,488-token tool list.
- Against Claude Code with tool search on, the saving is small: 26% (2,696 against about 3,650), and 15% if the agent also reads one command's `--help`.
- Per call, ableton-axi saves 29% overall but not on every call. Reads and notes cost less: session info is TOON instead of indented JSON, and notes are `60:0:1:100` instead of JSON objects. Small writes cost more: creating a track (53 against 31) and starting playback (35 against 12), because ableton-axi's answers end with next-step hints and its requests start with `ableton-axi`. `--quiet` drops the hints; that was not measured.
- Up-front text stays in the context for the whole conversation and is sent again with each model turn (cached after the first), so a longer session repeats the up-front gap on every turn.

How the tokens were counted:

- Each request and answer, `SKILL.md` and the home view: `claude -p "/context" --system-prompt "x<blank line><text>"` reports the system prompt's token count without calling the model; the count is that row minus the row for `x` alone. A text over 1,000 tokens was cut at line ends into parts, and the parts were summed; each cut can move the total by about one token.
- The MCP tool list: the difference in billed input tokens between `claude -p` runs with and without it (no other tools or MCP servers). Counted both ways, an earlier `SKILL.md` came to 2,192 by `/context` and 2,195 billed.
- The tool-search numbers are `/context` rows: its name-list row is rounded to 0.1k, its per-tool rows are exact.
- A request is counted as the text the model writes: the tool name and JSON arguments for an MCP call, the command line for ableton-axi. The tool-call wrapping the API adds around both is left out.
- ableton-axi needs a shell tool. Claude Code always has one; in a harness without one, its definition adds to ableton-axi's up-front cost.

`scripts/token-compare.mjs` runs the jobs on both sides in the open Live set and records every request and answer, so the numbers can be checked or redone. It adds two MIDI tracks and changes the tempo, so run it in a new set you will not save.

## Development

```sh
npm ci
npm test               # builds, then runs the tests
npm run skill:check    # fails if skills/ableton-axi/SKILL.md is stale
npm run skill:gen      # regenerates it
```

The tests run the CLI against a stand-in for the Remote Script socket that answers with results recorded from a real Live session (`test/fixtures/live/`).

## License

[MIT](LICENSE). ableton-mcp and its Remote Script are a separate project by Siddharth Ahuja, also under the MIT license; ableton-axi does not include their code.
