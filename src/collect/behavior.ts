import { Book, count, groups, maxBy, percent, unique } from "./book.js";
import { dictionary, high, type Life, type Turn } from "./turn.js";
import { Period } from "./io.js";

type Offer = ReturnType<Book["at"]>;
const all = (t: Turn) => t.tools;
const ms = (t: Turn) => t.duration ?? 0;
const seconds = (t: Turn) => Math.floor(ms(t) / 1000);
const duration = (t: Turn) => (ms(t) ? { seconds: seconds(t) } : ({} as Record<string, number>));
const short = (t: Turn) => t.plain && t.chars <= 5;
const one = (t: Turn) => t.input.length === 1;
const trace = (t: Turn) => ({
  chars: t.chars,
  messages: t.input.length,
  tools: t.tools,
  files: t.files,
  edits: t.edits,
  commands: t.commands,
  views: t.views,
  images: t.images,
  web: t.web,
  mcp: t.mcp,
  rounds: t.rounds,
  compactions: t.compactions,
  ...duration(t),
});
const matches = (t: Turn, pattern: string) => {
  let i = 0;
  for (const c of t.seq) if (c === pattern[i] && ++i === pattern.length) return true;
  return false;
};
type Metric = [string, string, string, string, (t: Turn) => number];
type Pattern = [string, string, string, (t: Turn) => unknown];

function extremes(offer: Offer, list: Turn[], defs: Metric[]) {
  for (const [id, g, what, u, k] of defs) {
    const t = maxBy(list, k);
    if (t && k(t) > 0) offer(id, g, what, u, k(t), trace(t), t.episode);
  }
}
function patterns(offer: Offer, list: Turn[], defs: Pattern[]) {
  for (const [id, g, what, fn] of defs) {
    const n = count(list, fn);
    if (n) offer(id, g, what, "个回合", n, { sample: list.length });
  }
}

function language(book: Book, turns: Turn[], scope: string) {
  const plain = turns.filter((t) => t.plain);
  const messages = turns.flatMap((t) => t.input).filter((x) => x.short);
  const say = book.at("codex", `Codex · 本机词表筛选的 ${messages.length} 条短消息，可同轮多条`);
  if (messages.length) {
    const includes = count(messages, (x) => x.words.includes("continue")),
      solo = count(messages, (x) => x.justContinue);
    if (includes)
      say(
        "mix.contPunct",
        "continue",
        "含“继续”的条数与去常用标点后只剩“继续”的条数。只限筛选样本",
        "条只说“继续”",
        solo,
        { includes, total: messages.length },
      );
    say(
      "habits.questionMarks",
      "press",
      "单条短消息的中英文问号数峰值，不等于问题个数",
      "个问号",
      high(messages.map((x) => x.marks)),
    );
    say(
      "talk.ask",
      "press",
      "同一行内包含至少两个中英文问号的短消息数",
      "条追问",
      count(messages, (x) => x.double),
    );
    say(
      "habits.twoSided",
      "polite",
      "同时包含“请”和“直接”的短消息",
      "条消息",
      count(messages, (x) => x.words.includes("please") && x.words.includes("direct")),
    );
  }
  if (!plain.length) return;
  const offer = book.at("codex", `Codex · ${plain.length} 个单条短文本回合，无图片，排除常见粘贴特征`);
  const has = (t: Turn, word: keyof typeof dictionary) => t.input[0].words.includes(word);
  for (const word of ["brief", "peek", "look", "this", "improve", "discuss", "why", "continue", "feasible"] as const) {
    const list = plain.filter((t) => has(t, word)),
      t = maxBy(list, all);
    if (!t) continue;
    const label = dictionary[word];
    const numeric =
      word === "peek" || word === "discuss" ? t.commands : word === "brief" ? Math.floor(ms(t) / 60000) : t.tools;
    const unit = word === "brief" ? "分钟" : word === "peek" || word === "discuss" ? "条命令" : "次动作";
    if (numeric)
      offer(
        "phrases." + word,
        word === "this" ? "mild" : word,
        "含“" + label + "”的单条输入中，动作最多的一轮。只按词面命中，计时可能含等待",
        unit,
        numeric,
        { ...trace(t), cases: list.length },
        t.episode,
      );
  }
  for (const word of ["wonder", "thanks"] as const) {
    const g = plain.filter((t) => has(t, word));
    if (g.length)
      offer(
        word === "thanks" ? "mix.thankTools" : "mix.wonderTools",
        word,
        "含“" + dictionary[word] + "”的单条短文本回合，合计六类工具动作，零值仅限这批记录",
        "次动作",
        g.reduce((s, t) => s + t.tools, 0),
        { cases: g.length },
      );
  }
  const collision = maxBy(
    plain.filter((t) => has(t, "only") && has(t, "all")),
    all,
  );
  if (collision?.files)
    offer(
      "mix.collision",
      "all",
      "同一消息同时含“只是”和“全部”，取动作数最高的那轮的不同变更路径",
      "个文件路径",
      collision.files,
      trace(collision),
      collision.episode,
    );
  patterns(offer, plain, [
    ["mix.directRedo", "redo", "同一条短消息包含“直接”和“重新”", (t) => has(t, "direct") && has(t, "redo")],
    ["mix.mild", "mild", "同一轮含“一下”，且六类工具动作至少一百次", (t) => has(t, "this") && t.tools >= 100],
  ]);
  const copies = groups(
    plain.filter((t) => t.input[0].key),
    (t) => t.input[0].key,
  );
  const most = high(copies.map((g) => unique(g.map((t) => t.thread))));
  if (most > 1)
    offer("habits.copyThreads", "copy", "同一归一化短消息出现的不同线程数峰值，可能包括模板", "个对话", most);
  const pairs = neighbors(turns.filter((t) => t.start));
  const repeat = count(pairs, ([t, q]) => t.plain && q.plain && t.input[0].key && t.input[0].key === q.input[0].key);
  if (repeat)
    book.at("codex", scope)(
      "talk.exactAdjacent",
      "copy",
      "同线程有起始时间的相邻样本中，归一化短文本相同的对数",
      "对复读",
      repeat,
    );
}

const visualPatterns: Pattern[] = [
  ["visual.gallery", "stare", "同轮看图至少二十次，按事件计", (t) => t.views >= 20],
  ["visual.twice", "iterations", "仅保留成功文件变更与看图，连续同类合并，改后看图至少两轮", (t) => t.rounds >= 2],
  ["visual.fci", "iterations", "同轮依次出现成功文件变更、命令和看图，允许穿插其他动作", (t) => matches(t, "fci")],
  ["visual.unseen", "browse", "看过图，没有成功文件变更事件。命令行仍可能写入", (t) => t.views && !t.edits],
  [
    "mix.shortScreen",
    "iterations",
    "单条短文本至多十字符，改后看图至少两轮",
    (t) => t.plain && t.chars <= 10 && t.rounds >= 2,
  ],
  ["visual.generationLoop", "show", "成功生成图片、查看图片、再成功生成的有序事件", (t) => matches(t, "gig")],
  ["visual.mixed", "show", "依次出现成功生成图片、看图、改文件、再看图", (t) => matches(t, "gifi")],
  ["files.temporary", "temp", "回合中同一路径先新增后删除，可能是临时文件", (t) => t.temporary],
  ["files.newEdit", "edit", "同一路径在回合内先新增再更新，也可能是分段写入", (t) => t.addEdit],
  ["files.docsOnly", "docs", "成功变更的路径全部以 .md 结尾，不涵盖其他写盘手段", (t) => t.docsOnly],
  ["mix.noCmd", "silent", "有文件变更、没有 commandExecution 的回合", (t) => t.edits && !t.commands],
  ["mix.slowBurn", "silent", "命令执行至少一百次，且没记录到成功 fileChange", (t) => t.commands >= 100 && !t.edits],
];
const toolPatterns: Pattern[] = [
  [
    "brevity.moreAfterAction",
    "interrupt",
    "按事件顺序，输入后工具已经启动，又有用户消息。未判断追加内容",
    (t) => matches(t, "u") && /u.*[cfmiwg].*u/.test(t.seq),
  ],
  ["mix.multiAskFiles", "interrupt", "用户消息、成功文件变更、后续用户消息发生在同一轮", (t) => matches(t, "ufu")],
  [
    "mix.fourGaps",
    "wall",
    "单条消息至少千字符，未见六类动作，输入可能含粘贴内容",
    (t) => one(t) && t.chars >= 1000 && !t.tools,
  ],
  ["work.solo", "solo", "仅一条用户消息就出现至少一百个工具动作", (t) => one(t) && t.tools >= 100],
  [
    "work.allSix",
    "allTools",
    "同时出现命令、看图、搜索、MCP、成功改文件和生成图片",
    (t) => t.tools && [t.images, t.web, t.mcp, t.commands, t.edits, t.views].every(Boolean),
  ],
  ["work.onlySearch", "search", "六类动作里只有网页搜索", (t) => t.web && t.web === t.tools],
  ["work.bookends", "search", "搜索、改文件、再搜索的有序子序列", (t) => matches(t, "wfw")],
  ["work.researchPics", "search", "搜索之后改文件，再看图，不保证指向同一资源", (t) => matches(t, "wfi")],
  ["work.oversleep", "sleep", "程序等待、收到消息、再次等待的有序子序列", (t) => matches(t, "sus")],
  ["bill.compEdit", "compress", "同轮改文件、压缩上下文、再改文件，不要求同一路径", (t) => matches(t, "fpf")],
  ["agents.tagged", "activity", "主线程出现 subAgentActivity 的回合数，不代表全部派发", (t) => t.seq.includes("a")],
  [
    "brevity.tinyHour",
    "shortTime",
    "无附件短消息至多五字符且回合计时至少一小时，可能含等待",
    (t) => short(t) && ms(t) >= 3600000,
  ],
];
const retryPatterns: Pattern[] = [
  ["retry.recover", "fix", "同一命令同目录失败后，首次成功前有文件变更。只说明先后，不推断修复因果", (t) => t.recover],
  ["retry.single", "fix", "失败、文件变更、同一命令首次成功的回合中，仅有一条用户消息", (t) => t.recover && one(t)],
  ["retry.noRed", "green", "命令至少五十条，没有状态明确失败且退出非零的完整记录", (t) => t.commands >= 50 && !t.red],
  ["retry.firstFail", "green", "仅看有明确结果的命令，首条失败而末条成功，命令可不同", (t) => t.redGreen],
  ["retry.mixedFi", "double", "有严格恢复链，且改后看图至少两轮", (t) => t.recover && t.rounds >= 2],
  ["mix.serpentine", "double", "同回合出现命令恢复和上下文压缩，无先后要求", (t) => t.recover && t.compactions],
];

function behavior(offer: Offer, a: Turn[]) {
  patterns(offer, a, [...toolPatterns, ...visualPatterns, ...retryPatterns]);
  const heavy = count(a, (t) => t.commands >= 10);
  if (heavy)
    offer("work.terminal", "shellVolume", "单轮至少十条命令，commands 为全部完成回合的命令总数", "轮命令密集", heavy, {
      sample: a.length,
      commands: a.reduce((s, t) => s + t.commands, 0),
    });
  const sent = a.filter((t) => short(t) && t.chars > 0 && t.tools > 0);
  if (sent.length)
    offer(
      "brevity.dispatch",
      "tinyDispatch",
      "整轮只有一条不超过五字符的无图消息且有工具动作，heavy 为动作至少二十次的轮数",
      "轮短指令",
      sent.length,
      { sample: a.length, heavy: count(sent, (t) => t.tools >= 20), tools: sent.reduce((s, t) => s + t.tools, 0) },
    );
  extremes(offer, a, [
    ["brevity.imageMax", "attach", "单回合用户消息图片块数峰值，未按内容去重", "个图片附件", (t) => t.attachments],
    [
      "brevity.mostMessages",
      "interrupt",
      "单回合用户类消息数峰值，可能含应用附加记录",
      "条消息",
      (t) => t.input.length,
    ],
    [
      "scene.film",
      "film",
      "成功变更 F 和看图 I 连续同类折叠后，FI 出现次数的峰值。两者未必指同一资源",
      "轮改完再看",
      (t) => t.rounds,
    ],
    ["visual.samePath", "stare", "同一图片路径单回合的查看峰值，文件内容可能变化", "次查看", (t) => t.repeatView],
    ["scene.gallery", "show", "同轮图片生成完成事件数峰值，生成与查看次数不能一一对应", "次生成", (t) => t.images],
    ["files.temporaryPeak", "temp", "一轮中先创建后删除的不同路径数峰值", "个路径", (t) => t.temporary],
    ["files.rewriteMax", "edit", "一个路径单回合的成功变更项数峰值，不是行数", "次变更", (t) => t.repeatPath],
    ["mix.samePathFive", "edit", "一轮中每个变更至少五次的路径数峰值", "个路径", (t) => t.fivePaths],
    [
      "files.maxDeleted",
      "remove",
      "单回合收到成功删除操作的不同路径数峰值，不断言永久删除",
      "个路径",
      (t) => t.deleted,
    ],
    ["files.maxMultiType", "types", "一轮文件变更里不同非空短后缀的峰值，后缀不等同于语言", "种后缀", (t) => t.types],
    ["files.multiDirFiles", "types", "同一轮成功文件变更涉及的不同父目录数峰值", "个目录", (t) => t.dirs],
    ["scene.replay", "roller", "一轮里命令失败到首次成功前出现文件变更的完整链数峰值", "次转绿", (t) => t.recover],
    ["retry.maxRun", "red", "明确成败的命令结果里，最长连续失败串，允许夹杂其他工具", "次连红", (t) => t.redStreak],
    [
      "scene.red",
      "red",
      "同一命令和目录下成功前或回合结束前的累计失败峰值，可能含轮询",
      "次失败",
      (t) => t.repeatedFail,
    ],
    ["work.maxRepeats", "poll", "同目录同一命令单轮重复执行峰值，包含正常轮询", "次执行", (t) => t.repeatCmd],
    ["work.mostTools", "big", "单轮最多的六类动作，含命令、看图、MCP、网页搜索、成功文件变更和生成图片", "个动作", all],
    ["work.maxMcpServers", "hotline", "一个回合里出现过的 MCP 服务数峰值", "个服务", (t) => t.serverCount],
    ["scene.mcp", "hotline", "单轮同服务同 MCP 工具调用数峰值，包括失败和轮询", "次打给同一工具", (t) => t.repeatMcp],
    [
      "work.mostSleep",
      "sleep",
      "单回合 sleep 程序等待事件数峰值，不代表用户睡眠",
      "次等待",
      (t) => t.seq.split("s").length - 1,
    ],
    [
      "time.hoursMost",
      "film",
      "回合计时最长的完整分钟数，包含程序等待和可能的暂停",
      "分钟",
      (t) => Math.floor(ms(t) / 60000),
    ],
  ]);
  extremes(
    offer,
    a.filter((t) => t.attachments > 0),
    [
      [
        "visual.maxAttachedFeedback",
        "attach",
        "带图片附件的回合里，查看图片事件次数峰值，未必在看附件",
        "次看图",
        (t) => t.views,
      ],
    ],
  );
  extremes(offer, a.filter(one), [
    ["work.singleMost", "whale", "仅一条用户消息的回合中，六类动作总数峰值", "个动作", all],
  ]);
  extremes(offer, a.filter(short), [
    ["brevity.tinyMax", "fiveTools", "单条无附件短文本不超过五字符的回合中，动作数峰值", "个动作", all],
  ]);
  extremes(
    offer,
    a.filter((t) => t.files === 1),
    [["mix.oneFileMax", "edit", "只变更一个文件路径时，变更项数峰值", "次点名", (t) => t.repeatPath]],
  );
  const hot = maxBy(a, (t) => t.rounds);
  if (hot?.rounds)
    offer(
      "visual.maxCycles",
      "film",
      "改后看图轮数最多的回合中，成功文件变更事件数",
      "次改动",
      hot.edits,
      trace(hot),
      hot.episode,
    );
  if (a.some((t) => t.md))
    offer(
      "mix.md",
      "docs",
      "只比较 Markdown 和 Python 的变更路径次数，轮内同路径去重，不代表行数",
      "次 Markdown",
      a.reduce((s, t) => s + t.md, 0),
      { py: a.reduce((s, t) => s + t.py, 0) },
    );
  if (a.some((t) => t.recover))
    offer(
      "retry.total",
      "fix",
      "同一命令同目录，失败后编辑、首次成功计一次。成功后即重置",
      "次转绿",
      a.reduce((s, t) => s + t.recover, 0),
      { multiple: count(a, (t) => t.recover >= 2) },
    );
  if (a.some(short))
    offer(
      "brevity.tinyBig",
      "shortTime",
      "单条无附件短文本在五字符以内，出现至少二十个工具动作",
      "个回合",
      count(a, (t) => short(t) && t.tools >= 20),
      { sample: count(a, short) },
    );
  if (a.some((t) => t.compactions))
    offer(
      "bill.compRepeat",
      "compress",
      "同一回合压缩上下文至少两次",
      "个回合",
      count(a, (t) => t.compactions >= 2),
      { peak: high(a.map((t) => t.compactions)) },
    );
}

function neighbors(list: Turn[]) {
  return groups(list, (t) => t.thread).flatMap((g) => {
    const a = g.sort((t, q) => t.start - q.start);
    return a.slice(1).map((q, i) => [a[i], q] as const);
  });
}
function live(lives: Life[]) {
  const changes = lives
    .filter((t) => t.start && t.end > t.start)
    .flatMap((t) => [[t.start, 1, t.thread] as const, [t.end, -1, t.thread] as const])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const active = new Map<string, number>();
  let result = 0;
  for (const [, sign, id] of changes) {
    const next = (active.get(id) ?? 0) + sign;
    if (next) active.set(id, next);
    else active.delete(id);
    result = Math.max(result, active.size);
  }
  return result;
}
function timeline(a: Turn[], book: Book, p: Period) {
  if (!a.length) return;
  a.sort((x, y) => x.start - y.start || x.end - y.end);
  const date = (t: Turn) => p.day(t.start),
    hour = (t: Turn) => p.hour(t.start);
  const minute = new Intl.DateTimeFormat("en-US", { minute: "numeric", timeZone: p.zone });
  const days = groups(a, date),
    threads = groups(a, (t) => t.thread);
  const nights = a.filter((t) => hour(t) < 5);
  const crosses = (t: Turn) => p.day(t.end) !== date(t);
  const peak = (ms: number) => {
    let j = 0,
      best = 0;
    a.forEach((t, i) => {
      while (t.start - a[j].start >= ms) j++;
      best = Math.max(best, i - j + 1);
    });
    return best;
  };
  const save = book.at("codex", `Codex · ${a.length} 个起止完整的回合 · ${p.zone}`);
  const put = (id: string, g: string, basis: string, unit: string, n: number, extra: Record<string, number> = {}) => {
    if (n) save(id, g, basis, unit, n, extra);
  };
  put("time.allHours", "clock", "记录覆盖到的开场小时档，跨日期累计，不指连续在线", "个小时档", unique(a.map(hour)));
  put("time.lateDays", "night", "从零点到五点前开始过回合的当地日期数", "个夜晚", unique(nights.map(date)), {
    turns: nights.length,
  });
  put(
    "time.lateNew",
    "night",
    "最早可见的有计时回合开始于凌晨五点前的线程数",
    "段对话",
    count(threads, (g) => hour(g[0]) < 5),
  );
  put(
    "time.latePeak",
    "night",
    "单个日期凌晨五点前的开场回合数峰值",
    "个回合",
    high(days.map((g) => count(g, (t) => hour(t) < 5))),
  );
  put(
    "habits.splitDays",
    "bothEnds",
    "同一当地日期，凌晨五点前和晚上十点后都开过回合",
    "天",
    count(days, (g) => g.some((t) => hour(t) < 5) && g.some((t) => hour(t) >= 22)),
  );
  put(
    "time.midnightMinute",
    "clock",
    "在当地午夜零点零分这整分钟开始的回合",
    "次",
    count(a, (t) => hour(t) === 0 && Number(minute.format(t.start)) === 0),
  );
  put("time.crossMidnight", "cross", "起止落在不同当地日期的回合", "个回合", count(a, crosses));
  put(
    "mix.midnightOverlap",
    "cross",
    "跨过午夜，且同轮改文件后看图至少两轮",
    "个回合",
    count(a, (t) => crosses(t) && t.rounds >= 2),
  );
  put(
    "mix.nightDrama",
    "cross",
    "凌晨五点前开场，改文件后看图至少两轮",
    "场",
    count(nights, (t) => t.rounds >= 2),
  );
  put(
    "time.hoursDay",
    "clock",
    "一天最多有几个小时档出现开场，不等于工作时长",
    "个小时档",
    high(days.map((g) => unique(g.map(hour)))),
  );
  let last = 0,
    run = 0,
    longest = 0;
  for (const g of days) {
    const day = Date.parse(date(g[0]) + "T00:00:00Z");
    run = day - last === 86400000 ? run + 1 : 1;
    longest = Math.max(longest, run);
    last = day;
  }
  put("time.streak", "streak", "有计时回合开始的本地日期最长连续段", "天连签", longest);
  put("time.perTen", "burst", "任意十分钟内的最多开场数", "个回合", peak(600000));
  put("time.perHour", "burst", "任意一小时内的最多开场数", "个回合", peak(3600000));
  const adjacent = neighbors(a);
  put(
    "time.maxGapDays",
    "gap",
    "同一线程中相邻入样回合开始时间最大间隔，非离线时长",
    "天",
    Math.round(high(adjacent.map(([t, q]) => q.start - t.start)) / 8640000) / 10,
  );
  put(
    "time.oldThreads",
    "gap",
    "相邻样本开场时间相隔至少一周的线程数",
    "段对话",
    unique(adjacent.filter(([t, q]) => q.start - t.start >= 604800000).map(([t]) => t.thread)),
  );
  put(
    "time.maxActiveDays",
    "series",
    "单线程最多覆盖的不同开场日期，未必连续",
    "天",
    high(threads.map((g) => unique(g.map(date)))),
  );
  put(
    "time.maxThreadTurns",
    "series",
    "同一线程有明确起止时间的回合数峰值",
    "个回合",
    high(threads.map((g) => g.length)),
  );
  put(
    "time.oneShot",
    "series",
    "只看到一个计时回合的线程数，记录可能不全",
    "段对话",
    count(threads, (g) => g.length === 1),
  );
  put(
    "time.returnTrip",
    "switch",
    "全局相邻三回合呈现 A → B → A 的线程切换，窗口可重叠",
    "趟",
    a.filter((t, i) => i >= 2 && t.thread === a[i - 2].thread && t.thread !== a[i - 1].thread).length,
  );
  put(
    "time.mostThreads",
    "switch",
    "同一天开过回合的线程数峰值",
    "段对话",
    high(days.map((g) => unique(g.map((t) => t.thread)))),
  );
  put("time.simul", "parallel", "直接交互计时区间重叠的线程数峰值，非同时请求数", "段对话", live(a));
  put(
    "time.switches",
    "parallel",
    "下一轮在另一个线程中开场，且早于本轮结束的相邻次数",
    "次",
    a.filter((t, i) => i && t.thread !== a[i - 1].thread && t.start < a[i - 1].end).length,
  );
  put(
    "time.mostDirs",
    "dir",
    "一天中不同工作目录最多的个数，目录并非独立项目",
    "个目录",
    high(days.map((g) => unique(g.map((t) => t.dir).filter(Boolean)))),
  );
  put(
    "time.directorySwitches",
    "dir",
    "同一日期，相邻回合目录不同的次数峰值",
    "次",
    high(days.map((g) => g.filter((t, i) => i && t.dir && g[i - 1].dir && t.dir !== g[i - 1].dir).length)),
  );
  put(
    "time.quickReturn",
    "encore",
    "同一线程相邻回合，上轮结束十秒内又有新回合",
    "次返场",
    count(adjacent, ([t, q]) => q.start >= t.end && q.start - t.end <= 10000),
  );
  put(
    "time.overtime",
    "encore",
    "同线程上轮计时至少十分钟，结束后一分钟内又开一轮",
    "次",
    count(adjacent, ([t, q]) => ms(t) >= 600000 && q.start >= t.end && q.start - t.end <= 60000),
  );
}
function team(book: Book, edges: Map<string, string>, life: Life[]) {
  if (!edges.size) return;
  const size = new Map<string, number>(),
    roots = new Map<string, number>();
  let grandchildren = 0;
  for (const [child, parent] of edges) {
    let node = parent;
    const visited = new Set([child]);
    while (edges.has(node)) {
      if (visited.has(node)) return;
      visited.add(node);
      node = edges.get(node)!;
    }
    size.set(parent, (size.get(parent) ?? 0) + 1);
    if (visited.size === 2) grandchildren++;
    roots.set(node, (roots.get(node) ?? 0) + 1);
  }
  const save = book.at("codex", "Codex · 本期创建且有明确派发关系的线程");
  book.overview.codex.squadRoots = count([...roots.values()], (n) => n >= 2);
  const intermediate = [...size.keys()].filter((id) => edges.has(id));
  save(
    "agents.children",
    "org",
    "显式父子边按子线程去重。二级由子线程继续派发，不代表并行数",
    "个子 Agent",
    edges.size,
    { grandchildren, roots: roots.size },
  );
  if (intermediate.length) {
    save("agents.middlemen", "org", "既是子节点，又有下级的不同线程", "位中层", intermediate.length);
    save(
      "agents.nestedMax",
      "org",
      "有上级的子线程直接派发数量峰值",
      "个下级",
      high(intermediate.map((id) => size.get(id)!)),
    );
  }
  save("agents.maxFamily", "family", "单根线程累计后代数量峰值，不等同于同时在线", "个后代", high(roots.values()));
  save(
    "agents.large",
    "family",
    "后代线程达到十个的根会话",
    "棵对话树",
    count([...roots.values()], (n) => n >= 10),
    { roots: roots.size },
  );
  const intervals = life.filter((t) => t.root && edges.has(t.thread) && t.start > 0 && t.end > t.start);
  if (!intervals.length) return;
  const peaks = groups(intervals, (t) => edges.get(t.thread) + "." + t.root).map(live);
  const add = book.at("codex", `Codex · ${peaks.length} 个有明确时间的父线程和根回合分组`);
  add(
    "agents.maxBurst",
    "burstAgents",
    "同父线程和根回合下，执行区间同时重叠的不同子线程峰值",
    "个子 Agent",
    high(peaks),
  );
  add(
    "agents.peakGroups",
    "burstAgents",
    "并发计时峰值恰好达到十个子线程的分组",
    "桌",
    count(peaks, (n) => n === 10),
  );
  add(
    "agents.multi",
    "burstAgents",
    "至少两个子线程计时重叠的分组",
    "组",
    count(peaks, (n) => n >= 2),
    { total: peaks.length },
  );
}
function bills(book: Book, a: Turn[]) {
  const g = a.filter((t) => t.usage);
  if (!g.length) return;
  const add = book.at("codex", `Codex · ${g.length} 个有逐响应用量的回合，累计含缓存`);
  function record(t: Turn) {
    return { ...trace(t), tokens: t.usage!.tokens, cache: t.usage!.cache, responses: t.usage!.responses };
  }
  const small = maxBy(g.filter(short), (t) => t.usage!.tokens);
  if (small)
    add(
      "brevity.tinyCost",
      "fiveCost",
      "至多五字符的单条短消息，选累计 Token 最多的回合。模型响应数含工具往返，历史上下文会复用",
      "次模型响应",
      small.usage!.responses,
      record(small),
      small.episode,
    );
  const big = maxBy(g, (t) => t.usage!.tokens)!;
  add(
    "bill.biggest",
    "whale",
    "同轮累计 Token 的峰值，包括反复读取的缓存，不是实际账单",
    "Token",
    big.usage!.tokens,
    record(big),
    big.episode,
  );
  const calls = maxBy(g, (t) => t.usage!.responses)!;
  add(
    "bill.biggestCalls",
    "whale",
    "按 response_id 去重，单轮模型响应数峰值，不是可见消息数",
    "次模型响应",
    calls.usage!.responses,
    record(calls),
    calls.episode,
  );
  const thinking = g.filter((t) => t.usage!.hasReason);
  const intense = maxBy(thinking, (t) => t.usage!.reason);
  if (intense)
    add(
      "bill.maxThought",
      "thinking",
      "同一回合的推理输出 Token 累计峰值，不读取推理正文",
      "推理 Token",
      intense.usage!.reason,
      record(intense),
      intense.episode,
    );
  const sum = (g: Turn[], k: "input" | "output" | "reason" | "cache") => g.reduce((n, t) => n + t.usage![k], 0);
  add(
    "bill.cacheShare",
    "cache",
    "缓存读取 Token 除以已记录总输入 Token，非请求命中率",
    "%",
    percent(sum(g, "cache"), sum(g, "input")),
  );
  add(
    "bill.thinkingShare",
    "thinking",
    "有完整推理计数的输出中，推理 Token 总数占比，非耗时比",
    "%",
    percent(sum(thinking, "reason"), sum(thinking, "output")),
  );
  add(
    "bill.more100",
    "many",
    "至少有一百个唯一模型响应的回合",
    "个回合",
    count(g, (t) => t.usage!.responses >= 100),
  );
  add(
    "bill.cache99",
    "cache",
    "单轮输入至少百万，缓存读取占比超过百分之九十九",
    "个回合",
    count(g, (t) => t.usage!.input >= 1e6 && t.usage!.cache > t.usage!.input * 0.99),
  );
  const tiny = g.filter((t) => t.plain && t.chars <= 10);
  if (tiny.length)
    add(
      "bill.millionUnder10",
      "fiveCost",
      "至多十字符的单条短文本回合中，累计含缓存的 Token 不少于一百万",
      "个回合",
      count(tiny, (t) => t.usage!.tokens >= 1e6),
      { sample: tiny.length },
    );
}
export function analyze(
  book: Book,
  data: { turns: Turn[]; life: Life[]; parents: Map<string, string>; legacyTokens: number },
  p: Period,
  phrases: boolean,
) {
  const { turns, parents, life } = data;
  const a = turns.filter((t) => t.status === "completed");
  const timed = a.filter((t) => t.start && t.end >= t.start && p.has(t.start));
  const scope = `Codex · ${a.length} 个有用户消息的已完成直接回合`;
  book.overview.codex = {
    completed: a.length,
    timed: timed.length,
    threads: unique(a.map((t) => t.thread)),
    withUsage: count(a, (t) => t.usage),
    responseTokens: a.reduce((n, t) => n + (t.usage?.tokens ?? 0), 0),
    legacyTokens: data.legacyTokens,
    children: parents.size,
  };
  team(book, parents, life);
  const ended = book.at("codex", `Codex · ${turns.length} 个直接交互，含不完整记录`);
  const stopped = turns.filter((t) => t.status === "interrupted");
  if (stopped.length) {
    ended("time.interrupted", "stop", "标记为中断的直接回合，可能来自程序", "次中断", stopped.length);
    ended(
      "time.fastInterrupt",
      "stop",
      "十秒内标记中断的回合，无法判断由谁发起",
      "次喊停",
      count(stopped, (t) => ms(t) > 0 && ms(t) <= 10000),
    );
    ended(
      "habits.earlyExit",
      "stop",
      "发生过成功文件变更、最终状态为中断的回合",
      "次中断",
      count(stopped, (t) => t.edits > 0),
    );
  }
  const partial = turns.filter((t) => t.status === "partial");
  if (partial.length) {
    book.overview.codex.unfinished = partial.length;
    ended(
      "work.partial",
      "partial",
      "仅有旧版消息记录而没有明确完成边界的片段。没有计入完成回合",
      "段旧记录",
      partial.length,
    );
  }
  if (!a.length) return;
  const add = book.at("codex", scope);
  add("work.turns", "base", "直接客户端中有用户消息、在本期结束的已完成回合数", "个回合", a.length);
  behavior(add, a);
  if (phrases) language(book, a, scope);
  bills(book, a);
  timeline(timed, book, p);
  const early = a.filter((t) => p.day(t.end).slice(5, 7) >= "04" && p.day(t.end).slice(5, 7) <= "06");
  const late = a.filter((t) => p.day(t.end).slice(5, 7) >= "10");
  if (Math.min(early.length, late.length) >= 20) {
    const put = book.at("codex", `Codex · 二季度 ${early.length} 轮，四季度 ${late.length} 轮，时间与版本覆盖可能不同`);
    const mid = (g: Turn[]) => {
      const v = g.map(all).sort((a, b) => a - b);
      return (v[v.length >> 1] + v[(v.length - 1) >> 1]) / 2;
    };
    put("era.q4", "era", "按结束日期分季，比较二季度与四季度样本的单轮动作中位数", "次动作", mid(late), {
      before: mid(early),
    });
    for (const [k, name, test] of [
      ["mcp", "有 MCP 调用", (t: Turn) => t.mcp],
      ["heavy", "至少一百个动作", (t: Turn) => t.tools >= 100],
    ] as const)
      put(
        "era.q4." + k,
        "era",
        "按结束日期分季，比较二季度和四季度样本中" + name + "的回合比例",
        "%",
        percent(count(late, test), late.length),
        { before: percent(count(early, test), early.length)! },
      );
  }
}
