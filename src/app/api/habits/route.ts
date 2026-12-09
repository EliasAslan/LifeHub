import { NextResponse } from "next/server";
import { validateGoalId } from "@/lib/api-validation";
import { getCurrentUserId } from "@/lib/auth";
import { getRepo } from "@/lib/repo";
import type { CreateHabitInput } from "@/lib/repo/types";

export async function GET(request: Request) {
  const userId = await getCurrentUserId();
  const { searchParams } = new URL(request.url);
  const rawDays = Number(searchParams.get("days") ?? 30);
  const days = Number.isFinite(rawDays)
    ? Math.min(90, Math.max(7, Math.round(rawDays)))
    : 30;
  const habitsWithHistory = await getRepo().listHabitsWithHistory(userId, days);
  return NextResponse.json({
    habits: habitsWithHistory.map((item) => item.habit),
    habitsWithHistory,
  });
}

export async function POST(request: Request) {
  const userId = await getCurrentUserId();
  const body = (await request.json()) as Partial<CreateHabitInput>;
  const title = typeof body.title === "string" ? body.title.trim() : "";

  if (!title) {
    return NextResponse.json(
      { error: "Habit title is required." },
      { status: 400 }
    );
  }

  const goalCheck = await validateGoalId(userId, body.goalId);
  if (!goalCheck.ok) {
    return NextResponse.json({ error: goalCheck.error }, { status: 400 });
  }

  const habit = await getRepo().createHabit(userId, {
    title,
    goalId: goalCheck.goalId,
    timeOfDay: body.timeOfDay,
    mode: body.mode,
    reminderTime: body.reminderTime,
    durationMinutes: body.durationMinutes,
    minRestDays: body.minRestDays,
    icon: body.icon,
    goalLabel: body.goalLabel,
    weeklyTarget: body.weeklyTarget,
  });

  return NextResponse.json({ habit }, { status: 201 });
}
