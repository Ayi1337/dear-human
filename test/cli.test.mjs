import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import test from "node:test";
import { mockHome } from "../scripts/mock-home.mjs";
import { writeFiles } from "../dist/files.js";
import { renderCalendar } from "../dist/render.js";
import { temp, raw, log, run } from "./fixtures.mjs";

function workspace(t) {
  const home = temp(t),
    dir = join(home, "report");
  const cli = (...args) =>
    spawnSync(process.execPath, [resolve("dist/cli.js"), ...args], {
      cwd: home,
      encoding: "utf8",
      env: { HOME: home, USERPROFILE: home, TZ: "UTC" },
    });
  const ok = (...args) => {
    const result = cli(...args);
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  };
  return { home, dir, cli, ok };
}

test("dear-human 的包名、命令、默认目录和 Skill 入口一致", (t) => {
  const { home, ok } = workspace(t);
  const manifest = JSON.parse(readFileSync("package.json", "utf8"));
  assert.equal(manifest.name, "dear-human");
  assert.deepEqual(manifest.bin, { "dear-human": "dist/cli.js" });
  assert.equal(ok("--version"), manifest.version);
  assert.match(ok("--help"), /dear-human skill\s/);
  const skill = ok("skill");
  assert.match(skill, /^name: dear-human$/m);
  const target = ok("skill", "install");
  assert.equal(target, join(home, ".codex", "skills", "dear-human"));
  assert.ok(readFileSync(join(target, "agents/openai.yaml"), "utf8").includes("$dear-human"));
  assert.equal(ok("demo", "--home", home), join(home, ".dear-human", "demo", "wrapped.html"));
});

test("空目录参数和误传草稿在采集之前报错", async (t) => {
  const { home, dir, cli } = workspace(t);
  for (const option of ["home", "dir", "draft"]) {
    const result = cli("run", "--sources", "codex", "--" + option + "=");
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, new RegExp("--" + option + " 不能为空"));
  }
  const result = cli("collect", "--dir", dir, "--draft", "unused.json");
  assert.notEqual(result.status, 0);
  assert.ok(!existsSync(dir));
  assert.deepEqual(readdirSync(home), []);
  await assert.rejects(run(" "), /--home/);
});

test("run 的草稿与新事实不匹配时保留整份旧年报", (t) => {
  const { home, dir, cli, ok } = workspace(t);
  ok("demo", "--dir", dir);
  const paths = ["facts.json", "wrapped.json", "wrapped.html"].map((file) => join(dir, file));
  const before = paths.map((file) => readFileSync(file));
  log(home, ".codex/sessions/rollout-fixture.jsonl", raw());
  const result = cli(
    "run",
    "--year",
    "2026",
    "--until",
    "2027-01-01T00:00:00Z",
    "--home",
    home,
    "--dir",
    dir,
    "--no-cache",
    "--draft",
    resolve("examples/letter.json"),
  );
  assert.match(result.stderr, /没有可引用的事实/);
  assert.notEqual(result.status, 0);
  paths.forEach((file, i) => assert.ok(before[i].equals(readFileSync(file)), file));
  ok("validate", "--dir", dir);
});

test("整批输出有目标不可写时不覆盖先前的文件，不残留临时文件", (t) => {
  const root = temp(t),
    a = join(root, "a"),
    b = join(root, "b");
  writeFileSync(a, "old");
  mkdirSync(b);
  assert.throws(() => writeFiles({ [a]: "new", [b]: "invalid" }), /输出路径是目录/);
  assert.equal(readFileSync(a, "utf8"), "old");
  assert.deepEqual(readdirSync(root).sort(), ["a", "b"]);
});

function report(t, ...models) {
  const runner = workspace(t);
  const { home, dir, ok } = runner;
  log(
    home,
    ".claude/projects/project/session.jsonl",
    models.map((model, i) => ({
      type: "assistant",
      timestamp: "2024-02-29T09:30:00Z",
      sessionId: "s",
      message: { id: "m" + i, model, usage: { input_tokens: 40, output_tokens: 5 } },
    })),
  );
  ok("run", "--year", "2024", "--home", home, "--dir", dir, "--sources", "claude");
  return runner;
}

test("只有审核和无型号记录时批量导出跳过空月历，单独导出给出提示", (t) => {
  const { dir, ok, cli } = report(t, "unknown", "codex-auto-review");
  const folder = ok("export", "--dir", dir, "--page", "all");
  assert.ok(existsSync(join(folder, "01.png")));
  assert.ok(!existsSync(join(folder, "model-calendar.png")));
  const result = cli("export", "--dir", dir, "--page", "calendar");
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /没有可展示的逐月模型记录/);
});

test("导出旧报告的模型月历跟随成稿年份，批量和单张结果相同", async (t) => {
  const { dir, ok } = report(t, "claude-sonnet-4");
  assert.equal(existsSync(join(dir, "cache.sqlite")), false);
  const f = JSON.parse(readFileSync(join(dir, "facts.json")));
  assert.match(readFileSync(join(dir, "wrapped.html"), "utf8"), /<title>Dear Human, 2024 · /);
  const calendar = await renderCalendar(f.yearbook, 2024);
  const exportPage = (page) => ok("export", "--dir", dir, "--page", page);
  const folder = exportPage("all");
  assert.ok(calendar.equals(readFileSync(exportPage("calendar"))));
  assert.ok(calendar.equals(readFileSync(join(folder, "model-calendar.png"))));
  for (const [key, name] of [
    ["cover", "01.png"],
    ["2", "02.png"],
  ])
    assert.ok(readFileSync(exportPage(key)).equals(readFileSync(join(folder, name))));
});

test("Agent 入口把选题交给助手，默认隔离新旧报告，也能复用已有事实", (t) => {
  const { home, ok, cli } = workspace(t);
  const source = join(home, "synthetic home");
  mockHome(source, "quiet");
  const options = ["collect", "--editor", "--home", source, "--year", "2026", "--until", "2027-01-01T00:00:00Z"];
  const { dir, draft, ...brief } = JSON.parse(ok(...options));
  assert.equal(join(dir, ".."), join(source, ".dear-human"));
  assert.equal(draft, join(dir, "draft.json"));
  assert.deepEqual(brief, JSON.parse(ok("brief", "--editor", "--dir", dir)));
  assert.deepEqual(
    brief.choices.map((c) => c.id),
    ["chat.inputs"],
  );
  assert.doesNotMatch(JSON.stringify(brief), /SYNTHETIC_PRIVATE|synthetic home/);
  assert.equal(JSON.parse(readFileSync(join(dir, "facts.json"))).phrases, false);
  assert.notEqual(JSON.parse(ok(...options)).dir, dir);
  assert.notEqual(cli(...options, "--dir", dir).status, 0);
  assert.equal(existsSync(draft), false);
  assert.equal(existsSync(join(dir, "wrapped.html")), false);
});

test("Agent 无选题时保留来源检查入口，不用示例替代", (t) => {
  const { home, cli, ok } = workspace(t);
  const result = cli("collect", "--editor", "--home", home, "--sources", "claude");
  assert.notEqual(result.status, 0);
  const { dir, choices } = JSON.parse(result.stdout);
  assert.deepEqual(choices, []);
  assert.equal(JSON.parse(ok("inspect", "--dir", dir)).choices, 0);
  assert.deepEqual(readdirSync(dir), ["facts.json"]);
});

test("Agent 成片使用手写稿，导出称号和指定故事，坏稿或无效页码不覆盖成片", (t) => {
  const { home, ok, cli } = workspace(t);
  const source = join(home, "mock");
  mockHome(source);
  const { dir, draft } = JSON.parse(
    ok(
      "collect",
      "--editor",
      "--home",
      source,
      "--year",
      "2026",
      "--tz",
      "Asia/Shanghai",
      "--until",
      "2027-01-01T00:00:00+08:00",
      "--phrases",
    ),
  );
  const options = ["compose", "--editor", "--dir", dir];
  assert.notEqual(cli(...options).status, 0);
  assert.equal(existsSync(join(dir, "wrapped.html")), false);
  writeFileSync(draft, readFileSync("examples/mock-letter.json"));
  const result = JSON.parse(ok(...options, "--page", "4"));
  assert.equal(result.ok, true);
  assert.equal(result.persona.name, "短句总导演");
  assert.equal(result.page, 4);
  assert.equal(result.poster, join(dir, "page-4.png"));
  assert.equal(result.badge, join(dir, "badge.png"));
  assert.equal(result.html, join(dir, "wrapped.html"));
  for (const file of [result.badge, result.poster]) {
    const png = readFileSync(file);
    assert.equal(png.toString("ascii", 1, 4), "PNG");
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1080, 1440]);
  }
  ok("validate", "--dir", dir);
  const paths = [draft, result.poster, result.html, result.badge, join(dir, "wrapped.json")];
  const before = paths.map((p) => readFileSync(p));
  const failed = spawnSync(process.execPath, [resolve("dist/cli.js"), ...options, "--draft", "-"], {
    input: "{}",
    encoding: "utf8",
    cwd: home,
  });
  assert.notEqual(failed.status, 0);
  assert.equal(JSON.parse(failed.stdout).ok, false);
  assert.notEqual(cli(...options, "--page", "1").status, 0);
  paths.forEach((path, i) => assert.ok(readFileSync(path).equals(before[i])));
});
