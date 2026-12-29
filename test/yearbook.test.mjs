import test from "node:test";
import assert from "node:assert/strict";
import { Script } from "node:vm";
import ts from "typescript";
import { example } from "./yearbook-fixture.mjs";
import { Period } from "../dist/collect/io.js";
import { Activity } from "../dist/yearbook/activity.js";
import { clock } from "../dist/yearbook/clock.js";
import { quota, releaseHistory, references } from "../dist/yearbook/events.js";
import { booklet, consistent } from "../dist/yearbook/summary.js";
import { autoDraft, compose, display, verify, checkPublic, extras } from "../dist/content/compose.js";
import { recipe } from "../dist/content/recipes.js";
import { calendarData, calendarPoster } from "../dist/calendar.js";
import { renderHtml, shareable, renderPng, renderCalendar } from "../dist/render.js";
import { temp, run, log, sqlite, period, raw } from "./fixtures.mjs";

const payload = (r, opts) =>
  JSON.parse(renderHtml(r, opts).match(/<script id="payload" type="application\/json">(.+?)<\/script>/)[1]);
// 网页脚本由几段代码拼成，用类型检查器找出引用了却没有定义的变量。
function unknownNames(code) {
  const options = { allowJs: true, checkJs: true, noEmit: true, types: [], target: ts.ScriptTarget.ESNext };
  const host = ts.createCompilerHost(options),
    load = host.getSourceFile;
  host.getSourceFile = (name, ...rest) =>
    name === "page.js" ? ts.createSourceFile(name, code, ts.ScriptTarget.ESNext) : load(name, ...rest);
  const program = ts.createProgram(["page.js"], options, host);
  return program
    .getSemanticDiagnostics(program.getSourceFile("page.js"))
    .filter((d) => [2304, 2552].includes(d.code))
    .map((d) => ts.flattenDiagnosticMessageText(d.messageText, " ").match(/'(.+?)'/)[1]);
}
const sum = (rows, k) => rows.reduce((n, r) => n + r[k], 0);
const f = example(),
  y = f.yearbook;
const draft = autoDraft(f, 24),
  wrapped = compose(f, draft),
  report = display(wrapped),
  local = { facts: f, wrapped };

test("月份、模型、客户端和非审核分布守恒，回合入榜按单一标签", () => {
  const b = booklet(y);
  assert.ok(consistent(y, f.annual));
  assert.equal(b.general.models.length, f.annual.modelCount);
  assert.equal(b.general.models.length, b.base.models.length + 1);
  assert.equal(sum(b.clients, "records"), f.annual.records);
  assert.equal(sum(b.turns, "count"), 15);
  assert.equal(sum(b.turns, "explicit"), 9);
  for (const scope of [b.base, b.general]) {
    assert.equal(sum(scope.models, "crowns"), scope.days);
    for (const key of ["records", "tokens", "fresh", "output"]) {
      assert.equal(sum(scope.models, key), scope[key]);
      assert.equal(sum(scope.months, key), scope[key]);
      for (const m of scope.months) assert.equal(sum(m.mix, key), m[key]);
    }
  }
  assert.equal(b.base.months[11].mix[0].name, "gpt-6.3-astra");
});
test("完整信支持二十四则，钟点彩蛋保留前导零，单页可独立保存", async () => {
  assert.equal(wrapped.stories.length, 24);
  const story = wrapped.stories.at(-1);
  assert.equal(story.format, "clock");
  assert.equal(story.value, 10 * 3600 + 31 * 60 + 18);
  assert.ok(wrapped.stories.at(-2).body.includes("10:31"));
  assert.deepEqual(verify(f, wrapped), wrapped);
  assert.throws(() => compose(f, { ...draft, stories: [...draft.stories, draft.stories[0]] }));
  assert.throws(() => checkPublic({ ...report, stories: [{ ...report.stories.at(-1), value: 86400 }] }), /时分秒/);
  assert.ok((await renderPng(report, "25")).length > 30000);
});
test("本机可查加映、月历和事件，分享网页及隐藏金额的版本不携带私有明细", () => {
  const opts = { local, localAnnual: f.annual };
  const data = payload(report, opts);
  assert.ok(data.yearbook.general.months.length && data.bonus.length);
  assert.ok(!("daily" in data.yearbook));
  assert.equal(data.chapters[wrapped.stories.findIndex((s) => s.id === "app.brand")], "tools");
  for (const b of [
    payload(report, { ...opts, shared: true }),
    payload(shareable(wrapped, true), { ...opts, shared: true }),
  ]) {
    for (const k of ["breakdown", "yearbook", "chapters", "bonus"]) assert.equal(b[k], undefined);
  }
  assert.ok(extras(f, wrapped).every((t) => !("id" in t) && !("template" in t)));
  for (const opt of [opts, { shared: true }]) {
    const code = renderHtml(report, opt).split("<script>")[1].split("</script>")[0];
    new Script(code);
    // 分享网页不带明细页的代码，这三处调用要有明细数据才会执行。
    const absent = opt.shared ? ["bookTabs", "calendarPoster", "encore"] : [];
    assert.deepEqual([...new Set(unknownNames(code))].sort(), absent);
  }
});
test("明细、派生选题和钟点不可脱离账本或草稿", () => {
  for (const edit of [
    (g) => g.yearbook.daily[0].tokens++,
    (g) => g.yearbook.turns[0].images++,
    (g) => g.yearbook.clock.user.hours[0]++,
    (g) => g.highlights.find((h) => h.id === "month.coup").values.records++,
    (g) => (g.yearbook.clock.machine.gap.second = 40),
    (g) => delete g.yearbook,
  ]) {
    const g = structuredClone(f);
    edit(g);
    assert.throws(() => verify(g, wrapped), /明细/);
  }
  for (const h of f.highlights) {
    const story = recipe(h);
    if (story)
      assert.doesNotThrow(
        () => compose(f, { version: 1, persona: { name: "单页试印", tagline: "这一页单独成篇。" }, stories: [story] }),
        h.id,
      );
  }
});
test("只有日归档时不推测小时。私有标签在交叉表仍然匿名", async (t) => {
  const h = temp(t);
  sqlite(h, ".cc-switch/cc-switch.db", (db) => {
    db.exec(
      "create table usage_daily_rollups(date,app_type,model,request_count,input_tokens,output_tokens);insert into usage_daily_rollups values ('2026-04-03','unknown_product','secret-customer',2,30,51),('2026-04-04','codex','gpt-5-mini',1,40,20)",
    );
  });
  const f = await run(h, { sources: ["cc-switch"] });
  assert.equal(f.yearbook.clock.machine, undefined);
  assert.equal(f.yearbook.launches.length, 0);
  assert.ok(!/secret-customer|unknown_product/.test(JSON.stringify(f)));
  assert.equal(f.yearbook.daily[0].model.startsWith("private-"), true);
  assert.doesNotThrow(() => compose(f, autoDraft(f)));
});
test("主账选取后才计算小时，日汇总覆盖的小时不计入明细", async (t) => {
  const h = temp(t);
  sqlite(h, ".cc-switch/cc-switch.db", (db) => {
    db.exec(
      "create table usage_daily_rollups(date,app_type,model,request_count,input_tokens);insert into usage_daily_rollups values ('2026-09-13','codex','gpt-5-mini',9,999);create table proxy_request_logs(request_id,app_type,model,created_at,input_tokens,output_tokens);",
    );
    db.prepare("insert into proxy_request_logs values ('a','codex','gpt-5-mini',?,100,5)").run(period);
    db.prepare("insert into proxy_request_logs values ('b','codex','gpt-5-mini',?,50,5)").run(period + 86400);
  });
  const f = await run(h);
  assert.equal(f.annual.records, 10);
  assert.equal(f.yearbook.clock.machine.all.hours[2], 1);
  assert.equal(f.yearbook.clock.machine.tokens[2], 55);
});
test("空白分钟按时区计算，另一个月或另一个日期范围的输入不能替它补齐", () => {
  const a = new Activity(new Period(2026, "Asia/Kathmandu", Date.UTC(2027, 0, 1)));
  const midnight = Date.parse("2026-02-06T00:00+05:45");
  const entries = Array.from({ length: 1440 }, (_, i) => ({
    time: midnight + i * 60000,
    client: "codex",
    tokens: i + 1,
  })).filter((_, i) => i !== 5);
  a.user.push({ time: midnight + 86400000 + 300000, thread: "one" });
  const gap = clock(a, new Set(), entries).machine.gap;
  assert.equal(gap.minute, 5);
  assert.equal(gap.match, undefined);
  assert.equal(clock(a, new Set(), entries.slice(0, 10)).machine.gap, undefined);
});
test("生图工具与对话模型分离，未附用户项和中断的回合不混入直接样本", async (t) => {
  const h = temp(t);
  sqlite(h, ".codex/state_1.sqlite", (db) =>
    db.exec("create table threads(id,source);insert into threads values('a','cli')"),
  );
  sqlite(h, ".codex/thread_history_1.sqlite", (db) => {
    db.exec(
      "create table thread_turns(thread_id,turn_id,status,completed_at);create table thread_items(thread_id,turn_id,rollout_ordinal,item_type,item_json,created_at_ms,item_id);",
    );
    const put = (id, n, type, data) =>
      db
        .prepare("insert into thread_items values('a',?,?,?,?,?,?)")
        .run(id, n, type, JSON.stringify(data), period * 1000, id + n);
    for (const id of ["t", "blank", "cancel"]) {
      db.prepare("insert into thread_turns values('a',?,?,?)").run(
        id,
        id === "cancel" ? "interrupted" : "completed",
        period + 5,
      );
      if (id !== "blank") put(id, 1, "userMessage", { content: [{ type: "text", text: "NEVER_ECHO" }] });
      put(id, 2, "imageGeneration", {
        status: "completed",
        savedPath: "/private/NEVER_ECHO",
        model: "gpt-5-mini",
        imageModel: id === "cancel" ? "gpt-image-2" : undefined,
      });
      put(id, 3, "imageView", { path: "/private/NEVER_ECHO" });
      put(id, 4, "mcpToolCall", { server: "node_repl", tool: "exec" });
    }
  });
  log(h, ".codex/sessions/rollout-events.jsonl", raw());
  const f = await run(h),
    m = f.yearbook.media;
  assert.deepEqual([m.closed, m.direct, m.interrupted, m.confirmed, m.mcp, m.top[0].count], [3, 1, 1, 1, 1, 1]);
  assert.deepEqual(m.backends, [{ name: "gpt-image-2", count: 1 }]);
  assert.equal(sum(f.yearbook.turns, "count"), 1);
  assert.equal(JSON.stringify(f).includes("NEVER_ECHO"), false);
});
test("MCP 占比按真实服务计算，不公开名字的服务也算在内，服务不多时不提占比", async (t) => {
  const collect = async (servers) => {
    const h = temp(t);
    sqlite(h, ".codex/state_1.sqlite", (db) =>
      db.exec("create table threads(id,source);insert into threads values('a','cli')"),
    );
    sqlite(h, ".codex/thread_history_1.sqlite", (db) => {
      db.exec(
        "create table thread_turns(thread_id,turn_id,status,completed_at);create table thread_items(thread_id,turn_id,rollout_ordinal,item_type,item_json,created_at_ms,item_id);",
      );
      db.prepare("insert into thread_turns values('a','t','completed',?)").run(period + 5);
      const put = (n, type, data) =>
        db
          .prepare("insert into thread_items values('a','t',?,?,?,?,?)")
          .run(n, type, JSON.stringify(data), period * 1000, "i" + n);
      put(0, "userMessage", { content: [{ type: "text", text: "go" }] });
      servers.forEach((server, i) => put(i + 1, "mcpToolCall", { server, tool: "run" }));
    });
    const f = await run(h);
    assert.ok(!JSON.stringify(f).includes("my-private"));
    return { f, mcp: f.highlights.find((x) => x.id === "tools.mcp") };
  };
  const names = (counts) => counts.flatMap((n, i) => Array(n).fill("my-private-" + i));
  const many = await collect(names([5, 2, 1, 1, 1]));
  assert.deepEqual(many.f.yearbook.media.top, []);
  assert.deepEqual([many.mcp.values.servers, many.mcp.values.share], [5, 80]);
  assert.match(recipe(many.mcp).body, /三个服务.*\{share\}%/);
  const few = await collect(names([3, 1]));
  assert.doesNotMatch(recipe(few.mcp).body, /share/);
});
test("agy 主记录只读完成项，分卷、重复步骤和取消不二次记账", async (t) => {
  const h = temp(t),
    e = {
      step_index: 1,
      status: "DONE",
      type: "PLANNER_RESPONSE",
      created_at: period,
      input_tokens: 42,
      tool_calls: [{ name: "generate_image", args: { Prompt: "NEVER_ECHO" } }],
    };
  log(h, ".gemini/antigravity-cli/brain/a/b/logs/transcript.jsonl", [
    e,
    e,
    { ...e, status: "CANCELED", step_index: 2 },
  ]);
  log(h, ".gemini/antigravity-cli/brain/a/b/logs/transcript.1.jsonl", [e]);
  const f = await run(h, { sources: ["agy"] });
  assert.deepEqual(f.yearbook.media.agy, { responses: 1, calls: 1, days: 1, span: 0 });
  assert.equal(f.annual.ledger, "native");
  assert.equal(f.annual.tokens, 42);
  assert.equal(f.annual.records, 1);
  assert.ok(!JSON.stringify(f).includes("NEVER_ECHO"));
});
test("发布日与本机首见分离。未满观察窗口不补零，不将预告视为到账", () => {
  assert.equal(y.launches[0].first - y.launches[0].announced, 1234000);
  assert.equal(y.launches[0].windows[2], null);
  const a = new Activity(new Period(2026, "UTC", Date.UTC(2027, 0, 1)));
  const known = references.release.at(-1).at;
  a.assign("test", "gpt-6.3-astra", known - 1000, true);
  assert.equal(releaseHistory(a, y.daily).length, 0);
  assert.equal(y.quota.resets[0].endType, "zero");
  assert.equal(y.quota.resets.at(-1).endType, "update");
  assert.equal(y.quota.resets.at(-1).stable, undefined);
  a.readings.push(
    { at: known, group: "g", used: 100, deadline: known + 7200000 },
    { at: known + 1000, group: "g", used: 0, deadline: known + 9000000 },
  );
  assert.equal(quota(a, []).transitions, 0);
});

test("月历海报依统计口径更新，分享值不包含逐日数据与费用", async () => {
  const view = booklet(y);
  for (const k of ["records", "tokens", "count"]) {
    const data = calendarData(view, k),
      normal = calendarData(view, k, true);
    assert.equal(data.months.length, k === "count" ? 2 : 12);
    assert.ok(data.months.every((t) => Math.abs(t.mix.reduce((a, b) => a + b) - 1) < 1e-9));
    if (k !== "count") assert.notEqual(data.months[0].share, normal.months[0].share);
    const svg = calendarPoster(data, 2026, "data:image/png;base64,");
    assert.doesNotMatch(svg, /estimatedCents|\d{4}-\d\d-\d\d|US\$|付款|firstDay|NaN/);
    assert.match(svg, /年度模型月历/);
  }
  const png = await renderCalendar(y, f.year);
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1080, 1440]);
});
test("只有审核或缺失型号的年份仍可完成，不把空标签写成冠军", async (t) => {
  for (const name of ["codex-auto-review", "unknown"]) {
    const root = temp(t);
    sqlite(root, ".cc-switch/cc-switch.db", (db) => {
      db.exec("create table usage_daily_rollups(date,app_type,model,request_count,input_tokens)");
      db.prepare("insert into usage_daily_rollups values ('2026-09-10','codex',?,10,50)").run(name);
    });
    const facts = await run(root),
      r = compose(facts, autoDraft(facts));
    assert.equal(
      facts.highlights.some((h) => h.id === "model.volume"),
      false,
    );
    assert.ok(r.stories.length);
  }
});

test("无型号的响应不抢首见时间，账本按响应、归属按上下文正增量分别处理", async (t) => {
  const root = temp(t);
  const rows = raw(),
    model = "gpt-6.2-sol",
    time = references.release.at(-2).at + 3600_000;
  rows.splice(2, 0, { type: "turn_context", payload: { turn_id: "t", model } });
  for (const row of rows) {
    row.timestamp = new Date(time + (row.payload.type === "token_count" ? 2000 : 0)).toISOString();
    if (row.payload.type === "task_started") row.payload.started_at = time;
    if (row.payload.type === "task_complete") row.payload.completed_at = time + 5000;
  }
  log(root, ".codex/sessions/rollout-first.jsonl", rows);
  const { yearbook, annual } = await run(root, { sources: ["codex"] });
  assert.equal(annual.records, 1);
  assert.equal(yearbook.turns[0].model, model);
  assert.equal(yearbook.turns[0].explicit, 0);
  assert.equal(yearbook.launches[0].first, time + 2000);
});

test("周窗口旧值短暂回跳保留首次低位和稳定时间，三种时间不混用", () => {
  const a = new Activity(new Period(2026, "UTC", Date.UTC(2027, 0, 1))),
    start = references.resets[0].at;
  const low = start + 2 * 3600000;
  for (const d of [-170, -140, -130, -125, -120, -110, -100, -80, -60, -50, -35, -20, -10, 0, 7, 18, 25, 30, 40, 50]) {
    const old = d < 0 || d === 7;
    a.readings.push({
      at: low + d * 1000,
      used: old ? 18.5 : 0,
      group: "sample",
      deadline: low + (old ? 2 : 7) * 86400000,
    });
  }
  const events = [start - 86400000, start, start + 1000, low, low + 86400000].map((time) => ({
    client: "codex",
    time,
    tokens: 222,
  }));
  const result = quota(a, events);
  assert.equal(result.transitions, 1);
  assert.equal(result.resets[0].low, low);
  assert.equal(result.resets[0].stable, low + 18000);
  assert.equal(result.resets[0].inside.records, 2);
  assert.equal(result.resets[0].oldPercent, 18.5);
});
test("消息与首笔用量刚好跨分钟，只把同轮且与主账吻合的时间放进海报", async (t) => {
  const home = temp(t);
  const start = Date.parse("2026-09-12T00:00:00Z") / 1000,
    gap = 18 * 60 + 2;
  sqlite(home, ".cc-switch/cc-switch.db", (db) => {
    db.exec("create table proxy_request_logs(request_id,app_type,model,created_at,input_tokens,output_tokens); BEGIN");
    const insert = db.prepare("insert into proxy_request_logs values (?, 'codex','gpt-5-mini',?,100,10)");
    for (let i = 0; i < 1440; i++) if (i !== gap) insert.run(String(i), start + 60 * i + 1);
    db.exec("COMMIT");
  });
  async function story(foreign = false, mismatch = false) {
    const rows = raw("t-example", "input", "看一下");
    for (const r of rows) {
      const charge = r.type === "token_usage_record";
      r.timestamp = new Date((start + gap * 60 + (charge ? 61 : 54)) * 1000).toISOString();
      if (charge && foreign) r.payload.turn_id = "another";
      if (charge && mismatch) r.payload.usage = { ...r.payload.usage, output_tokens: 11, total_tokens: 111 };
    }
    log(home, ".codex/sessions/rollout-clock.jsonl", rows);
    const facts = await run(home, { sources: ["codex", "cc-switch"], timeZone: "UTC", ledger: "cc-switch" });
    const h = facts.highlights.find((x) => x.id === "clock.hit");
    const story = compose(facts, {
      version: 1,
      persona: { name: "钟表匠", tagline: "时钟记下了。" },
      stories: [recipe(h)],
    }).stories[0];
    return { h, story };
  }
  const { h, story: card } = await story();
  assert.equal(h.values.elapsed, 7);
  assert.match(card.body, /18:02.*\n.*18:03/);
  assert.equal(h.values.remaining, 6);
  assert.equal(card.figure.rows[0].value, "18:02:54");
  assert.equal(card.figure.rows[1].value, "18:03:01");
  assert.doesNotMatch(JSON.stringify(card), /t-example|CANARY/);
  for (const stale of [await story(true), await story(false, true)]) {
    assert.equal(stale.h.values.elapsed, undefined);
    assert.doesNotMatch(stale.story.body, /首笔|第一笔/);
  }
});
