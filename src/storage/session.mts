import { randomUUID } from "node:crypto";

export type Witness = Readonly<{ name: string; role: string; observation: string }>;
export type Ending = "suspect" | "confession" | "accident";
export type StoryFacts = Readonly<{
  alibi?: string;
  witness?: Witness;
  ending?: Ending;
  performedLines: readonly string[];
}>;

export type SessionState = Readonly<{
  scene: string;
  facts: StoryFacts;
}>;

export type Session = Readonly<{
  id: string;
  callId: string;
  revision: number;
  state: SessionState;
}>;

export type SaveResult =
  | { kind: "saved"; session: Session }
  | { kind: "conflict" }
  | { kind: "missing" };

// Only confirmed story facts belong in state. Pending proposals stay in the runtime.
export interface SessionStore {
  // Repeated delivery of the same call ID resumes its existing session.
  create(callId: string): Promise<Session>;
  read(id: string): Promise<Session | null>;
  save(id: string, expectedRevision: number, state: SessionState): Promise<SaveResult>;
}

export function newSession(callId: string): Session {
  if (!callId.trim()) throw new Error("callId is required");
  return {
    id: randomUUID(), callId, revision: 0,
    state: { scene: "opening", facts: { performedLines: [] } },
  };
}

export class MemorySessionStore implements SessionStore {
  private readonly sessions = new Map<string, Session>();
  private readonly sessionIdsByCall = new Map<string, string>();

  async create(callId: string): Promise<Session> {
    const existingId = this.sessionIdsByCall.get(callId);
    if (existingId) return structuredClone(this.sessions.get(existingId)!);
    const session = newSession(callId);
    this.sessions.set(session.id, structuredClone(session));
    this.sessionIdsByCall.set(callId, session.id);
    return session;
  }

  async read(id: string): Promise<Session | null> {
    const session = this.sessions.get(id);
    return session ? structuredClone(session) : null;
  }

  async save(id: string, expectedRevision: number, state: SessionState): Promise<SaveResult> {
    const current = this.sessions.get(id);
    if (!current) return { kind: "missing" };
    if (current.revision !== expectedRevision) return { kind: "conflict" };
    const updated = { ...current, revision: current.revision + 1, state: structuredClone(state) };
    this.sessions.set(id, updated);
    return { kind: "saved", session: structuredClone(updated) };
  }
}
