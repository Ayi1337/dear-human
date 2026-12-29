import test from "node:test";
import assert from "node:assert/strict";
import { writeFileSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { gunzipSync } from "node:zlib";
import { join } from "node:path";
import { log, file, sqlite, temp, raw, run, get, date, period } from "./fixtures.mjs";
import { Period } from "../dist/collect/io.js";
import { Steps } from "../dist/collect/turn.js";

test("时区年界、夏令时折叠与截止瞬间", () => {
  const p = new Period(2026, "Asia/Shanghai", Date.parse("2026-12-30T16:00:00Z"));
  assert.equal(p.has(Date.parse("2025-12-31T15:59:59.999Z")), false);
  assert.equal(p.has(Date.parse("2025-12-31T16:00:00Z")), true);
  assert.equal(p.has(p.until), false);
  const ny = new Period(2026, "America/New_York", Date.now());
  assert.equal(ny.hour(Date.parse("2026-11-01T05:50:00Z")), 1);
  assert.equal(ny.hour(Date.parse("2026-11-01T06:50:00Z")), 1);
});

test("隔离目录没有数据时保持空白，不回读真实 HOME", async (t) => {
  const f = await run(temp(t));
  assert.equal(f.highlights.length, 0);
  assert.ok(f.coverage.every((c) => c.rows === 0 && c.files === 0));
});

test("JSONL、Zstd、归档副本和重复响应均只计一次，缓存不会带出原文", async (t) => {
  const h = temp(t),
    cache = join(h, "db");
  const rows = raw("CANARY-thread", "t", "看一下 CANARY");
  log(h, ".codex/sessions/2026/09/12/rollout-1.jsonl.zst", rows);
  log(h, ".codex/archived_sessions/rollout-1.jsonl", rows);
  const f = await run(h, { cache, phrases: true });
  assert.equal(get(f, "phrases.peek").n, 2);
  assert.equal(get(f, "scene.film").n, 2);
  assert.equal(get(f, "files.temporary").n, 1);
  assert.equal(get(f, "retry.recover").n, 1);
  assert.equal(get(f, "bill.biggest").n, 110);
  assert.equal(get(f, "bill.biggestCalls").n, 1);
  assert.equal(get(f, "bill.cacheShare").n, 40);
  assert.equal(f.overview.codex.completed, 1);
  assert.equal(f.overview.codex.legacyTokens, 0);
  assert.equal(get(f, "time.lateDays").n, 1);
  assert.ok(!JSON.stringify(f).includes("CANARY"));
  const progress = [];
  assert.deepEqual(await run(h, { cache, phrases: true, progress: (s) => progress.push(s) }), f);
  assert.ok(progress.includes("复用 2 份文件摘要"));
  assert.equal(get(await run(h, { cache }), "phrases.peek"), undefined);
  assert.ok(!readFileSync(cache).includes(Buffer.from("CANARY")));
  const db = new DatabaseSync(cache, { readOnly: true });
  try {
    const rows = db.prepare("SELECT payload FROM cache").all();
    assert.ok(rows.length >= 2);
    for (const { payload } of rows) assert.doesNotMatch(gunzipSync(payload).toString(), /CANARY|看一下|\/projects\//);
  } finally {
    db.close();
  }
});

test("Codex 缓存损坏时保留原文件，回退到直接读取日志", async (t) => {
  const h = temp(t),
    cache = file(h, "cache.sqlite", "bad cache"),
    progress = [];
  log(h, ".codex/sessions/rollout-a.jsonl", raw());
  const facts = await run(h, { cache, progress: (s) => progress.push(s) });
  assert.deepEqual(facts, await run(h));
  assert.equal(facts.overview.codex.completed, 1);
  assert.ok(progress.some((s) => s.includes("缓存不可用")));
  assert.equal(readFileSync(cache, "utf8"), "bad cache");
});

test("增量扫描只替换改动文件，坏尾行和坏压缩包不抹掉其他数据", async (t) => {
  const h = temp(t),
    cache = join(h, "db");
  const path = log(h, ".codex/sessions/rollout-a.jsonl", [...raw(), "{broken"]);
  file(h, ".codex/sessions/rollout-x.jsonl.zst", "not zstd");
  const a = await run(h, { cache });
  assert.equal(a.overview.codex.completed, 1);
  assert.equal(a.coverage[0].issues.invalidLines, 1);
  assert.equal(a.coverage[0].issues.unreadableFiles, 1);
  writeFileSync(
    path,
    raw("a", "new")
      .concat(raw("a", "other", "ok", "rr").slice(1))
      .map((x) => JSON.stringify(x))
      .join("\n"),
  );
  const b = await run(h, { cache });
  assert.equal(b.overview.codex.completed, 2);
  assert.equal(b.coverage[0].issues.invalidLines, undefined);
});

test("SQLite 线程投影优先，用原生响应补 Token，不把投影里消失的动作再次导入", async (t) => {
  const h = temp(t);
  log(h, ".codex/sessions/rollout-1.jsonl", raw().concat(raw("a", "extra", "ok", "rr").slice(1)));
  sqlite(h, ".codex/state_12.sqlite", (db) => {
    db.exec(`CREATE TABLE threads(id,source,cwd,created_at);
  INSERT INTO threads VALUES('a','vscode','/CANARY',${period})`);
  });
  sqlite(h, ".codex/state_5.sqlite", (db) => db.exec("CREATE TABLE old(id)"));
  sqlite(h, ".codex/thread_history_9.sqlite", (db) => {
    db.exec(`CREATE TABLE thread_turns(thread_id,turn_id,status,completed_at,duration_ms);
      INSERT INTO thread_turns VALUES('a','t','completed',${period + 100},100000);
      CREATE TABLE thread_items(thread_id,turn_id,rollout_ordinal,item_type,item_json)`);
    db.prepare("INSERT INTO thread_items VALUES(?,?,?,?,?)").run(
      "a",
      "t",
      2,
      "userMessage",
      JSON.stringify({ content: [{ type: "text", text: "CANARY" }] }),
    );
  });
  const f = await run(h);
  assert.equal(f.overview.codex.completed, 1);
  assert.equal(f.overview.codex.timed, 0);
  assert.equal(f.overview.codex.responseTokens, 110);
  assert.equal(get(f, "scene.film"), undefined);
  assert.equal(get(f, "time.lateDays"), undefined);
});

test("只计算非重叠用户线程，显式父子边按根回合做并发扫描", async (t) => {
  const h = temp(t);
  const rows = raw();
  log(h, ".codex/sessions/rollout-parent.jsonl", rows);
  for (let i = 0; i < 3; i++) {
    const a = raw("child" + i, "sub" + i, "ok", "sub" + i);
    a[0].payload.source = { subagent: { thread_spawn: { parent_thread_id: "a" } } };
    a[1].payload.root_turn_id = "t";
    if (i === 2) {
      a[1].payload.started_at = period + 60;
      a.at(-1).payload.completed_at = period + 120;
    }
    log(h, ".codex/sessions/rollout-sub" + i + ".jsonl", a);
  }
  const f = await run(h);
  assert.equal(f.overview.codex.completed, 1);
  assert.equal(get(f, "agents.children").n, 3);
  assert.equal(get(f, "agents.maxBurst").n, 2);
});

test("同一命令首次成功后清除失败状态，跨目录不匹配", () => {
  function scan(entries) {
    const s = new Steps(false);
    for (const [i, status] of [...entries].entries()) {
      if (status === "f") s.add(i, { type: "fileChange", status: "completed", changes: [] });
      else
        s.add(i, {
          type: "commandExecution",
          cwd: status === "z" ? "/other" : "/here",
          command: "test",
          status: status === "x" ? "failed" : "completed",
          exitCode: status === "x" ? 1 : 0,
        });
    }
    return s.summary().recover;
  }
  assert.equal(scan("xfo"), 1);
  assert.equal(scan("xofo"), 0);
  assert.equal(scan("xfz"), 0);
  assert.equal(scan("xfxo"), 0);
  assert.equal(scan("xfoxfo"), 2);
});

test("短语冲突取动作最多的回合，不能拼接另一轮的文件峰值", async (t) => {
  const h = temp(t);
  const a = raw("a", "task1", "只是想改全部");
  const b = raw("a", "task2", "只是，这次全部", "r2");
  a.splice(8, 0, a[7], a[7]);
  b[8].payload.item.changes.push({ path: "other", kind: { type: "add" } });
  log(h, ".codex/sessions/rollout-a.jsonl", a.concat(b.slice(1)));
  const v = get(await run(h, { phrases: true }), "mix.collision");
  assert.equal(v.n, 1);
  assert.equal(v.tools, 8);
});

test("Codex 旧 token_count 累计快照重复不累加，缓存与推理仅计一次", async (t) => {
  const h = temp(t);
  const r = raw().filter((x) => x.type !== "token_usage_record");
  r.splice(-1, 0, r.at(-2), {
    timestamp: date,
    type: "event_msg",
    payload: {
      type: "token_count",
      info: {
        total_token_usage: {
          input_tokens: 120,
          output_tokens: 30,
          cached_input_tokens: 80,
          reasoning_output_tokens: 10,
        },
      },
    },
  });
  log(h, ".codex/sessions/rollout-a.jsonl", r);
  const f = await run(h);
  assert.equal(f.overview.codex.legacyTokens, 150);
  assert.equal(get(f, "bill.biggest"), undefined);
});

test("Claude 流式分块、工具去重、压缩及 CC Switch 归档补日", async (t) => {
  const h = temp(t);
  const msg = (n) => ({
    type: "assistant",
    sessionId: "s",
    timestamp: date,
    message: {
      id: "m",
      usage: { input_tokens: 10, output_tokens: n, cache_read_input_tokens: 30 },
      content: [{ type: "tool_use", name: "Read", id: "tool-1", input: { file_path: "/CANARY" } }],
    },
  });
  log(h, ".claude/projects/f/a.jsonl", [
    msg(2),
    msg(7),
    {
      type: "system",
      subtype: "compact_boundary",
      sessionId: "s",
      timestamp: date,
      compactMetadata: { trigger: "auto", preTokens: 100, postTokens: 5 },
    },
  ]);
  log(h, ".claude/projects/f/a/subagents/agent-abc.jsonl", [{ ...msg(4), agentId: "CANARY" }]);
  file(h, ".claude/stats-cache.json", JSON.stringify({ dailyActivity: [{ date: "2026-01-01" }] }));
  sqlite(h, ".cc-switch/cc-switch.db", (db) =>
    db.exec(`CREATE TABLE usage_daily_rollups(date,app_type,provider_id,request_count);
 INSERT INTO usage_daily_rollups VALUES('2026-09-13','claude','_session',1),('2026-09-10','claude','_session',5),('2025-08-15','claude','_session',32),('2026-09-11','claude','upstream',2);
 CREATE TABLE proxy_request_logs(request_id,created_at,data_source,status_code);
 INSERT INTO proxy_request_logs VALUES('1',${period},'codex_session',200)`),
  );
  const f = await run(h);
  assert.equal(f.overview.claude.messages, 1);
  assert.equal(f.overview.claude.tokens, 47);
  assert.equal(f.overview.claude.tools, 1);
  assert.equal(get(f, "claude.shrink").n, 95);
  assert.equal(get(f, "history.extraDays").n, 1);
  assert.equal(get(f, "history.extraDays").rows, 5);
  assert.equal(get(f, "history.anyDays").n, 3);
  assert.equal(get(f, "history.trueProxy").n, 0);
  assert.ok(!JSON.stringify(f).includes("CANARY"));
});

test("Claude 工作流派出的助手也计入用量，流程日志不算", async (t) => {
  const h = temp(t);
  const reply = (id, agentId) => ({
    type: "assistant",
    sessionId: "s",
    timestamp: date,
    agentId,
    message: { id, usage: { input_tokens: 10, output_tokens: 5 }, content: [] },
  });
  const agents = ".claude/projects/f/s/subagents/";
  log(h, ".claude/projects/f/s.jsonl", [reply("main")]);
  log(h, agents + "agent-a.jsonl", [reply("a", "a")]);
  log(h, agents + "workflows/wf_1/agent-b.jsonl", [reply("b", "b")]);
  log(h, agents + "workflows/wf_1/journal.jsonl", [reply("journal", "c")]);
  const f = await run(h, { sources: ["claude"] });
  assert.equal(f.overview.claude.messages, 3);
  assert.equal(f.overview.claude.tokens, 45);
  assert.equal(f.overview.claude.agents, 2);
  assert.equal(f.overview.claude.squadRoots, 1);
});

test("Claude 的命令输出、压缩摘要和中断提示不算机主发的消息", async (t) => {
  const h = temp(t);
  const say = (content, extra) => ({
    type: "user",
    sessionId: "s",
    timestamp: date,
    message: { role: "user", content },
    ...extra,
  });
  const text = (s) => [{ type: "text", text: s }];
  log(h, ".claude/projects/f/a.jsonl", [
    say("帮我看一下"),
    say([{ type: "image" }, ...text("看这张图")]),
    say("<command-name>/review</command-name>"),
    say("接着上次的对话继续", { isCompactSummary: true }),
    say("<local-command-stdout>ok</local-command-stdout>"),
    say(text("<local-command-caveat>说明</local-command-caveat>")),
    say(text("[Request interrupted by user]")),
    say([{ type: "tool_result", tool_use_id: "x" }]),
  ]);
  const f = await run(h, { sources: ["claude"] });
  assert.equal(f.agents[0].userMessages, 3);
});

test("Codex 旧日志从文字输出里读退出码，长输出也不漏", async (t) => {
  const h = temp(t);
  const at = (type, payload) => ({ timestamp: date, type, payload });
  const long = "x".repeat(3000);
  const outputs = [
    "Exit code: 1\nWall time: 0.1 seconds\nOutput:\n" + long,
    "Chunk ID: 1\nWall time: 0.1 seconds\nProcess exited with code 2\nOutput:\nno",
    JSON.stringify({ output: long, metadata: { exit_code: 1, duration_seconds: 0.1 } }),
    { metadata: { exit_code: 1 } },
    "Exit code: 0\nWall time: 0.1 seconds\nOutput:\nExit code: 9",
  ];
  const calls = outputs.flatMap((output, i) => [
    at("response_item", {
      type: "function_call",
      name: "shell_command",
      call_id: "c" + i,
      arguments: JSON.stringify({ command: "npm test" }),
    }),
    at("response_item", { type: "function_call_output", call_id: "c" + i, output }),
  ]);
  log(h, ".codex/sessions/rollout-old.jsonl", [
    at("session_meta", { id: "a", source: "cli", cwd: "/projects/CANARY" }),
    at("event_msg", { type: "task_started", turn_id: "t", started_at: period }),
    at("event_msg", { type: "user_message", message: "跑一下测试" }),
    ...calls,
    at("event_msg", { type: "task_complete", turn_id: "t", duration_ms: 60000, completed_at: period + 60 }),
  ]);
  const f = await run(h);
  assert.equal(get(f, "retry.maxRun").n, 4);
  assert.equal(get(f, "scene.red").n, 4);
  assert.ok(!JSON.stringify(f).includes("CANARY"));
});

test("历史数据库只有一部分对话时，其余对话的输入从日志里补", async (t) => {
  const h = temp(t);
  log(h, ".codex/sessions/rollout-a.jsonl", raw("a", "t", "一", "ra"));
  log(h, ".codex/sessions/rollout-b.jsonl", raw("b", "t", "二", "rb"));
  sqlite(h, ".codex/state_1.sqlite", (db) =>
    db.exec("CREATE TABLE threads(id,source); INSERT INTO threads VALUES('a','cli')"),
  );
  sqlite(h, ".codex/thread_history_1.sqlite", (db) => {
    db.exec(
      `CREATE TABLE thread_turns(thread_id,turn_id,status,completed_at); INSERT INTO thread_turns VALUES('a','t','completed',${period + 60});
      CREATE TABLE thread_items(thread_id,turn_id,rollout_ordinal,item_type,item_json,created_at_ms)`,
    );
    db.prepare("INSERT INTO thread_items VALUES('a','t',1,'userMessage',?,?)").run(
      JSON.stringify({ content: [{ type: "text", text: "一" }] }),
      period * 1000,
    );
  });
  const f = await run(h);
  assert.equal(f.agents.find((a) => a.source === "codex").userMessages, 2);
});

test("Magpie 轮转、重试、来源过滤、去重和未完成路由", async (t) => {
  const h = temp(t),
    q = {
      t: date,
      provider: "CANARY",
      status: 200,
      route_id: 1,
      ttft_ms: 600,
      queued_ms: 500,
      req: "a",
      served: "b",
      ep: "/v1/messages → /v1/responses",
    };
  log(h, ".config/magpie/usage-archive/usage-000001.jsonl.gz", [{ ...q, handed_on: true, status: 503 }, q]);
  log(h, ".config/magpie/usage.jsonl", [
    q,
    { ...q, route_id: 2, status: 500, handed_on: true },
    { ...q, route_id: 3, source: "reported" },
    { ...q, route_id: 4, source: "probe" },
    { ...q, route_id: 5, rejected: true },
    { ...q, route_id: 6, source: "log" },
  ]);
  const f = await run(h, { sources: ["magpie"] });
  assert.equal(f.overview.magpie.routes, 1);
  assert.equal(get(f, "route.saved").n, 1);
  assert.equal(get(f, "route.queueSeconds").n, 0.5);
  assert.equal(get(f, "route.roundTrip").n, 1);
  assert.equal(get(f, "route.retryMinutes"), undefined);
  assert.equal(f.coverage[0].issues.ambiguousRoute, 1);
  assert.ok(!JSON.stringify(f).includes("CANARY"));
});

test("只剩输入历史或缓存时仍能产出事实，未完成片段不算完成任务", async (t) => {
  const h = temp(t);
  log(h, ".claude/history.jsonl", [
    { timestamp: period * 1000, display: "CANARY" },
    { timestamp: period * 1000, display: "CANARY" },
  ]);
  log(h, ".codex/sessions/rollout-old.jsonl", [
    { timestamp: date, type: "session_meta", payload: { source: "cli", id: "old" } },
    { timestamp: date, type: "event_msg", payload: { type: "user_message", message: "CANARY" } },
  ]);
  const f = await run(h);
  assert.equal(get(f, "claude.historyDays").n, 1);
  assert.equal(get(f, "work.partial").n, 1);
  assert.equal(f.overview.codex.completed, 0);
  assert.equal(get(f, "work.turns"), undefined);
  assert.ok(!JSON.stringify(f).includes("CANARY"));
});

test("Magpie 按终局计算流式 P95、缓存时长、协议、服务等级和重试开销", async (t) => {
  const h = temp(t);
  const rows = Array.from({ length: 30 }, (_, i) => ({
    route_id: i + 1,
    t: date,
    status: 200,
    provider: "CANARY",
    req: "alpha",
    served: i ? "a" : "b",
    ttft_ms: 200,
    first_text_ms: (i + 1) * 1000 + 200,
    queued_ms: 500,
    tries: i ? 1 : 3,
    up_bytes: i ? 0 : 2 ** 30,
    retried_ms: i ? 0 : 60000,
    cache_write: 80,
    cache_write_1h: i ? 50 : 100,
    tier_asked: "default",
    tier_served: i ? "flex" : "default",
    ep: "/v1/chat/completions → /v1/responses",
  }));
  rows.push({ t: date, route_id: 31, status: 200, queued_ms: 8000 });
  log(h, ".config/magpie/usage.jsonl", rows);
  const f = await run(h, { sources: ["magpie"] });
  for (const [metric, n] of Object.entries({
    saved: 1,
    recordTries: 3,
    aliasPairs: 2,
    lineup: 2,
    tierPairs: 29,
    cacheWriter: 1450,
    retryMinutes: 1,
    stageFrightSec: 29,
    outboundGiB: 1,
    roundTrip: 30,
    queueSeconds: 15,
  }))
    assert.equal(get(f, "route." + metric).n, n, metric);
  assert.ok(!JSON.stringify(f).includes("CANARY"));
});

test("旧版投影缺失时，原生日志支持 Extension 事件和重复工具帧", async (t) => {
  const h = temp(t);
  const g = raw();
  const ext = {
    timestamp: date,
    type: "event_msg",
    payload: {
      type: "item_completed",
      item: { type: "Extension", id: "img", kind: "image_gen.generation", status: "completed" },
    },
  };
  g.splice(-1, 0, ext, ext, {
    ...ext,
    payload: { type: "item_completed", item: { type: "Extension", kind: "web.search", id: "s" } },
  });
  log(h, ".codex/sessions/rollout-ex.jsonl.zst", g);
  const f = await run(h);
  assert.equal(get(f, "scene.gallery").n, 1);
  assert.equal(get(f, "scene.gallery").web, 1);
});

test("全年跨时区，前一年创建的线程仍能贡献本期已结束的回合", async (t) => {
  const h = temp(t);
  const g = raw();
  g[0].timestamp = "2024-03-11T14:05:00Z";
  log(h, ".codex/sessions/rollout-old.jsonl", g);
  assert.equal((await run(h)).overview.codex.completed, 1);
  assert.equal((await run(h, { year: 2025 })).overview.codex.completed, 0);
});

test("CC Switch 仅真实代理行参与延迟和限流统计，不曝光模型名", async (t) => {
  const h = temp(t);
  sqlite(h, ".cc-switch/cc-switch.db", (db) => {
    db.exec(
      "CREATE TABLE proxy_request_logs(request_id,provider_id,created_at,status_code,data_source,model,request_model,pricing_model)",
    );
    const stmt = db.prepare("INSERT INTO proxy_request_logs VALUES(?,?,?,?,?,?,?,?)");
    for (let i = 0; i < 31; i++)
      stmt.run("p" + i, "a", period, i === 0 ? 429 : 200, "proxy", "CANARY", "alias", "billing");
    stmt.run("notProxy", "_codex_session", period, 200, "codex_session", "CANARY", "alias", "billing");
  });
  const f = await run(h, { sources: ["cc-switch"] });
  assert.equal(get(f, "proxy.busyHour").n, 2);
  assert.equal(get(f, "proxy.priceMask").n, 30);
  assert.equal(f.overview.ccSwitch.proxy, 31);
  assert.ok(!JSON.stringify(f).includes("CANARY"));
});
