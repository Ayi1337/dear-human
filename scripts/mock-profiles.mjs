import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { mockHome } from "./mock-home.mjs";

const weekends = { days: 72, weekends: true },
  terminal = { days: 48, commands: 34 },
  illustrator = { days: 41, images: 6 };
export const profiles = [
  ["周末副业", ["weekend"], { ...weekends, helpers: 4 }],
  ["多次带队", ["foreman"], { days: 56, helpers: 112, roots: 28, nested: true }],
  ["长上下文反复读入", ["deck"], { days: 63, cache: 98, volume: 85000 }],
  ["模型轮换试用", ["curator"], { days: 110, mix: true, helpers: 5 }],
  ["一段很短的 Cursor 对话", ["mini"], { quiet: true }],
  ["大量执行终端命令", ["terminal"], terminal],
  ["经常隔着午夜接着聊", ["stargazer", "lunar"], { days: 33, hours: [23, 0], cross: true }],
  ["持续批量生图", ["artist"], { ...illustrator, helpers: 4 }],
  ["凌晨在两个客户端之间来回切", ["dispatcher", "lunar"], { days: 47, dual: true, hours: [1, 2, 3, 0], helpers: 6 }],
  ["失败后改文件再跑通", ["collector"], { days: 46, retry: true, helpers: 4 }],
  ["有完整标价的高用量账本", ["accountant"], { days: 57, ledger: true }],
  ["零散小需求", ["grower"], { days: 9, commands: 1 }],
  ["经常用极短文字派单", ["courier"], { days: 44, tiny: true, commands: 3 }],
  ["Claude 多次压缩上下文", ["packer"], { days: 52, claude: true }],
  ["凌晨独自开工", ["lunar"], { days: 57, hours: [0, 1, 2, 3, 4], helpers: 4 }],
  ["固定时刻出现在对话框", ["clockmaker"], { days: 56, hours: [9], fixed: true }],
  ["极短指令带出长工具链", ["director", "terminal"], { days: 40, tiny: true, commands: 42, helpers: 6 }],
  ["连续打卡", ["stamp"], { days: 170, streak: true }],
  ["经常撞到周额度满格", ["keeper"], { days: 60, quota: true, helpers: 4 }],
  ["反复修改再看图", ["encore"], { days: 44, cycles: 6, helpers: 4 }],
  ["周末副业，无助手对照", ["weekend"], weekends],
  ["持续批量生图，仅有一次集中派发", ["artist", "foreman"], { ...illustrator, helpers: 34 }],
  ["大量执行终端命令，少量委派", ["terminal"], { ...terminal, helpers: 4 }],
  ["连续打卡，零星带助手", ["stamp"], { days: 170, streak: true, helpers: 12, roots: 4 }],
].map(([label, expected, config], i) => ({ id: "P" + String(i + 1).padStart(2, "0"), label, expected, config }));

const day = 86400000;
const models = [
  "gpt-5-mini",
  "gpt-5",
  "gpt-5.1-codex",
  "gpt-5.2",
  "gpt-5.3-codex",
  "gpt-5.4",
  "gpt-5.5",
  "gpt-5.6-sol",
];
const stamp = (t) => new Date(t).toISOString();
export function makeProfile(home, p) {
  if (p.quiet) return mockHome(home, "quiet");
  mkdirSync(home, { mode: 0o700 });
  function file(name) {
    const path = join(home, name);
    mkdirSync(join(path, ".."), { recursive: true, mode: 0o700 });
    return path;
  }
  const save = (name, rows) =>
    writeFileSync(file(name), rows.map((r) => JSON.stringify(r)).join("\n") + "\n", { flag: "wx", mode: 0o600 });
  const row = (t, type, payload) => ({ timestamp: stamp(t), type, payload });
  const e = (t, type, x) => row(t, "event_msg", { type, ...x });
  const dates = Array.from({ length: 360 }, (_, i) => Date.UTC(2026, 0, i + 1)).filter(
    (t) => !p.weekends || [0, 6].includes(new Date(t).getUTCDay()),
  );
  const cc = [],
    history = [];
  function claude(i, t) {
    const sessionId = "c" + i;
    history.push({ timestamp: t, sessionId, display: "SYNTHETIC_PRIVATE" });
    cc.push({ type: "user", timestamp: t, sessionId, message: { content: "SYNTHETIC_PRIVATE" } });
    cc.push({
      type: "assistant",
      timestamp: t + 1000,
      sessionId,
      message: {
        id: "msg" + i,
        model: "claude-sonnet-4",
        usage: { input_tokens: 1633 + i, cache_read_input_tokens: 122, output_tokens: 184 },
        content: [],
      },
    });
    if (p.claude)
      cc.push({
        type: "system",
        subtype: "compact_boundary",
        sessionId,
        timestamp: t + 2000,
        compactMetadata: { trigger: i % 4 ? "auto" : "manual", preTokens: 121000 + i, postTokens: 7300 },
      });
  }
  const hours = p.hours ?? [9, 11, 13, 14, 15, 16, 19, 20, 22];
  let db, put;
  if (p.ledger) {
    db = new DatabaseSync(file(".cc-switch/cc-switch.db"));
    db.exec(
      "CREATE TABLE proxy_request_logs(request_id,created_at,app_type,model,input_tokens,cache_read_tokens,output_tokens,total_cost_usd,input_token_semantics,status_code,provider_id,data_source); BEGIN",
    );
    put = db.prepare(
      "INSERT INTO proxy_request_logs VALUES (?,?,'codex','gpt-5',?,0,2800,?,2,200,'_session','session_log')",
    );
  }
  for (let i = 0; i < p.days; i++) {
    const date = dates[p.streak ? i : Math.floor((i * dates.length) / p.days)];
    const minute = p.fixed ? 12 : p.cross ? 55 : (i * 17 + 7) % 48;
    const start = date + ((hours[i % hours.length] - 8) * 60 + minute) * 60000;
    if (p.ledger) {
      for (let n = 0; n < 60; n++) put.run(i + "-" + n, start + n * 1000, 71000 + i, (0.32 + (i % 7) / 10).toFixed(2));
      continue;
    }
    if (p.claude) {
      claude(i, start);
      continue;
    }
    if (p.dual) claude(i, start + 100000);
    const id = "s" + i,
      rows = [row(start - 1000, "session_meta", { id, source: "cli" })];
    function turn(t, suffix) {
      const tid = "turn" + i + "-" + suffix;
      const model = p.mix ? models[i % models.length] : "gpt-5";
      rows.push(
        e(t, "task_started", { turn_id: tid, started_at: t / 1000 }),
        row(t, "turn_context", { turn_id: tid, model }),
      );
      let seq = 0;
      const item = (type, attrs = {}) =>
        rows.push(
          e(t + seq * 100, "item_completed", { item: { type, id: tid + "-i" + ++seq, status: "completed", ...attrs } }),
        );
      item("UserMessage", {
        content: [
          {
            type: "text",
            text: p.tiny ? ["看一下", "调一下", "帮忙检查", "整理下"][i % 4] : "请检查界面间距和布局是否符合设计稿",
          },
        ],
      });
      const run = (name, fail = false) =>
        item("CommandExecution", {
          command: name,
          cwd: "/SYNTHETIC_PRIVATE",
          status: fail ? "failed" : "completed",
          exit_code: fail ? 1 : 0,
        });
      const edit = () => item("FileChange", { changes: { "file.ts": { kind: "edit" } } });
      for (let k = 0; k < (p.commands ?? 2) + (i % 3); k++) run("check-" + k);
      if (p.retry && i % 4 !== 3) {
        run("build", true);
        edit();
        run("build");
      }
      for (let k = 0; k < (p.cycles ?? 0); k++) {
        edit();
        item("ImageView", { path: "/SYNTHETIC_PRIVATE/canvas.png" });
      }
      for (let k = 0; k < (p.images ?? 0); k++) item("ImageGeneration");
      if (p.quota)
        rows.push(
          e(t + 5000, "token_count", {
            rate_limits: {
              limit_id: "codex",
              plan_type: "example",
              secondary: { window_minutes: 10080, used_percent: i % 2 ? 100 : 87, resets_at: t / 1000 + 1000 },
            },
          }),
        );
      const input = p.volume ?? 1100 + i * 3,
        output = 231 + i;
      rows.push(
        row(t + 21000, "token_usage_record", {
          thread_id: id,
          turn_id: tid,
          response_id: "a-" + tid,
          model,
          usage: {
            input_tokens: input,
            cached_input_tokens: Math.round((input * (p.cache ?? 12)) / 100),
            output_tokens: output,
            total_tokens: input + output,
          },
        }),
      );
      rows.push(e(t + 48000, "task_complete", { turn_id: tid, duration_ms: 48000, completed_at: t / 1000 + 48 }));
    }
    turn(start, 0);
    if (p.cross) turn(start + 10 * 60000, 1);
    if (p.dual) turn(start + 3 * 60000, 1);
    save(".codex/sessions/rollout-" + id + ".jsonl", rows);
    const roots = p.roots ?? 1;
    if (i >= roots) continue;
    for (let k = i; k < (p.helpers ?? 0); k += roots) {
      const child = "a" + k,
        spawn = start + 3000 + k,
        turn_id = "at" + k;
      const parent = p.nested && k >= roots && Math.floor(k / roots) === 3 ? "a" + i : id;
      save(".codex/sessions/rollout-" + child + ".jsonl", [
        row(spawn, "session_meta", { id: child, source: { subagent: { thread_spawn: { parent_thread_id: parent } } } }),
        e(spawn, "task_started", { turn_id, started_at: spawn / 1000, root_turn_id: "turn" + i + "-0" }),
        e(spawn + 20000, "task_complete", { turn_id, completed_at: spawn / 1000 + 20, duration_ms: 20000 }),
      ]);
    }
  }
  if (db) {
    db.exec("COMMIT");
    db.close();
  }
  if (cc.length) {
    save(".claude/projects/mock/thread.jsonl", cc);
    save(".claude/history.jsonl", history);
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  if (!process.argv[2]) throw Error("请指定新目录");
  const out = resolve(process.argv[2]);
  mkdirSync(out, { mode: 0o700 });
  writeFileSync(join(out, "gold.json"), JSON.stringify(profiles, null, 2), { flag: "wx", mode: 0o600 });
  for (const p of profiles) makeProfile(join(out, p.id), p.config);
}
