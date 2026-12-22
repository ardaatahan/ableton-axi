import type { CommandModule } from "../cli/router.js";
import { emitKV, print } from "../output/toon.js";
import { helpBlock } from "../output/suggest.js";
import { AxiError } from "../output/errors.js";
import { AbletonClient } from "../ableton/client.js";
import { commandTable, identity, offlineHome, rootHelpText } from "../skill/content.js";
import { VERSION } from "../version.js";

export const homeCommand: CommandModule = {
  spec: {
    name: "",
    summary: "Home view: the live session first, then every command",
    flags: [{ name: "version", type: "boolean", description: "print the tool version" }],
    examples: ["ableton-axi", "ableton-axi --version"],
  },
  async run(parsed) {
    if (parsed.flags["version"]) {
      print(VERSION);
      return 0;
    }
    const client = new AbletonClient();
    try {
      const info = (await client.send("get_session_info")) as any;
      const script = (await client.send("get_script_info")) as any;
      print(
        emitKV([
          ...identity(process.argv[1] ?? "ableton-axi"),
          ["live", `connected (${client.endpoint.host}:${client.endpoint.port}, script ${script?.script_version ?? "unknown"})`],
          ["set", info.name],
          ["tempo", info.tempo],
          ["signature", `${info.signature_numerator}/${info.signature_denominator}`],
          ["tracks", info.track_count],
          ["is_playing", info.is_playing],
        ]),
      );
      print(commandTable());
      print(helpBlock(["ableton-axi track list", "ableton-axi <command> --help"]));
    } catch (err) {
      const reason = err instanceof AxiError ? err.message : String(err);
      print(offlineHome(process.argv[1] ?? "ableton-axi", reason));
    } finally {
      client.close();
    }
    return 0;
  },
};

export function rootHelp(): string {
  return rootHelpText();
}
