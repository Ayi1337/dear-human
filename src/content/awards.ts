import { portraits, type Portrait } from "../art.js";
import type { Facts, Fact } from "../types.js";
import { recipe } from "./recipes.js";

export const criteria: Record<Portrait, string> = {
  foreman: "至少十二个助手，至少三段根对话带过多人团队，且组队对话占派单对话的四分之一以上。",
  dispatcher: "至少三个夜晚在 Codex 和 Claude Code 之间快速切换，夜间换端至少六次且占三成。",
  courier: "短指令带动工具的回合至少八轮，占三成以上，主要是轻量派单。",
  mini: "少量输入集中在一两段对话，或仅有极少使用日。",
  terminal: "多轮密集执行命令，或 Bash 在 Claude 工具里占较大份额。",
  encore: "反复修改后看图，或经常在同一对话结束后十秒内再开一轮。",
  director: "多轮用不超过五个字符的指令，带动每轮至少二十次工具动作。",
  weekend: "至少八个周末活跃日，周末占全部活跃日一半以上。",
  lunar: "多次在凌晨零至五点前输入或开场，且占比显著。",
  stargazer: "至少四次相邻输入在半小时内跨过午夜。",
  collector: "命令失败、改文件、原命令成功的完整链条反复出现。额度满格不算。",
  stamp: "连续活跃至少十四天或全年至少二百个活跃日。",
  clockmaker: "至少十二天有输入，消息经常集中在同一小时。",
  curator: "至少五个常规模型名，多款反复使用。排除自动审核和偶然路过。",
  artist: "多天持续生图或生图量很大。单纯看图不计入。",
  accountant: "有明确实付，或绝大部分用量有标价且累计估价显著。金额不代表节省。",
  keeper: "至少三个不同日期见过周额度满格。同一天的重复快照只计一天。",
  grower: "记录分散，没有某一类行为特别突出。",
  deck: "有足够输入量，缓存读取占全部输入九成以上。",
  packer: "多次出现可确认的上下文压缩。缓存读取不算压缩。",
};
type Award = { id: Portrait; name: string; fact: string; score: number; reason: string; tagline: string };
const frac = (n: number, d: number) => (d > 0 ? n / d : 0);
const pct = (r: number) => Math.round(100 * r) + "%";
const points = (n: number, target: number, cap: number) => Math.min(cap, Math.round((cap * n) / target));

export function awards(f: Facts) {
  const facts = new Map(f.highlights.map((h) => [h.id, h]));
  const values = (id: string): Fact["values"] => facts.get(id)?.values ?? {};
  const board: Award[] = [];
  function add(id: Portrait, fact: string, score: number, reason: string, tagline: string) {
    const h = facts.get(fact);
    if (!h || !Number.isFinite(score) || !recipe(h)) return;
    board.push({ id, name: portraits[id][0], fact, score, reason, tagline });
  }
  const cx = f.overview.codex ?? {},
    cc = f.overview.claude ?? {};
  const turns = cx.completed ?? values("work.turns").n ?? 0;
  const children = values("agents.children"),
    roots = children.roots,
    org = frac(roots, cx.threads);
  const parallel = values("agents.multi");
  // 旧事实没有组队对话数，只用已有的多助手证据。
  const teams =
    cx.squadRoots == null
      ? (parallel.n >= 3 && frac(parallel.n, parallel.total) >= 0.25) ||
        (children.n >= 2 * roots && (children.grandchildren >= 2 || !parallel.total))
      : cx.squadRoots >= 3 && cx.squadRoots >= roots / 4;
  if (children.n >= 12 && roots >= 3 && teams) {
    add(
      "foreman",
      "agents.children",
      64 + points(roots, 16, 12) + points(org, 0.5, 12) + points(children.grandchildren, 12, 9),
      roots +
        " 段根对话共派出 " +
        children.n +
        " 个助手，" +
        (cx.squadRoots != null ? cx.squadRoots + " 段有多人团队" : "二级派出 " + children.grandchildren + " 个"),
      children.grandchildren
        ? "派出 {n} 个 AI 助手。\n{grandchildren} 个是助手招的。"
        : "{roots} 段对话，叫来 {n} 个助手。\n聊天框里开了个工地。",
    );
  }

  const dispatch = values("clock.switch"),
    share = frac(dispatch.night, dispatch.n);
  if (dispatch.nightDays >= 3 && dispatch.night >= 6 && share >= 0.3)
    add(
      "dispatcher",
      "clock.switch",
      74 + points(share, 1, 14) + points(dispatch.nightDays, 20, 12),
      dispatch.nightDays + " 个夜晚有 " + dispatch.night + " 次五分钟内换端",
      "{nightDays} 个夜晚，双端换手 {night} 次。\n接线台没等到熄灯。",
    );
  const sent = values("brevity.dispatch"),
    short = values("brevity.tinyBig");
  const heavy = sent.heavy ?? short.n,
    total = sent.n ?? short.sample;
  if (heavy >= 5 && frac(heavy, total) >= 0.25 && frac(heavy, turns) >= 0.05)
    add(
      "director",
      sent.heavy != null ? "brevity.dispatch" : "brevity.tinyBig",
      73 + points(frac(heavy, total), 1, 13) + points(heavy, 24, 12),
      heavy + " 轮短指令各带出至少二十个工具动作",
      (sent.heavy != null ? "{heavy}" : "{n}") + " 轮指令不超五个字符。\n每轮至少二十个动作，剧本够短。",
    );
  else if (sent.n >= 8 && frac(sent.n, sent.sample) >= 0.3 && frac(sent.heavy, sent.n) < 0.25)
    add(
      "courier",
      "brevity.dispatch",
      60 + points(frac(sent.n, sent.sample), 1, 19) + points(sent.n, 40, 9),
      sent.sample + " 轮里有 " + sent.n + " 轮用短句派单",
      "{n} 轮短指令，{tools} 个工具动作。\n回车键兼任发货员。",
    );

  const shell = values("work.terminal"),
    bash = values("claude.bash");
  if (shell.n >= 6 && frac(shell.n, shell.sample) >= 0.2)
    add(
      "terminal",
      "work.terminal",
      58 + points(frac(shell.n, shell.sample), 1, 18) + points(shell.n, 32, 12),
      shell.sample + " 轮中有 " + shell.n + " 轮跑了至少十条命令",
      "Codex 跑了 {commands} 条命令。\n回车键只负责喊开机。",
    );
  else if (bash.n >= 30 && frac(bash.n, cc.tools) >= 0.35)
    add(
      "terminal",
      "claude.bash",
      61 + points(frac(bash.n, cc.tools), 1, 14) + points(bash.n, 300, 11),
      "Claude 工具中 Bash 占 " + pct(frac(bash.n, cc.tools)),
      "Claude 调了 {n} 次 Bash。\n终端的戏份快赶上主角了。",
    );

  const film = values("scene.film"),
    repeat = values("visual.twice");
  const quick = values("time.quickReturn");
  if (quick.n >= 8 && frac(quick.n, cx.timed) >= 0.2 && quick.n > (repeat.n ?? 0))
    add(
      "encore",
      "time.quickReturn",
      60 + points(quick.n, 60, 15) + points(frac(quick.n, cx.timed), 0.6, 20),
      quick.n + " 次在同一段对话结束上一轮后十秒内继续",
      "上轮收工，十秒内返场。\n这样的加映有 {n} 次。",
    );
  else if (film.n >= 8 || repeat.n >= 4)
    add(
      "encore",
      film.n >= 3 ? "scene.film" : "visual.twice",
      53 + points(film.n ?? 0, 10, 10) + points(repeat.n ?? 0, 16, 20) + points(frac(repeat.n ?? 0, turns), 0.5, 10),
      "单轮改完再看最多 " + film.n + " 轮，反复修改的回合有 " + (repeat.n ?? 0) + " 个",
      film.n >= 3
        ? "一轮里改完再看，循环 {n} 次。\n片尾字幕改成了连续剧。"
        : "{n} 轮里，改完又看至少两遍。\n收工两个字来回撤回。",
    );
  const recover = values("retry.recover");
  if (recover.n >= 4 && frac(recover.n, recover.sample) >= 0.02)
    add(
      "collector",
      "retry.recover",
      60 + points(frac(recover.n, recover.sample), 0.5, 21) + points(recover.n, 32, 13),
      recover.sample + " 轮里有 " + recover.n + " 轮原命令由失败转成功",
      "{n} 轮里，原命令从报错跑到成功。\n红灯收齐，换了绿灯。",
    );

  const days = values("annual.days"),
    inputDays = values("habits.days");
  const active = days.n ? days : inputDays;
  if (active.weekends >= 8 && frac(active.weekends, active.n) >= 0.5)
    add(
      "weekend",
      days.n ? "annual.days" : "habits.days",
      59 + points(frac(active.weekends, active.n), 1, 24) + points(active.weekends, 36, 10),
      active.n + " 个活跃日里有 " + active.weekends + " 个周末日",
      days.n
        ? "有用量的 {n} 天里，周末占 {weekends} 天。\n躺椅放平了，键盘还支着。"
        : "发消息的 {n} 天里，周末占 {weekends} 天。\n键盘把周末圈了起来。",
    );
  if (days.streak >= 14 || days.n >= 200)
    add(
      "stamp",
      "annual.days",
      49 + points(days.streak, 60, 24) + points(days.n, 240, 16),
      "全年活跃 " + days.n + " 天，最长连续 " + days.streak + " 天",
      "全年亮了 {n} 格，最长连着 {streak} 天。\n印泥先申请了年假。",
    );

  const late = values("time.lateDays"),
    rhythm = values("habits.rhythm");
  const nights = frac(late.turns, cx.timed);
  if (late.n >= 8 && nights >= 0.35)
    add(
      "lunar",
      "time.lateDays",
      59 + points(nights, 1, 20) + points(late.n, 48, 10),
      late.n + " 个夜晚开过 " + late.turns + " 轮，占有起点回合的 " + pct(nights),
      "有 {n} 个夜晚，凌晨开了 {turns} 轮。\n月亮负责照明，机主负责开场。",
    );
  else if (rhythm.days >= 12 && rhythm.late >= 12 && frac(rhythm.late, rhythm.total) >= 0.4)
    add(
      "lunar",
      "habits.rhythm",
      60 + points(frac(rhythm.late, rhythm.total), 1, 20) + points(rhythm.days, 60, 9),
      rhythm.total + " 条消息中有 " + rhythm.late + " 条发在凌晨五点前",
      "{total} 条消息，{late} 条在凌晨。\n月亮负责照明，机主负责开场。",
    );
  const midnight = values("clock.midnight");
  if (midnight.cases >= 4)
    add(
      "stargazer",
      "clock.midnight",
      65 + points(midnight.cases, 18, 18) + points(frac(midnight.cases, f.yearbook?.clock.user.days ?? 0), 0.25, 13),
      "相邻输入半小时内跨日 " + midnight.cases + " 次，最快 " + midnight.n + " 秒",
      "{cases} 次聊着聊着就到了明天。\n有一次只隔了 {n} 秒。",
    );
  const clock = values("clock.user"),
    hour = clock.total ? clock : rhythm,
    peak = hour.messages ?? hour.peak;
  if (hour.days >= 12 && hour.total >= 24 && frac(peak, hour.total) >= 0.4)
    add(
      "clockmaker",
      clock.total ? "clock.user" : "habits.rhythm",
      56 + points(frac(peak, hour.total), 1, 18) + points(hour.days, 60, 8),
      hour.total + " 条消息中有 " + peak + " 条集中在 " + hour.n + " 点",
      (clock.total ? "{messages}" : "{peak}") + " 条消息挤在 {n} 点这一小时。\n闹钟反过来找机主校时。",
    );

  const models = values("model.names"),
    familiar =
      f.annual?.models.filter(
        (m) => m.name && m.name !== "codex-auto-review" && !m.name.startsWith("private-") && m.days >= 3,
      ).length ?? 0;
  if (models.regular >= 5 && familiar >= 4)
    add(
      "curator",
      "model.names",
      50 + points(familiar, 10, 22) + points(values("month.carousel").n ?? 0, 5, 10),
      models.regular + " 个常规模型名，至少 " + familiar + " 款在三个以上日期出现",
      "模型册里收了 {regular} 个常规名字。\n每翻一页，又多一张邮票。",
    );
  const generation = values("image.direct"),
    agy = values("image.agy"),
    census = values("image.census");
  if ((generation.n >= 8 && generation.days >= 3) || generation.n >= 30)
    add(
      "artist",
      "image.direct",
      55 +
        points(generation.n, 100, 13) +
        points(generation.days, 24, 12) +
        points(frac(generation.turns, turns), 0.4, 16),
      generation.days + " 天里有 " + generation.turns + " 轮成功生图，共 " + generation.n + " 次",
      "{days} 天，成功生图 {n} 次。\n画框还没选好，下一张又来了。",
    );
  else if ((agy.n >= 8 && agy.days >= 3) || agy.n >= 30)
    add(
      "artist",
      "image.agy",
      55 + points(agy.n, 100, 18) + points(agy.days, 24, 12),
      "agy 在 " + agy.days + " 天里调用生图 " + agy.n + " 次",
      "agy 接了 {n} 次生图请求。\n画架都搬进了终端。",
    );
  else if (census.n >= 30)
    add(
      "artist",
      "image.census",
      52 + points(census.n, 100, 18),
      "Codex 成功生图 " + census.n + " 次",
      "成功生图 {n} 次。\n相册里的画框快用完了。",
    );

  const cache = values("annual.tokens"),
    bill = values("annual.estimate"),
    paid = values("annual.paid");
  if (cache.cachePct >= 90 && cache.input >= 1000000 && cache.days >= 7)
    add(
      "deck",
      "annual.tokens",
      45 + points(cache.cachePct - 90, 10, 13) + points(cache.days, 60, 8),
      "缓存读取占输入的 " + cache.cachePct + "%",
      "输入里有 {cachePct}% 来自缓存。\n前情提要又放了一遍。",
    );
  if (paid.n > 0) add("accountant", "annual.paid", 64, "有机主填写的全年实付", "实付金额写进小票。\n计算器正式入职。");
  else if (bill.n >= 100 && bill.quotedPct >= 80)
    add(
      "accountant",
      "annual.estimate",
      45 + points(bill.n, 2000, 14) + points(bill.quotedPct - 80, 20, 5),
      "日志估价 " + bill.n + " 美元，标价覆盖 " + bill.quotedPct + "%",
      "全年用量估价 {n} 美元。\n计算器的小数点也加班了。",
    );
  const full = values("quota.red");
  if (full.n >= 3)
    add(
      "keeper",
      "quota.red",
      54 + points(full.n, 20, 21) + points(frac(full.n, full.days), 0.35, 19),
      full.days + " 个有快照的日期里，" + full.n + " 天见过周额度满格",
      "有 {n} 天，周额度用到了满格。\n守住了球门，没守住回车键。",
    );
  const compact = values("claude.compress"),
    codex = values("bill.compRepeat");
  if (compact.n >= 5)
    add(
      "packer",
      "claude.compress",
      54 + points(compact.n, 40, 20) + points(frac(compact.n, cc.messages), 0.2, 17),
      "Claude 自动压缩 " + compact.auto + " 次，手动 " + compact.manual + " 次",
      "Claude 压缩了 {n} 次上下文。\n行李箱刚合上，又塞进来一句。",
    );
  else if (codex.n >= 4)
    add(
      "packer",
      "bill.compRepeat",
      53 + points(codex.n, 36, 18) + points(frac(codex.n, turns), 0.2, 18),
      "有 " + codex.n + " 轮重复压缩上下文",
      "有 {n} 轮，上下文至少压了两遍。\n箱子上得再坐个人。",
    );

  const chat = values("chat.inputs"),
    messages = f.agents?.reduce((s, a) => s + a.userMessages, 0) ?? 0;
  if ((active.n ?? 0) <= 3 && messages <= 5 && turns <= 3 && (f.annual?.records ?? 0) <= 12) {
    if (chat.n && chat.sessions <= 2)
      add(
        "mini",
        "chat.inputs",
        63,
        chat.sessions + " 段会话，" + chat.n + " 条消息",
        "{sessions} 段对话，{n} 条消息。\n片头刚放完，片尾接上了。",
      );
    else if (turns)
      add("mini", "work.turns", 58, "只有 " + turns + " 个完成回合", "Codex 完成了 {n} 轮。\n故事短到不用按快进。");
    else if (days.n)
      add("mini", "annual.days", 53, "用量集中在 " + days.n + " 天", "小票只盖了 {n} 天的章。\n短剧也有片尾。");
  }
  if (!board.length) {
    const anchor = ["annual.days", "work.turns", "habits.days", "chat.inputs", "claude.sessions"].find((k) => {
      const h = facts.get(k);
      return h && recipe(h);
    });
    const fact = anchor ?? f.highlights.find((h) => recipe(h))?.id;
    if (fact)
      add(
        "grower",
        fact,
        1,
        "暂时没有哪一种习惯特别突出",
        anchor === "annual.days"
          ? "有 {n} 天，AI 接到了活儿。\n点子在对话框里发了芽。"
          : "机主随手种下一个想法。\n光标又往前走了一格。",
      );
  }
  return board.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id, "en"));
}
