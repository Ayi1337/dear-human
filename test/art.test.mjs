import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import {
  illustrateStories,
  portraitCatalog,
  portraitFor,
  portraits,
  storyArt,
  storyIds,
  storyScenes,
} from "../dist/art.js";
import { compose, checkPublic, display, verify } from "../dist/content/compose.js";
import { editorBrief } from "../dist/content/editor.js";
import { review } from "./fixtures.mjs";
import { poster } from "../dist/poster.js";
import { renderHtml, renderPng } from "../dist/render.js";

const read = (name) => JSON.parse(readFileSync("examples/" + name + ".json", "utf8"));
const facts = read("sample"),
  draft = read("letter");
const data = (r) => JSON.parse(renderHtml(r).split('id="payload" type="application/json">')[1].split("</script>")[0]);
const png = (id) => "data:image/png;base64," + readFileSync("web/art/" + id + ".png").toString("base64");

test("每个称号匹配独有的角色。年报只打包获得的称号图，编辑选项同步", () => {
  const files = [...storyIds, "letter", ...portraitCatalog.map((p) => p.id)];
  assert.deepEqual(
    readdirSync("web/art")
      .filter((f) => f.endsWith(".png"))
      .sort(),
    files.map((id) => id + ".png").sort(),
  );
  assert.equal(new Set(files.map(png)).size, files.length);
  assert.deepEqual(editorBrief(facts).portraits, portraitCatalog);
  const page = display(compose(facts, draft));
  for (const { id, name, description } of portraitCatalog) {
    const persona = { name, tagline: "深夜里，助手也开始写剧本。" };
    assert.equal(portraitFor(persona), id);
    const { images, colors, portraitDescription } = data({ ...page, persona });
    assert.equal(portraitDescription, description);
    assert.ok(!Object.keys(images).some((k) => k in portraits));
    assert.ok(images.honor === png(id), id);
    assert.equal(colors.honor, portraits[id][2]);
  }
});

test("自拟称号依次按指定角色、名字、签名和引用事实选图", () => {
  const custom = { name: "幕后搭档", tagline: "今年的活儿有点多。" };
  assert.equal(portraitFor({ ...custom, name: "周六值班员", tagline: "有个助手。" }), "weekend");
  assert.equal(portraitFor({ ...custom, tagline: "又要重试了。" }), "collector");
  const d = { ...draft, persona: custom, stories: [...draft.stories].reverse() };
  const w = compose(facts, d);
  assert.equal(w.persona.portrait, "foreman");
  assert.deepEqual(verify(facts, w), w);
  const page = display(w);
  assert.ok(data(page).images.honor === png("foreman"));
  d.persona = { ...custom, portrait: "terminal" };
  const next = verify(facts, compose(facts, d));
  assert.equal(review(facts, d).portrait.id, "terminal");
  assert.equal(display(next).persona.portrait, "terminal");
  d.persona.name = "星夜派";
  assert.equal(compose(facts, d).persona.portrait, "stargazer");
  assert.equal(review(facts, d).warnings.filter((w) => w.where === "persona.portrait").length, 1);
  for (const portrait of ["../letter", "__proto__", "prize", "constructor", "https://example.org/a.png"]) {
    const persona = { ...custom, portrait };
    assert.throws(() => checkPublic({ ...page, persona }));
    assert.throws(() => compose(facts, { ...d, persona }));
  }
});

test("手选故事图优先保留，自动选图避开同题重复。图表月历不占用插图", () => {
  const make = (id, art = storyArt(id)) => ({ id, art });
  const batch = [
    make("month.carousel"),
    make("annual.days"),
    make("image.census"),
    make("image.direct"),
    make("image.factory"),
  ];
  assert.deepEqual(
    illustrateStories(batch)
      .slice(1)
      .map((s) => s.art),
    ["calendar", "painter", "movie", "camera"],
  );
  const [first, last] = illustrateStories(
    [make("annual.model"), make("model.turns", "prize")],
    new Set(["model.turns"]),
  );
  assert.equal(last.art, "prize");
  assert.notEqual(first.art, last.art);
  assert.equal(storyArt("claude.maxRead"), "bindery");
  const d = structuredClone(draft);
  d.stories[0].art = "beeper";
  const w = compose(facts, d);
  assert.equal(w.stories[0].art, "beeper");
  assert.deepEqual(
    review(facts, d).pages.map((p) => p.art),
    w.stories.map((s) => s.art),
  );
  assert.deepEqual(verify(facts, w), w);
});

test("审稿提示内置字库没有的字，选题和审稿都说明插图画了什么", () => {
  const d = structuredClone(draft);
  assert.ok(!review(facts, d).warnings.some((w) => w.message.includes("字库")));
  d.stories[0].title = "机器还没打烊";
  assert.match(review(facts, d).warnings.find((w) => w.message.includes("字库")).message, /「烊」/);
  assert.deepEqual(Object.keys(storyScenes), storyIds);
  const days = editorBrief(facts, true).choices.find((c) => c.id === "annual.days");
  assert.equal(days.picture, storyScenes.calendar);
  for (const p of review(facts, d).pages) assert.equal(p.picture, storyScenes[p.art]);
});

test("没有图表的海报也给大数加千分位", () => {
  const r = display(compose(facts, draft));
  const { figure, scene, ...story } = r.stories[0];
  const svg = poster({ ...r, stories: [{ ...story, value: 19607, unit: "次 Bash" }] }, 1, {}, {});
  assert.match(svg, />19,607 次 Bash</);
});

test("模型冠军和年度称号分别用图。整份年报和称号卡指向同一角色", async () => {
  const r = display(compose(facts, draft));
  const { images } = data(r);
  assert.ok(images.prize === png("prize"));
  assert.ok(images.honor === png("foreman"));
  const second = { ...r, persona: { ...r.persona, name: "深夜总调度", portrait: "dispatcher" } };
  const badge = await renderPng(r, "badge");
  assert.ok(!badge.equals(await renderPng(second, "badge")));
  const page = String(r.stories.length + 2 + Number(!!r.receipt));
  assert.ok((await renderPng(r, page)).equals(badge));
});
