import { z } from "zod";
import { prayerInputSchema, type Prayer, type PrayerInput, type PrayerPassage } from "../shared/prayer";

type Row = {
  id: string; title: string; description: string; subject: string; context: string;
  groups_json: string; labels_json: string; passage_json: string | null; additional_passages_json: string;
  status: Prayer["status"]; created_at: string; updated_at: string;
  last_prayed_at: string | null; answered_at: string | null;
};
function fromRow(row: Row): Prayer {
  const passage: PrayerPassage | null = row.passage_json ? JSON.parse(row.passage_json) : null;
  const additional: PrayerPassage[] = JSON.parse(row.additional_passages_json);
  return {
    id: row.id, title: row.title, description: row.description, subject: row.subject,
    context: row.context, groups: JSON.parse(row.groups_json), labels: JSON.parse(row.labels_json),
    passage, passages: [...(passage ? [passage] : []), ...additional], status: row.status,
    createdAt: row.created_at, updatedAt: row.updated_at, lastPrayedAt: row.last_prayed_at, answeredAt: row.answered_at
  };
}
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
async function body(request: Request): Promise<unknown> {
  const content = await request.text();
  if (content.length > 30000) throw new RangeError("Request too large");
  return JSON.parse(content);
}
async function list(db: D1Database, userId: string): Promise<Prayer[]> {
  const result = await db.prepare("SELECT * FROM prayer_requests WHERE user_id = ? ORDER BY created_at DESC").bind(userId).all<Row>();
  return result.results.map(fromRow);
}
async function find(db: D1Database, userId: string, id: string): Promise<Prayer | null> {
  const row = await db.prepare("SELECT * FROM prayer_requests WHERE user_id = ? AND id = ?").bind(userId, id).first<Row>();
  return row ? fromRow(row) : null;
}
function values(input: PrayerInput, existing: PrayerPassage[] = []) {
  const primary = input.passages ? input.passages[0] ?? null : input.passage;
  const additional = input.passages ? input.passages.slice(1) : existing;
  return [input.title, input.description, input.subject, input.context, JSON.stringify(input.groups),
    JSON.stringify(input.labels), primary ? JSON.stringify(primary) : null, JSON.stringify(additional), input.status];
}
function collectionStatements(db: D1Database, userId: string, input: PrayerInput, now: string) {
  const entries = [
    ...(input.context ? [{ type: "context", name: input.context }] : []),
    ...input.groups.map((name) => ({ type: "group", name })),
    ...input.labels.map((name) => ({ type: "label", name }))
  ];
  return entries.map(({ type, name }) => db.prepare(
    "INSERT OR IGNORE INTO prayer_collections (id, user_id, type, name, created_at) VALUES (?, ?, ?, ?, ?)"
  ).bind(crypto.randomUUID(), userId, type, name, now));
}

export async function prayerApi(request: Request, db: D1Database, userId: string): Promise<Response> {
  try {
    const path = new URL(request.url).pathname;
    if (path === "/api/requests" && request.method === "GET") return json(await list(db, userId));
    if (path === "/api/requests" && request.method === "POST") {
      const input = prayerInputSchema.parse(await body(request));
      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      await db.batch([db.prepare(`INSERT INTO prayer_requests
        (id, user_id, title, description, subject, context, groups_json, labels_json, passage_json, additional_passages_json, status, created_at, updated_at, answered_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .bind(id, userId, ...values(input), now, now, input.status === "answered" ? now : null),
        ...collectionStatements(db, userId, input, now)]);
      return json(await find(db, userId, id), 201);
    }
    if (path === "/api/collections" && request.method === "GET") {
      const collections = await db.prepare("SELECT id, type, name FROM prayer_collections WHERE user_id = ? ORDER BY name COLLATE NOCASE").bind(userId).all();
      return json(collections.results);
    }
    if (path === "/api/collections" && request.method === "POST") {
      const input = z.object({ type: z.enum(["context", "group", "label"]), name: z.string().trim().min(1).max(100) }).strict().parse(await body(request));
      const result = await db.prepare("INSERT OR IGNORE INTO prayer_collections (id, user_id, type, name, created_at) VALUES (?, ?, ?, ?, ?)")
        .bind(crypto.randomUUID(), userId, input.type, input.name, new Date().toISOString()).run();
      if (!result.meta.changes) return json({ error: "Collection already exists" }, 409);
      return json({ saved: true }, 201);
    }
    const collection = /^\/api\/collections\/([0-9a-f-]{36})$/.exec(path);
    if (collection && (request.method === "PUT" || request.method === "DELETE")) {
      const item = await db.prepare("SELECT type, name FROM prayer_collections WHERE user_id = ? AND id = ?")
        .bind(userId, collection[1]).first<{ type: "context" | "group" | "label"; name: string }>();
      if (!item) return json({ error: "Not found" }, 404);
      const name = request.method === "PUT" ? z.object({ name: z.string().trim().min(1).max(100) }).strict().parse(await body(request)).name : "";
      if (name) {
        const duplicate = await db.prepare("SELECT id FROM prayer_collections WHERE user_id = ? AND type = ? AND name = ? COLLATE NOCASE AND id != ?")
          .bind(userId, item.type, name, collection[1]).first();
        if (duplicate) return json({ error: "Collection already exists" }, 409);
      }
      const changeCollection = name
        ? db.prepare("UPDATE prayer_collections SET name = ? WHERE user_id = ? AND id = ?").bind(name, userId, collection[1])
        : db.prepare("DELETE FROM prayer_collections WHERE user_id = ? AND id = ?").bind(userId, collection[1]);
      let changeRequests: D1PreparedStatement;
      if (item.type === "context") {
        changeRequests = db.prepare("UPDATE prayer_requests SET context = ? WHERE user_id = ? AND context = ? COLLATE NOCASE").bind(name, userId, item.name);
      } else {
        const column = item.type === "group" ? "groups_json" : "labels_json";
        const expression = name
          ? `SELECT json_group_array(CASE WHEN value = ? COLLATE NOCASE THEN ? ELSE value END) FROM json_each(${column})`
          : `SELECT json_group_array(value) FROM json_each(${column}) WHERE value != ? COLLATE NOCASE`;
        changeRequests = name
          ? db.prepare(`UPDATE prayer_requests SET ${column} = (${expression}) WHERE user_id = ?`).bind(item.name, name, userId)
          : db.prepare(`UPDATE prayer_requests SET ${column} = (${expression}) WHERE user_id = ?`).bind(item.name, userId);
      }
      await db.batch([changeCollection, changeRequests]);
      return json({ saved: true });
    }
    if (path === "/api/export" && request.method === "GET") {
      const prayers = await list(db, userId);
      const updates = await db.prepare("SELECT prayer_id AS prayerId, body, created_at AS createdAt FROM prayer_updates WHERE user_id = ? ORDER BY created_at").bind(userId).all();
      const events = await db.prepare("SELECT prayer_id AS prayerId, occurred_at AS occurredAt, event_type AS eventType, status, session_id AS sessionId FROM prayer_events WHERE user_id = ? ORDER BY occurred_at").bind(userId).all();
      const collections = await db.prepare("SELECT type, name, created_at AS createdAt FROM prayer_collections WHERE user_id = ? ORDER BY name").bind(userId).all();
      const sessions = await db.prepare("SELECT id, started_at AS startedAt, ended_at AS endedAt, source, local_date AS localDate FROM prayer_sessions WHERE user_id = ? ORDER BY started_at").bind(userId).all();
      const sessionItems = await db.prepare(`SELECT i.session_id AS sessionId, i.prayer_id AS prayerId, i.position, i.result, i.marked_at AS markedAt
        FROM prayer_session_items i JOIN prayer_sessions s ON s.id = i.session_id WHERE s.user_id = ? ORDER BY i.position`).bind(userId).all();
      return json({ prayers, updates: updates.results, events: events.results, collections: collections.results, sessions: sessions.results, sessionItems: sessionItems.results });
    }
    if (path === "/api/sessions" && request.method === "POST") {
      const input = z.object({
        ids: z.array(z.string().uuid()).min(1).max(50).refine((ids) => new Set(ids).size === ids.length),
        source: z.enum(["daily", "shuffle", "collection", "manual"]),
        localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable()
      }).strict().parse(await body(request));
      const eligible = new Set((await list(db, userId)).filter((p) => p.status === "active").map((p) => p.id));
      if (input.ids.some((id) => !eligible.has(id))) return json({ error: "Invalid selection" }, 400);
      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      await db.batch([
        db.prepare("INSERT INTO prayer_sessions (id, user_id, started_at, source, local_date) VALUES (?, ?, ?, ?, ?)")
          .bind(id, userId, now, input.source, input.localDate),
        ...input.ids.map((prayerId, position) => db.prepare("INSERT INTO prayer_session_items (session_id, prayer_id, position) VALUES (?, ?, ?)")
          .bind(id, prayerId, position))
      ]);
      return json({ id }, 201);
    }
    const session = /^\/api\/sessions\/([0-9a-f-]{36})(?:\/items\/([0-9a-f-]{36}))?$/.exec(path);
    if (session) {
      const [, sessionId, prayerId] = session;
      const owned = await db.prepare("SELECT ended_at AS endedAt FROM prayer_sessions WHERE id = ? AND user_id = ?")
        .bind(sessionId, userId).first<{ endedAt: string | null }>();
      if (!owned) return json({ error: "Not found" }, 404);
      if (!prayerId && request.method === "POST") {
        await db.prepare("UPDATE prayer_sessions SET ended_at = COALESCE(ended_at, ?) WHERE id = ? AND user_id = ?")
          .bind(new Date().toISOString(), sessionId, userId).run();
        return json({ saved: true });
      }
      if (prayerId && request.method === "PUT") {
        if (owned.endedAt) return json({ error: "Session has ended" }, 409);
        const input = z.object({ result: z.enum(["prayed", "skipped"]) }).strict().parse(await body(request));
        const item = await db.prepare("SELECT result FROM prayer_session_items WHERE session_id = ? AND prayer_id = ?")
          .bind(sessionId, prayerId).first<{ result: string }>();
        if (!item) return json({ error: "Not found" }, 404);
        if (item.result === "prayed" && input.result !== "prayed") return json({ error: "Already marked" }, 409);
        const now = new Date().toISOString();
        if (input.result === "prayed") {
          const results = await db.batch([
            db.prepare(`INSERT INTO prayer_events (id, prayer_id, user_id, occurred_at, session_id)
              SELECT ?, i.prayer_id, ?, ?, i.session_id FROM prayer_session_items i JOIN prayer_sessions s ON s.id = i.session_id
              WHERE s.user_id = ? AND s.ended_at IS NULL AND i.session_id = ? AND i.prayer_id = ? AND i.result != 'prayed'`)
              .bind(crypto.randomUUID(), userId, now, userId, sessionId, prayerId),
            db.prepare(`UPDATE prayer_requests SET last_prayed_at = ? WHERE user_id = ? AND id = ?
              AND EXISTS (SELECT 1 FROM prayer_session_items i JOIN prayer_sessions s ON s.id = i.session_id
                WHERE s.user_id = ? AND s.ended_at IS NULL AND i.session_id = ? AND i.prayer_id = ? AND i.result != 'prayed')`)
              .bind(now, userId, prayerId, userId, sessionId, prayerId),
            db.prepare(`UPDATE prayer_session_items SET result = 'prayed', marked_at = CASE WHEN result = 'prayed' THEN marked_at ELSE ? END
              WHERE session_id = ? AND prayer_id = ? AND EXISTS (SELECT 1 FROM prayer_sessions WHERE id = ? AND user_id = ? AND ended_at IS NULL)`)
              .bind(now, sessionId, prayerId, sessionId, userId)
          ]);
          if (!results[2].meta.changes) return json({ error: "Session has ended" }, 409);
        } else {
          const result = await db.prepare(`UPDATE prayer_session_items SET result = 'skipped', marked_at = ?
            WHERE session_id = ? AND prayer_id = ? AND result != 'prayed'
            AND EXISTS (SELECT 1 FROM prayer_sessions WHERE id = ? AND user_id = ? AND ended_at IS NULL)`)
            .bind(now, sessionId, prayerId, sessionId, userId).run();
          if (!result.meta.changes) return json({ error: "Session has ended or item already marked" }, 409);
        }
        return json({ saved: true });
      }
      return json({ error: "Method not allowed" }, 405);
    }
    const focus = /^\/api\/focus\/(\d{4}-\d{2}-\d{2})$/.exec(path);
    if (focus && request.method === "GET") {
      const row = await db.prepare("SELECT ids_json FROM prayer_daily_focus WHERE user_id = ? AND local_date = ?").bind(userId, focus[1]).first<{ ids_json: string }>();
      return json(row ? JSON.parse(row.ids_json) : null);
    }
    if (focus && request.method === "PUT") {
      const ids = z.array(z.string().uuid()).max(50).refine((v) => new Set(v).size === v.length).parse(await body(request));
      const eligible = new Set((await list(db, userId)).filter((p) => p.status === "active").map((p) => p.id));
      if (ids.some((id) => !eligible.has(id))) return json({ error: "Invalid selection" }, 400);
      await db.prepare(`INSERT INTO prayer_daily_focus (user_id, local_date, ids_json) VALUES (?, ?, ?)
        ON CONFLICT(user_id, local_date) DO UPDATE SET ids_json = excluded.ids_json`).bind(userId, focus[1], JSON.stringify(ids)).run();
      return json(ids);
    }
    const match = /^\/api\/requests\/([0-9a-f-]{36})(?:\/(updates|prayed))?$/.exec(path);
    if (!match) return json({ error: "Not found" }, 404);
    const [, id, action] = match;
    const existing = await find(db, userId, id);
    if (!existing) return json({ error: "Not found" }, 404);
    if (!action && request.method === "GET") {
      const updates = await db.prepare("SELECT id, body, created_at AS createdAt FROM prayer_updates WHERE user_id = ? AND prayer_id = ? ORDER BY created_at").bind(userId, id).all();
      const events = await db.prepare("SELECT id, occurred_at AS occurredAt, event_type AS eventType, status FROM prayer_events WHERE user_id = ? AND prayer_id = ? ORDER BY occurred_at DESC").bind(userId, id).all();
      return json({ prayer: existing, updates: updates.results, events: events.results });
    }
    if (!action && request.method === "PUT") {
      const input = prayerInputSchema.parse(await body(request));
      const now = new Date().toISOString();
      const answeredAt = input.status === "answered" ? existing.answeredAt ?? now : null;
      const additional = existing.passages.slice(existing.passage ? 1 : 0);
      if (!input.passages && additional.length + (input.passage ? 1 : 0) > 20) return json({ error: "Too many passages" }, 400);
      const statusEvent = input.status === existing.status ? [] : [
        db.prepare("INSERT INTO prayer_events (id, prayer_id, user_id, occurred_at, event_type, status) VALUES (?, ?, ?, ?, 'status_changed', ?)")
          .bind(crypto.randomUUID(), id, userId, now, input.status)
      ];
      await db.batch([db.prepare(`UPDATE prayer_requests SET title = ?, description = ?, subject = ?, context = ?, groups_json = ?,
        labels_json = ?, passage_json = ?, additional_passages_json = ?, status = ?, updated_at = ?, answered_at = ? WHERE user_id = ? AND id = ?`)
        .bind(...values(input, additional), now, answeredAt, userId, id), ...statusEvent, ...collectionStatements(db, userId, input, now)]);
      return json(await find(db, userId, id));
    }
    if (!action && request.method === "DELETE") {
      await db.prepare("DELETE FROM prayer_requests WHERE user_id = ? AND id = ?").bind(userId, id).run();
      return json({ deleted: true });
    }
    if (action === "updates" && request.method === "POST") {
      const input = z.object({ body: z.string().trim().min(1).max(5000) }).strict().parse(await body(request));
      await db.prepare("INSERT INTO prayer_updates (id, prayer_id, user_id, body, created_at) VALUES (?, ?, ?, ?, ?)")
        .bind(crypto.randomUUID(), id, userId, input.body, new Date().toISOString()).run();
      return json({ saved: true }, 201);
    }
    if (action === "prayed" && request.method === "POST") {
      const now = new Date().toISOString();
      await db.batch([
        db.prepare("INSERT INTO prayer_events (id, prayer_id, user_id, occurred_at) VALUES (?, ?, ?, ?)").bind(crypto.randomUUID(), id, userId, now),
        db.prepare("UPDATE prayer_requests SET last_prayed_at = ? WHERE user_id = ? AND id = ?").bind(now, userId, id)
      ]);
      return json({ saved: true }, 201);
    }
    return json({ error: "Method not allowed" }, 405);
  } catch (error) {
    if (error instanceof z.ZodError || error instanceof SyntaxError || error instanceof RangeError) return json({ error: "Invalid request" }, 400);
    console.error("Prayer API failed");
    return json({ error: "Prayer service unavailable" }, 500);
  }
}
