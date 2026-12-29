import type { Activity, Reading } from "./activity.js";
import type { Day, Resets, Yearbook } from "./schema.js";
import type { Timed } from "../collect/ledger.js";
import { groups, maxBy, unique } from "../collect/book.js";

const day = 86400000;
const post = (id: string) => Number(BigInt(id) >> 22n) + 1288834974657;
const roundSecond = (ms: number) => Math.floor(ms / 1000) * 1000;

// 只表示公开发帖时刻，型号按完整名称匹配。与个人可用时间、实际到账时间分开。
const launches: [string, string[]][] = [
  ["2047376561205325845", ["gpt-5.5"]],
  ["2075271421149020426", ["gpt-5.6-sol", "gpt-5.6-terra", "gpt-5.6-luna"]],
  ["2095595741528125780", ["gpt-6-astra"]],
  ["2102460975790137662", ["gpt-6-sol", "gpt-6-luna"]],
  ["2104986129686741046", ["gpt-6.1-sol"]],
  ["2114780720170164735", ["gpt-6.1-terra"]],
  ["2122750124543926515", ["gpt-6.2-astra", "gpt-6.2-sol"]],
  ["2131466959531442389", ["gpt-6.3-astra"]],
];
const announcements = [
  ["2131494304573215049", "2026-12-12T04:00Z", "2131602423676641488"],
  ["2134162240869916889", "2026-12-20T00:00Z", "2134413765903069224"],
  ["2136547424890200433", "2026-12-25T21:00Z", "2136595292728484104"],
];
export const references = {
  release: launches.map(([id]) => ({ at: post(id), url: "https://x.com/OpenAI/status/" + id })),
  resets: announcements.map(([id, , update]) => ({
    at: roundSecond(post(id)),
    url: "https://x.com/thsottiaux/status/" + id,
    update: "https://x.com/thsottiaux/status/" + update,
  })),
  timeline: "https://learn.chatgpt.com/docs/changelog",
  policy: "https://help.openai.com/en/articles/20001498-how-resets-work-in-codex",
  archive: "https://retroaitracker.com/codex/resets/2026-12",
};

export function releaseHistory(a: Activity, rows: Day[]): Yearbook["launches"] {
  const out: Yearbook["launches"] = [];
  const p = a.period;
  const usage = rows.filter((t) => t.model !== "codex-auto-review");
  if (!usage.length) return out;
  const from = usage[0].date;
  for (const [id, labels] of launches) {
    const announced = post(id);
    if (!p.has(announced)) continue;
    for (const model of labels) {
      const use = a.firsts.get(model);
      if (!use || use.time < announced) continue;
      const first = use.time;
      const date = p.day(first),
        billed = usage.find((t) => t.model === model);
      if (!billed || billed.date !== date) continue;
      const windows = [
        [0, 7],
        [7, 14],
        [14, 28],
      ].map(([start, end]) => {
        const lo = Date.parse(date) + day * start,
          hi = Date.parse(date) + day * end;
        if (hi > Date.parse(p.day(p.until))) return null;
        const items = usage.filter((t) => Date.parse(t.date) >= lo && Date.parse(t.date) < hi);
        if (!items.length) return null;
        const part = items.filter((t) => t.model === model);
        return {
          records: part.reduce((n, r) => n + r.records, 0),
          total: items.reduce((n, r) => n + r.records, 0),
          days: unique(part.map((t) => t.date)),
        };
      });
      out.push({ model, first, announced, explicit: use.explicit, censored: from >= p.day(announced), windows });
    }
  }
  return out;
}

function transitions(rows: Reading[]) {
  const out: { high: Reading; low: Reading; first: Reading }[] = [];
  const distinct = (rs: Reading[]) => unique(rs.map((r) => roundSecond(r.at))) >= 3;
  for (let i = 1; i < rows.length; i++) {
    const high = rows[i - 1],
      low = rows[i];
    if (
      !high.deadline ||
      high.used < 10 ||
      low.used > 3 ||
      low.at - high.at > 600000 ||
      low.at <= high.at ||
      low.deadline - high.deadline <= 60000
    )
      continue;
    let l = i - 1,
      r = i;
    while (l > 0 && rows[l - 1].at >= low.at - 600000) l--;
    while (r < rows.length && rows[r].at < low.at + 600000) r++;
    const before = rows.slice(l, i),
      after = rows.slice(i, r);
    if (!distinct(before) || !distinct(after)) continue;
    const same = (a: Reading, b: Reading) => Math.abs(a.deadline - b.deadline) <= 120000;
    if (
      before.filter((x) => same(x, high) && x.used >= 10).length < before.length * 0.9 ||
      after.some((x) => !same(x, low) || x.used > 8)
    )
      continue;
    if (out.length && low.at - out.at(-1)!.low.at < 3600000) continue;
    const first = before.find((x) => same(x, low) && x.used <= 3) ?? low;
    out.push({ high, low, first });
  }
  return out;
}

function median(values: number[]) {
  values.sort((a, b) => a - b);
  const mid = Math.floor(values.length / 2);
  return values.length % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2;
}
export function quota(a: Activity, details: Timed[]): Resets {
  const p = a.period;
  const main =
    maxBy(
      groups(a.readings, (r) => r.group),
      (x) => x.length,
    ) ?? [];
  main.sort((a, b) => a.at - b.at);
  const full = main.filter((t) => t.used === 100),
    changes = transitions(main);
  const data: Resets = {
    days: unique(main.map((t) => p.day(t.at))),
    fullDates: unique(full.map((t) => p.day(t.at))),
    fullSamples: full.length,
    transitions: changes.length,
    flips: changes.map((c) => ({ old: c.high.at, low: c.low.at, before: c.high.used, after: c.low.used })),
    resets: [],
  };
  const rows = details.filter((t) => t.client === "codex").sort((x, y) => x.time - y.time);
  if (!rows.length) return data;
  const sample = (from: number, end: number) => {
    let records = 0,
      tokens = 0;
    for (const t of rows) {
      if (t.time >= end) break;
      if (t.time >= from) {
        records++;
        tokens += t.tokens;
      }
    }
    return { records, tokens };
  };
  for (const [announcement, by, reply] of announcements) {
    const start = roundSecond(post(announcement)),
      update = roundSecond(post(reply)),
      target = Date.parse(by);
    if (!p.has(start) || !p.has(update) || rows[0].time > start || rows.at(-1)!.time < update) continue;
    const turn = changes.find((c) => c.low.at >= start && c.low.at <= update + 600000 && c.high.at >= start);
    const early = turn && turn.first.at <= update;
    const bracket = turn && !early && turn.high.at < update;
    const end = roundSecond(early ? turn.first.at : bracket ? turn.high.at : update);
    if (end <= start) continue;
    const length = end - start,
      inside = sample(start, end),
      controls = [];
    for (let i = 1; i <= 14; i++) {
      const offset = i * day,
        then = start - offset;
      if (then < rows[0].time) break;
      if (p.minute(then) !== p.minute(start) || p.minute(end - offset) !== p.minute(end)) continue;
      controls.push(sample(then, end - offset));
    }
    const active = controls.filter((v) => v.records);
    const selected = (at: number) => at >= start && at < end;
    data.resets.push({
      start,
      target,
      update,
      end,
      endType: early ? "zero" : bracket ? "previous" : "update",
      low: turn?.first.at,
      stable: turn?.low.at,
      old: turn?.high.at,
      oldPercent: turn?.high.used,
      atTarget: target <= rows.at(-1)!.time ? sample(start, target) : undefined,
      before: sample(start - length, start),
      inside,
      after: sample(end, end + length),
      messages: a.user.filter((t) => selected(t.time)).length,
      starts: a.starts.filter(selected).length,
      days: controls.length,
      active: active.length,
      median: active.length
        ? { records: median(active.map((v) => v.records)), tokens: median(active.map((v) => v.tokens)) }
        : undefined,
    });
  }
  return data;
}
