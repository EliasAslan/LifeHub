import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/auth";
import { getRepo } from "@/lib/repo";
import type { UpdateSettingsInput } from "@/lib/repo/types";

export async function PATCH(request: Request) {
  const userId = await getCurrentUserId();
  const body = (await request.json()) as UpdateSettingsInput;
  const settings = await getRepo().updateSettings(userId, body);
  return NextResponse.json({ settings });
}
