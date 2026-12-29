#!/usr/bin/env node
import { homedir } from "node:os";
import { resolve, join } from "node:path";
import { spawn } from "node:child_process";
import { parseArgs } from "node:util";
import { existsSync, readFileSync, mkdtempSync } from "node:fs";
import { z } from "zod";
import { portraitCatalog } from "./art.js";
import { sourceLabels } from "./collect/agents/catalog.js";
import { awards, criteria } from "./content/awards.js";
import { editorBrief, prepareDraft, review } from "./content/editor.js";
import { collect } from "./collect/index.js";
import { agentSummary, autoDraft, brief, compose, display, verify, extras } from "./content/compose.js";
import { storyLimit, factsSchema, sources, ledgers, type Facts, type Paid } from "./types.js";
import { publication, renderHtml, renderPng, renderPages, renderCalendar, renderBonus } from "./render.js";
import { sharingServer } from "./server.js";
import { publish, removePublished } from "./sharing.js";
import { appName, pkg, setting, skillDir, version } from "./config.js";
import { jsonText, readJson, write, writeFiles, privateDir, installSkill } from "./files.js";

const help = `Dear Human — AI Wrapped
这台电脑的 AI 年报

  ${appName} [run]       采集并使用本地文案生成离线报告
  ${appName} demo        生成示例报告，不扫描任何个人日志
  ${appName} sources     列出支持的 Agent 和账本，不读个人日志
  ${appName} portraits   查看年度称号、插图编号和画面内容
  ${appName} awards      按已有 facts.json 查看候选称号、分数和依据
  ${appName} collect     采集本机数据，生成 facts.json
  ${appName} inspect     检查已采集的来源与覆盖范围
  ${appName} brief       列出候选事实，--editor 显示海报数字和可引用字段，--all 展开全部
  ${appName} review      用 --draft 检查稿件、预览展开的文案，不改写报告
  ${appName} draft       生成可修改的 draft.auto.json
  ${appName} compose     使用 --draft 路径或内置文案生成报告
  ${appName} validate    对照 facts.json 检查 wrapped.json
  ${appName} preview     重新生成离线 HTML，可加 --open
  ${appName} export      导出 PNG，--page 支持页码、receipt、badge、calendar、extra-N、all
  ${appName} serve       启动自托管分享服务
  ${appName} publish     预览将上传的内容。加 --url 和 --confirm 才发送
  ${appName} unpublish   用 --id 和原 --url 撤销分享
  ${appName} skill       显示 Skill。skill install 安装到本机

  --editor                 collect 新建目录并返回选题。compose 读取 draft.json，审稿并导出称号卡和故事海报
  --year 2026              目标自然年，默认当前年
  --tz Asia/Shanghai       IANA 时区，默认系统时区
  --dir 目录               读写同一个工作目录，默认 ~/.${appName}/年份
  --home 目录              隔离的数据源根，忽略所有自定义客户端路径
  --sources codex,claude   仅扫描指定来源，完整清单见 sources
  --cursor-csv 文件        导入个人 Cursor 用量 CSV
  --ledger 名称            年度用量账本，cc-switch、native、combined 或 magpie，默认按覆盖天数选择
  --paid CNY:123.45        可选，手填目标年实付，会显示在年度小票。与日志估价分开
  --phrases                允许本地短语统计，默认关，不导出原文
  --no-cache               不复用或写入 Codex 文件摘要
  --until ISO时间          截止点，不包含该时刻，须有时区
  --draft 文件或 -         指定 Agent 稿件，- 表示从标准输入读
  --page 页码或名称        第 1 页为封面。compose --editor 选择故事页，默认第 2 页
  --hide-cost              导出或发布 --page receipt 时隐去金额
  --url HTTPS地址          分享域名，本地测试允许 http://127.0.0.1:端口
  --days 30                链接有效天数，1–365
  --port 4747 --host IP    服务监听设置，默认仅本机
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
      editor: flag,
      draft: str,
      open: flag,
      page: str,
      days: str,
      url: str,
      id: str,
      confirm: flag,
      port: str,
      host: str,
      target: str,
    },
  });
  const cmd = pos[0] ?? "run";
  for (const [name, value] of Object.entries(v)) {
    if (typeof value === "string" && !value.trim()) throw new Error("--" + name + " 不能为空。");
  }
  if (v.editor && !["collect", "brief", "compose"].includes(cmd))
    throw new Error("--editor 只适用于 collect、brief 或 compose。");
  if (v.draft && !["run", "demo", "compose", "review"].includes(cmd))
    throw new Error("--draft 只适用于 run、demo、compose 或 review。");
  if (v["hide-cost"] && (!["export", "publish"].includes(cmd) || v.page !== "receipt"))
    throw new Error("隐藏金额用于 export 或 publish，请加 --page receipt。");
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
  if (cmd === "portraits") {
    console.log(
      portraitCatalog
        .map(({ id, name, description }) => id.padEnd(14) + name + " · " + description + " · " + criteria[id])
        .join("\n"),
    );
    return;
  }
  if (cmd === "sources") {
    console.log(sources.map((id) => id.padEnd(14) + sourceLabels[id]).join("\n"));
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
  const folder = cmd === "serve" ? "service" : cmd === "demo" ? "demo" : String(year);
  let dir = resolve(v.dir ?? join(root, folder));
  if (cmd === "collect" && v.editor && !v.dir) {
    privateDir(root);
    dir = mkdtempSync(dir + "-");
  }
  const file = (s: string) => join(dir, s);
  const base = v.url ?? process.env.PUBLIC_ORIGIN;
  if (cmd === "serve") {
    const port = positive(v.port ?? process.env.PORT ?? "4747", 0, 65535),
      host = v.host ?? "127.0.0.1";
    if (!base && !["127.0.0.1", "localhost"].includes(host)) throw new Error("对外监听时需提供 HTTPS PUBLIC_ORIGIN。");
    privateDir(dir);
    const server = sharingServer({
      file: file("reports.sqlite"),
      origin: base,
      token: setting("PUBLISH_TOKEN"),
      packageFile: setting("PUBLIC_PACKAGE"),
    });
    server.on("error", (e) => {
      console.error(e.message);
      process.exitCode = 1;
    });
    server.listen(port, host, () => {
      const bound = server.address();
      console.log(`Dear Human · ${base ?? "http://127.0.0.1:" + (typeof bound === "object" && bound?.port)}`);
    });
    for (const sig of ["SIGINT", "SIGTERM"]) process.once(sig, () => server.close());
    return;
  }
  if (cmd === "unpublish") {
    if (!base || !v.id) throw new Error("请指定 --url 和 --id。");
    console.log(await removePublished(dir, v.id, base));
    return;
  }
  if (
    ![
      "run",
      "collect",
      "demo",
      "inspect",
      "awards",
      "brief",
      "review",
      "draft",
      "compose",
      "preview",
      "validate",
      "export",
      "publish",
    ].includes(cmd)
  )
    throw new Error("未知命令，请查看 --help。");
  const factPath = file("facts.json"),
    wrappedPath = file("wrapped.json"),
    html = file("wrapped.html");
  const draftFile = file("draft.json");
  let facts: Facts;
  if (cmd === "collect" || cmd === "run") {
    if (v.editor && [factPath, wrappedPath, html, draftFile].some((p) => existsSync(p)))
      throw new Error("该目录已有年报文件。改稿请沿用 brief --editor，新建请另选 --dir 或省略它。");
    const options = v.sources?.split(",").map((t) => {
      const key = t.trim().toLowerCase();
      return z.enum(sources).parse(key === "dsh" ? "deepseek" : key === "grokbuild" ? "grok" : key);
    });
    const cursorCsv = v["cursor-csv"] ? resolve(v["cursor-csv"]) : undefined;
    if (cursorCsv && options && !options.includes("cursor"))
      throw new Error("使用 --cursor-csv 时应在 --sources 中包含 cursor。");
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
      const selection = v.editor && editorBrief(facts, !!v.all);
      write(factPath, jsonText(facts));
      if (selection) {
        if (!selection.choices.length) {
          console.error("没有可用的年报素材。请核对年份和日志目录，或用 inspect 查看采集范围。");
          process.exitCode = 1;
        }
        console.log(JSON.stringify({ dir, draft: draftFile, ...selection }));
        return;
      }
      console.error(`${facts.highlights.length} 个候选事实 · ${factPath}`);
      console.log(JSON.stringify(facts.coverage, null, 2));
      return;
    }
  } else if (cmd === "demo") {
    if (v.dir && [factPath, wrappedPath, html].some((p) => existsSync(p)))
      throw new Error("示例使用独立的空目录，避免覆盖私人数据。");
    facts = factsSchema.parse(readJson(join(pkg, "examples/sample.json")));
  } else facts = factsSchema.parse(readJson(factPath));
  if (v.year != null && cmd !== "demo" && year !== facts.year)
    throw new Error("facts.json 属于 " + facts.year + " 年，和 --year 不符。请核对 --dir。");
  if (cmd === "awards") {
    console.log(JSON.stringify(awards(facts), null, 2));
    return;
  }
  if (cmd === "review") {
    if (!v.draft) throw new Error("review 需要 --draft 文件或 -。");
    const check = review(facts, readJson(v.draft));
    console.log(JSON.stringify(check, null, 2));
    if (!check.ok) process.exitCode = 1;
    return;
  }
  if (cmd === "brief" && v.editor) {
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
  if (cmd === "brief") {
    const data = brief(facts);
    if (!v.all) data.choices = data.choices.slice(0, storyLimit);
    console.log(JSON.stringify(data, null, 2));
    return;
  }
  if (cmd === "draft") {
    const path = file("draft.auto.json");
    write(path, jsonText(autoDraft(facts)));
    console.log(path);
    return;
  }
  const creating = cmd === "compose" || cmd === "demo" || cmd === "run";
  const editing = cmd === "compose" && v.editor;
  const draftPath = v.draft ?? (editing ? draftFile : cmd === "demo" ? join(pkg, "examples/letter.json") : undefined);
  const draft = draftPath ? readJson(draftPath) : undefined;
  const prepared = editing ? prepareDraft(facts, draft) : undefined;
  if (prepared && !prepared.wrapped) {
    console.log(JSON.stringify(prepared.check, null, 2));
    process.exitCode = 1;
    return;
  }
  const wrapped =
    prepared?.wrapped ??
    (creating ? compose(facts, draftPath ? draft : autoDraft(facts)) : verify(facts, readJson(wrappedPath)));
  if (cmd === "validate") {
    console.log(`校验通过 · ${wrapped.stories.length} 个故事`);
    return;
  }
  const report = display(wrapped);
  if (cmd === "publish") {
    const bonus = v.page?.startsWith("extra-") ? extras(facts, wrapped) : null;
    const data = bonus
      ? publication({ ...report, stories: [bonus[positive(v.page!.slice(6), 1, bonus.length) - 1]] }, "2")
      : publication(report, v.page, v["hide-cost"]);
    const days = positive(v.days ?? "30", 1, 365);
    if (!v.confirm) {
      console.log(JSON.stringify({ report: data, days }, null, 2));
      console.error("仅预览，未发送。");
      return;
    }
    if (!base) throw new Error("需提供 --url 或 PUBLIC_ORIGIN。");
    const result = await publish(dir, base, data, days, setting("PUBLISH_TOKEN"));
    console.log(JSON.stringify(result, null, 2));
    return;
  }
  if (cmd === "export") {
    const page = v.page ?? "badge";
    const save = (name: string, image: Buffer) => {
      const path = file(name + ".png");
      write(path, image);
      console.log(path);
    };
    if (page.startsWith("extra-")) {
      const more = extras(facts, wrapped);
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
      if (report.receipt) write(join(folder, "receipt-hidden.png"), await renderPng(report, "receipt", false, true));
      if (calendar) write(join(folder, "model-calendar.png"), calendar);
      console.log(folder);
      return;
    }
    const name = v["hide-cost"] ? "receipt-hidden" : page === "receipt" || page === "badge" ? page : "page-" + page;
    return save(name, await renderPng(report, page, false, v["hide-cost"]));
  }
  const files: Record<string, string | Buffer> = {
    ...(cmd === "run" || cmd === "demo" ? { [factPath]: jsonText(facts) } : {}),
    ...(creating ? { [wrappedPath]: jsonText(wrapped) } : {}),
    [html]: renderHtml(report, {
      demo: cmd === "demo" || facts.coverage.length === 0,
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
    if (draftPath === "-") files[draftFile] = jsonText(draft);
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
