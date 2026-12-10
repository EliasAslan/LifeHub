import type { HabitIconKind } from "@/components/BrandVisuals";
import type { RhythmDay } from "@/components/BrandVisuals";

export type HabitMode = "fixed" | "reschedulable" | "weekly_quota";
export type TimeOfDay = "morning" | "afternoon" | "evening" | "anytime";
export type OccurrenceStatus =
  | "open"
  | "completed"
  | "skipped"
  | "missed"
  | "unconfirmed";

export interface ScheduleRuleMeta {
  icon?: HabitIconKind;
  goalLabel?: string;
  daysOfWeek?: number[];
  weeklyTarget?: number;
  suggestion?: string;
}

export interface UserSettingsRecord {
  userId: string;
  timezone: string;
  dayCutoffHour: number;
  wakingStart: string;
  wakingEnd: string;
  eodCheckinTime: string;
  pausedUntil: string | null;
  sfxEnabled: boolean;
  theme: string;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
}

export interface HabitRecord {
  userId: string;
  id: string;
  goalId: string | null;
  title: string;
  timeOfDay: TimeOfDay;
  mode: HabitMode;
  scheduleRuleJson: ScheduleRuleMeta & Record<string, unknown>;
  reminderTime: string | null;
  durationMinutes: number;
  minRestDays: number;
  externalMatchKey: string | null;
  paused: boolean;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
}

export interface HabitOccurrenceRecord {
  userId: string;
  id: string;
  habitId: string;
  logicalDate: string;
  scheduledTime: string | null;
  status: OccurrenceStatus;
  rescheduledTo: string | null;
  source: string;
  externalId: string | null;
  resolvedAt: number | null;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
}

export interface TaskRecord {
  userId: string;
  id: string;
  goalId: string | null;
  title: string;
  dueDate: string | null;
  dueTime: string | null;
  pinnedDate: string | null;
  priority: "normal" | "high";
  status: "open" | "done";
  completedAt: number | null;
  source: string;
  externalId: string | null;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
}

import type { WeeklyQuotaHint } from "../scheduling-engine";

export type { WeeklyQuotaHint };

export interface TodayHabitItem {
  habit: HabitRecord;
  occurrence: HabitOccurrenceRecord;
  weeklyCompletedCount: number;
  schedulingHint: WeeklyQuotaHint | null;
}

export type EventRecurrence = "none" | "daily" | "weekly";
export type EventKind = "event" | "protected_downtime";

export interface EventRecord {
  userId: string;
  id: string;
  title: string;
  startAt: number;
  endAt: number;
  recurrenceRule: EventRecurrence;
  kind: EventKind;
  source: string;
  externalId: string | null;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
}

export interface CreateEventInput {
  title: string;
  startAt: number;
  endAt: number;
  recurrenceRule?: EventRecurrence;
  kind?: EventKind;
}

export interface UpdateEventInput {
  title?: string;
  startAt?: number;
  endAt?: number;
  recurrenceRule?: EventRecurrence;
  kind?: EventKind;
}

export interface TodayPayload {
  todayDate: string;
  selectedDate: string;
  storageMode: "neon" | "local";
  settings: UserSettingsRecord;
  weekDays: RhythmDay[];
  habits: TodayHabitItem[];
  tasks: TaskRecord[];
  events: EventRecord[];
  totalOpenTaskCount: number;
}

export type GoalColorToken = "sage" | "slate" | "amber";
export type GoalStatus = "active" | "paused" | "archived";

export interface GoalRecord {
  userId: string;
  id: string;
  title: string;
  why: string;
  colorToken: GoalColorToken;
  status: GoalStatus;
  sortOrder: number;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
}

export interface CreateGoalInput {
  title: string;
  why?: string;
  colorToken?: GoalColorToken;
  sortOrder?: number;
}

export interface UpdateGoalInput {
  title?: string;
  why?: string;
  colorToken?: GoalColorToken;
  status?: GoalStatus;
  sortOrder?: number;
}

export interface CreateTaskInput {
  title: string;
  dueDate?: string | null;
  dueTime?: string | null;
  pinnedDate?: string | null;
  priority?: "normal" | "high";
  goalId?: string | null;
}

export interface UpdateTaskInput {
  title?: string;
  status?: "open" | "done";
  dueDate?: string | null;
  dueTime?: string | null;
  pinnedDate?: string | null;
  priority?: "normal" | "high";
  goalId?: string | null;
}

export interface CreateHabitInput {
  title: string;
  goalId?: string | null;
  timeOfDay?: TimeOfDay;
  mode?: HabitMode;
  reminderTime?: string | null;
  durationMinutes?: number;
  minRestDays?: number;
  icon?: HabitIconKind;
  goalLabel?: string;
  weeklyTarget?: number;
}

export interface HabitWithHistory {
  habit: HabitRecord;
  recentDays: { date: string; status: OccurrenceStatus | "none" }[];
  completed7d: number;
  completed14d: number;
  completed30d: number;
}

export interface UpdateHabitInput {
  title?: string;
  goalId?: string | null;
  timeOfDay?: TimeOfDay;
  mode?: HabitMode;
  reminderTime?: string | null;
  durationMinutes?: number;
  minRestDays?: number;
  paused?: boolean;
  icon?: HabitIconKind;
  goalLabel?: string;
  weeklyTarget?: number;
}

export interface UpdateSettingsInput {
  dayCutoffHour?: number;
  pausedUntil?: string | null;
  sfxEnabled?: boolean;
  theme?: string;
}

export interface LifeHubRepo {
  readonly mode: "neon" | "local";
  getSettings(userId: string): Promise<UserSettingsRecord>;
  updateSettings(
    userId: string,
    patch: UpdateSettingsInput
  ): Promise<UserSettingsRecord>;
  getToday(userId: string, requestedDate?: string): Promise<TodayPayload>;
  listHabits(userId: string): Promise<HabitRecord[]>;
  listHabitsWithHistory(
    userId: string,
    days?: number
  ): Promise<HabitWithHistory[]>;
  createHabit(userId: string, input: CreateHabitInput): Promise<HabitRecord>;
  updateHabit(
    userId: string,
    habitId: string,
    patch: UpdateHabitInput
  ): Promise<HabitRecord | null>;
  deleteHabit(userId: string, habitId: string): Promise<boolean>;
  restoreHabit(userId: string, habitId: string): Promise<HabitRecord | null>;
  setOccurrenceStatus(
    userId: string,
    habitId: string,
    logicalDate: string,
    status: OccurrenceStatus
  ): Promise<HabitOccurrenceRecord | null>;
  listGoals(userId: string): Promise<GoalRecord[]>;
  createGoal(userId: string, input: CreateGoalInput): Promise<GoalRecord>;
  updateGoal(
    userId: string,
    goalId: string,
    patch: UpdateGoalInput
  ): Promise<GoalRecord | null>;
  deleteGoal(userId: string, goalId: string): Promise<boolean>;
  listTasks(userId: string): Promise<TaskRecord[]>;
  createTask(userId: string, input: CreateTaskInput): Promise<TaskRecord>;
  updateTask(
    userId: string,
    taskId: string,
    patch: UpdateTaskInput
  ): Promise<TaskRecord | null>;
  deleteTask(userId: string, taskId: string): Promise<boolean>;
  restoreTask(userId: string, taskId: string): Promise<TaskRecord | null>;
  listEvents(userId: string): Promise<EventRecord[]>;
  createEvent(userId: string, input: CreateEventInput): Promise<EventRecord>;
  updateEvent(
    userId: string,
    eventId: string,
    patch: UpdateEventInput
  ): Promise<EventRecord | null>;
  deleteEvent(userId: string, eventId: string): Promise<boolean>;
  restoreEvent(userId: string, eventId: string): Promise<EventRecord | null>;
  rescheduleOccurrence(
    userId: string,
    habitId: string,
    fromDate: string,
    toDate: string,
    scheduledTime?: string | null
  ): Promise<HabitOccurrenceRecord | null>;
  savePushSubscription(
    userId: string,
    sub: {
      endpoint: string;
      p256dh: string;
      auth: string;
      userAgent?: string | null;
    }
  ): Promise<PushSubscriptionRecord>;
  deletePushSubscription(userId: string, endpoint: string): Promise<boolean>;
  listPushSubscriptions(userId: string): Promise<PushSubscriptionRecord[]>;
}

export interface PushSubscriptionRecord {
  userId: string;
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent: string | null;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
}
