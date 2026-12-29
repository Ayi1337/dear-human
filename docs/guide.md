# 使用指南

第一次用请先看[项目首页](../README.md)，这里只写首页放不下的细节。

命令都在项目根目录里运行。如果已经装好了 `dear-human` 命令，可以用它代替下文的 `node dist/cli.js`。全部参数见 `node dist/cli.js --help`。

## 报告放在哪

自己跑的年报在 `~/.dear-human/2026/`。同一年再跑一次会覆盖上一份，想留着旧的，用 `--dir` 给新的换个目录。

AI 助手做的年报不在这里。它每次都新建一个 `~/.dear-human/2026-xxxxxx/`，后缀随机，所以导出或改稿时只写 `--year` 找不到它，得用 `--dir` 指过去。下文命令里的 `"报告目录"` 就是 `wrapped.html` 所在的那个文件夹。

| 文件 | 是什么 |
|---|---|
| `wrapped.html` | 年报，带着每天的明细，留给自己看 |
| `share.html` | 可以[放到网上](#放到网上)的版本，导出后才有 |
| [`facts.json`](../schema/facts.schema.json) | 统计结果。原始日志清掉以后，靠它还能改稿 |
| [`draft.json`](../schema/draft.schema.json) | 你或 AI 写的稿子 |
| [`wrapped.json`](../schema/wrapped.schema.json) | 填好数字的成稿 |
| `cache.sqlite` | 缓存，删掉只会让下次统计慢一点 |

## 看年报

点封面上的「播放年报」会自动连播，也可以自己一页页翻。电脑上用方向键翻页，空格暂停，R 重播这一页，F 跳过动画直接看结果。手机上左右滑。不想看动画，可以在右上角的目录里切到静态海报。

目录里的「年度明细」能按月份、模型和工具查数字，点月榜上的某个月，还能看当月用了哪些模型。「加映」是没排进主线的故事。

## 存成图片

看到喜欢的一页，点右上角的「保存图片」。要一次存很多张，或者让 AI 帮你存，用命令更方便：

```sh
node dist/cli.js export --dir "报告目录" --page 2
```

`--page` 后面除了页码，还可以写这些：

| 写法 | 导出什么 |
|---|---|
| `badge` | 称号卡，不写 `--page` 时也是它 |
| `receipt` | 年度小票，加 `--hide-cost` 隐去金额 |
| `calendar` | 每月用了哪些模型的月历 |
| `extra-1` | 第一张加映 |
| `all` | 全部图片，存进新建的 `images-*` 文件夹 |

封面算第 1 页，所以第一个故事是第 2 页。`all` 里有带金额的小票，发之前挑一挑。内置示例没有逐日数据，导不出月历和加映，想试这两样可以用[模拟日志](#模拟日志)。

图里有字显示不出来时，把环境变量 `DEAR_HUMAN_FONT_FILE` 设成一个中文字体文件的路径，再导一次。

## 放到网上

```sh
node dist/cli.js export --dir "报告目录" --page web --hide-cost
```

它会在报告目录里生成 `share.html`。图片和字体都打包在这一个文件里，传到自己的服务器或 GitHub Pages 就能打开。文件有几 MB 到十来 MB，服务器慢的话，第一次打开要等一会儿。

`share.html` 只有主线故事、小票和称号，没有明细页和加映。`--hide-cost` 会再去掉小票上的金额和讲费用的故事，不介意公开可以不加。

上传前自己先看一遍，拿到链接的人能看到故事里的所有数字，比如 Token 总数和常用模型。考勤表虽然不写每天的次数，也看得出你哪几天在用、用得多不多。

网页顶部的 GitHub 图标通往这个仓库。左下角还有个「制作同款」，点开是仓库地址和一段可以复制的话。网页里写了不让搜索引擎收录，但管不住别人转发。想加密码或者有效期，要在你的服务器上设置。不想再公开时，从服务器上删掉这个文件。

## 改稿

最省事的办法是把报告目录和 [SKILL.md](../skills/dear-human/SKILL.md) 发给 Codex 或 Claude Code，告诉它想改什么。想自己写，分两步：

```sh
node dist/cli.js brief --dir "报告目录"
# 看完选题，把稿子存成 报告目录/draft.json，再生成
node dist/cli.js compose --dir "报告目录" --page 2 --open
```

`brief` 会列出有哪些故事、每个故事能用哪些数字，加 `--all` 看全部。`compose` 先检查稿子，有错就停下来告诉你是哪一页，没错才生成网页、称号卡和第 2 页的海报。

稿子里不能直接写数字，要写成 `{n}`、`{commands}` 这样的字段，由程序来填，这样改来改去也不会和统计结果对不上。如果删掉的故事正好是称号签名引用的那个，记得把 `personaFact` 和签名一起换掉。配图一般不用管，程序会按内容选。想指定的话，称号写在 `persona.portrait`，故事写在 `art`。

程序会拦下常见的路径、邮箱和密钥，但认不出项目名，所以发出去之前还是要自己读一遍。

经常改稿的话，可以把写稿指南装成 Skill，以后在 Codex 里说一句「用 `$dear-human` 做年报」。Skill 用的是当前目录里的程序，装好后别挪动仓库。

```sh
node dist/cli.js skill install
# Claude Code 装到这里
node dist/cli.js skill install --target ~/.claude/skills
```

## 数据来源

默认会把下面这些地方都找一遍，没装的工具自动跳过。只想看其中几个，写成 `--sources codex,claude`。

| 工具 | 短名 | 读取位置 |
|---|---|---|
| Codex | `codex` | `~/.codex` |
| Claude Code | `claude` | `~/.claude`、`~/.config/claude` |
| Cursor | `cursor` | `~/.cursor`、编辑器的本地数据库 |
| GitHub Copilot | `copilot` | `~/.copilot`、VS Code 的聊天记录 |
| Cline | `cline` | `~/.cline`、编辑器扩展的数据目录 |
| Roo Code | `roo` | 编辑器扩展的数据目录 |
| Kilo Code | `kilo` | `~/.local/share/kilo`、编辑器扩展的数据目录 |
| Antigravity | `agy` | `~/.gemini/antigravity`、`~/.gemini/antigravity-cli` |
| Grok Build | `grok` | `~/.grok` |
| DeepSeek Harness | `deepseek` | `~/.dsh` |
| Gemini CLI | `gemini` | `~/.gemini/tmp` |
| Qwen Code | `qwen` | `~/.qwen` |
| Kimi Code | `kimi` | `~/.kimi`、`~/.kimi-code` |
| Pi | `pi` | `~/.pi/agent` |
| OpenClaw | `openclaw` | `~/.openclaw` |
| Factory Droid | `droid` | `~/.factory` |
| Amp | `amp` | `~/.local/share/amp` |
| Codebuff | `codebuff` | `~/.config/codebuff`、`~/.config/manicode` |
| OpenCode | `opencode` | `~/.local/share/opencode` |
| Goose | `goose` | `~/.local/share/goose`、系统的应用数据目录 |
| Hermes | `hermes` | `~/.hermes` |
| ZCode | `zcode` | `~/.zcode` |
| WorkBuddy | `workbuddy` | `~/.workbuddy`、`~/.workbuddy-ai` |
| Trae CLI | `trae` | `~/.trae/cli` |
| CC Switch | `cc-switch` | `~/.cc-switch` |
| Magpie | `magpie` | `~/.config/magpie` |
| T3 Code | `t3` | `~/.t3` |

你要是用 `CODEX_HOME`、`CLAUDE_CONFIG_DIR` 这类变量改过工具的目录，程序会跟着找过去。

如果年报里少了某个工具，或者数字看着不对，先看它读到了什么：

```sh
node dist/cli.js inspect --dir "报告目录"
```

`coverage` 列出每个来源读了几个文件、覆盖哪些日期。`files` 是 0，说明没找到日志。`agents` 里 `status` 是 `activity` 或 `metadata` 的工具，日志里只有活动记录，没有用量，所以算不出 Token。

Cursor 的本地记录里不一定有用量。你手上有个人用量 CSV 的话，把它放进 `~/.cursor/`，文件名以 `usage-events` 开头，或者统计时用 `--cursor-csv` 指定。CSV 里有的日子就以它为准。团队导出的 CSV 不会读，因为里面混着别人的用量。

T3 Code 只用来补漏。Codex 和 Claude Code 的日志如果已经清掉，而它的缓存里还留着用量，就从那里补回来。

## 统计口径

**同一笔用量不重复算。** Claude Code 自己记了一份，CC Switch 可能也记了一份，直接相加就重复了。所以每款工具全年只取一份，哪份覆盖的天数多就用哪份，一样多时用 CC Switch。Magpie 的账本不分工具，只能整本拿来比天数。每款工具最后用了哪份，写在 `inspect` 结果的 `primary` 里，想自己指定就在统计时加 `--ledger`。

**活跃天数**看的是用量，当天有一笔就算一天。工具自动发起的调用也算，所以它可能比你真正坐在电脑前的天数多。

**Token** 是新输入、缓存读写和输出的总和。缓存读取往往占大头，内置示例里就占了输入的 95.6%，所以总数看着会很大。

**模型排名**比的是请求次数，冠军不一定最费 Token。认不出的型号不显示名字，免得把公司内部的叫法带出来。

**费用**只加日志里写明的美元价格，是估价，不是账单。用 `--paid CNY:123.45` 填上全年实付后，小票就只显示实付。除了 CNY，还支持 USD、EUR、GBP、HKD 和 JPY。

**几点最忙**只看带准确时间的记录。有些来源只存了日期，程序不会去猜是几点。

新模型的发布日期和 Codex 额度的重置时间，来自随代码附带的[事件表](../src/yearbook/events.ts)，出处也写在里面。

## 隐私

统计全在本机完成，程序自己不联网。日志原文不会写进报告目录，留下的是次数、时间、模型名和哈希。如果让 AI 写稿，它会读到选题摘要，这部分内容会经过它的服务商。

加了 `--phrases`，程序才会数「看一下」「谢谢」这类短语，一共 [16 个](../src/collect/turn.ts)，另外会比对哈希，看你有没有把同一句话发过好几遍。

报告目录里虽然没有聊天原文，但有每天用了多少、用的什么模型，所以别整个发给别人。

## 模拟日志

想改代码，又不想动自己的日志，可以先生成一套假的。首页第二排的「短句总导演」就是这么来的，三张海报对应第 2、3、8 页。

```sh
npm run mock -- ./out/mock-home year
node dist/cli.js collect --home ./out/mock-home --year 2026 --tz Asia/Shanghai --until 2027-01-01T00:00:00+08:00 --phrases --dir ./out/mock-report
node dist/cli.js compose --draft examples/mock-letter.json --dir ./out/mock-report
node dist/cli.js export --page all --dir ./out/mock-report
```

`./out/mock-home` 要是已经存在，第一条命令会报错，删掉或换个名字再跑。`--home` 让程序只在这个目录里找日志，不碰你自己的。把 `year` 换成 `quiet`，得到的是一份没有模型和费用的短年报。

调称号规则时，`npm run mock:profiles -- ./out/profiles` 会生成 24 组不同习惯的日志，用 `--home ./out/profiles/P08` 这样的写法挑一组来跑。`./out` 目录要先建好。

## 测试和打包

```sh
npm test
npm pack
```

测试用临时目录里的假日志，不会读你的记录。`npm pack` 会打出一个安装包，装上之后在哪个目录都能用 `dear-human` 命令：

```sh
npm install -g ./dear-human-0.1.0.tgz
dear-human demo --open
```

年报里的字体是[寒蝉全圆体](https://github.com/Warren2060/ChillRound)、[霞鹜文楷](https://github.com/lxgw/LxgwWenKai)和 [Nunito](https://github.com/google/fonts/tree/main/ofl/nunito) 的子集，已按许可要求改名，许可证在 [web/fonts](../web/fonts/)。
