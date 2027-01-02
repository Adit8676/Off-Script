# Session storage

The server imports `SessionStore` and `MemorySessionStore` from `session.mts`, or `SupabaseSessionStore` from `supabase.mts`. The runtime owns pending proposals and passes confirmed state to `save`. A save returns `saved`, `conflict`, or `missing`. On conflict, reload and decide whether the turn is still current before retrying.

Run the local checks with Node 24 from the repository root.

```powershell
node --test src/storage/session.test.mjs
```

Apply `supabase/migrations/202612290001_story_sessions.sql` in the Supabase SQL editor or through your Supabase migration workflow. Supply the project URL and service role key from server environment variables when constructing `SupabaseSessionStore`. Keep the key on the server and out of Git.

The local tests use a simulated PostgREST endpoint. To verify a real project, create a synthetic session, save its state, restart the server and read the same session ID using a new adapter. Check that a save with the old revision returns `conflict`.

Apply `supabase/migrations/202701010001_unique_story_call.sql` after the initial migration. It enforces one session per call ID. Check for existing duplicate call IDs before applying it. The index creation fails if duplicates exist. `create(callId)` returns the existing session on repeated delivery, including its latest saved revision.
