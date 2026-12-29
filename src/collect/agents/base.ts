import { existsSync, readFileSync, statSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import type { AgentFacts } from "../../types.js";
import { find, hash, jsonLines, stamp, text, uint, type Period, type Row, type Stats } from "../io.js";
import { Ledger, modelKey } from "../ledger.js";
import { clientName, type Client } from "./catalog.js";

export const object = (x: unknown): x is Row => !!x && typeof x === "object" && !Array.isArray(x);
export const rows = (x: unknown): Row[] => (Array.isArray(x) ? x.filter(object) : []);
export function parse(x: unknown) {
  if (object(x) && !(x instanceof Uint8Array)) return x;
  try {
    const r = JSON.parse(x instanceof Uint8Array ? Buffer.from(x).toString("utf8") : text(x));
    return object(r) ? r : undefined;
  } catch {
    return;
  }
}
export const nameOf = (v: unknown) => text(v) || (object(v) ? text(v.id) || text(v.modelId) || text(v.name) : "");
export const toolCount = (m: Row) =>
  Math.max(
    rows(m.toolCalls ?? m.tool_calls ?? m.toolRequests).length,
    rows(m.content).filter((t) => ["tool_use", "tool", "toolCall", "tool-call", "function_call"].includes(t.type))
      .length,
  );

export class Paths {
  constructor(
    readonly home: string,
    readonly env: NodeJS.ProcessEnv,
  ) {}
  root(env: string, fallback: string) {
    return this.env[env] ? resolve(this.env[env]!.replace(/^~(?=[/\\]|$)/, this.home)) : join(this.home, fallback);
  }
  get data() {
    return this.root("XDG_DATA_HOME", ".local/share");
  }
  get config() {
    return this.root("XDG_CONFIG_HOME", ".config");
  }
  get appDirs() {
    return [
      ...new Set([
        this.config,
        join(this.home, "Library/Application Support"),
        this.root("APPDATA", "AppData/Roaming"),
      ]),
    ];
  }
}

type Activity = AgentFacts["activity"][number];
type Event = {
  time: number;
  session: string;
  id?: string;
  user?: number;
  assistant?: number;
  tools?: number;
  calls?: number;
  completed?: boolean;
  approximate?: boolean;
};
type Usage = { fresh: number; read: number; write: number; output: number; unsplit?: number; usd?: unknown };
export type Sample = Event & { model?: unknown; usage?: Usage };

export function readJson(path: string, stats: Stats, maxMB = 64): unknown {
  if (!existsSync(path)) return;
  stats.files++;
  try {
    const st = statSync(path);
    if (!st.isFile() || st.size > maxMB * 1024 * 1024) return stats.issue("oversizedFiles");
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (e) {
    stats.issue(e instanceof SyntaxError ? "invalidJson" : "unreadableFiles");
    return;
  }
}
export class Agent {
  readonly ledger = new Ledger("native");
  readonly sessions = new Set<string>();
  readonly files = new Set<string>();
  readonly claims = new Set<string>();
  readonly hours = Array<number>(24).fill(0);
  private activity = new Map<string, Activity>();
  private events = new Set<string>();
  private calls?: number;
  private completed?: number;
  private missingCalls = 0;
  metadata = 0;
  contributions?: AgentFacts["contributions"];
  recovered = 0;
  constructor(
    readonly source: Client,
    readonly period: Period,
    readonly stats: Stats,
  ) {}
  paths(roots: string[], depth: number, pattern: RegExp) {
    return [...new Set(roots.flatMap((root) => find(root, depth, pattern, this.stats)))];
  }
  async lines(path: string, onRow: (r: Row, i: number) => void) {
    this.stats.files++;
    let i = 0;
    try {
      await jsonLines(path, this.stats, (r) => onRow(r, i++));
    } catch (e) {
      if (e instanceof TypeError || e instanceof ReferenceError) throw e;
      this.stats.issue("unreadableFiles");
    }
  }
  json(path: string) {
    return readJson(path, this.stats);
  }
  observe({ time, session, user = 0, assistant = 0, tools = 0, calls, completed, approximate }: Event) {
    if (!this.period.has(time)) return;
    const date = this.period.day(time);
    const d = this.activity.get(date) ?? { date, userMessages: 0, assistantMessages: 0, toolCalls: 0 };
    d.userMessages += user;
    d.assistantMessages += assistant;
    d.toolCalls += tools;
    if (calls && Number.isSafeInteger((this.calls ?? 0) + calls)) this.calls = (this.calls ?? 0) + calls;
    if (completed) {
      this.completed = (this.completed ?? 0) + 1;
      if (!calls) this.missingCalls++;
    }
    if (!approximate) this.hours[this.period.hour(time)] += user;
    if (session) this.sessions.add(session);
    this.activity.set(date, d);
  }
  record(e: Sample) {
    if (!e.time) {
      this.stats.issue("missingTimestamp");
      return false;
    }
    if (!this.period.has(e.time)) return false;
    if (e.id) {
      const id = hash(JSON.stringify([e.session, e.id]));
      if (this.events.has(id)) {
        this.stats.issue("duplicates");
        return false;
      }
      this.events.add(id);
    }
    const day = this.period.day(e.time);
    this.stats.add(day);
    this.observe(e);

    if (e.approximate) this.stats.issue("approximateDate");
    if (e.usage)
      return this.ledger.add({
        ...e.usage,
        client: clientName(this.source),
        day,
        model: modelKey(e.model),
        time: e.approximate ? undefined : e.time,
      });
    return true;
  }
  snapshot(): AgentFacts {
    const activity = [...this.activity.values()].sort((a, b) => a.date.localeCompare(b.date));
    const daily = this.ledger.daily().map(({ client: _, ...d }) => d);
    const dates = [...new Set([...daily, ...activity].map((d) => d.date))].sort();
    const totals = this.ledger.totals();
    const sum = (k: "userMessages" | "assistantMessages" | "toolCalls") => activity.reduce((n, d) => n + d[k], 0);

    const failed = Object.keys(this.stats.issues).some((k) =>
      /^(?:unavailable|unreadable|unsupported|invalid|oversized)/.test(k),
    );
    return {
      source: this.source,
      status: totals.records
        ? "usage"
        : activity.length
          ? "activity"
          : this.metadata
            ? "metadata"
            : failed
              ? "unreadable"
              : "empty",
      sessions: this.sessions.size,
      userMessages: sum("userMessages"),
      assistantMessages: sum("assistantMessages"),
      toolCalls: sum("toolCalls"),
      modelCalls: this.calls,
      completedTurns: this.completed,
      ...(this.calls && this.missingCalls ? { turnsMissingCallCount: this.missingCalls } : {}),
      metadataOnly: this.metadata,
      contributions: this.contributions,
      recoveredRecords: this.recovered,
      userHours: this.hours,
      activity,
      ...totals,
      firstDay: dates.at(0) ?? null,
      lastDay: dates.at(-1) ?? null,
      days: dates.length,
      daily,
    };
  }
}

export const fileSession = (path: string) => basename(path).split(".json")[0];
export const timeOf = (r: Row) =>
  stamp(r.timestamp ?? r.time?.created ?? r.createdAt ?? r.created_at ?? r.ts ?? r.time);
export function message(
  a: Agent,
  session: string,
  row: Row,
  id: string,
  model?: string,
  time = timeOf(row),
  approximate = false,
) {
  const m = object(row.message) ? row.message : row;
  const role = m.role ?? row.role ?? row.type;
  const common = { session, time, id, approximate };
  if (role === "user") {
    if (!row.isMeta && !row.isToolResult && !rows(m.content).some((c) => c.type === "tool_result"))
      a.record({ ...common, user: 1 });
  } else if (["assistant", "agent", "ai", "gemini"].includes(role)) {
    const u = m.usage ?? row.usage ?? m.tokens ?? row.tokens ?? row.usageMetadata ?? m.usageMetadata;
    a.record({
      ...common,
      assistant: 1,
      tools: toolCount(m),
      model: nameOf(m.model) || nameOf(m.modelId) || nameOf(row.model) || model,
      usage: usage(a, u, { cost: row.costUsd ?? row.cost_usd ?? m.costUsd ?? m.cost }),
    });
  }
}

// 各客户端对缓存和推理是否已包含在总数中的约定不同。明确给出的总量优先。
export function usage(
  a: Agent,
  u: unknown,
  options: { inclusive?: boolean; reasoningExtra?: boolean; cost?: unknown } = {},
): Usage | undefined {
  if (!object(u)) return;
  const input = uint(
    u.input ??
      u.input_tokens ??
      u.inputTokens ??
      u.prompt_tokens ??
      u.promptTokens ??
      u.promptTokenCount ??
      u.prompt_token_count ??
      u.input_other ??
      u.tokensIn,
  );
  const out = uint(
    u.output ??
      u.output_tokens ??
      u.outputTokens ??
      u.completion_tokens ??
      u.completionTokens ??
      u.candidatesTokenCount ??
      u.candidates_token_count ??
      u.tokensOut,
  );
  const read = uint(
    u.cache?.read ??
      u.cacheRead ??
      u.cache_read_tokens ??
      u.cacheReadTokens ??
      u.cacheReadInputTokens ??
      u.cache_read_input_tokens ??
      u.cachedReadTokens ??
      u.cached_input_tokens ??
      u.cachedInputTokens ??
      u.cached ??
      u.cachedContentTokenCount ??
      u.cached_content_token_count ??
      u.prompt_tokens_details?.cached_tokens ??
      u.promptTokensDetails?.cachedTokens ??
      u.input_tokens_details?.cached_tokens ??
      u.input_cache_read ??
      u.cacheReads,
  );
  const write = uint(
    u.cache?.write ??
      u.cacheWrite ??
      u.cache_write_tokens ??
      u.cacheWriteTokens ??
      u.cacheCreationTokens ??
      u.cacheCreationInputTokens ??
      u.cache_creation_input_tokens ??
      u.input_cache_creation ??
      u.cacheWrites,
  );
  const reasoning = uint(
    u.reasoning ??
      u.reasoning_tokens ??
      u.reasoningTokens ??
      u.thoughts ??
      u.thoughtsTokenCount ??
      u.thoughts_token_count,
  );
  const total = uint(
    u.total ?? u.total_tokens ?? u.totalTokens ?? u.totalTokenCount ?? u.total_token_count ?? u.computed_total_tokens,
  );
  const usd = options.cost ?? u.cost?.total ?? u.costUsd ?? u.cost_usd ?? u.total_cost_usd;
  const tool = uint(u.tool ?? u.toolUsePromptTokenCount ?? u.tool_use_prompt_token_count);
  const merged =
    options.inclusive ??
    (u.prompt_tokens != null ||
      u.promptTokens != null ||
      u.promptTokenCount != null ||
      u.prompt_token_count != null ||
      u.input_tokens_details != null ||
      u.cached_input_tokens != null);
  const extra =
    options.reasoningExtra ?? (u.thoughts != null || u.thoughtsTokenCount != null || u.thoughts_token_count != null);
  const base = { read, write, usd };
  if (!input && !out && !read && !write && !reasoning)
    return total ? { ...base, fresh: 0, output: 0, unsplit: total } : undefined;
  const candidates = merged ? [read, read + write, 0] : [0, read, read + write];
  for (const subtract of candidates) {
    if (input < subtract || (!total && subtract !== candidates[0])) continue;
    const fresh = input - subtract;
    for (const more of extra ? [reasoning, 0] : [0, reasoning]) {
      const output = out + more;
      const sum = fresh + output + read + write;
      if (tool && (!total || sum + tool === total)) return { ...base, fresh: fresh + tool, output };
      if (!total || sum === total) return { ...base, fresh, output };
    }
  }
  if (total) {
    a.stats.issue("unsplitUsage");
    return { fresh: 0, read: 0, write: 0, output: 0, unsplit: total, usd };
  }
  a.stats.issue("invalidCacheSplit");
  return;
}
