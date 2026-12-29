import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { existsSync, readFileSync, statSync, utimesSync } from "node:fs";
import { zstdCompressSync } from "node:zlib";
import { date, period, raw, temp, run, log, file, sqlite } from "./fixtures.mjs";
import { agentSummary, compose, autoDraft, display } from "../dist/content/compose.js";
import { sources } from "../dist/types.js";
const json = (h, p, o) => file(h, p, JSON.stringify(o));
const agent = (f, name) => f.agents.find((a) => a.source === name);
const coverage = (f, name) => f.coverage.find((a) => a.source === name);
const parts = (r) => [r.fresh, r.read, r.write, r.output, r.unsplit, r.tokens];
const stamp = period * 1000;
const prompt = "NEVER_LOG_THIS_9d50";
const noLeak = (f) => assert.doesNotMatch(JSON.stringify(f), /NEVER_LOG_THIS|\/Users\/|[a-z]+@company\.com/);

test("OpenCode v2、v1、旧文件互为镜像，独立工具表与内联按调用 ID 去重", async (t) => {
  const h = temp(t),
    base = ".local/share/opencode";
  const data = {
    id: "a",
    sessionID: "s",
    role: "assistant",
    model: { id: "vendor/deepseek-v4.1-flash" },
    cost: 0.267,
    tokens: { input: 10, output: 9, reasoning: 3, cache: { read: 12, write: 4 } },
    time: { created: stamp },
    content: [{ type: "tool", id: "a1", state: { input: prompt } }],
  };
  sqlite(h, base + "/opencode.db", (db) => {
    db.exec(
      "CREATE TABLE session_message(id,session_id,type,time_created,data);CREATE TABLE message(id,session_id,data);CREATE TABLE session_part(session_id,message_id,type,data);CREATE TABLE session_v2(id,tokens_input,time_created)",
    );
    const put = db.prepare("INSERT INTO session_message VALUES (?, 's', ?, ?, ?)");
    put.run("a", "assistant", stamp, JSON.stringify(data));
    put.run("b", "user", stamp, JSON.stringify({ text: prompt }));
    put.run("c", "assistant", stamp, "[bad");
    db.prepare("INSERT INTO message VALUES ('a','s',?)").run(JSON.stringify(data));
    for (const id of ["a1", "a2"])
      db.prepare("INSERT INTO session_part VALUES ('s','a','tool',?)").run(JSON.stringify({ type: "tool", id }));
    db.prepare("INSERT INTO session_v2 VALUES ('s',9999,?)").run(stamp);
  });
  json(h, base + "/storage/message/s/a.json", data);
  json(h, base + "/storage/message/p/b.json", {
    id: "b",
    role: "assistant",
    modelID: prompt,
    time: { created: stamp },
    tokens: { input: 1, output: 2 },
  });
  json(h, base + "/storage/part/b/p.json", { sessionID: "p", messageID: "b", type: "tool", callID: "tool" });
  const f = await run(h);
  assert.deepEqual(parts(f.annual), [11, 12, 4, 14, 0, 41]);
  assert.equal(f.annual.estimatedCents, 27);
  const a = agent(f, "opencode");
  assert.deepEqual([a.sessions, a.assistantMessages, a.userMessages, a.toolCalls, a.records], [2, 2, 1, 3, 2]);
  assert.equal(a.daily.find((r) => r.tokens === 38).model, "deepseek-v4.1-flash");
  assert.equal(coverage(f, "opencode").issues.invalidJson, 1);
  noLeak(f);
});

test("Grok 同数值的不同回合保留，同回合重放只计一次，模型分摊与 ticks 对账", async (t) => {
  const h = temp(t),
    base = ".grok/sessions/p/s/";
  const metrics = {
    inputTokens: 10,
    cachedReadTokens: 4,
    outputTokens: 3,
    totalTokens: 13,
    reasoningTokens: 2,
    costUsdTicks: 5e9,
  };
  const u = {
    inputTokens: 20,
    cachedReadTokens: 8,
    outputTokens: 6,
    totalTokens: 26,
    modelCalls: 15,
    costUsdTicks: 1e10,
    modelUsage: { "grok-4.6": metrics, "grok-4.7": metrics },
  };
  const finish = (id) => ({
    timestamp: period,
    params: { update: { sessionUpdate: "turn_completed", prompt_id: id, usage: u } },
  });
  log(h, base + "events.jsonl", [
    { ts: date, type: "turn_started", turn_number: 2 },
    { ts: date, type: "tool_started", tool_call_id: "tool", tool_name: prompt },
  ]);
  log(h, base + "updates.jsonl", [
    { timestamp: period, params: { update: { sessionUpdate: "tool_call" } } },
    finish("1"),
    finish("1"),
    finish("2"),
    { timestamp: period, params: { _meta: { usage: metrics } } },
  ]);
  const legacy = {
    params: { _meta: { agentTimestampMs: stamp, usage: { ...metrics, modelUsage: { "grok-code-2": {} } } } },
  };
  log(h, ".grok/sessions/p/old/updates.jsonl", [legacy, legacy]);
  const f = await run(h),
    a = agent(f, "grok");
  assert.deepEqual(parts(f.annual), [30, 20, 0, 15, 0, 65]);
  assert.deepEqual(
    [a.records, a.completedTurns, a.modelCalls, a.estimatedCents, a.toolCalls, a.userMessages],
    [5, 3, 30, 250, 1, 1],
  );
  assert.equal(f.annual.modelCount, 3);
  assert.equal(a.turnsMissingCallCount, 1);
  assert.equal(
    f.highlights.some((h) => h.id === "grok.calls"),
    false,
  );
  noLeak(f);
});

test("Grok 会话中途换模型，每次完成按当时的模型记账", async (t) => {
  const h = temp(t),
    base = ".grok/sessions/p/s/";
  log(
    h,
    base + "events.jsonl",
    ["grok-4", "grok-4", "grok-5"].map((model_id, i) => ({
      ts: new Date(stamp + i * 60000).toISOString(),
      type: "turn_started",
      turn_number: i,
      model_id,
    })),
  );
  log(
    h,
    base + "updates.jsonl",
    [0, 1, 2].map((i) => ({
      timestamp: stamp + i * 60000 + 9000,
      params: {
        update: { sessionUpdate: "turn_completed", prompt_id: "p" + i, usage: { inputTokens: 10, outputTokens: 5 } },
      },
    })),
  );
  const f = await run(h, { sources: ["grok"] });
  assert.deepEqual(
    f.annual.models.map((m) => [m.name, m.records]),
    [
      ["grok-4", 2],
      ["grok-5", 1],
    ],
  );
});

test("agy 的两种副本只读一份，桌面版可读取 full，取消项排除，图片统计仍可用", async (t) => {
  const h = temp(t);
  const entry = {
    step_index: 1,
    type: "PLANNER_RESPONSE",
    created_at: date,
    model: "gemini-4-neon-high",
    input_tokens: 6,
    output_tokens: 2,
    cache_read_tokens: 42,
    tool_calls: [{ name: "generate_image", args: prompt }],
  };
  for (const base of ["antigravity-cli/brain/b", "antigravity/brain/c"]) {
    const path = ".gemini/" + base + "/.system_generated/logs/transcript";
    if (base.startsWith("antigravity-cli")) log(h, path + ".jsonl", [entry]);
    else log(h, path + ".jsonl", [{ step_index: 0, type: "USER_INPUT", created_at: date }]);
    log(h, path + "_full.jsonl", [entry, { ...entry, step_index: 2, status: "CANCELED" }]);
  }
  const f = await run(h);
  assert.deepEqual(parts(f.annual), [12, 84, 0, 4, 0, 100]);
  assert.equal(f.yearbook.media.agy.calls, 2);
  assert.equal(agent(f, "agy").sessions, 2);
  assert.equal(agent(f, "agy").userMessages, 1);
  noLeak(f);
});

test("DeepSeek Harness zstd 中间采样与最终步骤择一，保留压缩请求", async (t) => {
  const h = temp(t);
  const send = (type, data) => JSON.stringify({ type, time: stamp, data });
  const records = [
    send("request/header", { header: { config: { model: "deepseek-v4-pro" } } }),
    send("user/message", { source: { kind: "user" }, content: prompt }),
    send("assistant/chunk", { turn: 1, step: 1, chunk: { type: "usage", usage: { inputTokens: 5 } } }),
    send("assistant/message", { turn: 1, step: 1, usage: { inputTokens: 10, cacheReadTokens: 30, outputTokens: 3 } }),
    send("compaction/summary", { compactionId: "c", usage: { inputTokens: 2 } }),
    send("tool/call", { name: prompt }),
  ];
  file(h, ".dsh/sessions/p/s/session.v5.jsonl.zstd", zstdCompressSync(Buffer.from(records.join("\n"))));
  const f = await run(h),
    a = agent(f, "deepseek");
  assert.deepEqual([a.tokens, a.records, a.userMessages, a.toolCalls], [45, 2, 1, 1]);
  noLeak(f);
});

test("Gemini JSON、JSONL 检查点、补写 tokens 与 Qwen 缓存、推理口径一致", async (t) => {
  const h = temp(t);
  const e = {
    id: "x",
    timestamp: date,
    type: "gemini",
    model: "gemini-2.5-pro",
    toolCalls: [{ id: "tool", args: prompt }],
  };
  const full = { ...e, tokens: { input: 20, output: 5, cached: 10, thoughts: 4, total: 29 } };
  log(h, ".gemini/tmp/p/chats/session-a.jsonl", [{ sessionId: "s" }, e, full, { $set: { messages: [full] } }, "{bad"]);
  json(h, ".gemini/tmp/p/chats/session-b.json", {
    sessionId: "s",
    messages: [full, { id: "u", timestamp: date, type: "user", content: prompt }],
  });
  log(h, ".qwen/projects/p/chats/archive/q.jsonl", [
    {
      type: "assistant",
      timestamp: date,
      model: "qwen3-coder",
      usageMetadata: {
        promptTokenCount: 20,
        candidatesTokenCount: 5,
        thoughtsTokenCount: 4,
        cachedContentTokenCount: 10,
      },
    },
  ]);
  const f = await run(h);
  assert.deepEqual(parts(f.annual), [20, 20, 0, 18, 0, 58]);
  assert.equal(agent(f, "gemini").userHours[2], 1);
  assert.equal(agent(f, "gemini").toolCalls, 1);
  assert.equal(coverage(f, "gemini").issues.invalidLines, 1);
  assert.equal(agent(f, "qwen").daily[0].model, "qwen3-coder");
  noLeak(f);
});

test("Pi、OpenClaw 读取消息模型与费用，归档重叠去重，Kimi 不叠加累计快照", async (t) => {
  const h = temp(t);
  const sample = [
    { type: "session", id: "s" },
    { type: "custom", customType: "model-snapshot", data: { modelId: "gpt-5" } },
    { id: "u", type: "message", message: { role: "user", content: prompt, timestamp: stamp } },
    {
      id: "a",
      type: "message",
      message: {
        role: "assistant",
        content: [{ type: "toolCall", arguments: prompt }],
        timestamp: stamp,
        usage: { input: 7, output: 2, cacheRead: 4, cacheWrite: 1, totalTokens: 14, cost: { total: 0.72 } },
      },
    },
  ];
  log(h, ".pi/agent/sessions/p/s.jsonl", sample);
  log(h, ".openclaw/agents/main/sessions/s.jsonl", sample);
  log(h, ".clawdbot/agents/main/sessions/s.jsonl.reset.2026-03-11T00-00-00Z", sample);
  log(h, ".openclaw/other/s.jsonl", [{ ...sample.at(-1), id: "extra" }]);
  const usage = { input_other: 3, output: 2, input_cache_read: 5, input_cache_creation: 4 };
  log(h, ".kimi-code/sessions/p/abc/agents/a/wire.jsonl", [
    { type: "usage.record", usage_scope: "turn", usage, time: stamp, model: "kimi-code/k2" },
    { type: "usage.record", usage_scope: "session", usage, time: stamp },
    { message: { payload: { token_usage: usage } }, time: stamp },
  ]);
  const f = await run(h);
  assert.deepEqual(parts(f.annual), [17, 13, 6, 6, 0, 42]);
  assert.equal(f.annual.estimatedCents, 144);
  assert.equal(f.annual.records, 3);
  assert.deepEqual(
    [agent(f, "openclaw").toolCalls, agent(f, "pi").daily[0].model, agent(f, "kimi").daily[0].model],
    [1, "gpt-5", "kimi-k2"],
  );
  noLeak(f);
});

test("Amp 账本优先于同一会话消息，Codebuff 支持嵌套 usage", async (t) => {
  const h = temp(t);
  const m = { id: "a", role: "assistant", timestamp: date, model: "claude-opus-4", usage: { input: 9, output: 5 } };
  json(h, ".local/share/amp/threads/T-one.json", {
    id: "s",
    messages: [m, { role: "user", content: prompt, timestamp: date }],
    usageLedger: { events: [{ id: "e", timestamp: date, tokens: { input: 4, output: 2 }, model: "gpt-5" }] },
  });
  json(h, ".config/manicode/projects/p/s/dir/chat-messages.json", [
    {
      variant: "agent",
      timestamp: stamp,
      metadata: {
        codebuff: { model: "claude-sonnet-4", usage: { inputTokens: 3, outputTokens: 6, cacheReadInputTokens: 9 } },
      },
    },
  ]);
  const f = await run(h);
  assert.equal(agent(f, "amp").userMessages, 1);
  assert.equal(agent(f, "amp").assistantMessages, 1);
  assert.equal(f.annual.tokens, 24);
  assert.equal(f.annual.records, 2);
  noLeak(f);
});

test("Goose、Hermes、Kilo、ZCode SQLite 使用固定列，兼容缺列、历史汇总与两种缓存写入方式", async (t) => {
  const h = temp(t);
  sqlite(h, ".local/share/goose/sessions/sessions.db", (db) =>
    db.exec(
      "CREATE TABLE sessions(id,model_config_json,created_at,input_tokens,output_tokens,accumulated_input_tokens,accumulated_output_tokens,accumulated_total_tokens);" +
        "INSERT INTO sessions VALUES ('s','{\"model_name\":\"gpt-5\"}','2026-09-12 18:02:03',120,90,10,5,18)",
    ),
  );
  sqlite(h, ".hermes/state.db", (db) =>
    db.exec(
      "CREATE TABLE sessions(id,model,started_at,input_tokens,output_tokens,cache_read_tokens,cache_write_tokens,reasoning_tokens,actual_cost_usd,estimated_cost_usd);" +
        "INSERT INTO sessions VALUES ('x','claude-opus-4'," +
        period +
        ",10,3,2,1,2,0.01,9)",
    ),
  );
  sqlite(h, ".local/share/kilo/kilo.db", (db) => {
    db.exec("CREATE TABLE message(id,session_id,data)");
    db.prepare("INSERT INTO message VALUES ('a','s',?)").run(
      JSON.stringify({
        role: "assistant",
        time: { created: stamp },
        modelID: "gpt-5",
        tokens: { input: 2, output: 1, reasoning: 1, cache: { read: 2, write: 1 } },
      }),
    );
  });
  sqlite(h, ".zcode/cli/db/db.sqlite", (db) =>
    db.exec(
      "CREATE TABLE model_usage(id,session_id,completed_at,status,input_tokens,output_tokens,reasoning_tokens,cache_read_input_tokens,cache_creation_input_tokens,computed_total_tokens);" +
        "INSERT INTO model_usage VALUES ('x','s'," +
        stamp +
        ",'completed',100,20,2,40,10,132),('y','s'," +
        stamp +
        ",'completed',100,20,2,40,10,122),('z','s'," +
        stamp +
        ",'error',100,20,2,40,10,122)",
    ),
  );
  const f = await run(h);
  assert.deepEqual(
    ["goose", "hermes", "kilo", "zcode"].map((k) => agent(f, k).tokens),
    [18, 18, 7, 254],
  );
  assert.equal(f.annual.estimatedCents, 1);
  assert.deepEqual(parts(agent(f, "zcode").daily[0]), [110, 80, 20, 44, 0, 254]);
});

test("Cursor 有元数据不等于有聊天，补全行分开统计，没有 Token 时不虚构金额和请求", async (t) => {
  const h = temp(t);
  const path = "Library/Application Support/Cursor/User/globalStorage/state.vscdb";
  sqlite(h, path, (db) => {
    db.exec("PRAGMA journal_mode=WAL;CREATE TABLE cursorDiskKV(key PRIMARY KEY,value)");
    db.prepare("INSERT INTO cursorDiskKV VALUES ('composerData:abc',?)").run(
      JSON.stringify({ createdAt: 1, modelConfig: { modelName: "gpt-5" }, name: prompt }),
    );
  });
  const original = readFileSync(join(h, path));
  sqlite(h, ".cursor/ai-tracking/ai-code-tracking.db", (db) => {
    db.exec("CREATE TABLE scored_commits(commitHash,commitDate,tabLinesAdded,composerLinesAdded,commitMessage)");
    const ins = db.prepare("INSERT INTO scored_commits VALUES (?,?,?,?,?)");
    ins.run("a", date, 5, 3, prompt);
    ins.run("a", date, 5, 3, prompt);
    ins.run("b", date, 0, 0, prompt);
  });
  const f = await run(h);
  const a = agent(f, "cursor");
  assert.deepEqual([a.sessions, a.userMessages, a.metadataOnly, a.days, a.tokens], [0, 0, 1, 1, 0]);
  assert.deepEqual(a.contributions, [{ date: "2026-09-13", commits: 1, tabLines: 5, composerLines: 3 }]);
  assert.equal(f.annual, undefined);
  const card = display(compose(f, autoDraft(f)));
  assert.equal(card.stories[0].value, 5);
  assert.equal(card.receipt, undefined);
  assert.deepEqual(readFileSync(join(h, path)), original);
  assert.ok(!existsSync(join(h, path + "-wal")));
  noLeak(f);
});

test("Cursor 会话和数据库镜像、重叠个人 CSV，保留同一文件内两笔相同消费，跳过团队导出", async (t) => {
  const h = temp(t);
  const tx = log(h, ".cursor/projects/x/agent-transcripts/a/a.jsonl", [
    { role: "user", message: { content: prompt } },
    { role: "assistant", message: { content: [{ type: "tool_use", name: prompt }] } },
  ]);
  utimesSync(tx, new Date("2027-03-07"), new Date("2027-03-07"));
  sqlite(h, ".cursor/chats/p/a/store.db", (db) => {
    db.exec("CREATE TABLE meta(key,value)");
    db.prepare("INSERT INTO meta VALUES ('0',?)").run(
      Buffer.from(JSON.stringify({ createdAt: stamp })).toString("hex"),
    );
  });
  sqlite(h, ".config/Cursor/User/globalStorage/state.vscdb", (db) => {
    db.exec("CREATE TABLE cursorDiskKV(key,value)");
    const put = db.prepare("INSERT INTO cursorDiskKV VALUES (?,?)");
    for (const key of ["a", "b"]) {
      put.run("composerData:" + key, JSON.stringify({ createdAt: date }));
      put.run(
        "bubbleId:" + key + ":t",
        JSON.stringify({ type: 2, text: prompt, createdAt: date, usage: { input_tokens: 300, output_tokens: 40 } }),
      );
    }
  });
  const header =
    "Date,Kind,Model,Max Mode,Input (w/ Cache Write),Input (w/o Cache Write),Cache Read,Output Tokens,Total Tokens,Cost\n";
  const row = [date, '"Includes, plus"', "composer-2.5", "No", 4, 8, 17, 2, 31, "$0.01"].join(",") + "\n";
  file(h, ".cursor/usage-events-a.csv", header + row + row);
  file(h, ".cursor/usage-events-b.csv", "\ufeff" + header + row);
  file(h, ".cursor/usage-events-c.csv", "User," + header + "private@company.com," + row);
  const f = await run(h),
    a = agent(f, "cursor");
  assert.deepEqual(parts(f.annual), [16, 34, 8, 4, 0, 62]);
  assert.deepEqual([a.sessions, a.userMessages, a.assistantMessages, a.toolCalls, a.estimatedCents], [2, 1, 2, 1, 2]);
  assert.equal(
    a.userHours.reduce((n, x) => n + x),
    0,
  );
  assert.equal(coverage(f, "cursor").issues.teamExport, 1);
  assert.equal(f.annual.models[0].name, "composer-2.5");
  noLeak(f);
});

test("Copilot CLI 关机会话指标、VS Code 增量与其他扩展隔离；Droid 设置总量让位于消息用量", async (t) => {
  const h = temp(t);
  log(h, ".copilot/session-state/s/events.jsonl", [
    { timestamp: stamp, type: "user.message", data: { content: prompt } },
    {
      timestamp: stamp,
      type: "assistant.message",
      data: { outputTokens: 40, usage: { outputTokens: 40 }, toolRequests: [{ toolCallId: "t" }] },
    },
    { timestamp: stamp, type: "tool.execution_start", data: { toolCallId: "t" } },
    {
      timestamp: stamp,
      type: "session.shutdown",
      data: {
        modelMetrics: {
          "gpt-5": { requests: { count: 5 }, usage: { inputTokens: 7, outputTokens: 3, cacheReadTokens: 2 } },
        },
      },
    },
  ]);
  log(h, ".config/Code/User/workspaceStorage/p/chatSessions/abc.jsonl", [
    { kind: 0, v: { requests: [] } },
    { kind: 2, k: ["requests"], v: [{ requestId: "a", timestamp: stamp, modelId: "copilot/gpt-5", message: prompt }] },
    { kind: 1, k: ["requests", 0, "result"], v: { usage: { inputTokens: 5, outputTokens: 8 } } },
    { kind: 2, k: ["requests", 0, "response"], v: [{ kind: "toolInvocationSerialized", toolId: prompt }] },
    {
      kind: 2,
      k: ["requests"],
      v: [
        {
          requestId: "b",
          timestamp: stamp,
          agent: { extensionId: { value: "third.party" } },
          usage: { inputTokens: 300 },
        },
      ],
    },
  ]);
  log(h, ".factory/sessions/dir/x.jsonl", [
    { type: "message", timestamp: stamp, message: { role: "assistant", usage: { input_tokens: 3, output_tokens: 4 } } },
  ]);
  json(h, ".factory/sessions/dir/x.settings.json", { tokenUsage: { inputTokens: 30 }, updatedAt: stamp });
  json(h, ".factory/sessions/dir/y.settings.json", {
    model: "gpt-5",
    tokenUsage: { inputTokens: 3, outputTokens: 4, cacheReadTokens: 5, cacheCreationTokens: 1 },
    updatedAt: stamp,
  });
  const f = await run(h);
  const copilot = agent(f, "copilot");
  assert.deepEqual(
    [copilot.tokens, copilot.sessions, copilot.modelCalls, copilot.toolCalls, copilot.userMessages],
    [25, 2, 5, 2, 2],
  );
  assert.deepEqual([agent(f, "droid").tokens, agent(f, "droid").sessions], [20, 2]);
  noLeak(f);
});

test("VS Code 会话里夹着其他助手时，后面的 Copilot 请求不会被覆盖", async (t) => {
  const h = temp(t);
  const ask = (requestId, extensionId) => ({
    requestId,
    timestamp: stamp,
    modelId: "copilot/gpt-5",
    agent: { extensionId },
    result: { usage: { promptTokens: 10, completionTokens: 5 } },
  });
  const own = "github.copilot-chat";
  log(h, ".config/Code/User/workspaceStorage/p/chatSessions/abc.jsonl", [
    { kind: 0, v: { requests: [ask("a", "third.party"), ask("b", own)] } },
    { kind: 2, k: ["requests"], v: [ask("c", own)] },
    { kind: 1, k: ["requests", 2, "result"], v: { usage: { promptTokens: 30, completionTokens: 5 } } },
  ]);
  const copilot = agent(await run(h, { sources: ["copilot"] }), "copilot");
  assert.deepEqual([copilot.userMessages, copilot.tokens], [2, 50]);
});

test("Cline、Roo、Kilo 扩展既读 CLI 也读桌面工作区，忽略中间输出与结束镜像", async (t) => {
  const h = temp(t);
  for (const id of ["saoudrizwan.claude-dev", "rooveterinaryinc.roo-cline", "kilocode.kilo-code"]) {
    const ui = [
      { ts: stamp, say: "task", text: prompt },
      {
        ts: stamp,
        say: "api_req_started",
        text: JSON.stringify({
          request: prompt,
          model: "gpt-5",
          tokensIn: 10,
          tokensOut: 4,
          cacheReads: 6,
          cost: 0.09,
        }),
      },
      {
        ts: stamp + 1000,
        say: "api_req_finished",
        text: JSON.stringify({ tokensIn: 10, tokensOut: 4, cacheReads: 6, cost: 0.09 }),
      },
      { ts: stamp, say: "tool", text: prompt },
    ];
    json(h, ".config/Code/User/globalStorage/" + id + "/tasks/s/ui_messages.json", ui);
  }
  const cli = ".cline/data/sessions/s1/s1";
  json(h, cli + ".json", {
    session_id: "s1",
    model: "gpt-5",
    started_at: date,
    metadata: { usage: { inputTokens: 100 } },
  });
  json(h, cli + ".messages.json", [
    {
      role: "assistant",
      timestamp: stamp,
      metrics: { inputTokens: 12, cacheReadTokens: 4, outputTokens: 3 },
      modelInfo: { modelId: "gpt-5" },
    },
  ]);
  const f = await run(h);
  assert.deepEqual(
    ["cline", "kilo", "roo"].map((k) => agent(f, k).tokens),
    [33, 14, 14],
  );
  assert.equal(f.annual.estimatedCents, 27);
  noLeak(f);
});

test("Cline 装在 Trae 的各个版本里也能读到", async (t) => {
  const h = temp(t);
  const apps = ["Trae", "Trae CN", "TRAE SOLO", "TRAE SOLO CN"];
  for (const [i, app] of apps.entries())
    json(
      h,
      `Library/Application Support/${app}/User/globalStorage/saoudrizwan.claude-dev/tasks/t${i}/ui_messages.json`,
      [
        { ts: stamp, type: "say", say: "task", text: prompt },
        {
          ts: stamp + 1,
          type: "say",
          say: "api_req_started",
          text: JSON.stringify({ tokensIn: 10, tokensOut: 5, model: "gpt-5" }),
        },
      ],
    );
  const f = await run(h);
  const a = agent(f, "cline");
  assert.deepEqual([a.sessions, a.userMessages, a.records, a.tokens], [4, 4, 4, 60]);
  noLeak(f);
});

test("WorkBuddy 同一次响应只记一笔，缓存从输入里拆开，复制和迁移的会话不重复", async (t) => {
  const h = temp(t);
  const sid = "11111111-1111-4111-8111-111111111111";
  const raw = {
    prompt_tokens: 1000,
    completion_tokens: 50,
    total_tokens: 1050,
    prompt_cache_hit_tokens: 600,
    prompt_tokens_details: { cached_tokens: 0 },
    credit: 3.5,
  };
  const reply = { model: "glm-5.2", messageId: "m1", rawUsage: raw };
  const line = (id, at, type, x) => ({ id, timestamp: stamp + at, type, sessionId: sid, cwd: "/Users/a", ...x });
  const rows = [
    line("u", 0, "message", { role: "user", content: [{ type: "input_text", text: prompt }] }),
    line("c1", 1, "function_call", { name: "Bash", callId: "k1", arguments: prompt, providerData: reply }),
    line("c2", 2, "function_call", { name: "Read", callId: "k2", arguments: prompt, providerData: reply }),
    line("r1", 3, "function_call_result", { callId: "k1", output: { type: "text", text: prompt } }),
    line("a0", 4, "message", { role: "assistant", status: "in_progress", providerData: { ...reply, messageId: "m2" } }),
    line("a", 5, "message", {
      role: "assistant",
      status: "completed",
      content: [{ type: "output_text", text: prompt }],
      providerData: {
        model: "auto",
        requestModelId: "deepseek-v4-pro",
        messageId: "m2",
        usage: { inputTokens: 20, outputTokens: 4, totalTokens: 24, cacheReadInputTokens: 5 },
      },
    }),
  ];
  log(h, `.workbuddy/projects/p/${sid}.jsonl`, rows);
  // 升级后旧会话出现在两个目录，复制出来的会话只换了会话 ID，后面还接着聊了一句。
  log(h, `.workbuddy-ai/projects/p/${sid}.jsonl`, rows);
  log(h, ".workbuddy-ai/projects/p/copy.jsonl", [
    ...rows.map((r) => ({ ...r, sessionId: "copy" })),
    { ...rows[0], id: "u2", timestamp: stamp + 9, sessionId: "copy" },
  ]);
  log(h, `.workbuddy-ai/projects/p/${sid}/subagents/agent-1.jsonl`, [
    { ...rows[0], id: "s1" },
    { ...rows[1], id: "s2", callId: "k3", providerData: { ...reply, messageId: "m3" } },
  ]);
  log(h, `.workbuddy-ai/projects/p/${sid}/tool-results/x.jsonl`, [{ ...rows[0], id: "x" }]);
  const f = await run(h);
  const a = agent(f, "workbuddy");
  assert.deepEqual([a.sessions, a.userMessages, a.assistantMessages, a.toolCalls, a.records], [2, 2, 1, 3, 3]);
  assert.deepEqual(parts(a.daily.find((r) => r.model === "glm-5.2")), [800, 1200, 0, 100, 0, 2100]);
  assert.deepEqual(parts(a.daily.find((r) => r.model === "deepseek-v4-pro")), [15, 5, 0, 4, 0, 24]);
  assert.equal(f.annual.clients[0].name, "workbuddy");
  assert.equal(agentSummary(f)[0].name, "WorkBuddy");
  noLeak(f);
});

test("WorkBuddy 的系统提醒、后台通知和压缩摘要不算机主发的消息", async (t) => {
  const h = temp(t);
  const say = (text, providerData, type = "input_text") => ({ content: [{ type, text }], providerData });
  const rows = [
    say("<system-reminder>今天的日期</system-reminder>\n帮我看一下"),
    { content: "继续" },
    say(undefined, undefined, "input_image"),
    say("<system-reminder>今天的日期</system-reminder>"),
    say("<system-reminder>没有写完的提醒"),
    say("<task-notification>跑完了</task-notification>"),
    say("<teammate-message>交给你了</teammate-message>"),
    say("<local-command-stdout>ok</local-command-stdout>"),
    say("总结一下前文", { isCompactInternal: true }),
    say("前文摘要", { isSummary: true }),
    say("内部消息", { isMeta: true }),
    say("内部消息", { skipRun: true }),
    say("压缩", { agent: "compact" }),
    say("后台任务", { backgroundTaskNotification: true }),
  ];
  log(
    h,
    ".workbuddy/projects/p/s.jsonl",
    rows.map((r, i) => ({ id: "u" + i, timestamp: stamp + i, type: "message", role: "user", ...r })),
  );
  const a = agent(await run(h), "workbuddy");
  assert.deepEqual([a.status, a.sessions, a.userMessages], ["activity", 1, 3]);
});

const thread = (n) => "019fcf70-1111-7000-8000-00000000000" + n;
const rollout = (n, tail = "") => `rollout-2026-09-12T18-02-03-${thread(n)}${tail}.jsonl`;
const row = (type, payload, at = 0) => ({ timestamp: new Date(stamp + at).toISOString(), type, payload });
const event = (type, payload, at) => row("event_msg", { type, ...payload }, at);
const spent = (n) => ({
  input_tokens: n,
  cached_input_tokens: n / 2,
  output_tokens: n / 10,
  total_tokens: n + n / 10,
});

test("Trae CLI 从 history_mutation 读工具调用，运行时注入的内容不算机主发的消息", async (t) => {
  const h = temp(t);
  const injected = { type: "message", role: "user", content: [{ type: "input_text", text: prompt }] };
  const call = (id) => ({ type: "custom_tool_call", name: "exec", call_id: id, input: `{"cmd":"${prompt}"}` });
  const rows = [
    row("session_meta", { id: thread(1), cwd: "/Users/a", originator: "codex-tui", model_provider: "trae" }),
    // 回合开始前的注入不能另起一个回合。
    row("response_item", injected),
    event("task_started", { turn_id: "t1" }),
    row("turn_context", { turn_id: "t1", model: "gpt-5-codex" }),
    row("response_item", injected),
    event("user_message", { message: prompt }),
    row("history_mutation", {
      operation: "append",
      items: [
        // 整行很长，而且以推理开头，也不能跳过。
        { type: "reasoning", encrypted_content: "x".repeat(2000) },
        injected,
        call("c1"),
        { type: "custom_tool_call_output", call_id: "c1", output: [{ type: "input_text", text: prompt }] },
        { type: "function_call", name: "exec_command", call_id: "c2", arguments: '{"cmd":"ls"}' },
      ],
    }),
    // 同一次调用在两种记录里各出现一次。
    row("response_item", { type: "function_call", name: "exec_command", call_id: "c2", arguments: '{"cmd":"ls"}' }),
    row("token_usage_record", { response_id: "r1", usage: spent(100) }),
    event("task_complete", { turn_id: "t1" }, 1000),
    // 只有注入、没有机主消息的回合照常记用量。
    event("task_started", { turn_id: "t2" }, 2000),
    row("turn_context", { turn_id: "t2", model: "gpt-5-codex" }, 2000),
    row("response_item", injected, 2000),
    row("token_usage_record", { response_id: "r2", usage: spent(10) }, 2000),
    event("task_complete", { turn_id: "t2" }, 3000),
    // 0.201.4 起改用 item_completed 记机主的消息。
    event("task_started", { turn_id: "t3" }, 4000),
    event(
      "item_completed",
      { item: { id: "i", type: "UserMessage", content: [{ type: "text", text: prompt }] } },
      4000,
    ),
    event("task_complete", { turn_id: "t3" }, 5000),
  ];
  log(h, ".trae/cli/sessions/2026/09/12/" + rollout(1), rows);
  // 归档副本、附件目录里的同名文件。
  log(h, ".trae/cli/archived_sessions/" + rollout(1), rows);
  log(h, ".trae/cli/sessions/2026/09/12/rollout-blobs/" + rollout(9), [
    row("session_meta", { id: thread(9) }),
    row("turn_context", { turn_id: "t9" }),
    row("token_usage_record", { response_id: "r9", usage: spent(1000) }),
  ]);
  const f = await run(h);
  const a = agent(f, "trae");
  assert.deepEqual([a.sessions, a.userMessages, a.toolCalls, a.completedTurns, a.records], [1, 2, 2, 2, 2]);
  assert.deepEqual(parts(a.daily[0]), [55, 55, 0, 11, 0, 121]);
  assert.equal(a.daily[0].model, "gpt-5-codex");
  assert.equal(f.annual.clients[0].name, "trae");
  assert.equal(agentSummary(f)[0].name, "Trae CLI");
  // Codex 专属的统计不能混进 Trae CLI 的回合。
  assert.equal(agent(f, "codex"), undefined);
  assert.equal(f.overview.codex.completed, 0);
  noLeak(f);
});

test("Trae CLI 续写文件归到原会话，累计用量不重复算，子助手的消息不算机主发的", async (t) => {
  const h = temp(t),
    dir = ".trae/cli/sessions/2026/09/12/";
  const turn = (id, at, total, last) => [
    event("task_started", { turn_id: id }, at),
    row("turn_context", { turn_id: id, model: "gpt-5" }, at),
    event("user_message", { message: prompt }, at),
    event("token_count", { info: { total_token_usage: spent(total), last_token_usage: spent(last) } }, at + 1),
    event("task_complete", { turn_id: id }, at + 2),
  ];
  log(h, dir + rollout(1), [
    row("session_meta", { id: thread(1) }),
    ...turn("t1", 0, 100, 100),
    ...turn("t2", 10, 300, 200),
  ]);
  log(h, dir + rollout(1, "_" + thread(7)), [
    row("session_meta", { id: thread(7), session_id: thread(1) }, 20),
    ...turn("t3", 20, 340, 40),
    ...turn("t4", 30, 440, 100),
  ]);
  log(h, dir + rollout(2), [
    row("session_meta", { id: thread(2), source: { subagent: { thread_spawn: { parent_thread_id: thread(1) } } } }),
    ...turn("t5", 5, 20, 20),
  ]);
  // Codex 那边有同名会话，两边各记各的。
  log(h, ".codex/sessions/2026/09/12/" + rollout(1), raw(thread(1)));
  const f = await run(h);
  const a = agent(f, "trae");
  assert.deepEqual([a.sessions, a.userMessages, a.completedTurns], [2, 4, 4]);
  // 续写文件的首份累计值只当基准。100 + 200 + 100，加上子助手的 20。
  assert.equal(a.tokens, 462);
  assert.equal(agent(f, "codex").tokens, 110);
  assert.equal(f.overview.codex.completed, 1);
  noLeak(f);
});

test("Trae CLI 单独选用时也走缓存，结果和直接读一致", async (t) => {
  const h = temp(t),
    cache = join(h, "cache.sqlite");
  log(h, ".trae/cli/sessions/2026/09/12/" + rollout(1), raw(thread(1)));
  log(h, ".codex/sessions/2026/09/12/" + rollout(2), raw(thread(2), "t", prompt, "r2"));
  const plain = await run(h, { sources: ["trae"] });
  const notes = [];
  for (const progress of [undefined, (s) => notes.push(s)]) {
    const f = await run(h, { sources: ["trae"], cache, progress });
    assert.deepEqual(f.agents, plain.agents);
  }
  assert.equal(notes.at(-1), "复用 1 份文件摘要");
  assert.deepEqual(
    plain.agents.map((a) => [a.source, a.tokens]),
    [["trae", 110]],
  );
  assert.ok(!readFileSync(cache).includes(prompt));
});

test("T3 只补缺失会话，归档、跨路径、Claude 消息 ID、Codex 响应 ID 嵌套去重", async (t) => {
  const h = temp(t);
  log(h, ".codex/archived_sessions/rollout-old.jsonl", raw("one", "a", prompt, "r1"));
  log(h, ".claude/projects/p/still.jsonl", [
    {
      type: "assistant",
      timestamp: date,
      sessionId: "x",
      message: { id: "message", model: "gpt-5", usage: { input_tokens: 6, output_tokens: 2 } },
    },
  ]);
  const e = (p, ...ids) => ({ p, r: ids.map((id) => [stamp, 0, 0, 5, 3, 1, 4, 2, id]) });
  json(h, ".t3/userdata/usage-scan-cache-v2.json", {
    models: ["gpt-5"],
    files: { "old.jsonl": e("codex", "ancient") },
  });
  json(h, ".t3/userdata/usage-scan-cache-v11.json", {
    models: ["gpt-5"],
    files: {
      "C:\\private\\rollout-old.jsonl": e("codex", "untagged"),
      "/gone/rollout-f.jsonl": e("codex", "r1", "r2", "r2"),
      "/gone/c.jsonl": e("claude", "message:req1", "missing:req2", "missing:req3"),
      "/other/data.jsonl": e("unknown", "x"),
    },
  });
  const f = await run(h);
  assert.deepEqual([agent(f, "codex").tokens, agent(f, "claude").tokens], [123, 21]);
  assert.equal(f.annual.records, 4);
  assert.equal(coverage(f, "t3").rows, 2);
  assert.equal(agent(f, "codex").recoveredRecords, 1);
  assert.equal(agent(f, "claude").recoveredRecords, 1);
  noLeak(f);
  const original = await run(h, { sources: ["codex", "claude"] });
  assert.equal(original.annual.tokens, 118);
  assert.equal(original.coverage.length, 2);
});

test("按客户端选账，代理和原生镜像只保留一份，费用、日期和主账细目一致", async (t) => {
  const h = temp(t);
  const record = {
    type: "assistant",
    timestamp: date,
    model: "qwen3-coder",
    usageMetadata: { promptTokenCount: 17, candidatesTokenCount: 3 },
  };
  log(h, ".qwen/projects/p/chats/a.jsonl", [record]);
  log(h, ".codex/sessions/rollout-x.jsonl", raw());
  sqlite(h, ".cc-switch/cc-switch.db", (db) => {
    db.exec(
      "CREATE TABLE usage_daily_rollups(date,app_type,request_count,model,input_tokens,output_tokens,total_cost_usd);" +
        "INSERT INTO usage_daily_rollups VALUES('2026-09-13','codex',2,'gpt-5',70,30,'2.30'),('2026-09-11','claude',3,'claude-sonnet-4',22,12,'0.28')",
    );
  });
  const f = await run(h);
  assert.equal(f.annual.ledger, "combined");
  assert.deepEqual(f.annual.clientLedgers, { codex: "cc-switch", claude: "cc-switch", qwen: "native" });
  assert.deepEqual(
    [f.annual.estimatedCents, f.annual.quotedTokens, f.annual.tokens, f.annual.records, f.annual.days],
    [258, 134, 154, 6, 2],
  );
  assert.equal(
    f.yearbook.daily.reduce((v, r) => v + r.tokens, 0),
    154,
  );
  assert.equal((await run(h, { ledger: "cc-switch" })).annual.tokens, 134);
  assert.equal((await run(h, { ledger: "native" })).annual.tokens, 130);
  const rendered = display(compose(f, autoDraft(f)));
  assert.equal(rendered.receipt.tokens, 154);
  assert.ok(!JSON.stringify(rendered).includes("clientLedgers"));
  assert.ok(!JSON.stringify(rendered).includes("userHours"));
  assert.ok(!agentSummary(f).some((a) => a.activity || a.daily || a.userHours));
});

test("CC Switch 里有认不出的客户端时照常按客户端选账，它的用量也计入", async (t) => {
  const h = temp(t);
  log(h, ".codex/sessions/rollout-x.jsonl", raw());
  sqlite(h, ".cc-switch/cc-switch.db", (db) =>
    db.exec(
      "CREATE TABLE usage_daily_rollups(date,app_type,request_count,model,input_tokens,output_tokens,total_cost_usd);" +
        "INSERT INTO usage_daily_rollups VALUES('2026-09-11','claude',3,'claude-sonnet-4',22,12,'0.28'),('2026-09-12','MY_TOOL',1,'gpt-5',5,1,'0.01')",
    ),
  );
  const f = await run(h);
  assert.equal(f.annual.ledger, "combined");
  assert.deepEqual(f.annual.clientLedgers, { claude: "cc-switch", codex: "native" });
  assert.deepEqual([f.annual.tokens, f.annual.records], [34 + 6 + 110, 5]);
  assert.ok(!JSON.stringify(f).includes("MY_TOOL"));
  assert.doesNotThrow(() => compose(f, autoDraft(f)));
});

test("CLI 目录隔离、来源白名单、截止时刻、CSV 和旧无日志目录", async (t) => {
  const h = temp(t),
    query = (...args) =>
      execFileSync(process.execPath, ["dist/cli.js", ...args], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
        env: { ...process.env, GROK_HOME: join(h, ".outside") },
      });
  const csv = file(
    h,
    "downloads/account.csv",
    "Date,Model,Total Tokens,Cost\n" + date + "," + prompt + ",40,$0.20\n2027-01-01T00:00:00Z,gpt-5,13,1\n",
  );
  const args = [
    "--home",
    h,
    "--year",
    "2026",
    "--tz",
    "Asia/Shanghai",
    "--until",
    "2026-09-12T18:02:04Z",
    "--dir",
    join(h, "test"),
  ];
  log(h, ".outside/sessions/p/s/updates.jsonl", [
    { timestamp: stamp, params: { update: { sessionUpdate: "turn_completed", usage: { inputTokens: 200 } } } },
  ]);
  query("collect", ...args, "--cursor-csv", csv, "--sources", "cursor,grok");
  const f = JSON.parse(query("inspect", ...args));
  assert.equal(f.annual.tokens, 40);
  assert.equal(f.agents[0].source, "cursor");
  assert.equal(f.agents.length, 1);
  noLeak(f);
  assert.ok(!JSON.stringify(f).includes("downloads"));
  const help = query("--help");
  assert.ok(sources.every((id) => help.includes(id)));
  assert.equal(statSync(join(h, "test", "facts.json")).mode & 0o077, 0);
  assert.throws(() => query("collect", ...args, "--sources", "codex", "--cursor-csv", csv), /--sources/);
});

test("跨年累计 token_count 先取基准，重复快照不计，工具输入和总量冲突各自处理", async (t) => {
  const h = temp(t);
  const tick = (at, n) => ({
    timestamp: at,
    type: "event_msg",
    payload: {
      type: "token_count",
      info: {
        total_token_usage: {
          input_tokens: n,
          cached_input_tokens: n - 3,
          output_tokens: 3,
          total_tokens: n + 3,
        },
      },
    },
  });
  log(h, ".factory/sessions/old.jsonl", [
    tick("2025-12-20T15:00:00Z", 23),
    tick(date, 30),
    tick(date, 30),
    tick(stamp + 1, 40),
  ]);
  json(h, ".gemini/tmp/p/chats/session-v.json", {
    messages: [
      {
        id: "x",
        type: "gemini",
        timestamp: date,
        tokens: { input: 10, cached: 6, thoughts: 1, tool: 5, output: 3, total: 19 },
      },
      { id: "y", type: "gemini", timestamp: date, tokens: { input: 10, cached: 6, output: 3, total: 110 } },
    ],
  });
  const f = await run(h, { until: stamp + 1 });
  assert.deepEqual(parts(f.annual), [9, 13, 0, 4, 110, 136]);
  assert.equal(coverage(f, "gemini").issues.unsplitUsage, 1);
  assert.equal(agent(f, "droid").records, 1);
});
