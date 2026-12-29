import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { autoDraft, compose, display, verify } from "../dist/content/compose.js";
import { renderHtml, renderPng } from "../dist/render.js";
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
test("网页只带允许公开的字段，不引用外部文件", async () => {
  const p = display(report);
  const markup = renderHtml(p, { shared: true });
  const payload = JSON.parse(markup.split('id="payload" type="application/json">')[1].split("</script>")[0]);
  assert.deepEqual(payload.report, p);
  assert.doesNotMatch(JSON.stringify(payload.report), /template|highlights/);
  assert.ok(markup.includes("data:image/png;base64,"));
  assert.ok(!markup.includes("<script src="));
  assert.ok(!markup.includes(draft.stories[0].id));
  await assert.rejects(renderPng(p, "../5"), /页码/);
});
test("CLI PNG 是真实竖版 PNG，有封面、内页、称号卡", async () => {
  for (const n of ["cover", "2", "badge"]) {
    const png = await renderPng(display(report), n);
    assert.equal(png.subarray(1, 4).toString(), "PNG");
    assert.equal(png.readUInt32BE(16), 1080);
    assert.equal(png.readUInt32BE(20), 1440);
    assert.ok(png.length > 30000);
  }
});
test("端到端使用隔离目录采集、改写，导出可以上传的网页", (t) => {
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
  const days = JSON.parse(cli("brief")).choices.find((c) => c.id === "annual.days");
  assert.equal(days.source, "annual");
  assert.equal(days.quality, "observed");
  writeFileSync(join(dir, "draft.json"), JSON.stringify(autoDraft(JSON.parse(readFileSync(join(dir, "facts.json"))))));
  assert.equal(JSON.parse(cli("compose")).html, join(dir, "wrapped.html"));
  assert.doesNotMatch(readFileSync(join(dir, "wrapped.html"), "utf8"), /CANARY/);
  const share = cli("export", "--page", "web").trim();
  assert.equal(share, join(dir, "share.html"));
  assert.equal(statSync(share).mode & 0o777, 0o644);
  assert.equal(statSync(join(dir, "wrapped.html")).mode & 0o777, 0o600);
  const html = readFileSync(share, "utf8");
  assert.match(html, /property="og:title"/);
  assert.doesNotMatch(html, /CANARY|"yearbook":|"breakdown":|"bonus":|"chapters":/);
  for (const cmd of ["publish", "serve", "unpublish"]) assert.throws(() => cli(cmd), /未知命令/);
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
