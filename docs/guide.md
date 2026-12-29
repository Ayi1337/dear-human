# Dear Human · 使用指南

从[项目首页](../README.md)开始。以下命令均在项目根目录执行。想交给本机 AI 助手处理，直接发送仓库链接和[一键生成提示词](../README.md#一键生成)。

[运行](#运行) · [数据来源](#数据来源) · [统计口径](#统计口径) · [阅读与导出](#阅读与导出) · [改写文案](#改写文案) · [模拟日志](#模拟日志) · [数据边界](#数据边界) · [自托管](#自托管) · [验证与分发](#验证与分发)

## 运行

需要 Node.js 22.16 或更高版本和 npm。已安装 `dear-human` 命令时，可以用它替换下文的 `node dist/cli.js`。网页与 PNG 内置圆体、对白手写体和数字字体。少见字优先回退到本机中文字体，导出 PNG 时也可用 `DEAR_HUMAN_FONT_FILE` 指向 .ttf、.otf 或 .ttc 文件。

```sh
npm ci
npm run build
npm run demo -- --open
```

示例使用虚构数据，输出到 `~/.dear-human/demo/`。可在这个目录里试用导出命令，复现首页第一排海报。

```sh
node dist/cli.js export --dir ~/.dear-human/demo --page 4
node dist/cli.js export --dir ~/.dear-human/demo --page receipt --hide-cost
node dist/cli.js export --dir ~/.dear-human/demo --page badge
```

要生成自己的报告，请执行以下命令。去掉 `--open` 可只生成文件。

```sh
node dist/cli.js run --year 2026 --open
```

默认按系统时区统计，输出到 `~/.dear-human/2026/`。可加 `--tz Asia/Shanghai`、`--sources codex,claude,cc-switch,magpie`、`--paid CNY:123.45` 或 `--no-cache`。重复执行会更新同名文件，想保留旧版可用 `--dir` 指定新目录。

AI 助手默认新建 `~/.dear-human/年份-随机后缀/`。`--year` 只查固定年份目录。下文的 `--dir "报告目录"` 适用于两种方式。新建时选一个空文件夹，已有年报就用 `wrapped.html` 所在的文件夹，旧版年报也可以沿用原目录。

## 数据来源

`sources` 列出支持的来源。`collect` 只采集并写入 `facts.json`，`run` 还会生成报告。两者执行后都能用 `inspect` 检查覆盖范围。

```sh
node dist/cli.js sources
node dist/cli.js collect --year 2026 --tz Asia/Shanghai
node dist/cli.js inspect --year 2026
```

若有 Cursor 个人用量 CSV，可在采集时指定路径。

```sh
node dist/cli.js collect --year 2026 --sources opencode,claude,cursor --cursor-csv ./usage-events.csv --dir ./out/test
```

默认只读本机日志，无需账号、密钥或网络。`--home` 指定隔离目录并忽略客户端环境变量，`--sources` 限定来源，`--until` 为带时区的排他截止点。

| 来源 | 读取内容 |
|---|---|
| Codex、Claude Code | 会话、响应、主子任务、行为与用量 |
| OpenCode、Kilo Code（OpenCode 格式） | SQLite 新旧消息表和工具表、旧版 storage JSON |
| Gemini CLI、Qwen Code | chats 中的 JSON 与 JSONL 消息、缓存和思考用量 |
| Antigravity (`agy`)、Grok Build、DeepSeek Harness | 完成步骤、回合及模型分项、压缩日志 |
| Pi、OpenClaw、Kimi Code | 会话消息、模型切换、wire 用量 |
| Amp、Codebuff | 线程账本或消息用量 |
| Goose、Hermes、ZCode | SQLite 会话汇总或请求用量 |
| GitHub Copilot、Factory Droid | CLI 事件、会话结束汇总、VS Code Chat、Droid 设置总量 |
| Cline、Roo Code、Kilo Code（编辑器任务格式） | 编辑器任务记录，另读 Cline CLI 会话 |
| Cursor | CLI 转录、桌面会话、提交补全归因、可选个人用量 CSV |
| T3 Code、CC Switch、Magpie | 历史缓存、代理请求、日归档与网关终局 |

`facts.json` 中的 `coverage` 列出各启用来源的文件、日期和异常。客户端明细写入 `agents`，含逐日互动 `activity`、带确切时刻的用户消息小时分布 `userHours` 与按日及型号拆分的 `daily`。`completedTurns`、`modelCalls` 和 `records` 分别对应完成回合、明确记录的模型调用和用量条目，`inspect` 与 `brief` 的 `primary` 显示该工具在年报中采用的数字。

- `status` 为 `activity` 或 `metadata` 时仅有活动或元数据记录，没有用量数据。索引、模型选择器和上下文上限不计 Token，只有日期或文件时间的记录不进小时分布。
- Cursor 个人导出可放入 `~/.cursor/usage-events*.csv` 或通过 `--cursor-csv` 指定。同一天优先 CSV，跳过含用户列的团队导出。提交归因单列在 `contributions`。
- T3 只用 `~/.t3/userdata/usage-scan-cache-v*.json` 补回不在现有日志中的 Codex 和 Claude Code 用量，按归档文件名与消息标识去重。补回条目记为 `recoveredRecords`。

## 统计口径

- `annual` 按有用量的日期数选账。`native` 汇总各客户端原始用量。`combined` 在客户端身份明确时逐工具比较原生账与 CC Switch，每款工具整年只选一份，天数相同优先 CC Switch。两边均有入选工具时才自动生成组合账，来源见 `clientLedgers`。Magpie 独立比较。总天数相同按 combined、cc-switch、native、magpie 排序。可用 `--ledger` 指定。年度合计取 `annual`，`alternatives` 和 `agents` 供分项对照。
- 活跃天数按有正用量的日期去重，含自动调用。Token 合计包含缓存读写各一次。模型依用量记录数排名，日汇总按请求数加权。名称可能是别名，无法识别的私有名称不展示。
- 费用估价只加总日志中大于零的美元金额。可在 `collect` 或 `run` 时用 `--paid CNY:123.45` 填写年度实付（支持 CNY、USD、EUR、GBP、HKD、JPY），小票优先展示实付，不与估价相加。
- Codex 直接完成回合优先按单一逐响应型号归组，旧版回退到上下文和正用量。时段区分用户输入与机器记录，日归档不补小时。图片后端仅认明确字段。agy 每个会话优先读 `transcript.jsonl`，没有找到用量时再读 `transcript_full.jsonl`。
- [上新和额度事件表](../src/yearbook/events.ts)随代码离线提供，记录模型与功能的公开发布时间，用于与本机日志首次出现日期对照。额度参考主周窗口读数，重置时间按公开进度与设备观测分列。[Codex 发布记录](https://learn.chatgpt.com/docs/changelog) · [重置规则](https://help.openai.com/en/articles/20001498-how-resets-work-in-codex) · [预告存档](https://retroaitracker.com/codex/resets/2026-12)

## 阅读与导出

每页按内容排版。日历、月榜、终端、领奖台、工牌、胶片、闹钟等页面共用阅读与导出渲染代码，宽屏和竖屏分别布局。只有年度小票使用票据样式。

点封面的“播放年报”开始连播。也可以手动翻页，每次只播放当前页。底部可暂停、定格、重播或切换连播。空格暂停或继续，R 重播，F 直接看结果，方向键或左右滑动翻页。目录可切到静态海报，默认跟随系统的减弱动态效果设置。保存和分享始终生成完整海报。

本地排行榜按记录数累计，展示各月最后一个活跃日和最近三次冠军易主前后的快照。公开报告只演示最终名次，分享文件不附带榜单历史。

有相关明细时，目录可打开月历、模型、工具、画室、作息、上新与额度等页面。点击月榜的任意月份可打开当月阵容，再切换记录数、Token 或 Codex 回合。勾选审核开关可查看整本账。加映收录其他有证据的候选，不占主线篇幅。

日历按当地自然日绘制。空心格在账本覆盖范围外，浅灰格在覆盖内但没有用量记录。紫色按有用量日期的记录数分为四档。鼠标悬停、点按或聚焦后用方向键可查看单日数据。“放大日历”按月查询记录数和 Token。公开日历只带图上的日期等级与摘要，不带逐日笔数和 Token 数。

导出时省略 `--page` 默认保存称号卡，页码从封面算起，`extra-1` 是第一张加映卡。`calendar` 需要逐月模型数据，内置示例没有这份明细，可以用[模拟日志](#模拟日志)试跑。

```sh
node dist/cli.js export --dir "报告目录" --page 2
node dist/cli.js export --dir "报告目录" --page calendar
node dist/cli.js export --dir "报告目录" --page extra-1
node dist/cli.js export --dir "报告目录" --page all
node dist/cli.js export --dir "报告目录" --page receipt
node dist/cli.js export --dir "报告目录" --page receipt --hide-cost
```

`--page all` 每次创建新的 `images-*` 目录，图片可能包含金额和精确时点。请先挑选单页。`--hide-cost` 只适用于年度小票。

## 改写文案

**第一次交给 AI 制作**可以直接用[仓库入口](../AGENTS.md)。在刚克隆的仓库里运行 `npm run --silent agent`，会自动安装依赖、构建并执行 `collect --editor`，返回新目录 `dir`、选题和草稿路径 `draft`。Agent 写好草稿后，运行 `node dist/cli.js compose --editor --dir "报告目录" --page 2 --open` 审稿、生成离线网页并导出称号卡和故事海报，改 `--page` 页码即可换页。

**长期使用**可以安装 `$dear-human`。默认安装到 `~/.codex/skills/dear-human/`，设置了 `CODEX_HOME` 时使用该目录下的 `skills/dear-human/`。

```sh
node dist/cli.js skill install
# 或指定安装位置
node dist/cli.js skill install --target ~/.claude/skills
```

安装后的 Skill 直接调用当前项目的 `dist/cli.js`，请保留该路径。已有同名技能时安装会停止。也可直接让 Agent 读取 [SKILL.md](../skills/dear-human/SKILL.md)。

> 用 `$dear-human` 写这台电脑的 AI 年报。允许在本机统计预置短语。用第三人称写清每张卡的事实和笑点，只在本地预览。

已有 `facts.json` 可跳过采集。`--phrases` 默认关闭，仅在希望统计 Codex 预置短语时加上。把 `brief --editor` 给自己的 Agent，候选中有大字、图表标题和本页可用的占位符。普通 `brief --all` 保留完整取材依据。`review` 只读草稿，列出展开的文案、阻塞错误和待核实的编辑提醒。

```sh
# 仅全新制作时采集。已有 facts.json 时从 inspect 开始
node dist/cli.js collect --year 2026 --dir "报告目录"
node dist/cli.js inspect --dir "报告目录"
node dist/cli.js brief --editor --dir "报告目录"
# Agent 把草稿写入报告目录的 draft.json 后继续
node dist/cli.js review --dir "报告目录" --draft "报告目录/draft.json"
node dist/cli.js compose --editor --dir "报告目录" --page 2
node dist/cli.js validate --dir "报告目录"
```

| 阶段 | 文件 | 约定 |
|---|---|---|
| 采集 | [facts.json](../schema/facts.schema.json) | 事实带来源、范围、口径与数字。同一具体回合共享 episode |
| 解读 | [draft.json](../schema/draft.schema.json) | 每条引用一个 id。大字显示 values.n，正文只用该条的字段，如 `{views}`。同组或同回合至多一次。称号签名可用 personaFact 引用一个入选故事 |
| 成稿 | [wrapped.json](../schema/wrapped.schema.json) | 保留引用供比对。preview 重新生成 HTML，export 输出 1080 × 1440 PNG。第 1 页为封面 |
| 分享 | [公开数据格式](../schema/public.schema.json) | 只发送所选页的展示字段。整份年报、单故事、年度小票、称号卡独立校验 |

运行 `node dist/cli.js portraits` 查看称号插图和[入围条件](awards.md)。采集后运行 `node dist/cli.js awards --dir "报告目录"` 查看候选称号、得分和依据。

- **删减故事**时，若删掉了 `personaFact` 引用的故事，要同步调整签名与引用。签名不再使用变量时，可移除 `personaFact`。只想保存单页，直接用 `export --page` 指定页码即可。
- **选择配图**时，内置称号自动对应角色，自拟称号可在 `persona.portrait` 指定编号，如 `weekend`。未指定时先匹配称号和签名，再按称号引用的故事或首个故事选图。故事省略 `art` 时根据题材选图并减少重复，指定后保留。用 `review` 核对最终配图。

校验会检查字段、数字引用、选题冲突及常见敏感格式。分享前建议通读成稿文案，确认没有想隐去的项目名、金额或作息细节，再用 `review` 或本地预览核对最终页面。使用云端 Agent 改稿时，交给它的选题摘要会由对应服务商处理。

## 模拟日志

用模拟日志和[示例稿](../examples/mock-letter.json)重建「短句总导演」。首次运行前先构建，模拟器要求 `./out/mock-home` 尚不存在。首页第二排海报对应第 2、3、8 页。

```sh
npm run mock -- ./out/mock-home year
node dist/cli.js collect --home ./out/mock-home --year 2026 --tz Asia/Shanghai --until 2027-01-01T00:00:00+08:00 --phrases --dir ./out/mock-report
node dist/cli.js brief --editor --dir ./out/mock-report
node dist/cli.js review --draft examples/mock-letter.json --dir ./out/mock-report
node dist/cli.js compose --draft examples/mock-letter.json --dir ./out/mock-report
node dist/cli.js validate --dir ./out/mock-report
node dist/cli.js export --page all --dir ./out/mock-report
```

<details>
<summary>开发者评测与旧版数据说明</summary>

- 独立创作测试可只提供已安装的 Skill 和模拟 HOME，输出到新目录。把 `year` 换成 `quiet` 可生成无模型与费用的短版模拟日志。
- 先确保 `./out` 目录已存在，再运行 `npm run mock:profiles -- ./out/profiles` 生成 24 组模拟日志，可用 `node dist/cli.js collect --home ./out/profiles/P08 --year 2026 --tz Asia/Shanghai --until 2027-01-01T00:00:00+08:00 --dir ./out/trial-P08` 采集单组。
- 旧版 `facts.json` 缺少部分行为统计时会保留旧稿称号，如需完整评选请重新采集。

</details>

## 数据边界

- 离线 HTML 含有月份、模型和客户端等本地明细。`facts.json` 中的 `yearbook` 保存逐日、客户端和型号交叉表及行为摘要。公开链接不附带这些明细，但分享整份年报时会包含入选的费用故事和小票。
- Codex 读取 `$CODEX_HOME` 或 `~/.codex` 下的 sessions、archived_sessions，支持 JSONL、Zstandard 和 gzip。优先按线程使用 state 和 thread_history 中已投影的交互，缺少投影才用原生日志重建。逐响应 usage 按 response_id 去重，旧累计快照单列，避免与新记录相加。行为按结束日入年，时段仅用有原生起止的回合。并发采用左闭右开区间。
- Claude Code 读取 projects 的主、子会话和 history.jsonl、stats-cache.json。消息分块按 ID 合并，只用历史输入的时间戳。支持 CLAUDE_CONFIG_DIR。
- CC Switch 只读 `~/.cc-switch/cc-switch.db` 的明细和日归档，会话回填不用于网络质量统计。明细按请求 ID 去重，再按客户端、模型、用量和十分钟窗口匹配代理镜像。日汇总沿用归档日期，截止当天只用明细，同一客户端同日重叠时保留请求较多的一份，同数优先明细。
- Magpie 读取 `$XDG_CONFIG_HOME/magpie` 或 `~/.config/magpie` 下的 `usage.jsonl` 与 `usage-archive` 分卷，支持 gzip。只统计能确定最终结果的本机网关请求。各来源单独列出有记录的指标。
- 可用 `inspect` 查看本机日志的覆盖日期和异常。解析只在内存中处理文本，默认只保留计数和匿名匹配特征，`--phrases` 额外统计预置短语和重复文本特征。私有目录包含缓存、统计和删除凭据，请勿整体分享。缓存可单独移除。清理原始日志前，保留 `facts.json` 以便日后改稿。

## 自托管

字体、发布令牌和安装包路径优先使用 `DEAR_HUMAN_*` 环境变量，仍兼容已有的 `WRAPPED_*` 配置。

```sh
node dist/cli.js serve --dir ./out/service --port 4747
```

默认只在本机运行。首页为演示，健康检查为 `/healthz`。对外可用 HTTPS 反向代理指向服务，设置 `PUBLIC_ORIGIN=https://你的域名`，不带子路径。建议在服务和受信发布端设置相同的 `DEAR_HUMAN_PUBLISH_TOKEN`，不设置则拿到地址的人都能创建链接。托管端使用 SQLite，保持数据目录持久化。容器构建示例见 [Dockerfile](../Dockerfile)，挂载可由 node 用户写入的 /data 目录，端口 4747。

```sh
# 默认预览待发送的 JSON
node dist/cli.js publish --dir "报告目录" --page 2
node dist/cli.js publish --dir "报告目录" --page receipt --hide-cost
# 下例只发布第 2 页。省略 --page 分享主线，--page extra-1 发首张加映，--page badge 发称号
node dist/cli.js publish --dir "报告目录" --page 2 --url http://127.0.0.1:4747 --days 7 --confirm
node dist/cli.js unpublish --dir "报告目录" --url http://127.0.0.1:4747 --id SHARE_ID
```

`publish` 默认只预览待发送的 JSON，提供服务地址并加上 `--confirm` 才会发送，支持 `--page receipt --hide-cost`。可用 `PUBLIC_ORIGIN` 代替 `--url`，把 `SHARE_ID` 换成发布结果中的 `id` 即可撤销。

持链接者均可查看。默认有效 30 天，范围 1–365 天。删除凭据保存在发布端工作目录的 `receipts/` 下。撤销后站内页面及预览图失效，第三方缓存和已保存图片不受影响。

分享页下方的「制作同款」可以复制生成指令。把它和仓库链接一起发给本机 Agent，已安装 Skill 时可以只发指令。要让访客从同域名下载工具，启动服务前把 `DEAR_HUMAN_PUBLIC_PACKAGE` 设为 `npm pack` 生成且已检查的 `.tgz` 绝对路径。启用后，任何访客都能从 `/dear-human.tgz` 下载该安装包。默认关闭。

## 验证与分发

```sh
npm test
npm pack
```

测试使用隔离的临时日志和回环端口。`npm pack` 会生成 `dear-human-版本号.tgz`。如需在任意目录使用 CLI，可安装刚打出的本地包。下面以 0.1.0 为例。

```sh
npm install -g ./dear-human-0.1.0.tgz
dear-human --help
dear-human demo --open
dear-human skill install
```

字体子集来自[寒蝉全圆体](https://github.com/Warren2060/ChillRound)、[霞鹜文楷](https://github.com/lxgw/LxgwWenKai)和 [Nunito](https://github.com/google/fonts/tree/main/ofl/nunito)，已重命名，授权见 [字体许可](../web/fonts/)。
