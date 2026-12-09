import {
  bigint,
  boolean,
  foreignKey,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
} from "drizzle-orm/pg-core";

const timestamps = {
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
  deletedAt: bigint("deleted_at", { mode: "number" }),
};

export const userSettings = pgTable("user_settings", {
  userId: text("user_id").primaryKey(),
  timezone: text("timezone").notNull().default("Europe/Zurich"),
  dayCutoffHour: integer("day_cutoff_hour").notNull().default(4),
  wakingStart: text("waking_start").notNull().default("07:00"),
  wakingEnd: text("waking_end").notNull().default("23:00"),
  eodCheckinTime: text("eod_checkin_time").notNull().default("21:00"),
  pausedUntil: text("paused_until"),
  sfxEnabled: boolean("sfx_enabled").notNull().default(false),
  theme: text("theme").notNull().default("system"),
  ...timestamps,
});

export const goals = pgTable(
  "goals",
  {
    userId: text("user_id").notNull(),
    id: text("id").notNull(),
    title: text("title").notNull(),
    why: text("why").notNull().default(""),
    colorToken: text("color_token").notNull().default("sage"),
    status: text("status").notNull().default("active"),
    sortOrder: integer("sort_order").notNull().default(0),
    ...timestamps,
  },
  (t) => [primaryKey({ columns: [t.userId, t.id] })]
);

export const habits = pgTable(
  "habits",
  {
    userId: text("user_id").notNull(),
    id: text("id").notNull(),
    goalId: text("goal_id"),
    title: text("title").notNull(),
    timeOfDay: text("time_of_day").notNull().default("anytime"),
    mode: text("mode").notNull().default("fixed"),
    scheduleRuleJson: jsonb("schedule_rule_json")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    reminderTime: text("reminder_time"),
    durationMinutes: integer("duration_minutes").notNull().default(15),
    minRestDays: integer("min_rest_days").notNull().default(0),
    externalMatchKey: text("external_match_key"),
    paused: boolean("paused").notNull().default(false),
    ...timestamps,
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.id] }),
    foreignKey({
      columns: [t.userId, t.goalId],
      foreignColumns: [goals.userId, goals.id],
    }).onDelete("set null"),
  ]
);

export const habitOccurrences = pgTable(
  "habit_occurrences",
  {
    userId: text("user_id").notNull(),
    id: text("id").notNull(),
    habitId: text("habit_id").notNull(),
    logicalDate: text("logical_date").notNull(),
    scheduledTime: text("scheduled_time"),
    status: text("status").notNull().default("open"),
    rescheduledTo: text("rescheduled_to"),
    source: text("source").notNull().default("manual"),
    externalId: text("external_id"),
    resolvedAt: bigint("resolved_at", { mode: "number" }),
    ...timestamps,
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.id] }),
    foreignKey({
      columns: [t.userId, t.habitId],
      foreignColumns: [habits.userId, habits.id],
    }).onDelete("cascade"),
  ]
);

export const tasks = pgTable(
  "tasks",
  {
    userId: text("user_id").notNull(),
    id: text("id").notNull(),
    goalId: text("goal_id"),
    title: text("title").notNull(),
    dueDate: text("due_date"),
    dueTime: text("due_time"),
    pinnedDate: text("pinned_date"),
    priority: text("priority").notNull().default("normal"),
    status: text("status").notNull().default("open"),
    completedAt: bigint("completed_at", { mode: "number" }),
    source: text("source").notNull().default("manual"),
    externalId: text("external_id"),
    ...timestamps,
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.id] }),
    foreignKey({
      columns: [t.userId, t.goalId],
      foreignColumns: [goals.userId, goals.id],
    }).onDelete("set null"),
  ]
);

export const events = pgTable(
  "events",
  {
    userId: text("user_id").notNull(),
    id: text("id").notNull(),
    title: text("title").notNull(),
    startAt: bigint("start_at", { mode: "number" }).notNull(),
    endAt: bigint("end_at", { mode: "number" }).notNull(),
    recurrenceRule: text("recurrence_rule").notNull().default("none"),
    kind: text("kind").notNull().default("event"),
    source: text("source").notNull().default("manual"),
    externalId: text("external_id"),
    ...timestamps,
  },
  (t) => [primaryKey({ columns: [t.userId, t.id] })]
);

export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    userId: text("user_id").notNull(),
    id: text("id").notNull(),
    endpoint: text("endpoint").notNull(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    userAgent: text("user_agent"),
    ...timestamps,
  },
  (t) => [primaryKey({ columns: [t.userId, t.id] })]
);

export const integrationTokens = pgTable(
  "integration_tokens",
  {
    userId: text("user_id").notNull(),
    id: text("id").notNull(),
    label: text("label").notNull(),
    tokenHash: text("token_hash").notNull(),
    lastUsedAt: bigint("last_used_at", { mode: "number" }),
    ...timestamps,
  },
  (t) => [primaryKey({ columns: [t.userId, t.id] })]
);
