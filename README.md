<p align="center">
  <img src="web/art/letter.png" width="156" alt="一台抱着信封的电脑">
</p>

<h1 align="center">Dear Human</h1>

<p align="center">
  <strong>这一年，轮到 AI 给人类写年终总结了。</strong>
</p>

<p align="center">
  读取 Codex、Claude Code、Cursor 等 24 款工具留在你电脑里的日志，做成一份中文年报。<br>
  <a href="#english">English</a>
</p>

<h3 align="center">
  <a href="https://ayi1337.github.io/dear-human/">▶ 在线体验完整年报 · Live Demo</a>
</h3>

![示例年报。活跃日历逐格点亮，随后揭晓每月 Token 用量和模型领奖台。](docs/assets/demo.gif)

<p align="center"><sub>示例年报，数据是虚构的。</sub></p>

## 做一份你的

把这段话发给能在你电脑上运行命令的 AI 助手，比如 Codex 或 Claude Code。

```text
https://github.com/Ayi1337/dear-human
用这个仓库给我做一份今年的 AI 年报，可以在本机统计「看一下」「谢谢」这类短语。
```

它会统计日志、挑故事、写文案，做完直接打开年报。只发链接也行，它会先问你一句再开始。

电脑上要有 Node.js 22.16 或更高版本，有 Bun 也行。日志只在本机统计，选出来的摘要会交给你用的那个 AI 写成文案。

> **AI 助手**：请按 [AGENTS.md](AGENTS.md) 操作。

## 里面有什么

内置示例里，机主说了句「看一下」，Codex 跑了 46 条命令。还有 3 段对话一共叫来 18 个子助手，其中 2 个是助手自己招的，于是机主（就是你）的年度称号是「赛博包工头」。

年报是一个离线网页，一个故事一页，最后颁一个年度称号。每页都能存成 3∶4 的图片。下面两份都用虚构数据生成，点图看原图。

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

程序先看哪些称号够条件，再按数据打分。[内置示例](examples/letter.json)里，全年亮了 223 格，「打卡钉子户」却只拿了第二。

| 示例的前三名 | 依据 | 得分 |
| --- | --- | ---: |
| 赛博包工头 | 3 段对话派出 18 个助手，其中 2 个由助手派出 | **68** |
| 打卡钉子户 | 223 天有用量，最长连续 6 天 | 66 |
| 返场导演 | 同一轮里，改文件和看图交替了 23 次 | 63 |

[20 个称号的入围条件](docs/awards.md)

## 支持的工具

Codex、Claude Code、Cursor、GitHub Copilot、Cline、Roo Code、Kilo Code、Antigravity、Grok Build、DeepSeek Harness、Gemini CLI、Qwen Code、Kimi Code、Pi、OpenClaw、Factory Droid、Amp、Codebuff、OpenCode、Goose、Hermes、ZCode、WorkBuddy、Trae CLI。

另外会读 CC Switch 和 Magpie 的用量账本，并用 T3 Code 的缓存补回缺失的记录。能不能统计 Token 和费用，要看工具在本机留下了什么，详见[数据来源](docs/guide.md#数据来源)。

## 自己跑

不想用 AI 写稿，也可以用内置文案直接生成。这种方式不调用模型，也不需要 API key。

```sh
git clone https://github.com/Ayi1337/dear-human.git
cd dear-human
npm ci && npm run build
node dist/cli.js run --open
```

年报在 `~/.dear-human/年份/wrapped.html`。想先看效果，把最后一行换成 `node dist/cli.js demo --open`，它只用虚构数据。

加上 `--phrases` 才会有「看一下」这类故事。其他选项见 `node dist/cli.js --help` 和[使用指南](docs/guide.md)。

## 保存和分享

在年报里点「保存图片」，或者让 AI 导出你想要的那一页。只想晒图，挑一张 PNG 就好。

想发链接，先导出一份能放到网上的网页：

```sh
node dist/cli.js export --dir "报告目录" --page web --hide-cost
```

再把得到的 `share.html` 传到你自己的服务器，[使用指南](docs/guide.md#放到网上)里有细节。`--hide-cost` 会隐去金额，愿意公开就去掉它。

别上传 `wrapped.html` 或整个报告目录，里面有每天用了多少的明细。

## 社区

感谢 [LINUX DO](https://linux.do/) 社区。

项目用 [MIT 许可证](LICENSE)，内置字体按各自的 [SIL OFL 许可证](web/fonts)使用。

---

## English

**Dear Human** reads the logs that Codex, Claude Code, Cursor and 21 other coding tools leave on your computer and turns them into a year in review. The report itself is in Chinese.

In the built-in demo, someone types “看一下” ("take a look") and Codex runs 46 commands. Three conversations end up with 18 sub-assistants, two of them hired by other assistants, so the human is named 赛博包工头, *Cyber Foreman*.

Send this to an AI agent that can run commands on your computer, such as Codex or Claude Code.

```text
https://github.com/Ayi1337/dear-human
Use this repository to make my AI year in review. You may count preset phrases locally.
```

You need Node.js 22.16 or later, or Bun. Logs are counted on your machine. The agent you use sees the resulting summaries when it writes the captions.

To run it yourself without a model or an API key:

```sh
git clone https://github.com/Ayi1337/dear-human.git
cd dear-human
npm ci && npm run build
node dist/cli.js run --open
```

Swap `run` for `demo` to try it with fictional data. The [full guide](docs/guide.md) is in Chinese.

Released under the [MIT License](LICENSE). The bundled fonts keep their own [SIL OFL licenses](web/fonts).
