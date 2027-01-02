-- Each Twilio call must resume the same session on duplicate delivery.
-- Existing duplicate call IDs must be resolved before applying this migration.
create unique index story_sessions_call_id_unique on public.story_sessions (call_id);
