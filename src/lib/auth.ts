/**
 * Single-user v0.1 auth boundary.
 * Replace with Neon Auth / Better Auth session lookup without changing callers.
 */
export async function getCurrentUserId(): Promise<string> {
  return process.env.LIFEHUB_DEFAULT_USER_ID || "owner";
}
