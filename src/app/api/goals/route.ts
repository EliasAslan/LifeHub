import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/auth";
import { getRepo } from "@/lib/repo";
import type { CreateGoalInput, GoalColorToken } from "@/lib/repo/types";

const ALLOWED_COLORS: GoalColorToken[] = ["sage", "slate", "amber"];

export async function GET() {
  const userId = await getCurrentUserId();
  const goals = await getRepo().listGoals(userId);
  return NextResponse.json({ goals });
}

export async function POST(request: Request) {
  const userId = await getCurrentUserId();
  const body = (await request.json()) as Partial<CreateGoalInput>;

  const title = typeof body.title === "string" ? body.title.trim() : "";
  if (!title) {
    return NextResponse.json({ error: "Title is required." }, { status: 400 });
  }

  const colorToken =
    body.colorToken && ALLOWED_COLORS.includes(body.colorToken)
      ? body.colorToken
      : "sage";

  const goal = await getRepo().createGoal(userId, {
    title,
    why: typeof body.why === "string" ? body.why.trim() : "",
    colorToken,
    sortOrder: body.sortOrder,
  });

  return NextResponse.json({ goal }, { status: 201 });
}
