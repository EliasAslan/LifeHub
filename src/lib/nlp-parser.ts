import { addDays, formatFriendlyDate } from "@/lib/habit-engine";

export interface ParsedToken {
  kind: "date" | "time" | "duration" | "priority";
  label: string;
}

export interface ParsedQuickInput {
  cleanTitle: string;
  date: string | null;
  dateLabel: string | null;
  time: string | null;
  durationMinutes: number | null;
  priority: "normal" | "high";
  tokens: ParsedToken[];
}

const WEEKDAY_ALIASES: Record<string, number> = {
  sun: 0,
  sunday: 0,
  mon: 1,
  monday: 1,
  tue: 2,
  tues: 2,
  tuesday: 2,
  wed: 3,
  wednesday: 3,
  thu: 4,
  thur: 4,
  thurs: 4,
  thursday: 4,
  fri: 5,
  friday: 5,
  sat: 6,
  saturday: 6,
};

function resolveNextWeekday(todayDate: string, targetDay: number): string {
  const [y, m, d] = todayDate.split("-").map(Number);
  const base = new Date(y, (m || 1) - 1, d || 1, 12, 0, 0);
  const currentDay = base.getDay();
  let delta = (targetDay - currentDay + 7) % 7;
  if (delta === 0) delta = 7;
  return addDays(todayDate, delta);
}

/**
 * Pure deterministic natural-language parser for quick-add & quick-find inputs.
 * Extracts date (`today`, `tomorrow`, `mon`..`sun`), time (`17:00`, `7pm`, `7:30am`),
 * duration (`20m`, `1.5h`), and priority (`!high`, `p1`, `urgent`) into live pills.
 */
export function parseQuickInput(
  raw: string,
  todayDate: string
): ParsedQuickInput {
  let working = raw;
  const tokens: ParsedToken[] = [];

  let date: string | null = null;
  let dateLabel: string | null = null;
  let time: string | null = null;
  let durationMinutes: number | null = null;
  let priority: "normal" | "high" = "normal";

  // 1. Priority tokens (!high, p1, urgent)
  const priorityMatch = /(?:^|\s)(!high|p1|!urgent)(?=\s|$)/i.exec(working);
  if (priorityMatch) {
    priority = "high";
    tokens.push({ kind: "priority", label: "High priority" });
    working = working.replace(priorityMatch[0], " ");
  }

  // 2. Duration tokens (15m, 20min, 1h, 1.5h)
  const durMatch = /(?:^|\s)(\d+(?:\.\d+)?)\s*(min|mins|m|hr|hrs|h)(?=\s|$)/i.exec(
    working
  );
  if (durMatch) {
    const num = Number(durMatch[1]);
    const unit = durMatch[2].toLowerCase();
    if (Number.isFinite(num) && num > 0) {
      const mins = unit.startsWith("h") ? Math.round(num * 60) : Math.round(num);
      if (mins >= 5 && mins <= 480) {
        durationMinutes = mins;
        tokens.push({
          kind: "duration",
          label: mins >= 60 ? `${(mins / 60).toFixed(mins % 60 === 0 ? 0 : 1)}h` : `${mins}m`,
        });
        working = working.replace(durMatch[0], " ");
      }
    }
  }

  // 3. Date tokens (today, tomorrow/tmrw, weekdays)
  const relDateMatch = /(?:^|\s)(?:on\s+)?(today|tomorrow|tmrw|tom)(?=\s|$)/i.exec(
    working
  );
  if (relDateMatch && todayDate) {
    const word = relDateMatch[1].toLowerCase();
    date = word === "today" ? todayDate : addDays(todayDate, 1);
    dateLabel = word === "today" ? "Today" : "Tomorrow";
    tokens.push({ kind: "date", label: dateLabel });
    working = working.replace(relDateMatch[0], " ");
  } else if (todayDate) {
    const weekdayMatch =
      /(?:^|\s)(?:on\s+)?(sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?)(?=\s|$)/i.exec(
        working
      );
    if (weekdayMatch) {
      const targetDay = WEEKDAY_ALIASES[weekdayMatch[1].toLowerCase()];
      if (targetDay !== undefined) {
        date = resolveNextWeekday(todayDate, targetDay);
        dateLabel = formatFriendlyDate(date);
        tokens.push({ kind: "date", label: dateLabel });
        working = working.replace(weekdayMatch[0], " ");
      }
    }
  }

  // 4. Time tokens (at 17:00, 17:00, 7:30, 7pm, 7:30pm, 9am)
  const amPmMatch =
    /(?:^|\s)(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)(?=\s|$)/i.exec(
      working
    );
  if (amPmMatch) {
    let h = Number(amPmMatch[1]);
    const m = amPmMatch[2] ? Number(amPmMatch[2]) : 0;
    const meridiem = amPmMatch[3].toLowerCase();
    if (h >= 1 && h <= 12 && m >= 0 && m <= 59) {
      if (meridiem === "pm" && h !== 12) h += 12;
      if (meridiem === "am" && h === 12) h = 0;
      time = `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
      tokens.push({ kind: "time", label: time });
      working = working.replace(amPmMatch[0], " ");
    }
  } else {
    const hhmmMatch = /(?:^|\s)(?:at\s+)?([01]?\d|2[0-3]):([0-5]\d)(?=\s|$)/.exec(
      working
    );
    if (hhmmMatch) {
      const h = Number(hhmmMatch[1]);
      const m = Number(hhmmMatch[2]);
      time = `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
      tokens.push({ kind: "time", label: time });
      working = working.replace(hhmmMatch[0], " ");
    }
  }

  const cleanTitle = working.replace(/\s+/g, " ").trim();

  return {
    cleanTitle,
    date,
    dateLabel,
    time,
    durationMinutes,
    priority,
    tokens,
  };
}
