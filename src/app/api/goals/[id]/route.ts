import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/auth";
import { getRepo } from "@/lib/repo";
import type {
  GoalColorToken,
  GoalStatus,
  UpdateGoalInput,
} from "@/lib/repo/types";

const ALLOWED_COLORS: GoalColorToken[] = ["sage", "slate", "amber"];
const ALLOWED_STATUSES: GoalStatus[] = ["active", "paused", "archived"];

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const userId = await getCurrentUserId();
  const { id } = await context.params;
  const body = (await request.json()) as Partial<UpdateGoalInput>;

  if (body.title !== undefined) {
    if (typeof body.title !== "string" || !body.title.trim()) {
      return NextResponse.json(
        { error: "Title must be a non-empty string." },
        { status: 400 }
      );
    }
  }

  if (body.why !== undefined && typeof body.why !== "string") {
    return NextResponse.json(
      { error: "why must be a string." },
      { status: 400 }
    );
  }

  const patch: UpdateGoalInput = {
    ...(typeof body.title === "string" ? { title: body.title.trim() } : {}),
    ...(typeof body.why === "string" ? { why: body.why.trim() } : {}),
    ...(body.colorToken && ALLOWED_COLORS.includes(body.colorToken)
      ? { colorToken: body.colorToken }
      : {}),
    ...(body.status && ALLOWED_STATUSES.includes(body.status)
      ? { status: body.status }
      : {}),
    ...(body.sortOrder !== undefined ? { sortOrder: body.sortOrder } : {}),
  };

  const goal = await getRepo().updateGoal(userId, id, patch);
  if (!goal) {
    return NextResponse.json({ error: "Goal not found." }, { status: 404 });
  }
  return NextResponse.json({ goal });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const userId = await getCurrentUserId();
  const { id } = await context.params;
  const ok = await getRepo().deleteGoal(userId, id);
  if (!ok) {
    return NextResponse.json({ error: "Goal not found." }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
