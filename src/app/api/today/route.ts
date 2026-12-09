import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/auth";
import { getRepo } from "@/lib/repo";

export async function GET(request: Request) {
  const userId = await getCurrentUserId();
  const { searchParams } = new URL(request.url);
  const dateParam = searchParams.get("date") ?? undefined;
  const validDate =
    dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? dateParam : undefined;

  const payload = await getRepo().getToday(userId, validDate);
  return NextResponse.json(payload);
}
