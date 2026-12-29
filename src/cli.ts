#!/usr/bin/env node
import { homedir } from "node:os";
import { resolve, join } from "node:path";
import { spawn } from "node:child_process";
import { parseArgs } from "node:util";
import { chmodSync, existsSync, readFileSync, mkdtempSync } from "node:fs";
import { z } from "zod";
import { editorBrief, prepareDraft } from "./content/editor.js";
import { collect } from "./collect/index.js";
import { agentSummary, autoDraft, compose, display, verify, extras } from "./content/compose.js";
import { factsSchema, sources, ledgers, type Facts, type Paid } from "./types.js";
import { renderHtml, renderPng, renderPages, renderCalendar, renderBonus, shareable } from "./render.js";
import { appName, pkg, skillDir, version } from "./config.js";
import { jsonText, readJson, write, writeFiles, privateDir, installSkill } from "./files.js";

const help = `Dear Human — AI Wrapped
这台电脑的 AI 年报

  ${appName} [run]       统计本机日志，用内置文案直接生成年报
  ${appName} demo        用虚构数据生成示例，不读个人日志

让 AI 写稿
  ${appName} collect     统计本机日志，新建报告目录并返回选题
  ${appName} brief       重新列出已有报告的选题和候选称号，--all 展开全部
  ${appName} compose     检查 draft.json，通过后生成网页、称号卡和一页海报

查看和分享
  ${appName} export      导出图片，--page 支持页码、receipt、badge、calendar、extra-N、all
                         --page web 导出可以放到网上的网页 share.html
  ${appName} inspect     查看读到了哪些日志、覆盖哪些日期
  ${appName} skill       显示写稿指南，skill install 安装到本机

  --year 2026              目标自然年，默认当前年
  --open                   生成后用浏览器打开
  --sources codex,claude   只读指定来源，默认全部
                           ${sources.slice(0, 13).join(" ")}
                           ${sources.slice(13).join(" ")}
  --phrases                在本机统计预置短语，默认关，不导出原文
  --paid CNY:123.45        手填全年实付，显示在年度小票
  --dir 目录               报告目录，默认 ~/.${appName}/年份，collect 默认新建
  --tz Asia/Shanghai       IANA 时区，默认系统时区
  --until ISO时间          截止点，不包含该时刻，须有时区
  --home 目录              隔离的数据源根，忽略所有自定义客户端路径
  --cursor-csv 文件        导入个人 Cursor 用量 CSV
  --ledger 名称            年度用量账本，cc-switch、native、combined 或 magpie，默认按覆盖天数选择
  --no-cache               不复用或写入 Codex 文件摘要
  --draft 文件或 -         compose 使用的稿件，默认报告目录里的 draft.json，- 表示标准输入
  --page 页码或名称        第 1 页为封面。compose 默认导出第 2 页
  --hide-cost              导出 receipt 或 web 时隐去金额
  --target 目录            安装 Skill 的父目录，默认 ~/.codex/skills`;

const str = { type: "string" } as const,
  flag = { type: "boolean" } as const;
function open(file: string) {
  const [command, args] =
    process.platform === "darwin"
      ? (["open", [file]] as const)
      : process.platform === "win32"
        ? (["explorer.exe", [file]] as const)
        : (["xdg-open", [file]] as const);
  const proc = spawn(command, args, { detached: true, stdio: "ignore" });
  proc.on("error", () => console.error("请直接用浏览器打开输出的 HTML。"));
  proc.unref();
}
function positive(s: string, min: number, max: number) {
  const n = Number(s);
  if (!/^\d+$/.test(s) || !Number.isInteger(n) || n < min || n > max)
    throw new Error("参数需要 " + min + " 到 " + max + " 之间的整数。");
  return n;
}
function payment(s: string): Paid {
  const m = /^(CNY|USD|EUR|GBP|HKD|JPY):(\d{1,10})(?:\.(\d{1,2}))?$/.exec(s.toUpperCase());
  if (!m || (m[1] === "JPY" && m[3])) throw new Error("请按 CNY:123.45 的格式填写年度实付，日元只填整数。");
  return { currency: m[1] as Paid["currency"], cents: Number(m[2]) * 100 + Number((m[3] ?? "").padEnd(2, "0")) };
}
async function main() {
  const { values: v, positionals: pos } = parseArgs({
    allowPositionals: true,
    options: {
      help: { ...flag, short: "h" },
      version: { ...flag, short: "v" },
      year: str,
      dir: str,
      home: str,
      sources: str,
      "cursor-csv": str,
      ledger: str,
      paid: str,
      tz: str,
      until: str,
      phrases: flag,
      "no-cache": flag,
      "hide-cost": flag,
      all: flag,
      draft: str,
      open: flag,
      page: str,
      target: str,
    },
  });
  const cmd = pos[0] ?? "run";
  for (const [name, value] of Object.entries(v)) {
    if (typeof value === "string" && !value.trim()) throw new Error("--" + name + " 不能为空。");
  }
  if (v.draft && cmd !== "compose") throw new Error("--draft 只适用于 compose。");
  if (v["hide-cost"] && (cmd !== "export" || !["receipt", "web"].includes(v.page ?? "")))
    throw new Error("--hide-cost 用于 export --page receipt 或 export --page web。");
  if ((v.paid != null || v.ledger != null) && !["run", "collect"].includes(cmd))
    throw new Error("--paid 和 --ledger 只适用于 run 或 collect。");
  if (v.help || cmd === "help") {
    console.log(help);
    return;
  }
  if (v.version) {
    console.log(version);
    return;
  }
  if (v["cursor-csv"] && !["collect", "run"].includes(cmd)) throw new Error("--cursor-csv 只适用于 run 或 collect。");
  if (cmd === "skill") {
    if (pos.length === 1) console.log(readFileSync(join(skillDir, "SKILL.md"), "utf8"));
    else if (pos.length === 2 && pos[1] === "install")
      console.log(
        installSkill(resolve(v.target ?? join(process.env.CODEX_HOME || join(homedir(), ".codex"), "skills"))),
      );
    else throw new Error("用法为 skill 或 skill install。");
    return;
  }
  if (pos.length > 1) throw new Error("多余参数。使用 --help 查看可用选项。");
  const zone = v.tz || Intl.DateTimeFormat().resolvedOptions().timeZone;
  const defaultYear = new Intl.DateTimeFormat("en-US", { timeZone: zone, year: "numeric" }).format(new Date());
  const year = positive(v.year ?? defaultYear, 2000, 2100);
  const home = v.home ? resolve(v.home) : undefined;
  const root = join(home ?? homedir(), "." + appName);
  const folder = cmd === "demo" ? "demo" : String(year);
  let dir = resolve(v.dir ?? join(root, folder));
  if (cmd === "collect" && !v.dir) {
    privateDir(root);
    dir = mkdtempSync(dir + "-");
  }
  const file = (s: string) => join(dir, s);
  if (!["run", "collect", "demo", "inspect", "brief", "compose", "export"].includes(cmd))
    throw new Error("未知命令，请查看 --help。");
  const factPath = file("facts.json"),
    wrappedPath = file("wrapped.json"),
    html = file("wrapped.html");
  const draftFile = file("draft.json");
  let facts: Facts;
  if (cmd === "collect" || cmd === "run") {
    const options = v.sources?.split(",").map((t) => {
      const key = t.trim().toLowerCase();
      return z.enum(sources).parse(key === "dsh" ? "deepseek" : key === "grokbuild" ? "grok" : key);
    });
    const cursorCsv = v["cursor-csv"] ? resolve(v["cursor-csv"]) : undefined;
    if (cursorCsv && options && !options.includes("cursor"))
      throw new Error("使用 --cursor-csv 时应在 --sources 中包含 cursor。");
    if (cmd === "collect" && [factPath, wrappedPath, html, draftFile].some((p) => existsSync(p)))
      throw new Error("该目录已有年报文件。改稿请用 brief，新建请另选 --dir 或省略它。");
    const until = v.until ? Date.parse(z.iso.datetime({ offset: true }).parse(v.until)) : Date.now();
    facts = await collect({
      year,
      timeZone: zone,
      until,
      phrases: v.phrases,
      ledger: v.ledger != null ? z.enum(ledgers).parse(v.ledger) : undefined,
      paid: v.paid != null ? payment(v.paid) : undefined,
      sources: options,
      cursorCsv,
      home,
      cache: v["no-cache"] ? undefined : file("cache.sqlite"),
      progress: console.error,
    });
    if (cmd === "collect") {
      const selection = editorBrief(facts, !!v.all);
      write(factPath, jsonText(facts));
      if (!selection.choices.length) {
        console.error("没有可用的年报素材。请核对年份和日志目录，或用 inspect 查看采集范围。");
        process.exitCode = 1;
      }
      console.log(JSON.stringify({ dir, draft: draftFile, ...selection }));
      return;
    }
  } else if (cmd === "demo") {
    if (v.dir && [factPath, wrappedPath, html].some((p) => existsSync(p)))
      throw new Error("示例使用独立的空目录，避免覆盖私人数据。");
    facts = factsSchema.parse(readJson(join(pkg, "examples/sample.json")));
  } else facts = factsSchema.parse(readJson(factPath));
  if (v.year != null && cmd !== "demo" && year !== facts.year)
    throw new Error("facts.json 属于 " + facts.year + " 年，和 --year 不符。请核对 --dir。");
  if (cmd === "brief") {
    console.log(JSON.stringify(editorBrief(facts, !!v.all)));
    return;
  }
  if (cmd === "inspect") {
    console.log(
      JSON.stringify(
        {
          year: facts.year,
          timeZone: facts.timeZone,
          until: facts.until,
          coverage: facts.coverage,
          agents: agentSummary(facts),
          overview: facts.overview,
          annual: facts.annual,
          phrases: facts.phrases,
          choices: facts.highlights.length,
        },
        null,
        2,
      ),
    );
    return;
  }
  const draft = cmd === "compose" ? readJson(v.draft ?? draftFile) : undefined;
  const prepared = cmd === "compose" ? prepareDraft(facts, draft) : undefined;
  if (prepared && !prepared.wrapped) {
    console.log(JSON.stringify(prepared.check, null, 2));
    process.exitCode = 1;
    return;
  }
  const wrapped =
    prepared?.wrapped ??
    (cmd === "run"
      ? compose(facts, autoDraft(facts))
      : cmd === "demo"
        ? compose(facts, readJson(join(pkg, "examples/letter.json")))
        : verify(facts, readJson(wrappedPath)));
  const report = display(wrapped);
  const demo = cmd === "demo" || facts.coverage.length === 0;
  if (cmd === "export") {
    const page = v.page ?? "badge";
    if (page === "web") {
      const path = file("share.html");
      write(path, renderHtml(shareable(wrapped, v["hide-cost"]), { shared: true, demo }));
      // 其他文件只有本人可读，这一份要能被网页服务器读取。
      chmodSync(path, 0o644);
      console.log(path);
      return;
    }
    const save = (name: string, image: Buffer) => {
      const path = file(name + ".png");
      write(path, image);
      console.log(path);
    };
    if (page.startsWith("extra-")) {
      const more = extras(facts, wrapped);
      if (!more.length) throw new Error("这份年报没有加映卡。");
      const n = positive(page.slice(6), 1, more.length);
      return save("extra-" + n, await renderBonus(report, more[n - 1]));
    }
    const calendar =
      (page === "all" || page === "calendar") && facts.yearbook
        ? await renderCalendar(facts.yearbook, facts.year)
        : undefined;
    if (page === "calendar") {
      if (!calendar) throw new Error("没有可展示的逐月模型记录。");
      return save("model-calendar", calendar);
    }
    if (page === "all") {
      const more = extras(facts, wrapped);
      const folder = mkdtempSync(join(dir, "images-"));
      const index = (n: number) => String(n + 1).padStart(2, "0") + ".png";
      let i = 0;
      for await (const image of renderPages(report)) write(join(folder, index(i++)), image);
      for (const [n, s] of more.entries()) write(join(folder, "extra-" + index(n)), await renderBonus(report, s));
      if (report.receipt?.paid || report.receipt?.estimatedCents != null)
        write(join(folder, "receipt-hidden.png"), await renderPng(report, "receipt", true));
      if (calendar) write(join(folder, "model-calendar.png"), calendar);
      console.log(folder);
      return;
    }
    const name = v["hide-cost"] ? "receipt-hidden" : page === "receipt" || page === "badge" ? page : "page-" + page;
    return save(name, await renderPng(report, page, v["hide-cost"]));
  }
  const files: Record<string, string | Buffer> = {
    ...(cmd === "compose" ? {} : { [factPath]: jsonText(facts) }),
    [wrappedPath]: jsonText(wrapped),
    [html]: renderHtml(report, {
      demo,
      localAnnual: facts.annual,
      local: { facts, wrapped },
    }),
  };
  let output = html;
  if (prepared) {
    const page = positive(v.page ?? "2", 2, wrapped.stories.length + 1);
    const badge = file("badge.png"),
      poster = file("page-" + page + ".png");
    files[badge] = await renderPng(report, "badge");
    files[poster] = await renderPng(report, String(page));
    if (v.draft === "-") files[draftFile] = jsonText(draft);
    output = JSON.stringify({ html, badge, poster, page, ...prepared.check }, null, 2);
  }
  writeFiles(files);
  if (cmd === "run") console.error(`${facts.highlights.length} 个候选事实 · ${factPath}`);
  console.log(output);
  if (v.open) open(html);
}

process.umask(0o077);
main().catch((e) => {
  if (e instanceof z.ZodError)
    console.error(
      "数据格式不正确",
      e.issues.slice(0, 4).map((i) => i.path.join(".") + " " + i.code),
    );
  else console.error(e.message);
  process.exitCode = 1;
});
