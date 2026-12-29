import { z } from "zod";

const n = z.int().nonnegative(),
  positive = n.positive(),
  month = n.min(1).max(12);
const date = z.iso.date(),
  hours = z.array(n).length(24),
  rate = z.number().min(0).max(100);
export const tag = z
  .string()
  .max(48)
  .regex(/^[a-z0-9][a-z0-9.-]*$/);

export const day = z.strictObject({
  date,
  client: tag,
  model: tag.nullable(),
  records: positive,
  tokens: positive,
  fresh: n,
  read: n,
  output: n,
  write: n,
  unsplit: n,
});
const turn = z.strictObject({
  month,
  model: tag.nullable(),
  count: positive,
  explicit: n,
  draws: n,
  images: n,
  inputs: n,
  tools: n,
});
const distribution = z.strictObject({ days: n, hours });
const clock = z.strictObject({
  user: distribution,
  weekdays: distribution,
  weekends: distribution,
  claude: distribution,
  bands: z.array(z.strictObject({ month, days: positive, counts: z.array(n).length(4) })).max(12),
  both: n,
  firstClaude: n,
  switches: n,
  nightSwitches: z.strictObject({ count: n, days: n }).optional(),
  back: n,
  inputDays: n,
  sharedDays: n,
  midnight: n,
  sameThread: n,
  shortest: n.optional(),
  machine: z
    .strictObject({
      first: date,
      last: date,
      all: distribution,
      codex: distribution,
      tokens: hours,
      inputs: distribution,
      peakDay: date.optional(),
      peakPart: n,
      peakMessages: n,
      rest: hours,
      covered: n.max(1440),
      gap: z
        .strictObject({
          minute: n.max(1439),
          before: n,
          after: n,
          match: date.optional(),
          second: n.max(59).optional(),
          usageSecond: n.max(59).optional(),
        })
        .optional(),
      silentHours: n,
      silentRecords: n,
      allHoursDay: z.strictObject({ date, records: n, minutes: n, messages: n }).optional(),
      collisions: n,
    })
    .optional(),
});
const media = z.strictObject({
  closed: n,
  interrupted: n,
  failed: n,
  backends: z.array(z.strictObject({ name: tag, count: positive })),
  direct: n,
  turns: n,
  threads: n,
  days: n,
  views: n,
  inputs: n,
  viewTurns: n,
  inputTurns: n,
  allThree: n,
  viewAndDraw: n,
  confirmed: n,
  checked: n,
  transparent: n,
  opaque: n,
  peak: z
    .strictObject({
      date,
      images: positive,
      monthImages: n,
      burst: n,
      commands: n,
      views: n,
      duration: z.strictObject({ wall: n, sum: n, parallel: n }).optional(),
    })
    .optional(),
  mcp: n,
  servers: n,
  topCalls: n,
  pairs: n,
  top: z.array(z.strictObject({ name: tag, count: positive })),
  agy: z.strictObject({ responses: n, calls: n, span: n, days: n }).optional(),
  claudeReads: n,
});
const period = z.strictObject({ records: n, total: n, days: n }).nullable();
const launch = z.strictObject({
  model: tag,
  first: n,
  announced: n,
  explicit: z.boolean(),
  censored: z.boolean(),
  windows: z.array(period).length(3),
});
const volume = z.strictObject({ records: n, tokens: n });
const reset = z.strictObject({
  start: n,
  target: n.optional(),
  update: n,
  end: n,
  endType: z.enum(["zero", "previous", "update"]),
  low: n.optional(),
  old: n.optional(),
  oldPercent: rate.optional(),
  stable: n.optional(),
  atTarget: volume.optional(),
  before: volume,
  inside: volume,
  after: volume,
  messages: n,
  starts: n,
  days: n,
  active: n,
  median: z.strictObject({ records: z.number().nonnegative(), tokens: z.number().nonnegative() }).optional(),
});
const quota = z.strictObject({
  days: n,
  fullDates: n,
  fullSamples: n,
  transitions: n,
  flips: z.array(z.strictObject({ old: n, low: n, before: rate, after: rate })),
  resets: z.array(reset),
});

export const yearbookSchema = z.strictObject({
  daily: z.array(day),
  turns: z.array(turn),
  clock,
  media,
  launches: z.array(launch),
  quota,
});
export type Yearbook = z.infer<typeof yearbookSchema>;
export type Day = z.infer<typeof day>;
export type TurnRow = z.infer<typeof turn>;
export type Clock = z.infer<typeof clock>;
export type Media = z.infer<typeof media>;
export type Resets = z.infer<typeof quota>;
