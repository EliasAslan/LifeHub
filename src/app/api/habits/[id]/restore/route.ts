import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/auth";
import { getRepo } from "@/lib/repo";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const userId = await getCurrentUserId();
  const { id } = await context.params;
  const habit = await getRepo().restoreHabit(userId, id);
  if (!habit) {
    return NextResponse.json({ error: "Habit not found." }, { status: 404 });
  }
  return NextResponse.json({ habit });
}
