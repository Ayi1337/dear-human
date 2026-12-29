import { z } from "zod";
import { storyIds, portraitIds } from "./art.js";
import { day, tag, yearbookSchema } from "./yearbook/schema.js";
import { clientIds, sources } from "./collect/agents/catalog.js";
export { sources };
export type Source = (typeof sources)[number];
const art = z.enum(storyIds);
const id = z.string().regex(/^[a-z][a-zA-Z0-9.]{0,64}$/);
const number = z.number().nonnegative().max(Number.MAX_SAFE_INTEGER);
const year = z.int().min(2000).max(2100);
const values = z.record(z.string().regex(/^[a-z][a-zA-Z0-9]{0,30}$/), number);
const brief = (max: number) => z.string().trim().min(1).max(max);
const source = z.enum(sources);
export const ledgers = ["cc-switch", "native", "magpie", "combined"] as const;
const ledger = z.enum(ledgers);
const integer = z.int().nonnegative();
const days = integer.max(366);
const amount = z.strictObject({ currency: z.enum(["CNY", "USD", "EUR", "HKD", "JPY", "GBP"]), cents: integer });
const model = z
  .string()
  .max(48)
  .regex(/^[a-z0-9][a-z0-9.-]*$/);
const count = { records: integer.positive(), tokens: integer.positive() };
const ranked = z.strictObject({ ...count, days, name: model.nullable() });
const usage = z.strictObject({ ...count, days, ledger });
const annualSchema = usage.extend({
  first: z.iso.date(),
  last: z.iso.date(),
  span: days,
  weekends: days,
  streak: days,
  fresh: integer,
  read: integer,
  write: integer,
  output: integer,
  unsplit: integer,
  estimatedCents: integer.optional(),
  quotedTokens: integer,
  paid: amount.optional(),
  peak: z.strictObject({ ...count, date: z.iso.date() }),
  months: z
    .array(z.strictObject({ ...count, days, month: z.int().min(1).max(12) }))
    .min(1)
    .max(12),
  modelRecords: integer,
  modelCount: integer,
  models: z.array(ranked).max(5),
  clients: z.array(ranked),
  clientLedgers: z.record(model, z.enum(["cc-switch", "native"])).optional(),
  alternatives: z.array(usage).max(3),
});
export type LedgerName = (typeof ledgers)[number];
export type Annual = z.infer<typeof annualSchema>;
export type Paid = z.infer<typeof amount>;
const receipt = usage.extend({
  streak: days,
  weekends: days,
  top: z.strictObject({ name: model, records: integer.positive() }).optional(),
  estimatedCents: integer.optional(),
  paid: amount.optional(),
  quotedPct: number.max(100).optional(),
  hiddenCost: z.literal(true).optional(),
});
export type Receipt = z.infer<typeof receipt>;
const coverage = z.strictObject({
  source,
  files: z.int().nonnegative(),
  rows: number,
  days: number,
  firstDay: z.iso.date().nullable(),
  lastDay: z.iso.date().nullable(),
  issues: z.record(id, number),
});
const activityCounts = { userMessages: integer, assistantMessages: integer, toolCalls: integer };
const agent = z.strictObject({
  source: z.enum(clientIds),
  status: z.enum(["usage", "activity", "metadata", "empty", "unreadable"]),
  sessions: integer,
  ...activityCounts,
  completedTurns: integer.optional(),
  turnsMissingCallCount: integer.optional(),
  modelCalls: integer.optional(),
  recoveredRecords: integer,
  metadataOnly: integer,
  contributions: z
    .array(z.strictObject({ date: z.iso.date(), commits: integer, tabLines: integer, composerLines: integer }))
    .max(366)
    .optional(),
  userHours: z.array(integer).length(24),
  activity: z.array(z.strictObject({ date: z.iso.date(), ...activityCounts })).max(366),
  records: integer,
  tokens: integer,
  quotedTokens: integer,
  estimatedCents: integer.optional(),
  days,
  firstDay: z.iso.date().nullable(),
  lastDay: z.iso.date().nullable(),
  daily: z.array(day.omit({ client: true })),
});
export type AgentFacts = z.infer<typeof agent>;
const fact = z.strictObject({
  id,
  group: id,
  episode: id.optional(),
  source: z.enum([...sources, "annual", "yearbook"]),
  scope: brief(90),
  basis: brief(130),
  unit: brief(12),
  values,
  quality: z.enum(["observed", "recovered", "estimated", "reported"]),
  model: model.optional(),
  names: z.strictObject({ second: tag.optional(), third: tag.optional(), fourth: tag.optional() }).optional(),
});
export const factsSchema = z.strictObject({
  version: z.literal(1),
  year,
  timeZone: brief(80),
  until: z.iso.datetime(),
  phrases: z.boolean(),
  coverage: z.array(coverage).max(sources.length),
  overview: z.record(id, values),
  agents: z.array(agent).max(clientIds.length).optional(),
  annual: annualSchema.optional(),
  yearbook: yearbookSchema.optional(),
  highlights: z.array(fact).max(512),
});
const persona = z.strictObject({ name: brief(9), tagline: brief(42), portrait: z.enum(portraitIds).optional() });
export const storyLimit = 30;
const draftStory = z.strictObject({ id, title: brief(18), body: brief(120), art: art.optional() });
export const draftSchema = z.strictObject({
  version: z.literal(1),
  persona: persona.extend({ tagline: brief(120) }),
  personaFact: id.optional(),
  stories: z.array(draftStory).min(1).max(storyLimit),
});
const row = z.strictObject({ label: brief(48), value: brief(54) });
const axis = z.array(z.int().min(0).max(100));
const heading = { title: brief(64), note: brief(68).optional(), source: brief(40).optional() };
const figure = z.discriminatedUnion("kind", [
  z.strictObject({ ...heading, kind: z.literal("heat"), tiles: z.string().regex(/^[.0-4]{365,366}$/) }),
  z.strictObject({
    ...heading,
    kind: z.literal("hours"),
    rows: z
      .array(row.extend({ series: axis.length(24) }))
      .min(1)
      .max(3),
  }),
  z.strictObject({
    ...heading,
    kind: z.literal("race"),
    legend: z.array(brief(52)).min(1).max(9).optional(),
    bands: z
      .array(z.array(z.number().min(0).max(1)).min(1).max(9))
      .max(12)
      .optional(),
    rows: z
      .array(row.extend({ amount: number.max(100) }))
      .min(1)
      .max(12),
  }),
  z.strictObject({ ...heading, kind: z.literal("months"), series: axis.length(12), peak: brief(30) }),
  z.strictObject({
    ...heading,
    kind: z.literal("bars"),
    rows: z
      .array(row.extend({ amount: number }))
      .min(1)
      .max(5),
  }),
  z.strictObject({ ...heading, kind: z.literal("ratio"), rows: z.array(row.extend({ amount: number })).length(2) }),
  z.strictObject({ ...heading, kind: z.enum(["steps", "stats"]), rows: z.array(row).min(2).max(3) }),
]);
export type Figure = z.infer<typeof figure>;
const layouts = z.enum([
  "tiles",
  "terminal",
  "keypress",
  "skyline",
  "half",
  "price",
  "battle",
  "podium",
  "ribbon",
  "overtake",
  "score",
  "climb",
  "duet",
  "rank",
  "spines",
  "tools",
  "badge",
  "tree",
  "museum",
  "contact",
  "replay",
  "film",
  "retake",
  "waves",
  "daybreak",
  "holiday",
  "sprint",
  "lag",
  "booth",
  "residents",
  "boom",
  "silence",
  "scale",
  "columns",
  "alarm",
  "ping",
  "off",
  "winners",
  "rostrum",
  "session",
  "twin",
  "loop",
  "lights",
  "typing",
  "midnight",
  "charge",
  "fraction",
  "contactSheet",
  "slope",
  "parallel",
  "switch",
  "overlap",
  "hours",
  "recovered",
  "album",
  "rope",
  "duel",
]);
const story = z.strictObject({
  scene: layouts.optional(),
  title: brief(18),
  body: brief(76),
  art,
  value: number,
  format: z.literal("clock").optional(),
  unit: brief(12),
  proof: brief(250).optional(),
  figure: figure.optional(),
});
export const publicSchema = z.strictObject({
  version: z.literal(1),
  year,
  persona,
  receipt: receipt.optional(),
  stories: z.array(story).min(1).max(storyLimit),
});
export const wrappedSchema = publicSchema.extend({
  layout: z.enum(["poster", "edition"]).optional(),
  credit: z.strictObject({ id, template: brief(120) }).optional(),
  stories: z
    .array(story.extend({ id, template: brief(120) }))
    .min(1)
    .max(storyLimit),
});
export type Fact = z.infer<typeof fact>;
export type Facts = z.infer<typeof factsSchema>;
export type Coverage = z.infer<typeof coverage>;
export type Draft = z.infer<typeof draftSchema>;
export type Report = z.infer<typeof publicSchema>;
export type Wrapped = z.infer<typeof wrappedSchema>;

export const publishedSchema = z.union([
  publicSchema,
  z.strictObject({ version: z.literal(1), year, only: z.literal("story"), story }),
  z.strictObject({ version: z.literal(1), year, only: z.literal("badge"), persona }),
  z.strictObject({ version: z.literal(1), year, only: z.literal("receipt"), receipt }),
]);
export type Published = z.infer<typeof publishedSchema>;
