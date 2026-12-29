import assert from "node:assert/strict";
import test from "node:test";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { autoDraft, compose, display, extras, inspectPublished, verify } from "../dist/content/compose.js";
import { tiles } from "../dist/content/figures.js";
import { recipe } from "../dist/content/recipes.js";
import { figureSvg } from "../dist/figure.js";
import { spread } from "../dist/spread.js";
import { calendarData, calendarPoster } from "../dist/calendar.js";
import { booklet } from "../dist/yearbook/summary.js";
import { poster } from "../dist/poster.js";
import { colors, publication, renderHtml } from "../dist/render.js";
import { example } from "./yearbook-fixture.mjs";
import { temp } from "./fixtures.mjs";

const facts = example(),
  draft = autoDraft(facts),
  wrapped = compose(facts, draft),
  report = display(wrapped);
const payload = (input, opts) =>
  JSON.parse(renderHtml(input, opts).split('id="payload" type="application/json">')[1].split("</script>")[0]);
const local = { localAnnual: facts.annual, local: { facts, wrapped } };
test("主线与加映均为第三人称，卡面可用独立字段生成且没有未替换的占位符", () => {
  const stories = report.stories.concat(extras(facts, wrapped));
  assert.equal(report.stories.length, 27);
  assert.ok(stories.length > 27);
  for (const s of stories) {
    assert.doesNotMatch(s.title + s.body, /[我你您咱{}]/);
    assert.ok(s.figure, s.title);
    const svg = poster({ ...report, stories: [s] }, 1, { [s.art]: "data:image/png;base64," }, colors, false, true);
    assert.match(svg, /width="1080" height="1440"/);
    assert.ok(svg.includes(s.figure.title));
    assert.doesNotMatch(svg, /NaN|undefined|Infinity/);
    assert.ok(!("id" in s) && !("template" in s));
  }
  for (const h of facts.highlights) {
    const copy = recipe(h);
    if (!copy) continue;
    assert.doesNotMatch(copy.title + copy.body, /[我你您咱]/);
    const story = compose(facts, {
      version: 1,
      persona: { name: "单页试印", tagline: "这一页单独成篇。" },
      stories: [copy],
    }).stories[0];
    assert.ok(story.figure, h.id);
  }
});
test("闰年活动格按日合并，区分范围外、无用量、同日多端与同值", () => {
  const f = {
    year: 2024,
    annual: { first: "2024-02-28", last: "2024-03-03" },
    yearbook: {
      daily: [
        { date: "2024-02-28", records: 1 },
        { date: "2024-02-29", records: 2 },
        { date: "2024-02-29", records: 9 },
        { date: "2024-03-02", records: 1 },
        { date: "2024-03-03", records: 7 },
      ],
    },
  };
  const t = tiles(f);
  assert.equal(t.length, 366);
  assert.equal(t.slice(57, 64), ".14013.");
  const svg = figureSvg({ ...report.stories[0].figure, tiles: t }, 2024);
  assert.equal(svg.match(/data-day=/g).length, 366);
  assert.ok(svg.includes("2 月 29 日") && svg.includes("12 月 31 日"));
  const nonleap = report.stories[0];
  assert.equal(nonleap.figure.tiles.length, 365);
  assert.equal(nonleap.figure.tiles.replace(/[0.]/g, "").length, facts.annual.days);
});
test("分享单页只带它的图和口径，所有精确日量只进入本地年报", () => {
  const first = publication(report, "2"),
    pub = payload(first, local);
  assert.deepEqual(Object.keys(pub.report).sort(), ["persona", "stories", "version", "year"]);
  assert.equal(pub.report.stories.length, 1);
  assert.equal(pub.report.stories[0].figure.kind, "heat");
  for (const out of [pub, payload(report, { ...local, publicURL: "https://example.org/s/demo" })]) {
    for (const k of ["yearbook", "breakdown", "chapters", "bonus"]) assert.equal(out[k], undefined);
  }
  const full = payload(report, local);
  assert.equal(full.yearbook.days.length, facts.annual.days);
  for (const [i, k] of [
    [1, "records"],
    [2, "tokens"],
  ])
    assert.equal(
      full.yearbook.days.reduce((s, d) => s + d[i], 0),
      facts.annual[k],
    );
  const hidden = JSON.stringify(payload(publication(report, "receipt", true), local).report);
  assert.doesNotMatch(hidden, /figure|tiles|yearbook|estimatedCents|quotedPct|paid/);
  assert.ok(Buffer.byteLength(JSON.stringify({ report, days: 30 })) < 65536);
});
test("校验拒绝日历长度不符、卡面篡改、非展示字段和异常小时数", () => {
  for (const change of [
    (x) => (x.figure.tiles += "."),
    (x) => x.value++,
    (x) => (x.figure.tiles = "0".repeat(365)),
    (x) => (x.figure.note = "https://example.com"),
    (x) => (x.figure.raw = [{ text: "secret" }]),
  ]) {
    const copy = publication(structuredClone(report), "2");
    change(copy.story);
    assert.throws(() => inspectPublished(copy));
  }
  const r = structuredClone(wrapped);
  r.stories[0].figure.note = "新说法";
  assert.throws(() => verify(facts, r), /不一致/);
  const hour = structuredClone(report.stories.find((s) => s.figure.kind === "hours"));
  hour.figure.rows[0].series.push(5);
  assert.throws(() => inspectPublished({ version: 1, year: report.year, only: "story", story: hour }));
});
test("老稿件仍可重放，单页不需要额外的主账或插图", () => {
  const original = compose(facts, draft, true);
  assert.ok(!original.stories.some((s) => s.figure));
  assert.deepEqual(verify(facts, original), original);
  const sample = (name) => JSON.parse(readFileSync(new URL("../examples/" + name + ".json", import.meta.url)));
  const demo = compose(sample("sample"), sample("letter"));
  assert.ok(demo.stories.every((s) => s.figure));
  assert.doesNotMatch(JSON.stringify(demo), /NaN|undefined/);
});
test("预览单张加映卡不上传本机年报", (t) => {
  const dir = temp(t);
  for (const [name, value] of Object.entries({ facts, wrapped }))
    writeFileSync(join(dir, name + ".json"), JSON.stringify(value));
  const run = (page) =>
    execFileSync(process.execPath, ["dist/cli.js", "publish", "--year", "2026", "--dir", dir, "--page", page], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  const visible = JSON.parse(run("extra-1")).report;
  assert.equal(visible.only, "story");
  assert.deepEqual(visible.story, extras(facts, wrapped)[0]);
  assert.ok(!("receipt" in visible) && !("yearbook" in visible));
  assert.throws(() => run("extra-999"));
});
test("称号只可引用主线单条事实，发布时仅保留展开的获奖理由", () => {
  const load = (name) => JSON.parse(readFileSync(new URL("../examples/" + name + ".json", import.meta.url)));
  const f = load("sample"),
    d = autoDraft(f);
  assert.equal(d.personaFact, "agents.children");
  const wrapped = compose(f, d),
    badge = publication(display(wrapped), "badge");
  assert.equal(badge.persona.tagline, "派出 18 个 AI 助手。\n2 个是助手招的。");
  assert.doesNotMatch(JSON.stringify(badge), /agents\.children|credit|grandchildren|receipt|stories/);
  assert.throws(() => compose(f, { ...d, stories: d.stories.filter((s) => s.id !== d.personaFact) }), /主线/);
  assert.throws(() => compose(f, { ...d, persona: { ...d.persona, tagline: "带了 100 个助手" } }), /数字/);
  assert.throws(() => verify(f, { ...wrapped, persona: { ...wrapped.persona, tagline: "带了 100 个助手" } }), /不一致/);
});
test("翻页与图片按题材选构图，活动用地砖，月榜用整幅堆叠图", () => {
  const page = (k) => report.stories.find((s) => s.scene === k);
  assert.ok(new Set(report.stories.map((s) => s.scene).filter(Boolean)).size >= 18);
  for (const wide of [true, false]) {
    const heat = spread(page("tiles"), report.year, "data:image/png;base64,", wide);
    assert.equal(heat.match(/data-day=/g).length, 365);
    const month = spread(page("ribbon"), report.year, "data:image/png;base64,", wide);
    assert.equal(month.match(/data-month=/g).length, 12);
    assert.ok(month.includes("自动审核") === false);
    assert.ok(!month.includes("<image"));
    assert.ok(spread(page("alarm"), report.year, "", wide).includes("10:31"));
    assert.ok(spread(page("ping"), report.year, "", wide).includes("10:31:18"));
  }
  const data = calendarData(booklet(facts.yearbook));
  const race = page("ribbon").figure;
  assert.deepEqual(race.legend, data.legend);
  assert.deepEqual(
    race.bands,
    data.months.map((x) => x.mix),
  );
  const calendar = calendarPoster(data, report.year, "data:image/png;base64,");
  assert.equal(calendar.match(/data-month=/g).length, 12);
  for (const name of race.legend) assert.ok(calendar.includes(name));
});
test("月历图例、月份和比例相互匹配，拒绝多余和缺失的份额", () => {
  const s = report.stories.find((s) => s.scene === "ribbon");
  for (const mutate of [
    (f) => f.bands.pop(),
    (f) => f.legend.pop(),
    (f) => f.bands[0].fill(0),
    (f) => delete f.legend,
  ]) {
    const story = structuredClone(s);
    mutate(story.figure);
    assert.throws(() => inspectPublished({ version: 1, year: report.year, only: "story", story }), /月历/);
  }
});
test("页面和分享不携带方法说明，改写后仍能核对原始依据", () => {
  const forbidden =
    /统计口径|仅供回忆|无法判断|无法推算|不是实付|不能证明|用量无法|不能推断|实际扣款|不能横向|文学发挥|同一时段整机/;
  const pageData = payload(report, local);
  for (const story of [...report.stories, ...pageData.bonus]) {
    assert.equal(story.proof, undefined);
    assert.equal(story.figure.source, undefined);
    assert.equal(story.figure.note, undefined);
    assert.doesNotMatch(JSON.stringify(story), forbidden);
    for (const wide of [true, false]) {
      const pic = poster(
        { ...report, stories: [story] },
        1,
        { [story.art]: "data:image/png;base64," },
        colors,
        wide,
        true,
      );
      assert.doesNotMatch(pic, /NaN|Infinity|undefined|(?:stroke|fill)="null"/);
      assert.doesNotMatch(pic, forbidden);
    }
  }
  assert.ok(wrapped.stories[0].proof);
  const html = renderHtml(report, local).replace(/data:image\/png;base64,[\w+/=]+/g, "");
  assert.doesNotMatch(html, forbidden);
  const badge = publication(report, "badge");
  assert.doesNotMatch(JSON.stringify(badge), /bands|tiles|proof|scene/);
});
test("老版海报能验证，正文里的自定义标题仍然生效", () => {
  const old = compose(facts, draft, false, false);
  assert.equal(old.layout, "poster");
  assert.deepEqual(verify(facts, old), old);
  const s = structuredClone(report.stories[0]);
  s.title = "键盘上班日历";
  const out = spread(s, report.year, "", true);
  assert.ok(out.includes("键盘上") && out.includes("班日历"));
  assert.doesNotMatch(out, /考勤表/);
});
