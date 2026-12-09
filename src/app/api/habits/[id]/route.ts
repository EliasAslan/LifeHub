import { NextResponse } from "next/server";
import { validateGoalId } from "@/lib/api-validation";
import { getCurrentUserId } from "@/lib/auth";
import { getRepo } from "@/lib/repo";
import type { UpdateHabitInput } from "@/lib/repo/types";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const userId = await getCurrentUserId();
  const { id } = await context.params;
  const body = (await request.json()) as UpdateHabitInput;

  if (body.title !== undefined) {
    if (typeof body.title !== "string" || !body.title.trim()) {
      return NextResponse.json(
        { error: "Habit title must be a non-empty string." },
        { status: 400 }
      );
    }
  }

  const goalCheck = await validateGoalId(userId, body.goalId);
  if (!goalCheck.ok) {
    return NextResponse.json({ error: goalCheck.error }, { status: 400 });
  }

  const habit = await getRepo().updateHabit(userId, id, {
    ...body,
    ...(typeof body.title === "string" ? { title: body.title.trim() } : {}),
    ...(goalCheck.goalId !== undefined ? { goalId: goalCheck.goalId } : {}),
  });
  if (!habit) {
    return NextResponse.json({ error: "Habit not found." }, { status: 404 });
  }
  return NextResponse.json({ habit });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const userId = await getCurrentUserId();
  const { id } = await context.params;
  const deleted = await getRepo().deleteHabit(userId, id);
  if (!deleted) {
    return NextResponse.json({ error: "Habit not found." }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
