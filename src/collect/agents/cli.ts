import { statSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { stamp, text, uint } from "../io.js";
import { Agent, fileSession, nameOf, object, Paths, rows, timeOf, toolCount, usage, type Sample } from "./base.js";

export async function cli(a: Agent, paths: Paths) {
  const copilot = a.source === "copilot";
  const root = copilot
    ? join(paths.root("COPILOT_HOME", ".copilot"), "session-state")
    : join(paths.root("FACTORY_HOME", ".factory"), "sessions");
  const files = a.paths(
    [root],
    copilot ? 2 : 4,
    copilot ? /\.jsonl(?:\.gz)?$/ : /(?:\.jsonl(?:\.gz)?|\.settings\.json)$/,
  );
  const groups = new Map<string, string[]>();
  for (const path of files) {
    const key = path.replace(/(?:\.settings\.json|\.jsonl(?:\.gz)?)$/, "");
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(path);
  }
  for (const [key, paths] of groups) {
    let session = basename(key) === "events" ? basename(dirname(key)) : fileSession(key);
    let model = "",
      last = 0;
    const tools = new Set<string>();
    const detailed: Sample[] = [],
      bills: Sample[] = [],
      summaries: Sample[] = [],
      counters: Sample[] = [];
    let previous: Sample["usage"];
    const settings = paths.find((p) => p.endsWith(".settings.json"));
    const config = settings ? a.json(settings) : undefined;
    if (object(config)) model = nameOf(config.model);
    for (const file of paths)
      if (file !== settings)
        await a.lines(file, (r, i) => {
          const d = object(r.data) ? r.data : r;
          const m = object(d.message) ? d.message : d;
          const t = r.type ?? m.role;
          const time = timeOf(r) || timeOf(d) || timeOf(m);
          last = Math.max(time, last);
          if (["session.start", "session_start", "session"].includes(t)) {
            session = text(d.sessionId ?? d.session_id ?? r.sessionId) || session;
            model = nameOf(d.selectedModel ?? d.model) || model;
            return;
          }
          if (t === "session.model_change") model = nameOf(d.newModel ?? d.model) || model;
          const p = r.payload ?? d;
          if ((p.type ?? t) === "token_count" && object(p.info)) {
            const total = usage(a, p.info.total_token_usage, { inclusive: true });
            const last = usage(a, p.info.last_token_usage, { inclusive: true });
            let delta = last ?? total;
            if (total && previous) {
              const keys = ["fresh", "output", "read", "write", "unsplit"] as const;
              if (keys.every((k) => (previous![k] ?? 0) === (total[k] ?? 0))) return;
              if (!last && keys.every((k) => (previous![k] ?? 0) <= (total[k] ?? 0))) {
                delta = { ...total };
                for (const k of keys) delta[k] = (total[k] ?? 0) - (previous[k] ?? 0);
              }
            }
            if (total) previous = total;
            if (delta && a.period.has(time))
              counters.push({ session, time, id: "count:" + (text(r.id) || i), usage: delta, model: p.model ?? model });
            return;
          }
          if (!a.period.has(time)) return;
          const id = text(r.id ?? d.messageId ?? m.id) || String(i);
          const current = nameOf(d.model ?? m.model ?? d.modelId ?? r.model) || model;
          if (t === "session.shutdown" && object(d.modelMetrics)) {
            for (const [name, meta] of Object.entries(d.modelMetrics)) {
              if (!object(meta)) continue;
              const u = usage(a, meta.usage);
              if (u)
                summaries.push({
                  session,
                  time,
                  id: "total:" + id + ":" + name,
                  model: name,
                  usage: u,
                  approximate: true,
                  calls: uint(meta.requests?.count),
                });
            }
            return;
          }
          if (
            [
              "assistant.message_delta",
              "assistant.delta",
              "message_delta",
              "session.usage_info",
              "tool.execution_complete",
            ].includes(t)
          )
            return;
          const user = t === "user.message" || t === "user" || m.role === "user";
          if (user) {
            if (!d.isMeta && !rows(m.content).some((c) => c.type === "tool_result"))
              a.record({ time, session, id: "user:" + id, user: 1 });
            return;
          }
          if (t === "tool.execution_start" || t === "tool_call") {
            const tid = text(d.toolCallId ?? d.id) || id;
            if (!tools.has(tid)) a.record({ time, session, id: "tool:" + tid, tools: 1 });
            tools.add(tid);
            return;
          }
          const assistant = t === "assistant.message" || t === "assistant" || m.role === "assistant";
          if (assistant) {
            const requests = rows(m.toolRequests);
            let n = toolCount(m);
            for (const tool of requests) {
              const tid = text(tool.toolCallId ?? tool.id);
              if (tid && tools.has(tid)) n--;
              if (tid) tools.add(tid);
            }
            a.record({ time, session, id: "msg:" + id, assistant: 1, tools: n });
          }
          const isBill = t === "assistant.usage" || t === "usage";
          const u = usage(a, d.usage ?? m.usage ?? r.usage ?? r.payload?.usage ?? (isBill ? d : undefined), {
            cost: d.costUsd ?? r.cost_usd,
          });
          if (u) (isBill ? bills : detailed).push({ time, session, id: "usage:" + id, model: current, usage: u });
        });
    const charges = bills.length ? bills : summaries.length ? summaries : detailed.length ? detailed : counters;
    if (!charges.length && settings && object(config)) {
      const u = usage(a, config.tokenUsage);
      if (u) {
        let time = stamp(config.updatedAt ?? config.lastUpdated ?? config.timestamp) || last;
        if (!time)
          try {
            time = statSync(settings).mtimeMs;
          } catch {
            a.stats.issue("unreadableFiles");
          }
        charges.push({ session, time, usage: u, id: "settings", model, approximate: true });
      }
    }
    for (const charge of charges) a.record(charge);
  }
}
