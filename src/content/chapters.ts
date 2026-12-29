import type { Draft, Fact } from "../types.js";

export function chapter(h: Fact): Draft["stories"][number] | undefined {
  const v = h.values;
  const item = (title: string, body: string) => ({ id: h.id, title, body });
  switch (h.id) {
    case "book.half":
      return item("几天用掉一半 Token？", "最忙的 {n} 天，用掉了全年一半的 Token。\n另外 {rest} 天，分剩下那一半。");
    case "book.average":
      if (v.n > v.median * 1.5)
        return item("平均数也会吹牛", "平均每天 {n} 次请求。\n可半数活跃日，连 {median} 次都没超过。");
      return;
    case "book.double":
      return item(
        "哪天最费 Token？",
        "{totalMonth} 月 {totalDay} 日用掉的 Token 最多。\n只看新输入和输出，第一名都是 {month} 月 {day} 日。",
      );
    case "book.cache":
      return item("AI 今年爱翻旧书", "{start} 月，AI 读的内容有 {prior}% 来自缓存。\n到了 {end} 月，复习占了 {n}%。");
    case "book.ratio":
      if (v.n > v.before * 1.5)
        return item(
          "上集回顾比正片长",
          "{first} 月，AI 每写一个 Token，先读 {before} 个。\n到了 {last} 月，写一个得读 {n} 个。",
        );
      return;
    case "model.names":
      if (v.review)
        return item(
          "模型点名册里有位监考老师",
          "去掉自动审核，还剩 {regular} 个名字。\n光是这位监考老师，就有 {review} 条记录。",
        );
      if (v.regular >= 3)
        return item("模型柜又添了新面孔", "这台电脑留下了 {regular} 个常规模型名。\n每翻一页，工牌又换了一张。");
      return;
    case "app.list":
      return item("这台电脑的 AI 阵容", "{model} 接走了 {share}% 的请求。\n任务栏里也有主角和群演。");
    case "app.mix":
      if (v.n >= 3)
        return item(
          v.one > v.days / 2 ? "AI 大多时候单干" : "今天叫了几个 AI？",
          "{one} 天只用一款 AI 工具，{two} 天用了两款。\n正好三款一起开工的，有 {three} 天。",
        );
      return;
    case "app.brand":
      return item(
        "Claude Code 的另一张工牌",
        "Claude Code 的 {total} 次请求里，\n有 {n} 次写着 DeepSeek，占了 {share}%。",
      );
    case "app.rival":
      return item("年度第一也有陪跑日", "{month} 月 {day} 日，{model} 的请求数，\n是 {second} 的 {ratio} 倍。");
    case "app.collision":
      return item(
        "同一秒，几款工具一起忙",
        "把有明细的 {days} 天翻了一遍，多款工具挤在同一秒。\n收银机只有一个出纸口。",
      );
    case "model.volume":
      return item("年度模型接单王", "{model} 出现了 {days} 天，拿走非审核记录的 {share}%。\n这座奖杯有了去处。");
    case "model.double":
      return item("换遍算法，榜首还是它", "按非审核记录，{model} 占 {share}%。\n换成 Token 计分，它还是第一。");
    case "model.medals":
      return item("三项第一，谁也没兼任", "{model} 最常拿日冠，{second} 出勤最多。\n接单最多的，却是 {third}。");
    case "model.fresh":
      return item("哪款模型读的新内容最多？", "{model} 的请求数排第 {rank}。\n只算新输入，它就登顶了。");
    case "model.tail":
      return item("模型榜最后一排在集邮", "一共 {models} 个常规模型名，末十位合计这么多。\n前三位已经分走了 {most}%。");
    case "model.shadow":
      return item("单聊也有旁听生", "有 {solo} 天，人类只用了一款常规模型。\n其中 {n} 天，自动审核也来旁听了。");
    case "model.dominant":
      return item("主角几乎包场的日子", "{days} 个活跃日里，有这些天头名独占九成以上记录。\n其余同事帮忙拍合影。");
    case "model.straight":
      return item("这个模型一来就拿奖", "{model} 每个有记录的日子，都拿了当日第一。\n签到处干脆改成领奖台。");
    case "model.turns":
      if (h.model === h.names?.second) return;
      return item(
        "聊得最多，接单也最多？",
        "在 Codex 里，{model} 聊完了 {n} 轮，排第一。\n换成全机请求数，冠军是 {second}。",
      );
    case "month.coup":
      if (v.n > 28) return;
      return item("新人直冲榜首", "{model} 来了 {n} 天就登顶年度请求榜。\n连试用期都省了。");
    case "month.wait":
      if (v.n < 14) return;
      return item(
        "不接新单，还是第一",
        "{model} 最后一单是 {lastMonth} 月 {lastDay} 日。\n又过了 {n} 天，{second} 才反超。",
      );
    case "month.comeback":
      return item(
        "老搭档杀了个回马枪",
        "{first} 月冠军 {model}，{middle} 月让位给 {second}。\n{n} 月，又把第一名抢了回来。",
      );
    case "month.twelve":
      return item(
        "模型一样多，谁被偏爱？",
        "{before} 月和 {after} 月，各用了 {n} 款模型。\n头名接走的请求，从 {prior}% " +
          (v.current > v.prior ? "涨" : "降") +
          "到了 {current}%。",
      );
    case "month.carousel":
      return item("模型月历", "{first} 月到 {end} 月，月月换冠军。\n奖杯还没捂热，就得打包搬家。");
    case "month.guest":
      if (v.gap > 0 && v.rank === 2)
        return item(
          "客串也能拿银牌",
          "{month} 月，{model} 只来 {n} 天，Token 就排到第二。\n按请求排，离银牌还差 {gap} 条。",
        );
      return;
    case "month.trio":
      return item("一个月，三位冠军", "{model} 接单最多，{second} 出勤最多。\n在 Codex 里聊得最多的，却是 {third}。");
    case "clock.same":
      return item(
        v.n >= 17 && v.n < 22 ? "两个 AI 撞上晚高峰" : "两个 AI 撞上同一个高峰",
        "人类给 Codex 发消息最多的是 {n} 点。\n换成 Claude Code，还是 {n} 点。",
      );
    case "clock.user":
      return item(
        "最爱几点找 Codex？",
        "在 {total} 条直接输入里，{messages} 条挤在这个小时。\n门铃快把这个点背下来了。",
      );
    case "clock.weekend":
      return item(
        v.n >= 22 || v.n < 5 ? "一到周末，夜猫子上线" : "周末的聊天高峰换班了",
        "工作日，人类最爱在 {weekday} 点找 Codex。\n到了周末，聊天高峰挪到了 {n} 点。",
      );
    case "clock.swap":
      return item(
        "凌晨安静了，上午忙起来了",
        "{before} 月到 {month} 月，凌晨输入从 {prior} 条降到 {n} 条。\n上午却从 {oldAm} 条涨到了 {am} 条。",
      );
    case "clock.midnight":
      return item("聊着聊着，就明天了", "人类有 {cases} 次聊着聊着就跨了天。\n最快那次，昨天和今天只隔了 {n} 秒。");
    case "clock.both":
      return item(
        "每天先找哪个 AI？",
        "人类有 {n} 天把两个 AI 都叫上了。\n{claude} 天先找 Claude Code，{codex} 天先找 Codex。",
      );
    case "clock.switch":
      return item(
        "刚问完一个，又找另一个",
        "人类有 {n} 次在五分钟内换了个 AI 聊。\n" +
          (v.roundTrips ? "有 {roundTrips} 次，五分钟里还跑了个来回。" : "刚跟一个聊完，转身就找了另一个。"),
      );
    case "clock.calendar":
      return item("天数对上了，日期没对上", "发消息和用 AI，都是 {n} 天。\n可把日历一对，只有 {both} 天重合。");
    case "clock.three":
      return item(
        "三个高峰，没一个对上",
        (v.oneMonth ? "{month} 月，" : "") +
          "人类给 Codex 发消息最多的是 {input} 点。\n它却在 {records} 点接单最多，{tokens} 点最费 Token。",
      );
    case "clock.outlier":
      return item(
        "一天带偏整张作息表",
        "Codex 在 {hour} 点接的单，{n}% 来自 {month} 月 {day} 日。\n去掉这一天，最忙的钟点就变成 {other} 点。",
      );
    case "clock.silent":
      return item("人没发消息，AI 还在忙", "这些小时里没见到新的直接输入。\n账上却多了 {records} 条 Codex 记录。");
    case "clock.all":
      return item(
        "这天，AI 没缺过一小时",
        "{month} 月 {day} 日，人类给 Codex 发了 {messages} 条消息。\n从零点到深夜，Codex 每个小时都接到了活。",
      );
    case "clock.gap":
      return item(
        "AI 最闲的一分钟",
        "{requestDays}，账上有 {records} 笔 AI 用量。\n一天 {slots} 分钟，唯独 {minuteTime} 一笔都没有。",
      );
    case "clock.hit":
      if (v.usageTime != null)
        return item(
          "人类赶上了，Token 没赶上",
          "{month} 月 {day} 日，人类在 {minuteTime} 给 Codex 发了消息。\n这轮的第一笔用量，却记在了 {nextMinute}。",
        );
      return item(
        "偏偏这时，消息来了",
        "{month} 月 {day} 日，{minuteTime} 没有 Token 入账。\n离 {nextMinute} 还差 {remaining} 秒，Codex 倒是收到了人类的消息。",
      );
    case "image.census":
      if (!v.known) return item("年度匿名画展", "Codex 成功生图 {n} 次。\n画展办完了，画师一个也没签名。");
      return item("今年的画室有多忙？", "一共认出了 {models} 个图片型号。\n还有 {unknown} 次生图，画师没留名字。");
    case "image.direct":
      return item(
        "对话框里开了间画室",
        "{threads} 段对话、{turns} 个完成回合，分布在 {days} 天里。\n终端旁边该摆个画架。",
      );
    case "image.flow":
      if (!v.n || v.n < v.made) return;
      return item(
        "生图之后，还得看图",
        "输入里有 {inputs} 个图片块，AI 成功生成 {made} 次。\n人类和 AI，靠连环画沟通。",
      );
    case "image.factory":
      return item(
        "一轮对话包场了",
        "{month} 月，Codex 一共画了 {monthTotal} 次。\n{n} 次挤在同一轮，其他对话分到 {other} 次。",
      );
    case "image.burst":
      return item("画得最快的十分钟", "{month} 月 {day} 日，AI 在十分钟内画了 {n} 次。\n进度条练成了翻页动画。");
    case "image.parallel":
      if (v.n > v.wall && v.parallel > 1)
        return item(
          "怎么画出了额外工时？",
          "实打实过了 {wall} 分钟，生图却花了 {n} 分钟。\n原来有 {parallel} 支画笔同时开工。",
        );
      return;
    case "image.review":
      return item("画师兼任质检员", "有 {n} 轮，Codex 画完还要回头检查。\n一共翻看了 {images} 份自己的作品。");
    case "image.alpha":
      return item("画完以后，背景去哪了？", "明确关掉透明背景的有 {off} 次。\n还有 {unknown} 次，背景忘了填考勤表。");
    case "image.director":
      return item(
        "谁最常把画笔递给 AI？",
        "{model} 的 {turns} 轮带来这么多次生图。\n按有生图的回合数，{second} 才排第一。",
      );
    case "tools.mcp":
      return item(
        "工具箱里谁最忙？",
        v.servers > 3
          ? "Codex 用过 {servers} 个服务里的 {pairs} 种工具。\n最常用的三个服务，包办了 {share}% 的调用。"
          : "Codex 用过 {servers} 个服务里的 {pairs} 种工具。\n工具箱不大，抽屉倒是拉得勤。",
      );
    case "image.claude":
      return item("Claude 逛画展", "Claude Code 这一年看了 {n} 次图。\n下回逛画展，可以给它办张年卡。");
    case "image.agy":
      if (v.days === 1 && v.minutes < 60)
        return item("Antigravity 限时营业", "{n} 次生图调用，首尾只隔 {minutes} 分 {seconds} 秒。\n开业花篮还在路上。");
      if (v.n >= 8)
        return item("画室换了新招牌", "Antigravity 在 {days} 天里接到 {n} 次生图请求。\n调色盘快比键盘忙了。");
      return;
    case "launch.first":
      if (v.lag >= 86400 || v.n === 0) return;
      return item(
        v.minuteTime < 360 && v.minuteTime * 60 >= v.lag ? "凌晨上新，凌晨就用上了" : "官宣帖还热着",
        "{model} 官宣后 " + (v.hours ? "{hours} 小时 " : "") + "{minutes} 分 {seconds} 秒，\n这台电脑就用上了它。",
      );
    case "launch.signed":
      return item(
        "新模型，多久能上手？",
        "{model} 官宣后 " + (v.hours ? "{hours} 小时 " : "") + "{minutes} 分 {seconds} 秒，\n这台电脑就用上了它。",
      );
    case "launch.batch":
      return item(
        "新模型发布会的常客",
        "在能对上的 {batches} 批上新里，这些不到 {hours} 小时就有本机用量。\n前排该留个座。",
      );
    case "launch.stay":
      return item(
        "新同事一来就包场",
        "{model} 上岗第二周，接了 {records} 单。\n一共 {total} 单。其他模型分剩下的 {n} 单。",
      );
    case "launch.fade":
      return item(
        "新鲜感能保鲜几周？",
        "{model} 第二周还占 {next}%，第三、四周合起来只占 {last}%。\n像极了刚办完的健身卡。",
      );
    case "launch.flip":
      return item(
        "同期出道，后来换位",
        "{second} 首周拿下 {first}% 的请求，后来只剩 {late}%。\n到第三、四周，{model} 以 {n}% 反超。",
      );
    case "quota.red":
      return item("额度到底满过几天？", "周额度用光的画面，Codex 记了 {samples} 次。\n日历一翻，全挤在 {n} 天里。");
    case "quota.flip":
      return item(
        "周额度坐了趟跳楼机",
        "{month} 月 {day} 日，Codex 周额度已用 {from}%。\n{n} 秒后再看，变成了 {to}%。",
      );
    case "reset.busy":
      return item(
        "一听要重置，活儿来了",
        "{month} 月 {day} 日，Tibo 预告额度重置。\nCodex 平常这时接 {baseline} 单，这回接了 {calls} 单。",
      );
    case "reset.empty":
      return item(
        "这回，Codex 一单没接",
        "{month} 月 {day} 日，Tibo 预告额度重置。\n等了 {hours} 小时 {minutes} 分，等来更新，没等来请求。",
      );
    case "reset.control":
      return item(
        "赶在重置前用个够？",
        "{month} 月 {day} 日，重置预告后用量是之前的 {n} 倍。\n可跟平常这个点比，才用了 {ratio}%。",
      );
    case "reset.join":
      return item(
        "新模型和新额度，谁先到？",
        "{month} 月 {day} 日，{model} 先在这台电脑上亮相。\n约 {n} 分钟后，Codex 的周用量才降下来。",
      );
  }
  return;
}
