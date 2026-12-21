import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";

// Who is acting in the current request. Set by guarded() for web requests and by /api/mcp for agent calls, and read
// by code deep in the call chain (template storage, in-process MCP route calls) without threading a user id through
// every function.
// `local`: the MCP server running on your own machine (mcp/server.ts main) — no account, never charged.
export type Actor = { id: string; plan: string; local?: boolean; brand?: { name: string | null; url: string | null } };
const storage = new AsyncLocalStorage<Actor>();
export const runAs = <T>(actor: Actor, fn: () => T) => storage.run(actor, fn);
export const currentActor = () => storage.getStore();
export function requireActor() {
  const actor = storage.getStore();
  if (!actor) throw new Error("Sign in to continue.");
  return actor;
}
