"use client";

// Desktop app: profile, shop and key changes save to this computer (app/api/account). Same { error } shape the
// pages used from the auth client.
export async function saveAccount(fields: Record<string, string>) {
  const r = await fetch("/api/account", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(fields) });
  return { error: r.ok ? null : { message: ((await r.json().catch(() => ({}))) as { error?: string }).error } };
}
