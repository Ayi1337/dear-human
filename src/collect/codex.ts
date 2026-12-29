import type { DatabaseSync } from "node:sqlite";
import { join, basename } from "node:path";
import {
  Cache,
  find,
  hash,
  jsonLines,
  latest,
  Period,
  readDB,
  select,
  stamp,
  Stats,
  text,
  uint,
  type Row,
} from "./io.js";
import { Steps, plus, usage, type Life, type Turn, type Usage } from "./turn.js";
import { modelKey } from "./ledger.js";
import type { Agent } from "./agents/base.js";
import { clientName } from "./agents/catalog.js";
import { traeRows } from "./agents/trae.js";
import type { Activity, Reading } from "../yearbook/activity.js";

type Thread = { id: string; direct: boolean; dir?: string; created: number; parent?: string };
type Charge = {
  id: string;
  turn: string;
  time: number;
  data: Usage;
  model?: string;
  split: boolean;
  explicit?: boolean;
};
type Rollout = { meta?: Thread; turns: Turn[]; charges: Charge[]; legacy: Charge[]; readings: Reading[] };
const key = (thread: string, turn: string) => thread + "." + turn;
const strKey = (s: unknown) => (text(s) ? hash(text(s)) : undefined);
function directSource(s: unknown) {
  return s == null || ["", "cli", "vscode", "appServer", "app_server", "desktop"].includes(s as string);
}
function when(row: Row) {
  return {
    start: stamp(row.started_at),
    end: stamp(row.completed_at),
    duration: typeof row.duration_ms === "number" ? uint(row.duration_ms) : undefined,
  };
}

function projections(
  db: DatabaseSync,
  meta: Map<string, Thread>,
  life: Map<string, Life>,
  pins: Map<string, Turn>,
  phrases: boolean,
  period: Period,
  stats: Stats,
  activity: Activity,
) {
  const items = select(db, "thread_turns", [
    "thread_id",
    "turn_id",
    "root_turn_id",
    "started_at",
    "completed_at",
    "duration_ms",
    "status",
  ]);
  if (!items) {
    stats.issue("unsupportedSchema");
    return;
  }
  const builders = new Map<string, Steps>();
  const direct = new Map<string, number>();
  for (const r of items.iterate()) {
    const thread = strKey(r.thread_id),
      turn = strKey(r.turn_id);
    if (!thread || !turn) continue;
    const t = { ...when(r), thread, turn, status: text(r.status), root: strKey(r.root_turn_id) };
    const k = key(thread, turn);
    if (meta.get(thread)?.direct) direct.set(k, t.end);
    if (!period.has(t.end)) continue;
    life.set(k, t);
    if (meta.get(thread)?.direct) builders.set(k, new Steps(phrases));
  }
  if (!direct.size && !life.size) return;
  const columns = new Set(
    db
      .prepare("PRAGMA table_info(thread_items)")
      .all()
      .map((x) => x.name),
  );
  const timing = ["created_at_ms", "started_at_ms", "completed_at_ms", "item_id"]
    .map((c) => (columns.has(c) ? c : "NULL AS " + c))
    .join(",");
  const rows = db.prepare(`SELECT thread_id,turn_id,rollout_ordinal,item_type,${timing},
    CASE WHEN item_type IN ('commandExecution','fileChange','mcpToolCall','imageView','imageGeneration','userMessage')
    THEN CASE WHEN json_valid(item_json) THEN json_object(
      'command', json_extract(item_json,'$.command'), 'cwd',json_extract(item_json,'$.cwd'),
      'exitCode',json_extract(item_json,'$.exitCode'), 'status',json_extract(item_json,'$.status'),
      'changes',json_extract(item_json,'$.changes'), 'content',json_extract(item_json,'$.content'),
      'server',json_extract(item_json,'$.server'), 'tool',json_extract(item_json,'$.tool'),
      'path',json_extract(item_json,'$.path'),
      'savedPath',json_extract(item_json,'$.savedPath'),'alpha',json_extract(item_json,'$.transparentBackground'),
      'imageModel',coalesce(json_extract(item_json,'$.imageModel'),json_extract(item_json,'$.image_model'))) END ELSE '{}' END AS payload
    FROM thread_items WHERE item_type IN ('userMessage','commandExecution','fileChange','imageView',
    'imageGeneration','webSearch','mcpToolCall','contextCompaction','subAgentActivity','sleep')`);
  for (const row of rows.iterate()) {
    const thread = hash(text(row.thread_id)),
      k = key(thread, hash(text(row.turn_id)));
    const b = builders.get(k),
      type = text(row.item_type);
    if (type === "userMessage" && direct.has(k)) {
      const time = uint(row.created_at_ms),
        end = direct.get(k);
      if (period.has(time) && (!end || time < end + 1000)) activity.user.push({ time, thread, key: k });
    }
    const entry = life.get(k);
    if (!entry || (!b && type !== "imageGeneration")) continue;
    if (!row.payload) {
      stats.issue("invalidItems");
      continue;
    }
    const x = JSON.parse(String(row.payload)),
      ordinal = uint(row.rollout_ordinal);
    activity.projection(k, type, ordinal, x, row, entry.status, !!b);
    b?.add(ordinal, { ...x, type });
  }
  for (const [k, b] of builders) {
    const l = life.get(k)!;
    const summary = b.summary();
    if (summary.input.length) pins.set(k, { ...l, dir: meta.get(l.thread)?.dir, ...summary });
  }
}

// 旧日志把退出码放在输出里，可能是对象、JSON 文本，或正文前的几行说明。
function exitCode(output: unknown): number | undefined {
  let data = output as Row | undefined;
  if (typeof output === "string") {
    const body = output.indexOf("\nOutput:");
    const line = output.slice(0, Math.max(body, 0)).match(/^(?:Exit code:|Process exited with code) (-?\d+)/m);
    if (line) return Number(line[1]);
    if (!output.startsWith("{")) return;
    try {
      data = JSON.parse(output);
    } catch {
      return;
    }
  }
  const code = data?.metadata?.exit_code;
  return typeof code === "number" ? code : undefined;
}

async function parseRollout(
  path: string,
  phrases: boolean,
  projected: Set<string>,
  stats: Stats,
  trae: boolean,
): Promise<Rollout> {
  const out: Rollout = { turns: [], charges: [], legacy: [], readings: [] };
  let thread = hash(basename(path).replace(/\.jsonl(\.zst)?$/, "")),
    dir: string | undefined;
  let turn = "",
    model: string | undefined,
    start = 0,
    root: string | undefined,
    previous: Row = {},
    ordinal = 0,
    inherit = 0,
    resumed = false;
  let skip = false,
    steps = new Steps(phrases),
    users: Row[] = [],
    toolRows: Row[] = [],
    fallback: Row[] = [];
  let structuredUser = false,
    structuredTools = false,
    loose = false,
    lastTime = 0;
  let basic: Row[] = [];
  const calls = new Map<string, Row>();
  const seenItems = new Set<string>();
  function begin(id: string, at = 0, rootId?: string) {
    turn = id;
    model = undefined;
    root = rootId;
    start = at;
    skip = projected.has(key(thread, turn)) || out.meta?.direct === false;
    seenItems.clear();
    calls.clear();
    basic = [];
    loose = false;
    steps = new Steps(phrases);
    users = [];
    toolRows = [];
    fallback = [];
    structuredUser = false;
    structuredTools = false;
  }
  function finish(p: Row, timestamp: number, status: string) {
    if (!turn) return;
    if (!skip || out.meta?.direct === false) {
      if (!structuredUser) for (const { i, x } of users.length ? users : fallback) steps.add(i, x);
      if (!structuredTools) for (const { i, x } of toolRows.length ? toolRows : basic) steps.add(i, x);
      const end = stamp(p.completed_at) || timestamp,
        st = start || stamp(p.started_at);
      const duration = typeof p.duration_ms === "number" ? uint(p.duration_ms) : st && end >= st ? end - st : undefined;
      if (end) out.turns.push({ thread, turn, dir, root, start: st, end, duration, status, ...steps.summary() });
    }
    begin("");
  }
  function onRow(r: Row) {
    const p = r.payload ?? {},
      at = stamp(r.timestamp);
    const current = ordinal++;
    if (r.type === "session_meta") {
      if (out.meta) return;
      thread = strKey(p.id) ?? strKey(p.session_id) ?? thread;
      dir = strKey(p.cwd);
      inherit = uint(p.subagent_history_start_ordinal);
      resumed = !!(uint(r.ordinal) || p.forked_from_id || inherit);
      out.meta = {
        id: thread,
        direct: directSource(p.source) && p.originator !== "codex_exec",
        dir,
        created: stamp(p.timestamp) || at,
        parent: strKey(p.source?.subagent?.thread_spawn?.parent_thread_id),
      };
      return;
    }
    if (inherit && r.ordinal != null && r.ordinal < inherit) return;
    if (!out.meta) return;
    const input =
      r.type === "event_msg" &&
      (p.type === "user_message" || (p.type === "item_completed" && p.item?.type === "UserMessage"));
    if ((input || (r.type === "response_item" && p.type === "message" && p.role === "user")) && !turn) {
      begin(hash(thread + ":" + String(at) + ":legacy"), at);
      loose = true;
    }
    if (loose && input && (users.length || structuredUser) && at > lastTime) {
      finish({}, lastTime, "partial");
      begin(hash(thread + ":" + String(at) + ":legacy"), at);
      loose = true;
    }
    lastTime = at || lastTime;
    if (r.type === "token_usage_record") {
      const data = usage(p.usage),
        response = strKey(p.response_id),
        id = strKey(p.turn_id) ?? turn;
      if (p.thread_id && strKey(p.thread_id) !== thread) return;
      if (data && response && id)
        out.charges.push({
          id: response,
          turn: id,
          time: at,
          data,
          model: modelKey(p.model) ?? (id === turn ? model : undefined),
          explicit: !!modelKey(p.model),
          split: typeof p.usage.cached_input_tokens === "number",
        });
      else if (!data && p.usage?.total_tokens) stats.issue("invalidUsage");
      return;
    }
    if (r.type === "turn_context") {
      const id = strKey(p.turn_id);
      if (id && turn !== id) begin(id, 0, strKey(p.root_turn_id));
      model = modelKey(p.model) ?? model;
      dir = strKey(p.cwd) ?? dir;
    } else if (r.type === "event_msg") {
      if (p.type === "task_started" || p.type === "turn_started") {
        begin(strKey(p.turn_id) ?? hash(thread + String(at)), stamp(p.started_at) || at, strKey(p.root_turn_id));
      } else if (p.type === "task_complete" || p.type === "turn_complete" || p.type === "turn_aborted") {
        if (!turn && p.turn_id) turn = hash(p.turn_id);
        finish(p, at, p.type === "turn_aborted" ? "interrupted" : "completed");
      } else if (p.type === "token_count") {
        const limits = p.rate_limits;
        if (limits && at) {
          for (const slot of ["primary", "secondary"]) {
            const window = limits[slot];
            if (
              window?.window_minutes === 10080 &&
              typeof window.used_percent === "number" &&
              window.used_percent >= 0 &&
              window.used_percent <= 100
            )
              out.readings.push({
                at,
                group: hash([limits.limit_id, limits.plan_type, slot].join("|")),
                used: window.used_percent,
                deadline: stamp(window.resets_at),
              });
          }
        }
        const tot = p.info?.total_token_usage;
        let data,
          split = typeof p.info?.last_token_usage?.cached_input_tokens === "number";
        if (tot) {
          // 续写或分叉的首份累计值可能继承整段历史。逐响应记录另行统计。
          if (resumed && previous.input_tokens == null) {
            previous = tot;
            return;
          }
          const delta: Row = {};
          for (const k of ["input_tokens", "output_tokens", "cached_input_tokens", "reasoning_output_tokens"]) {
            if (typeof tot[k] === "number") delta[k] = Math.max(0, tot[k] - uint(previous[k]));
          }
          if (delta.cached_input_tokens > delta.input_tokens || delta.reasoning_output_tokens > delta.output_tokens) {
            stats.issue("legacyBreakdownConflict");
          }
          split =
            typeof delta.cached_input_tokens === "number" &&
            delta.cached_input_tokens <= delta.input_tokens &&
            (!previous.input_tokens ||
              (typeof previous.cached_input_tokens === "number" &&
                tot.cached_input_tokens >= previous.cached_input_tokens));
          data = usage({
            input_tokens: delta.input_tokens,
            output_tokens: delta.output_tokens,
            cached_input_tokens: split ? delta.cached_input_tokens : undefined,
          });
          previous = tot;
        } else data = usage(p.info?.last_token_usage);
        if (data)
          out.legacy.push({
            turn,
            id: hash(JSON.stringify([thread, at, tot ?? data])),
            time: at,
            data,
            model,
            split,
          });
      } else if (!skip) {
        if (p.type === "user_message")
          users.push({ i: current, x: { type: "userMessage", message: p.message, images: p.images, time: at } });
        if (p.type === "item_completed" && p.item) {
          const x = p.item,
            k = text(x.type).toLowerCase().replaceAll("_", "");
          const id = k + ":" + x.id;
          if (x.id && seenItems.has(id)) return;
          if (x.id) seenItems.add(id);
          if (k === "usermessage") structuredUser = true;
          else if (["commandexecution", "mcptoolcall", "websearch", "filechange", "imageview", "extension"].includes(k))
            structuredTools = true;
          steps.add(current, k === "usermessage" ? { ...x, time: at } : x);
        }
        if (["exec_command_end", "patch_apply_end", "web_search_end", "mcp_tool_call_end"].includes(p.type)) {
          const types: Record<string, string> = {
            exec_command_end: "commandExecution",
            patch_apply_end: "fileChange",
            web_search_end: "webSearch",
            mcp_tool_call_end: "mcpToolCall",
          };
          const cmd = Array.isArray(p.command) ? JSON.stringify(p.command) : text(p.command);
          toolRows.push({
            i: current,
            x: {
              type: types[p.type],
              command: cmd,
              cwd: p.cwd,
              exitCode: p.exit_code,
              changes: p.changes,
              status: p.status ?? (p.success === true || p.exit_code === 0 ? "completed" : "failed"),
              server: p.invocation?.server,
              tool: p.invocation?.tool,
            },
          });
        }
      }
    } else if (!skip && r.type === "response_item" && p.type === "message" && p.role === "user") {
      if (
        Array.isArray(p.content) &&
        p.content.some((b: Row) =>
          /^\s*(?:<environment_context>|<user_instructions>|# AGENTS\.md)/i.test(text(b?.text)),
        )
      )
        return;
      fallback.push({ i: current, x: { type: "userMessage", content: p.content, time: at } });
    } else if (
      !skip &&
      r.type === "response_item" &&
      p.type === "function_call" &&
      p.call_id &&
      ["exec_command", "shell", "shell_command"].includes(p.name)
    ) {
      let args: Row;
      try {
        args = typeof p.arguments === "string" ? JSON.parse(p.arguments) : p.arguments;
      } catch {
        return;
      }
      if (!args) return;
      const record = {
        type: "commandExecution",
        command: text(args.cmd) || text(args.command) || JSON.stringify(args.command),
        cwd: args.workdir ?? dir,
      };
      calls.set(p.call_id, record);
      basic.push({ i: current, x: record });
    } else if (!skip && r.type === "response_item" && p.type === "function_call_output" && p.call_id) {
      const rec = calls.get(p.call_id);
      const exit = exitCode(p.output);
      if (rec && exit != null) {
        rec.exitCode = exit;
        rec.status = exit === 0 ? "completed" : "failed";
      }
    } else if (!skip && r.type === "response_item" && p.type === "web_search_call") {
      basic.push({ i: current, x: { type: "webSearch" } });
    }
  }
  const adapt = trae ? traeRows(path) : undefined;
  const read = adapt ? (r: Row) => adapt(r).forEach(onRow) : onRow;
  await jsonLines(path, stats, read, (head, n) => {
    if (n < 1024) return true;
    if (trae && /"type"\s*:\s*"history_mutation"/.test(head)) return !skip;
    if (
      /"type"\s*:\s*"(?:session_meta|turn_context|token_usage_record|token_count|task_started|task_complete|turn_aborted)"/.test(
        head,
      )
    )
      return true;
    if (skip) return false;
    // 没有结构化命令事件的旧日志，只能从输出里读退出码。
    if (/"type"\s*:\s*"function_call_output"/.test(head)) return !!calls.size && !structuredTools && !toolRows.length;
    return !/"type"\s*:\s*"(?:reasoning|Reasoning|custom_tool_call_output|AgentMessage|agent_message)"/.test(head);
  });
  if (loose && turn && lastTime) finish({}, lastTime, "partial");
  return out;
}

// Trae CLI 的日志也走这里，由 client 区分。它的数据库结构没有核实过，只读会话日志。
export async function codex(
  root: string,
  period: Period,
  cache: Cache,
  phrases: boolean,
  stats: Stats,
  client: Agent,
  activity: Activity,
) {
  const meta = new Map<string, Thread>(),
    parents = new Map<string, string>(),
    life = new Map<string, Life>();
  const pins = new Map<string, Turn>();
  const trae = client.source === "trae";
  const database = (name: string) => (trae ? undefined : latest(root, name, stats));
  readDB(database("state"), stats, (db) => {
    const q = select(db, "threads", ["id", "source", "cwd", "created_at"]);
    if (!q) {
      stats.issue("unsupportedSchema");
      return;
    }
    for (const r of q.iterate()) {
      const id = strKey(r.id);
      if (id) meta.set(id, { id, created: stamp(r.created_at), dir: strKey(r.cwd), direct: directSource(r.source) });
    }
    for (const r of select(db, "thread_spawn_edges", ["parent_thread_id", "child_thread_id"])?.iterate() ?? []) {
      const child = strKey(r.child_thread_id),
        parent = strKey(r.parent_thread_id);
      if (parent && child && parent !== child) parents.set(child, parent);
    }
  });
  readDB(database("thread_history"), stats, (db) =>
    projections(db, meta, life, pins, phrases, period, stats, activity),
  );
  // Trae CLI 在日期目录下还有附件目录，里面的同名文件不是会话。
  const paths = ["sessions", "archived_sessions"].flatMap((k) =>
    find(join(root, k), trae ? 3 : 4, /^rollout-.+\.jsonl(?:\.(?:zstd?|gz))?$/, stats),
  );
  // 历史数据库可能只覆盖一部分回合，其余回合的输入从日志里补。
  const recorded = new Set(activity.user.map((t) => t.key));
  const projection = new Set(pins.keys());
  const projectedThreads = new Set([...pins.values()].map((t) => t.thread));
  const usageByTurn = new Map<string, Usage>(),
    legacyByTurn = new Map<string, Usage>();
  const seen = new Map<string, { key: string; charge: Charge } | null>(),
    legacy = new Map<string, { key: string; charge: Charge }>();
  const byThread = new Map<string, string[]>();
  for (const k of projection) {
    const id = k.split(".")[0];
    if (!byThread.has(id)) byThread.set(id, []);
    byThread.get(id)!.push(k);
  }
  const fallback = hash([...projection].sort().join());
  const work = paths.values();
  const processFile = async () => {
    for (const path of work) {
      // 投影覆盖范围变化后，旧缓存中的缺失回合需要重新解析。
      const fileMatch = basename(path).match(/([a-f\d-]{36})\.jsonl(?:\.zst)?$/i);
      const version = fileMatch ? hash((byThread.get(hash(fileMatch[1])) ?? []).sort().join()) : fallback;
      const raw = await cache.file(path, (trae ? "tr1-" : "co10-") + Number(phrases) + version, stats, (s) =>
        parseRollout(path, phrases, projection, s, trae),
      );
      if (!raw) continue;
      client.files.add(basename(path).replace(/\.(?:zstd?|gz)$/, ""));
      const m = raw.meta;
      for (const reading of raw.readings) if (period.has(reading.at)) activity.readings.push(reading);
      if (!m) {
        stats.issue("missingSessionMeta");
        continue;
      }
      if (!meta.has(m.id)) meta.set(m.id, m);
      if (m.parent) parents.set(m.id, m.parent);
      for (const t of raw.turns) {
        const k = key(m.id, t.turn);
        if (!period.has(t.end) || projectedThreads.has(m.id)) continue;
        if (!life.has(k)) life.set(k, t);
        if (!pins.has(k) && t.input.length && m.direct) {
          pins.set(k, t);
          if (!recorded.has(k))
            for (const input of t.input)
              if (input.time && period.has(input.time)) activity.user.push({ time: input.time, thread: m.id, key: k });
        }
      }
      for (const c of raw.charges) {
        if (!period.has(c.time)) continue;
        const k = key(m.id, c.turn);
        const entry = seen.get(c.id);
        if (entry === undefined) seen.set(c.id, { key: k, charge: c });
        else if (
          entry &&
          (entry.key !== k ||
            JSON.stringify(entry.charge.data) !== JSON.stringify(c.data) ||
            (entry.charge.model && c.model && entry.charge.model !== c.model))
        ) {
          stats.issue("ambiguousResponse");
          seen.set(c.id, null);
        } else if (
          entry &&
          ((c.explicit && !entry.charge.explicit) ||
            (c.explicit === entry.charge.explicit && c.time < entry.charge.time))
        )
          seen.set(c.id, { key: k, charge: c });
      }
      for (const c of raw.legacy) {
        if (!c.turn || !period.has(c.time) || legacy.has(c.id)) continue;
        const k = key(m.id, c.turn);
        legacy.set(c.id, { key: k, charge: c });
      }
    }
  };
  await Promise.all([processFile(), processFile()]);
  const bill = (c: Charge) =>
    client.ledger.add({
      client: clientName(client.source),
      day: period.day(c.time),
      time: c.time,
      model: c.model,
      output: c.data.output,
      write: 0,
      fresh: c.split ? c.data.input - c.data.cache : 0,
      read: c.split ? c.data.cache : 0,
      unsplit: c.split ? 0 : c.data.input,
    });
  const account = (k: string, c: Charge) => {
    client.claims.add(c.id);
    client.sessions.add(k.split(".")[0]);
    bill(c);
  };
  const assign = (k: string, c: Charge) => {
    const thread = k.split(".")[0];
    if (meta.get(thread)?.direct && !parents.has(thread)) activity.assign(k, c.model, c.time, !!c.explicit);
  };
  const firstUsage = new Map<string, { time: number; tokens: number }>();
  for (const e of seen.values())
    if (e) {
      if (e.charge.time < (firstUsage.get(e.key)?.time ?? Infinity))
        firstUsage.set(e.key, { time: e.charge.time, tokens: e.charge.data.tokens });
      account(e.key, e.charge);
      // 旧版逐响应行可能没有型号。仅用后续带上下文的正增量给回合及首见时间署名。
      if (e.charge.explicit) assign(e.key, e.charge);
      usageByTurn.set(e.key, plus(usageByTurn.get(e.key), e.charge.data));
    }
  for (const input of activity.user) if (input.key) input.firstUsage = firstUsage.get(input.key);
  for (const { key: k, charge: c } of legacy.values()) {
    assign(k, c);
    if (!usageByTurn.has(k)) {
      account(k, c);
      legacyByTurn.set(k, plus(legacyByTurn.get(k), c.data));
    }
  }
  const turns: Turn[] = [];
  for (const [k, t] of pins) {
    if (parents.has(t.thread) || !meta.get(t.thread)?.direct) continue;
    t.usage = usageByTurn.get(k);
    turns.push(t);
    client.observe({ time: t.end, session: t.thread, tools: t.tools, completed: t.status === "completed" });
    stats.add(period.day(t.end));
  }
  for (const { time, thread } of activity.user) client.observe({ time, session: thread, user: 1 });
  turns.sort((a, b) => a.end - b.end || a.thread.localeCompare(b.thread) || a.turn.localeCompare(b.turn));
  turns.forEach((t, i) => (t.episode = "e" + (i + 1)));
  let legacyTokens = 0;
  for (const [k, u] of legacyByTurn)
    if (!usageByTurn.has(k) && pins.has(k) && !parents.has(pins.get(k)!.thread)) legacyTokens += u.tokens;
  for (const [child, parent] of parents) {
    if (!period.has(meta.get(child)?.created ?? 0) || !period.has(meta.get(parent)?.created ?? 0))
      parents.delete(child);
  }
  return { turns, parents, life: [...life.values()], legacyTokens };
}
