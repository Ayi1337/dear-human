import { basename, dirname, join, sep } from "node:path";
import { stamp, text, type Row } from "../io.js";
import {
  Agent,
  fileSession,
  message,
  nameOf,
  object,
  Paths,
  rows,
  timeOf,
  toolCount,
  usage,
  type Sample,
} from "./base.js";

export async function gemini(a: Agent, paths: Paths) {
  const qwen = a.source === "qwen";
  const root = qwen
    ? join(paths.env.QWEN_RUNTIME_DIR ?? paths.root("QWEN_HOME", ".qwen"), "projects")
    : join(paths.root("GEMINI_CLI_HOME", ""), ".gemini/tmp");
  const files = a
    .paths([root], 5, /\.(?:json|jsonl(?:\.(?:gz|zstd?))?)$/)
    .filter((f) => f.split(sep).includes("chats") && (qwen || basename(f).startsWith("session-")));
  for (const path of files) {
    let session = fileSession(path),
      i = 0;
    const samples = new Map<string, Sample>();
    function read(m: Row) {
      const type = m.type ?? m.role;
      if (!["user", "gemini", "assistant"].includes(type)) return;
      const id = text(m.id ?? m.uuid ?? m.messageId) || String(i++);
      const prior = samples.get(id);
      const time = timeOf(m) || prior?.time || 0;
      if (time && !a.period.has(time)) return;
      if (type === "user") {
        if (
          !m.isMeta &&
          !m.isToolResult &&
          !rows(m.message?.content ?? m.content).some((c) => c.type === "tool_result")
        )
          samples.set(id, { time, id, session, user: 1 });
        return;
      }
      const u = m.tokens ?? m.usageMetadata ?? m.usage ?? m.message?.usage;
      const google = !!(m.tokens || m.usageMetadata);
      const tokens = usage(a, u, google ? { inclusive: true, reasoningExtra: true } : {});
      samples.set(id, {
        time,
        id,
        session,
        assistant: 1,
        tools: Math.max(prior?.tools ?? 0, toolCount(m), toolCount(m.message ?? {})),
        usage: tokens ?? prior?.usage,
        model: m.model ?? m.message?.model ?? prior?.model,
      });
    }
    function consume(r: Row) {
      const m = object(r.$set) ? r.$set : r;
      session = text(m.sessionId) || session;
      if (Array.isArray(m.messages)) for (const row of rows(m.messages)) read(row);
      else read(m);
    }
    if (path.endsWith(".json")) {
      const data = a.json(path);
      if (object(data)) consume(data);
      else for (const r of rows(data)) consume(r);
    } else await a.lines(path, consume);
    for (const sample of samples.values()) a.record(sample);
  }
}

export async function pi(a: Agent, paths: Paths) {
  const pi = a.source === "pi";
  const roots = pi
    ? [join(paths.root("PI_CODING_AGENT_DIR", ".pi/agent"), "sessions")]
    : [
        paths.root("OPENCLAW_STATE_DIR", ".openclaw"),
        ...[".clawdbot", ".moltbot", ".moldbot"].map((x) => join(paths.home, x)),
      ];
  const files = a
    .paths(roots, pi ? 4 : 3, /\.jsonl(?:\.(?:reset|deleted)\.[0-9TZ._-]+)?(?:\.gz|\.zstd?)?$/)
    .filter((f) => pi || basename(dirname(f)) === "sessions");
  for (const path of files) {
    let session = fileSession(path),
      model = "";
    await a.lines(path, (r, i) => {
      if (r.type === "session") {
        session = text(r.id) || session;
        return;
      }
      if (r.type === "model_change" || r.customType === "model-snapshot") {
        model = nameOf(r.data?.modelId ?? r.data?.model ?? r.modelId ?? r.model) || model;
        return;
      }
      if (!object(r.message) || (r.type && r.type !== "message")) return;
      message(a, session, r, text(r.id ?? r.message.id) || String(i), model, timeOf(r.message) || timeOf(r));
    });
  }
}

export async function kimi(a: Agent, paths: Paths) {
  const roots = [paths.root("KIMI_SHARE_DIR", ".kimi"), join(paths.home, ".kimi-code")].map((r) => join(r, "sessions"));
  for (const path of a.paths(roots, 4, /^wire\.jsonl(?:\.gz|\.zstd?)?$/)) {
    const dir = dirname(path);
    const session =
      basename(dirname(dir)) === "agents" ? basename(dirname(dirname(dir))) + "/" + basename(dir) : basename(dir);
    const turns: Sample[] = [],
      fallback: Sample[] = [];
    await a.lines(path, (r, i) => {
      const m = r.message ?? {},
        p = m.payload ?? {};
      const time = stamp(r.time) || timeOf(r);
      if (!a.period.has(time)) return;
      const id = text(r.id ?? m.id) || String(i);
      if (m.type === "TurnBegin" || r.type === "user") a.record({ time, session, id: "user:" + id, user: 1 });
      if (m.type === "ToolCall") a.record({ time, session, id: "tool:" + (text(p.id) || id), tools: 1 });
      const explicit = r.type === "usage.record";
      if (explicit && r.usage_scope !== "turn") return;
      const u = usage(a, r.usage ?? p.token_usage);
      if (!u) return;
      const model = text(r.model ?? p.model).replace(/^kimi-code\/(k\d)/, "kimi-$1");
      (explicit ? turns : fallback).push({ session, time, id, assistant: 1, model, usage: u });
    });
    for (const row of turns.length ? turns : fallback) a.record(row);
  }
}

export function threads(a: Agent, paths: Paths) {
  if (a.source === "amp") {
    const root = join(paths.data, "amp/threads");
    for (const path of a.paths([root], 0, /^T-.+\.json$/)) {
      const t = a.json(path);
      if (!object(t)) continue;
      const session = text(t.id) || basename(path, ".json");
      const events = rows(t.usageLedger?.events);
      let billed = false;
      for (const [i, r] of events.entries()) {
        const v = r.tokens ?? r.usage;
        const u = usage(a, v, { cost: r.costUsd });
        if (!u) continue;
        billed = true;
        a.record({ session, time: timeOf(r), id: "usage:" + (text(r.id) || i), model: r.model ?? v.model, usage: u });
      }
      for (const [i, m] of rows(t.messages).entries()) {
        const id = "msg:" + (text(m.id) || i);
        if (!billed) message(a, session, m, id);
        else if (["user", "assistant"].includes(m.role))
          a.record({
            session,
            id,
            time: timeOf(m),
            user: +(m.role === "user"),
            assistant: +(m.role === "assistant"),
            tools: toolCount(m),
          });
      }
    }
    return;
  }
  const dirs = ["codebuff", "manicode", "manicode-dev", "manicode-staging"].map((c) =>
    join(paths.config, c, "projects"),
  );
  for (const path of a.paths(dirs, 4, /^chat-messages\.json$/)) {
    const session = basename(dirname(path));
    for (const [i, r] of rows(a.json(path)).entries()) {
      const meta = r.metadata ?? {},
        cb = meta.codebuff ?? {};
      message(
        a,
        session,
        {
          ...r,
          role: r.role ?? r.variant,
          usage: meta.usage ?? cb.usage ?? r.usage,
          model: meta.model ?? cb.model ?? r.model,
        },
        text(r.id) || String(i),
      );
    }
  }
}
