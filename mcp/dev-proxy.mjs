// Local MCP launcher: keeps Claude's stdio connection open and restarts mcp/server.ts whenever a .ts file in mcp/ or
// lib/ changes, so code edits apply without /mcp reconnect. It waits for running tool calls to finish, then replays
// the client's initialize handshake to the new server and tells the client the tool list may have changed.
import { spawn } from "node:child_process";
import { watch } from "node:fs";
import readline from "node:readline";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const REPLAY_ID = "dev-proxy-initialize";
const pending = new Set(); // ids of client requests the server has not answered yet
let child = null, init = null, initialized = null, stale = false, timer = null;

const toClient = msg => process.stdout.write(`${typeof msg === "string" ? msg : JSON.stringify(msg)}\n`);

function start() {
  const c = spawn(process.execPath, ["--import", "tsx", "mcp/server.ts"], { cwd: root, stdio: ["pipe", "pipe", "inherit"], env: process.env });
  child = c;
  c.on("exit", () => {
    if (child !== c) return; // a restart replaced it
    child = null;
    // Crashed mid-call (e.g. a half-saved file): fail the open calls instead of leaving the client waiting.
    for (const id of pending) toClient({ jsonrpc: "2.0", id, error: { code: -32603, message: "MCP server restarted; retry the call." } });
    pending.clear();
  });
  readline.createInterface({ input: c.stdout }).on("line", line => {
    let msg;
    try { msg = JSON.parse(line); } catch { return toClient(line); }
    if (msg.id === REPLAY_ID) return; // answer to the replayed handshake: the client already has one
    if (msg.method === undefined && msg.id !== undefined) pending.delete(msg.id);
    toClient(line);
    if (stale && !pending.size) restart();
  });
  if (init) {
    c.stdin.write(`${JSON.stringify({ ...init, id: REPLAY_ID })}\n`);
    if (initialized) c.stdin.write(`${initialized}\n`);
  }
}

function restart() {
  stale = false;
  const old = child;
  child = null;
  old?.kill();
  start();
  toClient({ jsonrpc: "2.0", method: "notifications/tools/list_changed" });
  process.stderr.write("[dev-proxy] code changed: MCP server restarted\n");
}

readline.createInterface({ input: process.stdin }).on("line", line => {
  let msg;
  try { msg = JSON.parse(line); } catch { msg = null; }
  if (msg?.method === "initialize") init = msg;
  if (msg?.method === "notifications/initialized") initialized = line;
  if (!child) start(); // first message, or the server crashed since
  if (msg?.method && msg.id !== undefined) pending.add(msg.id);
  child.stdin.write(`${line}\n`);
}).on("close", () => { child?.kill(); process.exit(0); });

for (const dir of ["mcp", "lib"]) {
  watch(path.join(root, dir), { recursive: true }, (_event, file) => {
    if (!file || !/\.(ts|tsx|mts)$/.test(file)) return;
    clearTimeout(timer);
    // Debounced: an editor save can fire several events.
    timer = setTimeout(() => { stale = true; if (child && !pending.size) restart(); }, 400);
  });
}
