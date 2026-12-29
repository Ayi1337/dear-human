import { hash, text, uint, type Row, type Stats } from "./io.js";
import { clientName, clientIds } from "./agents/catalog.js";
import { Ledger, modelKey } from "./ledger.js";

export const switchColumns = [
  "app_type",
  "model",
  "input_tokens",
  "output_tokens",
  "cache_read_tokens",
  "cache_creation_tokens",
  "input_token_semantics",
  "total_cost_usd",
];
const clients = new Set([...clientIds.map(clientName), "mcode"]);
const imported = new Set(["session_log", "codex_session", "gemini_session", "opencode_session"]);
const inclusive = new Set(["codex", "gemini", "grokbuild"]);

type RecordRow = Parameters<Ledger["add"]>[0] & { records: number };
type Block = { rows: RecordRow[]; count: number };
type ProxyRow = { time: number; model?: string; request?: string; write: number; legacy: boolean };
type Detail = { entry: RecordRow; time: number; key: string; source: string };
type Pair = { history: Block; detail: Block };
const empty = (): Block => ({ rows: [], count: 0 });

export class SwitchLedger {
  private proxies = new Map<string, ProxyRow[]>();
  private imports: Detail[] = [];
  private groups = new Map<string, Pair>();
  private ids = new Set<string>();
  constructor(private stats: Stats) {}
  private append(entry: RecordRow, archive: boolean) {
    const id = entry.day + "." + entry.client;
    const group = this.groups.get(id) ?? { history: empty(), detail: empty() };
    const block = archive ? group.history : group.detail;
    block.rows.push(entry);
    block.count += entry.records;
    this.groups.set(id, group);
  }
  add(r: Row, day: string, time?: number) {
    const raw = text(r.app_type).toLowerCase();
    const app = raw === "grok" ? "grokbuild" : raw === "deepseek" ? "dsh" : raw;
    const input = uint(r.input_tokens),
      output = uint(r.output_tokens),
      read = uint(r.cache_read_tokens),
      write = uint(r.cache_creation_tokens);
    const records = time == null ? uint(r.request_count) : 1;
    if (!app || !records || !(input + output + read + write)) return;
    const mode = r.input_token_semantics ?? 0;
    if (![0, 1, 2].includes(mode)) return this.stats.issue("unknownTokenSemantics");
    const merged = inclusive.has(app) && mode !== 2;
    const subtract = merged ? read + (mode === 1 ? write : 0) : 0;
    if (input < subtract) return this.stats.issue("invalidCacheSplit");
    const model = modelKey(r.model);
    const entry = {
      day,
      client: clients.has(app) ? app : "@" + hash(app),
      model,
      records,
      fresh: input - subtract,
      output,
      read,
      write,
      usd: r.total_cost_usd,
      time,
    };
    if (time == null) return this.append(entry, true);
    const id = text(r.request_id);
    if (!id) return this.stats.issue("missingRequestId");
    if (this.ids.has(id)) return;
    this.ids.add(id);
    const source = text(r.data_source) || "proxy";
    const key = [entry.client, input, output, read].join(".");
    if (imported.has(source)) {
      this.imports.push({ entry, time, key, source });
      return;
    }
    if (source === "proxy" && r.status_code >= 200 && r.status_code < 300) {
      const list = this.proxies.get(key) ?? [];
      list.push({ time, model, request: modelKey(r.request_model), write, legacy: !mode });
      this.proxies.set(key, list);
    }
    this.append(entry, false);
  }
  finish(ledger: Ledger) {
    // 明细中的代理和会话镜像按同客户端、模型、用量、时间窗去重。
    for (const { entry: e, time, key, source } of this.imports) {
      const codex = source === "codex_session";
      const mirror = this.proxies
        .get(key)
        ?.some(
          (p) =>
            Math.abs(p.time - time) <= 600000 &&
            (!p.model || !e.model || p.model === e.model || (codex && p.request === e.model)) &&
            (p.write === e.write || (!e.write && source !== "session_log") || (!p.write && p.legacy && codex)),
        );
      if (!mirror) this.append(e, false);
    }
    for (const { history, detail } of this.groups.values()) {
      if (history.count && detail.count) this.stats.issue("overlappingLedgerDays");
      const main = history.count > detail.count ? history : detail;
      for (const row of main.rows) ledger.add(row);
    }
  }
}
