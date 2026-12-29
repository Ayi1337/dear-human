import { existsSync, readFileSync } from "node:fs";
import { basename, join, sep } from "node:path";
import { Book, groups, percent, unique } from "./book.js";
import { find, hash, jsonLines, Period, stamp, Stats, text, uint, type Row } from "./io.js";
import { counter, high } from "./turn.js";
import { modelKey } from "./ledger.js";
import type { Agent } from "./agents/base.js";
import type { Activity } from "../yearbook/activity.js";

type Tool = { time: number; who: string; name: string; path?: string; agent?: string };
type Token = { day: string; time: number; input: number; output: number; read: number; write: number; model?: string };
const toolNames = new Set(["Edit", "Read", "Write", "Bash", "Agent", "AskUserQuestion"]);

// 命令输出、压缩摘要等由程序写入，不算机主发的消息。
const generated =
  /^\s*(?:<(?:local-command-(?:stdout|stderr|caveat)|bash-(?:stdout|stderr)|task-notification|system-reminder)\b|\[Request interrupted by user)/;
const typed = (s: unknown) => !!text(s).trim() && !generated.test(text(s));
function written(content: unknown) {
  if (!Array.isArray(content)) return typed(content);
  return (
    !content.some((p: Row) => p?.type === "tool_result") &&
    content.some((p: Row) => p?.type === "image" || (p?.type === "text" && typed(p.text)))
  );
}

export async function claude(
  roots: string[],
  period: Period,
  stats: Stats,
  book: Book,
  client: Agent,
  activity: Activity,
) {
  const sessions = new Set<string>(),
    agents = new Set<string>(),
    children = new Map<string, Set<string>>();
  const seen = new Set<string>(),
    tools = new Map<string, Tool>(),
    results = new Set<string>(),
    errors = new Set<string>();
  const usage = new Map<string, Token>(),
    blocks = new Map<string, number>(),
    dates = new Set<string>(),
    cacheDays = new Set<string>();
  const comp: { auto: boolean; manual: boolean; before: number; pct: number }[] = [];
  const historyDays = new Set<string>();
  const pictures = new Map<string, number>();
  const userDays = new Set<string>(),
    assistantIds = new Set<string>();
  const history = new Map<number, string>();
  for (const root of roots) {
    const input = join(root, "history.jsonl");
    if (!existsSync(input)) continue;
    stats.files++;
    try {
      await jsonLines(input, stats, (x) => {
        const at = stamp(x.timestamp);
        if (period.has(at)) {
          historyDays.add(period.day(at));
          activity.claude.add(at);
          history.set(at, text(x.sessionId));
        }
      });
    } catch {
      stats.issue("unreadableFiles");
    }
  }
  if (historyDays.size)
    book.at("claude", "Claude Code · 本机输入历史", "recovered")(
      "claude.historyDays",
      "ccBase",
      "仅按 history.jsonl 的时间戳统计，不能还原已删除对话",
      "天",
      historyDays.size,
    );
  // 子助手的日志在 <会话>/subagents 里，工作流派出的还要再深两层。
  const files = roots.flatMap((root) => {
    const dir = join(root, "projects");
    const found = find(dir, 5, /\.jsonl(?:\.(?:gz|zstd?))?$/, stats).filter((p) => {
      const a = p.slice(dir.length + 1).split(sep);
      return a.length === 2 || (a.length > 3 && a[2] === "subagents" && a.at(-1)!.startsWith("agent-"));
    });
    const path = join(root, "stats-cache.json");
    if (existsSync(path)) {
      stats.files++;
      try {
        const activity = JSON.parse(readFileSync(path, "utf8")).dailyActivity ?? [];
        for (const r of activity)
          if (period.includesDay(r?.date) && r.date < period.day(period.until)) cacheDays.add(r.date);
      } catch {
        stats.issue("invalidCache");
      }
    }
    return found;
  });
  function add(x: Row) {
    const time = stamp(x.timestamp);
    if (!period.has(time)) return;
    if (text(x.uuid)) {
      if (seen.has(x.uuid)) return;
      seen.add(x.uuid);
    }
    const day = period.day(time),
      agent = text(x.agentId) || undefined,
      sess = text(x.sessionId);
    if (sess) sessions.add(sess);
    if (agent) {
      agents.add(agent);
      if (!children.has(sess)) children.set(sess, new Set());
      children.get(sess)!.add(agent);
    }
    const m = x.message ?? {},
      u = m.usage;
    if (
      x.type === "user" &&
      !agent &&
      !x.isMeta &&
      !x.isCompactSummary &&
      !x.isSidechain &&
      !x.toolUseResult &&
      written(m.content)
    ) {
      userDays.add(day);
      client.observe({ time, session: sess, user: 1 });
    }
    if (x.type === "assistant" && text(m.id) && !assistantIds.has(m.id)) {
      assistantIds.add(m.id);
      client.observe({ time, session: sess, assistant: 1 });
    }
    if (x.type === "assistant" && u && text(m.id)) {
      const curr = {
        day,
        time,
        model: modelKey(m.model),
        input: uint(u.input_tokens),
        output: uint(u.output_tokens),
        read: uint(u.cache_read_input_tokens),
        write: uint(u.cache_creation_input_tokens),
      };
      if (curr.input + curr.output + curr.read + curr.write > 0) {
        const old = usage.get(m.id);
        if (old) {
          for (const k of ["input", "output", "read", "write"] as const) curr[k] = Math.max(old[k], curr[k]);
          curr.model ??= old.model;
          if (old.time < time) {
            curr.day = old.day;
            curr.time = old.time;
          }
        }
        usage.set(m.id, curr);
        counter(blocks, m.id);
      }
    }
    if (x.type === "system" && x.subtype === "compact_boundary") {
      const b = x.compactMetadata ?? {},
        before = uint(b.preTokens),
        after = uint(b.postTokens);
      if (before >= after && after > 0)
        comp.push({
          before,
          auto: b.trigger === "auto",
          manual: b.trigger === "manual",
          pct: 100 * (1 - after / before),
        });
    }
    if (!Array.isArray(m.content)) return;
    for (const b of m.content) {
      if (b?.type === "tool_result" && text(b.tool_use_id)) {
        results.add(b.tool_use_id);
        if (Array.isArray(b.content))
          pictures.set(b.tool_use_id, b.content.filter((r: Row) => r?.type === "image").length);
        if (b.is_error === true) errors.add(b.tool_use_id);
      }
      if (b?.type !== "tool_use" || !text(b.id) || tools.has(b.id)) continue;
      const path = text(b.input?.file_path);
      client.observe({ time, session: sess, tools: 1 });
      tools.set(b.id, {
        name: toolNames.has(b.name) ? b.name : "other",
        time,
        agent,
        who: sess + "\0" + (agent ?? "main"),
        path: path && ["Edit", "Write", "Read"].includes(b.name) ? hash(path) : undefined,
      });
    }
  }
  for (const path of new Set(files)) {
    stats.files++;
    try {
      await jsonLines(path, stats, add);
      client.files.add(basename(path).replace(/\.(?:zstd?|gz)$/, ""));
    } catch {
      stats.issue("unreadableFiles");
    }
  }
  let tokens = 0;
  for (const [time, session] of history)
    if (!userDays.has(period.day(time))) client.observe({ time, session, user: 1 });
  for (const [id, u] of usage) {
    client.claims.add(hash(id));
    dates.add(u.day);
    client.ledger.add({
      day: u.day,
      time: u.time,
      client: "claude",
      model: u.model,
      fresh: u.input,
      read: u.read,
      write: u.write,
      output: u.output,
    });
    stats.add(u.day);
    tokens += u.input + u.output + u.read + u.write;
  }
  const calls = [...tools.values()];
  const actors = groups(
    calls.filter((c) => c.path),
    (c) => c.path,
  );
  const size = (name: string) => calls.filter((c) => c.name === name).length;
  const daily = dates.size;
  const scope = `Claude Code · ${sessions.size} 个会话，${daily} 个日期有原生用量`;
  const offer = book.at("claude", scope);
  const crews = [...children.values()].map((v) => v.size);
  book.overview.claude = {
    sessions: sessions.size,
    agents: agents.size,
    squadRoots: crews.filter((n) => n > 1).length,
    tools: tools.size,
    messages: usage.size,
    tokens,
    cacheDays: cacheDays.size,
    historyDays: historyDays.size,
  };
  if (cacheDays.size)
    book.at("claude", "Claude Code · 历史缓存", "recovered")(
      "claude.cacheDays",
      "ccBase",
      "dailyActivity 中有记录的日期数，仅代表缓存覆盖",
      "天",
      cacheDays.size,
    );
  if (sessions.size)
    offer("claude.sessions", "ccBase", "现存主会话和子会话的不同 sessionId 数", "段对话", sessions.size);
  if (comp.length) {
    const ratios = comp.map((c) => c.pct).sort((a, b) => a - b);
    const mid = ratios.length >> 1;
    const median = (ratios[mid] + ratios[(ratios.length - 1) >> 1]) / 2;
    offer(
      "claude.compress",
      "ccMemory",
      "包含压缩前后正用量的压缩事件，按 trigger 区分自动和手动",
      "次压缩",
      comp.length,
      { auto: comp.filter((c) => c.auto).length, manual: comp.filter((c) => c.manual).length },
    );
    offer(
      "claude.shrink",
      "ccMemory",
      "逐次计算压缩后减少的上下文比例，再取中位数。与信息损失率无关",
      "%",
      Math.round(median * 10) / 10,
      { peak: Math.round(ratios.at(-1)! * 10) / 10 },
    );
    offer("claude.maxPre", "ccMemory", "压缩前的最高上下文 Token 数", "Token", high(comp.map((c) => c.before)));
  }
  if (agents.size) {
    offer(
      "claude.maxChildren",
      "ccCrew",
      "同一 sessionId 中不同 agentId 数的峰值，不代表并发",
      "个子 Agent",
      high(crews),
      { total: agents.size, roots: crews.length },
    );
    offer(
      "claude.childPct",
      "ccCrew",
      "以调用 ID 去重，统计带 agentId 的工具调用占比",
      "%",
      percent(calls.filter((c) => c.agent).length, calls.length),
      { total: calls.length },
    );
  }
  if (actors.length) {
    const crew = actors.map((g) => unique(g.map((t) => t.agent ?? "main")));
    offer(
      "claude.crew",
      "ccFile",
      "同一路径上 Read、Edit 或 Write 的身份数峰值，主身份合计为一个",
      "种身份",
      high(crew),
    );
    offer(
      "claude.groupTouch",
      "ccFile",
      "至少有两种身份读取或改动过的文件路径",
      "个路径",
      crew.filter((n) => n > 1).length,
    );
    for (const name of ["Read", "Edit"])
      offer(
        "claude.max" + name,
        "ccFile",
        "同一文件路径收到的 " + name + " 请求数峰值，按调用计",
        "次请求",
        high(actors.map((g) => g.filter((t) => t.name === name).length)),
      );
  }
  if (size("Bash")) {
    const runs = groups(
      calls.filter((t) => t.name !== "other"),
      (t) => t.who,
    ).map((list) => {
      let n = 0,
        best = 0;
      for (const t of list.sort((a, b) => a.time - b.time || a.name.localeCompare(b.name))) {
        n = t.name === "Bash" ? n + 1 : 0;
        best = Math.max(best, n);
      }
      return best;
    });
    offer(
      "claude.bashRun",
      "ccBash",
      "同会话同身份，仅看 Bash、Read、Write、Edit、Agent、AskUserQuestion 的连续 Bash 峰值",
      "连击",
      high(runs),
    );
    offer(
      "claude.bash",
      "ccBash",
      "按调用 ID 去重的 Bash 和 AskUserQuestion 次数，后者不含普通文本问题",
      "次 Bash",
      size("Bash"),
      { ask: size("AskUserQuestion") },
    );
  }
  if (results.size)
    offer(
      "claude.error",
      "ccErr",
      "关联到工具调用 ID 且结果明确标记 is_error 的数量",
      "张退件单",
      [...errors].filter((id) => tools.has(id)).length,
    );
  if (usage.size)
    offer(
      "claude.maxBlocks",
      "archive",
      "正用量记录按 message.id 合并，单消息记录行数峰值",
      "行记录",
      high(blocks.values()),
      { lines: [...blocks.values()].reduce((a, b) => a + b, 0), messages: usage.size },
    );
  for (const [id, n] of pictures) if (tools.get(id)?.name === "Read") activity.claudeReads += n;
  return { dates, cacheDays, messages: usage.size };
}
