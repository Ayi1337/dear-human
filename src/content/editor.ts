import { awards, criteria } from "./awards.js";
import { portraitCatalog, storyArt, storyScenes } from "../art.js";
import { missingGlyphs } from "../fonts.js";
import { z } from "zod";
import { draftSchema, storyLimit, type Facts, type Fact, type Draft, type Report } from "../types.js";
import { storyChoices, compose, expand, fromFact, onPage, checkStory } from "./compose.js";

type Card = Report["stories"][number];
type Notice = { where: string; message: string };
function fields(f: Facts, h: Fact) {
  const keys = Object.keys(h.values);
  if (h.model) keys.push("model");
  if (h.names) keys.push(...Object.keys(h.names));
  if (h.id === "clock.gap") keys.push("requestDays");
  if (h.id === "clock.hit") keys.push("nextMinute");
  return Object.fromEntries(keys.map((key) => [key, expand("{" + key + "}", h, f.yearbook?.clock.machine)]));
}
function headline(card: Card) {
  const value =
    card.format === "clock"
      ? new Date(card.value * 1000).toISOString().slice(11, 19)
      : card.value.toLocaleString("en-US", { maximumFractionDigits: 3 });
  return value + " " + card.unit;
}
const meaning: Record<string, string> = {
  "annual.days": "按有用量的日期去重。weekends 是其中的周六日天数，streak 是最长连续天数。",
  "annual.tokens": "n 与大字同单位，total 是原始 Token 总数。cachePct 是缓存读取占输入的百分比。",
  "annual.model": "按用量记录数排名。days 是冠军出场天数，share 的分母是全部记录，tied=1 表示记录数并列。",
  "annual.estimate": "日志美元估价，quotedPct 为有价格的 Token 占比。",
  "annual.paid": "机主提供的实付，币种见大字。",
  "book.half": "把活跃日按 Token 从高到低排列，累计达到一半至少需要 n 天。",
  "app.list": "有用量记录的客户端数。model 是接单最多的客户端。",
  "app.brand": "Claude Code 的 total 条用量记录中，有 n 条的模型标签是 DeepSeek。",
  "model.volume": "按记录数第一的模型。share 是记录占比，tokens 是 Token 占比，两个字段的单位都是百分比。",
  "time.lateDays": "机主在零点至五点前开始过 Codex 回合的不同夜晚数是 n，期间开始的回合数是 turns。",
  "month.carousel": "相邻月份用量记录冠军的连续变更次数，first 是第一次换冠的月份。",
  "image.factory": "Codex 单轮成功生图次数的最高值。monthTotal 是该月总数，other 是同月其余回合合计。",
  "phrases.peek": "含“看一下”的 Codex 短消息共 cases 轮。n 是其中工具动作最多那一轮的命令条数，chars 也只属于该轮。",
  "mix.thankTools": "含“谢谢”的 cases 轮单条短消息里，Codex 的工具动作合计 n 次。",
  "clock.user": "机主给 Codex 发消息最多的当地小时，messages 是该小时的消息数。",
  "clock.weekend": "给 Codex 发消息的高峰小时。weekday 对应周一至周五，n 对应周六和周日。",
  "claude.maxChildren": "n 是助手最多的那段 Claude Code 对话。total 是全年助手总数，来自 roots 段对话。",
  "clock.gap": "在 requestDays 的不同日期按时分合并，minuteTime 没有用量记录。",
};
export function editorBrief(f: Facts, all = false) {
  const choices = storyChoices(f);
  const candidates = awards(f).slice(0, all ? undefined : 3);
  const ids = new Set(candidates.map((c) => c.fact));
  const selected = [...choices.filter((h) => ids.has(h.id)), ...choices.filter((h) => !ids.has(h.id))].slice(
    0,
    all ? undefined : storyLimit,
  );
  return {
    year: f.year,
    timeZone: f.timeZone,
    until: f.until,
    storyCount: choices.length,
    portraits: portraitCatalog,
    titleChoices: candidates.map(({ id, name, fact, score, reason }) => ({
      id,
      name,
      fact,
      score,
      reason,
      criteria: criteria[id],
    })),
    ledger: f.annual?.ledger,
    agents: f.agents?.filter((a) => a.days).map((a) => ({ source: a.source, status: a.status })),
    choices: selected.map((h) => {
      const card = onPage(fromFact(h, { id: h.id, title: "预览", body: "预览" }, f));
      return {
        id: h.id,
        group: h.group,
        episode: h.episode,
        source: h.source,
        quality: h.quality,
        meaning: meaning[h.id] ?? h.scope + " · " + h.basis,
        headline: headline(card),
        chart: card.figure?.title,
        ...(card.figure?.kind === "race" ? {} : { picture: storyScenes[storyArt(h.id)] }),
        fields: fields(f, h),
      };
    }),
  };
}

function wording(template: string, h: Fact | undefined, warn: (msg: string) => void) {
  if (/[你您我]/.test(template.replace(/[“「][^”」\n]*[”」]/gu, "")))
    warn("检查第一或第二人称，改由机主或具体工具做主语。");
  if (
    /不等于|不能据此|无法(?:推断|判断|确认|推算)|仅限这批|只限这批|不算净消费|物理后端|不含订阅费|不算实付|口径说明|限于留存/.test(
      template,
    )
  )
    warn("删去统计说明，直接把观察范围写进主句。");
  if (/命中[“「]|主账|留存明细|零值/.test(template)) warn("把日志术语换成人话，写清谁做了什么。");
  if (!h) return;
  if (h.id === "annual.days") {
    if (/\{weekends\}\s*个?周末(?!日|天)/u.test(template))
      warn("{weekends} 是周六、周日的天数。写成“周末占了 {weekends} 天”。");
    if (
      h.values.weekends < h.values.n &&
      /(只在周末|周末才(?!是)|只有周末|工作日(都|全)?(不|没|放假)|工作日.{0,9}休息日)/u.test(template)
    )
      warn("工作日也有用量。可写周末占比，不要说只在周末使用。");
    if (h.values.streak < h.values.n && /\{firstDay\}\s*日起[，, ]*(连签|连续)/u.test(template))
      warn("首个活跃日不一定是最长连签的起点。");
  }
  if (h.id === "agents.children") {
    if (/\{grandchildren\}.{0,7}(?:继续|还能|再去|负责)(?:下派|派单|招|叫)/u.test(template))
      warn("{grandchildren} 是由助手招来的二级助手数，并非能继续派单的上级数。");
    if (
      !h.values.grandchildren &&
      /助手.{0,3}(又|自己|也).{0,4}(招|带|派)|连.{0,3}助手都|二级(转包|派单)/u.test(template)
    )
      warn("这份记录没有二级派发，别写成助手还招了人。");
    if (/(?:共|全部|机主的)\s*\{roots\}\s*段.{0,14}都/u.test(template))
      warn("{roots} 只统计派过助手的根对话，不能推出全部对话都派了人。");
  }
  if (
    (h.id === "clock.user" || h.id === "habits.rhythm") &&
    /准点|准时|整点|卡在.{0,8}点发|跨(?:度|了|越)?\s*\{days\}/u.test(template)
  )
    warn("只能定位到小时段，不能推断准点。days 是有消息的日期数，不是首尾相隔天数。");
  if (h.id === "time.lateDays" && /午夜.{0,6}(准时|准点)|每天零点/u.test(template))
    warn("凌晨五点前的回合分布不能证明零点准时开工。");
  if (h.id === "annual.estimate" && /每(笔|次|条).{0,8}(价|收费|账单)/u.test(template))
    warn("标价覆盖以 Token 为分母，不能推断每笔请求都标了价。");
  if (h.id === "time.quickReturn" && h.values.n > 1 && /(同一段|一段|单个|一个).{0,5}对话.{0,22}\{n\}/u.test(template))
    warn("每一对相邻回合属于同一段对话，{n} 是全年各段对话的合计次数。");
  if (h.id === "model.names" && /平均分|不偏心|一视同仁|雨露均沾|平分秋色/.test(template))
    warn("模型种类数不能证明用量平均。");
  if (
    (h.id === "clock.user" || h.id === "clock.weekend") &&
    /(才(?:算)?开工|第一次|首条|最早|才上线|睡醒|才起床)/.test(template)
  )
    warn("最常发消息的时段与最早开工时间是两个指标。");
  if (h.id === "time.lateDays" && /\{n\}\s*个?回合/.test(template)) warn("{n} 是不同的夜晚数，回合数用 {turns}。");
  if (h.id === "phrases.peek" && /用(?:时|了)?\s*\{seconds\}\s*秒.{0,6}(?:跑|执行)/.test(template))
    warn("{seconds} 是整轮时长，不能直接当作执行命令的耗时。");
  if (
    h.id === "annual.estimate" &&
    /(实付|扣款|付了|花了|账单已付|支付了|买单|刷掉|实际支出|花掉)/.test(template) &&
    !/(估价|估算|估计|预估)/.test(template)
  )
    warn("本条是日志估价，不能写成实际扣款。");
  if (
    h.id === "annual.model" &&
    /Token.{0,7}(冠军|第一|之王|最多)|(耗|烧|用).{0,6}(最多|第一).{0,5}Token/i.test(template)
  )
    warn("该名次按用量记录数计算，不能写成 Token 排名。");
  if (h.id === "annual.tokens") {
    const scale = h.unit.match(/^[万亿]/)?.[0];
    if (scale && /\{n\}\s*(?:个\s*)?Tokens?/i.test(template))
      warn("此处 {n} 的单位是 " + h.unit + "。原始总数请用 {total}。");
    if (/\{total\}\s*[亿万]/.test(template)) warn("{total} 已是原始 Token 数，不要再放大单位。");
    if (template.includes("{cachePct}") && !/(输入|读入|读进|读取的内容)/.test(template))
      warn("缓存占比的分母是输入 Token，请交代输入范围。");
  }
  if (
    h.id === "phrases.peek" &&
    template.includes("{cases}") &&
    /(同类|每次|每轮|全都).*(不动手|都没|就跑|不改)/.test(template)
  )
    warn("命令数和编辑数只属于峰值那一轮。");
  if (h.id === "app.brand" && !/DeepSeek/i.test(template))
    warn("请在标题或正文点明 Claude Code 记录里的 DeepSeek 标签。");
  if (h.id === "clock.hit" && h.values.usageTime == null && /(同一轮|这轮|这条消息|才入账|等了)/.test(template))
    warn("没有同轮首笔用量，不能推断这条消息的等待时间。");
}

function reason(e: unknown) {
  if (e instanceof z.ZodError) return e.issues.map((i) => i.path.join(".") + " " + i.message).join("，");
  return e instanceof Error ? e.message : "稿件格式错误";
}

export function prepareDraft(f: Facts, raw: unknown) {
  const errors: Notice[] = [],
    warnings: Notice[] = [],
    pages: {
      page: number;
      id: string;
      headline: string;
      title: string;
      body: string;
      art?: Card["art"];
      picture?: string;
    }[] = [];
  const result = draftSchema.safeParse(raw);
  if (!result.success) {
    for (const i of result.error.issues) {
      const [key, index, ...rest] = i.path;
      const where =
        key === "stories" && typeof index === "number"
          ? ["第 " + (index + 2) + " 页", ...rest].join(" · ")
          : i.path.join(".") || "draft";
      const message =
        i.code === "too_big"
          ? "最多 " + i.maximum + (i.origin === "array" ? " 项" : " 字符。")
          : i.code === "unrecognized_keys"
            ? "请移除稿件结构以外的字段。"
            : i.code === "invalid_value"
              ? "请检查版本、字段取值或插画名称。"
              : i.code === "invalid_type"
                ? "缺少必填项或类型不正确。"
                : i.code === "too_small"
                  ? "内容不能为空。"
                  : i.message;
      errors.push({ where, message });
    }
    return { check: { ok: false, errors, warnings, pages }, wrapped: undefined };
  }
  const d: Draft = result.data;
  const facts = new Map(f.highlights.map((h) => [h.id, h]));
  const groups = new Map<string, number>(),
    episodes = new Map<string, number>();
  const selected = new Set(d.stories.map((s) => s.id));
  const badge = d.personaFact ? facts.get(d.personaFact) : undefined;
  if (d.personaFact && (!badge || !selected.has(d.personaFact)))
    errors.push({ where: "personaFact", message: "只能绑定主线已选的事实。" });
  const glyphs = (text: string, warn: (msg: string) => void) => {
    const missing = missingGlyphs(text);
    if (missing.length) warn("内置字库没有「" + missing.join("") + "」，图片里整行都会换字体。请换个说法。");
  };
  const warnTitle = (message: string) => warnings.push({ where: "persona", message });
  wording(d.persona.name + "\n" + d.persona.tagline, badge, warnTitle);
  glyphs(d.persona.name + d.persona.tagline, warnTitle);
  for (const [i, s] of d.stories.entries()) {
    const h = facts.get(s.id),
      page = i + 2,
      where = "第 " + page + " 页 · " + s.id;
    const fail = (message: string) => errors.push({ where, message }),
      warn = (message: string) => warnings.push({ where, message });
    if (!h) {
      fail("没有可引用的事实，检查 brief --all。");
      continue;
    }
    const prior = groups.get(h.group) ?? (h.episode ? episodes.get(h.episode) : undefined);
    if (prior) fail("与第 " + prior + " 页使用了同组或同一回合的素材。");
    else {
      groups.set(h.group, page);
      if (h.episode) episodes.set(h.episode, page);
    }
    try {
      const card = onPage(fromFact(h, s, f));
      if (card.body.length > 76) throw new Error("正文展开后 " + card.body.length + " 字符，上限 76。");
      checkStory(f.year, card);
      pages.push({ page, id: h.id, headline: headline(card), title: card.title, body: card.body });
      wording(s.title + "\n" + s.body, h, warn);
      glyphs(card.title + card.body, warn);
    } catch (e) {
      const msg = reason(e);
      fail(msg + (/没有字段|占位符/.test(msg) ? " 可用字段 " + Object.keys(fields(f, h)).join("、") : ""));
    }
  }
  let persona, portrait, titleCheck, wrapped;
  if (!errors.length)
    try {
      const report = compose(f, d);
      persona = report.persona;
      const candidates = awards(f),
        support = candidates.find(
          (c) => c.id === report.persona.portrait && (!d.personaFact || c.fact === d.personaFact),
        );
      const fact = d.personaFact ?? support?.fact;
      titleCheck = {
        eligible: !!support,
        recommended: candidates[0]?.id,
        fact,
        reason: support?.reason,
        included: !!fact && selected.has(fact),
      };
      portrait = portraitCatalog.find((item) => item.id === report.persona.portrait);
      if (d.persona.portrait && d.persona.portrait !== persona.portrait)
        warnings.push({
          where: "persona.portrait",
          message: "已使用这个称号的专属插图 " + persona.portrait + "，可移除草稿中的编号。",
        });
      for (const [i, story] of report.stories.entries()) {
        if (story.figure?.kind !== "race") Object.assign(pages[i], { art: story.art, picture: storyScenes[story.art] });
      }
      wrapped = report;
    } catch (e) {
      errors.push({ where: "draft", message: reason(e) });
    }
  return { check: { ok: !!wrapped, errors, warnings, persona, portrait, titleCheck, pages }, wrapped };
}
