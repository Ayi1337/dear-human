---
name: dear-human
description: 用 Dear Human 从本机 Coding Agent 日志或已有 facts.json 创作中文 AI 年度报告。适合写第三人称趣味故事、改稿、导出海报或按需分享。
---

# Dear Human · 这台电脑的 AI 年报

在本项目里用 `node dist/cli.js`（首次先 `npm ci && npm run build`）。下文用 `dear-human` 表示这个命令。已安装到 PATH 时可直接运行示例。取材后，所有命令都带上同一个 `--dir "报告目录"`。

## 取材

- 已有 `choices` 直接写稿，已有 `facts.json` 或改稿时不重采，运行 `dear-human brief --editor --dir "报告目录"` 读选题并核对年份。
- 全新制作运行 `dear-human collect --editor`，返回独立目录 `dir`（`~/.dear-human/年份-随机后缀/`，`wrapped.html` 所在目录）、草稿路径 `draft`（`draft.json`）和选题。沿用 `--year`、`--sources`、`--home`、`--tz`、`--until` 参数，模拟 HOME 必须显式传 `--home`。
- 用户明确允许时才加 `--phrases`。只有用户给出币种和年度实付金额时，才在采集时按 `--paid CNY:123.45` 的格式传入用户原值，不叠加日志估价。不打开原始会话找笑话。
- 更多选题用 `dear-human brief --editor --all --dir "报告目录"`。同一轮的笑点不够具体时，用 `episode` 找到同轮的其他候选，选字段最合适的一条。每个候选的 headline 和 chart 是读者已能看到的大字和图表，meaning 解释含义，fields 是本页可引用的字段和预期显示值。需要复核范围时看普通 `dear-human brief --all --dir "报告目录"` 或 `dear-human inspect --dir "报告目录"`。年度合计取 annual，各工具原生记录和主账可能重叠。
- 尊重用户指定的故事数，上限 30，封面、小票和称号另算。证据够时穿插活跃天数、Token、常用模型、金额和具体回合。每个 group 和非空 episode 只选一次，去掉换图讲同一件事的页。数据少就做短版，需要说明缺失项时只在交付回复里提。没有候选则用 `dear-human inspect --dir "报告目录"` 检查来源和日期，不借用示例。

## 写稿

先看 `titleChoices` 中的候选、事实编号和入围理由。需要完整排名运行 `dear-human awards --dir "报告目录"`。优先选能代表全年习惯的角色。本人常做的事比单次峰值更有代表性，关注频率、占比和覆盖日期。多项成立时，选最能写出独特反差的那条。把依据的 fact 放进主线，签名也从它取数。自拟名称可保留同一角色。确有更好的依据可以改选，核对相应事实。只出现零散活动时别给机主硬贴专业标签。

- 一次派出许多助手只能说明某一回合忙。包工头需要在多段对话里反复派单。看见多个工具不算派出助手。
- 分清看图、出图和改后回看。红灯收藏家需要失败后修复并跑通，周额度满格选守门员。凌晨独自开聊、跨过午夜、深夜在两端切换也分别取证。
- 不根据默认候选顺序、示例名称或他人的结果分配称号。不为了凑齐角色削弱吻合度。不要把分数、入围条件或规则写进称号卡。

每页独立读。标题说一件事，正文一两句，前句点明谁做了什么，后句接一个只有这组数据才讲得通的笑点。大字已给出的数可以不复述。用第三人称，避免假定机主性别。优先两行，每行约 22 个汉字。不要用统计术语讲笑话。

把范围写进主句，例如“那条消息里有‘看一下’，Codex 跑了 {commands} 条命令”。一个峰值只属于那一轮。**不要把取证过程、免责声明或无法判断的事搬上海报。** 不确定的结论直接删掉。正文不暴露路径、账号、项目名、私人原话。

- 消息高峰写成“最常发消息”，回合时长写成“这一轮历时”。别把相关性写成动机。涉及工具时，写明这几轮里记录了哪些动作。
- 请求或记录数冠军和 Token 冠军分开。Token 大字 `{n}` 要配 headline 的万或亿，用原始总数则写 `{total} Token`。缓存占比指输入。金额只写一项，优先机主给的实付，只有日志价格时称“估价”。没价格就跳过。
- 工具、模型、回合与模型调用分别计数。提到模型用本条 `{model}` 或 `{second}` 等。对话模型不能代替生图模型。时间只用本条可用字段。`clock.gap` 用 `{requestDays}` 限定范围，`clock.hit` 仅在有 `{usageTime}` 和 `{elapsed}` 时才描述同一轮等待。
- 把稿子保存为目录内的 `draft.json`。只用候选的真实 id。所有数据引用都写成 `{字段名}`，仅可用本条 fields 的键，不能手填数字。标题纯文字最多 18 字符，正文展开后不超过 76 字符、三行。称号最多 9 字符，签名展开后最多 42 字符、两行。签名带变量时设 `personaFact` 指向已选故事，否则省略。
- 按称号的笑点从 `brief --editor` 的 portraits 里选一幅，把编号写入 `persona.portrait`。用 `dear-human portraits` 可单独查看角色。自拟称号也选能对应的动作和道具。故事默认省略 `art`，有明确指定再填。

```json
{
  "version": 1,
  "persona": {"name": "周末合伙人", "portrait": "weekend", "tagline": "这台电脑周末也亮了 {weekends} 格。"},
  "personaFact": "annual.days",
  "stories": [
    {"id": "annual.days", "title": "周末也来打卡", "body": "最长连签 {streak} 天。\n日历还没翻页，周末先被征用了。"}
  ]
}
```

## 成片

选最有趣的一页，用 `dear-human compose --editor --dir "报告目录" --page N --open` 读取该目录的 `draft.json`，自动审稿并生成离线 HTML、称号卡和这页海报。封面算第 1 页，N 从 2 开始。无图形界面或用户不想打开时省略 `--open`。也可用 `--draft -` 从标准输入传稿，成功后会保存草稿。

核对 `pages` 的文案和插图，查看 `titleCheck` 的依据及其故事是否入选。逐条修复 errors，核实 warnings 后重跑成片命令。只审稿不生成时用 `dear-human review --dir "报告目录" --draft "报告目录/draft.json"`。改稿只改草稿，避免直接运行 `run` 或无参数的 `compose` 改用默认稿。

交付返回的 `html`、`badge` 和 `poster` 本地文件，检查实际导出图。按需用 `dear-human export --dir "报告目录" --page all` 导出全部图，单张用页码、badge、calendar 或 receipt。只要故事卡时排除封面、小票、称号和加映。

离线 HTML 包含额外明细。只在用户有分享意图时用 `dear-human publish --dir "报告目录"` 预览公开范围。单页用 `--page N`，只隐藏小票金额用 `--page receipt --hide-cost`（缺少 `--confirm` 时只预览）。仅在用户明确授权目标域名和内容范围后才加 `--url` 和 `--confirm`。不上传事实文件、草稿或删除凭据。
