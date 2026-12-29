import { basename, dirname, join, relative, sep } from "node:path";
import { stamp, text, uint, type Row } from "../io.js";
import { Agent, object, Paths, rows, usage, type Sample } from "./base.js";

export async function agy(a: Agent, paths: Paths) {
  const draws: number[] = [];
  let responses = 0;
  const sessions = new Map<string, string[]>();
  for (const dir of ["antigravity-cli", "antigravity"]) {
    const root = join(paths.home, ".gemini", dir, "brain");
    for (const file of a.paths([root], 3, /^transcript(?:_full)?\.jsonl$/)) {
      if (basename(dirname(file)) !== "logs") continue;
      const session = relative(root, file).split(sep)[0];
      if (!sessions.has(session)) sessions.set(session, []);
      sessions.get(session)!.push(file);
    }
  }
  for (const [session, files] of sessions) {
    const steps = new Map<string, Sample & { images?: number }>();
    for (const path of files) {
      let billed = false;
      await a.lines(path, (r, i) => {
        if ((r.status && r.status !== "DONE") || !["USER_INPUT", "PLANNER_RESPONSE"].includes(r.type)) return;
        const time = stamp(r.created_at);
        if (!a.period.has(time)) return;
        const id = String(r.step_index ?? i);
        if (r.type === "USER_INPUT") {
          steps.set(id, { time, id, session, user: 1 });
          return;
        }
        const tools = rows(r.tool_calls);
        const u = usage(a, r);
        if (u) billed = true;
        if (!steps.has(id) || u)
          steps.set(id, {
            time,
            id,
            session,
            assistant: 1,
            usage: u,
            model: r.model,
            tools: tools.length,
            images: tools.filter((t) => t.name === "generate_image").length,
          });
      });
      if (billed) break;
    }
    for (const step of steps.values()) {
      if (!a.record(step)) continue;
      if (step.usage) responses++;
      for (let i = 0; i < (step.images ?? 0); i++) draws.push(step.time);
    }
  }
  if (!responses && !draws.length) return;
  draws.sort((x, y) => x - y);
  return {
    responses,
    calls: draws.length,
    days: new Set(draws.map((t) => a.period.day(t))).size,
    span: draws.length ? Math.round((draws.at(-1)! - draws[0]) / 1000) : 0,
  };
}

function grokUsage(a: Agent, u: Row) {
  return usage(a, u, { inclusive: true, cost: uint(u.costUsdTicks) / 1e10 || undefined });
}
function completion(a: Agent, session: string, time: number, id: string, u: Row, model?: string) {
  const byModel = object(u.modelUsage) ? Object.entries(u.modelUsage) : [];
  const full = grokUsage(a, u);
  if (!full) return;
  const event = { session, time, id: "turn:" + id, completed: true, calls: uint(u.modelCalls) };
  if (byModel.length > 1) {
    const parts = byModel.map(([model, sub]) => ({ model, usage: object(sub) ? grokUsage(a, sub) : undefined }));
    if (
      parts.every((p) => p.usage) &&
      (["fresh", "output", "read", "write", "unsplit"] as const).every(
        (k) => parts.reduce((s, p) => s + (p.usage?.[k] ?? 0), 0) === (full[k] ?? 0),
      ) &&
      Math.abs(parts.reduce((s, p) => s + Number(p.usage?.usd ?? 0), 0) - Number(full.usd ?? 0)) < 1e-9
    ) {
      if (a.record(event))
        for (const [i, part] of parts.entries()) a.record({ session, time, id: "split:" + id + "." + i, ...part });
      return;
    }
    a.stats.issue("unallocatedModels");
  }
  a.record({ ...event, usage: full, model: byModel.length === 1 ? byModel[0][0] : byModel.length ? undefined : model });
}

export async function grok(a: Agent, paths: Paths) {
  const files = a.paths([join(paths.root("GROK_HOME", ".grok"), "sessions")], 3, /^(?:events|updates)\.jsonl$/);
  const dirs = new Map<string, Set<string>>();
  for (const f of files) {
    const key = dirname(f);
    if (!dirs.has(key)) dirs.set(key, new Set());
    dirs.get(key)!.add(basename(f));
  }
  for (const [dir, files] of dirs) {
    const session = basename(dir);
    let users = 0,
      tools = 0,
      completed = 0;
    // 会话中途可以换模型，按时间找到每次完成时正在用的那个。
    const starts: { time: number; model: string }[] = [];
    const modelAt = (time: number) => (starts.findLast((t) => t.time <= time) ?? starts[0])?.model;
    if (files.has("events.jsonl"))
      await a.lines(join(dir, "events.jsonl"), (r, i) => {
        const time = stamp(r.ts);
        if (r.type === "turn_started") {
          if (text(r.model_id)) starts.push({ time, model: text(r.model_id) });
          users++;
          a.record({ time, session, id: "user:" + (r.turn_number ?? i) + ":" + time, user: 1 });
        } else if (r.type === "tool_started") {
          tools++;
          a.record({ time, session, id: "tool:" + (r.tool_call_id ?? i), tools: 1 });
        }
      });
    if (!files.has("updates.jsonl")) continue;
    const snapshots = new Map<string, { time: number; u: Row }>();
    await a.lines(join(dir, "updates.jsonl"), (r, i) => {
      const p = r.params ?? {},
        x = p.update ?? {},
        meta = p._meta ?? {};
      const time = stamp(meta.agentTimestampMs ?? x._meta?.agentTimestampMs ?? r.timestamp ?? r.ts);
      if (x.sessionUpdate === "user_message_chunk" && !users)
        a.record({ session, time, id: "user:" + (x.prompt_id ?? i), user: 1 });
      if (x.sessionUpdate === "tool_call" && !tools)
        a.record({ session, time, id: "tool:" + (x.toolCallId ?? i), tools: 1 });
      if (x.sessionUpdate === "turn_completed" && object(x.usage)) {
        completed++;
        completion(a, session, time, String(x.prompt_id ?? x.turn_id ?? i), x.usage, modelAt(time));
      } else if (!completed) {
        const u = meta.usage ?? x._meta?.usage ?? x.usage;
        if (!object(u)) return;
        const key =
          text(x.prompt_id) ||
          JSON.stringify([u.inputTokens, u.outputTokens, u.cachedReadTokens, u.modelCalls, u.costUsdTicks]);
        if (!snapshots.has(key) || x.prompt_id) snapshots.set(key, { time, u });
      }
    });
    if (!completed) for (const [id, { time, u }] of snapshots) completion(a, session, time, id, u, modelAt(time));
  }
}

export async function deepseek(a: Agent, paths: Paths) {
  for (const path of a.paths(
    [join(paths.root("DSH_HOME", ".dsh"), "sessions")],
    4,
    /^session(?:\.v\d+)?\.jsonl(?:\.zstd?|\.gz)?$/,
  )) {
    let session = basename(dirname(path)),
      model = "";
    const samples = new Map<string, Sample>();
    await a.lines(path, (r, i) => {
      if (r.type === "session") {
        session = text(r.id) || session;
        return;
      }
      const d = r.data;
      if (!object(d)) return;
      const time = stamp(r.time);
      const id = r.type + ":" + (r.seq ?? i);
      if (r.type === "request/header") model = text(d.header?.config?.model) || model;
      if (r.type === "user/message" && d.source?.kind === "user") a.record({ time, session, id, user: 1 });
      if (r.type === "tool/call") a.record({ time, session, id, tools: 1 });
      const compaction = r.type === "compaction/summary";
      const u =
        r.type === "assistant/chunk" && d.chunk?.type === "usage"
          ? d.chunk.usage
          : r.type === "assistant/message" || compaction
            ? d.usage
            : undefined;
      if (!u || !a.period.has(time)) return;
      const key = compaction
        ? "summary:" + (d.compactionId ?? i)
        : d.turn != null && d.step != null
          ? "step:" + d.turn + "." + d.step
          : id;
      const charge = usage(a, u);
      if (charge)
        samples.set(key, {
          session,
          time,
          id: key,
          model: d.model ?? model,
          assistant: compaction ? 0 : 1,
          usage: charge,
        });
    });
    for (const sample of samples.values()) a.record(sample);
  }
}
