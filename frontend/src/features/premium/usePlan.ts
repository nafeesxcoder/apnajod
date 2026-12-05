import { useEffect, useState } from "react";

import { billingApi, type BillingSummary } from "../../api/billingApi";

/**
 * What the member's plan gives them right now (likes left today, Super Likes,
 * Boosts, Premium or not), shared by every screen that shows or spends it, so a
 * like on one screen is counted on all of them.
 */
let current: BillingSummary | null = null;
const listeners = new Set<(plan: BillingSummary | null) => void>();

function publish(plan: BillingSummary | null) {
  current = plan;
  listeners.forEach((listener) => listener(plan));
}

/** Asks the server again (after a like, a boost, a purchase). */
export async function refreshPlan(accessToken: string): Promise<BillingSummary | null> {
  try {
    const plan = await billingApi.me(accessToken);
    publish(plan);
    return plan;
  } catch {
    return current;
  }
}

/** A like just went out: one fewer left today, at once (the server has the final word). */
export function spendLikeNow() {
  if (!current || current.likes.remaining === null) return;
  publish({
    ...current,
    likes: { ...current.likes, used: current.likes.used + 1, remaining: Math.max(0, current.likes.remaining - 1) },
  });
}

/** True when a free member has used every like for today. */
export function outOfLikes(plan: BillingSummary | null): boolean {
  return !!plan && !plan.premium && plan.likes.remaining !== null && plan.likes.remaining <= 0;
}

export function usePlan(accessToken?: string | null): BillingSummary | null {
  const [plan, setPlan] = useState<BillingSummary | null>(current);
  useEffect(() => {
    listeners.add(setPlan);
    if (accessToken) void refreshPlan(accessToken);
    return () => {
      listeners.delete(setPlan);
    };
  }, [accessToken]);
  return plan;
}
