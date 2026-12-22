// The AXI contract every command follows (conventions taken from the
// project's sibling axi tools): a home view with no arguments, --help that
// exits 0, usage errors that exit 2 and name the valid flags, runtime errors
// that exit 1 with a suggestion, and a silent stderr. Every run points at a
// port with nothing listening, so a Live running on this machine never
// changes the result.

import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { closedPort, runCli } from "./support/fake-live.js";

let port: number;
beforeAll(async () => {
  port = await closedPort();
});

const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

describe("ableton-axi AXI contract", () => {
  it.each(["-v", "-V", "--version"])("%s prints the bare version and exits 0", async (flag) => {
    expect(await runCli(port, flag)).toEqual({ status: 0, stdout: `${version}\n`, stderr: "" });
  });

  it("a port that is not a number is refused instead of falling back to the default Live", async () => {
    const r = await runCli("98x7", "session", "info");
    expect(r.status).toBe(2);
    expect(r.stdout).toContain("ABLETON_PORT must be a port number, got '98x7'");
  });

  it("no arguments with Live unreachable shows the setup steps and exits 0", async () => {
    const r = await runCli(port);
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/^bin: \S.*ableton-axi\.js"?\ndescription: .*Ableton Live.*\nlive: "not connected /);
    // Live 12.4 moved the Control Surface rows to their own Tempo & MIDI page,
    // below Link; the older combined page name sent people to the Link page.
    expect(r.stdout).toContain("Settings > Tempo & MIDI (Link, Tempo & MIDI in older Live) > Control Surface: AbletonMCP");
    expect(r.stdout).toMatch(/^commands\[\d+\]\{command,summary\}:/m);
    expect(r.stderr).toBe("");
  });

  it("--help exits 0 and lists the commands", async () => {
    const r = await runCli(port, "--help");
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("clip add-notes <track> <slot> [notes...]");
  });

  it("an unknown flag exits 2 and names the valid flags", async () => {
    const r = await runCli(port, "transport", "tempo", "120", "--bmp");
    expect(r.status).toBe(2);
    expect(r.stdout).toContain("error: unknown flag --bmp");
    expect(r.stdout).toContain("suggestion:");
    expect(r.stderr).toBe("");
  });

  it("a command with Live unreachable exits 1 and says how to connect", async () => {
    const r = await runCli(port, "session", "info");
    expect(r.status).toBe(1);
    expect(r.stdout).toContain(`error: "cannot reach Ableton Live on 127.0.0.1:${port}`);
    expect(r.stdout).toMatch(/suggestion: ".*Control Surface in Settings > Tempo & MIDI /);
    expect(r.stderr).toBe("");
  });
});
