import type { AgentFacts } from "../../types.js";
import type { Book } from "../book.js";
import { clients } from "./catalog.js";

export function agentFacts(book: Book, agents: AgentFacts[], hasUsage: boolean) {
  const contributions = agents.find((a) => a.source === "cursor")?.contributions ?? [];
  const tab = contributions.reduce((n, r) => n + r.tabLines, 0);
  if (tab)
    book.at("cursor", "Cursor · 提交归因")(
      "cursor.tab",
      "cursor.tab",
      "按提交去重，累计 Cursor 标记的 Tab 新增行",
      "行补全",
      tab,
      { days: contributions.filter((r) => r.tabLines > 0).length },
    );
  const grok = agents.find((a) => a.source === "grok");
  if (
    grok?.completedTurns &&
    !grok.turnsMissingCallCount &&
    grok.modelCalls &&
    grok.modelCalls >= grok.completedTurns * 2
  ) {
    book.at("grok", "Grok · 已完成回合")(
      "grok.calls",
      "grok.calls",
      "完成回合的 modelCalls 之和，均值四舍五入到整数",
      "次模型调用",
      grok.modelCalls,
      { turns: grok.completedTurns, average: Math.round(grok.modelCalls / grok.completedTurns), tools: grok.toolCalls },
    );
  }
  const active = agents.filter((a) => a.userMessages > 0);
  if (active.length === 1) {
    const a = active[0],
      dates = a.activity.filter((d) => d.userMessages);
    if (dates.length >= 8) {
      const offer = book.at(a.source, clients[a.source] + " · 用户消息时间");
      const hours = a.userHours,
        total = hours.reduce((s, x) => s + x, 0),
        peak = Math.max(...hours);
      if (total && a.source !== "codex")
        offer(
          "habits.rhythm",
          "inputRhythm",
          "按用户消息的当地小时统计，late 为零点至五点前的消息数",
          "点最常发消息",
          hours.indexOf(peak),
          { total, peak, late: hours.slice(0, 5).reduce((s, x) => s + x, 0), days: dates.length },
        );
      if (!hasUsage)
        offer(
          "habits.days",
          "inputDays",
          "按用户发过消息的当地日期去重，weekends 是其中的周六日",
          "天发过消息",
          dates.length,
          { weekends: dates.filter((d) => [0, 6].includes(new Date(d.date).getUTCDay())).length },
        );
    }
  }
  if (hasUsage) return;
  const main = agents
    .filter((a) => a.userMessages && a.source !== "codex" && a.source !== "claude")
    .sort((a, b) => b.userMessages - a.userMessages)[0];
  if (main)
    book.at(main.source, clients[main.source] + " · 会话记录")(
      "chat.inputs",
      "chat.inputs",
      "按用户消息事件统计，不含工具返回",
      "条消息",
      main.userMessages,
      { sessions: main.sessions, tools: main.toolCalls },
    );
}
