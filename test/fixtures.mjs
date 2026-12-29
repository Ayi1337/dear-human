import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { zstdCompressSync, gzipSync } from "node:zlib";
import { DatabaseSync } from "node:sqlite";
import { collect } from "../dist/collect/index.js";
import { prepareDraft } from "../dist/content/editor.js";

export const run = (home, extras = {}) =>
  collect({ year: 2026, timeZone: "Asia/Shanghai", until: Date.parse("2027-01-01T00:00:00Z"), home, ...extras });
export const review = (facts, draft) => prepareDraft(facts, draft).check;
export const get = (facts, k) => facts.highlights.find((f) => f.id === k)?.values;
export function temp(t) {
  const home = mkdtempSync(join(tmpdir(), "dear-human-test-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  return home;
}
export function file(home, name, bytes) {
  const path = join(home, name);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, bytes);
  return path;
}
export function log(home, name, rows) {
  const raw = Buffer.from(rows.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join("\r\n"));
  return file(home, name, name.endsWith(".zst") ? zstdCompressSync(raw) : name.endsWith(".gz") ? gzipSync(raw) : raw);
}
export function sqlite(home, name, fn) {
  const db = new DatabaseSync(file(home, name, ""));
  try {
    fn(db);
  } finally {
    db.close();
  }
}
export const date = "2026-09-12T18:02:03Z";
export const period = Date.parse(date) / 1000;
export function raw(tid = "a", turn = "t", s = "帮我看一下", rid = "r") {
  const msg = (type, x) => ({ timestamp: date, type, payload: x });
  const e = (type, x) => msg("event_msg", { type, ...x });
  const item = (x) => e("item_completed", { item: x });
  const u = {
    input_tokens: 100,
    cached_input_tokens: 40,
    output_tokens: 10,
    total_tokens: 110,
    reasoning_output_tokens: 2,
  };
  return [
    msg("session_meta", { id: tid, source: "cli", cwd: "/projects/CANARY" }),
    e("task_started", { turn_id: turn, started_at: period }),
    msg("response_item", { type: "message", role: "user", content: [{ type: "input_text", text: s }] }),
    e("user_message", { message: s }),
    item({ type: "UserMessage", content: [{ type: "text", text: s }] }),
    item({
      type: "CommandExecution",
      command: "CANARY hidden",
      cwd: "/projects/CANARY",
      status: "failed",
      exit_code: 1,
    }),
    item({ type: "FileChange", status: "completed", changes: { "/projects/CANARY/a.md": { type: "add" } } }),
    item({ type: "ImageView", path: "/images/CANARY.png" }),
    item({
      type: "FileChange",
      status: "completed",
      changes: [{ path: "/projects/CANARY/a.md", kind: { type: "delete" } }],
    }),
    item({ type: "ImageView", path: "/images/CANARY.png" }),
    item({
      type: "CommandExecution",
      command: "CANARY hidden",
      cwd: "/projects/CANARY",
      status: "completed",
      exit_code: 0,
    }),
    msg("token_usage_record", { thread_id: tid, turn_id: turn, response_id: rid, usage: u }),
    msg("token_usage_record", { thread_id: tid, turn_id: turn, response_id: rid, usage: u }),
    e("token_count", { info: { total_token_usage: u, last_token_usage: u } }),
    e("task_complete", { turn_id: turn, duration_ms: 60000, completed_at: period + 60 }),
  ];
}
