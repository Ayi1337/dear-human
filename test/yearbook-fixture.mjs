import { Activity } from "../dist/yearbook/activity.js";
import { clock } from "../dist/yearbook/clock.js";
import { releaseHistory, quota, references } from "../dist/yearbook/events.js";
import { Ledger } from "../dist/collect/ledger.js";
import { Period } from "../dist/collect/io.js";
import { annualFacts } from "../dist/collect/annual.js";
import { yearbookFacts } from "../dist/yearbook/facts.js";
import { factsSchema } from "../dist/types.js";

export function example() {
  const p = new Period(2026, "UTC", Date.parse("2026-12-31T00:00Z")),
    a = new Activity(p);
  const ledger = new Ledger("cc-switch");
  const add = (time, model, client = "codex", count = 1, n = 200) => {
    ledger.add({
      day: p.day(time),
      time,
      model,
      client,
      records: count,
      fresh: n,
      read: 500 * count,
      write: 0,
      output: 50 * count,
      usd: "0.14",
    });
  };
  const models = [
    "gpt-4o",
    "gpt-5-mini",
    "gpt-5.5",
    "gpt-5.6-sol",
    "gpt-5.6-terra",
    "gpt-6-astra",
    "gpt-6.1-sol",
    "gpt-6.2-sol",
  ];
  for (let i = 0; i < 11; i++) {
    const model = models[Math.min(i, models.length - 1)];
    for (let j = 1; j <= 7; j++) {
      const time = Date.UTC(2026, i, j, 15);
      add(time, model, "codex", j + 5);
      add(time, "codex-auto-review", "codex", 3);
      add(time, "deepseek-flash", "claude", 2);
      a.user.push({ time, thread: "a" });
      a.claude.add(time + 20000);
    }
  }
  const launch = references.release.at(-1).at + 1234000;
  const recent = "gpt-6.3-astra";
  a.assign("x", recent, launch, true);
  add(launch, recent);
  for (let i = 1; i <= 29; i++) {
    const at = Date.UTC(2026, 11, i, 23);
    add(at, at > launch ? recent : "gpt-6.2-sol");
    a.user.push({ time: at - 3600000, thread: "c" });
  }
  const midnight = Date.UTC(2026, 11, 24);
  for (let i = 0; i < 1440; i++) if (i !== 631) add(midnight + i * 60000, recent, "codex", 1, i === 940 ? 100000 : 20);
  a.user.push({
    time: midnight + 631 * 60000 + 18000,
    thread: "u",
    firstUsage: { time: midnight + 632 * 60000, tokens: 570 },
  });
  const change = references.resets[0].at + 3600000;
  for (const t of [-70, -50, -25, -10, 0, 21, 35, 70]) {
    a.readings.push({
      at: change + t * 1000,
      used: t < 0 ? 14 : 0,
      group: "g",
      deadline: change + (t < 0 ? 2 : 7) * 86400000,
    });
  }
  const daily = ledger.daily(),
    annual = ledger.report([]),
    days = new Set(daily.map((t) => t.date));
  const view = a.summarize([]);
  view.turns = [
    { month: 7, model: "gpt-5.6-sol", count: 6, explicit: 0, draws: 1, images: 7, inputs: 7, tools: 70 },
    { month: 12, model: recent, count: 9, explicit: 9, draws: 0, images: 0, inputs: 10, tools: 81 },
  ];
  Object.assign(view.media, {
    closed: 11,
    interrupted: 4,
    direct: 7,
    turns: 1,
    threads: 1,
    days: 1,
    peak: { date: "2026-07-01", images: 7, monthImages: 7, burst: 7, commands: 2, views: 0 },
    mcp: 90,
    servers: 5,
    topCalls: 81,
    pairs: 7,
  });
  const yearbook = {
    daily,
    ...view,
    clock: clock(a, days, ledger.times),
    launches: releaseHistory(a, daily),
    quota: quota(a, ledger.times),
  };
  return factsSchema.parse({
    year: p.year,
    timeZone: p.zone,
    until: new Date(p.until).toISOString(),
    version: 1,
    phrases: false,
    coverage: [],
    overview: {},
    annual,
    yearbook,
    highlights: [...annualFacts(annual), ...yearbookFacts(yearbook, annual, p.year, p.zone)],
  });
}
