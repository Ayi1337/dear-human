import { basename, dirname, join, sep } from "node:path";
import { stamp, text, uint, type Row } from "../io.js";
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

// 系统提醒、后台通知、压缩摘要和其他助手的来信也记成 user，不算机主发的。
const flags = [
  "isMeta",
  "skipRun",
  "isSummary",
  "isCompacted",
  "isCompactInternal",
  "turnAborted",
  "teammateMessage",
  "backgroundTaskNotification",
];
const generated =
  /^<(?:local-command-(?:stdout|stderr|caveat)|task-notification|teammate-message|cb_summary|conversation_history_summary)\b/i;
function written(r: Row, p: Row) {
  if (p.agent === "compact" || flags.some((k) => p[k])) return false;
  const blocks = typeof r.content === "string" ? [{ text: r.content }] : rows(r.content);
  const s = blocks
    .map((b) => text(b.text))
    .join("\n")
    .replace(/<system-reminder\b[\s\S]*?(?:<\/system-reminder>|$)/gi, "")
    .trim();
  return s ? !generated.test(s) : blocks.some((b) => text(b.type).includes("image"));
}

export async function workbuddy(a: Agent, paths: Paths) {
  const owner = new Map<string, string>();
  const samples = new Map<string, Sample & { size: number }>();
  // 上游会同时写几个缓存字段，有的一直是 0，取最大的那个。
  const most = (...values: unknown[]) => Math.max(...values.map(uint));
  function tokens(u: unknown) {
    if (!object(u)) return;
    const d = u.prompt_tokens_details ?? {};
    return usage(a, {
      ...u,
      cacheRead: most(u.cacheReadInputTokens, u.cache_read_input_tokens, u.prompt_cache_hit_tokens, d.cached_tokens),
      cacheWrite: most(
        u.cacheCreationInputTokens,
        u.cache_creation_input_tokens,
        u.prompt_cache_write_tokens,
        d.cached_creation_tokens,
        d.cache_write_tokens,
      ),
    });
  }
  // 5.5 起改用 .workbuddy-ai，升级前的会话可能还留在旧目录。
  for (const root of [".workbuddy", ".workbuddy-ai"].map((dir) => join(paths.home, dir, "projects"))) {
    for (const path of a.paths([root], 5, /\.jsonl$/)) {
      const at = path.slice(root.length + 1).split(sep);
      const child = at.length > 3 && at[2] === "subagents";
      if (at.length !== 2 && !child) continue;
      await a.lines(path, (r, i) => {
        const user = r.type === "message" && r.role === "user",
          tool = r.type === "function_call";
        if (!user && !tool && !(r.type === "message" && r.role === "assistant")) return;
        if (!user && text(r.status) && r.status !== "completed") return;
        const time = stamp(r.timestamp);
        if (time && !a.period.has(time)) return;
        // 复制出来的会话换了会话 ID，但每行的 ID 和时间不变，只认先读到的那份。
        if (time && text(r.id)) {
          const line = time + "\0" + r.id;
          if ((owner.get(line) ?? path) !== path) return;
          owner.set(line, path);
        }
        const p = object(r.providerData) ? r.providerData : {};
        const session = child ? at[1] : text(r.sessionId) || fileSession(path);
        const id = text(r.id) || fileSession(path) + ":" + i;
        if (user) {
          if (!child && written(r, p)) a.record({ session, time, id: "user:" + id, user: 1 });
          return;
        }
        if (tool) a.record({ session, time, id: "tool:" + (text(r.callId) || id), tools: 1 });
        else a.record({ session, time, id: "msg:" + id, assistant: 1 });
        const u = tokens(p.rawUsage) ?? tokens(p.usage) ?? tokens(r.message?.usage);
        if (!u) return;
        // 一次响应拆成几行时，每行都带着同一份用量。
        const response = text(p.messageId) || id;
        const key = session + "\0" + response;
        const size = u.fresh + u.read + u.write + u.output + (u.unsplit ?? 0);
        const old = samples.get(key);
        if (old && old.size >= size) return;
        const model = [p.model, p.requestModelId, r.message?.model].map(text).find((m) => m && !/^auto$/i.test(m));
        samples.set(key, { session, time: old?.time ?? time, id: "usage:" + response, model, usage: u, size });
      });
    }
  }
  for (const { size: _, ...sample } of samples.values()) a.record(sample);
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
