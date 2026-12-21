// After `next build`: completes the standalone server that electron-builder ships in Resources/server.
// Next leaves static assets and public/ out of .next/standalone, and copies .env files in, which must never ship.
import { cpSync, readdirSync, rmSync } from "node:fs";

const out = ".next/standalone";
cpSync(".next/static", `${out}/.next/static`, { recursive: true });
cpSync("public", `${out}/public`, { recursive: true });
for (const f of readdirSync(out)) if (f.startsWith(".env")) rmSync(`${out}/${f}`);
rmSync(`${out}/.local-data`, { recursive: true, force: true });
console.log("staged", out);
