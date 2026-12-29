import type { Annual, Fact } from "../types.js";
import { maxBy, percent, unique, groups } from "../collect/book.js";
import { isReview, visible, byDate, monthOf, podium, ranking, turns, sum, largest, totals } from "./summary.js";
import type { Yearbook } from "./schema.js";
import { Period } from "../collect/io.js";

const span = (d: string, e: string) => Math.round((Date.parse(e) - Date.parse(d)) / 86400000);
const md = (date: string) => ({ month: monthOf(date), day: +date.slice(-2) });
const round = (v: number) => Math.round(v * 100) / 100;
const fmt = (n: number) => n.toLocaleString("en-US");
const total = (a: number[]) => sum(a, (n) => n);
const peak = (a: number[]) => a.indexOf(Math.max(...a));
const share = (a: number, b: number) => percent(a, b) ?? 0;
const median = (a: number[]) => {
  const b = a.slice().sort((x, y) => x - y);
  return (b[Math.floor(b.length / 2)] + b[Math.floor((b.length - 1) / 2)]) / 2;
};
function half(values: number[]) {
  let rest = total(values);
  return (
    values
      .slice()
      .sort((a, b) => b - a)
      .findIndex((n) => (rest -= 2 * n) <= 0) + 1
  );
}

export function yearbookFacts(y: Yearbook, a: Annual | undefined, year: number, zone: string) {
  const results: Fact[] = [];
  const p = new Period(year, zone, Date.UTC(year + 1, 0, 2));
  const { daily, media, clock, quota, launches } = y;
  let scope = "本机可见记录";
  function add(
    id: string,
    n: number,
    unit: string,
    basis: string,
    fields: Record<string, number> = {},
    labels: string[] = [],
    group = id,
  ) {
    const [model, second, third, fourth] = labels;
    if (!Number.isFinite(n) || labels.some((k) => !visible(k))) return;
    results.push({
      id,
      group: "book." + group,
      scope,
      source: "yearbook",
      quality: "observed",
      unit,
      basis,
      values: { n, ...fields },
      ...(model ? { model } : {}),
      ...(second ? { names: { second, ...(third ? { third } : {}), ...(fourth ? { fourth } : {}) } } : {}),
    });
  }
  const regular = daily.filter((r) => !isReview(r)),
    full = byDate(daily),
    days = byDate(regular);
  const main = podium(regular);
  const all = main.models.filter((t) => t.name);
  const top = all[0],
    second = all[1];
  const fg = turns(y.turns).filter((t) => t.name);
  const signed = sum(fg, (v) => v.count),
    explicit = sum(fg, (v) => v.explicit);
  const unit = a?.ledger === "native" || a?.ledger === "combined" ? "条用量记录" : "次请求";
  if (a && daily.length) {
    scope = a.first + " 至 " + a.last + " · 主账 " + a.ledger + "（含自动调用）";
    const perDay = full.map((g) => ({ date: g[0].date, ...totals(g) }));
    const heavy = half(perDay.map((v) => v.tokens));
    if (a.days >= 5) {
      add(
        "book.half",
        heavy,
        "天过半",
        "将活跃日按含缓存的 Token 数降序，累计达到本期一半所需的最少天数。不是从年初起算",
        {
          days: a.days,
          rest: a.days - heavy,
          records: half(perDay.map((r) => r.records)),
          topFive: share(
            sum(
              perDay
                .map((t) => t.tokens)
                .sort((u, v) => v - u)
                .slice(0, 5),
              (n) => n,
            ),
            a.tokens,
          ),
        },
      );
      add(
        "book.average",
        Math.round(a.records / a.days),
        "条日均记录",
        "用量总记录数除以有记录的日期数，中位数按相同范围计算",
        { median: median(perDay.map((t) => t.records)), days: a.days },
      );
    }
    const fresh = largest(perDay, (r) => r.fresh)!,
      out = largest(perDay, (r) => r.output)!;
    if (!a.unsplit && fresh.fresh && out.output && fresh.date === out.date && fresh.date !== a.peak.date)
      add(
        "book.double",
        fresh.output,
        "输出 Token",
        "新输入和输出同日最高。含缓存的总 Token 冠军在另一天。新输入可能包括工具结果",
        { ...md(fresh.date), fresh: fresh.fresh, totalMonth: monthOf(a.peak.date), totalDay: +a.peak.date.slice(-2) },
      );
    const c = main.months;
    const ratios = a.months.map((m) => {
      const rows = daily.filter((d) => monthOf(d.date) === m.month),
        input = m.tokens - sum(rows, (v) => v.output);
      return {
        month: m.month,
        rate: share(
          sum(rows, (v) => v.read),
          input,
        ),
        reads: sum(rows, (v) => v.read),
        output: m.tokens - input,
        input,
      };
    });
    const first = ratios[0],
      last = ratios.at(-1)!;
    if (!a.unsplit && first.input && last.input && ratios.length >= 2) {
      add("book.cache", last.rate, "% 缓存读取", "月内读缓存除以全部输入。首尾月可能不完整，不能直接当作省下的金额", {
        start: first.month,
        prior: first.rate,
        end: last.month,
        rising: Number(ratios.every((v, i) => !i || v.rate > ratios[i - 1].rate)),
      });
      if (first.output && last.output)
        add(
          "book.ratio",
          Math.round(last.input / last.output),
          "倍输入量",
          "月总输入除总输出，含缓存和推理。每输出一枚 Token 对应的平均输入数量",
          { first: first.month, before: Math.round(first.input / first.output), last: last.month },
        );
    }
    if (a.modelCount)
      add(
        "model.names",
        a.modelCount,
        "个名称",
        "按日志名称去重，版本与档位分列。仅排除明确的审核标签，其他仍可能包含自动调用",
        {
          regular: all.length,
          review: a.records - main.records,
          reviewDays: unique(daily.filter(isReview).map((r) => r.date)),
        },
      );
    const clients = ranking(daily, true);
    const wins = full.map((g) => ranking(g, true)[0].name);
    if (clients.length) {
      const names = full.map((g) => unique(g.map((v) => v.client))),
        app = clients[0];
      add(
        "app.list",
        clients.length,
        "个客户端",
        "按主账有用量的客户端名去重。与安装列表、供应商和在用模型分开统计",
        {
          champion: app.records,
          share: share(app.records, a.records),
          days: app.days,
          wins: wins.filter((n) => n === app.name).length,
          absent: a.days - app.days,
        },
        [app.name!],
      );
      add("app.mix", Math.max(...names), "端同日", "逐日对有用量的客户端去重，不代表同时操作", {
        one: names.filter((n) => n === 1).length,
        two: names.filter((n) => n === 2).length,
        three: names.filter((n) => n === 3).length,
        days: names.length,
      });
      if (clients.length > 1) {
        const flips = full
          .map((g) => ({ date: g[0].date, r: ranking(g, true) }))
          .filter((g) => g.r.length > 1 && g.r[0].name !== app.name && g.r.some((t) => t.name === app.name));
        const rival = maxBy(flips, (t) => t.r[0].records);
        if (rival) {
          const lead = rival.r[0],
            base = rival.r.find((t) => t.name === app.name)!;
          add(
            "app.rival",
            lead.records,
            unit,
            "某日另一客户端超过年度请求第一，取其中领先客户端记录最多的日期",
            { ...md(rival.date), usual: base.records, ratio: round(lead.records / base.records) },
            [lead.name!, app.name!],
          );
        }
      }
    }
    const claude = daily.filter((t) => t.client === "claude");
    const deep = sum(
      claude.filter((t) => t.model?.startsWith("deepseek-")),
      (r) => r.records,
    );
    if (deep)
      add(
        "app.brand",
        deep,
        "条 DeepSeek",
        "仅按 Claude Code 账本的 DeepSeek 系列标签合并。无法确认物理后端，也无法判断是否手选",
        { total: totals(claude).records, share: share(deep, totals(claude).records) },
      );
    scope = a.first + " 至 " + a.last + " · 主账不含 codex-auto-review";
    if (top?.name) {
      const attendance = largest(all, (m) => m.days)!,
        crown = largest(all, (m) => m.crowns)!,
        freshest = largest(all, (t) => t.fresh)!;
      const token = largest(all, (m) => m.tokens)!;
      add(
        "model.volume",
        top.records,
        unit,
        "按记录数排名，分母含未标型号的其他记录。Token 包括读写缓存",
        {
          share: share(top.records, main.records),
          tokens: share(top.tokens, main.tokens),
          days: top.days,
          wins: top.crowns,
        },
        [top.name],
      );
      if (token.name === top.name && all.length > 1)
        add(
          "model.double",
          share(top.tokens, main.tokens),
          "% 的 Token",
          "记录数和含缓存 Token 都排第一。两项份额分母分别为本期非审核记录和 Token 总量",
          { share: share(top.records, main.records), records: top.records },
          [top.name],
          "model.volume",
        );
      if (second && unique([crown.name, attendance.name, top.name]) === 3)
        add(
          "model.medals",
          crown.crowns,
          "个日冠",
          "按日计记录数第一，同数以 Token 破平。另按出现日期和全年记录总数颁奖",
          { days: attendance.days, records: top.records },
          [crown.name!, attendance.name!, top.name],
        );
      if (!a.unsplit && freshest.fresh > 0)
        add(
          "model.fresh",
          freshest.fresh,
          "新输入 Token",
          "按已拆分的新输入排名。新输入中可能包括工具结果和上下文资料",
          { rank: all.indexOf(freshest) + 1 },
          [freshest.name!],
        );
      if (all.length >= 13)
        add(
          "model.tail",
          sum(all.slice(-10), (t) => t.records),
          "条记录",
          "按本期记录数排序，比较末十个名称合计和前三名的份额",
          {
            most: share(
              sum(all.slice(0, 3), (v) => v.records),
              main.records,
            ),
            models: all.length,
          },
        );
      const solo = days.filter((g) => g.every((t) => t.model === g[0].model) && g[0].model);
      const reviewed = new Set(daily.filter(isReview).map((t) => t.date));
      const accompanied = solo.filter((g) => reviewed.has(g[0].date)).length;
      if (accompanied)
        add(
          "model.shadow",
          accompanied,
          "天有旁听",
          "这几天仅出现一个非审核模型名，另有自动审核记录。不能判断是否同一对话被审核",
          { solo: solo.length },
        );
      if (days.length >= 5)
        add(
          "model.dominant",
          days.filter((g) => ranking(g)[0].records >= 0.9 * totals(g).records).length,
          "天一枝独秀",
          "当天一个型号拿到至少九成记录的日期数",
          { days: days.length },
        );
      if (top.days === top.crowns && top.days > 1)
        add(
          "model.straight",
          top.days,
          "战全胜",
          "该型号有记录的每个日期都是当天记录数冠军，同数以 Token 破平",
          { records: top.records },
          [top.name],
        );
      if (fg.length && a.ledger !== "magpie") {
        const t = fg[0];
        add(
          "model.turns",
          t.count,
          "个完成回合",
          "Codex 有用户输入的直接完成回合，按单一型号归组。旧记录取上下文与正用量。整机主账按记录数独立排名",
          { signed, explicit, total: sum(y.turns, (t) => t.count), records: top.records },
          [t.name!, top.name],
        );
      }
      const changes = main.changes;
      if (changes.length >= 2) {
        const last = changes.at(-1)!,
          before = changes.at(-2)!;
        const first = all.find((m) => m.name === last.name)!.first;
        add(
          "month.coup",
          span(first, last.date) + 1,
          "个日历日",
          "从本机主账首见算作第一天，到累计记录数登顶。按日比较累计量，同数以累计 Token 破平",
          {
            ...md(last.date),
            records: last.records,
            runner: last.runner,
            firstMonth: monthOf(first),
            firstDay: md(first).day,
          },
          [last.name, before.name],
        );
        const longest = largest(
          changes.slice(1).map((r, i) => {
            const old = all.find((v) => v.name === changes[i].name)!;
            return { gap: span(old.last, r.date), last: old.last, previous: old.name!, ...r };
          }),
          (r) => r.gap,
        )!;
        if (longest.gap > 0)
          add(
            "month.wait",
            longest.gap,
            "天才被反超",
            "前任最后出现到累计榜被超越之间的自然日差。此前没有更晚的同名记录",
            {
              ...md(longest.date),
              lastMonth: monthOf(longest.last),
              lastDay: md(longest.last).day,
              records: longest.records,
              runner: longest.runner,
            },
            [longest.previous, longest.name],
          );
      }
    }
    let run = 0,
      best = 0,
      end = 0;
    for (let i = 1; i < c.length; i++) {
      const prev = c[i - 1],
        now = c[i];
      const a = prev.mix[0],
        b = now.mix[0];
      if (now.month === prev.month + 1 && a.name && b.name && a.name !== b.name) run++;
      else run = 0;
      if (run > best) {
        best = run;
        end = now.month;
      }
      const num = (m: typeof now) => m.mix.filter((r) => r.name).length;
      if (now.month === prev.month + 1 && num(prev) === num(now) && num(now) > 1 && a.name && b.name) {
        const old = a.records / prev.records,
          recent = b.records / now.records;
        if (Math.abs(old - recent) >= 0.1 && !results.some((t) => t.id === "month.twelve"))
          add(
            "month.twelve",
            num(now),
            "个名字",
            "相邻两月型号数相同，分别计算第一名占当月非审核请求的比例。名称组合未必相同",
            {
              others: num(now) - 1,
              before: prev.month,
              after: now.month,
              prior: share(a.records, prev.records),
              current: share(b.records, now.records),
              diff: share(Math.abs(old - recent), 1),
            },
            [a.name, b.name],
          );
      }
      if (
        i > 1 &&
        now.month === c[i - 2].month + 2 &&
        a.name &&
        b.name &&
        a.name !== b.name &&
        b.name === c[i - 2].mix[0].name &&
        !results.some((t) => t.id === "month.comeback")
      )
        add(
          "month.comeback",
          now.month,
          "月重回第一",
          "连续三个有数据的自然月，按记录数月冠呈现先换后回",
          { first: now.month - 2, middle: now.month - 1 },
          [b.name, a.name],
        );
    }
    if (best >= 2)
      add(
        "month.carousel",
        best,
        "次连续换冠",
        "仅统计相邻月份的记录数冠军变更，缺月会中断。首月和最后一个月可能只覆盖部分日期",
        { first: end - best + 1, end, months: c.length },
      );
    const guests = c.filter(
      (m) => m.mix.length >= 3 && m.mix[2].name && m.mix[2].days <= 2 && m.mix[2].records >= m.mix[1].records * 0.9,
    );
    const guest = largest(guests, (m) => m.mix[2].records);
    if (guest) {
      const [, silver, bronze] = guest.mix;
      add(
        "month.guest",
        bronze.days,
        "天的客串",
        "月内记录数第三，仅出现至多两天。另按 Token 计算同月名次",
        {
          month: guest.month,
          records: bronze.records,
          gap: silver.records - bronze.records,
          rank: guest.mix.filter((r) => r.tokens > bronze.tokens).length + 1,
        },
        [bronze.name!],
      );
    }
    for (const m of c) {
      const active = largest(m.mix, (r) => r.days)!,
        lead = m.mix[0];
      const direct = turns(y.turns.filter((t) => t.month === m.month && !!t.model))[0];
      if (
        lead.name &&
        active.name &&
        direct?.name &&
        unique([lead.name, active.name, direct.name]) === 3 &&
        [lead.name, active.name, direct.name].every(visible)
      ) {
        add(
          "month.trio",
          m.month,
          "月三位冠军",
          "同月主账的记录量和活跃日期分别排名。Codex 直接完成回合按单一上下文或响应标签另排",
          { records: lead.records, days: active.days, turns: direct.count },
          [lead.name, active.name, direct.name],
        );
        break;
      }
    }
  }
  const t = clock.machine;

  const hourFields = (v: number[]) => ({ hour: peak(v), amount: Math.max(...v), total: total(v) });
  const n = total(clock.user.hours);
  if (n) {
    scope = "Codex 直接输入 · " + zone + " · 含追加与中断";
    const u = hourFields(clock.user.hours),
      c = hourFields(clock.claude.hours);
    add("clock.user", u.hour, "点最热闹", "逐条输入按本地小时归组，最高格的起始小时。与实际在线时长无关", {
      messages: u.amount,
      total: n,
      days: clock.user.days,
    });
    if (c.total && u.hour === c.hour)
      add(
        "clock.same",
        u.hour,
        "点碰头",
        "两端各自计算输入最多的本地小时格。Claude Code 取输入历史时间戳去重，两端留存不同",
        { codex: u.amount, claude: c.amount, userTotal: n, claudeTotal: c.total },
        [],
        "clock.user",
      );
    const wd = hourFields(clock.weekdays.hours),
      we = hourFields(clock.weekends.hours);
    if (clock.weekends.days && clock.weekdays.days) {
      add("clock.weekend", we.hour, "点最热闹", "周六周日和其余五天分别按输入数选最高小时，不判断是否放假", {
        weekday: wd.hour,
        daily: round(wd.total / clock.weekdays.days),
        weekend: round(we.total / clock.weekends.days),
        delta: round(Math.abs(wd.total / clock.weekdays.days - we.total / clock.weekends.days)),
      });
    }
    const change = clock.bands
      .slice(1)
      .map((r, i) => ({ r, old: clock.bands[i] }))
      .filter(
        (g) =>
          g.old.days === g.r.days &&
          g.r.month === g.old.month + 1 &&
          g.r.counts[0] < g.old.counts[0] &&
          g.r.counts[1] > g.old.counts[1],
      );
    const pair = largest(change, (g) => g.old.counts[0] - g.r.counts[0]);
    if (pair)
      add(
        "clock.swap",
        pair.r.counts[0],
        "条凌晨消息",
        "相邻两月有输入的天数相同。凌晨为零至六点前，上午为六至十二点前",
        {
          month: pair.r.month,
          before: pair.old.month,
          prior: pair.old.counts[0],
          am: pair.r.counts[1],
          oldAm: pair.old.counts[1],
          days: pair.r.days,
        },
      );
    if (clock.midnight && clock.shortest != null)
      add(
        "clock.midnight",
        Math.round(clock.shortest / 1000),
        "秒跨两天",
        "相邻输入跨过本地午夜且相隔不到半小时，取最短间隔。不能当作连续使用时长",
        { cases: clock.midnight, same: clock.sameThread },
      );
    if (clock.both) {
      scope = "Codex 与 Claude Code · 直接输入时间";
      add("clock.both", clock.both, "天两边都在", "当日两端都有输入。比较各自最早一条的时间，非打开应用的时间", {
        claude: clock.firstClaude,
        codex: clock.both - clock.firstClaude,
      });
      if (clock.switches)
        add(
          "clock.switch",
          clock.switches,
          "次换窗口",
          "同日相邻不同客户端输入间隔不足五分钟。三条来回要求首尾也在五分钟内，不判断为同一个任务",
          {
            roundTrips: clock.back,
            ...(clock.nightSwitches ? { night: clock.nightSwitches.count, nightDays: clock.nightSwitches.days } : {}),
          },
        );
      if (a && clock.inputDays === a.days && clock.sharedDays < a.days)
        add("clock.calendar", a.days, "天打卡", "主账有量日期与两个客户端有输入日期分别计数。两组来源覆盖范围不同", {
          both: clock.sharedDays,
          missing: 2 * (a.days - clock.sharedDays),
        });
    }
  }
  if (t) {
    scope = t.first + " 至 " + t.last + " · " + t.all.days + " 个明细日期 · " + zone;
    if (t.collisions)
      add("app.collision", t.collisions, "秒撞车", "同一秒至少两个客户端有记录。记录含导入，不是网络同步到达的证明", {
        days: t.all.days,
        records: total(t.all.hours),
      });
    const u = hourFields(t.inputs.hours),
      r = hourFields(t.codex.hours),
      tok = hourFields(t.tokens);
    if (u.total && r.total) {
      if (unique([u.hour, r.hour, tok.hour]) === 3)
        add(
          "clock.three",
          3,
          "只闹钟",
          "同窗 Codex 用户输入、主账 Codex 明细记录和 Token 各自按小时取峰值。导入时间不一定是实际执行时间",
          {
            input: u.hour,
            records: r.hour,
            tokens: tok.hour,
            messages: u.amount,
            requests: r.amount,
            days: t.codex.days,
            month: monthOf(t.first),
            oneMonth: Number(t.first.slice(0, 7) === t.last.slice(0, 7)),
          },
        );
      if (t.peakDay && total(t.rest) && peak(t.rest) !== r.hour)
        add(
          "clock.outlier",
          share(t.peakPart, r.amount),
          "% 来自一天",
          "仅 Codex。取原高峰格内贡献最大的日期，临时去掉该日的全部明细后重算，原始统计保留",
          {
            ...md(t.peakDay),
            hour: r.hour,
            count: r.amount,
            one: t.peakPart,
            messages: t.peakMessages,
            other: peak(t.rest),
            rest: Math.max(...t.rest),
          },
        );
      if (t.silentHours)
        add(
          "clock.silent",
          t.silentHours,
          "个小时格",
          "按日期和小时找有 Codex 记录、无同小时直接输入的格子。任务可能更早开始",
          { records: t.silentRecords },
        );
      if (t.allHoursDay) {
        const d = t.allHoursDay;
        add(
          "clock.all",
          d.records,
          "条记录",
          "只看 Codex。当日每个小时格都有明细。同期输入量单独统计，不能推导同一任务或持续在线",
          { ...md(d.date), minutes: d.minutes, messages: d.messages, hours: 24 },
        );
      }
    }
    if (t.gap) {
      const g = t.gap;
      add(
        "clock.gap",
        1,
        "分钟年假",
        "把 " +
          fmt(total(t.all.hours)) +
          " 条多端明细按时分叠到一天，唯一空格前一分钟有 " +
          g.before +
          " 条，后一分钟 " +
          g.after +
          " 条。并非连续在线",
        { days: t.all.days, covered: t.covered, minuteTime: g.minute, slots: 1440, records: total(t.all.hours) },
      );
      if (g.match && g.second != null)
        add(
          "clock.hit",
          g.minute * 60 + g.second,
          "收到消息",
          g.usageSecond != null
            ? "该条 Codex 消息同一轮的首笔 Token 用量落在下一分钟，主账的秒级时间、用量均吻合。"
            : "同一日期范围，另一份 Codex 直接输入时间落在这个时分。输入仅作并排对照，请求数仍为零",
          {
            ...md(g.match),
            remaining: 60 - g.second,
            secondTime: g.minute * 60 + g.second,
            minuteTime: g.minute,
            ...(g.usageSecond != null
              ? { usageTime: (g.minute + 1) * 60 + g.usageSecond, elapsed: 60 - g.second + g.usageSecond }
              : {}),
          },
        );
    }
  }
  scope = "Codex 本期有用户输入的直接完成回合";
  if (media.closed) {
    const known = sum(media.backends, (v) => v.count);
    add(
      "image.census",
      media.closed,
      "次成功生图",
      "Codex 已结束回合中的成功生图事件，含外层中断及失败。只有明确图片后端字段才计署名，不能用主对话型号猜测",
      {
        known,
        unknown: media.closed - known,
        models: media.backends.length,
        interrupted: media.interrupted,
        failed: media.failed,
      },
    );
  }
  if (media.direct) {
    add("image.direct", media.direct, "次成功生图", "按回合结束日计，生成事件数量不保证实际成品数量", {
      turns: media.turns,
      days: media.days,
      threads: media.threads,
    });
    add(
      "image.flow",
      media.views,
      "次看图",
      "输入按图片块计，查看和成功生成按工具事件计。重复查看也计入，交集按回合计算",
      { inputs: media.inputs, made: media.direct, intersection: media.allThree },
    );
    if (media.confirmed)
      add(
        "image.review",
        media.confirmed,
        "轮有回看",
        "同回合先成功生成再查看，要求生成保存路径与查看路径相同。移动文件和自动展示无法判断",
        { both: media.viewAndDraw, images: media.checked },
      );
    if (media.transparent)
      add("image.alpha", media.transparent, "次透明背景", "只统计参数中明确要求透明的记录，实际图片像素未检查", {
        off: media.opaque,
        unknown: media.direct - media.opaque - media.transparent,
      });
    const peak = media.peak;
    if (peak) {
      const fields = {
        ...md(peak.date),
        monthTotal: peak.monthImages,
        other: peak.monthImages - peak.images,
        rate: share(peak.images, peak.monthImages),
        commands: peak.commands,
        views: peak.views,
        burst: peak.burst,
        total: media.direct,
      };
      add(
        "image.factory",
        peak.images,
        "次生图",
        "同一个直接完成回合的成功生成峰值。按回合结束月比较，允许追加输入",
        fields,
      );
      if (peak.burst > 1)
        add(
          "image.burst",
          peak.burst,
          "次生图",
          "生成次数最高的一轮内，按完成时间或事件时间找十分钟滚动窗口的最大值",
          fields,
          [],
          "image.factory",
        );
      if (peak.duration) {
        const d = peak.duration;
        add(
          "image.parallel",
          Math.round(d.sum / 60),
          "分钟工时",
          "峰值回合内逐次生图时长相加。首尾跨度含空隙，重叠峰值以区间扫描计算",
          {
            wall: Math.round(d.wall / 60),
            parallel: d.parallel,
            images: peak.images,
            wallSeconds: d.wall,
            totalSeconds: d.sum,
          },
          [],
          "image.factory",
        );
      }
    }
    const director = largest(fg, (t) => t.draws),
      most = largest(fg, (t) => t.images);
    if (director && most && director.name !== most.name && most.images)
      add(
        "image.director",
        most.images,
        "次生图",
        "按成功事件关联主对话标签，分别统计事件数和有生图的回合数。旧记录取上下文，均非图片后端",
        { turns: most.draws, other: director.draws },
        [most.name!, director.name!],
      );
  }
  if (media.mcp && media.servers)
    add(
      "tools.mcp",
      media.mcp,
      "次 MCP 调用",
      "去重服务及服务和工具的组合数，事件包含轮询。占比取调用最多的三个服务。仅对可识别通用服务列名称",
      {
        servers: media.servers,
        pairs: media.pairs,
        share: share(media.topCalls, media.mcp),
      },
    );
  if (media.claudeReads) {
    scope = "Claude Code · 项目日志";
    add("image.claude", media.claudeReads, "个图片块", "以工具 ID 回连到 Read 的图片结果，只能证明读图");
  }
  if (media.agy?.calls) {
    scope = "Antigravity · 主记录";
    add(
      "image.agy",
      media.agy.calls,
      "次生图调用",
      "只计主记录里已完成规划步骤的 generate_image 调用，不计为成功成品。首末调用时间差不等于生成时长",
      { minutes: Math.floor(media.agy.span / 60), seconds: media.agy.span % 60, days: media.agy.days },
    );
  }
  const seen = launches.filter((r) => !r.censored);
  if (seen.length) {
    scope = "官方公开发帖与 Codex 首笔可见正用量 · " + zone;
    const addLaunch = (id: string, set: typeof seen) => {
      const lead = largest(set, (r) => r.announced - r.first);
      if (!lead) return;
      const delay = Math.round((lead.first - lead.announced) / 1000);
      const code = lead.explicit ? "明确逐响应型号" : "上下文标签配合正用量";
      add(
        id,
        Math.round(delay / 60),
        "分钟",
        code + "。从官帖到本机首笔记录，按秒计算，展示取整。不代表个人开通时间、手动选择或全网排名",
        {
          ...md(p.day(lead.first)),
          hours: Math.floor(delay / 3600),
          minutes: Math.floor(delay / 60) % 60,
          seconds: delay % 60,
          lag: delay,
          explicit: +lead.explicit,
          minuteTime: p.minute(lead.first),
        },
        [lead.model],
      );
    };
    addLaunch("launch.first", seen);
    addLaunch(
      "launch.signed",
      seen.filter((r) => r.explicit),
    );
    const batches = groups(seen, (t) => t.announced);
    add(
      "launch.batch",
      batches.filter((g) => g.some((t) => t.first - t.announced < 86400000)).length,
      "批当天见",
      "按公开发帖合组，至少一种型号在二十四小时内有正用量。仅限已匹配批次，剔除起始日",
      { batches: batches.length, hours: 24 },
    );
    const valid = seen.filter((t) => t.windows[0] && t.windows[1]);
    const stay = largest(
      valid.filter((t) => t.windows[1]!.records / t.windows[1]!.total >= 0.95),
      (t) => t.windows[1]!.records,
    );
    scope = "本机首见后自然日 · 全部非审核记录";
    if (stay) {
      const [a, b] = stay.windows;
      add(
        "launch.stay",
        b!.total - b!.records,
        "条留给别人",
        "首见为第一天，各取七个自然日比较记录份额。只取完整观察期，含自动调用，不推断偏好",
        {
          first: share(a!.records, a!.total),
          next: round((100 * b!.records) / b!.total),
          total: b!.total,
          records: b!.records,
          days: b!.days,
        },
        [stay.model],
      );
    }
    const decline = largest(
      valid.filter((t) => t.windows[2]),
      (t) => t.windows[0]!.records / t.windows[0]!.total - t.windows[2]!.records / t.windows[2]!.total,
    );
    if (decline) {
      const [first, next, last] = decline.windows.map((g) => share(g!.records, g!.total));
      if (first > last)
        add(
          "launch.fade",
          first,
          "% 首周份额",
          "首见后分七天、七天、十四天观察。选首周与后两周合计份额落差最大的型号",
          { next, last },
          [decline.model],
        );
    }
    for (const batch of batches) {
      const pair = batch
        .filter((r) => r.windows[0] && r.windows[2])
        .sort((a, b) => b.windows[0]!.records - a.windows[0]!.records);
      const first = pair[0],
        other = pair[1];
      if (!other || p.day(first.first) !== p.day(other.first) || first.windows[2]!.records >= other.windows[2]!.records)
        continue;
      const pct = (r: typeof first, k: number) => share(r.windows[k]!.records, r.windows[k]!.total);
      add(
        "launch.flip",
        pct(other, 2),
        "% 后两周份额",
        "同批同日首见，比较第一至七天与第十五至二十八天的全账非审核记录占比",
        { first: pct(first, 0), other: pct(other, 0), late: pct(first, 2) },
        [other.model, first.model],
      );
      break;
    }
  }
  scope = "Codex 七天额度 · 主窗口 · " + zone;
  if (quota.fullDates)
    add("quota.red", quota.fullDates, "天见过满格", "只计有额度快照的日期。同一窗口会反复上报，满格快照不是限流次数", {
      samples: quota.fullSamples,
      days: quota.days,
    });
  const flip = largest(
    quota.flips.filter((t) => t.before === 100 && t.after === 0),
    (t) => t.old - t.low,
  );
  if (flip)
    add(
      "quota.flip",
      Math.floor(flip.low / 1000) - Math.floor(flip.old / 1000),
      "秒",
      "旧读数与新读数的秒级间隔。要求预计截止时间后延且低读数稳定。不判定刷新原因",
      {
        ...md(p.day(flip.low)),
        from: flip.before,
        to: flip.after,
        secondTime: p.minute(flip.low) * 60 + new Date(flip.low).getUTCSeconds(),
      },
    );
  const measured = quota.resets.filter((e) => e.median && e.active >= 3 && e.inside.records && e.endType !== "update");
  scope = "Tibo 公开预告与 CC Switch 的 Codex 明细 · " + zone;
  const busy = largest(measured, (r) => r.inside.records / r.median!.records);
  if (busy && busy.inside.records > busy.median!.records) {
    add(
      "reset.busy",
      round(busy.inside.records / busy.median!.records),
      "倍请求量",
      "从公开预告到" +
        (busy.endType === "zero" ? "本机首个低读数" : "最后一个高读数") +
        "前。历史同钟点等长非零日中位数作基准，可能同时有新品发布，不能证明抢额度",
      {
        ...md(p.day(busy.start)),
        calls: busy.inside.records,
        messages: busy.messages,
        active: busy.active,
        history: busy.days,
        baseline: busy.median!.records,
        minuteTime: p.minute(busy.start),
      },
    );
  }
  const empty = quota.resets.find((e) => !e.inside.records && e.endType === "update");
  if (empty)
    add(
      "reset.empty",
      0,
      "条请求记录",
      "从预告到公开进度更新的留存明细，没有连续账户快照。不能据此确定用户是否在场或被限流",
      {
        ...md(p.day(empty.start)),
        hours: Math.floor((empty.end - empty.start) / 3600000),
        minutes: Math.floor((empty.end - empty.start) / 60000) % 60,
      },
    );
  const contrast = largest(
    measured.filter((e) => e.before.tokens && e.median!.tokens),
    (e) => e.inside.tokens / e.before.tokens,
  );
  if (contrast && contrast !== busy && contrast.inside.tokens / contrast.before.tokens > 2)
    add(
      "reset.control",
      round(contrast.inside.tokens / contrast.before.tokens),
      "倍 Token",
      "从预告至" +
        (contrast.endType === "previous" ? "本机最后高值" : "首次低值") +
        "前。先比紧邻前一等长段，再比此前同钟点有量日的中位数。样本少，仅作对照",
      {
        ...md(p.day(contrast.start)),
        calls: contrast.inside.records,
        tokens: contrast.inside.tokens,
        baseline: Math.round(contrast.median!.tokens),
        history: contrast.days,
        active: contrast.active,
        ratio: Math.round((100 * contrast.inside.tokens) / contrast.median!.tokens),
      },
    );
  const overlap = seen.find((r) => quota.resets.some((e) => e.low && r.first >= e.start && r.first < e.low));
  if (overlap) {
    const e = quota.resets.find((e) => e.low && overlap.first >= e.start && overlap.first < e.low)!;
    const gap = Math.floor(e.low! / 1000) - Math.floor(overlap.first / 1000);
    add(
      "reset.join",
      Math.round(gap / 60),
      "分钟",
      "型号首笔正用量与周窗口首次低值之间的秒级差，两个记录均在同一次公开预告窗口内",
      { ...md(p.day(overlap.first)), seconds: gap, minuteTime: p.minute(overlap.first) },
      [overlap.model],
    );
  }
  return results;
}
