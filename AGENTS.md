# Project agent memory

This file is the project's committed home for project-intrinsic agent knowledge: build, test, release, architecture, and sharp-edge notes that should travel with the code.

- Add durable project-specific notes here as they are discovered through real work.

## Architecture

`ableton-axi` is a zero-runtime-dependency AXI CLI for Ableton Live. It talks straight to the AbletonMCP Remote Script (from github.com/ahujasid/ableton-mcp), which runs inside Live and listens on `127.0.0.1:9877`; there is no MCP server in between. `src/ableton/client.ts` is the socket client: one JSON request, one JSON response, no delimiter (a response is complete when it parses). Commands are data: `src/commands/live.ts` lists one `LiveCommand` per ableton-mcp tool (its `mcpTool` and the Remote Script command it sends), and `src/commands/define.ts` turns each into a CLI command with help, flags and rendering. `call` sends any Remote Script command directly. `src/output/toon.ts` is the only place values become TOON; it follows the TOON spec's quoting rules, and `test/toon.property.test.ts` checks it against the reference decoder.

## Remote Script version

The command list and parameter names follow Remote Script `1.9.0` (`SCRIPT_VERSION` in `src/ableton/client.ts`). When ableton-mcp changes its tools, refresh `test/fixtures/ableton-mcp-tools.json` from its `tools/list`, then update `live.ts` until `test/coverage.test.ts` passes.

## Tests

`test/support/fake-live.ts` stands in for the Remote Script socket and answers from `test/fixtures/live/*.json`, which are results recorded from a real Live session with `ableton-axi <command> --json`; `error-*.json` hold Live's whole error response as it came off the socket. Re-record them from Live rather than editing them by hand. The CLI is spawned with async `spawn()`, never `spawnSync()`: a synchronous spawn blocks the test process's event loop, and with it the fake server the CLI is talking to.

## Gate

`npm test` (builds first), then `npm run skill:check`; `.github/workflows/ci.yml` runs both on macOS, Windows and Linux. A change to `SKILL.md` or the home view changes the counts in README's Token use section. Regenerate `skills/ableton-axi/SKILL.md` with `npm run skill:gen` whenever a command, summary or convention changes.

## Maintaining this file

Keep this file for knowledge useful to almost every future agent session in this project.
Do not repeat what the codebase already shows; point to the authoritative file or command instead.
Prefer rewriting or pruning existing entries over appending new ones.
When updating this file, preserve this bar for all agents and keep entries concise.
