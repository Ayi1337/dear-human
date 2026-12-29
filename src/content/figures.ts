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
  const figures =
    (kind: "steps" | "stats") =>
    (title: string, ...data: Pair[]): Figure => ({
      kind,
      title,
      rows: data.map(([label, value]) => ({ label, value })),
    });
  const steps = figures("steps"),
    stats = figures("stats");
  const comparison =
    (kind: "bars" | "ratio") =>
    (title: string, ...data: Bar[]): Figure => ({
      kind,
      title,
      rows: data.map(([label, amount, value]) => ({ label, amount, value: value ?? fmt(amount) })),
    });
  const bars = comparison("bars"),
    ratio = comparison("ratio");
  const hours = (title: string, ...items: [string, number[]][]): Figure => ({
    kind: "hours",
    title,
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
        ["完成回合", fmt(v.sample) + " 轮"],
        ["命令密集", fmt(v.n) + " 轮"],
        ["全部命令", fmt(v.commands) + " 条"],
      );
    case "brevity.dispatch":
      return stats(
        "短指令有多忙",
        ["完成回合", fmt(v.sample) + " 轮"],
        ["短指令", fmt(v.n) + " 轮"],
        ["至少二十个动作", fmt(v.heavy) + " 轮"],
      );
    case "habits.days":
      return stats(
        "机主的消息日历",
        ["周一到周五", fmt(v.n - v.weekends) + " 天"],
        ["周六和周日", fmt(v.weekends) + " 天"],
      );
    case "habits.rhythm":
      return stats(
        "发消息的钟点",
        ["消息合计", fmt(v.total) + " 条"],
        ["高峰时段", fmt(v.peak) + " 条"],
        ["零点到五点前", fmt(v.late) + " 条"],
      );
    case "annual.days":
      if (a && y?.daily.length)
        return {
          kind: "heat",
          title: a.ledger === "native" || a.ledger === "combined" ? "每日记录量" : "每日请求量",
          tiles: tiles(f),
        };
      return stats(
        "有用量的日子",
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
        title: "每月 Token 用量",
        series: normalize(series),
        peak: series.indexOf(peak) + 1 + " 月  " + scale(peak),
      };
    }
    case "annual.records":
      return stats(
        "全年用量记录",
        ["活跃日", v.days + " 天"],
        ["日均记录", fmt(v.average)],
        ["客户端", v.clients + " 款"],
      );
    case "annual.estimate":
      return ratio(
        "多少用量有标价？",
        ["有标价", v.quotedTokens, v.quotedPct + "%"],
        ["未计价", v.total - v.quotedTokens, pc(v.total - v.quotedTokens, v.total)],
      );
    case "annual.paid":
      return stats("年度实付", ["自填金额", fmt(v.n) + h.unit.replace("实付", "")], ["活跃日期", v.days + " 天"]);
    case "annual.model":
      if (!a) return;
      return bars(
        "模型排行榜 · 按记录数",
        ...a.models.slice(0, 4).map((t): Bar => [brand(t.name), t.records, fmt(t.records) + "  ·  " + t.days + " 天"]),
      );
    case "annual.peak":
      if (v.priorTokens)
        return bars(
          "一天 vs 上个月 · Token",
          [day, v.tokens, scale(v.tokens)],
          [v.priorMonth + " 月合计", v.priorTokens, scale(v.priorTokens)],
        );
      return ratio(
        "全年 Token 分布",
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
        ["前 " + v.n + " 天", high, pc(high, a.tokens)],
        ["其他 " + v.rest + " 天", a.tokens - high, pc(a.tokens - high, a.tokens)],
      );
    }
    case "phrases.peek":
      if (v.seconds == null)
        return stats("这轮任务的动作清单", ["工具动作", v.tools + " 次"], ["其中命令", v.commands + " 条"]);
      return steps(
        "“看一下”最忙的一轮",
        ["人类输入", v.messages + " 条"],
        ["终端命令", v.commands + " 条"],
        ["本轮用时", Math.floor(v.seconds / 60) + " 分 " + (v.seconds % 60) + " 秒"],
      );
    case "mix.collision":
      return stats(
        "同一轮的改动清单",
        ["执行命令", fmt(v.commands) + " 条"],
        ["编辑动作", v.edits + " 次"],
        ["变更路径", v.files + " 个"],
      );
    case "time.lateDays":
      if (v.turns != null) return stats("凌晨五点以前", ["开聊日期", v.n + " 天"], ["对话回合", v.turns + " 轮"]);
      return;
    case "files.temporary":
      return steps("临时文件的一生", ["开场", "新建文件"], ["收场前", "删除文件"]);
    case "month.wait":
      return bars("被反超当天 · 年度累计榜", [second, v.records], [model, v.runner]);
    case "month.coup":
      return steps(
        "从首次出现到累计第一",
        ["本机首见", v.firstMonth + " 月 " + v.firstDay + " 日"],
        ["登顶", day],
        ["累计记录", fmt(v.records) + " 条"],
      );
    case "month.twelve":
      return bars(
        "月度第一名 · 当月占比",
        [v.before + " 月  " + model, v.prior, v.prior + "%"],
        [v.after + " 月  " + second, v.current, v.current + "%"],
      );
    case "app.brand":
      return ratio(
        "Claude Code · 模型标签",
        ["DeepSeek", v.n, v.share + "%"],
        ["其他标签", v.total - v.n, pc(v.total - v.n, v.total)],
      );
    case "agents.children":
      return stats(
        "这支 AI 队伍有多大？",
        ["主线程", v.roots + " 个"],
        ["全部子助手", fmt(v.n) + " 个"],
        ["其中二级", fmt(v.grandchildren) + " 个"],
      );
    case "image.census":
      return stats(
        "生图成功以后，任务怎样了？",
        ["直接完成回合", fmt(y.media.direct) + " 次"],
        ["其他已结束回合", fmt(v.n - y.media.direct) + " 次"],
      );
    case "image.factory":
      return ratio(
        v.month + " 月 · 生图次数",
        [day + " 这一轮", v.n, fmt(v.n) + " 次"],
        ["其他回合", v.other, fmt(v.other) + " 次"],
      );
    case "clock.three":
      if (!m) return;
      return hours("一天里的三个高峰", ["用户输入", m.inputs.hours], ["请求记录", m.codex.hours], ["Token", m.tokens]);
    case "launch.first":
    case "launch.signed": {
      const launch = y.launches.find(
        (t) => t.model === h.model && !t.censored && Math.round((t.first - t.announced) / 1000) === v.lag,
      );
      if (!launch) return;
      return steps(
        model + " · 首笔用量",
        ["官方发帖", eventTime(launch.announced)],
        ["相隔", (v.hours ? v.hours + " 时 " : "") + v.minutes + " 分 " + v.seconds + " 秒"],
        ["本机首见", eventTime(launch.first)],
      );
    }
    case "launch.stay":
      return bars(model + " · 记录占比", ["第一周", v.first, v.first + "%"], ["第二周", v.next, v.next + "%"]);
    case "reset.busy":
      return bars("预告后 vs 同时段 · 请求数", [day + " 预告后", v.calls], ["往日同时段", v.baseline]);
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
          ["重置预告", eventTime(row.start)],
          ["请求记录", "0 条"],
          ["进度更新", eventTime(row.end)],
        );
      return bars(
        "同一段用量，两把尺子",
        ["紧邻上一段", row.before.tokens, scale(row.before.tokens)],
        ["预告之后", v.tokens, scale(v.tokens)],
        ["往日同时段", v.baseline, scale(v.baseline)],
      );
    }
    case "clock.gap":
      if (!m?.gap) return;
      return bars(
        "唯一空白的那一分钟",
        [hour(v.minuteTime - 1), m.gap.before, fmt(m.gap.before) + " 条"],
        [hour(v.minuteTime), 0, "0 条"],
        [hour(v.minuteTime + 1), m.gap.after, fmt(m.gap.after) + " 条"],
      );
    case "clock.hit":
      if (v.usageTime != null)
        return steps(
          "消息与首笔 Token 用量",
          ["人类发出消息", hour(v.minuteTime) + ":" + pad(v.secondTime % 60)],
          ["首笔 Token 入账", hour(v.minuteTime + 1) + ":" + pad(v.usageTime % 60)],
          ["相隔", v.elapsed + " 秒"],
        );
      return steps(
        "同一分钟，两份日志",
        ["空档开始", hour(v.minuteTime) + ":00"],
        ["收到消息", hour(v.minuteTime) + ":" + pad(v.secondTime % 60)],
        ["下一分钟", hour(v.minuteTime + 1) + ":00"],
      );
    case "mix.thankTools":
      return stats("含“谢谢”的短消息回合", ["提到“谢谢”", v.cases + " 轮"], ["工具动作", fmt(v.n) + " 次"]);
    case "brevity.tinyCost":
      return steps(
        "从短消息到长工单",
        ["输入", v.chars + " 字符"],
        ["模型响应", v.n + " 次"],
        ["工具动作", v.tools + " 次"],
      );
    case "scene.film":
      if (v.edits == null)
        return stats(
          "一轮里的改稿与看图",
          ["看图", v.views + " 次"],
          ["压缩上下文", v.compactions + " 次"],
          ["改完再看", v.n + " 组"],
        );
      return stats(
        "一轮里的改稿与看图",
        ["编辑", fmt(v.edits) + " 次"],
        ["看图", fmt(v.views) + " 次"],
        ["改完再看", v.n + " 组"],
      );
    case "history.extraDays":
      return stats(
        "Claude 的两本账",
        ["原生有记录", v.nativeDays + " 天"],
        ["额外找回", v.n + " 天"],
        ["额外记录", fmt(v.rows) + " 条"],
      );
    case "model.turns":
      return stats(
        "两份榜单，两位冠军",
        ["回合榜  ·  " + fmt(v.n) + " 轮", model],
        ["记录榜  ·  " + fmt(v.records) + " 条", second],
      );
    case "model.medals":
      return stats(
        "一场颁奖，三座奖杯",
        [v.n + " 次日冠", model],
        [v.days + " 天出场", second],
        [fmt(v.records) + " 条记录", third],
      );
    case "model.fresh": {
      const data = ranking(base())
        .filter((t) => t.name)
        .sort((l, r) => r.fresh - l.fresh)
        .slice(0, 4);
      return bars("新输入排行榜 · Token", ...data.map((r): Bar => [brand(r.name), r.fresh, scale(r.fresh)]));
    }
    case "model.shadow":
      return ratio(
        "只出现一种常规模型的日子",
        ["另有自动审核", v.n, v.n + " 天"],
        ["仅常规模型", v.solo - v.n, v.solo - v.n + " 天"],
      );
    case "month.trio":
      return stats(
        v.n + " 月的三个第一",
        [fmt(v.records) + " 条记录", model],
        [v.days + " 天出场", second],
        [v.turns + " 轮完成", third],
      );
    case "month.guest":
      return bars(v.month + " 月记录榜 · 第二与第三", ["第二名", v.records + v.gap], [model, v.records]);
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
        rows,
      };
    }
    case "month.comeback":
      return steps("连续三个月的月榜第一", [v.first + " 月", model], [v.middle + " 月", second], [v.n + " 月", model]);
    case "grok.calls":
      return stats(
        "Grok 的会议纪要",
        ["完成对话", fmt(v.turns) + " 轮"],
        ["调用模型", fmt(v.n) + " 次"],
        ["调用工具", fmt(v.tools) + " 次"],
      );
    case "app.list":
      if (a)
        return bars("AI 工具榜 · 按用量记录", ...a.clients.slice(0, 5).map((t): Bar => [brand(t.name), t.records]));
      return;
    case "app.rival":
      return bars(day + " · 工具记录数", [model, v.n], [second, v.usual]);
    case "app.mix":
      return bars(
        "每天出现过几款工具？",
        ["一款", v.one, v.one + " 天"],
        ["两款", v.two, v.two + " 天"],
        ["三款及以上", v.days - v.one - v.two, v.days - v.one - v.two + " 天"],
      );
    case "tools.mcp":
      if (y.media.top.length)
        return bars("MCP 常用服务 · 调用次数", ...y.media.top.map((t): Bar => [brand(t.name), t.count]));
      return stats("工具箱的规模", ["服务", v.servers + " 个"], ["组合", v.pairs + " 种"]);
    case "image.parallel":
      return bars(
        "同一轮生图 · 用时对照",
        ["首尾跨度", v.wallSeconds, fmt(v.wall) + " 分钟"],
        ["逐次相加", v.totalSeconds, fmt(v.n) + " 分钟"],
      );
    case "image.burst":
      if (!y.media.peak) return;
      return ratio(
        "最高产的一轮 · 成功生图",
        ["最快十分钟", v.n, v.n + " 次"],
        ["其余时间", y.media.peak.images - v.n, fmt(y.media.peak.images - v.n) + " 次"],
      );
    case "image.review":
      return ratio(
        "生图又看图的 " + v.both + " 轮",
        ["确认回看", v.n, v.n + " 轮"],
        ["未能确认", v.both - v.n, v.both - v.n + " 轮"],
      );
    case "image.agy":
      return stats(
        "从第一次到最后一次调用",
        ["工具调用", v.n + " 次"],
        ["间隔", v.minutes + " 分 " + v.seconds + " 秒"],
      );
    case "image.claude":
      return steps("这批图片从哪来？", ["工具", "Read"], ["读取结果", fmt(v.n) + " 个图片块"], ["计入生图", "0 次"]);
    case "clock.same":
      return hours("两款工具的输入时段", ["Codex", clock.user.hours], ["Claude Code", clock.claude.hours]);
    case "clock.weekend":
      return hours("工作日与周末的输入时段", ["周一至五", clock.weekdays.hours], ["周六日", clock.weekends.hours]);
    case "clock.calendar":
      return stats(
        "把两张日历叠起来",
        ["只见输入", v.n - v.both + " 天"],
        ["两边都有", v.both + " 天"],
        ["只见用量", v.n - v.both + " 天"],
      );
    case "clock.outlier":
      if (!m) return;
      return hours("拿掉 " + day + " 前后", ["全部记录", m.codex.hours], ["去掉当天", m.rest]);
    case "clock.all":
      return stats(
        day + " 的活动足迹",
        ["直接输入", v.messages + " 条"],
        ["有记录的小时", v.hours + " 个"],
        ["有记录的分钟", fmt(v.minutes) + " 个"],
      );
    case "clock.midnight":
      return stats(
        "午夜前后的两句话",
        ["跨日输入", v.cases + " 组"],
        ["同一对话", v.same + " 组"],
        ["最短相隔", v.n + " 秒"],
      );
    case "clock.both":
      return ratio(
        "谁先收到当天第一条消息？",
        ["Claude Code", v.claude, v.claude + " 天"],
        ["Codex", v.codex, v.codex + " 天"],
      );
    case "clock.switch":
      return stats("Codex 与 Claude Code 之间", ["五分钟内换端", v.n + " 次"], ["五分钟内往返", v.roundTrips + " 组"]);
    case "launch.flip":
      return stats(
        "同批新型号的记录份额",
        [second, v.first + "% → " + v.late + "%"],
        [model, v.other + "% → " + v.n + "%"],
      );
    case "quota.flip":
      return steps(day + " 的周额度读数", ["此前已用", v.from + "%"], ["相隔", v.n + " 秒"], ["随后已用", v.to + "%"]);
    case "quota.red":
      return ratio(
        "有快照的 " + v.days + " 天",
        ["见过满格", v.n, v.n + " 天"],
        ["未见满格", v.days - v.n, v.days - v.n + " 天"],
      );
    case "reset.join":
      return steps(
        day + " · 两件事排个队",
        ["新型号首见", hour(v.minuteTime)],
        ["相隔", Math.floor(v.seconds / 60) + " 分 " + (v.seconds % 60) + " 秒"],
        ["周额度", "首次见低值"],
      );
    case "book.double":
      return stats(
        "三张单日用量榜",
        ["含缓存总量", v.totalMonth + " 月 " + v.totalDay + " 日"],
        ["新输入", day],
        ["输出", day],
      );
    case "book.average":
      return bars("每个活跃日有几条记录？", ["日均数", v.n], ["日中位数", v.median]);
    case "book.cache":
      return bars(
        "缓存读取占全部输入的比例",
        [v.start + " 月", v.prior, v.prior + "%"],
        [v.end + " 月", v.n, v.n + "%"],
      );
    case "book.ratio":
      return bars(
        "每输出一个 Token 的输入量",
        [v.first + " 月", v.before, v.before + " 个"],
        [v.last + " 月", v.n, v.n + " 个"],
      );
    case "mix.contPunct":
      return steps(
        "“继续”到底怎么用？",
        ["短消息", fmt(v.total) + " 条"],
        ["含“继续”", v.includes + " 条"],
        ["仅“继续”", v.n + " 条"],
      );
    case "retry.recover":
      return steps("同一目录里的命令重试", ["第一次", "命令失败"], ["中间", "文件变更"], ["再次执行", "原命令成功"]);
    case "model.names":
      return stats(
        "模型名点名册",
        ["常规模型", v.regular + " 个"],
        ["自动审核记录", fmt(v.review) + " 条"],
        ["有审核的日期", v.reviewDays + " 天"],
      );
    case "app.collision":
      return stats(
        "多个客户端同秒有记录",
        ["明细日期", v.days + " 天"],
        ["记录总数", fmt(v.records) + " 条"],
        ["同秒出现", fmt(v.n) + " 秒"],
      );
    case "model.volume":
    case "model.double":
      return bars(
        model + " · 年度占比",
        ["记录数", v.share, v.share + "%"],
        ["Token", v.tokens ?? v.n, (v.tokens ?? v.n) + "%"],
      );
    case "model.tail": {
      const top = ranking(base()).filter((t) => t.name);
      return bars("常规模型记录数", ["前三名合计", sum(top.slice(0, 3), (t) => t.records)], ["末十名合计", v.n]);
    }
    case "model.dominant":
      return ratio(
        "头名占了当天多少记录？",
        ["占九成及以上", v.n, v.n + " 天"],
        ["其他日期", v.days - v.n, v.days - v.n + " 天"],
      );
    case "model.straight":
      return stats(
        model + " 的出场记录",
        ["出场", v.n + " 天"],
        ["日冠", v.n + " 次"],
        ["记录", fmt(v.records) + " 条"],
      );
    case "clock.swap":
      return bars(
        "同样的活跃天数，换了钟点",
        [v.before + " 月凌晨", v.prior],
        [v.month + " 月凌晨", v.n],
        [v.before + " 月上午", v.oldAm],
        [v.month + " 月上午", v.am],
      );
    case "clock.silent":
      return stats(
        "这些小时只见用量",
        ["有用量", fmt(v.n) + " 小时"],
        ["直接输入", "0 条"],
        ["Codex 记录", fmt(v.records) + " 条"],
      );
    case "image.direct":
      return stats(
        "成功生图的直接完成回合",
        ["有生图", v.days + " 天"],
        ["涉及对话", v.threads + " 段"],
        ["生图回合", v.turns + " 轮"],
      );
    case "image.flow":
      return stats(
        "一次次把图送进对话框",
        ["图片输入", fmt(v.inputs) + " 个"],
        ["成功生图", fmt(v.made) + " 次"],
        ["看图", fmt(v.n) + " 次"],
      );
    case "image.alpha":
      return bars("透明背景选项", ["开启", v.n], ["关闭", v.off], ["未填写", v.unknown]);
    case "image.director":
      return stats("两种方式看画室", ["生图 " + fmt(v.n) + " 次", model], ["生图 " + fmt(v.other) + " 轮", second]);
    case "launch.batch":
      return ratio(
        "发帖后多久首次留下用量？",
        ["不到一天", v.n, v.n + " 批"],
        ["其余", v.batches - v.n, v.batches - v.n + " 批"],
      );
    case "launch.fade":
      return bars(
        model + " 的记录占比",
        ["第一周", v.n, v.n + "%"],
        ["第二周", v.next, v.next + "%"],
        ["第三与四周", v.last, v.last + "%"],
      );
    case "claude.compress":
      return bars("触发压缩的方式", ["自动触发", v.auto], ["手动触发", v.manual]);
    case "time.maxGapDays":
      return steps(
        "同一段对话里的最长间隔",
        ["上次开聊", "上一轮"],
        ["间隔", fmt(v.n) + " 天"],
        ["再次开聊", "下一轮"],
      );
    case "clock.user":
      return hours("二十四小时输入分布", ["Codex", clock.user.hours]);
  }
  if (v.tools != null && v.commands != null)
    return stats("这一轮的工具记录", ["工具动过", fmt(v.tools) + " 次"], ["其中命令", fmt(v.commands) + " 条"]);
  return;
}
