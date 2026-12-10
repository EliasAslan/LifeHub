import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { getDb } from "@/db";
import {
  events,
  goals,
  habitOccurrences,
  habits,
  pushSubscriptions,
  tasks,
  userSettings,
} from "@/db/schema";
import {
  addDays,
  buildWeekSummary,
  getWeekDates,
  shouldHabitOccurOnDate,
} from "@/lib/habit-engine";
import { getLogicalDate } from "@/lib/logical-day";
import {
  evaluateWeeklyQuotaHabit,
  isPastReminderGrace,
  isUnconfirmedExpired,
} from "@/lib/scheduling-engine";
import { buildSeedData } from "./seed-data";
import type {
  CreateEventInput,
  CreateGoalInput,
  CreateHabitInput,
  CreateTaskInput,
  EventKind,
  EventRecord,
  EventRecurrence,
  GoalColorToken,
  GoalRecord,
  GoalStatus,
  HabitMode,
  HabitOccurrenceRecord,
  HabitRecord,
  LifeHubRepo,
  OccurrenceStatus,
  PushSubscriptionRecord,
  ScheduleRuleMeta,
  TaskRecord,
  TimeOfDay,
  TodayHabitItem,
  TodayPayload,
  UpdateEventInput,
  UpdateGoalInput,
  UpdateHabitInput,
  UpdateSettingsInput,
  UpdateTaskInput,
  UserSettingsRecord,
} from "./types";

function mapGoal(row: typeof goals.$inferSelect): GoalRecord {
  return {
    ...row,
    colorToken: row.colorToken as GoalColorToken,
    status: row.status as GoalStatus,
  };
}

function mapHabit(row: typeof habits.$inferSelect): HabitRecord {
  return {
    ...row,
    timeOfDay: row.timeOfDay as TimeOfDay,
    mode: row.mode as HabitMode,
    scheduleRuleJson: (row.scheduleRuleJson ?? {}) as ScheduleRuleMeta &
      Record<string, unknown>,
  };
}

function mapOccurrence(
  row: typeof habitOccurrences.$inferSelect
): HabitOccurrenceRecord {
  return {
    ...row,
    status: row.status as OccurrenceStatus,
  };
}

function mapTask(row: typeof tasks.$inferSelect): TaskRecord {
  return {
    ...row,
    priority: row.priority as "normal" | "high",
    status: row.status as "open" | "done",
  };
}

function mapEvent(row: typeof events.$inferSelect): EventRecord {
  return {
    ...row,
    recurrenceRule: row.recurrenceRule as EventRecurrence,
    kind: row.kind as EventKind,
  };
}

async function ensureSeeded(userId: string): Promise<UserSettingsRecord> {
  const db = getDb();
  const existing = await db
    .select()
    .from(userSettings)
    .where(eq(userSettings.userId, userId))
    .limit(1);

  if (existing.length > 0) {
    return existing[0];
  }

  const seed = buildSeedData(userId);
  await db
    .insert(userSettings)
    .values(seed.settings)
    .onConflictDoNothing();

  const existingHabits = await db
    .select({ id: habits.id })
    .from(habits)
    .where(eq(habits.userId, userId))
    .limit(1);

  if (existingHabits.length === 0) {
    await db.insert(goals).values(seed.goals).onConflictDoNothing();
    await db.insert(habits).values(seed.habits).onConflictDoNothing();
    await db
      .insert(habitOccurrences)
      .values(seed.occurrences)
      .onConflictDoNothing();
    await db.insert(tasks).values(seed.tasks).onConflictDoNothing();
    await db.insert(events).values(seed.events).onConflictDoNothing();
  }

  return seed.settings;
}

export const neonRepo: LifeHubRepo = {
  mode: "neon",

  async getSettings(userId) {
    return ensureSeeded(userId);
  },

  async updateSettings(userId, patch: UpdateSettingsInput) {
    const db = getDb();
    await ensureSeeded(userId);
    const now = Date.now();
    const [updated] = await db
      .update(userSettings)
      .set({
        ...patch,
        updatedAt: now,
      })
      .where(eq(userSettings.userId, userId))
      .returning();
    return updated;
  },

  async getToday(userId, requestedDate): Promise<TodayPayload> {
    const db = getDb();
    const settings = await ensureSeeded(userId);
    const todayDate = getLogicalDate(new Date(), settings.dayCutoffHour);
    const selectedDate = requestedDate || todayDate;
    const nowDate = new Date();
    const now = nowDate.getTime();
    const isPausedToday = Boolean(
      settings.pausedUntil && settings.pausedUntil >= todayDate
    );

    const habitRows = await db
      .select()
      .from(habits)
      .where(and(eq(habits.userId, userId), isNull(habits.deletedAt)))
      .orderBy(asc(habits.createdAt));

    const userHabits = habitRows.map(mapHabit);
    const habitById = new Map(userHabits.map((h) => [h.id, h]));
    const weekDates = getWeekDates(selectedDate);
    const weekSet = new Set(weekDates);
    const lookbackDates = Array.from(
      new Set([
        ...weekDates,
        ...Array.from({ length: 14 }, (_, i) => addDays(selectedDate, i - 13)),
        addDays(todayDate, -1),
      ])
    );

    const occRows = await db
      .select()
      .from(habitOccurrences)
      .where(
        and(
          eq(habitOccurrences.userId, userId),
          isNull(habitOccurrences.deletedAt),
          inArray(habitOccurrences.logicalDate, lookbackDates)
        )
      );

    const userOccs = occRows.map(mapOccurrence);

    const missingOccs: (typeof habitOccurrences.$inferInsert)[] = [];
    for (const h of userHabits) {
      if (!shouldHabitOccurOnDate(h, selectedDate)) continue;
      const found = userOccs.find(
        (o) => o.habitId === h.id && o.logicalDate === selectedDate
      );
      if (!found) {
        const occ: typeof habitOccurrences.$inferInsert = {
          userId,
          id: `occ-${h.id}-${selectedDate}`,
          habitId: h.id,
          logicalDate: selectedDate,
          scheduledTime: h.reminderTime,
          status: "open",
          rescheduledTo: null,
          source: "manual",
          externalId: null,
          resolvedAt: null,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        };
        missingOccs.push(occ);
        userOccs.push(mapOccurrence(occ as typeof habitOccurrences.$inferSelect));
      }
    }

    if (missingOccs.length > 0) {
      await db
        .insert(habitOccurrences)
        .values(missingOccs)
        .onConflictDoNothing();
    }

    // Transition overdue open habits past reminder grace to unconfirmed
    if (selectedDate === todayDate && !isPausedToday) {
      const toConfirmIds: string[] = [];
      for (let i = 0; i < userOccs.length; i++) {
        const occ = userOccs[i];
        if (
          occ.logicalDate !== todayDate ||
          occ.status !== "open" ||
          occ.rescheduledTo != null
        ) {
          continue;
        }
        const habit = habitById.get(occ.habitId);
        if (!habit || habit.paused) continue;
        if (
          isPastReminderGrace(
            occ.scheduledTime ?? habit.reminderTime,
            nowDate,
            45,
            settings.dayCutoffHour
          )
        ) {
          userOccs[i] = { ...occ, status: "unconfirmed", updatedAt: now };
          toConfirmIds.push(occ.id);
        }
      }
      if (toConfirmIds.length > 0) {
        await db
          .update(habitOccurrences)
          .set({ status: "unconfirmed", updatedAt: now })
          .where(
            and(
              eq(habitOccurrences.userId, userId),
              inArray(habitOccurrences.id, toConfirmIds)
            )
          );
      }
    }

    const selectedOccByHabit = new Map<string, HabitOccurrenceRecord>();
    for (const occ of userOccs) {
      if (occ.logicalDate === selectedDate) {
        selectedOccByHabit.set(occ.habitId, occ);
      }
    }

    const yesterday = addDays(todayDate, -1);
    const carryOverOccByHabit = new Map<string, HabitOccurrenceRecord>();
    if (selectedDate === todayDate) {
      for (const occ of userOccs) {
        if (
          occ.logicalDate === yesterday &&
          occ.status === "unconfirmed" &&
          occ.rescheduledTo == null &&
          !selectedOccByHabit.has(occ.habitId)
        ) {
          carryOverOccByHabit.set(occ.habitId, occ);
        }
      }
    }

    const todayHabits: TodayHabitItem[] = [];
    for (const habit of userHabits) {
      if (habit.paused) continue;
      const directOcc = selectedOccByHabit.get(habit.id);
      const carryOcc = carryOverOccByHabit.get(habit.id);
      const occurrence = directOcc ?? carryOcc;
      if (!occurrence) continue;

      if (
        occurrence.rescheduledTo != null &&
        occurrence.rescheduledTo !== selectedDate
      ) {
        continue;
      }

      if (
        occurrence.status === "unconfirmed" &&
        isUnconfirmedExpired(occurrence.logicalDate, todayDate)
      ) {
        continue;
      }

      const weeklyCompletedCount = userOccs.filter(
        (o) =>
          o.habitId === habit.id &&
          weekSet.has(o.logicalDate) &&
          o.status === "completed"
      ).length;

      const schedulingHint =
        habit.mode === "weekly_quota"
          ? evaluateWeeklyQuotaHabit(habit, selectedDate, userOccs)
          : null;

      todayHabits.push({
        habit,
        occurrence,
        weeklyCompletedCount,
        schedulingHint,
      });
    }

    const taskRows = await db
      .select()
      .from(tasks)
      .where(and(eq(tasks.userId, userId), isNull(tasks.deletedAt)))
      .orderBy(asc(tasks.createdAt));

    const allTasks = taskRows.map(mapTask);
    const totalOpenTaskCount = allTasks.filter((t) => t.status === "open").length;
    const userTasks = allTasks.filter(
      (t) =>
        t.pinnedDate === selectedDate ||
        t.dueDate === selectedDate ||
        (selectedDate === todayDate &&
          t.status === "open" &&
          t.dueDate != null &&
          t.dueDate < todayDate)
    );

    const eventRows = await db
      .select()
      .from(events)
      .where(and(eq(events.userId, userId), isNull(events.deletedAt)))
      .orderBy(asc(events.startAt));

    return {
      todayDate,
      selectedDate,
      storageMode: "neon",
      settings,
      weekDays: buildWeekSummary(selectedDate, todayDate, userHabits, userOccs),
      habits: todayHabits,
      tasks: userTasks,
      events: eventRows.map(mapEvent),
      totalOpenTaskCount,
    };
  },

  async listHabits(userId) {
    const db = getDb();
    await ensureSeeded(userId);
    const rows = await db
      .select()
      .from(habits)
      .where(and(eq(habits.userId, userId), isNull(habits.deletedAt)))
      .orderBy(asc(habits.createdAt));
    return rows.map(mapHabit);
  },

  async listHabitsWithHistory(userId, days = 30) {
    const db = getDb();
    const settings = await ensureSeeded(userId);
    const todayDate = getLogicalDate(new Date(), settings.dayCutoffHour);
    const dates = Array.from({ length: days }, (_, idx) =>
      addDays(todayDate, idx - (days - 1))
    );

    const habitRows = await db
      .select()
      .from(habits)
      .where(and(eq(habits.userId, userId), isNull(habits.deletedAt)))
      .orderBy(asc(habits.createdAt));

    const occRows = await db
      .select()
      .from(habitOccurrences)
      .where(
        and(
          eq(habitOccurrences.userId, userId),
          isNull(habitOccurrences.deletedAt),
          inArray(habitOccurrences.logicalDate, dates)
        )
      );

    const userHabits = habitRows.map(mapHabit);
    const userOccs = occRows.map(mapOccurrence);

    return userHabits.map((habit) => {
      const recentDays = dates.map((date) => {
        const occ = userOccs.find(
          (o) => o.habitId === habit.id && o.logicalDate === date
        );
        return {
          date,
          status: (occ?.status ?? "none") as OccurrenceStatus | "none",
        };
      });
      const completed7d = recentDays
        .slice(-7)
        .filter((d) => d.status === "completed").length;
      const completed14d = recentDays
        .slice(-14)
        .filter((d) => d.status === "completed").length;
      const completed30d = recentDays
        .slice(-30)
        .filter((d) => d.status === "completed").length;
      return { habit, recentDays, completed7d, completed14d, completed30d };
    });
  },

  async createHabit(userId, input: CreateHabitInput) {
    const db = getDb();
    await ensureSeeded(userId);
    const now = Date.now();
    const id = `habit-${now}-${Math.random().toString(36).slice(2, 6)}`;
    const [inserted] = await db
      .insert(habits)
      .values({
        userId,
        id,
        goalId: input.goalId ?? null,
        title: input.title.trim(),
        timeOfDay: input.timeOfDay ?? "anytime",
        mode: input.mode ?? "fixed",
        scheduleRuleJson: {
          icon: input.icon ?? "stretch",
          goalLabel: input.goalLabel ?? "Personal",
          weeklyTarget:
            input.mode === "weekly_quota" ? (input.weeklyTarget ?? 3) : undefined,
        },
        reminderTime: input.reminderTime ?? null,
        durationMinutes: input.durationMinutes ?? 15,
        minRestDays:
          input.minRestDays ?? (input.mode === "weekly_quota" ? 1 : 0),
        externalMatchKey: null,
        paused: false,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      })
      .returning();
    return mapHabit(inserted);
  },

  async updateHabit(userId, habitId, patch: UpdateHabitInput) {
    const db = getDb();
    const [prev] = await db
      .select()
      .from(habits)
      .where(
        and(
          eq(habits.userId, userId),
          eq(habits.id, habitId),
          isNull(habits.deletedAt)
        )
      )
      .limit(1);

    if (!prev) return null;

    const prevRule = (prev.scheduleRuleJson ?? {}) as ScheduleRuleMeta &
      Record<string, unknown>;
    const nextRule = {
      ...prevRule,
      ...(patch.icon ? { icon: patch.icon } : {}),
      ...(patch.goalLabel ? { goalLabel: patch.goalLabel } : {}),
      ...(patch.weeklyTarget !== undefined
        ? { weeklyTarget: patch.weeklyTarget }
        : {}),
    };

    const [updated] = await db
      .update(habits)
      .set({
        ...(patch.title !== undefined ? { title: patch.title.trim() } : {}),
        ...(patch.goalId !== undefined ? { goalId: patch.goalId } : {}),
        ...(patch.timeOfDay !== undefined
          ? { timeOfDay: patch.timeOfDay }
          : {}),
        ...(patch.mode !== undefined ? { mode: patch.mode } : {}),
        ...(patch.reminderTime !== undefined
          ? { reminderTime: patch.reminderTime }
          : {}),
        ...(patch.durationMinutes !== undefined
          ? { durationMinutes: patch.durationMinutes }
          : {}),
        ...(patch.minRestDays !== undefined
          ? { minRestDays: patch.minRestDays }
          : {}),
        ...(patch.paused !== undefined ? { paused: patch.paused } : {}),
        scheduleRuleJson: nextRule,
        updatedAt: Date.now(),
      })
      .where(and(eq(habits.userId, userId), eq(habits.id, habitId)))
      .returning();

    return updated ? mapHabit(updated) : null;
  },

  async deleteHabit(userId, habitId) {
    const db = getDb();
    const now = Date.now();
    const updated = await db
      .update(habits)
      .set({ deletedAt: now, updatedAt: now })
      .where(
        and(
          eq(habits.userId, userId),
          eq(habits.id, habitId),
          isNull(habits.deletedAt)
        )
      )
      .returning({ id: habits.id });
    return updated.length > 0;
  },

  async restoreHabit(userId, habitId) {
    const db = getDb();
    const [updated] = await db
      .update(habits)
      .set({ deletedAt: null, updatedAt: Date.now() })
      .where(and(eq(habits.userId, userId), eq(habits.id, habitId)))
      .returning();
    return updated ? mapHabit(updated) : null;
  },

  async setOccurrenceStatus(
    userId,
    habitId,
    logicalDate,
    status: OccurrenceStatus
  ) {
    const db = getDb();
    const [habit] = await db
      .select()
      .from(habits)
      .where(
        and(
          eq(habits.userId, userId),
          eq(habits.id, habitId),
          isNull(habits.deletedAt)
        )
      )
      .limit(1);
    if (!habit) return null;

    const now = Date.now();
    const resolvedAt =
      status === "open" || status === "unconfirmed" ? null : now;
    const occId = `occ-${habitId}-${logicalDate}`;

    const [existing] = await db
      .select()
      .from(habitOccurrences)
      .where(
        and(
          eq(habitOccurrences.userId, userId),
          eq(habitOccurrences.habitId, habitId),
          eq(habitOccurrences.logicalDate, logicalDate),
          isNull(habitOccurrences.deletedAt)
        )
      )
      .limit(1);

    if (!existing) {
      const [inserted] = await db
        .insert(habitOccurrences)
        .values({
          userId,
          id: occId,
          habitId,
          logicalDate,
          scheduledTime: habit.reminderTime,
          status,
          rescheduledTo: null,
          source: "manual",
          externalId: null,
          resolvedAt,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        })
        .returning();
      return mapOccurrence(inserted);
    }

    const [updated] = await db
      .update(habitOccurrences)
      .set({
        status,
        resolvedAt,
        updatedAt: now,
      })
      .where(
        and(
          eq(habitOccurrences.userId, userId),
          eq(habitOccurrences.id, existing.id)
        )
      )
      .returning();

    return updated ? mapOccurrence(updated) : null;
  },

  async listGoals(userId) {
    const db = getDb();
    await ensureSeeded(userId);
    const rows = await db
      .select()
      .from(goals)
      .where(and(eq(goals.userId, userId), isNull(goals.deletedAt)))
      .orderBy(asc(goals.sortOrder), asc(goals.createdAt));
    return rows.map(mapGoal);
  },

  async createGoal(userId, input: CreateGoalInput) {
    const db = getDb();
    await ensureSeeded(userId);
    const now = Date.now();
    const existing = await db
      .select({ id: goals.id })
      .from(goals)
      .where(and(eq(goals.userId, userId), isNull(goals.deletedAt)));
    const [inserted] = await db
      .insert(goals)
      .values({
        userId,
        id: `goal-${now}-${Math.random().toString(36).slice(2, 6)}`,
        title: input.title.trim(),
        why: (input.why ?? "").trim(),
        colorToken: input.colorToken ?? "sage",
        status: "active",
        sortOrder: input.sortOrder ?? existing.length,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      })
      .returning();
    return mapGoal(inserted);
  },

  async updateGoal(userId, goalId, patch: UpdateGoalInput) {
    const db = getDb();
    const [prev] = await db
      .select()
      .from(goals)
      .where(
        and(eq(goals.userId, userId), eq(goals.id, goalId), isNull(goals.deletedAt))
      )
      .limit(1);
    if (!prev) return null;

    const now = Date.now();
    const [updated] = await db
      .update(goals)
      .set({
        ...(patch.title !== undefined ? { title: patch.title.trim() } : {}),
        ...(patch.why !== undefined ? { why: patch.why.trim() } : {}),
        ...(patch.colorToken !== undefined ? { colorToken: patch.colorToken } : {}),
        ...(patch.status !== undefined ? { status: patch.status } : {}),
        ...(patch.sortOrder !== undefined ? { sortOrder: patch.sortOrder } : {}),
        updatedAt: now,
      })
      .where(and(eq(goals.userId, userId), eq(goals.id, goalId)))
      .returning();

    if (updated && patch.title !== undefined) {
      const linkedHabits = await db
        .select()
        .from(habits)
        .where(
          and(
            eq(habits.userId, userId),
            eq(habits.goalId, goalId),
            isNull(habits.deletedAt)
          )
        );
      for (const h of linkedHabits) {
        const nextRule = {
          ...((h.scheduleRuleJson ?? {}) as ScheduleRuleMeta &
            Record<string, unknown>),
          goalLabel: updated.title,
        };
        await db
          .update(habits)
          .set({ scheduleRuleJson: nextRule, updatedAt: now })
          .where(and(eq(habits.userId, userId), eq(habits.id, h.id)));
      }
    }

    return updated ? mapGoal(updated) : null;
  },

  async deleteGoal(userId, goalId) {
    const db = getDb();
    const now = Date.now();
    const updated = await db
      .update(goals)
      .set({ deletedAt: now, updatedAt: now })
      .where(
        and(eq(goals.userId, userId), eq(goals.id, goalId), isNull(goals.deletedAt))
      )
      .returning({ id: goals.id });
    if (updated.length === 0) return false;

    const linkedHabits = await db
      .select()
      .from(habits)
      .where(and(eq(habits.userId, userId), eq(habits.goalId, goalId)));
    for (const h of linkedHabits) {
      const nextRule = {
        ...((h.scheduleRuleJson ?? {}) as ScheduleRuleMeta &
          Record<string, unknown>),
        goalLabel: "Personal",
      };
      await db
        .update(habits)
        .set({ goalId: null, scheduleRuleJson: nextRule, updatedAt: now })
        .where(and(eq(habits.userId, userId), eq(habits.id, h.id)));
    }
    await db
      .update(tasks)
      .set({ goalId: null, updatedAt: now })
      .where(and(eq(tasks.userId, userId), eq(tasks.goalId, goalId)));
    return true;
  },

  async listTasks(userId) {
    const db = getDb();
    await ensureSeeded(userId);
    const rows = await db
      .select()
      .from(tasks)
      .where(and(eq(tasks.userId, userId), isNull(tasks.deletedAt)))
      .orderBy(asc(tasks.createdAt));

    return rows.map(mapTask).sort((a, b) => {
      if (a.status !== b.status) return a.status === "open" ? -1 : 1;
      if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) {
        return a.dueDate < b.dueDate ? -1 : 1;
      }
      if (a.dueDate && !b.dueDate) return -1;
      if (!a.dueDate && b.dueDate) return 1;
      if (a.priority !== b.priority) return a.priority === "high" ? -1 : 1;
      return a.createdAt - b.createdAt;
    });
  },

  async createTask(userId, input: CreateTaskInput) {
    const db = getDb();
    const settings = await ensureSeeded(userId);
    const todayDate = getLogicalDate(new Date(), settings.dayCutoffHour);
    const now = Date.now();
    const id = `task-${now}-${Math.random().toString(36).slice(2, 6)}`;
    const [inserted] = await db
      .insert(tasks)
      .values({
        userId,
        id,
        goalId: input.goalId ?? null,
        title: input.title.trim(),
        dueDate: input.dueDate === undefined ? todayDate : input.dueDate,
        dueTime: input.dueTime ?? null,
        pinnedDate: input.pinnedDate === undefined ? todayDate : input.pinnedDate,
        priority: input.priority ?? "normal",
        status: "open",
        completedAt: null,
        source: "manual",
        externalId: null,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      })
      .returning();
    return mapTask(inserted);
  },

  async updateTask(userId, taskId, patch: UpdateTaskInput) {
    const db = getDb();
    const [prev] = await db
      .select()
      .from(tasks)
      .where(
        and(
          eq(tasks.userId, userId),
          eq(tasks.id, taskId),
          isNull(tasks.deletedAt)
        )
      )
      .limit(1);
    if (!prev) return null;

    const now = Date.now();
    const nextStatus = patch.status ?? (prev.status as "open" | "done");
    const completedAt =
      nextStatus === "done"
        ? prev.status === "done" && prev.completedAt
          ? prev.completedAt
          : now
        : null;
    const [updated] = await db
      .update(tasks)
      .set({
        ...(patch.title !== undefined ? { title: patch.title.trim() } : {}),
        ...(patch.dueDate !== undefined ? { dueDate: patch.dueDate } : {}),
        ...(patch.dueTime !== undefined ? { dueTime: patch.dueTime } : {}),
        ...(patch.pinnedDate !== undefined ? { pinnedDate: patch.pinnedDate } : {}),
        ...(patch.priority !== undefined ? { priority: patch.priority } : {}),
        ...(patch.goalId !== undefined ? { goalId: patch.goalId } : {}),
        status: nextStatus,
        completedAt,
        updatedAt: now,
      })
      .where(and(eq(tasks.userId, userId), eq(tasks.id, taskId)))
      .returning();

    return updated ? mapTask(updated) : null;
  },

  async deleteTask(userId, taskId) {
    const db = getDb();
    const now = Date.now();
    const updated = await db
      .update(tasks)
      .set({ deletedAt: now, updatedAt: now })
      .where(
        and(
          eq(tasks.userId, userId),
          eq(tasks.id, taskId),
          isNull(tasks.deletedAt)
        )
      )
      .returning({ id: tasks.id });
    return updated.length > 0;
  },

  async restoreTask(userId, taskId) {
    const db = getDb();
    const [restored] = await db
      .update(tasks)
      .set({ deletedAt: null, updatedAt: Date.now() })
      .where(and(eq(tasks.userId, userId), eq(tasks.id, taskId)))
      .returning();
    return restored ? mapTask(restored) : null;
  },

  async rescheduleOccurrence(userId, habitId, fromDate, toDate, scheduledTime) {
    const db = getDb();
    const [habit] = await db
      .select()
      .from(habits)
      .where(
        and(
          eq(habits.userId, userId),
          eq(habits.id, habitId),
          isNull(habits.deletedAt)
        )
      )
      .limit(1);
    if (!habit) return null;

    const now = Date.now();
    const nextTime =
      scheduledTime !== undefined ? scheduledTime : habit.reminderTime;

    const [fromExisting] = await db
      .select()
      .from(habitOccurrences)
      .where(
        and(
          eq(habitOccurrences.userId, userId),
          eq(habitOccurrences.habitId, habitId),
          eq(habitOccurrences.logicalDate, fromDate),
          isNull(habitOccurrences.deletedAt)
        )
      )
      .limit(1);

    if (fromDate === toDate) {
      if (!fromExisting) {
        const [created] = await db
          .insert(habitOccurrences)
          .values({
            userId,
            id: `occ-${habitId}-${toDate}`,
            habitId,
            logicalDate: toDate,
            scheduledTime: nextTime,
            status: "open",
            rescheduledTo: null,
            source: "manual",
            externalId: null,
            resolvedAt: null,
            createdAt: now,
            updatedAt: now,
            deletedAt: null,
          })
          .onConflictDoNothing()
          .returning();
        return created ? mapOccurrence(created) : null;
      }
      const [updated] = await db
        .update(habitOccurrences)
        .set({
          scheduledTime: nextTime ?? fromExisting.scheduledTime,
          status:
            fromExisting.status === "unconfirmed"
              ? "open"
              : fromExisting.status,
          rescheduledTo: null,
          updatedAt: now,
        })
        .where(
          and(
            eq(habitOccurrences.userId, userId),
            eq(habitOccurrences.id, fromExisting.id)
          )
        )
        .returning();
      return updated ? mapOccurrence(updated) : null;
    }

    if (fromExisting) {
      await db
        .update(habitOccurrences)
        .set({
          status: "skipped",
          rescheduledTo: toDate,
          resolvedAt: now,
          updatedAt: now,
        })
        .where(
          and(
            eq(habitOccurrences.userId, userId),
            eq(habitOccurrences.id, fromExisting.id)
          )
        );
    } else {
      await db
        .insert(habitOccurrences)
        .values({
          userId,
          id: `occ-${habitId}-${fromDate}`,
          habitId,
          logicalDate: fromDate,
          scheduledTime: habit.reminderTime,
          status: "skipped",
          rescheduledTo: toDate,
          source: "manual",
          externalId: null,
          resolvedAt: now,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        })
        .onConflictDoNothing();
    }

    const [toExisting] = await db
      .select()
      .from(habitOccurrences)
      .where(
        and(
          eq(habitOccurrences.userId, userId),
          eq(habitOccurrences.habitId, habitId),
          eq(habitOccurrences.logicalDate, toDate),
          isNull(habitOccurrences.deletedAt)
        )
      )
      .limit(1);

    if (!toExisting) {
      const [created] = await db
        .insert(habitOccurrences)
        .values({
          userId,
          id: `occ-${habitId}-${toDate}`,
          habitId,
          logicalDate: toDate,
          scheduledTime: nextTime,
          status: "open",
          rescheduledTo: null,
          source: "manual",
          externalId: null,
          resolvedAt: null,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        })
        .returning();
      return mapOccurrence(created);
    }

    const [updated] = await db
      .update(habitOccurrences)
      .set({
        scheduledTime: nextTime ?? toExisting.scheduledTime,
        status: "open",
        rescheduledTo: null,
        resolvedAt: null,
        updatedAt: now,
      })
      .where(
        and(
          eq(habitOccurrences.userId, userId),
          eq(habitOccurrences.id, toExisting.id)
        )
      )
      .returning();
    return updated ? mapOccurrence(updated) : null;
  },

  async savePushSubscription(userId, sub) {
    const db = getDb();
    const now = Date.now();
    const [existing] = await db
      .select()
      .from(pushSubscriptions)
      .where(
        and(
          eq(pushSubscriptions.userId, userId),
          eq(pushSubscriptions.endpoint, sub.endpoint),
          isNull(pushSubscriptions.deletedAt)
        )
      )
      .limit(1);

    if (existing) {
      const [updated] = await db
        .update(pushSubscriptions)
        .set({
          p256dh: sub.p256dh,
          auth: sub.auth,
          userAgent: sub.userAgent ?? null,
          updatedAt: now,
        })
        .where(
          and(
            eq(pushSubscriptions.userId, userId),
            eq(pushSubscriptions.id, existing.id)
          )
        )
        .returning();
      return updated as PushSubscriptionRecord;
    }

    const [created] = await db
      .insert(pushSubscriptions)
      .values({
        userId,
        id: `push-${now}-${Math.random().toString(36).slice(2, 7)}`,
        endpoint: sub.endpoint,
        p256dh: sub.p256dh,
        auth: sub.auth,
        userAgent: sub.userAgent ?? null,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      })
      .returning();
    return created as PushSubscriptionRecord;
  },

  async deletePushSubscription(userId, endpoint) {
    const db = getDb();
    const now = Date.now();
    const updated = await db
      .update(pushSubscriptions)
      .set({ deletedAt: now, updatedAt: now })
      .where(
        and(
          eq(pushSubscriptions.userId, userId),
          eq(pushSubscriptions.endpoint, endpoint),
          isNull(pushSubscriptions.deletedAt)
        )
      )
      .returning({ id: pushSubscriptions.id });
    return updated.length > 0;
  },

  async listPushSubscriptions(userId) {
    const db = getDb();
    const rows = await db
      .select()
      .from(pushSubscriptions)
      .where(
        and(
          eq(pushSubscriptions.userId, userId),
          isNull(pushSubscriptions.deletedAt)
        )
      );
    return rows as PushSubscriptionRecord[];
  },

  async listEvents(userId) {
    const db = getDb();
    await ensureSeeded(userId);
    const rows = await db
      .select()
      .from(events)
      .where(and(eq(events.userId, userId), isNull(events.deletedAt)))
      .orderBy(asc(events.startAt));
    return rows.map(mapEvent);
  },

  async createEvent(userId, input: CreateEventInput) {
    const db = getDb();
    await ensureSeeded(userId);
    const now = Date.now();
    const [created] = await db
      .insert(events)
      .values({
        userId,
        id: `ev-${now}-${Math.random().toString(36).slice(2, 7)}`,
        title: input.title.trim(),
        startAt: input.startAt,
        endAt: input.endAt,
        recurrenceRule: input.recurrenceRule ?? "none",
        kind: input.kind ?? "event",
        source: "manual",
        externalId: null,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      })
      .returning();
    return mapEvent(created);
  },

  async updateEvent(userId, eventId, patch: UpdateEventInput) {
    const db = getDb();
    const now = Date.now();
    const [updated] = await db
      .update(events)
      .set({
        ...(patch.title !== undefined ? { title: patch.title.trim() } : {}),
        ...(patch.startAt !== undefined ? { startAt: patch.startAt } : {}),
        ...(patch.endAt !== undefined ? { endAt: patch.endAt } : {}),
        ...(patch.recurrenceRule !== undefined
          ? { recurrenceRule: patch.recurrenceRule }
          : {}),
        ...(patch.kind !== undefined ? { kind: patch.kind } : {}),
        updatedAt: now,
      })
      .where(
        and(
          eq(events.userId, userId),
          eq(events.id, eventId),
          isNull(events.deletedAt)
        )
      )
      .returning();
    return updated ? mapEvent(updated) : null;
  },

  async deleteEvent(userId, eventId) {
    const db = getDb();
    const now = Date.now();
    const updated = await db
      .update(events)
      .set({ deletedAt: now, updatedAt: now })
      .where(
        and(
          eq(events.userId, userId),
          eq(events.id, eventId),
          isNull(events.deletedAt)
        )
      )
      .returning({ id: events.id });
    return updated.length > 0;
  },

  async restoreEvent(userId, eventId) {
    const db = getDb();
    const now = Date.now();
    const [restored] = await db
      .update(events)
      .set({ deletedAt: null, updatedAt: now })
      .where(and(eq(events.userId, userId), eq(events.id, eventId)))
      .returning();
    return restored ? mapEvent(restored) : null;
  },
};
