import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/auth";
import { getRepo } from "@/lib/repo";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const userId = await getCurrentUserId();
  const { id } = await context.params;
  const task = await getRepo().restoreTask(userId, id);
  if (!task) {
    return NextResponse.json({ error: "Task not found." }, { status: 404 });
  }
  return NextResponse.json({ task });
}
