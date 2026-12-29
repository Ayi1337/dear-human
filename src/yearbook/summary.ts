import { groups, unique } from "../collect/book.js";
import type { Day, Yearbook, TurnRow } from "./schema.js";
import type { Annual } from "../types.js";

export const isReview = (row: Day) => row.model === "codex-auto-review";
export const visible = (name: string | null): name is string => !!name && !name.startsWith("private-");
export const sum = <T>(rows: T[], by: (t: T) => number) => rows.reduce((n, r) => n + by(r), 0);
export const largest = <T>(rows: T[], by: (t: T) => number) =>
  rows.slice().sort((a, b) => by(b) - by(a))[0] as T | undefined;
export const monthOf = (date: string) => Number(date.slice(5, 7));
export const byDate = (rows: Day[]) => groups(rows, (r) => r.date).sort(([a], [b]) => a.date.localeCompare(b.date));
export const byMonth = (rows: Day[]) =>
  groups(rows, (r) => monthOf(r.date)).sort(([a], [b]) => a.date.localeCompare(b.date));
export function totals(rows: Day[]) {
  return {
    records: sum(rows, (r) => r.records),
    tokens: sum(rows, (r) => r.tokens),
    days: unique(rows.map((r) => r.date)),
    fresh: sum(rows, (r) => r.fresh),
    output: sum(rows, (r) => r.output),
  };
}
const compare = (a: { records: number; tokens: number; name: string | null }, b: typeof a) =>
  b.records - a.records || b.tokens - a.tokens || String(a.name).localeCompare(String(b.name));
export function ranking(rows: Day[], client = false) {
  const label = (r: Day) => (client ? r.client : r.model);
  return groups(rows, label)
    .map((group) => ({
      name: label(group[0]),
      first: group[0].date,
      last: group.at(-1)!.date,
      ...totals(group),
    }))
    .sort(compare);
}
export function turns(rows: TurnRow[]) {
  return groups(rows, (r) => r.model)
    .map((group) => ({
      name: group[0].model,
      count: sum(group, (r) => r.count),
      explicit: sum(group, (r) => r.explicit),
      images: sum(group, (r) => r.images),
      draws: sum(group, (r) => r.draws),
      tools: sum(group, (r) => r.tools),
      inputs: sum(group, (r) => r.inputs),
    }))
    .sort((a, b) => b.count - a.count || String(a.name).localeCompare(String(b.name)));
}
function* standings(daily: Day[][]) {
  const cumulative = new Map<string, { records: number; tokens: number; name: string }>();
  for (const day of daily) {
    for (const r of day) {
      if (!r.model) continue;
      const row = cumulative.get(r.model) ?? { name: r.model, records: 0, tokens: 0 };
      row.records += r.records;
      row.tokens += r.tokens;
      cumulative.set(r.model, row);
    }
    yield {
      date: day[0].date,
      leaders: [...cumulative.values()]
        .sort(compare)
        .slice(0, 4)
        .map(({ name, records }) => ({ name, records })),
    };
  }
}

export function raceFrames(rows: Day[]) {
  const days = [...standings(byDate(rows.filter((r) => visible(r.model))))];
  if (days.length < 2) return [];
  const keep = new Set<number>();
  const turns: number[] = [];
  for (const [i, day] of days.entries()) {
    if (day.date.slice(0, 7) !== days[i + 1]?.date.slice(0, 7)) keep.add(i);
    if (i && day.leaders[0].name !== days[i - 1].leaders[0].name) turns.push(i);
  }
  for (const i of turns.slice(-3)) {
    keep.add(i - 1);
    keep.add(i);
  }
  if (keep.size === 1) keep.add(0);
  let since = days[0].date;
  return days.flatMap((day, i) => {
    if (day.leaders[0].name !== days[i - 1]?.leaders[0].name) since = day.date;
    const streak = 1 + (Date.parse(day.date) - Date.parse(since)) / 86400000;
    return keep.has(i) ? [{ ...day, streak }] : [];
  });
}

export function podium(rows: Day[]) {
  const daily = byDate(rows);
  const winners = daily.map((g) => ranking(g).find((t) => t.name));
  const ranked = ranking(rows).map((t) => ({ ...t, crowns: winners.filter((w) => w?.name === t.name).length }));
  const changes: { date: string; name: string; records: number; runner: number }[] = [];
  for (const {
    date,
    leaders: [top, second],
  } of standings(daily)) {
    if (top && top.name !== changes.at(-1)?.name)
      changes.push({ date, name: top.name, records: top.records, runner: second?.records ?? 0 });
  }
  const months = byMonth(rows).map((m) => ({ month: monthOf(m[0].date), mix: ranking(m), ...totals(m) }));
  return { models: ranked, months, changes, ...totals(rows) };
}

export function booklet(y: Yearbook) {
  const { daily, turns: direct, clock, media, launches, quota } = y;
  const general = podium(daily),
    base = daily.some(isReview) ? podium(daily.filter((r) => !isReview(r))) : null;
  const clients = groups(daily, (r) => r.client)
    .map((g) => ({
      name: g[0].client,
      ...totals(g),
      mix: ranking(g),
    }))
    .sort((a, b) => b.records - a.records);
  return {
    general,
    base,
    clients,
    turns: turns(direct),
    turnMonths: groups(direct, (r) => r.month).map((g) => ({ month: g[0].month, mix: turns(g) })),
    clock,
    media,
    launches,
    quota,
  };
}

export function consistent(y: Yearbook, a: Annual | undefined) {
  const { daily, turns: direct, media, clock } = y,
    timed = clock.machine;
  if (daily.length && !a) return false;
  if (a) {
    const check = (r: Day) =>
      r.date >= a.first && r.date <= a.last && r.tokens === r.read + r.write + r.output + r.fresh + r.unsplit;
    const keys = ["records", "tokens", "fresh", "read", "write", "output", "unsplit"] as const;
    if (!daily.every(check) || !keys.every((k) => sum(daily, (r) => r[k]) === a[k])) return false;
    if (
      sum(
        daily.filter((d) => d.model),
        (r) => r.records,
      ) !== a.modelRecords
    )
      return false;
    const allDays = byDate(daily);
    const peak = largest(
      allDays.map((g) => ({ date: g[0].date, ...totals(g) })),
      (r) => r.tokens,
    );
    if (peak?.date !== a.peak.date || peak?.records !== a.peak.records || peak?.tokens !== a.peak.tokens) return false;
    const clients = ranking(daily, true);
    if (
      clients.length !== a.clients.length ||
      a.clients.some(
        (row) =>
          !clients.some(
            (r) =>
              (visible(r.name) ? r.name : null) === row.name &&
              r.records === row.records &&
              r.days === row.days &&
              r.tokens === row.tokens,
          ),
      )
    )
      return false;
    if (
      unique(daily.map((r) => r.date)) !== a.days ||
      unique(daily.filter((r) => r.model).map((r) => r.model)) !== a.modelCount
    )
      return false;
    const months = byMonth(daily);
    if (
      months.length !== a.months.length ||
      months.some((g, i) => {
        const b = a.months[i],
          v = totals(g);
        return b.month !== monthOf(g[0].date) || b.records !== v.records || b.tokens !== v.tokens || b.days !== v.days;
      })
    )
      return false;
    const top = ranking(daily).filter((r) => r.name);
    if (
      a.models.length !== Math.min(5, top.length) ||
      a.models.some(
        (v, i) =>
          v.records !== top[i].records ||
          v.tokens !== top[i].tokens ||
          !top.some(
            (t) =>
              t.records === v.records &&
              t.tokens === v.tokens &&
              t.days === v.days &&
              (visible(t.name) ? t.name : null) === v.name,
          ),
      )
    )
      return false;
    if (timed && (sum(timed.all.hours, (n) => n) > a.records || sum(timed.tokens, (n) => n) > a.tokens)) return false;
  }
  if (timed?.gap) {
    const g = timed.gap;
    if (timed.covered !== 1439 || !!g.match !== (g.second != null)) return false;
    if (g.match && (g.match < timed.first || g.match > timed.last)) return false;
    if (
      g.usageSecond != null &&
      (!g.match || g.minute >= 1439 || !g.after || !timed.codex.hours[Math.floor((g.minute + 1) / 60)])
    )
      return false;
  }
  return (
    media.direct === sum(direct, (t) => t.images) &&
    media.turns === sum(direct, (t) => t.draws) &&
    direct.every((r) => r.explicit <= r.count && r.draws <= r.count && r.draws <= r.images) &&
    media.closed >= sum(media.backends, (k) => k.count) &&
    media.confirmed <= media.viewAndDraw &&
    clock.user.hours.every((n, i) => n === clock.weekdays.hours[i] + clock.weekends.hours[i]) &&
    y.launches.every((t) => t.first >= t.announced && t.windows.every((x) => !x || x.records <= x.total))
  );
}
