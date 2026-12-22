// A leaf module: bin/ableton-axi.js answers a version probe from here without
// loading the command graph, so it may import Node built-ins only.

import { readFileSync } from "node:fs";

export const VERSION: string = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version;
