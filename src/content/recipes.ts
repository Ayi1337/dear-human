import type { Draft, Fact } from "../types.js";
import { chapter } from "./chapters.js";

function yearly(h: Fact): Draft["stories"][number] | undefined {
  const v = h.values;
  const item = (title: string, body: string) => ({ id: h.id, title, body });
  switch (h.id) {
    case "annual.days":
      return v.weekends && v.streak > 1
        ? item("AI 全年考勤表", "最长连签 {streak} 天，周末也亮了 {weekends} 格。\n全勤奖颁给键盘。")
        : item(
            "AI 的全年考勤表",
            "这台电脑从 {firstMonth} 月 {firstDay} 日起有用量记录。\n每亮一格，日历就多盖一个章。",
          );
    case "annual.tokens":
      return v.cachePct >= 60
        ? item("这一年，用了多少 Token？", "输入里有 {cachePct}% 来自缓存。\n这台电脑最拿手的科目，复习。")
        : item("全年用了多少 Token？", "这台电脑在 {days} 天里攒下了这些用量。\n小票还在打，打印机已经在找纸。");
    case "annual.model":
      if (!h.model) return;
      if (v.tied) return item("年度模型榜出现并列", "{model} 和另一款模型并列第一。\n这次领奖台得往两边挪一挪。");
      return v.days < v.runnerDays && v.n > v.runnerRecords * 2
        ? item("年度接单王", "{model} 只来了 {days} 天。\n亚军来了 {runnerDays} 天，接单还不到它的一半。")
        : item("年度头号搭档", "{model} 以 {share}% 的记录占比登顶。\n这座奖杯有名字了。");
    case "annual.estimate":
      return item("给 AI 算笔账", "把这一年的 Token 折成美元，\n打印机看完总价，先换了卷纸。");
    case "annual.paid":
      return item("这台电脑的 AI 开销", "这笔实付金额由机主填写。\n账单一到，连计算器都坐直了。");
    case "annual.peak":
      if (v.days < 7) return;
      if (v.morePct && v.month === 12 && v.day === 24)
        return item(
          "平安夜赛过整个月",
          "这一天的 Token 用量，比整个 {priorMonth} 月还多 {morePct}%。\n圣诞老人好歹还有驯鹿。",
        );
      return item(
        "一天刷出全年用量峰值",
        "{month} 月 {day} 日，这台电脑跑出了全年最高用量。\n散热风扇可以上台领奖了。",
      );
    case "annual.month":
      if (v.months >= 3 && v.n >= 35)
        return item("整年最忙的一个月", "{month} 月的 Token 用量排在全年第一。\n这个月像是偷偷多长了几周。");
      return;
    case "annual.records":
      if (v.days >= 2)
        return item(
          "这台电脑有多忙？",
          "有用量的 {days} 天里，平均每天约 {average} 条记录。\n按条打小票，纸卷可能先下班。",
        );
  }
  return;
}

type Recipe = [title: string, body: string, minimum?: number];
const recipes: Record<string, Recipe> = {
  "grok.calls": [
    "聊一轮，开几次会？",
    "Grok 聊完 {turns} 轮，平均每轮调用模型约 {average} 次。\n聊天框里是单聊，后台是圆桌会议。",
  ],
  "cursor.tab": ["给 Tab 键署个名", "这一年提交的代码里，Cursor 把 {n} 行记在了 Tab 键名下。\n键盘上最小的合伙人。"],
  "visual.twice": ["收工之前再看一眼", "有 {n} 轮改完再看图，至少来回两次。\n验收这一步，自己也有下一集。", 2],
  "bill.compRepeat": ["上下文又装不下了", "有 {n} 轮压缩了至少两次上下文。\n最挤的一轮，箱子合上了 {peak} 遍。", 2],
  "work.terminal": ["终端有自己的马拉松", "Codex 共跑了 {commands} 条命令。\n有 {n} 轮，命令数上了两位数。", 3],
  "brevity.dispatch": [
    "按一下，发一单",
    "机主有 {n} 轮只发了一条不超过五个字符的指令。\nCodex 在这些回合里做了 {tools} 个工具动作。",
    3,
  ],
  "habits.rhythm": ["最热闹的钟点", "机主有 {peak} 条消息落在同一个小时段。\n闹钟都想跟着校时。", 0],
  "habits.days": ["日历上的回车键", "机主发过消息的 {n} 天里，周末占 {weekends} 天。\n键盘有自己的排班表。"],
  "chat.inputs": ["聊天框的年终盘点", "这位开发者在 {sessions} 段对话里发了 {n} 条消息。\n回车键申请了一把新椅子。"],
  "mix.contPunct": ["“继续”后面总有下文", "{includes} 条短消息里有“继续”。\n没一条只剩这两个字。", 0],
  "phrases.peek": ["“看一下”", "人类在消息里写了句“看一下”。\nCodex 这一看，跑了 {n} 条命令。", 8],
  "phrases.brief": ["“简单”是个计时单位", "有条消息里写了“简单”，这一轮却花了这么久。\n这个词快要按小时收费了。", 15],
  "phrases.improve": [
    "一次“优化”牵出多少活？",
    "一条提到“优化”的消息，后来跑了 {commands} 条命令。\n终端的工时也值得优化一下。",
    30,
  ],
  "brevity.tinyCost": ["字少，事多", "人类只打了 {chars} 个字符。\nCodex 调了 {tools} 次工具，模型响应了 {n} 次。", 8],
  "brevity.tinyMax": ["短消息，长工单", "这轮需求只有 {chars} 个字符。\n开头惜字如金，结尾像部长篇小说。", 15],
  "agents.children": [
    "AI 也学会了转包",
    "{roots} 段对话，叫来了 {n} 个 AI 助手。\n其中 {grandchildren} 个，还是助手自己招的。",
    4,
  ],
  "agents.maxBurst": ["AI 一口气开了个群", "同一个任务里，这么多助手一起开工。\n单聊框里开出了早高峰。", 2],
  "agents.maxFamily": ["一段对话的 AI 家谱", "同一个对话一路分出了这么多子线程。\n通讯录得单开一页。", 3],
  "scene.film": ["改完看，看完改", "一轮对话里，Codex 看了 {views} 次图。\n光是改完又看，就循环了 {n} 次。", 3],
  "scene.mcp": ["一轮打爆工具热线", "这轮对话里，MCP 工具被调用了 {mcp} 次。\n接线员大概已经认得来电号码。", 10],
  "mix.collision": [
    "“只是”和“全部”打了一架",
    "同一条需求里，既有“只是”，又有“全部”。\n改了 {files} 个文件。“全部”赢了。",
    2,
  ],
  "retry.recover": [
    "同一条命令，先红后绿",
    "命令报错，Codex 改完文件再跑一遍。\n有 {n} 轮，它就这么把红灯跑成了绿灯。",
  ],
  "time.maxGapDays": [
    "一段对话隔多久能续上？",
    "这段对话等了这么久才等到下一句。\n“上回书说到”差点改成“据考古发现”。",
    3,
  ],
  "time.allHours": [
    "每个钟点都有人开场",
    "把整年的输入叠到一天，每个小时都能找到记录。\n时钟转了一圈，愣是没找到空位。",
  ],
  "habits.splitDays": ["同一天的早场和夜场", "凌晨五点前出现过输入，晚上十点后又有消息。\n月亮赶了两场。"],
  "time.overtime": ["咖啡还没凉，下一轮又来了", "上轮计时至少十分钟，下一轮在一分钟内就开了。\n中场休息只够吹吹咖啡。"],
  "time.returnTrip": [
    "刚切走，又切回来了",
    "从一段对话切到另一段，下一轮又回到原处。\n聊天窗口像极了刚关上的冰箱。",
    2,
  ],
  "files.temporary": ["有些文件活不过一轮", "这些文件在同一轮里建好又删掉。\n连那句“好了”都没等到。"],
  "work.mostTools": [
    "一轮对话，身兼数职",
    "这轮有 {commands} 条命令、{views} 次看图、{web} 次搜索。\n工牌背面也写满了。",
    10,
  ],
  "claude.compress": ["前情提要也要压缩", "Claude 有 {auto} 次自动压缩、{manual} 次手动压缩。\n翻篇也是一门手艺。"],
  "claude.maxChildren": [
    "这段对话人手充足",
    "同一段 Claude Code 对话，陆续叫来这么多助手。\n主助手点名，得点到中午。",
    5,
  ],
  "claude.crew": ["一个文件挤满了人", "这些身份都读过或改过同一个路径。\n文件门口该放台取号机了。", 2],
  "history.extraDays": [
    "Claude 的隐藏出勤表",
    "Claude Code 自己只记得 {nativeDays} 天。\n翻开 CC Switch 的账单，又找回 {n} 天。",
  ],
  "route.saved": ["上一次没接通，下一棒接住了", "前一次尝试没成功，换下一棒跑通了。\n一场接力赛藏进了加载圈。"],
  "route.recordTries": ["一次请求换了几趟车？", "这是单次网关请求的最多尝试次数。\n光看站台就够写游记了。", 3],
  "proxy.priceMask": ["一次请求，三张名片", "请求、记录和计价的模型名各不相同。\n点单员和收银员需要对一下名单。"],
  "proxy.busyHour": ["限流最多的钟点", "在有记录的小时里，这个时段限流比例最高。\n叫号机也想午休了。", 0],
  "mix.thankTools": [
    "“谢谢”是下班口令",
    "人类有 {cases} 次在短消息里说了“谢谢”。\n这几次，Codex 连工具箱都没打开。",
    0,
  ],
  "time.lateDays": ["凌晨五点前的来客", "这些日子，凌晨五点前就有了输入记录。\n月亮也算是个熟面孔了。"],
  "claude.maxEdit": ["同一个文件改了又改", "同一文件路径收到过这么多次 Edit 请求。\n橡皮比铅笔短了一截。", 2],
  "claude.bash": [
    "Claude 和终端有多熟？",
    "这是 Bash 调用次数。同期询问用户的工具用了 {ask} 次。\n终端成了常用联系人。",
  ],
  "work.solo": [
    "一句开场白，百次动作",
    "这些回合只有一条用户消息，后面却跟了至少一百个动作。\n剩下都是 AI 的单口专场。",
  ],
  "work.partial": ["有开头，没找到片尾", "这些对话片段只有开头，没有明确的收尾记录。\n悬念留给下一位考古学家。"],
  "time.interrupted": ["那些被按下暂停的回合", "这些回合收到了中断信号。\n正片还没播完，先留下了预告片。"],
  "work.turns": ["一年开了多少轮对话？", "每次提问，都可能让光标再往后挪一点。\n这些回合都留下了完成记录。"],
  "claude.sessions": ["Claude 留下的对话", "这一年，Claude 存下了这么多段会话。\n翻完目录，滚动条都瘦了一圈。"],
  "route.requests": ["网关攒下多少张小票？", "这是本机网关能对上终局的请求数。\n收银机把每笔小票都收好了。"],
  "retry.firstFail": ["开场报错，收尾跑通", "第一条命令结果是失败，最后一条却成功。\n片头和片尾像是两个季节。"],
  "scene.gallery": ["这轮生图有多忙？", "除了生图，这轮还记下了 {views} 次看图。\n质检部申请把椅子换成跑步机。", 5],
  "time.streak": ["连续开聊的最长纪录", "这些日子每天都开过新回合。\n连签奖励是第二天还能再来。", 2],
  "bill.cacheShare": ["前情提要读了又读", "逐条响应的输入里，这些来自缓存读取。\n老熟人了，今天又读一遍。", 25],
  "bill.biggestCalls": ["一个气泡背后有多少回应？", "单轮里，后台收到了这么多次模型响应。\n难怪打印小票得用卷纸。", 10],
  "claude.historyDays": ["输入记录里的活跃日", "从 Claude 的输入记录里，能数出这么多天。\n日历盖了章，正文留在原地。"],
  "claude.cacheDays": ["活动缓存也有日历", "有些开场白找不到了。\n活动缓存还替 Claude 圈着日子。"],
  "history.archive": ["小票还留在收银机里", "CC Switch 替 Claude 记下了 {days} 个日期。\n有时收银机比聊天框更念旧。"],
  "history.mirrors": ["这笔账差点算重", "这些明细可能是别处用量的副本。\n计算器暂时收起了加号。"],
  "history.trueProxy": ["网关的年度打卡记录", "这些请求都在 CC Switch 留下了记录。\n这叠小票够装订成册了。"],
  "time.quickReturn": ["上一轮才结束，又开聊了", "同一段对话，上轮结束十秒内就开了下一轮。\n片尾字幕白做了。"],
  "visual.samePath": ["同一张图，看了又看", "这是同一轮查看同一路径的最高纪录。\n文件名没动，内容可说不准。", 3],
  "work.maxRepeats": ["回车键能攒积分吗？", "同一轮、同一目录，同一条命令最多执行了这么多次。\n换口锅应该够了。", 4],
  "time.mostThreads": ["这天开了几桌对话？", "同一天，这么多段对话都开过回合。\n服务员得先记下桌号。", 2],
  "brevity.moreAfterAction": [
    "AI 已经动手，又来了补充",
    "这些回合里，工具刚忙起来，聊天框又亮了。\n最紧张的动画是“对方正在输入”。",
  ],
};

export const recipe = (h: Fact) => {
  if (h.source === "annual") return yearly(h);
  if (h.source === "yearbook") return chapter(h);
  const r = Object.hasOwn(recipes, h.id) ? recipes[h.id] : undefined;
  if (!r || h.values.n < (r[2] ?? 1)) return;
  if (h.id === "agents.children" && !h.values.grandchildren)
    return {
      id: h.id,
      title: "对话框开成了群聊",
      body: "有 {roots} 段对话派过活，共叫来 {n} 个助手。\n一个聊天框，倒是坐得下。",
    };
  if (h.id === "time.allHours" && h.values.n !== 24) return;
  if (h.id === "mix.contPunct" && (h.values.n !== 0 || h.values.total < 30)) return;
  if (h.id === "mix.thankTools" && h.values.n !== 0) return;
  return { id: h.id, title: r[0], body: r[1] };
};
export function suggested(all: Fact[], limit = 8, anchor?: string) {
  const facts = new Map(all.map((h) => [h.id, h]));
  const chosen: Fact[] = [];
  const used = (h: Fact) => chosen.some((t) => t.group === h.group || (h.episode && t.episode === h.episode));
  const ending = facts.get("mix.thankTools");
  const coda = ending && recipe(ending) && (limit > 1 || !anchor || anchor === ending.id) ? ending : undefined;
  const pair = ["clock.gap", "clock.hit"].map((id) => facts.get(id)).filter((t): t is Fact => !!t);
  const detailEnd = pair.length === 2 && limit >= 12 ? pair : [];
  const target = limit - (coda ? 1 : 0) - detailEnd.length;
  const first = [
    "annual.days",
    "mix.contPunct",
    "annual.tokens",
    "phrases.peek",
    "book.half",
    "annual.model",
    "month.carousel",
    "month.wait",
    "month.coup",
    "month.twelve",
    "app.list",
    "agents.children",
    "app.brand",
    "grok.calls",
    "cursor.tab",
    "image.census",
    "image.factory",
    "annual.peak",
    "clock.same",
    "clock.three",
    "clock.outlier",
    "scene.film",
    "launch.first",
    "launch.stay",
    "reset.busy",
    "reset.empty",
    "reset.control",
    "brevity.tinyCost",
    "annual.paid",
    "annual.estimate",
    "scene.mcp",
    "mix.collision",
    "retry.recover",
    "time.allHours",
    "time.maxGapDays",
    "claude.compress",
    "history.extraDays",
    "route.saved",
    "annual.records",
    "annual.month",
    "clock.user",
  ];
  const more = all
    .filter((h) => h.source === "yearbook" && h.id !== "clock.hit" && !detailEnd.includes(h))
    .map((h) => h.id);
  const order = [...new Set([...first, ...Object.keys(recipes), ...more])]
    .flatMap((k) => facts.get(k) ?? [])
    .filter((h) => h !== coda && recipe(h));
  const reserve = [...new Set(order.map((h) => h.source))].map((s) => order.find((h) => h.source === s)!);
  const foundations = order.filter((h) =>
    ["annual.days", "annual.tokens", "annual.model", "annual.paid", "annual.estimate", "annual.peak"].includes(h.id),
  );
  const special =
    limit >= 12
      ? order.filter((h) =>
          [
            "month.twelve",
            "month.coup",
            "clock.three",
            "launch.first",
            "app.brand",
            "image.factory",
            "reset.control",
            "phrases.peek",
          ].includes(h.id),
        )
      : [];
  const lead = order.find((h) => h.id === anchor);
  if (lead) chosen.push(lead);
  for (const h of [...foundations, ...reserve, ...special, ...order]) {
    if (chosen.length >= target) break;
    if (!used(h)) chosen.push(h);
  }
  chosen.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  chosen.push(...detailEnd);
  if (coda) chosen.push(coda);
  return chosen;
}
