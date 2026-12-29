import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { illustrateStories, portraitCatalog, portraitFor, portraits, storyIds, storyArt } from "../dist/art.js";
import { compose, display, inspectPublished, verify } from "../dist/content/compose.js";
import { editorBrief, review } from "../dist/content/editor.js";
import { publication, renderHtml, renderPng, socialImage } from "../dist/render.js";

const read = (name) => JSON.parse(readFileSync("examples/" + name + ".json", "utf8"));
const facts = read("sample"),
  draft = read("letter");
const data = (r) => JSON.parse(renderHtml(r).split('id="payload" type="application/json">')[1].split("</script>")[0]);
const png = (id) => "data:image/png;base64," + readFileSync("web/art/" + id + ".png").toString("base64");

test("每个称号匹配独有的角色。称号页只打包自己的图，编辑选项和 CLI 同步", () => {
  const files = [...storyIds, "letter", ...portraitCatalog.map((p) => p.id)];
  assert.deepEqual(
    readdirSync("web/art")
      .filter((f) => f.endsWith(".png"))
      .sort(),
    files.map((id) => id + ".png").sort(),
  );
  assert.equal(new Set(files.map(png)).size, files.length);
  assert.deepEqual(editorBrief(facts).portraits, portraitCatalog);
  const list = execFileSync(process.execPath, ["dist/cli.js", "portraits"], { encoding: "utf8" });
  for (const { id, name, description } of portraitCatalog) {
    assert.ok(list.includes(name + " · " + description));
    const persona = { name, tagline: "深夜里，助手也开始写剧本。" };
    assert.equal(portraitFor(persona), id);
    const { images, colors, portraitDescription } = data({ version: 1, year: 2026, only: "badge", persona });
    assert.equal(portraitDescription, description);
    assert.deepEqual(Object.keys(images), ["honor"]);
    assert.ok(images.honor === png(id), id);
    assert.equal(colors.honor, portraits[id][2]);
  }
});

test("自拟称号依次按指定角色、名字、签名和引用事实选图。旧稿可复核和单独分享", () => {
  const custom = { name: "幕后搭档", tagline: "今年的活儿有点多。" };
  assert.equal(portraitFor({ ...custom, name: "周六值班员", tagline: "有个助手。" }), "weekend");
  assert.equal(portraitFor({ ...custom, tagline: "又要重试了。" }), "collector");
  const d = { ...draft, persona: custom, stories: [...draft.stories].reverse() };
  const w = compose(facts, d);
  assert.equal(w.persona.portrait, "foreman");
  delete w.persona.portrait;
  assert.deepEqual(verify(facts, w), w);
  const badge = publication(display(w), "badge");
  assert.ok(data(badge).images.honor === png("foreman"));
  d.persona = { ...custom, portrait: "terminal" };
  const next = verify(facts, compose(facts, d));
  assert.equal(review(facts, d).portrait.id, "terminal");
  assert.equal(publication(display(next), "badge").persona.portrait, "terminal");
  assert.equal(data(publication(display(next), "2")).images.honor, undefined);
  d.persona.name = "星夜派";
  assert.equal(compose(facts, d).persona.portrait, "stargazer");
  assert.equal(review(facts, d).warnings.filter((w) => w.where === "persona.portrait").length, 1);
  for (const portrait of ["../letter", "__proto__", "prize", "constructor", "https://example.org/a.png"]) {
    const persona = { ...custom, portrait };
    assert.throws(() => inspectPublished({ ...badge, persona }));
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

test("模型冠军和年度称号分别用图。整份年报、独立称号卡和横向社交预览指向同一角色", async () => {
  const r = display(compose(facts, draft));
  const { images } = data(r);
  assert.ok(images.prize === png("prize"));
  assert.ok(images.honor === png("foreman"));
  const second = { ...r, persona: { ...r.persona, name: "深夜总调度", portrait: "dispatcher" } };
  const wide = await socialImage(r);
  assert.ok(wide.equals(await socialImage(publication(r, "badge"))));
  assert.ok(wide.equals(await renderPng(r, "badge", true)));
  assert.ok(!wide.equals(await socialImage(second)));
  const page = String(r.stories.length + 2 + Number(!!r.receipt));
  assert.ok((await renderPng(r, page)).equals(await renderPng(r, "badge")));
});
