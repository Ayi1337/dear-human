import { existsSync, readdirSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { stamp, text, uint, type Row } from "../io.js";
import { Agent, fileSession, message, object, parse, Paths, rows, timeOf, usage } from "./base.js";

const desktop = [
  "Code",
  "Code - Insiders",
  "VSCodium",
  "Cursor",
  "Windsurf",
  "Antigravity",
  "Trae",
  "Trae CN",
  "TRAE SOLO",
  "TRAE SOLO CN",
];
function profiles(paths: Paths) {
  return [
    ...paths.appDirs.flatMap((dir) => desktop.map((app) => join(dir, app, "User"))),
    ...[".vscode-server", ".vscode-server-insiders", ".cursor-server"].map((dir) => join(paths.home, dir, "data/User")),
  ];
}
const extensions = { cline: "saoudrizwan.claude-dev", roo: "rooveterinaryinc.roo-cline", kilo: "kilocode.kilo-code" };
export function tasks(a: Agent, paths: Paths) {
  if (a.source !== "cline" && a.source !== "roo" && a.source !== "kilo") return;
  const id = extensions[a.source];
  const roots = profiles(paths).map((dir) => join(dir, "globalStorage", id, "tasks"));
  if (a.source === "cline") {
    const data = paths.env.CLINE_DATA_DIR ?? join(paths.root("CLINE_DIR", ".cline"), "data");
    roots.push(join(data, "tasks"));
    cline(a, paths.env.CLINE_SESSION_DATA_DIR ?? join(data, "sessions"));
  }
  for (const path of a.paths(roots, 2, /^(?:ui_messages|claude_messages)\.json$/)) {
    const session = basename(dirname(path));
    const messages = rows(a.json(path));
    const seen = new Map<string, Row>();
    let pending = "";
    for (const [i, m] of messages.entries()) {
      const time = timeOf(m);
      if (!a.period.has(time)) continue;
      if (m.say === "api_req_started" || m.say === "api_req_finished") {
        const r = parse(m.text) ?? m.metrics ?? m.usage;
        if (!object(r)) continue;
        const start = m.say === "api_req_started";
        const key = text(r.requestId ?? m.requestId) || (!start && pending) || String(time);
        const old = seen.get(key);
        seen.set(key, { r: { ...old?.r, ...r }, time: old?.time ?? time });
        pending = start ? key : "";
      } else if (m.say === "task" || m.say === "user_feedback")
        a.record({ session, time, id: "user:" + time, user: 1 });
      else if (m.say === "text" && !m.partial) a.record({ session, time, id: "reply:" + time, assistant: 1 });
      else if (!m.partial && ["tool", "command", "use_mcp_server", "browser_action"].includes(m.say ?? m.ask))
        a.record({ session, time, id: "tool:" + (m.ts ?? i), tools: 1 });
    }
    for (const [key, { time, r }] of seen) {
      const model = text(r.model ?? r.modelId ?? r.apiModelId);
      const inclusive =
        r.cacheReadsAlreadyIncludedInInput ?? (uint(r.cacheReads) > 0 && /^(?:gpt-|o\d|gemini-)/i.test(model));
      const u = usage(a, r, { inclusive, cost: r.cost });
      if (u) a.record({ session, time, id: "usage:" + key, model, usage: u, calls: 1 });
    }
  }
}

function cline(a: Agent, root: string) {
  for (const path of a.paths([root], 1, /\.json$/)) {
    const id = basename(dirname(path));
    if (basename(path) !== id + ".json") continue;
    const r = a.json(path);
    if (!object(r)) continue;
    const session = text(r.session_id) || id;
    const data = a.json(join(root, id, id + ".messages.json"));
    const messages = rows(object(data) ? data.messages : data);
    const total = r.metadata?.usage;
    const summary = usage(a, total, { cost: total?.totalCost });
    let charged = false;
    for (const [i, m] of messages.entries()) {
      const u = m.metrics?.usage ?? m.metrics ?? m.usage;
      if (m.role === "assistant" && timeOf(m) && usage(a, u)) charged = true;
      message(
        a,
        session,
        {
          ...m,
          usage: u,
          model: m.modelInfo?.modelId ?? m.modelInfo?.model ?? m.model ?? r.model,
          costUsd: u?.totalCost,
        },
        text(m.id) || String(i),
      );
    }
    if (!charged && summary)
      a.record({
        session,
        time: stamp(r.ended_at ?? r.started_at),
        model: r.model,
        id: "summary",
        usage: summary,
        approximate: true,
      });
  }
}

export async function vscode(a: Agent, paths: Paths) {
  for (const base of profiles(paths)) {
    const dir = join(base, "workspaceStorage");
    const folders = [join(base, "globalStorage/emptyWindowChatSessions")];
    if (existsSync(dir)) {
      try {
        for (const entry of readdirSync(dir, { withFileTypes: true }))
          if (entry.isDirectory()) folders.push(join(dir, entry.name, "chatSessions"));
      } catch {
        a.stats.issue("unreadableDirectory");
      }
    }
    for (const path of a.paths(folders, 0, /\.jsonl?$/)) {
      const session = fileSession(path);
      const samples = new Map<number, Row>();
      // 请求总数包含其他助手的请求，序号要按它来算。
      let total = 0;
      function append(r: Row, index: number) {
        const agent = text(r.agent?.extensionId?.value ?? r.agent?.extensionId);
        if (agent && !/^github\.copilot(?:-chat)?$/i.test(agent)) return;
        const m = text(r.modelId);
        if (!agent && m && !/^copilot[/:]/i.test(m) && !text(r.agent?.id).startsWith("github.copilot")) return;
        if (
          !agent &&
          !m &&
          !text(r.agent?.id).startsWith("github.copilot") &&
          !text(r.result?.metadata?.agentId).startsWith("github.copilot")
        )
          return;
        const tools = rows(r.response).filter((x) =>
          ["toolInvocation", "toolInvocationSerialized"].includes(x.kind),
        ).length;
        samples.set(index, {
          id: text(r.requestId) || String(index),
          time: timeOf(r),
          model: r.result?.metadata?.resolvedModel ?? m,
          assistant: Number(!!r.result || !!r.responseId || !!r.response?.length),
          tools,
          usage: r.result?.usage ?? r.result?.metadata?.usage ?? r.usage,
        });
      }
      function apply(r: Row) {
        if (r.kind === 0 || Array.isArray(r.requests)) {
          const list = rows(r.v?.requests ?? r.requests);
          list.forEach(append);
          total = list.length;
        } else if (Array.isArray(r.k) && r.k[0] === "requests") {
          if (r.k.length === 1) {
            const start = r.kind === 2 ? (Number.isInteger(r.i) ? r.i : total) : 0;
            const list = rows(r.v);
            list.forEach((request, i) => append(request, start + i));
            total = start + list.length;
            return;
          }
          const i = r.k[1],
            v = r.v;
          if (!Number.isInteger(i)) return;
          if (r.k.length === 2 && object(v)) {
            append(v, i);
            total = Math.max(total, i + 1);
            return;
          }
          const sample = samples.get(i);
          if (!sample) return;
          if (r.k[2] === "result" && object(v)) {
            sample.assistant = 1;
            sample.usage = v.usage ?? v.metadata?.usage ?? sample.usage;
            sample.model = v.metadata?.resolvedModel ?? sample.model;
          }
          if (r.k[2] === "response" && r.k.length === 3) {
            const tools = rows(v).filter((x) => ["toolInvocation", "toolInvocationSerialized"].includes(x.kind)).length;
            if (rows(v).length) sample.assistant = 1;
            sample.tools = r.kind === 2 ? sample.tools + tools : tools;
          }
        }
      }
      if (path.endsWith(".json")) {
        const record = a.json(path);
        if (object(record)) apply(record);
      } else await a.lines(path, apply);
      for (const s of samples.values()) {
        a.record({
          session: "ide:" + session,
          id: s.id,
          time: s.time,
          user: 1,
          assistant: s.assistant,
          tools: s.tools,
          model: s.model,
          usage: usage(a, s.usage),
        });
      }
    }
  }
}
