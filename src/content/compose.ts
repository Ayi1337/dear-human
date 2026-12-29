import { illustrateStories, portraitFor, storyArt } from "../art.js";
import { isDeepStrictEqual } from "node:util";
import {
  type Draft,
  type Facts,
  type Fact,
  type Report,
  type Wrapped,
  type Published,
  publishedSchema,
  draftSchema,
  factsSchema,
  publicSchema,
  wrappedSchema,
} from "../types.js";
import { calendarData } from "../calendar.js";
import { booklet, consistent, ranking } from "../yearbook/summary.js";
import { yearbookFacts } from "../yearbook/facts.js";
import { brand, caption, illustrate } from "./figures.js";
import { awards } from "./awards.js";
import { recipe, suggested } from "./recipes.js";
import { clients, clientName } from "../collect/agents/catalog.js";
import { annualFacts, balanced, makeReceipt } from "../collect/annual.js";

const privatePattern =
  /(?:[a-z]+:\/\/|www\.|(?:^|\s)~?\/|[\\/](?:users|home|private|tmp|var|etc|root)[\\/]|[a-z]:\\|[\w.+-]+@[\w-]+\.|\b(?:sk-|ghp_|github_pat_|AKIA|Bearer )\S{6,}|-----BEGIN |[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}|[\u0000-\u0009\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069<>])/iu;
function checkContent<T extends Published>(report: T): T {
  const r = "receipt" in report && report.receipt;
  if (
    r &&
    ((r.hiddenCost && (r.paid || r.estimatedCents != null || r.quotedPct != null)) ||
      (r.paid && r.estimatedCents != null) ||
      (r.quotedPct != null && r.estimatedCents == null))
  )
    throw new Error("小票金额字段冲突。");
  const stories = "only" in report ? (report.only === "story" ? [report.story] : []) : report.stories;
  if (stories.some((t) => t.format === "clock" && (!Number.isInteger(t.value) || t.value >= 86400)))
    throw new Error("无效的时分秒。");
  for (const { figure, value } of stories) {
    if (figure?.kind === "race" && (figure.bands || figure.legend)) {
      const { bands, legend, rows } = figure;
      if (
        !legend ||
        !bands ||
        bands.length !== rows.length ||
        bands.some((m) => m.length !== legend.length || Math.abs(m.reduce((a, b) => a + b, 0) - 1) > 1e-6)
      )
        throw new Error("月历的图例和份额不匹配。");
    }
    if (figure?.kind !== "heat") continue;
    const count = (Date.UTC(report.year + 1, 0, 1) - Date.UTC(report.year, 0, 1)) / 86400000;
    if (figure.tiles.length !== count || figure.tiles.replace(/[.0]/g, "").length !== value)
      throw new Error("活动日历与年份或活跃天数不一致。");
  }
  const check = (v: unknown): void => {
    if (typeof v === "string" && privatePattern.test(v))
      throw new Error("展示字段疑似含地址、标识、凭据或控制字符，请修改文案。");
    if (v && typeof v === "object") Object.values(v).forEach(check);
  };
  check(report);
  return report;
}
export function inspectPublished(input: unknown) {
  return checkContent(publishedSchema.parse(input));
}
export function checkPublic(input: unknown): Report {
  return checkContent(publicSchema.parse(input));
}
function checkText(s: string) {
  if (/[{}\p{N}]/u.test(s)) throw new Error("文案中不能直接写数字或未知占位符。请在正文引用同一条事实的 {字段}。");
}
export function expand(
  template: string,
  fact: Fact,
  legacy = false,
  machine?: NonNullable<Facts["yearbook"]>["clock"]["machine"],
) {
  const { values, model, names } = fact;
  const format = (name: string) => (legacy && fact.source !== "yearbook" ? name : brand(name));
  checkText(template.replace(/\{[a-z][a-zA-Z0-9]*\}/g, ""));
  return template.replace(/\{([a-z][a-zA-Z0-9]*)\}/g, (_, k) => {
    if (k === "model" && model) return format(model);
    if (names && Object.hasOwn(names, k)) return format(names[k as keyof typeof names]!);
    if (fact.source === "yearbook" && fact.id === "clock.gap" && k === "requestDays") {
      if (machine && machine.first === machine.last)
        return Number(machine.first.slice(5, 7)) + " 月 " + Number(machine.first.slice(8)) + " 日";
      const month =
        machine && machine.first.slice(0, 7) === machine.last.slice(0, 7)
          ? Number(machine.first.slice(5, 7)) + " 月"
          : "";
      return month + "这 " + values.days + " 天";
    }
    if (fact.source === "yearbook" && fact.id === "clock.hit" && k === "nextMinute")
      return new Date(((values.minuteTime + 1) % 1440) * 60000).toISOString().slice(11, 16);
    if (!Object.hasOwn(values, k)) throw new Error("该事实没有字段 " + k);
    if (fact.source === "yearbook" && (k === "minuteTime" || k === "secondTime" || k === "usageTime")) {
      const secs = k === "minuteTime" ? values[k] * 60 : values[k];
      if (!Number.isInteger(secs) || secs >= 86400) throw new Error("无效钟点");
      return [Math.floor(secs / 3600), Math.floor(secs / 60) % 60, ...(k !== "minuteTime" ? [secs % 60] : [])]
        .map((v) => String(v).padStart(2, "0"))
        .join(":");
    }
    return values[k].toLocaleString("en-US", { maximumFractionDigits: 3 });
  });
}
const arrangements: Record<string, Report["stories"][number]["scene"]> = {
  "annual.days": "tiles",
  "phrases.peek": "terminal",
  "brevity.tinyCost": "keypress",
  "annual.tokens": "skyline",
  "annual.month": "skyline",
  "book.half": "half",
  "annual.estimate": "price",
  "annual.paid": "price",
  "mix.collision": "battle",
  "annual.model": "podium",
  "month.carousel": "ribbon",
  "month.wait": "overtake",
  "month.guest": "overtake",
  "app.rival": "score",
  "month.coup": "climb",
  "month.twelve": "duet",
  "book.cache": "duet",
  "app.list": "rank",
  "model.fresh": "spines",
  "tools.mcp": "tools",
  "app.brand": "badge",
  "agents.children": "tree",
  "image.census": "museum",
  "image.claude": "contact",
  "image.review": "replay",
  "image.factory": "film",
  "image.burst": "film",
  "scene.film": "retake",
  "clock.same": "waves",
  "clock.user": "waves",
  "clock.weekend": "waves",
  "clock.three": "daybreak",
  "clock.outlier": "daybreak",
  "annual.peak": "holiday",
  "launch.first": "sprint",
  "launch.signed": "sprint",
  "reset.join": "lag",
  "image.agy": "booth",
  "launch.stay": "residents",
  "reset.busy": "boom",
  "reset.empty": "silence",
  "reset.control": "scale",
  "book.average": "scale",
  "book.ratio": "columns",
  "clock.gap": "alarm",
  "clock.hit": "ping",
  "mix.thankTools": "off",
  "model.turns": "winners",
  "model.medals": "rostrum",
  "month.trio": "session",
  "book.double": "twin",
  "month.comeback": "loop",
  "retry.recover": "lights",
  "mix.contPunct": "typing",
  "clock.midnight": "midnight",
  "quota.flip": "charge",
  "files.temporary": "loop",
  "model.shadow": "fraction",
  "clock.both": "score",
  "quota.red": "contactSheet",
  "launch.flip": "slope",
  "image.parallel": "parallel",
  "clock.switch": "switch",
  "clock.calendar": "overlap",
  "clock.all": "hours",
  "history.extraDays": "recovered",
  "image.direct": "album",
  "image.flow": "album",
  "app.mix": "rope",
};
const captions: Record<string, string> = {
  "annual.estimate": "美元估价",
  "mix.collision": "个文件有改动",
  "month.twelve": "款模型",
  "annual.peak": "% 的全年用量",
  "reset.control": "倍于预告前",
  "image.review": "轮画完又看",
  "scene.film": "组改完再看",
  "model.fresh": "新输入 Token",
  "image.claude": "次看图",
  "launch.stay": "单留给其他模型",
  "model.turns": "轮对话",
  "clock.calendar": "天，两边一样多",
  "clock.gap": "分钟没有 Token",
  "clock.hit": "人类发来消息",
  "clock.same": "点消息最多",
  "image.parallel": "分钟总工时",
  "mix.thankTools": "次工具调用",
};
export function onPage({
  id,
  template,
  proof,
  figure,
  ...rest
}: Wrapped["stories"][number]): Report["stories"][number] {
  const scene = arrangements[id];
  if (!figure) return rest;
  const { note, source, ...visual } = figure;
  return { ...rest, unit: captions[id] ?? rest.unit, ...(scene ? { scene } : {}), figure: visual };
}
export function fromFact(h: Fact, s: Draft["stories"][number], facts?: Facts, edition = true) {
  checkText(s.title);
  const body = expand(s.body, h, !facts, facts?.yearbook?.clock.machine);
  const figure = facts && illustrate(h, facts);
  if (edition && figure?.kind === "race" && facts?.yearbook) {
    const { months, legend } = calendarData(booklet(facts.yearbook));
    figure.legend = legend;
    figure.bands = months.map((row) => row.mix);
  }
  if (edition && figure) {
    delete figure.note;
    delete figure.source;
    if (h.id === "image.census" && figure.kind === "stats") {
      figure.title = "年度画师";
      figure.rows = [
        { label: "有署名", value: h.values.known + " 次" },
        { label: "没署名", value: h.values.unknown + " 次" },
      ];
    }
    if (h.id === "image.review" && figure.kind === "ratio") {
      figure.rows[0].label = "画完又看";
      figure.rows[1].label = "其他回合";
    }
    if (h.id === "reset.join" && figure.kind === "steps") figure.rows[2].value = "额度回落";
    if (h.id === "clock.hit" && h.values.usageTime == null) figure.title = "消息到达的那一秒";
  }
  if (body.split("\n").length > 3 || s.title.includes("\n")) throw new Error("每个标题限一行，正文最多三段。");
  return {
    id: h.id,
    template: s.body,
    title: s.title,
    body,
    value: h.values.n,
    ...(h.id === "clock.hit" && h.source === "yearbook" ? { format: "clock" as const } : {}),
    unit: figure ? caption(h) : h.unit,
    ...(figure ? { figure } : {}),
    art: s.art ?? storyArt(h.id),
    proof: h.scope + "。" + h.basis + "。",
  };
}
export function extras(facts: Facts, wrapped: Wrapped) {
  if (!facts.yearbook) return [];
  const choices = new Map(facts.highlights.map((h) => [h.id, h]));
  const featured = [
    "cursor.tab",
    "grok.calls",
    "brevity.tinyCost",
    "scene.film",
    "history.extraDays",
    "mix.collision",
    "phrases.peek",
    "agents.children",
    "annual.model",
    "model.turns",
    "model.medals",
    "model.fresh",
    "model.shadow",
    "month.trio",
    "month.guest",
    "month.wait",
    "month.coup",
    "month.twelve",
    "month.carousel",
    "month.comeback",
    "app.list",
    "app.brand",
    "app.rival",
    "app.mix",
    "tools.mcp",
    "image.parallel",
    "image.burst",
    "image.review",
    "image.agy",
    "image.claude",
    "clock.same",
    "clock.weekend",
    "clock.calendar",
    "clock.outlier",
    "clock.all",
    "clock.midnight",
    "clock.both",
    "clock.switch",
    "launch.signed",
    "launch.flip",
    "launch.stay",
    "quota.flip",
    "quota.red",
    "reset.join",
    "book.double",
    "book.average",
    "book.cache",
    "book.ratio",
    "mix.contPunct",
    "retry.recover",
  ];
  const selected = new Set(wrapped.stories.map((t) => t.id));
  const cards: Wrapped["stories"] = [];
  for (const key of featured) {
    const h = choices.get(key);
    if (!h || selected.has(h.id)) continue;
    const copy = recipe(h);
    if (!copy) continue;
    const story = fromFact(h, copy, facts);
    if (story.body.length > 76) continue;
    inspectPublished({ version: 1, year: wrapped.year, only: "story", story: onPage(story) });
    cards.push(story);
  }
  return illustrateStories(cards).map(onPage);
}

export function compose(facts: Facts, raw: unknown, legacy = false, edition = true): Wrapped {
  facts = factsSchema.parse(facts);
  const draft = draftSchema.parse(raw);
  checkText(draft.persona.name);
  if (!draft.personaFact) checkText(draft.persona.tagline);
  const byId = new Map(facts.highlights.map((h) => [h.id, h]));
  if (byId.size !== facts.highlights.length) throw new Error("事实编号重复，请重新采集。");
  const annual = facts.annual;
  const annualItems = facts.highlights.filter((h) => h.source === "annual");
  if ((annual && !balanced(annual, facts.year)) || !isDeepStrictEqual(annual ? annualFacts(annual) : [], annualItems))
    throw new Error("年度账本与选题不一致，请重新采集。");
  const y = facts.yearbook;
  const evidence = facts.highlights.filter((h) => h.source === "yearbook");
  if (
    (y && !consistent(y, annual)) ||
    !isDeepStrictEqual(y ? yearbookFacts(y, annual, facts.year, facts.timeZone) : [], evidence)
  )
    throw new Error("年度明细与选题不一致，请重新采集。");
  const groups = new Set<string>(),
    episodes = new Set<string>();
  const stories = draft.stories.map((s) => {
    const h = byId.get(s.id);
    if (!h || !Object.hasOwn(h.values, "n")) throw new Error("没有可引用的事实 " + s.id);
    if (groups.has(h.group) || (h.episode && episodes.has(h.episode)))
      throw new Error("重复选中了同一组或同一回合的素材 " + s.id);
    groups.add(h.group);
    if (h.episode) episodes.add(h.episode);
    return fromFact(h, s, legacy ? undefined : facts, edition);
  });
  const badge = draft.personaFact ? byId.get(draft.personaFact) : undefined;
  if (draft.personaFact && (!badge || !stories.some((s) => s.id === badge.id)))
    throw new Error("称号只能引用主线已选的事实。");
  const tagline = badge ? expand(draft.persona.tagline, badge) : draft.persona.tagline;
  if (tagline.length > 42 || tagline.split("\n").length > 2) throw new Error("称号签名展开后最多两行、42 字符。");
  const persona = { ...draft.persona, tagline };
  persona.portrait = portraitFor(persona, badge?.id ?? stories[0].id);
  const wrapped = wrappedSchema.parse({
    version: 1,
    year: facts.year,
    persona,
    ...(badge ? { credit: { id: badge.id, template: draft.persona.tagline } } : {}),
    ...(!legacy ? { layout: edition ? "edition" : "poster" } : {}),
    stories: illustrateStories(stories, new Set(draft.stories.filter((s) => s.art).map((s) => s.id))),
    ...(annual ? { receipt: makeReceipt(annual) } : {}),
  });
  display(wrapped);
  return wrapped;
}
export function display(wrapped: Wrapped): Report {
  const portrait = portraitFor(wrapped.persona, wrapped.credit?.id ?? wrapped.stories[0].id);
  return checkPublic({
    version: 1,
    year: wrapped.year,
    persona: { ...wrapped.persona, portrait },
    ...(wrapped.receipt ? { receipt: wrapped.receipt } : {}),
    stories: wrapped.stories.map(onPage),
  });
}
export function verify(facts: Facts, raw: unknown): Wrapped {
  const wrapped = wrappedSchema.parse(raw);
  const rebuilt = compose(
    facts,
    {
      version: 1,
      persona: wrapped.credit ? { ...wrapped.persona, tagline: wrapped.credit.template } : wrapped.persona,
      ...(wrapped.credit ? { personaFact: wrapped.credit.id } : {}),
      stories: wrapped.stories.map(({ id, title, template, art }) => ({ id, title, body: template, art })),
    },
    !wrapped.layout,
    wrapped.layout === "edition",
  );
  if (!wrapped.persona.portrait) delete rebuilt.persona.portrait;
  if (!isDeepStrictEqual(rebuilt, wrapped)) throw new Error("报告内容和 facts.json 不一致，请重新生成并预览。");
  return rebuilt;
}

export function autoDraft(facts: Facts, limit = facts.yearbook && facts.annual ? 27 : facts.annual ? 11 : 8): Draft {
  const winner = awards(facts)[0];
  const selected = suggested(facts.highlights, limit, winner?.fact);
  if (!selected.length)
    throw new Error("本期没有适用的自动选题。请用 collect 和 inspect 核对采集范围，或用已有事实手写 draft.json。");
  const stories = illustrateStories(
    selected.flatMap((h) => {
      const s = recipe(h)!;
      return expand(s.body, h, false, facts.yearbook?.clock.machine).length <= 76
        ? [{ ...s, art: storyArt(h.id) }]
        : [];
    }),
  );
  if (!stories.length) throw new Error("本期的候选需要缩短文案。");
  if (winner && stories.some((s) => s.id === winner.fact)) {
    const { name, id: portrait, tagline, fact: personaFact } = winner;
    const why = selected.find((h) => h.id === personaFact)!;
    const lines = expand(tagline, why).length <= 42 ? tagline : tagline.split("\n").at(-1)!;
    return { version: 1, persona: { name, portrait, tagline: lines }, personaFact, stories };
  }
  return {
    version: 1,
    persona: { name: "灵感饲养员", portrait: "grower", tagline: "人类负责突发奇想，AI 负责让光标接着走。" },
    stories,
  };
}

export function agentSummary(facts: Facts) {
  return facts.agents?.map(({ daily, activity: _, userHours: __, ...row }) => {
    const id = clientName(row.source);
    const main = facts.annual?.clients.find((c) => c.name === id);
    const models = ranking(daily.map((d) => ({ ...d, client: id }))).filter(
      (m) => m.name && !m.name.startsWith("private-"),
    );
    return {
      ...row,
      name: clients[row.source],
      models: models.slice(0, 5),
      ...(main
        ? {
            primary: {
              ledger: facts.annual?.clientLedgers?.[id] ?? facts.annual?.ledger,
              records: main.records,
              tokens: main.tokens,
              days: main.days,
            },
          }
        : {}),
    };
  });
}
export function storyChoices(facts: Facts) {
  const selected = suggested(facts.highlights, facts.yearbook ? 27 : 10);
  const order = new Set(selected.map((h) => h.id));
  return [...selected, ...facts.highlights.filter((h) => !order.has(h.id))];
}
export function brief(facts: Facts) {
  return {
    year: facts.year,
    coverage: facts.coverage,
    agents: agentSummary(facts),
    storyCount: facts.highlights.length,
    choices: storyChoices(facts),
  };
}
