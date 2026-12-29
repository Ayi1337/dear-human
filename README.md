<p align="center">
  <img src="web/art/letter.png" width="156" alt="一台抱着信封的电脑">
</p>

<h1 align="center">Dear Human — AI Wrapped</h1>

<p align="center">
  <strong>这一年，轮到 AI 给人类写年终总结了。</strong><br>
  <em>Your year with AI, told by the AI.</em>
</p>

<p align="center">
  把 Codex、Claude Code、Cursor 等 <a href="#支持的工具">22 款工具</a>留在本机的记录，变成一份有点好笑的年度报告。
</p>

<h3 align="center">
  <a href="https://ayi1337.github.io/dear-human/">▶ 在线体验完整年报 · Live Demo</a>
</h3>

<p align="center">
  <a href="package.json"><img src="https://img.shields.io/badge/v-0.1.0-6541ec" alt="v0.1.0"></a>
  <a href="#快速开始"><img src="https://img.shields.io/badge/Node-%3E%3D22.16-18794e" alt="Node.js ≥ 22.16"></a>
  <a href="#支持的工具"><img src="https://img.shields.io/badge/sources-25-3266c2" alt="22 款工具和 3 个补充来源"></a>
  <a href="skills/dear-human/SKILL.md"><img src="https://img.shields.io/badge/Agent-Skill-333333" alt="Dear Human Skill"></a>
</p>

<p align="center">
  <a href="#一键生成">一键生成</a> · <a href="#中文说明">中文</a> · <a href="#english">English</a> · <a href="#支持的工具">支持的工具</a> · <a href="#快速开始">快速开始</a> · <a href="#年报选页">海报</a> · <a href="docs/guide.md">指南</a>
</p>

## 一键生成

把**本仓库的链接**发给能在这台电脑上运行命令的助手，例如 Codex 或 Claude Code。再贴上这段话就能直接开始，无需提前安装 Skill。

```text
请用我发的 Dear Human 仓库，按根目录 AGENTS.md 直接生成我今年的 AI 年报。
从这台电脑的真实记录里，找出最像我的习惯和最离谱的一次操作。
用第三人称写成有梗的中文故事，穿插活跃天数、Token、常用模型和有记录的费用。
最后给我颁个有数据撑腰的年度称号。
生成后在本机打开年报，把离线网页、称号卡和最好笑的一页发给我。不要公开发布。
```

想回顾往年，把「今年」换成具体年份。想知道哪次「看一下」让 Codex 最忙，可以补一句「允许在本机统计预置短语」。

**AI 助手请先读 [AGENTS.md](AGENTS.md)** · [自己在终端运行](#快速开始) · [先看示例海报](#年报选页)

统计程序只在本机读日志。AI 用汇总后的选题写稿，使用云端助手时，这些摘要会交给它处理。普通网页聊天无法直接读取电脑上的记录。

![模拟年报节选。活跃日历逐格点亮，每月 Token 用量揭晓，8 月 8 日单日用量超过整个 7 月。模型按累计请求数争夺领奖台，月榜连续 11 次换冠。](docs/assets/demo.gif)

<sub>摘自模拟年报。194 个活跃日里，96 天是周末。8 月 8 日一天就用掉全年 29.1% 的 Token。模型月榜连续 11 次换冠。<br>In this fictional report, 96 of 194 active days fell on weekends. August 8 alone accounted for 29.1% of the year’s tokens. The lead in monthly requests changed hands 11 months in a row.</sub>

---

## 中文说明

**Dear Human（亲爱的人类）** 把这台电脑的 AI 年报写成一封年终信。

这一年，你在终端和编辑器里跟 AI 聊过很多次。关掉窗口之后，还记得哪次「看一下」让 Codex 最忙吗？全年一半的 Token 集中在多少天里？最常接单的模型，也最吃 Token 吗？

内置示例里，机主一句「看一下」就让 Codex 跑了 **46 条命令**。另有 3 段对话派出了 18 个 AI 助手，其中 2 个还是助手招的。机主就这样当上了**赛博包工头**。

**统计与绘图都在本机完成，原始日志留在电脑上。** `dear-human run` 使用内置文案，无需模型或 API 密钥。年报可以离线播放，每个故事独立成页，最后还有一张年度称号卡。每页都能存成 3∶4 海报。

### 支持的工具

支持 **22 款工具**和 **3 个补充来源**。用 `--sources` 指定工具时，填写表中的英文短名，多个短名用逗号分隔。

| 来源 | 工具与 `--sources` 参数 |
| --- | --- |
| 会话与子任务 | Codex `codex`、Claude Code `claude` |
| 编辑器与终端 | Cursor `cursor`、GitHub Copilot `copilot`、Cline `cline` |
| 编辑器任务 | Roo Code `roo`、Kilo Code `kilo` |
| 步骤与回合 | Antigravity `agy`、Grok Build `grok`、DeepSeek Harness `deepseek` |
| 对话消息 | Gemini CLI `gemini`、Qwen Code `qwen`、Kimi Code `kimi`、Pi `pi`、OpenClaw `openclaw` |
| 会话事件与用量 | Factory Droid `droid`、Amp `amp`、Codebuff `codebuff` |
| 本地数据库 | OpenCode `opencode`、Goose `goose`、Hermes `hermes`、ZCode `zcode` |
| 代理与网关账本 | CC Switch `cc-switch`、Magpie `magpie` |
| 历史缓存 | T3 Code `t3`，仅用于补回缺失的 Codex 和 Claude Code 用量 |

默认扫描全部来源。能否统计 Token 和费用，取决于工具在本机保留了哪些记录。[查看采集范围](docs/guide.md#数据来源)

### 快速开始

克隆或下载本仓库后进入项目根目录，需要 **Node.js 22.16+** 和 **npm**。下文从源码运行，若已[安装 CLI](docs/guide.md#验证与分发)，可把 `node dist/cli.js` 换成 `dear-human`。

```sh
npm ci
npm run build
npm run demo -- --open
```

示例用[虚构数据](examples/sample.json)和[示例稿](examples/letter.json)生成 11 个故事，不读取你的日志。点封面的「播放年报」开始连播。用方向键或左右滑动翻页，空格暂停或继续，`R` 重播，`F` 直接看本页结果。

**生成自己的年报**

```sh
node dist/cli.js run --year 2026 --open
```

这条命令按系统时区统计，生成并打开 `~/.dear-human/2026/wrapped.html`。省略 `--year` 使用当前年，省略 `--open` 只生成文件。

**怎么找到 AI 写的那一份？** 一键生成默认新建 `~/.dear-human/年份-随机后缀/`。`--year` 只查固定年份目录。后续命令里的 `"报告目录"` 都换成 `wrapped.html` 所在的文件夹。

| 想做什么 | 怎么做 |
| --- | --- |
| 在终端查看工具清单 | 运行 `node dist/cli.js sources`，列出支持的工具和短名 |
| 只读 Codex、Claude Code 和 Antigravity | 运行 `node dist/cli.js run --year 2026 --sources codex,claude,agy --open` |
| 找「看一下」「谢谢」这样的故事 | 给 `run` 加上 `--phrases`，在本机统计 Codex 预置短语，默认关闭 |
| 在小票里填写年度实付 | 给 `run` 加上 `--paid CNY:123.45`，换成实际币种和金额。小票优先显示实付 |
| 检查哪些日志算进去了 | 运行 `node dist/cli.js inspect --dir "报告目录"`，查看覆盖日期、异常和选用账本 |

### 年报选页

下面两份年报都用虚构数据生成。点击海报可查看 1080 × 1440 原图。

<table>
  <tr><th colspan="3" align="left">赛博包工头 · <a href="examples/letter.json">内置示例</a></th></tr>
  <tr>
    <td width="33%" align="center">
      <a href="docs/assets/attendance.png"><img src="docs/assets/attendance.png" alt="全年 223 天有 AI 用量，其中 37 天是周末"></a><br>
      <b>全年考勤表</b><br><sub>周末亮了 37 格</sub>
    </td>
    <td width="33%" align="center">
      <a href="docs/assets/receipt.png"><img src="docs/assets/receipt.png" alt="隐去金额的年度小票，记录了 16,029 次请求"></a><br>
      <b>年度小票</b><br><sub>金额已隐藏</sub>
    </td>
    <td width="33%" align="center">
      <a href="docs/assets/persona.png"><img src="docs/assets/persona.png" alt="年度称号赛博包工头，18 个助手中有 2 个是助手招的"></a><br>
      <b>年度称号</b><br><sub>助手也会招人</sub>
    </td>
  </tr>
  <tr><th colspan="3" align="left">短句总导演 · <a href="docs/guide.md#模拟日志">从模拟日志重建</a></th></tr>
  <tr>
    <td width="33%" align="center">
      <a href="docs/assets/activity.png"><img src="docs/assets/activity.png" alt="用量日历，194 个活跃日里有 96 天是周末"></a><br>
      <b>周末抢戏</b><br><sub>96 天是周末</sub>
    </td>
    <td width="33%" align="center">
      <a href="docs/assets/hours.png"><img src="docs/assets/hours.png" alt="给 Codex 发消息的高峰从平日 21 点移到周末凌晨 2 点"></a><br>
      <b>消息高峰</b><br><sub>周末凌晨两点</sub>
    </td>
    <td width="33%" align="center">
      <a href="docs/assets/models.png"><img src="docs/assets/models.png" alt="各月模型请求榜，冠军全年换了 11 次"></a><br>
      <b>模型月榜</b><br><sub>冠军换了 11 次</sub>
    </td>
  </tr>
</table>

### 「赛博包工头」是怎么选出来的

[内置示例](examples/letter.json)里，全年亮了 223 格，「打卡钉子户」却只拿了第二。运行 `node dist/cli.js awards --dir ~/.dear-human/demo` 就能看到这份候选榜。

| 示例中的候选称号 | 入选依据 | 得分 |
| --- | --- | ---: |
| 赛博包工头 | 3 段对话派出 18 个助手，其中 2 个由助手派出 | **68** |
| 打卡钉子户 | 223 天有用量，最长连续 6 天 | 66 |
| 返场导演 | 同一轮里，改文件和看图交替了 23 次 | 63 |

想看自己的候选称号，运行 `node dist/cli.js awards --dir "报告目录"`。[查看 20 个称号的入围条件](docs/awards.md) · [查看统计口径](docs/guide.md#统计口径)

### 让自己的 Agent 改写

已有年报时，把报告目录发给 Agent，让它按 [写稿指南](skills/dear-human/SKILL.md) 改稿。也可以用 `dear-human skill install`（源码版用 `node dist/cli.js skill install`）把 `$dear-human` 安装到 Codex，今后直接说下面这句。

> 用 `$dear-human` 改写我发来的年报。沿用已有的统计，找几个只有这台电脑才有的笑点，用第三人称写。把最有意思的一页做成海报，校验后只在本地预览。

Agent 用 `brief --editor` 查看候选故事，引用事实 ID 和字段写稿，程序负责填数、校验引用与合成海报。[查看改稿流程](docs/guide.md#改写文案)

### 保存和分享

在年报里点「保存图片」，或从命令行导出。封面是第 1 页，第一个故事是第 2 页。

```sh
node dist/cli.js export --dir "报告目录" --page 2
node dist/cli.js export --dir "报告目录" --page badge
node dist/cli.js export --dir "报告目录" --page receipt --hide-cost
```

**只想晒图，挑一张 PNG 就好。** `--hide-cost` 只隐藏小票金额。整份年报可能另有费用故事，离线 HTML 还包含本地明细。请勿分享整个工作目录。

需要链接时，可以[自托管分享服务](docs/guide.md#自托管)。`publish` 默认只预览待发送的 JSON，指定服务地址并加上 `--confirm` 才会发送。

[数据来源](docs/guide.md#数据来源) · [阅读与导出](docs/guide.md#阅读与导出) · [数据边界](docs/guide.md#数据边界) · [测试与打包](docs/guide.md#验证与分发)

## 社区

感谢 [LINUX DO](https://linux.do/) 社区。

---

## English

**Dear Human** turns local coding agent logs into a funny, shareable year in review, written in Chinese. The `dear-human run` command uses built-in captions and renders an offline `wrapped.html` without calling a model or uploading logs.

It reads logs from [22 supported tools](#支持的工具), including Codex, Claude Code, Cursor, Antigravity, Gemini CLI and GitHub Copilot. It can also read CC Switch and Magpie usage records and recover missing Codex and Claude Code usage from the T3 Code cache.

In the built-in demo, three main threads spun up 18 assistants. Two of those assistants were hired by other assistants. That earned the human the title *Cyber Foreman*. [Browse the posters](#年报选页) or play all 11 stories using the fictional [data](examples/sample.json) and [draft](examples/letter.json).

### Ask your coding agent

Send **this repository’s URL** and the following prompt to an agent that can run commands on your computer. No Skill installation is required. A cloud agent may process the summaries used for writing.

```text
Use the Dear Human repository I sent and follow AGENTS.md to make my AI year in review.
From this computer’s logs, find my signature habits and wildest moment.
Write funny third-person stories in Chinese with active days, tokens, top models and recorded spend,
then award me a data-backed title.
Open the report locally and give me the offline HTML, title card and funniest poster. Do not publish it.
```

To review a past year, name that year in the prompt. Add “allow preset phrase counting locally” to include Codex phrase stories.

### Try the demo

Clone or download this repository and open the project root with **Node.js 22.16+** and **npm** installed. The demo leaves your logs untouched. If the CLI is on your PATH, run `dear-human demo --open` directly.

```sh
npm ci
npm run build
npm run demo -- --open
```

Use the arrow keys or swipe to turn pages. Press `Space` to pause or resume, `R` to replay, or `F` to skip to the finished page.

### Make your own

```sh
node dist/cli.js sources
node dist/cli.js run --year 2026 --open
node dist/cli.js inspect --year 2026
node dist/cli.js export --year 2026 --page badge
```

The commands above use `~/.dear-human/2026/`. Add `--sources codex,claude,agy` to `run` to limit collection, `--paid CNY:123.45` to enter your actual spend, or `--phrases` to count preset Codex phrases.

**Used the agent prompt?** Each report gets its own `~/.dear-human/<year>-<suffix>/` folder. For `inspect`, `awards`, `export` and `publish`, replace `--year 2026` with `--dir "path/to/report"`, pointing to the folder containing `wrapped.html`.

To rewrite captions, give your agent the report directory and [SKILL.md](skills/dear-human/SKILL.md), or run `dear-human skill install` to use `$dear-human` in Codex. To share a page, export a PNG. Keep the local report directory private. Use `--page receipt --hide-cost` to hide the amount on the receipt only.

[Full guide in Chinese](docs/guide.md) · [Data sources](docs/guide.md#数据来源) · [Self-hosting](docs/guide.md#自托管)
