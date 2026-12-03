export type PlanName = "starter" | "pro";

type PlanUser = {
  plan?: string | null;
  planExpiresAt?: Date | null;
};

export const STARTER_LIMITS = {
  pos: 1,
  cashiers: 3,
} as const;

export function getEffectivePlan(
  user: PlanUser,
  now = new Date(),
): PlanName {
  if (
    user.plan === "pro" &&
    user.planExpiresAt &&
    user.planExpiresAt > now
  ) {
    return "pro";
  }

  return "starter";
}
