import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { readFileSync, writeFileSync } from "node:fs";
import { profiles, makeProfile } from "../scripts/mock-profiles.mjs";
import { portraitIds } from "../dist/art.js";
import { awards, criteria } from "../dist/content/awards.js";
import { autoDraft, compose, display, verify } from "../dist/content/compose.js";
import { editorBrief } from "../dist/content/editor.js";
import { date, log, review, temp, run } from "./fixtures.mjs";

const mocked = async (t, id, config) => {
  const home = join(temp(t), id);
  makeProfile(home, config);
  return run(home, { phrases: true, until: Date.parse("2027-01-01T00:00:00+08:00") });
};
test("二十四份原生日志覆盖全部角色，称号依据随故事入选，公开内容不携带评分", async (t) => {
  const wins = new Set();
  for (const p of profiles) {
    const f = await mocked(t, p.id, p.config);
    const best = awards(f)[0];
    assert.ok(p.expected.includes(best.id), p.id + " " + best.id);
    wins.add(best.id);
    assert.equal(criteria[best.id].length > 0, true);
    assert.ok(editorBrief(f).choices.some((h) => h.id === best.fact));
    for (const limit of [1, 12]) {
      const d = autoDraft(f, limit);
      assert.ok(d.stories.length <= limit);
      const w = verify(f, compose(f, d));
      assert.equal(w.persona.portrait, best.id);
      assert.ok(w.stories.some((s) => s.id === best.fact));
      const check = review(f, d);
      assert.ok(check.ok && check.titleCheck.eligible && check.titleCheck.included);
      assert.doesNotMatch(
        JSON.stringify(display(w)),
        /SYNTHETIC_PRIVATE|titleCheck|titleChoices|score|reason|template|personaFact/,
      );
    }
  }
  assert.deepEqual([...wins].sort(), [...portraitIds].sort());
});
test("助手总量、单次并发、每次只带一名助手都不能单独授予包工头", async (t) => {
  const config = { days: 32, weekends: true };
  for (const [helpers, roots] of [
    [0, 1],
    [2, 1],
    [34, 1],
    [32, 32],
  ]) {
    const f = await mocked(t, "solo", { ...config, helpers, roots });
    assert.equal(awards(f)[0].id, "weekend");
    assert.ok(!awards(f).some((x) => x.id === "foreman"));
  }
  const f = await mocked(t, "many", { ...config, helpers: 80, roots: 20, nested: true });
  assert.equal(f.overview.codex.squadRoots, 20);
  assert.equal(awards(f)[0].id, "foreman");
  const shuffled = { ...f, highlights: [...f.highlights].reverse() };
  assert.deepEqual(awards(shuffled), awards(f));
});
test("Claude Code 里反复带队也能当包工头，每次只带一名助手不算", async (t) => {
  const crew = async (sizes) => {
    const h = temp(t);
    for (const [s, size] of sizes.entries())
      for (let i = 0; i < size; i++) {
        const id = "s" + s + "-" + i;
        const message = { id, model: "claude-opus-5-5", usage: { input_tokens: 10, output_tokens: 5 }, content: [] };
        const row = { type: "assistant", sessionId: "s" + s, agentId: id, timestamp: date, message };
        log(h, ".claude/projects/f/s" + s + "/subagents/agent-" + id + ".jsonl", [row]);
      }
    return run(h);
  };
  const f = await crew([6, 5, 4]);
  const title = awards(f).find((x) => x.id === "foreman");
  assert.equal(title.fact, "claude.maxChildren");
  const d = {
    version: 1,
    persona: { name: "赛博包工头", tagline: title.tagline },
    personaFact: title.fact,
    stories: [{ id: title.fact, title: "这段对话人手充足", body: "都是同一段对话叫来的。" }],
  };
  assert.match(review(f, d).persona.tagline, /^3 段对话，叫来 15 个助手/);
  const singles = await crew(Array(14).fill(1));
  assert.ok(!awards(singles).some((x) => x.id === "foreman"));
});
test("同一批换端记录在白天和夜间授予不同称号，缺夜间细分的旧版不推断", async (t) => {
  const day = await mocked(t, "day", { dual: true, days: 36 });
  const night = await mocked(t, "night", { dual: true, days: 36, hours: [2, 3] });
  assert.ok(!awards(day).some((c) => c.id === "dispatcher"));
  assert.equal(awards(night)[0].id, "dispatcher");
  assert.equal(night.yearbook.clock.nightSwitches.days, 36);
  const swapped = night.highlights.find((h) => h.id === "clock.switch");
  delete swapped.values.night;
  delete swapped.values.nightDays;
  assert.ok(!awards(night).some((c) => c.id === "dispatcher"));
  delete night.yearbook.clock.nightSwitches;
  assert.doesNotThrow(() => compose(night, autoDraft(night)));
});
test("保留手写的角色，审稿分开展示证据与程序建议。换掉签名依据仍会触发校验", () => {
  const f = JSON.parse(readFileSync("examples/sample.json", "utf8")),
    d = autoDraft(f, 1);
  assert.equal(d.stories.length, 1);
  assert.equal(d.persona.portrait, "foreman");
  d.persona = { name: "周日主理人", portrait: "weekend", tagline: "日历在等下一次休息。" };
  delete d.personaFact;
  const result = review(f, d);
  assert.equal(result.titleCheck.eligible, false);
  assert.equal(result.titleCheck.recommended, "foreman");
  assert.equal(compose(f, d).persona.portrait, "weekend");
  d.personaFact = d.stories[0].id;
  assert.equal(review(f, d).titleCheck.included, true);
  d.personaFact = "annual.model";
  assert.throws(() => compose(f, d), /主线/);
});
test("CLI 评选从本地事实重现，不依赖全局排名或样本库", async (t) => {
  const f = await mocked(t, "m", { days: 40, cycles: 8 });
  const folder = temp(t);
  writeFileSync(join(folder, "facts.json"), JSON.stringify(f));
  const runCli = (...args) =>
    JSON.parse(execFileSync(process.execPath, ["dist/cli.js", ...args, "--year", "2026", "--dir", folder]));
  assert.equal(runCli("brief").titleChoices[0].id, "encore");
  assert.deepEqual(
    runCli("brief", "--all").titleChoices.map(({ id, fact, score }) => [id, fact, score]),
    awards(f).map(({ id, fact, score }) => [id, fact, score]),
  );
});
test("返场可以来自快速追加，不能由一次收工又回来触发", () => {
  const f = JSON.parse(readFileSync("examples/sample.json", "utf8"));
  f.overview.codex = { completed: 100, timed: 100, threads: 40, squadRoots: 0 };
  const come = { ...f.highlights[0], id: "time.quickReturn", group: "encore", unit: "次返场", values: { n: 1 } };
  f.highlights.push(come);
  assert.ok(!awards(f).some((r) => r.fact === "time.quickReturn"));
  come.values.n = 56;
  assert.equal(awards(f)[0].fact, "time.quickReturn");
});

test("审稿提示周末日、时段、二级助手和快速追加的常见误读", async (t) => {
  const f = await mocked(t, "copy", { days: 40, helpers: 4 });
  const check = (id, body) =>
    review(f, {
      version: 1,
      persona: { name: "旁白", tagline: "这一年真热闹。" },
      stories: [{ id, title: "一件趣事", body }],
    })
      .warnings.map((x) => x.message)
      .join(" ");
  assert.match(check("annual.days", "主角出现了 {weekends} 个周末。"), /周六、周日/);
  assert.match(check("annual.days", "只有周末才开机。"), /工作日/);
  assert.equal(check("annual.days", "周末占了 {weekends} 天。"), "");
  assert.match(check("clock.user", "跨了 {days} 天，机主准点发消息。"), /小时段/);
  assert.match(check("agents.children", "助手自己招了助手。"), /二级派发/);
  assert.match(check("agents.children", "有 {grandchildren} 位还能下派。"), /上级/);
  const next = { ...f.highlights[0], id: "time.quickReturn", group: "encore", unit: "次返场", values: { n: 45 } };
  f.highlights.push(next);
  assert.match(check(next.id, "同一段对话里，机主返场 {n} 次。"), /合计/);
});
test("称号可以从事实复核，跨日与凌晨不合并", async (t) => {
  const f = await mocked(t, "stargazer", { days: 20, cross: true, hours: [23] });
  const w = compose(f, autoDraft(f));
  assert.equal(w.persona.portrait, "stargazer");
  assert.ok(awards(f).some((x) => x.id === "lunar"));
  assert.deepEqual(verify(f, w), w);
});
