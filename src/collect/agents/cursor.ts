import { statSync } from "node:fs";
import { basename, dirname, join, sep } from "node:path";
import { readDB, select, stamp, text, uint, type Row } from "../io.js";
import { Agent, fileSession, nameOf, object, parse, Paths, rows, timeOf, toolCount, usage } from "./base.js";
import { cursorCsv } from "./cursor-csv.js";

function tracking(a: Agent, path: string, seen: Set<string>) {
  readDB(path, a.stats, (db) => {
    const commits = select(db, "scored_commits", ["commitHash", "commitDate", "tabLinesAdded", "composerLinesAdded"]);
    if (!commits) return;
    for (const r of commits.iterate()) {
      const time = stamp(r.commitDate),
        key = text(r.commitHash);
      const tab = uint(r.tabLinesAdded),
        composer = uint(r.composerLinesAdded);
      if (!key || seen.has(key) || !a.period.has(time) || !(tab + composer)) continue;
      seen.add(key);
      const date = a.period.day(time);
      const list = (a.contributions ??= []);
      let day = list.find((r) => r.date === date);
      if (!day) {
        day = { date, tabLines: 0, composerLines: 0, commits: 0 };
        list.push(day);
      }
      day.commits++;
      day.tabLines += tab;
      day.composerLines += composer;
      a.record({ time, session: "" });
    }
  });
}

export async function cursor(a: Agent, paths: Paths, csv?: string) {
  const roots = [paths.root("CURSOR_AGENT_HOME", ".cursor"), join(paths.config, "cursor")];
  const exports = csv ? [csv] : a.paths(roots, 0, /^usage-events(?:[-_].+)?\.csv$/i);
  const billed = await cursorCsv(a, exports);
  const commits = new Set<string>(),
    transcripts = new Set<string>();
  const meta = new Map<string, number>();
  for (const dir of roots) tracking(a, join(dir, "ai-tracking/ai-code-tracking.db"), commits);
  a.contributions?.sort((x, y) => x.date.localeCompare(y.date));

  function bubble(session: string, id: string, r: Row, fallback: number) {
    const role = r.type === 1 ? "user" : r.type === 2 ? "assistant" : r.role;
    if (!["user", "assistant"].includes(role)) return false;
    const at = timeOf(r),
      time = at || fallback;
    if (!time) return false;
    const m = r.message ?? r;
    const assistant = role === "assistant";
    const u =
      assistant && a.period.has(time) && !billed.has(a.period.day(time))
        ? usage(a, r.usage ?? m.usage ?? r.tokenUsage)
        : undefined;
    const model = nameOf(r.modelInfo?.modelName ?? r.model ?? m.model);
    a.record({
      session,
      id: "msg:" + id,
      time,
      approximate: !at,
      user: +!assistant,
      assistant: +assistant,
      tools: assistant ? Math.max(Number(!!r.toolFormerData), toolCount(m)) : 0,
      usage: u,
      model,
    });
    return true;
  }
  const stores = a.paths(
    roots.map((r) => join(r, "chats")),
    2,
    /^store\.db$/,
  );
  for (const path of stores)
    readDB(path, a.stats, (db) => {
      const q = db.prepare("SELECT value FROM meta WHERE key='0' LIMIT 1").get();
      if (!q) return;
      const val = q.value instanceof Uint8Array ? Buffer.from(q.value).toString() : text(q.value);
      const x = parse(/^[a-f\d]+$/i.test(val) ? Buffer.from(val, "hex") : val);
      if (x) meta.set(basename(dirname(path)), stamp(x.createdAt));
    });
  for (const path of a.paths(
    roots.map((r) => join(r, "projects")),
    5,
    /\.jsonl(?:\.gz)?$/,
  )) {
    if (!path.split(sep).includes("agent-transcripts")) continue;
    const session = fileSession(path);
    let time = meta.get(session);
    if (!time)
      try {
        time = statSync(path).mtimeMs;
      } catch {
        a.stats.issue("unreadableFiles");
        continue;
      }
    await a.lines(path, (r, i) => {
      if (bubble(session, text(r.id ?? r.message?.id) || String(i), r, time!)) transcripts.add(session);
    });
  }
  const headers = new Map<string, { time: number; inline: Row[] }>();
  const found = new Set<string>(transcripts);
  for (const base of paths.appDirs)
    for (const app of ["Cursor", "Cursor - Nightly"]) {
      const path = join(base, app, "User/globalStorage/state.vscdb");
      readDB(path, a.stats, (db) => {
        if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='cursorDiskKV'").get()) return;
        const q = db.prepare("SELECT key,value FROM cursorDiskKV WHERE key GLOB 'composerData:*'");
        for (const row of q.iterate()) {
          const id = text(row.key).slice("composerData:".length);
          if (!id || found.has(id)) continue;
          const r = parse(row.value);
          if (!r) {
            a.stats.issue("invalidJson");
            continue;
          }
          const inline = Array.isArray(r.conversation)
            ? rows(r.conversation)
            : object(r.conversationMap)
              ? rows(Object.values(r.conversationMap))
              : [];
          headers.set(id, { time: timeOf(r), inline });
        }
        for (const row of db.prepare("SELECT key,value FROM cursorDiskKV WHERE key GLOB 'bubbleId:*:*'").iterate()) {
          const [, session, id] = text(row.key).split(":");
          if (!session || !id || transcripts.has(session)) continue;
          const r = parse(row.value);
          if (r && bubble(session, id, r, headers.get(session)?.time ?? 0)) found.add(session);
        }
      });
    }
  for (const [session, h] of headers) {
    if (found.has(session)) continue;
    for (const [i, r] of h.inline.entries()) {
      if (bubble(session, text(r.bubbleId ?? r.id) || String(i), r, h.time)) found.add(session);
    }
  }
  for (const id of new Set([...meta.keys(), ...headers.keys()])) if (!found.has(id)) a.metadata++;
}
