import { readFileSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import { dailyFocus, type Prayer } from "../src/shared/prayer";
import { prayerApi } from "../src/worker/prayer";

const blank = { title: "Test", description: "", subject: "", context: "", groups: [], labels: [], passage: null, status: "active" } as const;
function prayer(id: string, context: string, status: Prayer["status"] = "active"): Prayer {
  return { ...blank, groups: [], labels: [], passages: [], id, context, status, createdAt: "2026-01-01", updatedAt: "2026-01-01", lastPrayedAt: null, answeredAt: null };
}
describe("daily focus", () => {
  it("is deterministic, diverse, active-only and does not change inputs", () => {
    const data = [prayer("a", "Family"), prayer("b", "Family"), prayer("c", "Work"), prayer("d", "World", "paused")];
    const before = structuredClone(data);
    const selected = dailyFocus(data, "2026-10-25", 2);
    expect(dailyFocus(data, "2026-10-25", 2)).toEqual(selected);
    expect(new Set(selected.map((id) => data.find((p) => p.id === id)?.context)).size).toBe(2);
    expect(selected).not.toContain("d");
    expect(data).toEqual(before);
  });
  it("ranks never-prayed requests first", () => {
    const a = prayer("a", "");
    const b = { ...prayer("b", ""), lastPrayedAt: "2026-01-01" };
    expect(dailyFocus([b, a], "2026-03-29", 1)).toEqual(["a"]);
  });
});

function database(): D1Database {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(new URL("../migrations/0001_prayer.sql", import.meta.url), "utf8"));
  db.exec(readFileSync(new URL("../migrations/0002_collections.sql", import.meta.url), "utf8"));
  db.exec(readFileSync(new URL("../migrations/0003_status_history.sql", import.meta.url), "utf8"));
  db.exec(readFileSync(new URL("../migrations/0004_additional_passages.sql", import.meta.url), "utf8"));
  db.exec(readFileSync(new URL("../migrations/0005_sessions.sql", import.meta.url), "utf8"));
  function prepare(sql: string) {
    let args: SQLInputValue[] = [];
    return {
      bind(...values: SQLInputValue[]) { args = values; return this; },
      async first<T>() { return (db.prepare(sql).get(...args) ?? null) as T | null; },
      async all<T>() { return { results: db.prepare(sql).all(...args) as T[] }; },
      async run() { const result = db.prepare(sql).run(...args); return { meta: { changes: Number(result.changes) } }; }
    };
  }
  return {
    prepare,
    async batch(statements: ReturnType<typeof prepare>[]) {
      db.exec("BEGIN");
      try {
        const results = [];
        for (const statement of statements) results.push(await statement.run());
        db.exec("COMMIT");
        return results;
      } catch (error) { db.exec("ROLLBACK"); throw error; }
    }
  } as unknown as D1Database;
}

describe("private prayer API", () => {
  let db: D1Database;
  beforeEach(() => { db = database(); });
  const request = (path: string, method = "GET", data?: unknown) => new Request(`https://prayer.imantas.de/api${path}`, {
    method, body: data === undefined ? undefined : JSON.stringify(data), headers: { "Content-Type": "application/json" }
  });
  it("scopes reads, edits, history, focus and deletion to the authenticated user", async () => {
    const created = await prayerApi(request("/requests", "POST", blank), db, "alice");
    expect(created.status).toBe(201);
    expect(created.headers.get("cache-control")).toBe("no-store");
    const p = await created.json() as Prayer;
    for (const [path, method, data] of [
      [`/requests/${p.id}`, "GET", undefined], [`/requests/${p.id}`, "DELETE", undefined],
      [`/requests/${p.id}`, "PUT", blank], [`/requests/${p.id}/updates`, "POST", { body: "secret" }],
      [`/requests/${p.id}/prayed`, "POST", undefined]
    ] as const) expect((await prayerApi(request(path, method, data), db, "bob")).status).toBe(404);
    expect(await (await prayerApi(request("/requests"), db, "bob")).json()).toEqual([]);
    expect((await prayerApi(request("/focus/2026-10-25", "PUT", [p.id]), db, "bob")).status).toBe(400);
    expect((await prayerApi(request("/requests", "POST", { ...blank, userId: "alice" }), db, "bob")).status).toBe(400);
    await prayerApi(request(`/requests/${p.id}/updates`, "POST", { body: "private update" }), db, "alice");
    await prayerApi(request(`/requests/${p.id}/prayed`, "POST"), db, "alice");
    const detail = await (await prayerApi(request(`/requests/${p.id}`), db, "alice")).json() as { updates: unknown[]; events: unknown[]; prayer: Prayer };
    expect(detail.updates).toHaveLength(1);
    expect(detail.events).toHaveLength(1);
    expect(detail.prayer.status).toBe("active");
    expect(detail.prayer.lastPrayedAt).not.toBeNull();
    expect((await prayerApi(request(`/requests/${p.id}`, "DELETE"), db, "alice")).status).toBe(200);
    const exported = await (await prayerApi(request("/export"), db, "alice")).json();
    expect(exported).toEqual({ prayers: [], updates: [], events: [], collections: [], sessions: [], sessionItems: [] });
  });
  it("persists selection without recording a prayer event", async () => {
    const response = await prayerApi(request("/requests", "POST", blank), db, "alice");
    const p = await response.json() as Prayer;
    await prayerApi(request("/focus/2026-03-29", "PUT", [p.id]), db, "alice");
    expect(await (await prayerApi(request("/focus/2026-03-29"), db, "alice")).json()).toEqual([p.id]);
    const detail = await (await prayerApi(request(`/requests/${p.id}`), db, "alice")).json() as { events: unknown[] };
    expect(detail.events).toEqual([]);
  });
  it("preserves multiple Scripture references across new and legacy edits", async () => {
    const first = { bookId: "JHN", chapter: 3, startVerse: 16 };
    const second = { bookId: "PSA", chapter: 23 };
    const created = await prayerApi(request("/requests", "POST", { ...blank, passage: first }), db, "alice");
    const p = await created.json() as Prayer;
    expect(p.passages).toEqual([first]);
    const updated = await prayerApi(request(`/requests/${p.id}`, "PUT", { ...blank, passage: first, passages: [first, second] }), db, "alice");
    expect((await updated.json() as Prayer).passages).toEqual([first, second]);
    const legacy = await prayerApi(request(`/requests/${p.id}`, "PUT", { ...blank, title: "Legacy edit", passage: first }), db, "alice");
    expect((await legacy.json() as Prayer).passages).toEqual([first, second]);
    const exported = await (await prayerApi(request("/export"), db, "alice")).json() as { prayers: Prayer[] };
    expect(exported.prayers[0].passages).toEqual([first, second]);
    const removed = await prayerApi(request(`/requests/${p.id}`, "PUT", { ...blank, passage: null, passages: [] }), db, "alice");
    expect((await removed.json() as Prayer).passages).toEqual([]);
  });
  it("records session results privately and only records explicit prayer once", async () => {
    const response = await prayerApi(request("/requests", "POST", blank), db, "alice");
    const prayer = await response.json() as Prayer;
    expect((await prayerApi(request("/sessions", "POST", { ids: [prayer.id], source: "daily", localDate: "2026-03-29" }), db, "bob")).status).toBe(400);
    const created = await prayerApi(request("/sessions", "POST", { ids: [prayer.id], source: "daily", localDate: "2026-03-29" }), db, "alice");
    const session = await created.json() as { id: string };
    const itemPath = `/sessions/${session.id}/items/${prayer.id}`;
    expect((await prayerApi(request(itemPath, "PUT", { result: "prayed" }), db, "bob")).status).toBe(404);
    expect((await prayerApi(request(itemPath, "PUT", { result: "skipped" }), db, "alice")).status).toBe(200);
    let detail = await (await prayerApi(request(`/requests/${prayer.id}`), db, "alice")).json() as { events: unknown[] };
    expect(detail.events).toHaveLength(0);
    expect((await prayerApi(request(itemPath, "PUT", { result: "prayed" }), db, "alice")).status).toBe(200);
    expect((await prayerApi(request(itemPath, "PUT", { result: "prayed" }), db, "alice")).status).toBe(200);
    expect((await prayerApi(request(itemPath, "PUT", { result: "skipped" }), db, "alice")).status).toBe(409);
    detail = await (await prayerApi(request(`/requests/${prayer.id}`), db, "alice")).json() as { events: unknown[] };
    expect(detail.events).toHaveLength(1);
    expect((await prayerApi(request(`/sessions/${session.id}`, "POST"), db, "alice")).status).toBe(200);
    expect((await prayerApi(request(itemPath, "PUT", { result: "prayed" }), db, "alice")).status).toBe(409);
    const exported = await (await prayerApi(request("/export"), db, "alice")).json() as { sessionItems: { result: string }[]; sessions: { endedAt: string | null }[] };
    expect(exported.sessionItems[0].result).toBe("prayed");
    expect(exported.sessions[0].endedAt).not.toBeNull();
    const otherExport = await (await prayerApi(request("/export"), db, "bob")).json() as { sessions: unknown[]; sessionItems: unknown[] };
    expect(otherExport.sessions).toEqual([]);
    expect(otherExport.sessionItems).toEqual([]);
  });
  it("keeps answered prayers searchable and allows reopening", async () => {
    const response = await prayerApi(request("/requests", "POST", blank), db, "alice");
    const p = await response.json() as Prayer;
    const answered = await (await prayerApi(request(`/requests/${p.id}`, "PUT", { ...blank, status: "answered" }), db, "alice")).json() as Prayer;
    expect(answered.answeredAt).not.toBeNull();
    expect(dailyFocus([answered], "2026-03-29")).toEqual([]);
    expect(await (await prayerApi(request("/requests"), db, "alice")).json()).toHaveLength(1);
    const reopened = await (await prayerApi(request(`/requests/${p.id}`, "PUT", blank), db, "alice")).json() as Prayer;
    expect(reopened.status).toBe("active");
    expect(reopened.answeredAt).toBeNull();
    const detail = await (await prayerApi(request(`/requests/${p.id}`), db, "alice")).json() as { events: { eventType: string; status: string }[] };
    expect(detail.events.map((event) => [event.eventType, event.status])).toEqual(expect.arrayContaining([["status_changed", "answered"], ["status_changed", "active"]]));
    expect(detail.events).toHaveLength(2);
  });
  it("renames and deletes owned collections without deleting prayers", async () => {
    const response = await prayerApi(request("/requests", "POST", { ...blank, context: "Family", groups: ["Friends"], labels: ["Hope"] }), db, "alice");
    const p = await response.json() as Prayer;
    const collections = await (await prayerApi(request("/collections"), db, "alice")).json() as { id: string; type: string }[];
    expect(collections).toHaveLength(3);
    const group = collections.find((c) => c.type === "group")!;
    const context = collections.find((c) => c.type === "context")!;
    expect((await prayerApi(request(`/collections/${group.id}`, "DELETE"), db, "bob")).status).toBe(404);
    expect((await prayerApi(request(`/collections/${context.id}`, "PUT", { name: "Home" }), db, "alice")).status).toBe(200);
    expect((await prayerApi(request(`/collections/${group.id}`, "DELETE"), db, "alice")).status).toBe(200);
    const detail = await (await prayerApi(request(`/requests/${p.id}`), db, "alice")).json() as { prayer: Prayer };
    expect(detail.prayer.context).toBe("Home");
    expect(detail.prayer.groups).toEqual([]);
    expect(detail.prayer.labels).toEqual(["Hope"]);
  });
});
