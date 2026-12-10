import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/auth";
import { getLogicalDate } from "@/lib/logical-day";
import { getNotificationProvider } from "@/lib/notifications";
import { getRepo } from "@/lib/repo";
import { isPastReminderGrace } from "@/lib/scheduling-engine";

function isWithinReminderWindow(
  targetTime: string | null | undefined,
  nowDate: Date,
  windowMinutes = 15
): boolean {
  if (!targetTime) return false;
  const match = /^(\d{1,2}):(\d{2})$/.exec(targetTime.trim());
  if (!match) return false;
  const targetMins = Number(match[1]) * 60 + Number(match[2]);
  const nowMins = nowDate.getHours() * 60 + nowDate.getMinutes();
  const diff = nowMins - targetMins;
  return diff >= 0 && diff < windowMinutes;
}

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (cronSecret) {
    const authHeader = request.headers.get("authorization");
    if (authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  const repo = getRepo();
  const userId = await getCurrentUserId();
  const todayPayload = await repo.getToday(userId);
  const { settings, habits } = todayPayload;
  const nowDate = new Date();
  const todayDate = getLogicalDate(nowDate, settings.dayCutoffHour);

  // Respect Recovery / pausedUntil mode
  if (settings.pausedUntil && settings.pausedUntil >= todayDate) {
    return NextResponse.json({
      ok: true,
      skipped: "recovery_mode_paused",
      todayDate,
      dueReminders: 0,
      eodCheckInDue: false,
    });
  }

  const dueHabits = habits.filter((item) => {
    if (item.occurrence.status !== "open") return false;
    const reminderTime = item.occurrence.scheduledTime ?? item.habit.reminderTime;
    return isWithinReminderWindow(reminderTime, nowDate, 15);
  });

  const unconfirmedCount = habits.filter(
    (item) =>
      item.occurrence.status === "unconfirmed" ||
      (item.occurrence.status === "open" &&
        isPastReminderGrace(
          item.occurrence.scheduledTime ?? item.habit.reminderTime,
          nowDate,
          45,
          settings.dayCutoffHour
        ))
  ).length;

  const eodTime = settings.eodCheckinTime || "21:00";
  const eodCheckInDue =
    unconfirmedCount > 0 && isWithinReminderWindow(eodTime, nowDate, 15);

  const subscriptions = await repo.listPushSubscriptions(userId);
  const provider = getNotificationProvider();
  const notificationsSent = [];

  for (const item of dueHabits) {
    const result = await provider.sendPush(subscriptions, {
      title: `Life Hub · ${item.habit.title}`,
      body: item.habit.durationMinutes
        ? `${item.habit.durationMinutes} min planned now`
        : "Planned for this window",
      url: "/",
      tag: `habit-${item.habit.id}-${todayDate}`,
    });
    notificationsSent.push({
      type: "habit_reminder",
      habitId: item.habit.id,
      result,
    });
  }

  if (eodCheckInDue) {
    const result = await provider.sendPush(subscriptions, {
      title: "Life Hub · End-of-Day Check-In",
      body: `${unconfirmedCount} item${unconfirmedCount === 1 ? "" : "s"} waiting for a calm 30s check-in.`,
      url: "/?checkin=1",
      tag: `eod-${todayDate}`,
    });
    notificationsSent.push({
      type: "eod_checkin",
      unconfirmedCount,
      result,
    });
  }

  return NextResponse.json({
    ok: true,
    todayDate,
    dueReminders: dueHabits.length,
    unconfirmedCount,
    eodCheckInDue,
    subscriptionCount: subscriptions.length,
    notificationsSent,
  });
}
