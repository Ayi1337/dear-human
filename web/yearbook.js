function stampText(value, full = false) {
  return new Date(value).toLocaleString("zh-CN", {
    timeZone: yearbook.zone,
    ...(full ? { year: "numeric" } : {}),
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
}
function clockString(m) {
  return [Math.floor(m / 60) % 24, m % 60].map((n) => String(n).padStart(2, "0")).join(":");
}
function bookTabs({ el, line, text, sheet, fmt, selectedMonth }) {
  const y = yearbook;
  const sum = (rows, k) => rows.reduce((v, r) => v + (k ? r[k] : r), 0);
  const peak = (values) => values.indexOf(Math.max(...values));
  const pct = (n, all) => (all ? (n > 0 && n / all < 0.0005 ? "＜0.1%" : ((n / all) * 100).toFixed(1) + "%") : "—");
  const tiny = (n) => (n >= 1e8 ? (n / 1e8).toFixed(2) + " 亿" : n >= 1e4 ? (n / 1e4).toFixed(2) + " 万" : fmt(n));
  const label = (n) =>
    !n
      ? "无标签"
      : n.startsWith("private-")
        ? "匿名 " + n.slice(8)
        : n === "codex-auto-review"
          ? "自动审核"
          : n
              .replace(/^gpt-/, "")
              .replace(/-(astra|sol|terra|luna)$/i, (_, s) => " " + s[0].toUpperCase() + s.slice(1));
  const clients = {
    codex: "Codex",
    claude: "Claude Code",
    agy: "agy",
    opencode: "OpenCode",
    grokbuild: "Grok Build",
    magpie: "Magpie",
    gemini: "Gemini",
    cursor: "Cursor",
    copilot: "GitHub Copilot",
    "node-repl": "Node REPL",
    "cua-repl": "CUA REPL",
    xcodebuildmcp: "XcodeBuildMCP",
  };
  const client = (n) => clients[n] || label(n);
  const subtitle = (s) => el(sheet, "strong", s, "cutline");
  const note = (s) => el(sheet, "p", s, "notes");
  const big = (s) => el(sheet, "p", s, "figure");
  const source = (title, url) => {
    const a = el(sheet, "a", title + " ↗", "reference");
    a.href = url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
  };
  function pick(options, onSelect) {
    const group = el(sheet, "div", "", "picks");
    options.forEach(([id, title], i) => {
      const b = el(group, "button", title);
      b.setAttribute("aria-pressed", String(!i));
      b.onclick = () => {
        [...group.children].forEach((t) => t.setAttribute("aria-pressed", String(t === b)));
        onSelect(id);
      };
    });
  }
  const mark = () => {
    const d = el(sheet, "div", "", "anchor");
    return () => {
      while (d.nextSibling) d.nextSibling.remove();
    };
  };
  const items = (items, columns) => {
    const tbl = el(sheet, "table", "", "ranks");
    const tr = el(el(tbl, "thead"), "tr");
    for (const key of columns) el(tr, "th", key).scope = "col";
    const body = el(tbl, "tbody");
    for (const row of items) {
      const r = el(body, "tr");
      row.forEach((s) => el(r, "td", s));
    }
  };
  const defaultView = y.base?.records ? y.base : y.general;
  function audit(onChange) {
    if (!y.base?.records) return;
    const wrap = el(sheet, "label", "", "review");
    const b = el(wrap, "input");
    b.type = "checkbox";
    el(wrap, "span", "计入 " + fmt(y.general.records - y.base.records) + " 条自动审核");
    b.onchange = () => onChange(b.checked ? y.general : y.base);
    return wrap;
  }
  function models() {
    let data = defaultView,
      k = "records";
    const options = [
      ["records", "记录"],
      ["tokens", "Token"],
      ["days", "天数"],
      ["crowns", "日冠"],
    ];
    if (!breakdown.unsplit) options.push(["fresh", "新输入"]);
    if (y.turns.some((t) => t.name)) options.push(["count", "回合"]);
    pick(options, (v) => {
      k = v;
      draw();
    });
    const review = audit((v) => {
      data = v;
      draw();
    });
    const clear = mark();
    function draw() {
      clear();
      const direct = k === "count",
        named = y.turns.filter((t) => t.name);
      const arr = direct ? named : data.models;
      const metric = options.find((t) => t[0] === k)[1];
      if (review) review.hidden = direct;
      const ranked = arr.slice().sort((a, b) => b[k] - a[k]);
      const all = direct ? sum(named, "count") : ["crowns", "days"].includes(k) ? data.days : data[k];
      const w = ranked.find((t) => t.name);
      if (!w) {
        text("榜首是位匿名选手。");
        return;
      }
      big(
        label(w.name) +
          " · " +
          (k === "tokens" || k === "fresh" ? tiny(w[k]) : fmt(w[k])) +
          " " +
          { records: "条", count: "轮", fresh: "新输入 Token", crowns: "次日冠", days: "天", tokens: "Token" }[k],
      );
      if (direct) {
        items(
          ranked.map((r) => [label(r.name), fmt(r.count), pct(r.count, all)]),
          ["模型", "对话轮数", "占比"],
        );
      } else {
        text(
          arr.filter((t) => t.name).length +
            " 款模型 · " +
            fmt(data.records) +
            " 条记录 · " +
            tiny(data.tokens) +
            " Token",
        );
        items(
          ranked.map((r) => [
            r.name?.startsWith("private-") ? label(r.name) : r.name || "无标签",
            fmt(r[k]),
            pct(r[k], all),
          ]),
          ["模型", metric, k === "days" ? "覆盖率" : "份额"],
        );
      }
    }
    draw();
  }
  function monthly() {
    let data = defaultView,
      k = "records",
      selected = selectedMonth ?? data.months.at(-1)?.month;
    const colors = atelier().tones;
    const metrics = [
      ["records", "记录数"],
      ["tokens", "Token"],
    ];
    if (y.turns.some((t) => t.name)) metrics.push(["count", "Codex 回合"]);
    pick(metrics, (key) => {
      k = key;
      draw();
    });
    const review = audit((v) => {
      data = v;
      draw();
    });
    const clear = mark();
    function draw() {
      clear();
      const turn = k === "count";
      if (review) review.hidden = turn;
      const months = (turn ? y.turnMonths : data.months)
        .map((g) => {
          const mix = g.mix
            .filter((m) => !turn || m.name)
            .slice()
            .sort((a, b) => b[k] - a[k]);
          return { ...g, mix, top: mix.find((m) => m.name), all: sum(mix, k) };
        })
        .filter((g) => g.all);
      if (!months.some((r) => r.month === selected)) selected = months.at(-1)?.month;
      const leads = [...new Set([...months.map((m) => m.top?.name)])].filter(Boolean).slice(0, 8);
      const legend = el(sheet, "div", "", "palette");
      leads.forEach((n, i) => {
        const s = el(legend, "span");
        const dot = el(s, "i");
        dot.style.background = colors[i];
        s.append(label(n));
      });
      const rem = el(legend, "span");
      el(rem, "i").style.background = colors[leads.length];
      rem.append("其余");
      const grid = el(sheet, "div", "", "lineup");
      grid.setAttribute("aria-label", "每月模型份额，点击月份查看明细");
      for (const m of months) {
        const b = el(grid, "button");
        b.setAttribute("aria-pressed", String(selected === m.month));
        b.setAttribute("aria-label", m.month + " 月 · " + label(m.top?.name) + " · " + pct(m.top?.[k] ?? 0, m.all));
        el(b, "b", m.month + " 月");
        const track = el(b, "div", "", "stack"),
          keys = new Set(leads);
        const other = sum(
          m.mix.filter((x) => !keys.has(x.name)),
          k,
        );
        [...leads, null].forEach((name, i) => {
          const n = name ? m.mix.find((t) => t.name === name)?.[k] || 0 : other;
          if (!n) return;
          const piece = el(track, "i");
          piece.style.width = (100 * n) / m.all + "%";
          piece.style.background = colors[i];
        });
        el(b, "em", label(m.top?.name));
        el(b, "b", pct(m.top?.[k] ?? 0, m.all));
        b.onclick = () => {
          selected = m.month;
          for (const t of grid.children) t.setAttribute("aria-pressed", String(b === t));
          renderMonth(m);
        };
      }
      note("点月份看当月阵容");
      const posterData = calendarData(y, k, !!review?.querySelector("input")?.checked);
      if (posterData.months.length && posterData.legend.length > 1) {
        const saveMonth = el(sheet, "button", "保存这张模型月历", "option");
        saveMonth.onclick = () => save(false, undefined, posterData);
      }
      const clearMonth = mark();
      function renderMonth(m) {
        clearMonth();
        const headline = subtitle(
          m.month +
            " 月 · " +
            m.mix.filter((r) => r.name).length +
            " 款模型 · " +
            (k === "tokens" ? tiny(m.all) + " Token" : fmt(m.all) + (turn ? " 轮" : " 条")),
        );
        headline.setAttribute("aria-live", "polite");
        items(
          m.mix.map((r) => [label(r.name), k === "tokens" ? tiny(r[k]) : fmt(r[k]), pct(r[k], m.all)]),
          ["本月阵容", metrics.find((v) => v[0] === k)[1], "占比"],
        );
        if (!turn && data.changes.length > 1) {
          subtitle("年度累计榜的交接日");
          for (const r of data.changes) line(r.date.slice(5) + "　" + label(r.name), fmt(r.records) + " 条");
        }
      }
      const m = months.find((g) => g.month === selected);
      if (m) renderMonth(m);
    }
    draw();
  }
  function tools() {
    const apps = y.clients;
    big(apps.length + " 个客户端，谁在值班？");
    items(
      apps.map((r) => [client(r.name), fmt(r.records), pct(r.records, y.general.records), r.days]),
      ["客户端", "记录", "份额", "天数"],
    );
    if (!apps.length) return;
    subtitle("客户端里面住着谁？");
    const select = el(sheet, "select", "", "pick-one");
    select.setAttribute("aria-label", "选择客户端");
    for (const a of apps) el(select, "option", client(a.name)).value = a.name;
    if (apps.some((r) => r.name === "claude")) select.value = "claude";
    const clear = mark();
    select.onchange = () => {
      clear();
      const one = apps.find((v) => v.name === select.value);
      items(
        one.mix.map((r) => [label(r.name), fmt(r.records), pct(r.records, one.records)]),
        ["模型", "记录", "工具内占比"],
      );

      const m = y.media;
      if (m.mcp) {
        subtitle("Codex 的工具抽屉");
        line("MCP 调用", fmt(m.mcp) + " 次");
        if (m.pairs) line("服务和工具组合", m.servers + " 个服务 · " + m.pairs + " 种组合");
        for (const row of m.top) line(client(row.name), fmt(row.count) + " 次");
      }
      if (m.agy) line("agy", fmt(m.agy.responses) + " 次回复");
    };
    select.onchange();
  }
  function imagesView() {
    const m = y.media,
      pk = m.peak;
    if (m.closed) {
      const known = sum(m.backends, "count");
      big(fmt(m.closed) + " 次成功生图");
      line("有画师署名", fmt(known) + " 次");
      for (const b of m.backends) line(b.name, fmt(b.count) + " 次");
      line("匿名画师", fmt(m.closed - known) + " 次");
    }
    if (m.direct || m.views || m.inputs) {
      subtitle("聊完的这几轮");
      line("人类传图", fmt(m.inputs) + " 块 · " + m.inputTurns + " 轮");
      line("AI 看图", fmt(m.views) + " 次 · " + m.viewTurns + " 轮");
      line("成功生图", fmt(m.direct) + " 次 · " + m.turns + " 轮");
      if (m.direct) {
        line("三件事都发生", m.allThree + " 轮");
        line("既生成又查看", m.viewAndDraw + " 轮");
        line("画完又看", m.confirmed + " 轮 · " + m.checked + " 次生成");
        const directors = y.turns.filter((t) => t.images && t.name).sort((a, b) => b.images - a.images);
        if (directors.length) {
          subtitle("谁最常请画师？");
          items(
            directors.map((r) => [label(r.name), r.draws, r.images]),
            ["对话模型", "回合", "生图次数"],
          );
        }
      }
    }
    if (pk) {
      subtitle(pk.date + " · 这一轮交了 " + pk.images + " 次");
      line("当月总计", fmt(pk.monthImages) + " 次");
      if (pk.burst) line("最密的十分钟", pk.burst + " 次");
      if (pk.duration) {
        const lapse = (sec) => Math.floor(sec / 60) + " 分 " + (sec % 60) + " 秒";
        line("实际用时", lapse(pk.duration.wall));
        line("画笔总工时", lapse(pk.duration.sum));
        line("同时开画", pk.duration.parallel + " 项");
      }
    }
    if (m.agy?.calls || m.claudeReads) {
      subtitle("隔壁的画室");
      if (m.agy?.calls) line("agy 生图工具调用", m.agy.calls + " 次");
      if (m.claudeReads) line("Claude Code 读图", m.claudeReads + " 次");
    }
  }
  function rhythm() {
    const c = y.clock,
      m = c.machine;
    const views = [
      ["Codex 输入", c.user],
      ["Claude 输入", c.claude],
      ["周末输入", c.weekends],
    ];
    if (m) {
      views.push(
        ["同期输入", m.inputs],
        ["同期记录", m.codex],
        ["同期 Token", { hours: m.tokens, days: m.codex.days }],
      );
      if (m.peakDay && sum(m.rest))
        views.push(["去掉 " + m.peakDay.slice(5), { hours: m.rest, days: m.codex.days - 1 }]);
    }
    const available = views.filter(([, v]) => sum(v.hours));
    if (!available.length) return;
    pick(
      available.map(([title], i) => [i, title]),
      draw,
    );
    const clear = mark();
    function draw(index) {
      clear();
      const [title, v] = available[index],
        h = peak(v.hours),
        max = v.hours[h],
        same = title.startsWith("同期") || title.startsWith("去掉");
      big(clockString(h * 60) + "　" + (title.includes("Token") ? tiny(max) + " Token" : fmt(max) + " 条"));
      const chart = el(sheet, "div", "", "hourplot");
      chart.setAttribute("role", "img");
      chart.setAttribute("aria-label", title + "分布，最高峰在 " + h + " 点");
      v.hours.forEach((n, i) => {
        const col = el(chart, "div", "", "hour");
        const bar = el(col, "i");
        bar.style.height = (100 * n) / max + "%";
        bar.title = i + " 点 · " + fmt(n);
        if (i === h) bar.className = "high";
        if (i % 3 === 0) el(col, "b", String(i));
      });
      if (same) note(m.first + " 至 " + m.last);
      const detail = el(sheet, "details", "", "extra-detail");
      el(detail, "summary", "逐小时看");
      const nums = el(detail, "div", "", "raw-hours");
      v.hours.forEach((n, i) => el(nums, "div", clockString(i * 60) + "　" + fmt(n)));
      if (m && sum(m.codex.hours)) {
        subtitle("三只钟，三个高峰");
        if (sum(m.inputs.hours)) line("输入高峰", peak(m.inputs.hours) + " 点");
        line("记录高峰", peak(m.codex.hours) + " 点");
        line("Token 高峰", peak(m.tokens) + " 点");
        if (m.peakDay) line(m.peakDay.slice(5) + " 对峰值小时的贡献", pct(m.peakPart, Math.max(...m.codex.hours)));
      }
      if (m?.gap) {
        const g = m.gap;
        subtitle("唯一没有 Token 入账的一分钟");
        text("这 " + m.all.days + " 天里，只有 " + clockString(g.minute) + " 从没记过一笔用量。");
        const strip = el(sheet, "div", "", "gap-strip");
        [g.before, 0, g.after].forEach((n, i) => {
          const slot = el(strip, "div");
          el(slot, "b", clockString(g.minute + i - 1 + 1440));
          el(slot, "div", n + " 条");
        });
        if (g.match && g.second != null) {
          const flip = el(sheet, "button", "那一分钟，发生了什么？", "option");
          flip.onclick = () => {
            const center = strip.children[1];
            center.classList.add("lit");
            center.lastChild.textContent = "有消息";
            note(
              g.match +
                " · " +
                clockString(g.minute) +
                ":" +
                String(g.second).padStart(2, "0") +
                "，人类给 Codex 发了消息。",
            );
            if (g.usageSecond != null)
              note(
                60 -
                  g.second +
                  g.usageSecond +
                  " 秒后，这轮的首笔 Token 用量记在了 " +
                  clockString(g.minute + 1) +
                  ":" +
                  String(g.usageSecond).padStart(2, "0") +
                  "。",
              );
            flip.remove();
          };
        }
      }
      if (c.bands.length) {
        subtitle("Codex 输入 · 按月换班");
        items(
          c.bands.map((r) => [r.month + " 月", ...r.counts]),
          ["月份", "00–06", "06–12", "12–18", "18–24"],
        );
      }
    }
    draw(0);
  }
  function release() {
    const choices = y.launches;
    const select = el(sheet, "select", "", "pick-one");
    select.setAttribute("aria-label", "选择上新型号");
    choices.forEach((r) => (el(select, "option", r.model).value = r.model));
    select.value =
      choices.find((x) => !x.censored && x.explicit)?.model ||
      choices.find((x) => !x.censored)?.model ||
      choices[0].model;
    const clear = mark();
    const lag = (t) => {
      const s = Math.round(t / 1000);
      return (
        (s >= 3600 ? Math.floor(s / 3600) + " 小时 " : "") + Math.floor((s % 3600) / 60) + " 分 " + (s % 60) + " 秒"
      );
    };
    select.onchange = () => {
      clear();
      const r = choices.find((x) => x.model === select.value);
      big(r.censored ? "最早那天就在" : lag(r.first - r.announced));
      line("官宣", stampText(r.announced));
      line("这台电脑第一次用", stampText(r.first));
      subtitle("后来还用吗？");
      ["第一周", "第二周", "第三、四周"].forEach((title, i) => {
        const v = r.windows[i];
        line(title, v ? fmt(v.records) + " / " + fmt(v.total) + " · " + pct(v.records, v.total) : "—");
      });

      subtitle("新品到场时间表");
      items(
        choices.map((v) => [
          label(v.model),
          stampText(v.first).slice(0, 5),
          v.censored ? "起始日" : lag(v.first - v.announced),
        ]),
        ["标签", "首见", "距发帖"],
      );
      const origin = y.references.release.find((v) => v.at === r.announced);
      if (origin) source("本次发布原帖", origin.url);
      source("Codex 更新记录", y.references.timeline);
    };
    select.onchange();
  }
  function quota() {
    const q = y.quota;
    if (q.resets.length) {
      const pad = el(sheet, "div", "", "reset-pads");
      const clear = mark();
      for (const e of q.resets) {
        const cell = el(pad, "button");
        el(cell, "b", stampText(e.start).slice(0, 5));
        el(cell, "strong", fmt(e.inside.records));
        el(cell, "small", "条记录");
        cell.onclick = () => {
          clear();
          for (const b of pad.children) b.setAttribute("aria-pressed", String(cell === b));
          subtitle("Tibo 说要重置了");
          line("公开预告", stampText(e.start));
          if (e.target) line("预告时间", stampText(e.target));
          if (e.atTarget) line("至截止点前", fmt(e.atTarget.records) + " 条");
          if (e.old) line("已用 " + e.oldPercent + "%", stampText(e.old));
          if (e.low) line("额度条回落", stampText(e.low));
          if (e.stable) line("稳定下来", stampText(e.stable));
          line("公开更新", stampText(e.update));
          items(
            [
              ["本次", e.inside],
              ["前一段", e.before],
              ["平常这个点", e.median],
              ["后一段", e.after],
            ]
              .filter(([, v]) => v)
              .map(([key, v]) => [key, fmt(v.records), tiny(v.tokens)]),
            ["时段", "记录", "Token"],
          );
          line("人类发消息", e.messages + " 条");
          const origin = y.references.resets.find((v) => v.at === e.start);
          if (origin) {
            source("预告原帖", origin.url);
            source("公开更新", origin.update);
          }
          source("时间存档", y.references.archive);
          meter();
        };
      }
      pad.firstChild.click();
    } else meter();
    function meter() {
      if (q.days) {
        subtitle("每周额度");
        line("记录天数", q.days + " 天");
        line("拍到满格", fmt(q.fullSamples) + " 条 · " + q.fullDates + " 天");
        line("进度条回落", q.transitions + " 次");
      }
      source("官方重置说明", y.references.policy);
    }
  }

  function activity() {
    const days = new Map(y.days.map(([label, count, tokens]) => [label, [count, tokens]]));
    const busiest = y.days.reduce((a, b) => (b[1] > a[1] ? b : a));
    const first = y.days[0][0],
      last = y.days.at(-1)[0];
    let focused = focusedDay && focusedDay >= first && focusedDay <= last ? focusedDay : busiest[0],
      key = 0;
    const credits = (report.receipt.ledger === "native" || report.receipt.ledger === "combined") ? " 条记录" : " 次请求";
    const select = el(sheet, "div", "", "picks");
    const month = el(sheet, "div", "", "day-step");
    const previous = el(month, "button", "‹"),
      name = el(month, "b"),
      next = el(month, "button", "›");
    previous.setAttribute("aria-label", "上个月");
    next.setAttribute("aria-label", "下个月");
    const monthTotal = el(sheet, "p", "", "month-total");
    const grid = el(sheet, "div", "", "day-grid");
    const readout = el(sheet, "p", "", "day-readout");
    readout.setAttribute("aria-live", "polite");
    const jump = el(sheet, "button", "跳到记录最多的一天", "option secondary");
    function draw() {
      const prefix = focused.slice(0, 7);
      const [year, mon] = prefix.split("-").map(Number);
      const nums = y.days.map((d) => d[key + 1]).sort((a, b) => a - b);
      const daily = y.days.filter(([date]) => date.startsWith(prefix));
      name.textContent = year + " 年 " + mon + " 月";
      previous.disabled = prefix <= first.slice(0, 7);
      next.disabled = prefix >= last.slice(0, 7);
      monthTotal.textContent =
        daily.length +
        " 天活跃  ·  " +
        fmt(daily.reduce((n, d) => n + d[1], 0)) +
        credits +
        "  ·  " +
        tiny(daily.reduce((n, d) => n + d[2], 0)) +
        " Token";
      grid.replaceChildren();
      for (const s of "一二三四五六日") el(grid, "b", s);
      const offset = (new Date(Date.UTC(year, mon - 1, 1)).getUTCDay() + 6) % 7;
      for (let d = 1; d <= new Date(Date.UTC(year, mon, 0)).getUTCDate(); d++) {
        const date = prefix + "-" + String(d).padStart(2, "0");
        const values = days.get(date);
        const b = el(grid, "button", String(d));
        if (d === 1) b.style.gridColumnStart = 1 + offset;
        b.disabled = date < first || date > last;
        b.dataset.color = values
          ? 1 + [1, 2, 3].filter((q) => values[key] > nums[Math.ceil((nums.length * q) / 4) - 1]).length
          : 0;
        const info =
          mon +
          " 月 " +
          d +
          " 日  ·  " +
          (values
            ? fmt(values[0]) + credits + "  ·  " + fmt(values[1]) + " Token"
            : b.disabled
              ? "记录范围外"
              : "无用量记录");
        b.setAttribute("aria-label", info);
        b.onclick = () => {
          grid.querySelector('[aria-pressed="true"]')?.setAttribute("aria-pressed", "false");
          b.setAttribute("aria-pressed", "true");
          readout.textContent = info;
          focusedDay = focused = date;
        };
        if (date === focused) b.onclick();
      }
      jump.textContent = key ? "跳到 Token 最多的一天" : "跳到记录最多的一天";
    }
    function move(delta) {
      const current = new Date(focused + "T00:00:00Z");
      const prefix = new Date(Date.UTC(current.getUTCFullYear(), current.getUTCMonth() + delta, 1))
        .toISOString()
        .slice(0, 7);
      focused = y.days.find(([d]) => d.startsWith(prefix))?.[0] ?? prefix + "-01";
      draw();
    }
    previous.onclick = () => move(-1);
    next.onclick = () => move(1);
    jump.onclick = () => {
      focused = y.days.reduce((a, b) => (b[key + 1] > a[key + 1] ? b : a))[0];
      draw();
    };
    for (const t of ["记录数", "Token"]) {
      const b = el(select, "button", t);
      b.onclick = () => {
        key = Number(t === "Token");
        for (const o of select.children) o.setAttribute("aria-pressed", String(o === b));
        draw();
      };
    }
    select.firstChild.click();
    note("颜色越深，这天越忙。");
  }

  const tabs = [
    ...(y.days?.length ? [["activity", "日历", activity]] : []),
    ["model", "模型", models],
    ["mix", "月榜", monthly],
    ["tools", "工具", tools],
  ];
  const m = y.media,
    c = y.clock;
  if (m.closed || m.direct || m.views || m.inputs || m.agy?.calls || m.claudeReads)
    tabs.push(["image", "画室", imagesView]);
  if (c.user.days || c.claude.days || c.machine?.codex.days) tabs.push(["clock", "作息", rhythm]);
  if (y.launches.length) tabs.push(["launch", "上新", release]);
  if (y.quota.days || y.quota.resets.length) tabs.push(["quota", "额度", quota]);
  return tabs;
}

function encore(index) {
  const old = dialog.open && dialog.classList.contains("encore") && !still;
  const snapshot = old && dialog.querySelector(".extra-page > svg")?.cloneNode(true);
  const prev = old && Number(dialog.querySelector("select").value);
  modal("加映 · " + (index + 1) + " / " + bonus.length);
  dialog.className = "encore";
  const panel = $("inside"),
    t = bonus[index];
  const make = (node, tag, str) => {
    const e = document.createElement(tag);
    if (str != null) e.textContent = str;
    node.appendChild(e);
    return e;
  };
  const choose = make(panel, "select");
  choose.className = "pick-one";
  choose.setAttribute("aria-label", "挑一则加映故事");
  bonus.forEach((s, i) => {
    const opt = make(choose, "option", s.title);
    opt.value = String(i);
  });
  choose.value = String(index);
  choose.onchange = () => encore(+choose.value);
  const scene = make(panel, "div");
  scene.className = "extra-page";
  scene.innerHTML = poster(
    { year: report.year, persona: report.persona, stories: [t] },
    1,
    images,
    colors,
    false,
    true,
    true,
  );
  scene.firstElementChild.setAttribute("aria-label", t.title + "，" + metric(t) + t.unit + "。" + t.body);
  const play = () => animateScene(scene, t, null, "extra");
  if (t.figure) {
    const dir = prev === (index + 1) % bonus.length ? -1 : 1;
    const cut = snapshot ? turnPage(t, dir, { host: scene, snapshot }) : null;
    animateScene(scene, t, cut, "extra");
  }
  let start;
  scene.ontouchstart = (e) => {
    start = e.touches.length === 1 ? e.touches[0] : null;
  };
  scene.ontouchend = (e) => {
    if (!start) return;
    const end = e.changedTouches[0],
      dx = end.clientX - start.clientX;
    if (Math.abs(dx) > 40 && Math.abs(dx) > 1.5 * Math.abs(end.clientY - start.clientY))
      encore((index - Math.sign(dx) + bonus.length) % bonus.length);
    start = null;
  };
  const controls = make(panel, "div");
  controls.className = "picks";
  [
    ["上一则", () => encore((index + bonus.length - 1) % bonus.length)],
    ["保存图片", () => save(false, index)],
    ["下一则", () => encore((index + 1) % bonus.length)],
  ].forEach(([s, fn]) => (make(controls, "button", s).onclick = fn));
  if (!still && t.figure) control("重播本页动效", play, "option secondary");
  if (!$("sendpage").hidden) control("分享这张图片", () => save(false, index, undefined, true), "option");
  control("回到目录", menu, "option secondary");
}
