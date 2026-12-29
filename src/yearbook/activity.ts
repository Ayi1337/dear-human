import { hash, text, uint, type Row, type Period } from "../collect/io.js";
import { modelKey } from "../collect/ledger.js";
import { counter, type Turn } from "../collect/turn.js";
import { maxBy, unique } from "../collect/book.js";
import type { Media, TurnRow } from "./schema.js";

type Message = { time: number; thread: string; key?: string; firstUsage?: { time: number; tokens: number } };
type First = { model: string; time: number; explicit: boolean };
export type Reading = { at: number; group: string; used: number; deadline: number };
type Image = {
  at: number;
  start: number;
  end: number;
  key: string;
  pos: number;
  path?: string;
  model?: string;
  alpha?: boolean;
};
type ModelEvidence = { context: Set<string>; actual: Set<string> };
const publicName = (s?: string) => (s && !s.startsWith("@") && s !== "codex-auto-review" ? s : undefined);
const knownMcp = new Set([
  "node_repl",
  "cua_repl",
  "xcodebuildmcp",
  "playwright",
  "github",
  "figma",
  "filesystem",
  "context7",
  "codex_app",
  "image_gen",
]);
const count = <T>(a: T[], fn: (v: T) => unknown) => a.filter(fn).length;
function duration(pics: Image[]) {
  if (!pics.length || pics.some((p) => !p.start || p.end <= p.start)) return;
  const edges = pics
    .flatMap((p) => [
      [p.start, 1],
      [p.end, -1],
    ])
    .sort(([a, k], [b, v]) => a - b || k - v);
  let peak = 0,
    n = 0;
  for (const [, delta] of edges) peak = Math.max(peak, (n += delta));
  return {
    wall: Math.round((edges.at(-1)![0] - edges[0][0]) / 1000),
    sum: Math.round(pics.reduce((v, p) => v + p.end - p.start, 0) / 1000),
    parallel: peak,
  };
}
function burst(pics: Image[]) {
  const times = pics
    .map((p) => p.end || p.at)
    .filter(Boolean)
    .sort((a, b) => a - b);
  let i = 0,
    n = 0;
  times.forEach((t, j) => {
    while (times[i] <= t - 600000) i++;
    n = Math.max(n, j - i + 1);
  });
  return n;
}

export class Activity {
  user: Message[] = [];
  claude = new Set<number>();
  starts: number[] = [];
  firsts = new Map<string, First>();
  readings: Reading[] = [];
  agy?: Media["agy"];
  claudeReads = 0;
  private models = new Map<string, ModelEvidence>();
  private images: Image[] = [];
  private seen = new Set<string>();
  private mcp: { key: string; server: string; pair?: string; name?: string }[] = [];
  private views = new Map<string, number>();
  private partial = 0;
  private failed = 0;
  constructor(readonly period: Period) {}
  assign(key: string, model: string | undefined, time: number, explicit: boolean) {
    const name = publicName(model);
    if (!name) return;
    const old = this.firsts.get(name);
    if (!old || time < old.time || (time === old.time && explicit))
      this.firsts.set(name, { model: name, time, explicit });
    const e = this.models.get(key) ?? { context: new Set<string>(), actual: new Set<string>() };
    (explicit ? e.actual : e.context).add(name);
    this.models.set(key, e);
  }
  projection(key: string, kind: string, ordinal: number, x: Row, r: Row, status: string, direct: boolean) {
    if (kind === "imageGeneration" && x.status === "completed") {
      const id = text(r.item_id) || key + "#" + ordinal;
      if (this.seen.has(id)) return;
      this.seen.add(id);
      const model = publicName(modelKey(x.imageModel));
      this.images.push({
        at: uint(r.created_at_ms),
        start: uint(r.started_at_ms),
        end: uint(r.completed_at_ms),
        key,
        pos: ordinal,
        path: text(x.savedPath) ? hash(x.savedPath) : undefined,
        model,
        alpha: x.alpha === 1 ? true : x.alpha === 0 ? false : undefined,
      });
      if (status === "interrupted") this.partial++;
      if (status === "failed") this.failed++;
    }
    if (!direct || status !== "completed") return;
    if (kind === "imageView" && text(x.path)) {
      const vk = key + hash(x.path);
      this.views.set(vk, Math.max(this.views.get(vk) ?? -1, ordinal));
    }
    if (kind === "mcpToolCall" && text(x.server)) {
      const server = text(x.server).toLowerCase();
      this.mcp.push({
        key,
        server: hash(server),
        pair: text(x.tool) ? hash(server + "\0" + x.tool) : undefined,
        name: knownMcp.has(server) ? server.replaceAll("_", "-") : undefined,
      });
    }
  }
  summarize(all: Turn[]) {
    const rows = new Map<string, TurnRow>(),
      completed = all.filter((t) => t.status === "completed");
    const ids = new Set<string>();
    for (const t of completed) {
      const key = t.thread + "." + t.turn;
      ids.add(key);
      if (t.start && this.period.has(t.start)) this.starts.push(t.start);
      const e = this.models.get(key);
      const tags = e?.actual.size ? e.actual : e?.context;
      const model = tags?.size === 1 ? [...tags][0] : null;
      const month = +this.period.day(t.end).slice(5, 7);
      const index = month + "." + model;
      const r = rows.get(index) ?? { month, model, count: 0, explicit: 0, draws: 0, images: 0, inputs: 0, tools: 0 };
      r.count++;
      r.explicit += Number(!!model && !!e?.actual.size);
      r.draws += Number(t.images > 0);
      r.images += t.images;
      r.inputs += t.input.length;
      r.tools += t.tools;
      rows.set(index, r);
    }
    const mcp = this.mcp.filter((t) => ids.has(t.key)),
      services = new Map<string, number>(),
      servers = new Map<string, number>();
    for (const t of mcp) {
      if (t.name) counter(services, t.name);
      if (t.server) counter(servers, t.server);
    }
    const gen = completed.filter((t) => t.images > 0),
      peak = maxBy(gen, (t) => t.images);
    const pics = this.images.filter((p) => ids.has(p.key));
    const confirmed = pics.filter((p) => p.path && (this.views.get(p.key + p.path) ?? -1) > p.pos);
    const backends = new Map<string, number>();
    for (const pic of this.images) if (pic.model) counter(backends, pic.model);
    const sum = (fn: (t: Turn) => number) => completed.reduce((v, t) => v + fn(t), 0);
    const media: Media = {
      closed: this.images.length,
      interrupted: this.partial,
      failed: this.failed,
      backends: [...backends]
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
      direct: sum((t) => t.images),
      turns: gen.length,
      threads: unique(gen.map((t) => t.thread)),
      days: unique(gen.map((t) => this.period.day(t.end))),
      views: sum((t) => t.views),
      inputs: sum((t) => t.attachments),
      viewTurns: count(completed, (t) => t.views),
      inputTurns: count(completed, (t) => t.attachments),
      allThree: count(gen, (t) => t.attachments && t.views),
      viewAndDraw: count(gen, (t) => t.views),
      confirmed: unique(confirmed.map((p) => p.key)),
      checked: confirmed.length,
      transparent: count(pics, (p) => p.alpha === true),
      opaque: count(pics, (p) => p.alpha === false),
      mcp: sum((t) => t.mcp),
      servers: servers.size,
      topCalls: [...servers.values()]
        .sort((a, b) => b - a)
        .slice(0, 3)
        .reduce((a, b) => a + b, 0),
      pairs: unique(mcp.filter((t) => t.pair).map((t) => t.pair)),
      top: [...services]
        .sort(([, a], [, b]) => b - a)
        .slice(0, 3)
        .map(([name, count]) => ({ name, count })),
      agy: this.agy,
      claudeReads: this.claudeReads,
    };
    if (peak) {
      const date = this.period.day(peak.end),
        group = pics.filter((p) => p.key === peak.thread + "." + peak.turn);
      media.peak = {
        date,
        images: peak.images,
        commands: peak.commands,
        views: peak.views,
        burst: burst(group),
        monthImages: sum((t) => (this.period.day(t.end).startsWith(date.slice(0, 7)) ? t.images : 0)),
        duration: group.length === peak.images ? duration(group) : undefined,
      };
    }
    return {
      turns: [...rows.values()].sort((a, b) => a.month - b.month || String(a.model).localeCompare(String(b.model))),
      media,
    };
  }
}
