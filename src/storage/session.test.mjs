import test from "node:test";
import assert from "node:assert/strict";
import { MemorySessionStore } from "./session.mts";
import { SupabaseSessionStore } from "./supabase.mts";

const state = {
  scene: "witness",
  facts: {
    alibi: "I was in the garden.",
    witness: { name: "Bea", role: "kitchen maid", observation: "Brought tea" },
    performedLines: ["I was in the garden."],
  },
};

// Simulates the PostgREST operations used by the adapter, with a shared database.
function fakePostgrest() {
  const rows = new Map();
  return async (url, options) => {
    assert.equal(options.headers.apikey, "test-key");
    const query = new URL(url).searchParams;
    const id = query.get("id")?.slice(3);
    const body = options.body ? JSON.parse(options.body) : null;
    let result = [];
    if (options.method === "POST") {
      rows.set(body.id, body);
      result = [body];
    } else if (options.method === "GET") {
      result = rows.has(id) ? [rows.get(id)] : [];
    } else if (options.method === "PATCH") {
      const row = rows.get(id);
      if (row && row.revision === Number(query.get("revision")?.slice(3))) {
        const updated = { ...row, ...body };
        rows.set(id, updated);
        result = [updated];
      }
    } else {
      throw new Error("Unexpected method");
    }
    return Response.json(result);
  };
}

for (const [name, makeStore] of [
  ["memory", () => new MemorySessionStore()],
  ["supabase adapter", () => new SupabaseSessionStore("https://example.test", "test-key", fakePostgrest())],
]) {
  test(`${name} isolates sessions and rejects competing saves`, async () => {
    const store = makeStore();
    const first = await store.create("call-a");
    const second = await store.create("call-b");
    assert.notEqual(first.id, second.id);
    const results = await Promise.all([
      store.save(first.id, 0, state),
      store.save(first.id, 0, { scene: "alibi", facts: { performedLines: [] } }),
    ]);
    assert.deepEqual(results.map(result => result.kind).sort(), ["conflict", "saved"]);
    assert.equal((await store.read(first.id)).revision, 1);
    assert.equal((await store.read(second.id)).revision, 0);
    assert.deepEqual(await store.save("00000000-0000-0000-0000-000000000000", 0, state), { kind: "missing" });
  });
}

test("a new adapter reads persisted state from the same database", async () => {
  const database = fakePostgrest();
  const firstProcess = new SupabaseSessionStore("https://example.test", "test-key", database);
  const session = await firstProcess.create("call-a");
  await firstProcess.save(session.id, 0, state);
  const restartedProcess = new SupabaseSessionStore("https://example.test", "test-key", database);
  assert.deepEqual((await restartedProcess.read(session.id)).state, state);
});

test("memory store does not expose mutable stored objects", async () => {
  const store = new MemorySessionStore();
  const session = await store.create("call-a");
  const input = structuredClone(state);
  await store.save(session.id, 0, input);
  input.facts.alibi = "changed";
  const loaded = await store.read(session.id);
  assert.equal(loaded.state.facts.alibi, state.facts.alibi);
  loaded.state.facts.alibi = "changed again";
  assert.equal((await store.read(session.id)).state.facts.alibi, state.facts.alibi);
});

test("Supabase errors propagate without exposing credentials", async () => {
  const store = new SupabaseSessionStore("https://example.test", "secret", async () => new Response("secret", { status: 503 }));
  await assert.rejects(store.create("call-a"), /Supabase session request failed \(503\)/);
});
