import type { Fact, Facts, Figure } from "../types.js";
import { byDate, byMonth, isReview, ranking, sum, visible } from "../yearbook/summary.js";
import { clients, clientName, clientIds } from "../collect/agents/catalog.js";
import { Period } from "../collect/io.js";

const fmt = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });
const pc = (n: number, total: number) => (total ? fmt(Math.round((n * 1000) / total) / 10) : "0") + "%";
const scale = (n: number) => (n >= 1e8 ? fmt(n / 1e8) + " 亿" : n >= 1e4 ? fmt(n / 1e4) + " 万" : fmt(n));
const pad = (s: number) => String(s).padStart(2, "0");
const hour = (minute: number) => pad(Math.floor(((minute + 1440) % 1440) / 60)) + ":" + pad((minute + 1440) % 60);
const normalize = (input: number[]) => {
  const max = Math.max(1, ...input);
  return input.map((n) => (n ? Math.max(1, Math.round((100 * n) / max)) : 0));
};
const brands: Record<string, string> = {
  ...Object.fromEntries(clientIds.map((id) => [clientName(id), clients[id]])),
  agy: "agy",
  "deepseek-flash": "DeepSeek Flash",
  "codex-auto-review": "自动审核",
};
export function brand(name: string | null | undefined) {
  if (!visible(name ?? null)) return name ? "未公开" : "无标签";
  const label = name!;
  return Object.hasOwn(brands, label)
    ? brands[label]
    : label
        .replace(/^gpt-/, "GPT-")
        .replace(/-(astra|sol|luna|terra)$/i, (_, t: string) => " " + t[0].toUpperCase() + t.slice(1));
}

export function tiles(f: Facts) {
  const dates = byDate(f.yearbook!.daily);
  const counts = new Map(dates.map((d) => [d[0].date, sum(d, (r) => r.records)]));
  const sorted = [...counts.values()].sort((a, b) => a - b);
  const cuts = [1, 2, 3].map((q) => sorted[Math.ceil((q * sorted.length) / 4) - 1]);
  let cells = "";
  for (let t = Date.UTC(f.year, 0, 1); t < Date.UTC(f.year + 1, 0, 1); t += 86400000) {
    const day = new Date(t).toISOString().slice(0, 10);
    const count = counts.get(day);
    cells += count
      ? String(1 + cuts.filter((c) => count > c).length)
      : day < f.annual!.first || day > f.annual!.last
        ? "."
        : "0";
  }
  return cells;
}

const units: Record<string, string> = {
  "annual.days": "天有 AI 用量",
  "book.half": "个活跃日",
  "annual.estimate": "美元 · 日志估价",
  "mix.collision": "个文件路径有变动",
  "month.wait": "天后才被反超",
  "month.coup": "天登顶累计榜",
  "month.twelve": "个模型名 · 每月",
  "app.brand": "条标着 DeepSeek",
  "agents.children": "个 AI 子助手",
  "image.factory": "次生图 · 单轮",
  "clock.three": "个不同的高峰",
  "annual.peak": "% 全年 Token",
  "launch.first": "分钟左右",
  "launch.stay": "条留给其他模型",
  "reset.busy": "倍于往日同一时段",
  "reset.control": "倍于紧邻上一段",
  "clock.gap": "分钟没有记录",
  "clock.hit": "收到一条消息",
  "mix.thankTools": "次工具调用",
  "history.extraDays": "天 Claude 记录",
  "model.fresh": "个新输入 Token",
  "model.shadow": "天也有自动审核",
  "month.trio": "月 · 三个第一",
  "month.guest": "天有记录",
  "app.mix": "款工具同日出现",
  "image.review": "轮确认回看",
  "image.claude": "个读图结果",
  "clock.same": "点输入最多",
  "clock.calendar": "天各有记录",
  "clock.both": "天两端都有输入",
  "clock.switch": "次跨端接话",
  "launch.signed": "分钟左右",
  "reset.join": "分钟左右",
  "book.average": "条日均记录",
  "mix.contPunct": "条只说“继续”",
  "retry.recover": "轮重试成功",
};
export const caption = (h: Fact) => units[h.id] ?? h.unit;

type Pair = [label: string, value: string];
type Bar = [label: string, amount: number, value?: string];
export function illustrate(h: Fact, f: Facts): Figure | undefined {
  const a = f.annual,
    y = f.yearbook!;
  const v = h.values,
    clock = y?.clock!,
    m = clock?.machine;
  const model = brand(h.model),
    second = brand(h.names?.second),
    third = brand(h.names?.third);
  const day = v.month + " 月 " + v.day + " 日",
    date = (d: string) => Number(d.slice(5, 7)) + "." + d.slice(8);
  const ledger =
    a?.ledger === "cc-switch"
      ? "CC Switch"
      : a?.ledger === "magpie"
        ? "Magpie"
        : a?.ledger === "combined"
          ? "按客户端选账"
          : "客户端日志";
  const range = a ? date(a.first) + " — " + date(a.last) : "";
  const detail = m ? date(m.first) + " — " + date(m.last) : "";
  const main = ledger + "  ·  " + range;
  const chapters: Record<string, string> = {
    model: ledger + "  ·  不含自动审核",
    month: ledger + "  ·  不含自动审核",
    app: main,
    book: main,
    annual: main,
    launch: "官方发布帖  ×  Codex",
    quota: "Codex  ·  周额度快照",
    reset: "Tibo  ×  " + ledger + "  ·  Codex",
    image: "Codex  ·  图像记录",
    clock: "本机输入记录  ·  当地时间",
  };
  let source = chapters[h.id.split(".")[0]] || "Codex  ·  本机记录";
  const figures =
    (kind: "steps" | "stats") =>
    (title: string, note: string, ...data: Pair[]): Figure => ({
      kind,
      title,
      source,
      note,
      rows: data.map(([label, value]) => ({ label, value })),
    });
  const steps = figures("steps"),
    stats = figures("stats");
  const comparison =
    (kind: "bars" | "ratio") =>
    (title: string, note: string, ...data: Bar[]): Figure => ({
      kind,
      title,
      source,
      note,
      rows: data.map(([label, amount, value]) => ({ label, amount, value: value ?? fmt(amount) })),
    });
  const bars = comparison("bars"),
    ratio = comparison("ratio");
  const hours = (title: string, note: string, ...items: [string, number[]][]): Figure => ({
    kind: "hours",
    title,
    source,
    note,
    rows: items.map(([label, data]) => ({
      label,
      series: normalize(data),
      value: hour(data.indexOf(Math.max(...data)) * 60),
    })),
  });
  const base = () => y.daily.filter((r) => !isReview(r));
  const period = () => new Period(f.year, f.timeZone, Date.UTC(f.year + 1, 0, 2));
  const eventTime = (ts: number) => {
    const p = period();
    return date(p.day(ts)) + " " + hour(p.minute(ts));
  };
  switch (h.id) {
    case "work.terminal":
      return stats(
        "终端的运动量",
        "每轮至少十条命令算入密集回合",
        ["完成回合", fmt(v.sample) + " 轮"],
        ["命令密集", fmt(v.n) + " 轮"],
        ["全部命令", fmt(v.commands) + " 条"],
      );
    case "brevity.dispatch":
      return stats(
        "短指令有多忙",
        "单条短文本且有工具动作",
        ["完成回合", fmt(v.sample) + " 轮"],
        ["短指令", fmt(v.n) + " 轮"],
        ["至少二十个动作", fmt(v.heavy) + " 轮"],
      );
    case "habits.days":
      source = h.scope;
      return stats(
        "机主的消息日历",
        "按本地日期统计",
        ["周一到周五", fmt(v.n - v.weekends) + " 天"],
        ["周六和周日", fmt(v.weekends) + " 天"],
      );
    case "habits.rhythm":
      source = h.scope;
      return stats(
        "发消息的钟点",
        "按本地小时统计",
        ["消息合计", fmt(v.total) + " 条"],
        ["高峰时段", fmt(v.peak) + " 条"],
        ["零点到五点前", fmt(v.late) + " 条"],
      );
    case "annual.days":
      if (a && y?.daily.length)
        return {
          kind: "heat",
          title: a.ledger === "native" || a.ledger === "combined" ? "每日记录量" : "每日请求量",
          source,
          tiles: tiles(f),
          note: "日历跨度 " + v.span + " 天  ·  有用量的占 " + pc(v.n, v.span) + "  ·  含自动调用",
        };
      return stats(
        "有用量的日子",
        "覆盖 " + v.span + " 天  ·  同一日期只计一次",
        ["有用量", v.n + " 天"],
        ["最长连续", v.streak + " 天"],
        ["周末", v.weekends + " 天"],
      );
    case "annual.month":
    case "annual.tokens": {
      if (!a) return;
      const series = Array.from({ length: 12 }, (_, i) => a.months.find((t) => t.month === i + 1)?.tokens ?? 0);
      const peak = Math.max(...series);
      return {
        kind: "months",
        source,
        title: "每月 Token 用量",
        series: normalize(series),
        peak: series.indexOf(peak) + 1 + " 月  " + scale(peak),
        note: "输入 " + scale(a.tokens - a.output) + "  ·  输出 " + scale(a.output) + "  ·  含缓存",
      };
    }
    case "annual.records":
      return stats(
        "全年用量记录",
        "同一日期跨客户端只计一天",
        ["活跃日", v.days + " 天"],
        ["日均记录", fmt(v.average)],
        ["客户端", v.clients + " 款"],
      );
    case "annual.estimate":
      return ratio(
        "多少用量有标价？",
        "按记录里的美元金额合计，无法推算实付",
        ["有标价", v.quotedTokens, v.quotedPct + "%"],
        ["未计价", v.total - v.quotedTokens, pc(v.total - v.quotedTokens, v.total)],
      );
    case "annual.paid":
      return stats(
        "年度实付",
        "按填写币种展示，未与日志估价相加",
        ["自填金额", fmt(v.n) + h.unit.replace("实付", "")],
        ["活跃日期", v.days + " 天"],
      );
    case "annual.model":
      if (!a) return;
      return bars(
        "模型排行榜 · 按记录数",
        v.models + " 个模型名  ·  第一名占全部记录的 " + v.share + "%",
        ...a.models.slice(0, 4).map((t): Bar => [brand(t.name), t.records, fmt(t.records) + "  ·  " + t.days + " 天"]),
      );
    case "annual.peak":
      if (v.priorTokens)
        return bars(
          "一天 vs 上个月 · Token",
          "当天 " + fmt(v.records) + " 条记录  ·  含缓存",
          [day, v.tokens, scale(v.tokens)],
          [v.priorMonth + " 月合计", v.priorTokens, scale(v.priorTokens)],
        );
      return ratio(
        "全年 Token 分布",
        day + " 共 " + scale(v.tokens) + " Token",
        [day, v.tokens, v.n + "%"],
        ["其他日期", v.total - v.tokens, pc(v.total - v.tokens, v.total)],
      );
    case "book.half": {
      if (!a || !y) return;
      const sorted = byDate(y.daily)
        .map((g) => sum(g, (t) => t.tokens))
        .sort((x, y) => y - x);
      const high = sum(sorted.slice(0, v.n), (n) => n);
      return ratio(
        "最忙的几天 vs 其余日期",
        "按 Token 从高到低排  ·  前五天已占 " + v.topFive + "%",
        ["前 " + v.n + " 天", high, pc(high, a.tokens)],
        ["其他 " + v.rest + " 天", a.tokens - high, pc(a.tokens - high, a.tokens)],
      );
    }
    case "phrases.peek":
      if (v.seconds == null)
        return stats(
          "这轮任务的动作清单",
          "按含“看一下”的短消息筛选",
          ["工具动作", v.tools + " 次"],
          ["其中命令", v.commands + " 条"],
        );
      return steps(
        "“看一下”最忙的一轮",
        "共 " + v.cases + " 轮提到这个词  ·  本轮计时含等待",
        ["人类输入", v.messages + " 条"],
        ["终端命令", v.commands + " 条"],
        ["本轮用时", Math.floor(v.seconds / 60) + " 分 " + (v.seconds % 60) + " 秒"],
      );
    case "mix.collision":
      return stats(
        "同一轮的改动清单",
        "同一条短消息同时包含“只是”和“全部”",
        ["执行命令", fmt(v.commands) + " 条"],
        ["编辑动作", v.edits + " 次"],
        ["变更路径", v.files + " 个"],
      );
    case "time.lateDays":
      if (v.turns != null)
        return stats(
          "凌晨五点以前",
          "按开场时间统计，同一天可以有多轮",
          ["开聊日期", v.n + " 天"],
          ["对话回合", v.turns + " 轮"],
        );
      return;
    case "files.temporary":
      return steps(
        "临时文件的一生",
        "同一路径的新增和删除发生在同一回合",
        ["开场", "新建文件"],
        ["收场前", "删除文件"],
      );
    case "month.wait":
      return bars(
        "被反超当天 · 年度累计榜",
        day + "  ·  当天两款模型相差 " + fmt(v.records - v.runner) + " 条",
        [second, v.records],
        [model, v.runner],
      );
    case "month.coup":
      return steps(
        "从首次出现到累计第一",
        "登顶当天  ·  次席 " + fmt(v.runner) + " 条  ·  按自然日计",
        ["本机首见", v.firstMonth + " 月 " + v.firstDay + " 日"],
        ["登顶", day],
        ["累计记录", fmt(v.records) + " 条"],
      );
    case "month.twelve":
      return bars(
        "月度第一名 · 当月占比",
        "两个月各有 " + v.n + " 个模型名  ·  不含自动审核",
        [v.before + " 月  " + model, v.prior, v.prior + "%"],
        [v.after + " 月  " + second, v.current, v.current + "%"],
      );
    case "app.brand":
      return ratio(
        "Claude Code · 模型标签",
        "按账本型号栏归类，无法确认实际后端",
        ["DeepSeek", v.n, v.share + "%"],
        ["其他标签", v.total - v.n, pc(v.total - v.n, v.total)],
      );
    case "agents.children":
      return stats(
        "这支 AI 队伍有多大？",
        "按明确的派发关系去重  ·  二级已含在总数中",
        ["主线程", v.roots + " 个"],
        ["全部子助手", fmt(v.n) + " 个"],
        ["其中二级", fmt(v.grandchildren) + " 个"],
      );
    case "image.census":
      source = "Codex  ·  全部已结束回合";
      return stats(
        "生图成功以后，任务怎样了？",
        "均为成功生图事件  ·  图片型号有记录的仅 " + fmt(v.known) + " 次",
        ["直接完成回合", fmt(y.media.direct) + " 次"],
        ["其他已结束回合", fmt(v.n - y.media.direct) + " 次"],
      );
    case "image.factory":
      return ratio(
        v.month + " 月 · 生图次数",
        "只看直接完成的回合  ·  全年 " + fmt(v.total) + " 次生图",
        [day + " 这一轮", v.n, fmt(v.n) + " 次"],
        ["其他回合", v.other, fmt(v.other) + " 次"],
      );
    case "clock.three":
      if (!m) return;
      source = "Codex  ×  " + ledger + "  ·  " + detail;
      return hours(
        "一天里的三个高峰",
        v.days + " 个明细日期叠加  ·  每一行分别对比",
        ["用户输入", m.inputs.hours],
        ["请求记录", m.codex.hours],
        ["Token", m.tokens],
      );
    case "launch.first":
    case "launch.signed": {
      const launch = y.launches.find(
        (t) => t.model === h.model && !t.censored && Math.round((t.first - t.announced) / 1000) === v.lag,
      );
      if (!launch) return;
      return steps(
        model + " · 首笔用量",
        (v.explicit ? "响应署名" : "上下文型号与正用量") + "  ·  按本机留存记录计算",
        ["官方发帖", eventTime(launch.announced)],
        ["相隔", (v.hours ? v.hours + " 时 " : "") + v.minutes + " 分 " + v.seconds + " 秒"],
        ["本机首见", eventTime(launch.first)],
      );
    }
    case "launch.stay":
      source = ledger + "  ·  不含自动审核";
      return bars(
        model + " · 记录占比",
        "从本机首见日算起  ·  每周取七个自然日",
        ["第一周", v.first, v.first + "%"],
        ["第二周", v.next, v.next + "%"],
      );
    case "reset.busy":
      return bars(
        "预告后 vs 同时段 · 请求数",
        "基准为此前 " + v.active + " 个有量日的中位数  ·  等长对照",
        [day + " 预告后", v.calls],
        ["往日同时段", v.baseline],
      );
    case "reset.empty":
    case "reset.control": {
      const row = y.quota.resets.find(
        (t) =>
          period()
            .day(t.start)
            .endsWith("-" + pad(v.month) + "-" + pad(v.day)) && t.inside.records === (v.calls ?? 0),
      );
      if (!row) return;
      if (h.id === "reset.empty")
        return steps(
          "两条公开消息之间",
          "只统计已留存的 Codex 明细  ·  无法判断是否限流",
          ["重置预告", eventTime(row.start)],
          ["请求记录", "0 条"],
          ["进度更新", eventTime(row.end)],
        );
      return bars(
        "同一段用量，两把尺子",
        "等长时段  ·  往日取 " + v.active + " 个有量日的中位数  ·  Token",
        ["紧邻上一段", row.before.tokens, scale(row.before.tokens)],
        ["预告之后", v.tokens, scale(v.tokens)],
        ["往日同时段", v.baseline, scale(v.baseline)],
      );
    }
    case "clock.gap":
      if (!m?.gap) return;
      source = ledger + "  ·  " + detail + "  ·  多端明细";
      return bars(
        "唯一空白的那一分钟",
        "共 " + fmt(v.records) + " 条记录  ·  按时分叠加，非连续在线",
        [hour(v.minuteTime - 1), m.gap.before, fmt(m.gap.before) + " 条"],
        [hour(v.minuteTime), 0, "0 条"],
        [hour(v.minuteTime + 1), m.gap.after, fmt(m.gap.after) + " 条"],
      );
    case "clock.hit":
      source = "Codex  ×  " + ledger + "  ·  " + detail;
      if (v.usageTime != null)
        return steps(
          "消息与首笔 Token 用量",
          "同一轮对话",
          ["人类发出消息", hour(v.minuteTime) + ":" + pad(v.secondTime % 60)],
          ["首笔 Token 入账", hour(v.minuteTime + 1) + ":" + pad(v.usageTime % 60)],
          ["相隔", v.elapsed + " 秒"],
        );
      return steps(
        "同一分钟，两份日志",
        "请求记录为零  ·  另一份日志记下了用户输入",
        ["空档开始", hour(v.minuteTime) + ":00"],
        ["收到消息", hour(v.minuteTime) + ":" + pad(v.secondTime % 60)],
        ["下一分钟", hour(v.minuteTime + 1) + ":00"],
      );
    case "mix.thankTools":
      return stats(
        "含“谢谢”的短消息回合",
        "只统计单条短文本回合  ·  六类工具合计",
        ["提到“谢谢”", v.cases + " 轮"],
        ["工具动作", fmt(v.n) + " 次"],
      );
    case "brevity.tinyCost":
      return steps(
        "从短消息到长工单",
        "这轮共计 " + scale(v.tokens) + " Token  ·  含缓存与工具往返",
        ["输入", v.chars + " 字符"],
        ["模型响应", v.n + " 次"],
        ["工具动作", v.tools + " 次"],
      );
    case "scene.film":
      if (v.edits == null)
        return stats(
          "一轮里的改稿与看图",
          "同一回合的文件变化与查看图片",
          ["看图", v.views + " 次"],
          ["压缩上下文", v.compactions + " 次"],
          ["改完再看", v.n + " 组"],
        );
      return stats(
        "一轮里的改稿与看图",
        "连续同类动作只计一组  ·  文件与图片可能不同",
        ["编辑", fmt(v.edits) + " 次"],
        ["看图", fmt(v.views) + " 次"],
        ["改完再看", v.n + " 组"],
      );
    case "history.extraDays":
      source = "CC Switch  ×  Claude Code";
      return stats(
        "Claude 的两本账",
        "按有用量的日期补齐  ·  不恢复对话内容",
        ["原生有记录", v.nativeDays + " 天"],
        ["额外找回", v.n + " 天"],
        ["额外记录", fmt(v.rows) + " 条"],
      );
    case "model.turns":
      source = "Codex  ×  " + ledger;
      return stats(
        "两份榜单，两位冠军",
        "可归属型号的 Codex 完成回合共 " + fmt(v.signed) + " 个",
        ["回合榜  ·  " + fmt(v.n) + " 轮", model],
        ["记录榜  ·  " + fmt(v.records) + " 条", second],
      );
    case "model.medals":
      return stats(
        "一场颁奖，三座奖杯",
        "按日榜、出现日期和总记录数分别排名",
        [v.n + " 次日冠", model],
        [v.days + " 天出场", second],
        [fmt(v.records) + " 条记录", third],
      );
    case "model.fresh": {
      const data = ranking(base())
        .filter((t) => t.name)
        .sort((l, r) => r.fresh - l.fresh)
        .slice(0, 4);
      return bars(
        "新输入排行榜 · Token",
        "剔除缓存读写  ·  含工具结果和上下文",
        ...data.map((r): Bar => [brand(r.name), r.fresh, scale(r.fresh)]),
      );
    }
    case "model.shadow":
      source = main;
      return ratio(
        "只出现一种常规模型的日子",
        "按日期交集统计  ·  不推断审核了哪段对话",
        ["另有自动审核", v.n, v.n + " 天"],
        ["仅常规模型", v.solo - v.n, v.solo - v.n + " 天"],
      );
    case "month.trio":
      source = ledger + "  ×  Codex";
      return stats(
        v.n + " 月的三个第一",
        "整机记录不含自动审核  ·  回合按对话型号归组",
        [fmt(v.records) + " 条记录", model],
        [v.days + " 天出场", second],
        [v.turns + " 轮完成", third],
      );
    case "month.guest":
      return bars(
        v.month + " 月记录榜 · 第二与第三",
        model + " 仅出现 " + v.n + " 天  ·  Token 排名第 " + v.rank,
        ["第二名", v.records + v.gap],
        [model, v.records],
      );
    case "month.carousel": {
      const rows = byMonth(base()).map((g) => {
        const winner = ranking(g)[0];
        return {
          label: Number(g[0].date.slice(5, 7)) + " 月",
          value: brand(winner.name),
          amount: Math.round((1000 * winner.records) / sum(g, (d) => d.records)) / 10,
        };
      });
      return {
        kind: "race",
        title: "每个月的冠军与占比",
        note: "按当月记录数排名  ·  共 " + v.months + " 个有量月份",
        source,
        rows,
      };
    }
    case "month.comeback":
      return steps(
        "连续三个月的月榜第一",
        "只比较当月记录数  ·  同数按 Token 排序",
        [v.first + " 月", model],
        [v.middle + " 月", second],
        [v.n + " 月", model],
      );
    case "grok.calls":
      source = "Grok · 本机用量";
      return stats(
        "Grok 的会议纪要",
        "完成回合与模型调用分别计数",
        ["完成对话", fmt(v.turns) + " 轮"],
        ["调用模型", fmt(v.n) + " 次"],
        ["调用工具", fmt(v.tools) + " 次"],
      );
    case "app.list":
      if (a)
        return bars(
          "AI 工具榜 · 按用量记录",
          model + " 有 " + v.days + " 天记录  ·  其中 " + v.wins + " 天登顶",
          ...a.clients.slice(0, 5).map((t): Bar => [brand(t.name), t.records]),
        );
      return;
    case "app.rival":
      return bars(
        day + " · 工具记录数",
        "当天 " + model + " 约为 " + second + " 的 " + v.ratio + " 倍",
        [model, v.n],
        [second, v.usual],
      );
    case "app.mix":
      return bars(
        "每天出现过几款工具？",
        "共 " + v.days + " 个活跃日  ·  同日出现不等于同时操作",
        ["一款", v.one, v.one + " 天"],
        ["两款", v.two, v.two + " 天"],
        ["三款及以上", v.days - v.one - v.two, v.days - v.one - v.two + " 天"],
      );
    case "tools.mcp":
      if (y.media.top.length)
        return bars(
          "MCP 常用服务 · 调用次数",
          "图中服务合占 " + v.share + "%  ·  包含轮询",
          ...y.media.top.map((t): Bar => [brand(t.name), t.count]),
        );
      return stats(
        "工具箱的规模",
        "按服务与工具的组合去重  ·  包含轮询",
        ["服务", v.servers + " 个"],
        ["组合", v.pairs + " 种"],
      );
    case "image.parallel":
      return bars(
        "同一轮生图 · 用时对照",
        "共 " + fmt(v.images) + " 次生图  ·  同时最多 " + v.parallel + " 路",
        ["首尾跨度", v.wallSeconds, fmt(v.wall) + " 分钟"],
        ["逐次相加", v.totalSeconds, fmt(v.n) + " 分钟"],
      );
    case "image.burst":
      if (!y.media.peak) return;
      return ratio(
        "最高产的一轮 · 成功生图",
        "按滚动十分钟统计  ·  全轮共 " + fmt(y.media.peak.images) + " 次",
        ["最快十分钟", v.n, v.n + " 次"],
        ["其余时间", y.media.peak.images - v.n, fmt(y.media.peak.images - v.n) + " 次"],
      );
    case "image.review":
      return ratio(
        "生图又看图的 " + v.both + " 轮",
        "按相同路径和先后顺序  ·  确认回看 " + v.images + " 份结果",
        ["确认回看", v.n, v.n + " 轮"],
        ["未能确认", v.both - v.n, v.both - v.n + " 轮"],
      );
    case "image.agy":
      source = "agy  ·  生图工具";
      return stats(
        "从第一次到最后一次调用",
        "调用数不等于成功出图数  ·  时间为首末跨度",
        ["工具调用", v.n + " 次"],
        ["间隔", v.minutes + " 分 " + v.seconds + " 秒"],
      );
    case "image.claude":
      source = "Claude Code  ·  Read";
      return steps(
        "这批图片从哪来？",
        "按同一工具调用关联  ·  只统计读图结果",
        ["工具", "Read"],
        ["读取结果", fmt(v.n) + " 个图片块"],
        ["计入生图", "0 次"],
      );
    case "clock.same":
      return hours(
        "两款工具的输入时段",
        "按当地时间分小时  ·  两行各自取峰值",
        ["Codex", clock.user.hours],
        ["Claude Code", clock.claude.hours],
      );
    case "clock.weekend":
      source = "Codex  ·  直接输入";
      return hours(
        "工作日与周末的输入时段",
        "日均输入  ·  周一至五 " + v.daily + " 条  ·  周末 " + v.weekend + " 条",
        ["周一至五", clock.weekdays.hours],
        ["周六日", clock.weekends.hours],
      );
    case "clock.calendar":
      source = "Codex  +  Claude Code  ×  " + ledger;
      return stats(
        "把两张日历叠起来",
        "两个来源留存范围不同  ·  相同天数不等于相同日期",
        ["只见输入", v.n - v.both + " 天"],
        ["两边都有", v.both + " 天"],
        ["只见用量", v.n - v.both + " 天"],
      );
    case "clock.outlier":
      if (!m) return;
      source = ledger + "  ·  Codex  ·  " + detail;
      return hours(
        "拿掉 " + day + " 前后",
        "仅移除该日作比较  ·  两行各自取峰值",
        ["全部记录", m.codex.hours],
        ["去掉当天", m.rest],
      );
    case "clock.all":
      source = ledger + "  ×  Codex";
      return stats(
        day + " 的活动足迹",
        "按有记录的分钟去重  ·  不代表连续在线",
        ["直接输入", v.messages + " 条"],
        ["有记录的小时", v.hours + " 个"],
        ["有记录的分钟", fmt(v.minutes) + " 个"],
      );
    case "clock.midnight":
      source = "Codex  ·  直接输入";
      return stats(
        "午夜前后的两句话",
        "相邻两条跨日输入  ·  间隔在半小时内",
        ["跨日输入", v.cases + " 组"],
        ["同一对话", v.same + " 组"],
        ["最短相隔", v.n + " 秒"],
      );
    case "clock.both":
      return ratio(
        "谁先收到当天第一条消息？",
        "只比较两个客户端都有直接输入的日期",
        ["Claude Code", v.claude, v.claude + " 天"],
        ["Codex", v.codex, v.codex + " 天"],
      );
    case "clock.switch":
      return stats(
        "Codex 与 Claude Code 之间",
        "按相邻输入的客户端计  ·  不能判断是否同一任务",
        ["五分钟内换端", v.n + " 次"],
        ["五分钟内往返", v.roundTrips + " 组"],
      );
    case "launch.flip":
      source = ledger + "  ·  不含自动审核";
      return stats(
        "同批新型号的记录份额",
        "首周 → 第三、四周合计  ·  同一天在本机出现",
        [second, v.first + "% → " + v.late + "%"],
        [model, v.other + "% → " + v.n + "%"],
      );
    case "quota.flip":
      return steps(
        day + " 的周额度读数",
        "两次快照相隔 " + v.n + " 秒  ·  不判断刷新原因",
        ["此前已用", v.from + "%"],
        ["相隔", v.n + " 秒"],
        ["随后已用", v.to + "%"],
      );
    case "quota.red":
      return ratio(
        "有快照的 " + v.days + " 天",
        "同一额度窗口会反复上报  ·  满格不等于限流",
        ["见过满格", v.n, v.n + " 天"],
        ["未见满格", v.days - v.n, v.days - v.n + " 天"],
      );
    case "reset.join":
      return steps(
        day + " · 两件事排个队",
        "同一轮重置预告期间  ·  按本机首次可见时间",
        ["新型号首见", hour(v.minuteTime)],
        ["相隔", Math.floor(v.seconds / 60) + " 分 " + (v.seconds % 60) + " 秒"],
        ["周额度", "首次见低值"],
      );
    case "book.double":
      return stats(
        "三张单日用量榜",
        "新输入 " + scale(v.fresh) + "  ·  输出 " + scale(v.n) + " Token",
        ["含缓存总量", v.totalMonth + " 月 " + v.totalDay + " 日"],
        ["新输入", day],
        ["输出", day],
      );
    case "book.average":
      return bars(
        "每个活跃日有几条记录？",
        "同一批 " + v.days + " 个有量日期  ·  一天只算一次",
        ["日均数", v.n],
        ["日中位数", v.median],
      );
    case "book.cache":
      return bars(
        "缓存读取占全部输入的比例",
        "按月比较  ·  首尾月可能只覆盖部分日期",
        [v.start + " 月", v.prior, v.prior + "%"],
        [v.end + " 月", v.n, v.n + "%"],
      );
    case "book.ratio":
      return bars(
        "每输出一个 Token 的输入量",
        "输入含缓存  ·  输出可能含推理 Token",
        [v.first + " 月", v.before, v.before + " 个"],
        [v.last + " 月", v.n, v.n + " 个"],
      );
    case "mix.contPunct":
      return steps(
        "“继续”到底怎么用？",
        "仅限筛选出的短消息  ·  去除常见标点后统计",
        ["短消息", fmt(v.total) + " 条"],
        ["含“继续”", v.includes + " 条"],
        ["仅“继续”", v.n + " 条"],
      );
    case "retry.recover":
      return steps(
        "同一目录里的命令重试",
        v.sample ? "在 " + fmt(v.sample) + " 个完成回合中统计  ·  只判断先后" : "记录操作顺序  ·  不推断成功原因",
        ["第一次", "命令失败"],
        ["中间", "文件变更"],
        ["再次执行", "原命令成功"],
      );
    case "model.names":
      source = main;
      return stats(
        "模型名点名册",
        "同一型号的不同版本与档位单独计数",
        ["常规模型", v.regular + " 个"],
        ["自动审核记录", fmt(v.review) + " 条"],
        ["有审核的日期", v.reviewDays + " 天"],
      );
    case "app.collision":
      source = ledger + "  ·  " + detail;
      return stats(
        "多个客户端同秒有记录",
        "按本机时间戳统计  ·  不代表请求同时发出",
        ["明细日期", v.days + " 天"],
        ["记录总数", fmt(v.records) + " 条"],
        ["同秒出现", fmt(v.n) + " 秒"],
      );
    case "model.volume":
    case "model.double":
      return bars(
        model + " · 年度占比",
        "记录数与 Token 分别计算  ·  Token 含缓存",
        ["记录数", v.share, v.share + "%"],
        ["Token", v.tokens ?? v.n, (v.tokens ?? v.n) + "%"],
      );
    case "model.tail": {
      const top = ranking(base()).filter((t) => t.name);
      return bars(
        "常规模型记录数",
        "按记录数排序  ·  共有 " + v.models + " 个名称",
        ["前三名合计", sum(top.slice(0, 3), (t) => t.records)],
        ["末十名合计", v.n],
      );
    }
    case "model.dominant":
      return ratio(
        "头名占了当天多少记录？",
        "日均分布按日期计算  ·  共 " + v.days + " 天",
        ["占九成及以上", v.n, v.n + " 天"],
        ["其他日期", v.days - v.n, v.days - v.n + " 天"],
      );
    case "model.straight":
      return stats(
        model + " 的出场记录",
        "按每日记录数排名  ·  同数按 Token 排序",
        ["出场", v.n + " 天"],
        ["日冠", v.n + " 次"],
        ["记录", fmt(v.records) + " 条"],
      );
    case "clock.swap":
      return bars(
        "同样的活跃天数，换了钟点",
        "按当地时间  ·  凌晨零至六点  ·  上午六至十二点",
        [v.before + " 月凌晨", v.prior],
        [v.month + " 月凌晨", v.n],
        [v.before + " 月上午", v.oldAm],
        [v.month + " 月上午", v.am],
      );
    case "clock.silent":
      source = ledger + "  ×  Codex  ·  " + detail;
      return stats(
        "这些小时只见用量",
        "按自然日和小时统计  ·  任务可能更早开始",
        ["有用量", fmt(v.n) + " 小时"],
        ["直接输入", "0 条"],
        ["Codex 记录", fmt(v.records) + " 条"],
      );
    case "image.direct":
      return stats(
        "成功生图的直接完成回合",
        "只数生图成功事件  ·  按回合结束日统计",
        ["有生图", v.days + " 天"],
        ["涉及对话", v.threads + " 段"],
        ["生图回合", v.turns + " 轮"],
      );
    case "image.flow":
      return stats(
        "一次次把图送进对话框",
        "查看含重复事件  ·  输入按图片块计",
        ["图片输入", fmt(v.inputs) + " 个"],
        ["成功生图", fmt(v.made) + " 次"],
        ["看图", fmt(v.n) + " 次"],
      );
    case "image.alpha":
      return bars(
        "透明背景选项",
        "按生图工具的参数归类  ·  不检查实际像素",
        ["开启", v.n],
        ["关闭", v.off],
        ["未填写", v.unknown],
      );
    case "image.director":
      return stats(
        "两种方式看画室",
        "展示主对话型号，不能推断实际图片后端",
        ["生图 " + fmt(v.n) + " 次", model],
        ["生图 " + fmt(v.other) + " 轮", second],
      );
    case "launch.batch":
      return ratio(
        "发帖后多久首次留下用量？",
        "按官方发帖时间分批  ·  只统计已匹配批次",
        ["不到一天", v.n, v.n + " 批"],
        ["其余", v.batches - v.n, v.batches - v.n + " 批"],
      );
    case "launch.fade":
      source = ledger + "  ·  不含自动审核";
      return bars(
        model + " 的记录占比",
        "首见为第一天  ·  按自然日累计记录数",
        ["第一周", v.n, v.n + "%"],
        ["第二周", v.next, v.next + "%"],
        ["第三与四周", v.last, v.last + "%"],
      );
    case "claude.compress":
      source = "Claude Code  ·  压缩事件";
      return bars(
        "触发压缩的方式",
        "要求压缩前后都有用量  ·  只看已标明类型的事件",
        ["自动触发", v.auto],
        ["手动触发", v.manual],
      );
    case "time.maxGapDays":
      return steps(
        "同一段对话里的最长间隔",
        "起点都是该轮的开始时间  ·  不推算离线时长",
        ["上次开聊", "上一轮"],
        ["间隔", fmt(v.n) + " 天"],
        ["再次开聊", "下一轮"],
      );
    case "clock.user":
      return hours("二十四小时输入分布", "各日期的输入按小时叠加  ·  取当地时间", ["Codex", clock.user.hours]);
  }
  if (v.tools != null && v.commands != null)
    return stats(
      "这一轮的工具记录",
      "按动作类型统计，同一回合可多次调用",
      ["工具动过", fmt(v.tools) + " 次"],
      ["其中命令", fmt(v.commands) + " 条"],
    );
  return;
}
