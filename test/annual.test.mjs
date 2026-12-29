import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { date, period, raw, temp, run, sqlite, log, get } from "./fixtures.mjs";
import { autoDraft, compose, display, verify, checkPublic } from "../dist/content/compose.js";
import { renderHtml, renderPng, shareable, pageNumber } from "../dist/render.js";
import { Ledger, modelKey } from "../dist/collect/ledger.js";
import { annualFacts } from "../dist/collect/annual.js";

const sample = JSON.parse(readFileSync("examples/sample.json"));
const wrapped = compose(sample, autoDraft(sample));
const report = display(wrapped);
const payload = (value, opt) =>
  JSON.parse(renderHtml(value, opt).split('id="payload" type="application/json">')[1].split("</script>")[0]);
const tables = (h, rows) =>
  sqlite(h, ".cc-switch/cc-switch.db", (db) => {
    db.exec(
      "CREATE TABLE usage_daily_rollups(date,app_type,provider_id,model,request_count,input_tokens,output_tokens,cache_read_tokens,cache_creation_tokens,total_cost_usd,input_token_semantics);" +
        "CREATE TABLE proxy_request_logs(request_id,app_type,provider_id,created_at,model,request_model,status_code,data_source,input_tokens,output_tokens,cache_read_tokens,cache_creation_tokens,total_cost_usd,input_token_semantics)",
    );
    db.exec(rows);
  });
test("年度账本归一化历史与近期缓存、按请求数排名、按日期去重、按美元总额四舍五入", async (t) => {
  const h = temp(t);
  tables(
    h,
    "INSERT INTO usage_daily_rollups VALUES " +
      "('2026-09-11','codex','_codex_session','gpt-5-mini',120,20,10,60,10,'0.004',2)," +
      "('2026-09-12','codex','_codex_session','gpt-4o',4,80,10,60,10,'0.006',0)," +
      "('2026-09-12','claude','_session','claude-sonnet-4',7,100,10,60,10,'0.005',0);" +
      "INSERT INTO proxy_request_logs VALUES ('x','codex','_codex_session'," +
      period +
      ",'CANARY/gpt-4o',null,200,'codex_session',90,10,60,10,'0',1)",
  );
  const f = await run(h);
  const a = f.annual;
  assert.equal(a.ledger, "cc-switch");
  assert.deepEqual([a.tokens, a.output, a.fresh, a.read, a.write], [480, 40, 160, 240, 40]);
  assert.deepEqual([a.days, a.weekends, a.streak, a.span], [3, 2, 3, 3]);
  assert.equal(a.estimatedCents, 2);
  assert.equal(a.quotedTokens, 380);
  assert.equal(a.models[0].name, "gpt-5-mini");
  assert.equal(a.models[0].records, 120);
  assert.equal(a.records, 132);
  assert.equal(a.peak.date, "2026-09-12");
  assert.equal(get(f, "annual.tokens").cachePct, 54.5);
  assert.equal(get(f, "annual.estimate").quotedPct, 79.2);
  assert.ok(!JSON.stringify(f).includes("CANARY"));
  assert.ok(
    compose(f, autoDraft(f))
      .stories.find((s) => s.id === "annual.model")
      .body.includes("GPT-5-mini"),
  );
});
test("同一天的日汇总和明细保留较全的一份，代理明细过滤会话镜像，重复 ID 不再相加", async (t) => {
  const h = temp(t);
  tables(
    h,
    "INSERT INTO usage_daily_rollups VALUES ('2026-09-13','codex','_codex_session','gpt-5-mini',1,3,0,0,0,'0',2);" +
      "INSERT INTO proxy_request_logs VALUES " +
      "('a','codex','vendor'," +
      period +
      ",'gpt-4o','gpt-5',200,'proxy',10,2,0,0,'1',1)," +
      "('a','codex','vendor'," +
      period +
      ",'gpt-4o','gpt-5',200,'proxy',10,2,0,0,'1',1)," +
      "('b','codex','_codex_session'," +
      (period + 60) +
      ",'gpt-5',null,200,'codex_session',10,2,0,0,'1',1)," +
      "('c','codex','_codex_session'," +
      (period + 720) +
      ",'gpt-5',null,200,'codex_session',10,2,0,0,'1',1)",
  );
  const f = await run(h);
  assert.equal(f.annual.tokens, 24);
  assert.equal(f.annual.estimatedCents, 200);
  assert.equal(f.coverage.find((r) => r.source === "cc-switch").issues.overlappingLedgerDays, 1);
});
test("账本按覆盖天数选一份，缺价和私有模型不编造，用户可改选", async (t) => {
  const h = temp(t);
  log(h, ".codex/sessions/rollout-first.jsonl", raw());
  const mag = {
    status: 200,
    provider: "CANARY",
    model: "my-CANARY-route",
    in: 10,
    out: 50,
    cache_read: 20,
    cache_write: 30,
  };
  log(h, ".config/magpie/usage.jsonl", [
    { ...mag, t: date, route_id: 1, handed_on: true, status: 503 },
    { ...mag, t: date, route_id: 1 },
    { ...mag, t: date, route_id: 1 },
    { ...mag, t: "2026-02-11T14:00:00Z", route_id: 2 },
    { ...mag, t: date, route_id: 3, source: "reported", cost: 1 },
  ]);
  const f = await run(h);
  assert.equal(f.annual.ledger, "magpie");
  assert.equal(f.annual.tokens, 220);
  assert.equal(f.annual.models[0].name, null);
  assert.equal(f.annual.estimatedCents, undefined);
  assert.equal(get(f, "annual.estimate"), undefined);
  assert.doesNotMatch(JSON.stringify(f), /CANARY/i);
  assert.ok(!compose(f, autoDraft(f)).receipt.top);
  const native = await run(h, { ledger: "native" });
  assert.equal(native.annual.records, 1);
  assert.equal(native.annual.tokens, 110);
  assert.equal(native.annual.fresh, 60);
  assert.equal(native.annual.read, 40);
  await assert.rejects(() => run(h, { ledger: "cc-switch" }), /没有可核对/);
});
test("公开型号显示原名，带私人后缀的别名照旧隐藏", () => {
  for (const name of [
    "MiniMax-M2",
    "gpt-oss-120b",
    "gpt-5.3-codex-spark",
    "glm-4.5-air",
    "mistral-large-2",
    "qwen3-vl-30b-a3b-instruct",
    "kimi-k2-thinking",
    "deepseek-r1",
    "gemini-3-pro-preview",
    "claude-opus-5-6",
  ])
    assert.equal(modelKey(name), name.toLowerCase());
  for (const name of ["gpt-5-acme-internal", "claude-zhangsan", "my-model"])
    assert.doesNotMatch(modelKey(name), /acme|zhang|my-/);
});
test("继承的首份累计只做基准，原生记录按响应去重，未拆分输入不算新输入", async (t) => {
  const h = temp(t);
  const start = raw().filter((r) => r.type !== "token_usage_record");
  start[0].ordinal = 841;
  const snapshot = (n) => ({
    timestamp: date,
    type: "event_msg",
    payload: { type: "token_count", info: { total_token_usage: { input_tokens: n, output_tokens: 100 } } },
  });
  start.splice(-2, 1, snapshot(2000000000), snapshot(2000000100));
  log(h, ".codex/sessions/rollout-fork.jsonl", start);
  const f = await run(h);
  assert.equal(f.annual.tokens, 100);
  assert.equal(f.annual.unsplit, 100);
  assert.equal(f.annual.fresh, 0);
  assert.equal(get(f, "annual.tokens").cachePct, undefined);
  assert.equal(f.overview.codex.legacyTokens, 100);
});
test("Claude 分块按消息计，和 Codex 同日去重，旧累计让位于逐响应", async (t) => {
  const h = temp(t);
  const codex = raw();
  for (const r of codex.filter((x) => x.type === "token_usage_record")) r.payload.model = "gpt-4o";
  log(h, ".codex/sessions/rollout-first.jsonl", codex);
  const msg = (n) => ({
    timestamp: date,
    type: "assistant",
    sessionId: "x",
    message: {
      id: "y",
      model: "claude-sonnet-4",
      usage: { input_tokens: 10, output_tokens: n, cache_creation_input_tokens: 3, cache_read_input_tokens: 20 },
    },
  });
  log(h, ".claude/projects/p/s.jsonl", [msg(2), msg(5)]);
  const f = await run(h);
  assert.deepEqual([f.annual.records, f.annual.tokens, f.annual.days, f.annual.modelCount], [2, 148, 1, 2]);
  assert.equal(f.annual.models[0].name, "gpt-4o");
  assert.equal(get(f, "annual.model").tied, 1);
  assert.equal(get(f, "annual.estimate"), undefined);
});
test("峰值日只能与之前完整窗口的上月比较，模型的名称只从本条事实插值", () => {
  const l = new Ledger("native");
  const add = (day, n) =>
    l.add({ day, client: "codex", model: modelKey("gpt-4o"), fresh: n, output: 0, read: 0, write: 0 });
  add("2026-11-30", 100);
  add("2026-12-24", 155);
  const peak = () => annualFacts(l.report([])).find((h) => h.id === "annual.peak");
  assert.equal(peak().values.morePct, undefined);
  add("2026-10-31", 12);
  assert.equal(peak().values.morePct, 55);
  const d = autoDraft(sample);
  d.stories[0].body = "{model}";
  assert.throws(() => compose(sample, d), /没有字段/);
});
test("分享网页无月份与次席模型，隐去金额后费用故事和覆盖率都不留，原始对象不变", async () => {
  const local = payload(report, { localAnnual: sample.annual });
  assert.deepEqual(local.breakdown.months, sample.annual.months);
  assert.equal(payload(report, { localAnnual: sample.annual, shared: true }).breakdown, undefined);
  assert.ok(report.stories.some((s) => s.unit === "美元估价"));
  const shared = shareable(wrapped, true);
  assert.ok(shared.receipt.hiddenCost);
  assert.equal(shared.stories.length, report.stories.length - 1);
  assert.doesNotMatch(JSON.stringify(shared), /estimatedCents|paid|quotedPct|美元/);
  assert.doesNotMatch(JSON.stringify(shared.receipt), /months|clients|alternatives/);
  assert.equal(payload(shared, { localAnnual: sample.annual, shared: true }).breakdown, undefined);
  const story = sample.highlights.find((h) => h.id === "annual.estimate");
  const badge = compose(sample, {
    ...autoDraft(sample),
    persona: { name: "账房先生", tagline: "全年估价 {n} 美元。" },
    personaFact: story.id,
  });
  assert.match(shareable(badge).persona.tagline, /\d/);
  assert.doesNotMatch(JSON.stringify(shareable(badge, true)), /美元/);
  const costOnly = { ...wrapped, stories: wrapped.stories.filter((s) => s.id === story.id) };
  assert.throws(() => shareable(costOnly, true), /只有费用故事/);
  assert.equal(report.receipt.estimatedCents, sample.annual.estimatedCents);
  assert.equal(pageNumber("badge", report), report.stories.length + 2);
  await assert.rejects(renderPng(report, "badge", true), /仅支持/);
  assert.throws(() => checkPublic({ ...shared, receipt: { ...shared.receipt, estimatedCents: 25 } }));
  const hidden = await renderPng(report, "receipt", true);
  const visible = await renderPng(report, "receipt");
  assert.equal(visible.readUInt32BE(16), 1080);
  assert.notDeepEqual(hidden, visible);
});
test("年度总计、文案和小票都接受本地复核，没有账本时不出小票", async () => {
  const w = compose(sample, autoDraft(sample));
  w.receipt.tokens++;
  assert.throws(() => verify(sample, w));
  const changed = structuredClone(sample);
  changed.annual.output++;
  assert.throws(() => compose(changed, autoDraft(changed)), /年度账本/);
  delete changed.annual;
  changed.highlights = changed.highlights.filter((h) => h.source !== "annual");
  const old = display(compose(changed, autoDraft(changed)));
  assert.equal(old.receipt, undefined);
  assert.equal(pageNumber("badge", old), old.stories.length + 1);
  await assert.rejects(renderPng(old, "receipt"), /没有用量小票/);
});
test("月度、客户端、模型和日期不能与年度事实脱节", () => {
  for (const mutate of [
    (a) => a.months[0].tokens++,
    (a) => a.clients[0].records++,
    (a) => a.models.reverse(),
    (a) => (a.first = "2025-01-01"),
  ]) {
    const bad = structuredClone(sample);
    mutate(bad.annual);
    assert.throws(() => compose(bad, autoDraft(bad)), /年度账本/);
  }
});
test("实付手填、零元和未定价三者独立，分享网页可显式去除金额", (t) => {
  const home = temp(t),
    dir = join(home, "out");
  log(home, ".codex/sessions/rollout-first.jsonl", raw());
  const cli = (...args) =>
    execFileSync(process.execPath, ["dist/cli.js", ...args, "--home", home, "--dir", dir, "--year", "2026"], {
      encoding: "utf8",
      stdio: "pipe",
    });
  cli("run", "--paid", "CNY:82.50", "--ledger", "native");
  assert.deepEqual(JSON.parse(cli("inspect")).annual.paid, { currency: "CNY", cents: 8250 });
  const summary = (...args) => {
    const html = readFileSync(cli("export", "--page", "web", ...args).trim(), "utf8");
    return JSON.parse(html.split('id="payload" type="application/json">')[1].split("</script>")[0]).report.receipt;
  };
  assert.equal(summary().paid.cents, 8250);
  assert.equal(summary("--hide-cost").paid, undefined);
  assert.throws(() => cli("export", "--hide-cost"));
  cli("export", "--page", "receipt", "--hide-cost");
  assert.equal(readFileSync(join(dir, "receipt-hidden.png")).readUInt32BE(20), 1440);
  cli("run", "--paid", "USD:0");
  assert.equal(summary().paid.cents, 0);
  assert.throws(() => cli("collect", "--paid", "USD:-20"));
  assert.throws(() => cli("collect", "--paid", "JPY:1.35"));
});
