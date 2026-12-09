# Life Hub — Master Product & Engineering Plan

**Repository:** `https://github.com/EliasAslan/LifeHub`  
**Figma Concept:** [Life Hub — UI Concept (`UI Concept v2 — Refined`)](https://www.figma.com/design/EQQ2fcn0jLO6CnUZ8bP6KK)

---

## 1. Product Identity & Core Principles

**Life Hub** is a calm, **daily-overview-first** personal habit and life organization PWA (Desktop + Android). Its single job is to answer: *"Given my real day, what matters today and what can safely bend?"*

- **Humane 4-state habit model:** Distinguish `open`, `completed`, `skipped`, `missed`, and `unconfirmed`. Never treat an unconfirmed habit as an automatic failure; anything untouched after **48 hours** stays recorded as `unconfirmed` and silently leaves the `Today` view to avoid a guilt backlog.
- **3 deterministic scheduling modes:**
  1. `fixed` — tied to a specific day/time; if missed, dropped rather than piled onto tomorrow.
  2. `reschedulable` — 1-tap move to later today or another open day.
  3. `weekly_quota` — target count per week (e.g., 3x/week) with optional `min_rest_days` (e.g., `1`) so missed workouts suggest the next valid open window without violating recovery.
- **Pause / Recovery mode:** 1-tap sick or travel toggle (`paused_until`) that freezes schedules cleanly without generating missed/unconfirmed noise.
- **Logical day boundary:** Configurable `day_cutoff_hour` (default `04:00`) so late-night check-ins before sleep log to the right logical day.
- **Zero AI in v1:** Core tracking, reminders, quotas, free-time calculation, and rescheduling suggestions are 100% deterministic and predictable.
- **User stays in control:** Life Hub prepares and explains scheduling suggestions; important changes require explicit approval.

---

## 2. Design Reference & Craft Pillars

### UI (Locked to Figma `UI Concept v2 — Refined`)
- **Color Palette (Semantic Tokens):**
  - **Light Mode:** Canvas `#FAF9F7` (Warm Alabaster), Sidebar `#F3F1ED`, Surface `#FFFFFF`, Subtle `#EFECE6`, Hairline `#E6E2DA`, Primary Text `#1C1917`, Secondary `#57534E`, Muted `#8C857D`.
  - **Dark Mode:** Canvas `#121211` (Obsidian Charcoal), Sidebar `#181816`, Surface `#1D1D1A`, Subtle `#262622`, Hairline `#2C2B27`, Primary Text `#F2F0EC`, Secondary `#A8A29E`, Muted `#706B65`.
  - **Semantic Accents:** Sage (`#3D6B59` / `#6BA88E`) for completion & active focus, Warm Amber (`#B46927` / `#DDA059`) for gentle unconfirmed nudges, Calm Slate (`#4A5D73` / `#7C9AB8`) for open free-time windows.
- **Typography:** `Geist` for UI & editorial hierarchy; `JetBrains Mono` for times, weekly quotas, and free-time durations.
- **Containerless lists:** No bordered card fatigue. Items sit directly on the canvas separated by whisper-thin hairlines; tinted surfaces are reserved strictly for `unconfirmed` nudges and inline adaptive suggestions.

### UX (Desktop + Android PWA)
- **Desktop:** Receding 4-item sidebar (`Today`, `Habits & Goals`, `Tasks & Upcoming`, `Calendar`), `⌘K` quick-add/command bar, `Yesterday | Today | Tomorrow` switcher, and a 2-column Focus Stream + live Time Rail (dimmed past blocks, `Now` line, dashed free-time windows, protected downtime).
- **Android PWA:**
  - Mon–Sun horizontal week strip with subtle sage/amber status dots for 1-tap access to yesterday/tomorrow.
  - Segmented `Focus | Timeline` switcher in the header.
  - Ergonomic thumb-zone `+ Add` pill above the 4-tab bottom navigation bar.
  - Edge-safe swipe gestures (`Swipe → Done`, `Swipe ← Move/Skip`) keeping screen edges free for Android's system back gesture.
  - StudyHub-style Android `backLayer` support so the hardware/system back button closes open bottom sheets and modals.
  - Optimistic UI updates with a 1-tap **Undo** toast.

### VFX (Calm, Physics-Based Motion)
- Fast `180–240ms` spring transitions—tactile and quiet, never decorative:
  - Checkbox fill + SVG checkmark stroke draw on habit/task completion.
  - Smooth height collapse when a finished item glides into the collapsible `Completed today · N ▾` section.
  - Smooth SVG arc interpolation on the `Today` progress ring.
  - `vaul`-style spring bottom sheets with drag-to-dismiss on mobile.
  - Full `prefers-reduced-motion` support (instant cross-fades when enabled).

### SFX (Optional, Subtle Tactile Audio)
- Inspired by Califorge's `public/sounds/`, toggleable (`Subtle` / `Off` in Settings):
  - **Complete:** Soft muted ceramic/wooden tap (~40ms).
  - **End-of-Day Check-in Clear:** Warm, quiet low chime.
  - **Skip / Undo:** Barely-there neutral soft click.

---

## 3. Recommended Tech Stack & Ecosystem Alignment

### Recommended Stack
- **Framework:** **Next.js (App Router) + TypeScript + Tailwind CSS**
- **UI Primitives & Motion:** **Radix UI**, **`vaul`** (mobile spring sheets), **`cmdk`** (`⌘K` command bar), **`sonner`** (Undo toasts), **`lucide-react`**, **`next-themes`**
- **Database & ORM:** **Neon Postgres** + **Drizzle ORM**
- **Hosting & Background Jobs:** **Vercel** (Functions for API/webhooks + **Vercel Schedules** for reminder/EOD cron jobs + Web Push)
- **Testing:** **Vitest** (deterministic scheduling & quota logic) + **Playwright** + **`@axe-core/playwright`** (desktop & mobile E2E + accessibility)

### Why Next.js + Vercel + Neon Is Recommended
1. **1-for-1 UI reuse with Califorge:** Your `Califorge` repo already uses React + Tailwind + Radix UI + `vaul` + `cmdk` + `sonner` + `lucide-react` + `next-themes`, so every polished mobile sheet, command palette, toast, and sound cue pattern transfers directly with minimal friction.
2. **Server-side capabilities StudyHub didn't need:** Unlike `StudyHub` (Svelte 5 + `@neon/neon-js` client-only), Life Hub needs reliable server-triggered **Android Web Push reminders** (when the app is closed), **incoming webhooks** from Califorge/Typewriter, and **`.ics` calendar parsing**. Next.js on Vercel unifies UI, API routes, and Vercel Schedules in one deployment. *(Note: SvelteKit remains a clean swap if you ever strongly prefer Svelte 5.)*

### Alignment with `StudyHub` & `Califorge`
- **StudyHub Neon Conventions (`PHASE_6_SETUP.sql`):**
  - Composite primary keys `(user_id, id)` on all user tables.
  - Epoch millisecond timestamps (`created_at`, `updated_at`, `deleted_at` BIGINT) for soft deletes and clean sync semantics.
  - Row-Level Security (`own_rows` policy scoped to `user_id`).
- **Califorge Integration Reality:**
  - Califorge currently stores workouts locally in IndexedDB/localStorage with no cloud backend. In v1.5, integration is simplest via an optional authenticated `POST /api/integrations/activity` webhook triggered from Califorge when a workout finishes.

---

## 4. Neon Postgres Schema Blueprint

Every core table carries `(user_id, id)` as its composite primary key plus `created_at`, `updated_at`, and `deleted_at` (epoch ms):

1. **`user_settings`**
   - `user_id` (PK), `timezone`, `day_cutoff_hour` (default `4`), `waking_start` (`07:00`), `waking_end` (`23:00`), `eod_checkin_time` (`21:00`), `paused_until`, `sfx_enabled`, `theme`
2. **`goals`**
   - `(user_id, id)` PK, `title`, `why`, `color_token` (`sage | slate | amber`), `status` (`active | paused`), `sort_order`
3. **`habits`**
   - `(user_id, id)` PK, `goal_id` (nullable FK), `title`, `time_of_day` (`morning | afternoon | evening | anytime`), `mode` (`fixed | reschedulable | weekly_quota`), `schedule_rule_json`, `reminder_time`, `duration_minutes`, `min_rest_days`, `external_match_key`, `paused`
4. **`habit_occurrences`** *(Materialized daily instances — enables 4-state tracking, undo, rescheduling, and external auto-completion)*
   - `(user_id, id)` PK, `habit_id`, `logical_date` (`YYYY-MM-DD`), `scheduled_time`, `status` (`open | completed | skipped | missed | unconfirmed`), `rescheduled_to`, `source` (`manual | califorge | typewriter`), `external_id`, `resolved_at`
5. **`tasks`**
   - `(user_id, id)` PK, `goal_id` (nullable FK), `title`, `due_date`, `due_time`, `pinned_date`, `priority` (`normal | high`), `status` (`open | done`), `completed_at`, `source` (`manual | study_hub`), `external_id`
6. **`events`**
   - `(user_id, id)` PK, `title`, `start_at`, `end_at`, `recurrence_rule` (`none | daily | weekly`), `kind` (`event | protected_downtime`), `source` (`manual | google_ics | study_hub`), `external_id`
7. **`push_subscriptions`**
   - `(user_id, id)` PK, `endpoint`, `p256dh`, `auth`, `user_agent`
8. **`integration_tokens`**
   - `(user_id, id)` PK, `label` (`califorge | typewriter`), `token_hash`, `last_used_at`

---

## 5. Incremental Version & Phase Roadmap

Each version ships deployed on Vercel, verified on Desktop & Android, and genuinely usable before starting the next.

### Phase 0 (`v0.0`) — Design & Infrastructure Bootstrap
- **UI/Figma:** Optionally add wireframes for `Habits & Goals`, `Tasks & Upcoming`, and `Calendar` using Figma v2 tokens.
- **Code & DB:** Scaffold Next.js App Router + TypeScript + Tailwind; configure CSS variables from Figma v2 (`Geist` + `JetBrains Mono`, Light & Dark); set up PWA manifest + service worker; connect `EliasAslan/LifeHub` to Vercel + Neon Postgres + Drizzle; configure Vitest + Playwright + `axe-core`.
- **Gate:** Blank themed `Today` shell live on Vercel, installable as an Android PWA, connected to Neon.

### Phase 1 (`v0.1`) — Habit Foundation & Calm Today Shell
- **DB:** `user_settings`, `habits`, `habit_occurrences` + RLS policies.
- **Code & UI/UX:** Auth, `Today` Focus View (Desktop + Mobile), Mon–Sun week strip, Habit CRUD (`fixed` mode), 1-tap `Done / Skip / Undo`, logical day cutoff (`04:00`), collapsible `Completed today`.
- **VFX/SFX:** Checkbox fill + stroke animation, progress ring arc interpolation, Undo toast, subtle completion SFX.
- **Gate:** Usable every morning on Desktop & Android to check off daily fixed habits.

### Phase 2 (`v0.2`) — Smart Habit Engine & Android Reminders
- **DB:** Add `push_subscriptions` + `rescheduled_to` / `min_rest_days` / `paused_until`.
- **Code:** Deterministic scheduling engine (`fixed`, `reschedulable`, `weekly_quota` + rest-day checks), 4-state lifecycle (`completed | skipped | missed | unconfirmed`), 48h auto-clear off `Today`, Pause / Recovery Mode.
- **Notifications:** `NotificationProvider` abstraction + `WebPushProvider` via Vercel Schedules cron (max 1 follow-up per time-bound habit + 30-second End-of-Day check-in sheet).
- **Verification:** Vitest suite for logical-day cutoff, weekly quotas, and rest-day edge cases + real Android Web Push test.
- **Gate:** Beats HabitNow for real-life flexibility with zero guilt backlog.

### Phase 3 (`v0.3`) — Tasks, Lightweight Goals & Progress
- **DB:** `goals` + `tasks` tables.
- **Code & UI/UX:** `Tasks & Upcoming` (7–14 day view, due/overdue/pinned-to-Today), `Habits & Goals` management view, Goal linking + calm 7d/30d completion breakdown (no toxic streaks), `⌘K` quick-add command bar, edge-safe mobile swipe gestures, Android `backLayer` sheet dismissal.
- **Gate:** Replaces scattered task notes and ties daily habits/tasks to meaningful goals.

### Phase 4 (`v1.0 — MVP`) — Lean Calendar, Live Time Rail & Adaptive Suggestions
- **DB:** `events` table (`none | daily | weekly` recurrence + `protected_downtime`).
- **Code & UI/UX:** Live Time Rail (dimmed past blocks, `Now` line, free-time window calculator, protected downtime), Mobile `Focus | Timeline` switcher, `Calendar` screen (Day rail, Week agenda, Month overview), and inline adaptive scheduling suggestions (*"Missed Mon → Fits 17:15 open window, rest day met"* with `Approve / Move`).
- **Gate:** Complete self-contained daily command center. **Dogfood daily for 2–3 weeks before Phase 5.**

### Phase 5 (`v1.5`) — Ecosystem Integrations
- **Califorge & Typewriter:** `POST /api/integrations/activity` endpoint with `integration_tokens` + optional completion webhook from Califorge/Typewriter to auto-complete matching `habit_occurrences`.
- **Google Calendar:** Read-only `.ics` feed import into `events` (`source = 'google_ics'`) so real commitments drive free-time windows without manual double-entry.
- **StudyHub:** Read-only feed of upcoming `homework`, `exams`, and `lessons` (`source = 'study_hub'`).
- **Optional:** Telegram / `ntfy` adapter on `NotificationProvider`.

### Phase 6 (`v2.0`) — Weekly Review & Selective AI
- Deterministic **Weekly Review** surfacing repeatedly missed time slots, overloaded days, and stalled goals.
- Optional **AI Weekly Coach / Replanner** reading structured history only—always proposing adjustments for explicit user approval.

---

## 6. Parallel Swarm Execution Strategy

When building each phase (e.g., via `/swarm`), split work into 3 clean, non-overlapping tracks:

1. **Data & Logic Track:** Drizzle/Neon schema migrations, RLS, deterministic scheduling/quota/free-time logic, API routes, and Vitest unit tests.
2. **UI, Motion & Audio Track:** Figma-matched React components, Desktop + Android PWA responsive layouts, `vaul`/`cmdk`/spring VFX, and subtle SFX.
3. **Verification Track:** Playwright E2E flows (Desktop + Mobile viewports), `@axe-core/playwright` accessibility checks, and Vercel preview verification.
