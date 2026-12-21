// Plans and credit costs: the one place to change limits. No billing yet, so a user's plan is set by an admin
// (the `plan` column). AI generations cost OpenAI money, so they spend credits; non-AI tools are free once signed in.
export const PLANS = {
  free: { name: "Free", monthlyCredits: 100, savedPatterns: 25, description: "For trying SoraStitch and occasional listings." },
  pro: { name: "Pro", monthlyCredits: 2000, savedPatterns: 1000, description: "For shops publishing new patterns every week." },
} as const;
export type PlanId = keyof typeof PLANS;
export const planOf = (id: string | null | undefined) => PLANS[(id ?? "free") as PlanId] ?? PLANS.free;

// Image generation is the expensive call; text calls (ideas, SEO, listing copy, planning) are cheap.
export const COSTS = { image: 5, text: 1 } as const;
export type Feature = keyof typeof COSTS;

// Usage resets on the 1st of each month (UTC).
export const monthStart = (now = new Date()) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
export const nextMonthStart = (now = new Date()) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
