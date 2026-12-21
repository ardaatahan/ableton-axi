import { dispatch, type Registry, type CommandModule } from "./cli/router.js";
import { homeCommand, rootHelp } from "./commands/home.js";
import { call, commandsList } from "./commands/call.js";
import { LIVE_COMMANDS } from "./commands/live.js";
import { toModule } from "./commands/define.js";

// A downstream `ableton-axi ... | head -1` closes the pipe while a list write
// is still in flight. Without a listener Node turns that into an unhandled
// 'error' event: a stack trace on stderr and a non-zero exit for what was a
// successful read.
process.stdout.on("error", (err: NodeJS.ErrnoException) => {
  if (err.code !== "EPIPE") throw err;
  process.exit(0);
});

const commands: Record<string, CommandModule> = { call, commands: commandsList };
for (const def of LIVE_COMMANDS) commands[def.name] = toModule(def);

const registry: Registry = {
  tool: "ableton-axi",
  root: homeCommand,
  rootHelp,
  commands,
  aliases: {
    session: "session info",
    transport: "transport get",
    track: "track list",
    tracks: "track list",
    arrangement: "arrangement locators",
    structure: "structure get",
  },
};

// Not process.exit(): stdout writes to a pipe are asynchronous, and exiting
// immediately would discard whatever is still buffered. dispatch has already
// awaited everything, so setting the code lets the process exit once stdout
// drains.
process.exitCode = await dispatch(registry, process.argv.slice(2));
