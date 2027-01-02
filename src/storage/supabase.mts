import { newSession, type SaveResult, type Session, type SessionState, type SessionStore } from "./session.mts";

type Row = {
  id: string;
  call_id: string;
  revision: number;
  state: SessionState;
};

function toSession(row: Row): Session {
  return { id: row.id, callId: row.call_id, revision: row.revision, state: row.state };
}

// Server only. Use a Supabase service-role key in the server environment.
export class SupabaseSessionStore implements SessionStore {
  private readonly endpoint: string;
  readonly #key: string;
  private readonly fetcher: typeof fetch;

  constructor(url: string, serviceRoleKey: string, fetcher: typeof fetch = fetch) {
    if (!url || !serviceRoleKey) throw new Error("Supabase URL and service role key are required");
    this.endpoint = `${url.replace(/\/$/, "")}/rest/v1/story_sessions`;
    this.#key = serviceRoleKey;
    this.fetcher = fetcher;
  }

  private async request(method: string, query = "", body?: unknown, prefer = "return=representation"): Promise<Row[]> {
    const response = await this.fetcher(this.endpoint + query, {
      method,
      headers: {
        apikey: this.#key,
        Authorization: `Bearer ${this.#key}`,
        "Content-Type": "application/json",
        Prefer: prefer,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (!response.ok) throw new Error(`Supabase session request failed (${response.status})`);
    return await response.json() as Row[];
  }

  async create(callId: string): Promise<Session> {
    const session = newSession(callId);
    const rows = await this.request("POST", "?on_conflict=call_id", {
      id: session.id, call_id: session.callId, revision: session.revision, state: session.state,
    }, "resolution=ignore-duplicates,return=representation");
    if (rows[0]) return toSession(rows[0]);
    // A concurrent request already inserted this call. Read its current state.
    const existing = await this.request("GET", `?call_id=eq.${encodeURIComponent(callId)}&select=*`);
    if (!existing[0]) throw new Error("Supabase did not return the existing session");
    return toSession(existing[0]);
  }

  async read(id: string): Promise<Session | null> {
    const rows = await this.request("GET", `?id=eq.${encodeURIComponent(id)}&select=*`);
    return rows[0] ? toSession(rows[0]) : null;
  }

  async save(id: string, expectedRevision: number, state: SessionState): Promise<SaveResult> {
    // Filtering by revision makes the update atomic even with concurrent writers.
    const rows = await this.request("PATCH", `?id=eq.${encodeURIComponent(id)}&revision=eq.${expectedRevision}`, {
      state, revision: expectedRevision + 1,
    });
    if (rows[0]) return { kind: "saved", session: toSession(rows[0]) };
    return await this.read(id) ? { kind: "conflict" } : { kind: "missing" };
  }
}
