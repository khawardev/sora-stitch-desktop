import "server-only";
import type { Feature } from "@/lib/plans";
import { loadKeys } from "@/lib/local-account";
import { currentActor, runAs, type Actor } from "@/lib/request-context";

type Options = { feature?: Feature; admin?: boolean };
const LOCAL: Actor = { id: "local", plan: "pro", local: true };

// Desktop app: one local person, no accounts or credits (AI runs on their own API keys from Settings).
// Every API route runs as the local actor, or as the in-process MCP caller when one is already set.
export function guarded<C>(handler: (request: Request, context: C) => Promise<Response>, _options: Options = {}) {
  return async (request: Request, context: C): Promise<Response> => {
    await loadKeys();
    return runAs(currentActor() ?? LOCAL, () => handler(request, context));
  };
}
