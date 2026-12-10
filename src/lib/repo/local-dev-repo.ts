import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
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
  EventRecord,
  GoalRecord,
  HabitOccurrenceRecord,
  HabitRecord,
  LifeHubRepo,
  OccurrenceStatus,
  PushSubscriptionRecord,
  TaskRecord,
  TodayHabitItem,
  TodayPayload,
  UpdateEventInput,
  UpdateGoalInput,
  UpdateHabitInput,
  UpdateSettingsInput,
  UpdateTaskInput,
  UserSettingsRecord,
} from "./types";

interface LocalStoreFile {
  settings: Record<string, UserSettingsRecord>;
  goals: GoalRecord[];
  habits: HabitRecord[];
  occurrences: HabitOccurrenceRecord[];
  tasks: TaskRecord[];
  events: EventRecord[];
  pushSubscriptions: PushSubscriptionRecord[];
}

const DATA_DIR = path.join(process.cwd(), ".data");
const DATA_FILE = path.join(DATA_DIR, "lifehub-dev.json");

function loadStore(userId: string): LocalStoreFile {
  if (!existsSync(DATA_DIR)) {
    mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!existsSync(DATA_FILE)) {
    const seed = buildSeedData(userId);
    const initial: LocalStoreFile = {
      settings: { [userId]: seed.settings },
      goals: seed.goals,
      habits: seed.habits,
      occurrences: seed.occurrences,
      tasks: seed.tasks,
      events: seed.events,
      pushSubscriptions: [],
    };
    writeFileSync(DATA_FILE, JSON.stringify(initial, null, 2), "utf8");
    return initial;
  }
  const raw = readFileSync(DATA_FILE, "utf8");
  const parsed = JSON.parse(raw) as LocalStoreFile;
  let needsUpgrade = false;
  if (!Array.isArray(parsed.goals)) {
    const seed = buildSeedData(userId);
    parsed.goals = seed.goals;
    const habitGoalMap = new Map(
      seed.habits.map((h) => [h.id, { goalId: h.goalId, goalLabel: h.scheduleRuleJson?.goalLabel }])
    );
    const taskGoalMap = new Map(seed.tasks.map((t) => [t.id, t.goalId]));
    parsed.habits = parsed.habits.map((h) => {
      const match = habitGoalMap.get(h.id);
      if (match && h.goalId == null) {
        return {
          ...h,
          goalId: match.goalId,
          scheduleRuleJson: {
            ...h.scheduleRuleJson,
            ...(match.goalLabel ? { goalLabel: match.goalLabel } : {}),
          },
        };
      }
      return h;
    });
    parsed.tasks = parsed.tasks.map((t) => {
      const matchGoalId = taskGoalMap.get(t.id);
      if (matchGoalId && t.goalId == null) {
        return { ...t, goalId: matchGoalId };
      }
      return t;
    });
    needsUpgrade = true;
  }
  if (!Array.isArray(parsed.events)) {
    const seed = buildSeedData(userId);
    parsed.events = seed.events;
    needsUpgrade = true;
  }
  if (!Array.isArray(parsed.pushSubscriptions)) {
    parsed.pushSubscriptions = [];
    needsUpgrade = true;
  }
  if (needsUpgrade) {
    saveStore(parsed);
  }
  if (!parsed.settings[userId]) {
    const seed = buildSeedData(userId);
    parsed.settings[userId] = seed.settings;
    saveStore(parsed);
  }
  return parsed;
}

function saveStore(store: LocalStoreFile) {
  if (!existsSync(DATA_DIR)) {
    mkdirSync(DATA_DIR, { recursive: true });
  }
  writeFileSync(DATA_FILE, JSON.stringify(store, null, 2), "utf8");
}

export const localDevRepo: LifeHubRepo = {
  mode: "local",

  async getSettings(userId) {
    const store = loadStore(userId);
    return store.settings[userId];
  },

  async updateSettings(userId, patch: UpdateSettingsInput) {
    const store = loadStore(userId);
    const curr = store.settings[userId];
    const updated: UserSettingsRecord = {
      ...curr,
      ...patch,
      updatedAt: Date.now(),
    };
    store.settings[userId] = updated;
    saveStore(store);
    return updated;
  },

  async getToday(userId, requestedDate): Promise<TodayPayload> {
    const store = loadStore(userId);
    const settings = store.settings[userId];
    const todayDate = getLogicalDate(new Date(), settings.dayCutoffHour);
    const selectedDate = requestedDate || todayDate;
    const nowDate = new Date();
    const now = nowDate.getTime();
    const isPausedToday = Boolean(
      settings.pausedUntil && settings.pausedUntil >= todayDate
    );

    const userHabits = store.habits.filter(
      (h) => h.userId === userId && h.deletedAt == null
    );
    const habitById = new Map(userHabits.map((h) => [h.id, h]));

    // Materialize missing occurrences for selectedDate
    let mutated = false;
    for (const h of userHabits) {
      if (!shouldHabitOccurOnDate(h, selectedDate)) continue;
      const exists = store.occurrences.some(
        (o) =>
          o.userId === userId &&
          o.habitId === h.id &&
          o.logicalDate === selectedDate &&
          o.deletedAt == null
      );
      if (!exists) {
        store.occurrences.push({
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
        });
        mutated = true;
      }
    }

    // Transition overdue open habits past reminder grace into gentle unconfirmed state
    if (selectedDate === todayDate && !isPausedToday) {
      for (let i = 0; i < store.occurrences.length; i++) {
        const occ = store.occurrences[i];
        if (
          occ.userId !== userId ||
          occ.deletedAt != null ||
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
          store.occurrences[i] = {
            ...occ,
            status: "unconfirmed",
            updatedAt: now,
          };
          mutated = true;
        }
      }
    }
    if (mutated) saveStore(store);

    const weekDates = getWeekDates(selectedDate);
    const weekSet = new Set(weekDates);
    const userOccs = store.occurrences.filter(
      (o) => o.userId === userId && o.deletedAt == null
    );

    const selectedOccByHabit = new Map<string, HabitOccurrenceRecord>();
    for (const occ of userOccs) {
      if (occ.logicalDate === selectedDate) {
        selectedOccByHabit.set(occ.habitId, occ);
      }
    }

    // Also include yesterday's <48h unconfirmed items on todayDate if habit isn't already listed today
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

    const allActiveTasks = store.tasks.filter(
      (t) => t.userId === userId && t.deletedAt == null
    );
    const totalOpenTaskCount = allActiveTasks.filter(
      (t) => t.status === "open"
    ).length;
    const userTasks = allActiveTasks.filter(
      (t) =>
        t.pinnedDate === selectedDate ||
        t.dueDate === selectedDate ||
        (selectedDate === todayDate &&
          t.status === "open" &&
          t.dueDate != null &&
          t.dueDate < todayDate)
    );

    const userEvents = store.events
      .filter((e) => e.userId === userId && e.deletedAt == null)
      .sort((a, b) => a.startAt - b.startAt);

    return {
      todayDate,
      selectedDate,
      storageMode: "local",
      settings,
      weekDays: buildWeekSummary(selectedDate, todayDate, userHabits, userOccs),
      habits: todayHabits,
      tasks: userTasks,
      events: userEvents,
      totalOpenTaskCount,
    };
  },

  async listHabits(userId) {
    const store = loadStore(userId);
    return store.habits
      .filter((h) => h.userId === userId && h.deletedAt == null)
      .sort((a, b) => a.createdAt - b.createdAt);
  },

  async listHabitsWithHistory(userId, days = 30) {
    const store = loadStore(userId);
    const settings = store.settings[userId];
    const todayDate = getLogicalDate(new Date(), settings.dayCutoffHour);
    const dates = Array.from({ length: days }, (_, idx) =>
      addDays(todayDate, idx - (days - 1))
    );
    const userHabits = store.habits
      .filter((h) => h.userId === userId && h.deletedAt == null)
      .sort((a, b) => a.createdAt - b.createdAt);
    const userOccs = store.occurrences.filter(
      (o) => o.userId === userId && o.deletedAt == null
    );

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
    const store = loadStore(userId);
    const now = Date.now();
    const id = `habit-${now}-${Math.random().toString(36).slice(2, 6)}`;
    const record: HabitRecord = {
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
      minRestDays: input.minRestDays ?? (input.mode === "weekly_quota" ? 1 : 0),
      externalMatchKey: null,
      paused: false,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
    store.habits.push(record);
    saveStore(store);
    return record;
  },

  async updateHabit(userId, habitId, patch: UpdateHabitInput) {
    const store = loadStore(userId);
    const idx = store.habits.findIndex(
      (h) => h.userId === userId && h.id === habitId && h.deletedAt == null
    );
    if (idx === -1) return null;
    const prev = store.habits[idx];
    const nextRule = {
      ...prev.scheduleRuleJson,
      ...(patch.icon ? { icon: patch.icon } : {}),
      ...(patch.goalLabel ? { goalLabel: patch.goalLabel } : {}),
      ...(patch.weeklyTarget !== undefined
        ? { weeklyTarget: patch.weeklyTarget }
        : {}),
    };
    const updated: HabitRecord = {
      ...prev,
      ...(patch.title !== undefined ? { title: patch.title.trim() } : {}),
      ...(patch.goalId !== undefined ? { goalId: patch.goalId } : {}),
      ...(patch.timeOfDay !== undefined ? { timeOfDay: patch.timeOfDay } : {}),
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
    };
    store.habits[idx] = updated;
    saveStore(store);
    return updated;
  },

  async deleteHabit(userId, habitId) {
    const store = loadStore(userId);
    const idx = store.habits.findIndex(
      (h) => h.userId === userId && h.id === habitId && h.deletedAt == null
    );
    if (idx === -1) return false;
    const now = Date.now();
    store.habits[idx] = { ...store.habits[idx], deletedAt: now, updatedAt: now };
    saveStore(store);
    return true;
  },

  async restoreHabit(userId, habitId) {
    const store = loadStore(userId);
    const idx = store.habits.findIndex(
      (h) => h.userId === userId && h.id === habitId
    );
    if (idx === -1) return null;
    const updated: HabitRecord = {
      ...store.habits[idx],
      deletedAt: null,
      updatedAt: Date.now(),
    };
    store.habits[idx] = updated;
    saveStore(store);
    return updated;
  },

  async setOccurrenceStatus(userId, habitId, logicalDate, status: OccurrenceStatus) {
    const store = loadStore(userId);
    const habit = store.habits.find(
      (h) => h.userId === userId && h.id === habitId && h.deletedAt == null
    );
    if (!habit) return null;

    const now = Date.now();
    const resolvedAt = status === "open" || status === "unconfirmed" ? null : now;
    const idx = store.occurrences.findIndex(
      (o) =>
        o.userId === userId &&
        o.habitId === habitId &&
        o.logicalDate === logicalDate &&
        o.deletedAt == null
    );

    if (idx === -1) {
      const created: HabitOccurrenceRecord = {
        userId,
        id: `occ-${habitId}-${logicalDate}`,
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
      };
      store.occurrences.push(created);
      saveStore(store);
      return created;
    }

    const updated: HabitOccurrenceRecord = {
      ...store.occurrences[idx],
      status,
      resolvedAt,
      updatedAt: now,
    };
    store.occurrences[idx] = updated;
    saveStore(store);
    return updated;
  },

  async listGoals(userId) {
    const store = loadStore(userId);
    return store.goals
      .filter((g) => g.userId === userId && g.deletedAt == null)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt - b.createdAt);
  },

  async createGoal(userId, input: CreateGoalInput) {
    const store = loadStore(userId);
    const now = Date.now();
    const existingCount = store.goals.filter(
      (g) => g.userId === userId && g.deletedAt == null
    ).length;
    const record: GoalRecord = {
      userId,
      id: `goal-${now}-${Math.random().toString(36).slice(2, 6)}`,
      title: input.title.trim(),
      why: (input.why ?? "").trim(),
      colorToken: input.colorToken ?? "sage",
      status: "active",
      sortOrder: input.sortOrder ?? existingCount,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
    store.goals.push(record);
    saveStore(store);
    return record;
  },

  async updateGoal(userId, goalId, patch: UpdateGoalInput) {
    const store = loadStore(userId);
    const idx = store.goals.findIndex(
      (g) => g.userId === userId && g.id === goalId && g.deletedAt == null
    );
    if (idx === -1) return null;
    const prev = store.goals[idx];
    const now = Date.now();
    const updated: GoalRecord = {
      ...prev,
      ...(patch.title !== undefined ? { title: patch.title.trim() } : {}),
      ...(patch.why !== undefined ? { why: patch.why.trim() } : {}),
      ...(patch.colorToken !== undefined ? { colorToken: patch.colorToken } : {}),
      ...(patch.status !== undefined ? { status: patch.status } : {}),
      ...(patch.sortOrder !== undefined ? { sortOrder: patch.sortOrder } : {}),
      updatedAt: now,
    };
    store.goals[idx] = updated;
    if (patch.title !== undefined) {
      store.habits = store.habits.map((h) =>
        h.userId === userId && h.goalId === goalId
          ? {
              ...h,
              scheduleRuleJson: { ...h.scheduleRuleJson, goalLabel: updated.title },
              updatedAt: now,
            }
          : h
      );
    }
    saveStore(store);
    return updated;
  },

  async deleteGoal(userId, goalId) {
    const store = loadStore(userId);
    const idx = store.goals.findIndex(
      (g) => g.userId === userId && g.id === goalId && g.deletedAt == null
    );
    if (idx === -1) return false;
    const now = Date.now();
    store.goals[idx] = { ...store.goals[idx], deletedAt: now, updatedAt: now };
    store.habits = store.habits.map((h) =>
      h.userId === userId && h.goalId === goalId
        ? {
            ...h,
            goalId: null,
            scheduleRuleJson: { ...h.scheduleRuleJson, goalLabel: "Personal" },
            updatedAt: now,
          }
        : h
    );
    store.tasks = store.tasks.map((t) =>
      t.userId === userId && t.goalId === goalId
        ? { ...t, goalId: null, updatedAt: now }
        : t
    );
    saveStore(store);
    return true;
  },

  async listTasks(userId) {
    const store = loadStore(userId);
    return store.tasks
      .filter((t) => t.userId === userId && t.deletedAt == null)
      .sort((a, b) => {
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
    const store = loadStore(userId);
    const settings = store.settings[userId];
    const todayDate = getLogicalDate(new Date(), settings.dayCutoffHour);
    const now = Date.now();
    const record: TaskRecord = {
      userId,
      id: `task-${now}-${Math.random().toString(36).slice(2, 6)}`,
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
    };
    store.tasks.push(record);
    saveStore(store);
    return record;
  },

  async updateTask(userId, taskId, patch: UpdateTaskInput) {
    const store = loadStore(userId);
    const idx = store.tasks.findIndex(
      (t) => t.userId === userId && t.id === taskId && t.deletedAt == null
    );
    if (idx === -1) return null;
    const now = Date.now();
    const prev = store.tasks[idx];
    const nextStatus = patch.status ?? prev.status;
    const completedAt =
      nextStatus === "done"
        ? prev.status === "done" && prev.completedAt
          ? prev.completedAt
          : now
        : null;
    const updated: TaskRecord = {
      ...prev,
      ...(patch.title !== undefined ? { title: patch.title.trim() } : {}),
      ...(patch.dueDate !== undefined ? { dueDate: patch.dueDate } : {}),
      ...(patch.dueTime !== undefined ? { dueTime: patch.dueTime } : {}),
      ...(patch.pinnedDate !== undefined ? { pinnedDate: patch.pinnedDate } : {}),
      ...(patch.priority !== undefined ? { priority: patch.priority } : {}),
      ...(patch.goalId !== undefined ? { goalId: patch.goalId } : {}),
      status: nextStatus,
      completedAt,
      updatedAt: now,
    };
    store.tasks[idx] = updated;
    saveStore(store);
    return updated;
  },

  async deleteTask(userId, taskId) {
    const store = loadStore(userId);
    const idx = store.tasks.findIndex(
      (t) => t.userId === userId && t.id === taskId && t.deletedAt == null
    );
    if (idx === -1) return false;
    const now = Date.now();
    store.tasks[idx] = { ...store.tasks[idx], deletedAt: now, updatedAt: now };
    saveStore(store);
    return true;
  },

  async restoreTask(userId, taskId) {
    const store = loadStore(userId);
    const idx = store.tasks.findIndex(
      (t) => t.userId === userId && t.id === taskId
    );
    if (idx === -1) return null;
    const updated: TaskRecord = {
      ...store.tasks[idx],
      deletedAt: null,
      updatedAt: Date.now(),
    };
    store.tasks[idx] = updated;
    saveStore(store);
    return updated;
  },

  async rescheduleOccurrence(userId, habitId, fromDate, toDate, scheduledTime) {
    const store = loadStore(userId);
    const habit = store.habits.find(
      (h) => h.userId === userId && h.id === habitId && h.deletedAt == null
    );
    if (!habit) return null;

    const now = Date.now();
    const nextTime =
      scheduledTime !== undefined ? scheduledTime : habit.reminderTime;

    const fromIdx = store.occurrences.findIndex(
      (o) =>
        o.userId === userId &&
        o.habitId === habitId &&
        o.logicalDate === fromDate &&
        o.deletedAt == null
    );

    if (fromDate === toDate) {
      if (fromIdx === -1) {
        const created: HabitOccurrenceRecord = {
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
        };
        store.occurrences.push(created);
        saveStore(store);
        return created;
      }
      const prev = store.occurrences[fromIdx];
      const updated: HabitOccurrenceRecord = {
        ...prev,
        scheduledTime: nextTime ?? prev.scheduledTime,
        status: prev.status === "unconfirmed" ? "open" : prev.status,
        rescheduledTo: null,
        updatedAt: now,
      };
      store.occurrences[fromIdx] = updated;
      saveStore(store);
      return updated;
    }

    // Moving to a different day: mark origin as rescheduled/skipped and ensure target open
    if (fromIdx !== -1) {
      store.occurrences[fromIdx] = {
        ...store.occurrences[fromIdx],
        status: "skipped",
        rescheduledTo: toDate,
        resolvedAt: now,
        updatedAt: now,
      };
    } else {
      store.occurrences.push({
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
      });
    }

    const toIdx = store.occurrences.findIndex(
      (o) =>
        o.userId === userId &&
        o.habitId === habitId &&
        o.logicalDate === toDate &&
        o.deletedAt == null
    );

    let targetOcc: HabitOccurrenceRecord;
    if (toIdx === -1) {
      targetOcc = {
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
      };
      store.occurrences.push(targetOcc);
    } else {
      targetOcc = {
        ...store.occurrences[toIdx],
        scheduledTime: nextTime ?? store.occurrences[toIdx].scheduledTime,
        status: "open",
        rescheduledTo: null,
        resolvedAt: null,
        updatedAt: now,
      };
      store.occurrences[toIdx] = targetOcc;
    }

    saveStore(store);
    return targetOcc;
  },

  async savePushSubscription(userId, sub) {
    const store = loadStore(userId);
    const now = Date.now();
    const idx = store.pushSubscriptions.findIndex(
      (s) => s.userId === userId && s.endpoint === sub.endpoint && s.deletedAt == null
    );
    if (idx !== -1) {
      const updated: PushSubscriptionRecord = {
        ...store.pushSubscriptions[idx],
        p256dh: sub.p256dh,
        auth: sub.auth,
        userAgent: sub.userAgent ?? null,
        updatedAt: now,
      };
      store.pushSubscriptions[idx] = updated;
      saveStore(store);
      return updated;
    }
    const created: PushSubscriptionRecord = {
      userId,
      id: `push-${now}-${Math.random().toString(36).slice(2, 7)}`,
      endpoint: sub.endpoint,
      p256dh: sub.p256dh,
      auth: sub.auth,
      userAgent: sub.userAgent ?? null,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
    store.pushSubscriptions.push(created);
    saveStore(store);
    return created;
  },

  async deletePushSubscription(userId, endpoint) {
    const store = loadStore(userId);
    const now = Date.now();
    let removed = false;
    store.pushSubscriptions = store.pushSubscriptions.map((s) => {
      if (s.userId === userId && s.endpoint === endpoint && s.deletedAt == null) {
        removed = true;
        return { ...s, deletedAt: now, updatedAt: now };
      }
      return s;
    });
    if (removed) saveStore(store);
    return removed;
  },

  async listPushSubscriptions(userId) {
    const store = loadStore(userId);
    return store.pushSubscriptions.filter(
      (s) => s.userId === userId && s.deletedAt == null
    );
  },

  async listEvents(userId) {
    const store = loadStore(userId);
    return store.events
      .filter((e) => e.userId === userId && e.deletedAt == null)
      .sort((a, b) => a.startAt - b.startAt);
  },

  async createEvent(userId, input: CreateEventInput) {
    const store = loadStore(userId);
    const now = Date.now();
    const event: EventRecord = {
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
    };
    store.events.push(event);
    saveStore(store);
    return event;
  },

  async updateEvent(userId, eventId, patch: UpdateEventInput) {
    const store = loadStore(userId);
    const idx = store.events.findIndex(
      (e) => e.userId === userId && e.id === eventId && e.deletedAt == null
    );
    if (idx === -1) return null;
    const curr = store.events[idx];
    const updated: EventRecord = {
      ...curr,
      ...(patch.title !== undefined ? { title: patch.title.trim() } : {}),
      ...(patch.startAt !== undefined ? { startAt: patch.startAt } : {}),
      ...(patch.endAt !== undefined ? { endAt: patch.endAt } : {}),
      ...(patch.recurrenceRule !== undefined
        ? { recurrenceRule: patch.recurrenceRule }
        : {}),
      ...(patch.kind !== undefined ? { kind: patch.kind } : {}),
      updatedAt: Date.now(),
    };
    store.events[idx] = updated;
    saveStore(store);
    return updated;
  },

  async deleteEvent(userId, eventId) {
    const store = loadStore(userId);
    const idx = store.events.findIndex(
      (e) => e.userId === userId && e.id === eventId && e.deletedAt == null
    );
    if (idx === -1) return false;
    const now = Date.now();
    store.events[idx] = {
      ...store.events[idx],
      deletedAt: now,
      updatedAt: now,
    };
    saveStore(store);
    return true;
  },

  async restoreEvent(userId, eventId) {
    const store = loadStore(userId);
    const idx = store.events.findIndex(
      (e) => e.userId === userId && e.id === eventId
    );
    if (idx === -1) return null;
    const restored: EventRecord = {
      ...store.events[idx],
      deletedAt: null,
      updatedAt: Date.now(),
    };
    store.events[idx] = restored;
    saveStore(store);
    return restored;
  },
};
