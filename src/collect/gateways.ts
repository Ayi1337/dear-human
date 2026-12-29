import { join } from "node:path";
import { Book, count, groups, maxBy, unique } from "./book.js";
import { find, hash, jsonLines, Period, readDB, select, stamp, Stats, text, uint, type Row } from "./io.js";
import { high } from "./turn.js";
import { Ledger, modelKey } from "./ledger.js";
import { SwitchLedger, switchColumns } from "./switch-ledger.js";

type Claude = { dates: Set<string>; cacheDays: Set<string>; messages: number };

export function ccSwitch(path: string, period: Period, stats: Stats, book: Book, ledger: Ledger, cc?: Claude) {
  const totals = new SwitchLedger(stats);
  const archive = new Map<string, number>(),
    proxyHours = new Map<number, number[]>();
  let proxy = 0,
    other = 0,
    switches = 0,
    known = 0,
    historic = false,
    details = false;
  const requestIds = new Set<string>();
  readDB(path, stats, (db) => {
    const roll = select(db, "usage_daily_rollups", ["date", "provider_id", "request_count", ...switchColumns]);
    if (roll) {
      historic = true;
      for (const r of roll.iterate()) {
        const day = text(r.date);
        if (!period.includesDay(day) || day >= period.day(period.until) || !uint(r.request_count)) continue;
        stats.add(day);
        totals.add(r, day);
        if (r.app_type === "claude" && r.provider_id === "_session") {
          archive.set(day, (archive.get(day) ?? 0) + uint(r.request_count));
        }
      }
    }
    const logs = select(db, "proxy_request_logs", [
      "data_source",
      "provider_id",
      "created_at",
      "request_id",
      "status_code",
      ...switchColumns,
      "pricing_model",
      "request_model",
    ]);
    if (!logs) return;
    const hasSource = db
      .prepare("PRAGMA table_info(proxy_request_logs)")
      .all()
      .some((r) => r.name === "data_source");
    details = hasSource;
    if (!hasSource) stats.issue("unknownOrigin");
    for (const r of logs.iterate()) {
      const time = stamp(r.created_at);
      if (!period.has(time)) continue;
      stats.add(period.day(time));
      totals.add(r, period.day(time), time);
      if (!hasSource || (r.data_source !== null && r.data_source !== "proxy") || text(r.provider_id).startsWith("_")) {
        other++;
        continue;
      }
      const id = text(r.request_id);
      if (!id || requestIds.has(id) || !uint(r.status_code)) continue;
      requestIds.add(id);
      proxy++;
      const h = period.hour(time);
      if (!proxyHours.has(h)) proxyHours.set(h, []);
      proxyHours.get(h)!.push(Number(r.status_code));
      if (
        Number(r.status_code) >= 200 &&
        Number(r.status_code) < 300 &&
        r.model &&
        r.pricing_model &&
        r.request_model
      ) {
        known++;
        if (unique([r.model, r.pricing_model, r.request_model]) === 3) switches++;
      }
    }
  });
  totals.finish(ledger);
  const offer = book.at("cc-switch", `CC Switch · 本期留存的 ${proxy} 条可识别代理请求`);
  book.overview.ccSwitch = { proxy, excluded: other, claudeArchiveDays: archive.size };
  if (archive.size)
    book.at("cc-switch", "CC Switch · Claude 日归档", "recovered")(
      "history.archive",
      "receipt",
      "Claude 日汇总里的历史请求数，未与其他来源相加",
      "条用量记录",
      [...archive.values()].reduce((a, b) => a + b, 0),
      { days: archive.size },
    );
  if (other)
    book.at("cc-switch", "CC Switch · 当前留存明细", "recovered")(
      "history.mirrors",
      "mirrors",
      "导入的会话用量或来源不明确的明细。未用于评估代理成功率",
      "条留存明细",
      other,
    );
  if (details && stats.rows)
    offer(
      "history.trueProxy",
      "proxy",
      "按代理标记与旧版 NULL 口径，排除会话回填。零样本无法判断成功率",
      "条代理记录",
      proxy,
      {
        excluded: other,
      },
    );
  if (known)
    offer(
      "proxy.priceMask",
      "stage",
      "真实代理成功请求中，请求、记录与计价三个名称两两不同。不推断物理模型数",
      "张三名小票",
      switches,
      { known },
    );
  const rates = [...proxyHours].filter(([, v]) => v.length >= 30 && v.includes(429));
  const busiest = maxBy(rates, ([, v]) => v.filter((s) => s === 429).length / v.length);
  if (busiest)
    offer("proxy.busyHour", "traffic", "每小时档至少三十个样本，取 HTTP 429 占比最高的当地小时", "点", busiest[0], {
      requests: busiest[1].length,
      limited: busiest[1].filter((s) => s === 429).length,
    });
  if (cc && historic && archive.size) {
    const history = book.at("cc-switch", `CC Switch 的 Claude 日归档和本机 Claude 记录 · ${period.zone}`, "recovered");
    const lost = [...archive.keys()].filter((day) => !cc.dates.has(day));
    const same = [...cc.dates].reduce((n, d) => n + (archive.get(d) ?? 0), 0);
    const extra = lost.reduce((n, d) => n + archive.get(d)!, 0);
    const union = new Set([...archive.keys(), ...cc.dates]);
    const extraCache = [...cc.cacheDays].filter((d) => !union.has(d)).length;
    if (lost.length)
      history(
        "history.extraDays",
        "receipt",
        "只补原生正用量日以外的日汇总。能找回计数，不能还原会话",
        "天",
        lost.length,
        { rows: extra, nativeDays: cc.dates.size },
      );
    if (same > 0 && same === cc.messages)
      history(
        "history.sameRows",
        "receipt",
        "在原生用量覆盖的日期上，两边的合计数相等。不能逐笔匹配，不相加",
        "条记录",
        same,
      );
    if (extraCache)
      history(
        "history.extraCacheDays",
        "receipt",
        "活动缓存超出原生命中日和 CC Switch 日汇总的日期数",
        "天",
        extraCache,
      );
    history(
      "history.anyDays",
      "receipt",
      "原生用量、客户端活动缓存和归档日期的并集，信号强度不同",
      "个日期",
      union.size + extraCache,
    );
    Object.assign(book.overview.ccSwitch, { extraClaudeDays: lost.length, extraClaudeRequests: extra });
  }
}

type Route = {
  entry: Parameters<Ledger["add"]>[0];
  id: string;
  handed: boolean;
  status: number;
  tries: number;
  requested?: string;
  served?: string;
  queue?: number;
  retry?: number;
  delay?: number;
  tier?: boolean;
  converted?: boolean;
  bytes?: number;
  long?: number;
};
const measured = (x: unknown) => (typeof x === "number" && x >= 0 && Number.isFinite(x) ? x : undefined);
function protocol(s: string) {
  if (s.includes("/responses")) return "responses";
  if (s.includes("/chat/completions")) return "chat";
  if (s.includes("/messages")) return "messages";
  if (s.includes("generateContent")) return "generate";
  return;
}
function observation(r: Row, stats: Stats, day: string): Route | undefined {
  if ((r.source && r.source !== "through") || r.rejected || (!r.provider && r.status >= 400) || r.computer) return;
  if (!uint(r.status)) return;
  const id = r.route_id;
  if (!(uint(id) || /^[1-9]\d*$/.test(text(id)))) {
    stats.issue("unknownRoute");
    return;
  }
  const a = measured(r.first_text_ms),
    b = measured(r.ttft_ms);
  const [from, to] = text(r.ep)
    .split(/\s*(?:→|->)\s*/)
    .map(protocol);
  const requested = text(r.req).trim().toLowerCase(),
    served = text(r.served).trim().toLowerCase();
  return {
    entry: {
      day,
      client: "magpie",
      time: stamp(r.t),
      model: modelKey(r.served) ?? modelKey(r.model),
      fresh: uint(r.in),
      output: uint(r.out),
      read: uint(r.cache_read),
      write: uint(r.cache_write),
      usd: r.cost,
    },
    id: hash(String(id)),
    handed: r.handed_on === true,
    status: r.status,
    tries: uint(r.tries),
    requested: requested ? hash(requested) : undefined,
    served: served ? hash(served) : undefined,
    tier: r.tier_asked && r.tier_served ? r.tier_asked !== r.tier_served : undefined,
    queue: b ? measured(r.queued_ms) : undefined,
    retry: measured(r.retried_ms),
    bytes: measured(r.up_bytes),
    long: measured(r.cache_write_1h) != null && r.cache_write_1h <= r.cache_write ? r.cache_write_1h : undefined,
    converted: from && to ? from !== to : undefined,
    delay: a && b && a >= b ? a - b : undefined,
  };
}

export async function magpie(dir: string, period: Period, stats: Stats, book: Book, ledger: Ledger) {
  const paths = [
    ...find(join(dir, "usage-archive"), 0, /^usage-\d+\.jsonl(?:\.gz)?$/, stats),
    ...find(dir, 0, /^usage\.jsonl$/, stats),
  ];
  const obs = new Map<string, Route>();
  for (const path of paths) {
    stats.files++;
    try {
      await jsonLines(path, stats, (r) => {
        const t = stamp(r.t);
        if (!period.has(t)) return;
        const item = observation(r, stats, period.day(t));
        if (!item) return;
        const key = hash(
          JSON.stringify([item.id, t, r.rid, r.response_id, item.status, item.handed, r.provider, r.model]),
        );
        if (!obs.has(key)) {
          stats.add(period.day(t));
          obs.set(key, item);
        }
      });
    } catch {
      stats.issue("unreadableFiles");
    }
  }
  const final: Route[] = [];
  for (const g of groups(obs.values(), (x) => x.id)) {
    const f = g.filter((r) => !r.handed);
    if (f.length !== 1) {
      stats.issue("ambiguousRoute");
      continue;
    }
    const r = f[0];
    ledger.add(r.entry);
    final.push({ ...r, tries: Math.max(r.tries, g.length) });
  }
  const ok = final.filter((r) => r.status >= 200 && r.status < 300);
  book.overview.magpie = { routes: final.length, answered: ok.length, attemptRows: obs.size };
  if (!final.length) return;
  const add = book.at("magpie", `Magpie · ${final.length} 个可辨认的本地逻辑请求`);
  add(
    "route.requests",
    "gateway",
    "仅统计唯一终局的网关路由。测试、回填、客户端上报、拒绝和同步副本均已排除",
    "次请求",
    final.length,
  );
  add(
    "route.saved",
    "relay",
    "最终成功，且有多次尝试或明确转交记录。按 route_id 去重",
    "次接力",
    count(ok, (r) => r.tries > 1),
  );
  const tries = high(final.map((r) => r.tries));
  if (tries > 1) add("route.recordTries", "relay", "同一请求的尝试数峰值，不表示不同供应商数", "次尝试", tries);
  const names = ok.filter((r) => r.requested && r.served);
  if (names.length) {
    const diffs = names.filter((r) => r.requested !== r.served);
    add(
      "route.aliasPairs",
      "stage",
      "请求名称与响应声明名不同的组合数。别名可能指同一模型",
      "种组合",
      unique(diffs.map((r) => r.requested + "." + r.served)),
    );
    add(
      "route.lineup",
      "stage",
      "同一请求名对应的不同响应声明名数量峰值",
      "个响应名",
      high(groups(names, (r) => r.requested).map((g) => unique(g.map((r) => r.served)))),
    );
  }
  const total = (g: Route[], k: "queue" | "retry" | "bytes" | "long", div: number) => {
    const v = g.flatMap((r) => r[k] ?? []);
    return v.length ? Math.round((v.reduce((a, b) => a + b, 0) * 100) / div) / 100 : undefined;
  };
  add(
    "route.queueSeconds",
    "queue",
    "成功终局中，首内容时间为正的流式请求累计排队时间。可能并行，不是个人等待时长",
    "秒",
    total(ok, "queue", 1000),
  );
  add(
    "route.retryMinutes",
    "queue",
    "有网关重试开销的终局累计。没有叠加每次尝试的总用时",
    "分钟",
    total(final, "retry", 60000),
  );
  add(
    "route.outboundGiB",
    "bytes",
    "按有记录的终局统计上传字节，含重发，每 GiB 为二的三十次方字节",
    "GiB",
    total(final, "bytes", 2 ** 30),
  );
  add(
    "route.cacheWriter",
    "cacheTTL",
    "有记录且不超过总缓存写入的一小时缓存写入量，不代表命中",
    "Token",
    total(final, "long", 1),
  );
  const gaps = ok.flatMap((r) => r.delay ?? []).sort((a, b) => a - b);
  if (gaps.length >= 30)
    add(
      "route.stageFrightSec",
      "queue",
      "首次内容与首次文字间隔的第 95 百分位，不等同于思考时间",
      "秒",
      gaps[Math.ceil(gaps.length * 0.95) - 1] / 1000,
      { samples: gaps.length },
    );
  if (ok.some((r) => r.tier != null))
    add(
      "route.tierPairs",
      "stage",
      "请求与响应明确声明了不同等级，方向及价格未知",
      "次变动",
      count(ok, (r) => r.tier),
    );
  if (ok.some((r) => r.converted != null))
    add(
      "route.roundTrip",
      "translator",
      "入口与出口协议族可识别且不同的成功终局",
      "次转译",
      count(ok, (r) => r.converted),
    );
}
