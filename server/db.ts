import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { env, ensureStorageDirs } from "./env";

ensureStorageDirs();
fs.mkdirSync(path.dirname(env.sqlitePath), { recursive: true });

export const db = new DatabaseSync(env.sqlitePath);

db.exec("PRAGMA journal_mode = WAL;");
db.exec("PRAGMA foreign_keys = ON;");
db.exec("PRAGMA busy_timeout = 5000;");

/** Applies the local schema idempotently. */
export function migrate() {
  const sql = fs.readFileSync(path.join(__dirname, "schema.sql"), "utf8");
  db.exec(sql);
  db.prepare("INSERT OR IGNORE INTO schema_migrations(version) VALUES (?)").run("001_init");

  // Incremental columns for databases created before the caption/style features.
  const additions: [string, string, string][] = [
    ["editing_jobs", "preset", "TEXT NOT NULL DEFAULT 'auto'"],
    ["editing_jobs", "effects_json", "TEXT NOT NULL DEFAULT '[]'"],
    ["editing_jobs", "caption_language", "TEXT NOT NULL DEFAULT 'auto'"],
    ["editing_jobs", "caption_enabled", "INTEGER NOT NULL DEFAULT 1"],
    ["editing_jobs", "caption_animation", "TEXT NOT NULL DEFAULT 'karaoke'"],
    ["editing_jobs", "detected_language", "TEXT"],
    ["editing_jobs", "transcript_json", "TEXT"],
  ];
  for (const [table, column, ddl] of additions) {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
    if (!cols.some((c) => c.name === column)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${ddl}`);
    }
  }
  db.prepare("INSERT OR IGNORE INTO schema_migrations(version) VALUES (?)").run("002_captions_styles");
}

export const nowIso = () => new Date().toISOString();

/** Asia/Kolkata calendar date (YYYY-MM-DD). Used for daily-quota resets. */
export function istDate(date: Date | string = new Date()): string {
  const d = typeof date === "string" ? new Date(date) : date;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** Start of the next Asia/Kolkata midnight, as an ISO timestamp. */
export function nextIstMidnight(from: Date = new Date()): string {
  const today = istDate(from);
  const base = new Date(`${today}T00:00:00+05:30`);
  return new Date(base.getTime() + 24 * 60 * 60 * 1000).toISOString();
}

export const newId = () => crypto.randomUUID();

type Params = Record<string, unknown> | unknown[];

function reversed(params: Params): any[] {
  return (Array.isArray(params) ? params : [params]) as any[];
}

export function get<T = any>(sql: string, params: Params = []): T | undefined {
  return db.prepare(sql).get(...reversed(params)) as T | undefined;
}

export function all<T = any>(sql: string, params: Params = []): T[] {
  return db.prepare(sql).all(...reversed(params)) as T[];
}

export function run(sql: string, params: Params = []) {
  return db.prepare(sql).run(...reversed(params));
}

export function tx<T>(fn: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (err) {
    try {
      db.exec("ROLLBACK");
    } catch {
      /* ignore */
    }
    throw err;
  }
}

export function audit(
  adminUserId: string,
  action: string,
  targetType: string,
  targetId: string | null,
  meta: Record<string, unknown> = {},
) {
  run(
    `INSERT INTO admin_audit_log (id, admin_user_id, action, target_type, target_id, meta_json)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [newId(), adminUserId, action, targetType, targetId, JSON.stringify(meta)],
  );
}

export function notify(
  userId: string,
  title: string,
  body: string,
  kind: "info" | "success" | "warning" | "error" = "info",
) {
  run(
    `INSERT INTO notifications (id, user_id, title, body, kind) VALUES (?, ?, ?, ?, ?)`,
    [newId(), userId, title, body, kind],
  );
}
