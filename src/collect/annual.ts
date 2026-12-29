import type { Annual, Fact, Receipt } from "../types.js";
import { maxBy, percent } from "./book.js";

const ledgerNames = {
  "cc-switch": "CC Switch",
  native: "客户端原生日志",
  combined: "按客户端选账",
  magpie: "Magpie 网关",
};
const fmt = (n: number) => n.toLocaleString("en-US");
const md = (day: string) => ({ month: Number(day.slice(5, 7)), day: Number(day.slice(8)) });
function compact(n: number) {
  const scale = n >= 1e8 ? 1e8 : n >= 1e4 ? 1e4 : 1;
  return {
    value: Math.round((n / scale) * 100) / 100,
    unit: (scale === 1e8 ? "亿 " : scale === 1e4 ? "万 " : "") + "Token",
  };
}

export function annualFacts(a: Annual) {
  const list: Fact[] = [];
  const scope = ledgerNames[a.ledger] + " · " + a.first + " 至 " + a.last + " · 仅计正用量，含自动调用";
  const record = a.ledger === "native" || a.ledger === "combined" ? "条用量记录" : "次请求";
  const add = (
    id: string,
    group: string,
    n: number,
    unit: string,
    basis: string,
    fields: Record<string, number> = {},
    quality: Fact["quality"] = "observed",
    model?: string,
  ) => {
    list.push({
      id: "annual." + id,
      group: "year." + group,
      source: "annual",
      quality,
      unit,
      scope,
      basis,
      values: { n, ...fields },
      ...(model ? { model } : {}),
    });
  };
  const first = md(a.first);
  add(
    "days",
    "days",
    a.days,
    "天有用量",
    "按有用量的日期去重。同一天跨客户端只算一次。周末按周六和周日计，连续天数取最长，不等于出勤",
    { span: a.span, firstMonth: first.month, firstDay: first.day, weekends: a.weekends, streak: a.streak },
  );
  const input = a.tokens - a.output;
  const share = a.unsplit ? undefined : percent(a.read, input);
  const short = compact(a.tokens);
  add(
    "tokens",
    "tokens",
    short.value,
    short.unit,
    "合计 " +
      fmt(a.tokens) +
      " Token。新输入 " +
      fmt(a.fresh) +
      "，缓存读 " +
      fmt(a.read) +
      "，写 " +
      fmt(a.write) +
      "，输出 " +
      fmt(a.output) +
      (a.unsplit ? "，另有未拆分输入 " + fmt(a.unsplit) : "。缓存占比以全部输入为分母"),
    {
      total: a.tokens,
      input,
      output: a.output,
      read: a.read,
      write: a.write,
      fresh: a.fresh,
      unsplit: a.unsplit,
      ...(share != null ? { cachePct: share } : {}),
      days: a.days,
      average: Math.round(a.tokens / a.days),
    },
  );
  if (share != null && a.read)
    add("cache", "tokens", share, "% 缓存读取", "缓存读取 Token 占全部输入的比例。与命中请求数或费用节省比例无关", {
      input,
      read: a.read,
    });
  add(
    "records",
    "traffic",
    a.records,
    record,
    a.ledger === "native" || a.ledger === "combined"
      ? a.ledger === "combined"
        ? "每个客户端只采用覆盖日期较多的账本。天数相同优先 CC Switch"
        : "逐响应或消息去重。旧版 Codex 按无逐响应记录的回合取累计增量。记录数和真实请求数可能不同"
      : a.ledger === "magpie"
        ? "只统计唯一终局且带用量的本机路由，排除转交尝试"
        : "明细按请求去重，日归档按 request_count 加权。相同客户端同一天两者重叠时选请求更多的一方",
    { days: a.days, average: Math.round(a.records / a.days), clients: a.clients.length },
  );
  const top = a.models[0];
  if (top) {
    const tie = a.models[1]?.records === top.records;
    add(
      "model",
      "model",
      top.records,
      record,
      "按有模型名的 " +
        fmt(a.modelRecords) +
        " 条记录排名，占比以全部 " +
        fmt(a.records) +
        " 条为分母。可能含别名。" +
        (tie
          ? "记录数并列第一，同数按 Token 排序"
          : "首位出现 " +
            top.days +
            " 天" +
            (a.models[1] ? "。第二名 " + fmt(a.models[1].records) + " 条，出现 " + a.models[1].days + " 天" : "")),
      {
        days: top.days,
        models: a.modelCount,
        tokens: top.tokens,
        total: a.records,
        named: a.modelRecords,
        share: percent(top.records, a.records)!,
        tied: Number(tie),
        active: a.days,
        ...(a.models[1] ? { runnerDays: a.models[1].days, runnerRecords: a.models[1].records } : {}),
      },
      "observed",
      top.name ?? undefined,
    );
  }
  if (a.estimatedCents != null && a.estimatedCents > 0) {
    const rate = percent(a.quotedTokens, a.tokens)!;
    add(
      "estimate",
      "money",
      a.estimatedCents / 100,
      "美元估价",
      "只加总正美元金额，最后取整到美分。这些条目对应 " +
        rate +
        "% 的 Token。日汇总可能含未标价请求，不推算实付或订阅费",
      { quotedPct: rate, quotedTokens: a.quotedTokens, total: a.tokens },
      "estimated",
    );
  }
  if (a.paid) {
    const currency = { CNY: "元", USD: "美元", GBP: "英镑", HKD: "港元", EUR: "欧元", JPY: "日元" }[a.paid.currency];
    add(
      "paid",
      "money",
      a.paid.cents / 100,
      currency + "实付",
      "由用户填写的当年实付金额。按原币种展示，未与模型估价相加",
      { days: a.days },
      "reported",
    );
  }
  const day = a.peak;
  const peak = compact(day.tokens);
  const previous = a.months.find((m) => m.month === md(day.date).month - 1 && m.month > first.month);
  const more =
    previous && day.tokens > previous.tokens ? percent(day.tokens - previous.tokens, previous.tokens) : undefined;
  add(
    "peak",
    "peak",
    percent(day.tokens, a.tokens)!,
    "% 的年用量",
    "单日 Token 峰值占本期累计量的比例。当天 " +
      fmt(day.tokens) +
      " Token，" +
      fmt(day.records) +
      record +
      (previous && more ? "。对比上月有记录的 " + previous.days + " 天合计 " + fmt(previous.tokens) + " Token" : ""),
    {
      ...md(day.date),
      tokens: day.tokens,
      records: day.records,
      days: a.days,
      total: a.tokens,
      native: Number(a.ledger === "native" || a.ledger === "combined"),
      ...(previous && more ? { priorMonth: previous.month, priorTokens: previous.tokens, morePct: more } : {}),
    },
  );
  add("peakTokens", "peak", peak.value, peak.unit, "单日 Token 用量的最高值，包含缓存。并列取最早一天", {
    ...md(day.date),
    records: day.records,
    total: day.tokens,
  });
  if (a.months.length > 1) {
    const m = maxBy(a.months, (m) => m.tokens)!;
    add(
      "month",
      "season",
      percent(m.tokens, a.tokens)!,
      "% 的年用量",
      "按自然月累计 Token，比较有记录月份，最后一月可能未满",
      { month: m.month, tokens: m.tokens, records: m.records, days: m.days, months: a.months.length },
    );
  }
  if (a.streak > 1)
    add("streak", "days", a.streak, "天连签", "仅按有正用量的连续自然日计算，不代表本人在线", { days: a.days });
  if (a.output)
    add("output", "output", a.output, "输出 Token", "用量中的输出 Token，可能包含推理，不能换算为用户读到的字数", {
      input,
      ratio: Math.round((10 * input) / a.output) / 10,
    });
  return list;
}
export function makeReceipt(a: Annual): Receipt {
  const { ledger, tokens, records, days, weekends, streak, models, estimatedCents, paid } = a;
  const first = models[0];
  return {
    ledger,
    tokens,
    records,
    days,
    weekends,
    streak,
    ...(first?.name ? { top: { name: first.name, records: first.records } } : {}),
    ...(paid ? { paid } : estimatedCents != null ? { estimatedCents, quotedPct: percent(a.quotedTokens, tokens) } : {}),
  };
}

export function hideCost(r: Receipt): Receipt {
  const { ledger, tokens, records, days, weekends, streak, top } = r;
  return { ledger, tokens, records, days, weekends, streak, ...(top ? { top } : {}), hiddenCost: true };
}

export function balanced(a: Annual, year: number) {
  const totals = (rows: { records: number; tokens: number }[]) =>
    rows.reduce((n, r) => n + r.tokens, 0) === a.tokens && rows.reduce((n, r) => n + r.records, 0) === a.records;
  return (
    a.tokens === a.fresh + a.read + a.write + a.output + a.unsplit &&
    a.quotedTokens <= a.tokens &&
    a.modelRecords <= a.records &&
    a.days > 0 &&
    a.days <= a.span &&
    a.weekends <= a.days &&
    a.streak > 0 &&
    a.streak <= a.days &&
    a.first.startsWith(year + "-") &&
    a.last.startsWith(year + "-") &&
    a.span === (Date.parse(a.last) - Date.parse(a.first)) / 86400000 + 1 &&
    a.first <= a.peak.date &&
    a.peak.date <= a.last &&
    a.peak.tokens <= a.tokens &&
    a.peak.records <= a.records &&
    totals(a.months) &&
    totals(a.clients) &&
    a.months.reduce((days, m) => days + m.days, 0) === a.days &&
    a.months.every((m, i) => m.days > 0 && (!i || m.month > a.months[i - 1].month)) &&
    a.models.reduce((n, m) => n + m.records, 0) <= a.modelRecords &&
    a.models.every((m, i) => m.days <= a.days && (!i || m.records <= a.models[i - 1].records))
  );
}
