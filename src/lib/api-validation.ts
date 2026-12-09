import { getRepo } from "@/lib/repo";

export type NormalizedGoalIdResult =
  | { ok: true; goalId: string | null | undefined }
  | { ok: false; error: string };

/**
 * Normalizes an optional `goalId` (`""` -> `null`) and verifies that any non-null
 * ID belongs to an active (non-deleted) goal for `userId` to prevent FK errors.
 */
export async function validateGoalId(
  userId: string,
  rawGoalId: unknown
): Promise<NormalizedGoalIdResult> {
  if (rawGoalId === undefined) {
    return { ok: true, goalId: undefined };
  }
  if (rawGoalId === null) {
    return { ok: true, goalId: null };
  }
  if (typeof rawGoalId !== "string") {
    return { ok: false, error: "goalId must be a string or null." };
  }
  const trimmed = rawGoalId.trim();
  if (!trimmed) {
    return { ok: true, goalId: null };
  }
  const userGoals = await getRepo().listGoals(userId);
  if (!userGoals.some((g) => g.id === trimmed)) {
    return { ok: false, error: "Invalid goalId." };
  }
  return { ok: true, goalId: trimmed };
}
