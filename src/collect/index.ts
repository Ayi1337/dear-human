import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { factsSchema, sources, type LedgerName, type Paid, type Source } from "../types.js";
import { Activity } from "../yearbook/activity.js";
import { yearbookFacts } from "../yearbook/facts.js";
import { clock } from "../yearbook/clock.js";
import { quota, releaseHistory } from "../yearbook/events.js";
import { Ledger, chooseLedger } from "./ledger.js";
import { annualFacts } from "./annual.js";
import { Book } from "./book.js";
import { analyze } from "./behavior.js";
import { codex } from "./codex.js";
import { claude } from "./claude.js";
import { ccSwitch, magpie } from "./gateways.js";
import { Cache, Period, Stats } from "./io.js";
import { Agent, Paths } from "./agents/base.js";
import { agentFacts } from "./agents/facts.js";
import { clientIds, type Client } from "./agents/catalog.js";
import { agy, grok, deepseek } from "./agents/trajectories.js";
import { databases } from "./agents/databases.js";
import { opencode } from "./agents/opencode.js";
import { gemini, kimi, pi, threads, workbuddy } from "./agents/chats.js";
import { tasks, vscode } from "./agents/editors.js";
import { cursor } from "./agents/cursor.js";
import { cli } from "./agents/cli.js";
import { recover } from "./agents/t3.js";

type Options = {
  year: number;
  timeZone: string;
  until?: number;
  home?: string;
  cache?: string;
  cursorCsv?: string;
  sources?: Source[];
  phrases?: boolean;
  ledger?: LedgerName;
  paid?: Paid;
  progress?: (msg: string) => void;
};
export async function collect(o: Options) {
  if (o.home != null && !o.home.trim()) throw new Error("--home 不能为空。");
  const home = o.home ?? homedir();
  const env = o.home == null ? process.env : {};
  const enabled = new Set(o.sources ?? sources);
  const stats = new Map<Source, Stats>();
  const period = new Period(o.year, o.timeZone, o.until ?? Date.now());
  const book = new Book();
  const activity = new Activity(period);
  let turns: Awaited<ReturnType<typeof codex>>["turns"] = [];
  const native = new Ledger("native"),
    gateway = new Ledger("magpie"),
    history = new Ledger("cc-switch");
  const cache = new Cache(enabled.has("codex") || enabled.has("trae") ? o.cache : undefined, o.progress);
  const start = (source: Source) => {
    o.progress?.("正在分析 " + source);
    const s = new Stats(source);
    stats.set(source, s);
    return s;
  };
  const paths = new Paths(home, env);
  const clients = new Map<Client, Agent>();
  function client(id: Client) {
    let a = clients.get(id);
    if (!a) {
      a = new Agent(id, period, enabled.has(id) ? start(id) : new Stats(id));
      clients.set(id, a);
    }
    return a;
  }
  try {
    if (enabled.has("codex")) {
      const root = env.CODEX_HOME || join(home, ".codex");
      const a = client("codex");
      const data = await codex(root, period, cache, !!o.phrases, a.stats, a, activity);
      turns = data.turns;
      analyze(book, data, period, !!o.phrases);
    }
    let cc;
    if (enabled.has("claude")) {
      const roots = [...(env.CLAUDE_CONFIG_DIR || "").split(","), join(home, ".claude"), join(home, ".config/claude")]
        .map((s) => s.trim())
        .filter(Boolean)
        .map((s) => resolve(s.replace(/^~\//, home + "/")));
      const a = client("claude");
      cc = await claude([...new Set(roots)], period, a.stats, book, a, activity);
    }
    if (enabled.has("cc-switch"))
      ccSwitch(join(home, ".cc-switch/cc-switch.db"), period, start("cc-switch"), book, history, cc);
    if (enabled.has("magpie"))
      await magpie(
        join(env.XDG_CONFIG_HOME || join(home, ".config"), "magpie"),
        period,
        start("magpie"),
        book,
        gateway,
      );
    for (const id of clientIds) {
      if (!enabled.has(id) || clients.has(id)) continue;
      const a = client(id);
      switch (id) {
        case "cursor":
          await cursor(a, paths, o.cursorCsv);
          break;
        case "copilot":
          await vscode(a, paths);
          await cli(a, paths);
          break;
        case "droid":
          await cli(a, paths);
          break;
        case "cline":
        case "roo":
          tasks(a, paths);
          break;
        case "gemini":
        case "qwen":
          await gemini(a, paths);
          break;
        case "pi":
        case "openclaw":
          await pi(a, paths);
          break;
        case "kimi":
          await kimi(a, paths);
          break;
        case "amp":
        case "codebuff":
          threads(a, paths);
          break;
        case "agy":
          activity.agy = await agy(a, paths);
          break;
        case "grok":
          await grok(a, paths);
          break;
        case "deepseek":
          await deepseek(a, paths);
          break;
        case "kilo":
          tasks(a, paths);
          await opencode(a, paths);
          break;
        case "opencode":
          await opencode(a, paths);
          break;
        case "workbuddy":
          await workbuddy(a, paths);
          break;
        case "trae": {
          const root = join(paths.root("TRAE_HOME", ".trae"), "cli");
          await codex(root, period, cache, false, a.stats, a, new Activity(period));
          break;
        }
        case "goose":
        case "hermes":
        case "zcode":
          databases(a, paths);
          break;
      }
    }
    if (enabled.has("t3")) recover(paths, start("t3"), client);
    const agents = [];
    for (const a of clients.values()) {
      native.include(a.ledger);
      if (a.stats.files || a.recovered || Object.keys(a.stats.issues).length) agents.push(a.snapshot());
    }
    clients.clear();
    const ledgers = [history, native, gateway];
    if (!o.ledger || o.ledger === "combined") {
      const combined = Ledger.combine(history, native, o.ledger === "combined");
      if (combined) ledgers.unshift(combined);
    }
    const annual = chooseLedger(ledgers, o.ledger, o.paid);
    const primary = ledgers.find((l) => l.name === annual?.ledger);
    const daily = primary?.daily() ?? [];
    const { media, turns: models } = activity.summarize(turns);
    const detail = primary?.times ?? [];
    const yearbook = {
      daily,
      turns: models,
      media,
      clock: clock(activity, new Set(daily.map((t) => t.date)), detail),
      launches: releaseHistory(activity, daily),
      quota: quota(activity, primary === history || primary?.clientLedgers?.codex === "cc-switch" ? history.times : []),
    };

    if (annual) book.highlights.push(...annualFacts(annual));
    agentFacts(book, agents, !!annual);
    book.highlights.push(...yearbookFacts(yearbook, annual, o.year, o.timeZone));
    o.progress?.("复用 " + cache.hits + " 份文件摘要");
    return factsSchema.parse({
      version: 1,
      year: o.year,
      timeZone: o.timeZone,
      until: new Date(period.until).toISOString(),
      phrases: !!o.phrases,
      agents,
      coverage: [...stats.values()].map((s) => s.result()),
      ...(annual ? { annual } : {}),
      yearbook,
      ...book,
    });
  } finally {
    cache.close();
  }
}
