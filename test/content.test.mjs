import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { autoDraft, compose, display, verify } from "../dist/content/compose.js";
import { publication, renderHtml, renderPng } from "../dist/render.js";
import { temp, raw, log } from "./fixtures.mjs";
import { installSkill } from "../dist/files.js";

const load = (name) => JSON.parse(readFileSync(new URL("../examples/" + name + ".json", import.meta.url)));
const facts = load("sample"),
  draft = load("letter");
const report = compose(facts, draft);
const changed = (f, mutate) => {
  const x = structuredClone(f);
  mutate(x);
  return x;
};

test("手写草稿中引用的数字由本机解析，未知变量、手写数字及跨页越界被拒绝", () => {
  assert.equal(report.stories[3].body.includes("79"), true);
  for (const body of [
    "故事 {absent}",
    "破纪录 123",
    "偷偷塞 {__proto__}",
    "网址 https://example.com",
    "<img>",
    "/Users/name/secret",
    "foo@sample.org",
  ]) {
    assert.throws(() =>
      compose(
        facts,
        changed(draft, (x) => (x.stories[0].body = body)),
      ),
    );
  }
  assert.throws(() =>
    compose(
      facts,
      changed(draft, (x) => (x.stories[0].id = "no.such")),
    ),
  );
  assert.throws(() =>
    compose(
      facts,
      changed(draft, (x) => (x.stories[0].privateKey = "unused")),
    ),
  );
});
test("同组或同回合只用一次，重写时核对数值、证据与版本", () => {
  for (const change of [
    (x) => (x.highlights[1].group = x.highlights[0].group),
    (x) => {
      x.highlights[0].episode = x.highlights[1].episode = "s8";
    },
  ]) {
    const copy = changed(facts, change);
    assert.throws(() => compose(copy, draft), /重复/);
    assert.doesNotThrow(() => compose(copy, autoDraft(copy)));
  }
  assert.deepEqual(verify(facts, report), report);
  for (const mutate of [
    (x) => x.year--,
    (x) => x.stories[0].value++,
    (x) => (x.stories[3].body = "数字 77"),
    (x) => (x.stories[0].proof = "随便说"),
  ]) {
    assert.throws(() => verify(facts, changed(report, mutate)));
  }
});
test("单页、称号、整份报告只带允许公开的字段", () => {
  const p = display(report);
  const story = publication(p, "2"),
    badge = publication(p, "badge");
  assert.equal(story.story.title, p.stories[0].title);
  assert.ok(!("persona" in story));
  assert.ok(!("stories" in badge));
  assert.throws(() => publication(p, "1"));
  assert.throws(() => publication(p, "../5"));
  for (const x of [story, badge, p]) {
    const markup = renderHtml(x);
    const payload = JSON.parse(markup.split('id="payload" type="application/json">')[1].split("</script>")[0]);
    assert.ok(!JSON.stringify(payload.report).includes("template"));
    assert.ok(!JSON.stringify(payload.report).includes("highlights"));
    assert.ok(markup.includes("data:image/png;base64,"));
    assert.ok(!markup.includes("<script src="));
    assert.ok(!markup.includes(draft.stories[0].id));
  }
});
test("CLI PNG 是真实竖版和横版 PNG，有封面、内页、称号卡", async () => {
  for (const [n, wide] of [
    ["cover", false],
    ["2", false],
    ["badge", true],
  ]) {
    const png = await renderPng(display(report), n, wide);
    assert.equal(png.subarray(1, 4).toString(), "PNG");
    assert.equal(png.readUInt32BE(16), wide ? 1200 : 1080);
    assert.equal(png.readUInt32BE(20), wide ? 630 : 1440);
    assert.ok(png.length > 30000);
  }
});
test("端到端使用隔离目录采集、改写和导出，默认发布不发送", (t) => {
  const home = temp(t),
    dir = join(home, "out");
  log(home, ".codex/sessions/rollout-test.jsonl", raw());
  const cli = (cmd, ...args) =>
    execFileSync(process.execPath, ["dist/cli.js", cmd, "--year", "2026", "--home", home, "--dir", dir, ...args], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  cli("collect", "--phrases");
  assert.equal(JSON.parse(cli("inspect")).overview.codex.completed, 1);
  const [first] = JSON.parse(cli("brief")).choices;
  assert.equal(first.source, "annual");
  assert.equal(first.id, "annual.days");
  assert.equal(first.quality, "observed");
  const path = cli("draft").trim();
  cli("compose", "--draft", path);
  assert.match(cli("validate"), /校验通过/);
  assert.match(cli("preview"), /wrapped.html/);
  assert.equal(JSON.parse(cli("publish", "--page", "badge", "--url", "http://127.0.0.1:1")).report.only, "badge");
  assert.doesNotMatch(readFileSync(join(dir, "wrapped.html"), "utf8"), /CANARY/);
});

test("安装的 Skill 从任意位置使用当前构建，同名目录不覆盖", (t) => {
  const root = temp(t);
  const path = join(installSkill(root), "SKILL.md");
  const skill = readFileSync(path, "utf8");
  assert.ok(skill.includes(join(process.cwd(), "dist/cli.js")));
  assert.doesNotMatch(skill, /npm ci/);
  assert.throws(() => installSkill(root), /已有/);
  assert.equal(readFileSync(path, "utf8"), skill);
});
