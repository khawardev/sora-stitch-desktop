import "server-only";
import { connection } from "next/server";
import { cache } from "react";
import { localUser } from "@/lib/local-account";

// Desktop app: no sign-in. The "session" is the local profile, so pages keep their `{ user }` shape.
// connection(): render on every request, never at build time, so pages show this computer's current data.
export const getSession = cache(async () => { await connection(); return { user: await localUser() }; });
export const requireSession = (_next?: string) => getSession();
