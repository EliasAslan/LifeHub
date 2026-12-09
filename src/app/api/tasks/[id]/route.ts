import { NextResponse } from "next/server";
import { validateGoalId } from "@/lib/api-validation";
import { getCurrentUserId } from "@/lib/auth";
import { getRepo } from "@/lib/repo";
import type { UpdateTaskInput } from "@/lib/repo/types";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const userId = await getCurrentUserId();
  const { id } = await context.params;
  const body = (await request.json()) as Partial<UpdateTaskInput>;

  if (body.title !== undefined) {
    if (typeof body.title !== "string" || !body.title.trim()) {
      return NextResponse.json(
        { error: "Task title must be a non-empty string." },
        { status: 400 }
      );
    }
  }

  if (
    body.status !== undefined &&
    body.status !== "open" &&
    body.status !== "done"
  ) {
    return NextResponse.json(
      { error: "status must be 'open' or 'done'." },
      { status: 400 }
    );
  }

  if (
    body.priority !== undefined &&
    body.priority !== "normal" &&
    body.priority !== "high"
  ) {
    return NextResponse.json(
      { error: "priority must be 'normal' or 'high'." },
      { status: 400 }
    );
  }

  const goalCheck = await validateGoalId(userId, body.goalId);
  if (!goalCheck.ok) {
    return NextResponse.json({ error: goalCheck.error }, { status: 400 });
  }

  const patch: UpdateTaskInput = {
    ...(typeof body.title === "string" ? { title: body.title.trim() } : {}),
    ...(body.status !== undefined ? { status: body.status } : {}),
    ...(body.dueDate !== undefined ? { dueDate: body.dueDate } : {}),
    ...(body.dueTime !== undefined ? { dueTime: body.dueTime } : {}),
    ...(body.pinnedDate !== undefined ? { pinnedDate: body.pinnedDate } : {}),
    ...(body.priority !== undefined ? { priority: body.priority } : {}),
    ...(goalCheck.goalId !== undefined ? { goalId: goalCheck.goalId } : {}),
  };

  const task = await getRepo().updateTask(userId, id, patch);
  if (!task) {
    return NextResponse.json({ error: "Task not found." }, { status: 404 });
  }
  return NextResponse.json({ task });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const userId = await getCurrentUserId();
  const { id } = await context.params;
  const deleted = await getRepo().deleteTask(userId, id);
  if (!deleted) {
    return NextResponse.json({ error: "Task not found." }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
