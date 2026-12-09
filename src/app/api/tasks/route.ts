import { NextResponse } from "next/server";
import { validateGoalId } from "@/lib/api-validation";
import { getCurrentUserId } from "@/lib/auth";
import { getLogicalDate } from "@/lib/logical-day";
import { getRepo } from "@/lib/repo";
import type { CreateTaskInput } from "@/lib/repo/types";

export async function GET() {
  const userId = await getCurrentUserId();
  const repo = getRepo();
  const [tasks, settings] = await Promise.all([
    repo.listTasks(userId),
    repo.getSettings(userId),
  ]);
  const todayDate = getLogicalDate(new Date(), settings.dayCutoffHour);
  return NextResponse.json({ tasks, todayDate });
}

export async function POST(request: Request) {
  const userId = await getCurrentUserId();
  const body = (await request.json()) as Partial<CreateTaskInput>;

  const title = typeof body.title === "string" ? body.title.trim() : "";
  if (!title) {
    return NextResponse.json(
      { error: "Task title is required." },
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

  const task = await getRepo().createTask(userId, {
    title,
    dueDate: body.dueDate,
    dueTime: body.dueTime,
    pinnedDate: body.pinnedDate,
    priority: body.priority,
    goalId: goalCheck.goalId,
  });

  return NextResponse.json({ task }, { status: 201 });
}
