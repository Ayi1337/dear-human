import { groups, unique } from "../collect/book.js";
import type { Timed } from "../collect/ledger.js";
import type { Activity } from "./activity.js";
import type { Clock } from "./schema.js";

const zeros = () => Array<number>(24).fill(0);
const peak = (a: number[]) => a.indexOf(Math.max(...a));
export function clock(activity: Activity, dates: Set<string>, times: Timed[]): Clock {
  const p = activity.period;
  const user = activity.user.sort((a, b) => a.time - b.time);
  function item(time: number) {
    const date = p.day(time),
      minute = p.minute(time),
      hour = Math.floor(minute / 60);
    return { time, date, hour, minute, weekend: [0, 6].includes(new Date(date).getUTCDay()) };
  }
  const u = user.map((t) => ({ ...item(t.time), firstUsage: t.firstUsage })),
    c = [...activity.claude].map(item);
  const hist = (list: { hour: number; date: string }[]) => {
    const hours = zeros();
    for (const r of list) hours[r.hour]++;
    return { days: unique(list.map((t) => t.date)), hours };
  };
  const stream = [...u.map((t) => ({ ...t, claude: false })), ...c.map((t) => ({ ...t, claude: true }))].sort(
    (a, b) => a.time - b.time,
  );
  const both = groups(stream, (t) => t.date).filter(
    (list) => list.some((t) => t.claude) && list.some((t) => !t.claude),
  );
  const nightDates = new Set<string>();
  let night = 0,
    back = 0,
    switches = 0,
    midnight = 0,
    sameThread = 0,
    shortest: number | undefined;
  for (const list of both)
    for (let i = 1; i < list.length; i++) {
      const t = list[i],
        prev = list[i - 1];
      if (t.claude === prev.claude || t.time - prev.time >= 300000) continue;
      switches++;
      if ((t.hour < 5 && prev.hour < 5) || (t.hour >= 22 && prev.hour >= 22)) {
        night++;
        nightDates.add(t.date);
      }
      if (i > 1 && t.claude === list[i - 2].claude && t.time - list[i - 2].time < 300000) back++;
    }
  for (let i = 1; i < u.length; i++) {
    const gap = u[i].time - u[i - 1].time;
    if (gap < 1800000 && u[i].date !== u[i - 1].date) {
      midnight++;
      if (user[i].thread === user[i - 1].thread) sameThread++;
      shortest = Math.min(shortest ?? Infinity, gap);
    }
  }
  const inputDates = new Set(stream.map((t) => t.date));
  const result: Clock = {
    user: hist(u),
    weekdays: hist(u.filter((t) => !t.weekend)),
    weekends: hist(u.filter((t) => t.weekend)),
    claude: hist(c),
    both: both.length,
    firstClaude: both.filter((list) => list[0].claude).length,
    switches,
    ...(night ? { nightSwitches: { count: night, days: nightDates.size } } : {}),
    back,
    midnight,
    sameThread,
    shortest,
    inputDays: inputDates.size,
    sharedDays: [...inputDates].filter((d) => dates.has(d)).length,
    bands: groups(u, (t) => t.date.slice(0, 7)).map((list) => {
      const counts = [0, 0, 0, 0];
      for (const t of list) counts[Math.floor(t.hour / 6)]++;
      return { month: +list[0].date.slice(5, 7), days: unique(list.map((t) => t.date)), counts };
    }),
  };
  if (!times.length) return result;
  const all = times
    .slice()
    .sort((a, b) => a.time - b.time)
    .map((t) => ({ ...item(t.time), client: t.client, tokens: t.tokens }));
  const first = all[0].date,
    last = all.at(-1)!.date;
  const machine = all.filter((t) => t.client === "codex"),
    codex = hist(machine);
  const inputs = u.filter((t) => t.date >= first && t.date <= last);
  const tokens = zeros(),
    minutes = Array<number>(1440).fill(0);
  for (const t of all) minutes[t.minute]++;
  for (const t of machine) tokens[t.hour] += t.tokens;
  const covered = minutes.filter(Boolean).length,
    index = minutes.indexOf(0);
  let gap: NonNullable<Clock["machine"]>["gap"];
  if (covered === 1439) {
    const hit = inputs.find((u) => u.minute === index);
    gap = {
      minute: index,
      before: minutes[(index + 1439) % 1440],
      after: minutes[(index + 1) % 1440],
      match: hit?.date,
      second: hit ? new Date(hit.time).getUTCSeconds() : undefined,
    };
    // 只认这轮的第一笔用量，且要和主账的时间、Token 数同时吻合。
    const usage = hit?.firstUsage;
    if (
      hit &&
      usage &&
      usage.time > hit.time &&
      usage.time - hit.time < 120000 &&
      p.day(usage.time) === hit.date &&
      p.minute(usage.time) === index + 1 &&
      machine.some((r) => Math.floor(r.time / 1000) === Math.floor(usage.time / 1000) && r.tokens === usage.tokens)
    )
      gap.usageSecond = new Date(usage.time).getUTCSeconds();
  }
  const hour = peak(codex.hours);
  const days = groups(machine, (t) => t.date).map((list) => ({
    date: list[0].date,
    records: list.length,
    hours: unique(list.map((t) => t.hour)),
    minutes: unique(list.map((t) => t.minute)),
    peak: list.filter((t) => t.hour === hour).length,
  }));
  const main = days.sort((a, b) => b.peak - a.peak)[0];
  const full = days.filter((d) => d.hours === 24).sort((a, b) => b.records - a.records)[0];
  const key = (r: ReturnType<typeof item>) => r.date + "-" + r.hour;
  const active = new Set(inputs.map(key)),
    silent = machine.filter((t) => !active.has(key(t)));
  const collisions = groups(all, (t) => Math.floor(t.time / 1000)).filter((rows) =>
    rows.some((t) => t.client !== rows[0].client),
  ).length;
  result.machine = {
    first,
    last,
    all: hist(all),
    codex,
    tokens,
    inputs: hist(inputs),
    covered,
    gap,
    peakDay: main?.date,
    peakPart: main?.peak ?? 0,
    peakMessages: inputs.filter((t) => t.date === main?.date && t.hour === hour).length,
    rest: hist(machine.filter((t) => t.date !== main?.date)).hours,
    collisions,
    silentHours: unique(silent.map(key)),
    silentRecords: silent.length,
    allHoursDay: full
      ? {
          date: full.date,
          records: full.records,
          minutes: full.minutes,
          messages: inputs.filter((t) => t.date === full.date).length,
        }
      : undefined,
  };
  return result;
}
