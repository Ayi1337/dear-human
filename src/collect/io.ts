import { createHash } from "node:crypto";
import {
  closeSync,
  createReadStream,
  existsSync,
  openSync,
  readSync,
  readdirSync,
  realpathSync,
  statSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { DatabaseSync, type StatementSync } from "node:sqlite";
import { pipeline } from "node:stream/promises";
import { createGunzip, createZstdDecompress, gzipSync, gunzipSync } from "node:zlib";
import { privateDir } from "../files.js";
import type { Coverage, Source } from "../types.js";

export type Row = Record<string, any>;
export const hash = (s: string) => createHash("sha256").update(s).digest("base64url").slice(0, 24);
export const text = (s: unknown): string => (typeof s === "string" ? s : "");
export const uint = (x: unknown) => (typeof x === "number" && Number.isSafeInteger(x) && x >= 0 ? x : 0);
export function stamp(x: unknown): number {
  if (typeof x === "number") return Number.isFinite(x) ? Math.round(x < 1e11 ? x * 1000 : x) : 0;
  if (typeof x !== "string") return 0;
  return /^\d+$/.test(x) ? stamp(Number(x)) : Date.parse(x) || 0;
}
export class Period {
  private fmt: Intl.DateTimeFormat;
  private last = -1;
  private label = "";
  private hourValue = 0;
  private minuteValue = 0;
  constructor(
    readonly year: number,
    readonly zone: string,
    readonly until: number,
  ) {
    this.fmt = new Intl.DateTimeFormat("en-CA", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: zone,
      hourCycle: "h23",
    });
  }
  private parts(time: number) {
    const m = Math.floor(time / 60000);
    if (this.last !== m) {
      const x = Object.fromEntries(this.fmt.formatToParts(time).map((p) => [p.type, p.value]));
      this.label = x.year + "-" + x.month + "-" + x.day;
      this.hourValue = Number(x.hour);
      this.minuteValue = this.hourValue * 60 + Number(x.minute);
      this.last = m;
    }
  }
  day(time: number) {
    this.parts(time);
    return this.label;
  }
  hour(time: number) {
    this.parts(time);
    return this.hourValue;
  }
  minute(time: number) {
    this.parts(time);
    return this.minuteValue;
  }
  has(time: number) {
    return time > 0 && time < this.until && time < 8.64e15 && this.day(time).startsWith(this.year + "-");
  }
  includesDay(day: string) {
    if (typeof day !== "string" || !/^\d{4}-\d\d-\d\d$/.test(day) || !day.startsWith(this.year + "-")) return false;
    const t = Date.parse(day + "T00:00:00Z");
    return Number.isFinite(t) && new Date(t).toISOString().startsWith(day) && day <= this.day(this.until - 1);
  }
}
export class Stats {
  files = 0;
  rows = 0;
  days = new Set<string>();
  issues: Record<string, number> = {};
  constructor(readonly source: Source) {}
  issue(key: string, n = 1) {
    if (n) this.issues[key] = (this.issues[key] ?? 0) + n;
  }
  add(day: string, n = 1) {
    this.rows += n;
    this.days.add(day);
  }
  result(): Coverage {
    const a = [...this.days].sort();
    return {
      source: this.source,
      files: this.files,
      rows: this.rows,
      days: a.length,
      firstDay: a.at(0) ?? null,
      lastDay: a.at(-1) ?? null,
      issues: this.issues,
    };
  }
}
export function find(root: string, depth: number, pattern: RegExp, stats: Stats): string[] {
  if (!existsSync(root)) return [];
  const files: string[] = [];
  function walk(dir: string, left: number) {
    try {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        if (e.isFile() && pattern.test(e.name)) files.push(join(dir, e.name));
        else if (left > 0 && e.isDirectory()) walk(join(dir, e.name), left - 1);
      }
    } catch {
      stats.issue("unreadableDirectory");
    }
  }
  walk(root, depth);
  return files.sort();
}
export function latest(root: string, name: string, stats: Stats) {
  return find(root, 0, new RegExp("^" + name + "_[0-9]+[.]sqlite$"), stats).sort((a, b) =>
    basename(b).localeCompare(basename(a), "en", { numeric: true }),
  )[0];
}
function databasePath(path: string) {
  // 已关闭的 WAL 库不能在只读目录创建 -shm。活跃库保留 SQLite 的锁和 WAL 行为。
  if (["-wal", "-shm", "-journal"].some((suffix) => existsSync(path + suffix))) return path;
  const fd = openSync(path, "r");
  try {
    const header = Buffer.alloc(20);
    if (readSync(fd, header, 0, 20, 0) === 20 && header[18] === 2 && header[19] === 2)
      return pathToFileURL(path).href + "?mode=ro&immutable=1";
  } finally {
    closeSync(fd);
  }
  return path;
}
export function readDB(path: string | undefined, stats: Stats, read: (db: DatabaseSync) => void) {
  if (!path || !existsSync(path)) return;
  let db;
  try {
    if (!statSync(path).isFile()) return stats.issue("unavailableDatabase");
    db = new DatabaseSync(databasePath(path), { readOnly: true });
    db.exec("PRAGMA query_only=ON; PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=1500; BEGIN");
    stats.files++;
    read(db);
  } catch {
    stats.issue("unavailableDatabase");
  } finally {
    db?.close();
  }
}
export function select(db: DatabaseSync, table: string, cols: string[]) {
  const actual = new Set(
    db
      .prepare("PRAGMA table_info(" + table + ")")
      .all()
      .map((x) => x.name),
  );
  if (!actual.size) return null;
  return db.prepare("SELECT " + cols.map((c) => (actual.has(c) ? c : "NULL AS " + c)).join(",") + " FROM " + table);
}

const limit = 16 * 1024 * 1024;
export async function jsonLines(
  path: string,
  stats: Stats,
  onRow: (row: Row) => void,
  wants?: (prefix: string, bytes: number) => boolean,
) {
  const stream = createReadStream(path, { highWaterMark: 256 * 1024 });
  async function read(chunks: AsyncIterable<Buffer>) {
    let bytes = 0,
      parts: Buffer[] = [];
    for await (const chunk of chunks) {
      let i = 0;
      while (i < chunk.length) {
        const nl = chunk.indexOf(10, i),
          part = chunk.subarray(i, nl < 0 ? undefined : nl);
        bytes += part.length;
        if (bytes <= limit) parts.push(part);
        if (nl < 0) break;
        emit();
        i = nl + 1;
      }
    }
    if (bytes) emit();
    function emit() {
      const n = bytes;
      bytes = 0;
      const list = parts;
      parts = [];
      if (n > limit) {
        const head = list[0]?.toString("utf8", 0, 220) ?? "";
        if (!wants || !/"type"\s*:\s*"(?:function_call_output|custom_tool_call_output)"/.test(head))
          stats.issue("oversizedLines");
        return;
      }
      if (!n) return;
      if (
        wants &&
        !wants((list[0].length >= 220 ? list[0] : Buffer.concat(list, Math.min(n, 220))).toString("utf8", 0, 220), n)
      )
        return;
      let row;
      try {
        row = JSON.parse((list.length === 1 ? list[0] : Buffer.concat(list, n)).toString("utf8"));
      } catch {
        stats.issue("invalidLines");
        return;
      }
      if (row && typeof row === "object" && !Array.isArray(row)) onRow(row);
      else stats.issue("invalidLines");
    }
  }
  if (/\.zst(?:d)?$/.test(path)) await pipeline(stream, createZstdDecompress({ chunkSize: 256 * 1024 }), read);
  else if (path.endsWith(".gz")) await pipeline(stream, createGunzip(), read);
  else await pipeline(stream, read);
}

// 缓存只存脱敏摘要，原文、命令和路径不落库。
export class Cache {
  private readonly sql?: { db: DatabaseSync; read: StatementSync; write: StatementSync };
  hits = 0;
  constructor(path?: string, progress?: (message: string) => void) {
    if (!path) return;
    let db;
    try {
      privateDir(dirname(path));
      db = new DatabaseSync(path);
      db.exec(
        "PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS cache(id TEXT PRIMARY KEY, stamp TEXT, payload BLOB)",
      );
      this.sql = {
        db,
        read: db.prepare("SELECT payload FROM cache WHERE id=? AND stamp=?"),
        write: db.prepare("INSERT OR REPLACE INTO cache(id,stamp,payload) VALUES(?,?,?)"),
      };
    } catch {
      db?.close();
      progress?.("Codex 缓存不可用，本次直接读取日志。");
    }
  }
  close() {
    this.sql?.db.close();
  }
  async file<T>(
    path: string,
    version: string,
    stats: Stats,
    parse: (local: Stats) => Promise<T>,
  ): Promise<T | undefined> {
    stats.files++;
    const local = new Stats(stats.source);
    const fingerprint = () => {
      const s = statSync(path, { bigint: true });
      return [s.ino, s.size, s.mtimeNs, s.ctimeNs].join(".");
    };
    let entry;
    if (this.sql) {
      try {
        entry = { id: hash(version + "\0" + realpathSync(path)), stamp: fingerprint() };
        const hit = this.sql.read.get(entry.id, entry.stamp);
        if (hit) {
          const { data, issues } = JSON.parse(gunzipSync(hit.payload as Uint8Array).toString());
          for (const [k, n] of Object.entries(issues)) stats.issue(k, Number(n));
          this.hits++;
          return data;
        }
      } catch {
        stats.issue("cacheRead");
      }
    }
    let data: T;
    try {
      data = await parse(local);
    } catch (e) {
      if (e instanceof TypeError || e instanceof ReferenceError) throw e;
      stats.issue("unreadableFiles");
      return;
    }
    for (const [k, n] of Object.entries(local.issues)) stats.issue(k, n);
    try {
      if (this.sql && entry && entry.stamp === fingerprint()) {
        this.sql.write.run(
          entry.id,
          entry.stamp,
          gzipSync(JSON.stringify({ data, issues: local.issues }), { level: 1 }),
        );
      }
    } catch {
      stats.issue("cacheWrite");
    }
    return data;
  }
}
