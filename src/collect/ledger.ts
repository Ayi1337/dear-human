import { type Annual, type LedgerName, type Paid } from "../types.js";
import { hash, text } from "./io.js";
import type { Day } from "../yearbook/schema.js";

export type Timed = { time: number; client: string; tokens: number; model?: string };

type Counts = { tokens: number; records: number };
type Bucket = Counts & { dates: Set<string> };
type Entry = {
  day: string;
  client: string;
  model?: string;
  records?: number;
  fresh: number;
  read: number;
  write: number;
  output: number;
  unsplit?: number;
  usd?: unknown;
  time?: number;
};

// 模型别名可能含私有路由、项目名或账号。只输出已识别的系列和版本。
const family =
  /^(?:gpt|codex|chatgpt|claude|gemini|grok|deepseek|kimi|glm|qwen[0-9]?|llama|mistral|minimax|composer|o[1-9])(?:[-.]|$)/;
const part =
  /^(?:\d{1,8}[obx]?|\d{1,2}b|mini|micro|nano|turbo|codex|opus|sonnet|haiku|fable|pro|max|prime|plus|astra|terra|luna|sol|flash|lite|preview|high|xhigh|low|medium|instant|thinking|reasoner|reasoning|neon|hydrogen|carbon|tiered|latest|auto|review|code|chat|fast|swe|cog|build|image|coder|coding|instruct|exp|oss|spark|air|large|small|vl|omni|next|text|non|maverick|scout|\d{1,2}v|a\d{1,2}b|[korvm]\d+)$/;
export function modelKey(input: unknown) {
  const name = text(input).trim().split("/").at(-1)?.toLowerCase();
  if (!name || ["unknown", "default", "<synthetic>"].includes(name)) return;
  if (
    name.length <= 48 &&
    family.test(name) &&
    name
      .split(/[-.]/)
      .slice(1)
      .every((s) => part.test(s))
  )
    return name;
  return "@" + hash(name);
}

const dayNumber = (day: string) => Date.parse(day + "T00:00:00Z") / 86400000;
function merge(map: Map<string, Bucket>, key: string, day: string, tokens: number, records: number) {
  let g = map.get(key);
  if (!g) {
    g = { tokens: 0, records: 0, dates: new Set() };
    map.set(key, g);
  }
  g.tokens += tokens;
  g.records += records;
  g.dates.add(day);
}
function rank(map: Map<string, Bucket>) {
  return [...map]
    .sort(([a, x], [b, y]) => y.records - x.records || y.tokens - x.tokens || a.localeCompare(b))
    .map(([name, { dates, ...counts }]) => ({
      name: name.startsWith("@") ? null : name,
      ...counts,
      days: dates.size,
    }));
}

// 按美元小数点后十二位累计，最后才舍入到美分。
function price(v: unknown) {
  if (typeof v === "number" && Number.isFinite(v)) v = v.toFixed(12);
  if (typeof v !== "string" || !/^\d{1,14}(?:\.\d+)?$/.test(v)) return 0n;
  const [whole, fraction = ""] = v.split(".");
  return BigInt(whole + fraction.padEnd(12, "0").slice(0, 12));
}

export class Ledger {
  private cells = new Map<string, Day>();
  readonly times: Timed[] = [];
  private byDay = new Map<string, Counts>();
  private byMonth = new Map<string, Bucket>();
  private models = new Map<string, Bucket>();
  private apps = new Map<string, Bucket>();
  private cost = 0n;
  private prices = new Map<string, { usd: bigint; tokens: number }>();
  clientLedgers?: Annual["clientLedgers"];
  private sum = {
    tokens: 0,
    records: 0,
    fresh: 0,
    read: 0,
    write: 0,
    output: 0,
    unsplit: 0,
    quotedTokens: 0,
    modelRecords: 0,
  };
  constructor(readonly name: LedgerName) {}
  add(e: Entry) {
    const { day, client, model, records = 1, fresh, read, write, output, unsplit = 0 } = e;
    const tokens = fresh + read + write + output + unsplit;
    if (
      !tokens ||
      !records ||
      ![fresh, read, write, output, unsplit, records].every((n) => Number.isSafeInteger(n) && n >= 0) ||
      !Number.isSafeInteger(this.sum.tokens + tokens) ||
      !Number.isSafeInteger(this.sum.records + records)
    )
      return false;
    const key = JSON.stringify([day, client, model]);
    const cell = this.cells.get(key) ?? {
      date: day,
      client,
      model: model ?? null,
      records: 0,
      tokens: 0,
      fresh: 0,
      read: 0,
      output: 0,
      write: 0,
      unsplit: 0,
    };
    cell.records += records;
    cell.tokens += tokens;
    cell.fresh += fresh;
    cell.read += read;
    cell.write += write;
    cell.output += output;
    cell.unsplit += unsplit;
    this.cells.set(key, cell);
    if (e.time && records === 1) this.times.push({ time: e.time, client, model, tokens });
    const row = this.byDay.get(day) ?? { records: 0, tokens: 0 };
    row.records += records;
    row.tokens += tokens;
    this.byDay.set(day, row);
    const s = this.sum;
    s.records += records;
    s.tokens += tokens;
    s.fresh += fresh;
    s.output += output;
    s.read += read;
    s.write += write;
    s.unsplit += unsplit;
    merge(this.apps, client, day, tokens, records);
    merge(this.byMonth, day.slice(5, 7), day, tokens, records);
    if (model) {
      merge(this.models, model, day, tokens, records);
      s.modelRecords += records;
    }
    const usd = price(e.usd);
    if (usd > 0n) {
      this.charge(client, usd, tokens);
    }
    return true;
  }
  private charge(client: string, usd: bigint, tokens: number) {
    const old = this.prices.get(client);
    this.prices.set(client, { usd: (old?.usd ?? 0n) + usd, tokens: (old?.tokens ?? 0) + tokens });
    this.cost += usd;
    this.sum.quotedTokens += tokens;
  }
  include(other: Ledger, accept: (id: string) => boolean = () => true) {
    for (const cell of other.cells.values()) {
      if (!accept(cell.client)) continue;
      const { date, model, ...entry } = cell;
      this.add({ ...entry, day: date, model: model ?? undefined });
    }
    for (const time of other.times) if (accept(time.client)) this.times.push(time);
    for (const [client, price] of other.prices) if (accept(client)) this.charge(client, price.usd, price.tokens);
  }
  static combine(history: Ledger, native: Ledger, explicit = false) {
    if (!history.apps.size || !native.apps.size) return;
    const choices: NonNullable<Annual["clientLedgers"]> = {};
    // 认不出的客户端只会出现在 CC Switch 里，照原样计入，不参与挑选。
    const unknown = (id: string) => id.startsWith("@");
    for (const id of new Set([...history.apps.keys(), ...native.apps.keys()])) {
      if (unknown(id)) continue;
      const left = history.apps.get(id)?.dates.size ?? 0,
        right = native.apps.get(id)?.dates.size ?? 0;
      choices[id] = right > left ? "native" : "cc-switch";
    }
    if (!explicit && new Set(Object.values(choices)).size < 2) return;
    const out = new Ledger("combined");
    out.clientLedgers = choices;
    for (const src of [history, native])
      out.include(src, (id) => (unknown(id) ? src === history : choices[id] === src.name));
    return out;
  }
  totals() {
    const { records, tokens, quotedTokens } = this.sum;
    return {
      records,
      tokens,
      quotedTokens,
      ...(this.cost > 0n ? { estimatedCents: Number((this.cost + 5000000000n) / 10000000000n) } : {}),
    };
  }
  daily(): Day[] {
    const aliases = new Map<string, string>();
    function name(k: string) {
      if (!k.startsWith("@")) return k;
      if (!aliases.has(k)) aliases.set(k, "private-" + (aliases.size + 1));
      return aliases.get(k)!;
    }
    return [...this.cells.entries()]
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([, r]) => ({
        ...r,
        client: name(r.client),
        model: r.model && name(r.model),
      }));
  }
  coverage() {
    const { records, tokens } = this.sum;
    return { ledger: this.name, days: this.byDay.size, records, tokens };
  }
  report(others: Ledger[], paid?: Paid): Annual {
    const dates = [...this.byDay.keys()].sort();
    const first = dates[0],
      last = dates.at(-1)!;
    let previous = 0,
      streak = 0,
      run = 0,
      weekends = 0,
      peak = first;
    for (const date of dates) {
      const n = dayNumber(date);
      run = n === previous + 1 ? run + 1 : 1;
      previous = n;
      streak = Math.max(streak, run);
      if ((n + 3) % 7 >= 5) weekends++;
      if (this.byDay.get(date)!.tokens > this.byDay.get(peak)!.tokens) peak = date;
    }
    return {
      ...this.coverage(),
      ...this.sum,
      first,
      last,
      span: dayNumber(last) - dayNumber(first) + 1,
      weekends,
      streak,
      ...this.totals(),
      ...(paid ? { paid } : {}),
      peak: { date: peak, ...this.byDay.get(peak)! },
      months: [...this.byMonth]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([m, { dates, ...counts }]) => ({ month: Number(m), days: dates.size, ...counts })),
      modelCount: this.models.size,
      models: rank(this.models).slice(0, 5),
      clients: rank(this.apps),
      ...(this.clientLedgers ? { clientLedgers: this.clientLedgers } : {}),
      alternatives: others.filter((other) => other !== this && other.byDay.size).map((other) => other.coverage()),
    };
  }
}
export function chooseLedger(all: Ledger[], selected?: LedgerName, paid?: Paid) {
  const available = all.filter((l) => l.coverage().days && (!selected || selected === l.name));
  const best = available.sort((a, b) => b.coverage().days - a.coverage().days)[0];
  if (!best && (selected || paid)) throw new Error("指定范围没有可核对的用量。请检查 --ledger 和 --sources。");
  return best?.report(all, paid);
}
