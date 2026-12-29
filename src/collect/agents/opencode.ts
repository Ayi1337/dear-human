import { basename, dirname, join } from "node:path";
import { readDB, select, stamp, text, type Row } from "../io.js";
import { Agent, nameOf, object, parse, Paths, rows, timeOf, usage } from "./base.js";

export async function opencode(a: Agent, paths: Paths) {
  const name = a.source;
  const roots = [join(paths.data, name)];
  if (name === "opencode" && paths.env.OPENCODE_DATA_DIR) roots.unshift(paths.root("OPENCODE_DATA_DIR", ""));
  const sessions = new Map<string, Row>();
  const measured = new Set<string>();
  const times = new Map<string, number>();
  function tool(session: string, r: Row, time: number, fallback: string) {
    if (r.type !== "tool" || !session) return;
    const key = text(r.callID) || text(r.call_id) || text(r.id) || fallback;
    if (key) a.record({ session, id: "tool:" + key, time: stamp(r.time?.start ?? r.time?.created) || time, tools: 1 });
  }
  function message(m: Row, session: string, id: string, role: string, at = 0) {
    if (!session || !["user", "assistant"].includes(role)) return;
    const time = stamp(m.time?.created ?? m.time?.completed) || timeOf(m) || at;
    if (id) times.set(id, time);
    const assistant = role === "assistant";
    const u = assistant ? usage(a, m.tokens ?? m.usage, { cost: m.cost, reasoningExtra: true }) : undefined;
    if (u) measured.add(session);
    a.record({
      session,
      id: id ? "msg:" + id : undefined,
      time,
      user: +!assistant,
      assistant: +assistant,
      model: m.modelID ?? nameOf(m.model),
      usage: u,
    });
    if (assistant) for (const [i, r] of rows(m.content ?? m.parts).entries()) tool(session, r, time, id + "." + i);
  }
  const files = a.paths(roots, 0, /^(?:opencode|kilo)(?:-[a-z0-9_-]+)?\.db$/);
  const custom = paths.env.OPENCODE_DB;
  if (name === "opencode" && custom && custom !== ":memory:" && !files.includes(custom)) files.unshift(custom);
  for (const path of files)
    readDB(path, a.stats, (db) => {
      let supported = false;
      for (const table of ["session_message", "message"]) {
        const q = select(db, table, ["id", "session_id", "type", "time_created", "data"]);
        if (!q) continue;
        supported = true;
        for (const r of q.iterate()) {
          if (r.type && !["user", "assistant"].includes(text(r.type))) continue;
          const m = parse(r.data);
          if (!m) {
            a.stats.issue("invalidJson");
            continue;
          }
          message(
            m,
            text(r.session_id) || text(m.sessionID ?? m.sessionId),
            text(r.id) || text(m.id),
            text(r.type ?? m.role),
            stamp(r.time_created),
          );
        }
      }
      for (const table of ["session_part", "part"]) {
        const q = select(db, table, ["id", "session_id", "message_id", "type", "call_id", "time_created", "data"]);
        if (!q) continue;
        for (const r of q.iterate()) {
          if (r.type && r.type !== "tool") continue;
          const d = parse(r.data);
          if (!d) continue;
          tool(
            text(r.session_id) || text(d.sessionID),
            d,
            stamp(r.time_created) || times.get(text(r.message_id)) || 0,
            text(r.call_id ?? r.id),
          );
        }
      }
      for (const table of ["session_v2", "session"]) {
        const q = select(db, table, [
          "id",
          "model",
          "time_created",
          "time_updated",
          "tokens_input",
          "tokens_output",
          "tokens_reasoning",
          "tokens_cache_read",
          "tokens_cache_write",
          "cost",
        ]);
        if (!q) continue;
        supported = true;
        for (const r of q.iterate()) {
          const id = text(r.id);
          if (id && !measured.has(id) && !sessions.has(id)) sessions.set(id, r);
        }
      }
      if (!supported) a.stats.issue("unsupportedSchema");
    });
  for (const root of new Set(roots)) {
    const legacy = (dir: string) => a.paths([join(root, "storage", dir)], 2, /\.json$/);
    for (const path of legacy("message")) {
      const m = a.json(path);
      if (object(m))
        message(
          m,
          text(m.sessionID ?? m.sessionId) || basename(dirname(path)),
          text(m.id) || basename(path, ".json"),
          m.role,
        );
    }
    for (const path of legacy("part")) {
      const r = a.json(path);
      if (object(r))
        tool(
          text(r.sessionID ?? r.sessionId),
          r,
          times.get(text(r.messageID) || basename(dirname(path))) ?? 0,
          basename(path, ".json"),
        );
    }
    for (const path of legacy("session")) {
      const s = a.json(path);
      if (!object(s)) continue;
      const session = text(s.id) || basename(path, ".json");
      for (const [i, m] of rows(s.messages).entries()) message(m, session, text(m.id) || String(i), m.role ?? m.type);
      if (!sessions.has(session)) sessions.set(session, s);
    }
  }
  for (const [session, s] of sessions) {
    if (measured.has(session)) continue;
    const u = usage(
      a,
      s.tokens ??
        s.usage ?? {
          input: s.tokens_input,
          output: s.tokens_output,
          reasoning: s.tokens_reasoning,
          cache: { read: s.tokens_cache_read, write: s.tokens_cache_write },
        },
      { cost: s.cost, reasoningExtra: true },
    );
    if (u)
      a.record({
        session,
        time: stamp(s.time_updated ?? s.time_created ?? s.time?.updated) || timeOf(s),
        model: s.modelID ?? nameOf(parse(s.model) ?? s.model),
        usage: u,
        approximate: true,
      });
  }
}
