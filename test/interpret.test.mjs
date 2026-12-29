import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { mockHome } from "../scripts/mock-home.mjs";
import { review, run, temp } from "./fixtures.mjs";
import { editorBrief } from "../dist/content/editor.js";
import { autoDraft, compose, display, verify } from "../dist/content/compose.js";
import { installSkill } from "../dist/files.js";

const sample = async (t, options = {}) => {
  const home = join(temp(t), "synthetic");
  mockHome(home);
  return run(home, { phrases: true, ...options });
};
const story = (id, body, title = "全年的小插曲") => ({ id, title, body });
const letter = (...stories) => ({ version: 1, persona: { name: "星夜派", tagline: "越晚越精神。" }, stories });

test("完整模拟从原始日志采集，账本镜像与重复响应不叠加，主角与 Token 冠军分离", async (t) => {
  const f = await sample(t),
    a = f.annual;
  assert.deepEqual([a.ledger, a.tokens, a.days, a.records, a.estimatedCents], ["cc-switch", 14762056, 194, 813, 3862]);
  assert.equal(a.alternatives.find((x) => x.ledger === "native").tokens, a.tokens);
  assert.equal(a.models[0].name, "deepseek-v3");
  assert.ok(a.models[1].tokens > a.models[0].tokens);
  assert.equal(f.agents.find((a) => a.source === "cursor").status, "activity");
  assert.equal(f.highlights.find((h) => h.id === "phrases.peek").values.n, 86);
  assert.doesNotMatch(JSON.stringify(f), /SYNTHETIC_PRIVATE/);
  const short = editorBrief(f),
    all = editorBrief(f, true);
  assert.equal(short.choices.length, 30);
  assert.equal(all.choices.length, short.storyCount);
  const top = all.choices.find((h) => h.id === "annual.tokens");
  assert.equal(top.fields.total, "14,762,056");
  assert.equal(top.fields.cachePct, "85.4");
  assert.equal(top.headline, "1,476.21 万 Token");
  assert.doesNotMatch(JSON.stringify(all), /SYNTHETIC_PRIVATE|"(userHours|daily|draft|template|credit)":\[/);
  const draft = autoDraft(f, 12);
  const w = compose(f, draft),
    check = review(f, draft);
  assert.equal(check.ok, true);
  assert.deepEqual(check.persona, w.persona);
  assert.deepEqual(
    check.pages.map((p) => p.body),
    w.stories.map((s) => s.body),
  );
  assert.deepEqual(
    display(verify(f, w)).stories.map((s) => s.title),
    check.pages.map((p) => p.title),
  );
});

test("原本能通过校验的错口径，改稿前能定位具体页和称号", async (t) => {
  const f = await sample(t);
  const bad = letter(
    story("annual.estimate", "你今年真的花了 {n} 美元。"),
    story("annual.model", "{model} 用掉了全年最多 Token。"),
    story("annual.tokens", "全年 Token 里 {cachePct}% 是缓存。这台电脑消耗了 {n} 个 Token。"),
    story("clock.user", "这不等于通宵在线。"),
  );
  bad.persona.tagline = "我熬了一年。";
  assert.doesNotThrow(() => verify(f, compose(f, bad)));
  const check = review(f, bad);
  assert.ok(check.ok);
  assert.ok(check.warnings.some((w) => w.where === "persona"));
  for (let n = 2; n <= 5; n++) assert.ok(check.warnings.some((w) => w.where.startsWith("第 " + n + " 页")));
  assert.match(check.warnings.map((w) => w.message).join(" "), /输入.*万 Token|万 Token.*输入/);
  const good = letter(
    story("annual.estimate", "全年日志估价 {n} 美元。"),
    story("annual.model", "{model} 拿下 {n} 次请求，排在最前。"),
    story("annual.tokens", "一共 {total} Token，输入里 {cachePct}% 来自缓存。"),
  );
  const next = review(f, good);
  assert.deepEqual(next.warnings, []);
  assert.ok(next.ok);
});

test("一次定位不同页面错字段、直接数字、同组冲突、签名越界，错误不暴露私人正文", async (t) => {
  const f = await sample(t, { paid: { currency: "USD", cents: 4200 } });
  const bad = letter(
    story("annual.model", "{winner} 特别忙。"),
    story("annual.tokens", "999 个 Token"),
    story("annual.paid", "{n} 美元"),
    story("annual.estimate", "估价 {n} 美元"),
    story("annual.days", "/Users/SECRET/name"),
    story("made.up", "没有数据"),
    story("clock.user", "日期".repeat(40)),
  );
  bad.personaFact = "image.factory";
  const check = review(f, bad);
  assert.equal(check.ok, false);
  for (const n of [2, 3, 5, 6, 7, 8]) assert.ok(check.errors.some((e) => e.where.startsWith("第 " + n + " 页")));
  assert.ok(check.errors.some((e) => e.where === "personaFact"));
  assert.ok(check.errors.some((e) => e.message.includes("model") && e.message.includes("winner")));
  assert.doesNotMatch(JSON.stringify(check), /SECRET/);
  assert.equal(review(f, { version: 1 }).ok, false);
});

test("安装后在空目录独立完成流程。缺少用量时只讲活动。坏稿不写成品，错误年份或坏稿不覆盖已交付的文件", (t) => {
  const root = temp(t),
    home = join(root, "demo home"),
    dir = join(root, "out");
  mockHome(home, "quiet");
  assert.throws(() => mockHome(home), /EEXIST/);
  const bin = resolve("dist/cli.js");
  const skill = readFileSync(join(installSkill(join(root, "skills")), "SKILL.md"), "utf8");
  assert.ok(skill.includes(bin));
  const options = { encoding: "utf8", cwd: root, stdio: ["pipe", "pipe", "pipe"] };
  const cli = (command, ...args) =>
    execFileSync(process.execPath, [bin, command, "--dir", dir, "--year", "2026", ...args], options);
  cli("collect", "--home", home, "--tz", "Asia/Shanghai", "--until", "2027-01-01T00:00:00+08:00", "--no-cache");
  const choices = JSON.parse(cli("brief")).choices;
  assert.deepEqual(
    choices.map((c) => c.id),
    ["chat.inputs"],
  );
  const draft = letter(story("chat.inputs", "机主在 {sessions} 段对话里发了 {n} 条消息。"));
  const bad = () =>
    spawnSync(process.execPath, [bin, "compose", "--dir", dir, "--draft", "-"], {
      ...options,
      input: JSON.stringify(letter(story("chat.inputs", "{bogus}"))),
    });
  const err = bad();
  assert.equal(err.status, 1);
  assert.match(JSON.parse(err.stdout).errors[0].message, /bogus/);
  assert.deepEqual(readdirSync(dir), ["facts.json"]);
  const path = join(root, "draft.json");
  writeFileSync(path, JSON.stringify(draft));
  assert.equal(JSON.parse(cli("compose", "--draft", path)).ok, true);
  const wrapped = JSON.parse(readFileSync(join(dir, "wrapped.json")));
  assert.equal(wrapped.receipt, undefined);
  const html = readFileSync(join(dir, "wrapped.html"));
  assert.doesNotMatch(html.toString(), /SYNTHETIC_PRIVATE/);
  assert.ok(readFileSync(cli("export", "--page", "2").trim()).length > 20000);
  assert.equal(bad().status, 1);
  assert.throws(
    () => execFileSync(process.execPath, [bin, "compose", "--dir", dir, "--year", "2025", "--draft", path], options),
    /2026/,
  );
  assert.deepEqual(readFileSync(join(dir, "wrapped.html")), html);
});

test("编辑版从模拟 HOME 复现，签名按展开结果限长，复核高峰及整轮计时口径", async (t) => {
  const f = await sample(t);
  const d = JSON.parse(readFileSync("examples/mock-letter.json", "utf8"));
  const checked = review(f, d);
  assert.deepEqual(checked.errors, []);
  assert.deepEqual(checked.warnings, []);
  assert.equal(checked.pages.length, 12);
  assert.equal(checked.persona.tagline, "机主写了 7 个字，\nCodex 跑了 86 条命令。");
  const revise = letter(
    story("clock.user", "凌晨 {n} 点才算开工。"),
    story("phrases.peek", "用 {seconds} 秒跑了 {commands} 条命令。"),
  );
  assert.equal(review(f, revise).warnings.length, 2);
  d.personaFact = "annual.days";
  d.persona.tagline = "从 {firstMonth} 月 {firstDay} 日开始，周末亮了 {weekends} 格。";
  assert.ok(d.persona.tagline.length > 42);
  const result = review(f, d);
  assert.ok(result.ok);
  assert.match(result.persona.tagline, /96 格/);
  d.persona.tagline = "日历".repeat(22);
  assert.match(review(f, d).errors[0].message, /42/);
});
