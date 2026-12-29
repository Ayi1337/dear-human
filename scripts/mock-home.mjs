import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";

export function mockHome(root, profile = "year") {
  if (!["year", "quiet"].includes(profile)) throw new Error("可选 year 或 quiet");
  mkdirSync(dirname(root), { recursive: true, mode: 0o700 });
  mkdirSync(root, { mode: 0o700 });
  const file = (name) => {
    const p = join(root, name);
    mkdirSync(dirname(p), { recursive: true, mode: 0o700 });
    return p;
  };
  const log = (name, rows) =>
    writeFileSync(file(name), rows.map((r) => JSON.stringify(r)).join("\n") + "\n", { mode: 0o600, flag: "wx" });
  const at = (m, d, h = 2, min = 13) => Date.UTC(2026, m - 1, d, h - 8, min);
  const marker = "SYNTHETIC_PRIVATE_LANTERN";
  if (profile === "quiet") {
    log(".cursor/projects/mock/agent-transcripts/short/short.jsonl", [
      { role: "user", timestamp: at(7, 2), message: { content: marker } },
      { role: "assistant", timestamp: at(7, 2) + 12000, message: { content: [{ type: "tool_use", name: marker }] } },
      { role: "user", timestamp: at(8, 30), message: { content: marker } },
    ]);
    return;
  }
  const ledger = new DatabaseSync(file(".cc-switch/cc-switch.db"));
  ledger.exec(
    "CREATE TABLE proxy_request_logs(request_id,created_at,app_type,model,input_tokens,cache_read_tokens,output_tokens,total_cost_usd,input_token_semantics,status_code,provider_id,data_source);BEGIN",
  );
  const put = ledger.prepare("INSERT INTO proxy_request_logs VALUES (?,?,?,?,?,?,?,?,2,200,'_session','session_log')");
  let serial = 0;
  function record(client, time, model, fresh, read, out, cents) {
    put.run("r" + ++serial, time, client, model, fresh, read, out, (cents / 100).toFixed(2));
  }
  const claude = [],
    history = [],
    grok = [],
    events = [];
  for (let m = 1; m <= 12; m++) {
    const model = ["gpt-5-mini", "gpt-5", "gpt-5.1-codex", "gpt-5.2", "gpt-5.3-codex", "gpt-5.4"][(m - 1) % 6];
    const session = "s" + m,
      thread = [];
    const msg = (t, type, payload) => thread.push({ timestamp: new Date(t).toISOString(), type, payload });
    const event = (t, type, rest) => msg(t, "event_msg", { type, ...rest });
    msg(at(m, 1, 0), "session_meta", { source: "cli", id: session, cwd: "/work/" + marker });
    for (let d = 1; d <= 28; d++) {
      const weekend = [0, 6].includes(new Date(Date.UTC(2026, m - 1, d)).getUTCDay());
      if (!weekend && d % 5 !== 0 && !(m === 8 && d <= 14)) continue;
      const t = at(m, d, weekend ? 2 : 21, (d * 7 + m) % 60);
      const peek = m === 8 && d === 8,
        gallery = m === 10 && d === 10,
        repair = m === 9 && d === 20;
      const phrase = peek
        ? "帮忙看一下边框"
        : gallery
          ? "做几版不同配色"
          : repair
            ? "只是把全部按钮改一下"
            : ["继续", "确认按钮再左移一点", "谢谢", "看一下", "简单调整间距", "再试一次", "把灯点亮"][d % 7];
      const turn = "t" + d;
      event(t, "task_started", { turn_id: turn, started_at: t / 1000 });
      msg(t, "turn_context", { turn_id: turn, model });
      const item = (n, type, x) =>
        event(t + n * 1000, "item_completed", { item: { type, id: "i" + n, status: "completed", ...x } });
      item(0, "UserMessage", { content: [{ type: "text", text: phrase }] });
      const commands = peek ? 86 : gallery ? 3 : phrase === "谢谢" ? 0 : ((m + d) % 9) + 1;
      for (let n = 1; n <= commands; n++)
        item(n, "CommandExecution", { command: marker + " " + n, cwd: "/work/" + marker });
      if (repair)
        item(12, "FileChange", {
          changes: Object.fromEntries(Array.from({ length: 23 }, (_, i) => [marker + i, { kind: "edit" }])),
        });
      const drawings = gallery ? 24 : d === 15 ? 2 : 0;
      for (let i = 0; i < drawings; i++) item(15 + i, "ImageGeneration", {});
      for (let n = 0; n < (peek ? 28 : gallery ? 18 : 1 + ((m * d) % 7)); n++) {
        const when = t + 3000 + 3600 * n,
          read = peek ? 150000 : 7000 + 3000 * n,
          fresh = 2000 + 83 * d,
          out = 675 + 17 * m;
        const usage = {
          input_tokens: fresh + read,
          cached_input_tokens: read,
          output_tokens: out,
          total_tokens: fresh + read + out,
        };
        const row = { thread_id: session, turn_id: turn, response_id: session + "-" + turn + "-" + n, model, usage };
        msg(when, "token_usage_record", row);
        if (peek && n === 0) msg(when, "token_usage_record", row);
        record("codex", when, model, fresh, read, out, 3 + n);
      }
      const duration = peek ? 172 : gallery ? 310 : 50;
      event(t + duration * 1000, "task_complete", {
        turn_id: turn,
        duration_ms: duration * 1000,
        completed_at: t / 1000 + duration,
      });
    }
    log(
      ".codex/sessions/rollout-" + session + ".jsonl",
      thread.sort((a, b) => a.timestamp.localeCompare(b.timestamp)),
    );
    for (let d = 3; d <= 25; d += 4) {
      const time = at(m, d, 23, 41),
        sessionId = "c" + m;
      const model = d === 3 ? "claude-sonnet-4" : "deepseek-v3";
      history.push({ timestamp: time, sessionId, display: marker });
      claude.push({ type: "user", timestamp: time, sessionId, message: { content: marker } });
      for (let n = 0; n < 3; n++) {
        const id = [m, d, n].join("-"),
          timestamp = time + 6000 + n * 4000;
        const usage = { input_tokens: 912, cache_read_input_tokens: 2300, output_tokens: 170 };
        claude.push({
          type: "assistant",
          timestamp,
          sessionId,
          message: {
            id,
            model,
            usage,
            content: [{ type: "tool_use", id: "act" + id, name: "Read", input: { file_path: marker } }],
          },
        });
        record("claude", timestamp, model, 912, 2300, 170, 1);
      }
    }
    const dt = at(m, 18, 0, 30),
      calls = m + 4;
    events.push({ ts: dt, type: "turn_started", turn_number: m, model_id: "grok-4" });
    for (let j = 0; j < calls + 1; j++)
      events.push({ ts: dt + 1000 * j, type: "tool_started", tool_call_id: m + "-" + j, tool_name: marker });
    grok.push({
      timestamp: dt + 50000,
      params: {
        update: {
          sessionUpdate: "turn_completed",
          prompt_id: "p" + m,
          usage: {
            modelCalls: calls,
            inputTokens: 26000,
            cachedReadTokens: 21000,
            outputTokens: 540,
            totalTokens: 26540,
            costUsdTicks: 3e9,
            modelUsage: { "grok-4": {} },
          },
        },
      },
    });
    record("grokbuild", dt + 50000, "grok-4", 5000, 21000, 540, 30);
    const time = at(m, 20, 11, 30);
    log(".gemini/antigravity-cli/brain/mock-" + m + "/.system_generated/logs/transcript.jsonl", [
      { type: "USER_INPUT", step_index: 0, created_at: time, content: marker },
      {
        type: "PLANNER_RESPONSE",
        step_index: 1,
        created_at: time + 6000,
        status: "DONE",
        input_tokens: 1673,
        cache_read_tokens: 2560,
        output_tokens: 340,
        model: "gemini-3-pro",
        tool_calls: [{ name: "generate_image", args: { prompt: marker } }],
      },
    ]);
    record("agy", time + 6000, "gemini-3-pro", 1673, 2560, 340, 5);
  }
  log(".claude/projects/mock/thread.jsonl", claude);
  log(".claude/history.jsonl", history);
  log(".grok/sessions/ws/board/updates.jsonl", grok);
  log(".grok/sessions/ws/board/events.jsonl", events);
  ledger.exec("COMMIT");
  ledger.close();
  const db = new DatabaseSync(file(".cursor/ai-tracking/ai-code-tracking.db"));
  db.exec("CREATE TABLE scored_commits(commitHash,commitDate,tabLinesAdded,composerLinesAdded,commitMessage)");
  const insert = db.prepare("INSERT INTO scored_commits VALUES (?,?,?,?,?)");
  for (const m of [3, 6, 9, 12]) insert.run("hash" + m, new Date(at(m, 8)).toISOString(), m + 3, 0, marker);
  db.close();
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  if (!process.argv[2]) throw new Error("请指定一个尚不存在的目录作为模拟 HOME。");
  mockHome(resolve(process.argv[2]), process.argv[3]);
}
