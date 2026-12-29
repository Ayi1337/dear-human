import { basename } from "node:path";
import { text, type Row } from "../io.js";
import { object, rows } from "./base.js";

// 续写的会话会另起一份文件，名字是 rollout-时间-会话_首个回合.jsonl。
const rollout = /^rollout-.+-([\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})(_[\da-f-]{36})?\.jsonl/i;

// Trae CLI 2.0 是 Codex 的分支。把不一样的记录改写成 Codex 的样子，后面就能共用一套解析。
export function traeRows(path: string) {
  const [, thread, resumed] = basename(path).match(rollout) ?? [];
  const calls = new Set<string>();
  function item(r: Row, x: Row): Row[] {
    // 运行时注入的内容也记成 user 消息。机主发的另有 user_message 或 UserMessage 事件。
    if (x.role === "user") return [];
    let p = x;
    if (x.type === "custom_tool_call" && x.name === "exec")
      p = { ...x, type: "function_call", name: "exec_command", arguments: { cmd: text(x.input) } };
    if (p.type === "function_call" && p.call_id) {
      if (calls.has(p.call_id)) return [];
      calls.add(p.call_id);
    }
    return [{ ...r, type: "response_item", payload: p }];
  }
  return (r: Row): Row[] => {
    const p = object(r.payload) ? r.payload : {};
    if (r.type === "history_mutation") return rows(p.items).flatMap((x) => item(r, x));
    if (r.type === "response_item") return item(r, p);
    // 续写文件的累计用量从上一份接着数，按分叉处理，首份只当基准。
    if (r.type === "session_meta")
      return [{ ...r, payload: { ...p, id: thread ?? p.id, forked_from_id: p.forked_from_id ?? resumed } }];
    return [r];
  };
}
