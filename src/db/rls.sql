-- =====================================================================
-- Life Hub — Row-Level Security (Aligned with StudyHub Neon conventions)
-- Run after applying Drizzle migrations (`npm run db:push`).
-- =====================================================================

ALTER TABLE user_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE habits ENABLE ROW LEVEL SECURITY;
ALTER TABLE habit_occurrences ENABLE ROW LEVEL SECURITY;
ALTER TABLE tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE events ENABLE ROW LEVEL SECURITY;
ALTER TABLE push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE integration_tokens ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'user_settings',
    'goals',
    'habits',
    'habit_occurrences',
    'tasks',
    'events',
    'push_subscriptions',
    'integration_tokens'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS own_rows ON %I;', tbl);
    EXECUTE format(
      'CREATE POLICY own_rows ON %I FOR ALL USING (user_id = current_setting(''app.user_id'', true)) WITH CHECK (user_id = current_setting(''app.user_id'', true));',
      tbl
    );
  END LOOP;
END $$;
