#!/usr/bin/env node
const args = process.argv.slice(2);

if (args.length === 1 && ["-v", "-V", "--version"].includes(args[0])) {
  const { VERSION } = await import(new URL("../dist/version.js", import.meta.url).href);
  console.log(VERSION);
} else {
  await import(new URL("../dist/index.js", import.meta.url).href);
}
