"use strict";
const $ = (id) => document.getElementById(id);
const {
  report,
  colors,
  images,
  portraitDescription,
  publicURL,
  only,
  demo,
  download,
  breakdown,
  yearbook,
  chapters,
  bonus = [],
} = JSON.parse($("payload").textContent);
const pages = [
  { title: "这台电脑的", value: "AI 年报", body: front(report).body, art: "letter" },
  ...report.stories,
  ...(report.receipt ? [{ title: "年度小票", value: "", body: "", art: "paper", isReceipt: true }] : []),
  { title: "年度称号", value: report.persona.name, body: report.persona.tagline, art: "honor" },
];
const dialog = $("dialog");
const mobile = matchMedia("(max-aspect-ratio:11/10)");
const motion = matchMedia("(prefers-reduced-motion:reduce)");
const last = pages.length - 1;
if (report.receipt) $("ticket").innerHTML = ticket(report.receipt, report.year);
const single = only ? 1 : null;
let focusedDay;
let at = -1,
  notice,
  playing = false,
  timer;

function toast(message) {
  clearTimeout(notice);
  $("toast").textContent = message;
  $("toast").hidden = false;
  notice = setTimeout(() => ($("toast").hidden = true), 2500);
}
const control = (text, fn, cls = "") => {
  const b = document.createElement("button");
  b.textContent = text;
  b.onclick = fn;
  b.className = cls;
  $("inside").append(b);
  return b;
};

function fitStory() {
  const page = pages[at],
    plot = $("chart");
  const wide = window.innerWidth > window.innerHeight * 1.13;
  const extra = wide
    ? 0
    : Math.max(0, Math.min(284, Math.round((plot.clientHeight * 1080) / Math.max(plot.clientWidth, 1) - 1280)));
  const key = wide ? "wide" : String(extra);
  if (plot.dataset.orientation === key) return;
  plot.dataset.orientation = key;
  $("readout").hidden = true;
  live.main?.finish();
  plot.innerHTML = spread(page, report.year, images[page.art], wide, extra, true);
  if (page.figure.kind === "heat") calendarFocus();
  if (page.figure.kind === "race" && yearbook && report.receipt) {
    plot.querySelectorAll("[data-month]").forEach((cell) => {
      const month = Number(cell.dataset.month);
      cell.setAttribute("tabindex", "0");
      cell.setAttribute("role", "button");
      cell.setAttribute("aria-label", "查看 " + month + " 月模型阵容");
      const openMonth = () => receiptDetails("mix", month);
      cell.addEventListener("click", openMonth);
      cell.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openMonth();
        }
      });
    });
  }
}
function calendarFocus() {
  const svg = $("chart").firstElementChild,
    note = $("readout");
  const start = Date.UTC(report.year, 0, 1);
  const dates = new Map(yearbook?.days?.map(([day, records, tokens]) => [day, [records, tokens]]));
  let lastCell;
  function activate(cell) {
    if (lastCell === cell) return;
    lastCell?.classList.remove("current");
    lastCell = cell;
    if (!cell) {
      note.hidden = true;
      schedule();
      return;
    }
    cell.classList.add("current");
    const date = new Date(start + Number(cell.dataset.day) * 86400000);
    focusedDay = date.toISOString().slice(0, 10);
    const day = dates.get(focusedDay);
    const unit = (report.receipt?.ledger === "native" || report.receipt?.ledger === "combined") ? " 条记录" : " 次请求";
    note.hidden = false;
    stopCountdown();
    note.textContent = day
      ? date.getUTCMonth() +
        1 +
        " 月 " +
        date.getUTCDate() +
        " 日  ·  " +
        day[0].toLocaleString("en-US") +
        unit +
        "  ·  " +
        day[1].toLocaleString("en-US") +
        " Token"
      : cell.querySelector("title").textContent;
  }
  const atDay = (e) => e.target.closest("[data-day]");
  svg.addEventListener("pointermove", (e) => {
    const day = atDay(e);
    if (day && e.pointerType !== "touch") activate(day);
  });
  svg.addEventListener("pointerleave", (e) => {
    if (e.pointerType !== "touch") activate();
  });
  svg.addEventListener("click", (e) => activate(atDay(e)));
  svg.setAttribute("tabindex", "0");
  svg.setAttribute("aria-label", "全年有用量的日期。左右键逐日查看，上下键前后移动一周。");
  svg.addEventListener("blur", () => activate());
  svg.addEventListener("keydown", (e) => {
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    if (!Object.hasOwn(by, e.key)) return;
    e.stopPropagation();
    e.preventDefault();
    const cells = svg.querySelectorAll("[data-day]");
    const first = pages[at].figure.tiles.search(/[1-4]/);
    activate(
      cells[Math.max(0, Math.min(cells.length - 1, lastCell ? Number(lastCell.dataset.day) + by[e.key] : first))],
    );
  });
}

function fit() {
  if (pages[at]?.isReceipt) return;
  if (pages[at]?.figure) return fitStory();
  const copy = $("copy"),
    num = $("num"),
    unit = $("unit"),
    line = $("line"),
    hero = $("metric");
  num.style.fontSize = "";
  unit.style.fontSize = "";
  line.style.fontSize = "";
  const width =
    copy.clientWidth - parseFloat(getComputedStyle(copy).paddingLeft) - parseFloat(getComputedStyle(copy).paddingRight);
  const base = parseFloat(getComputedStyle(num).fontSize);
  if (unit.offsetWidth > width * 0.61)
    unit.style.fontSize = (parseFloat(getComputedStyle(unit).fontSize) * width * 0.61) / unit.offsetWidth + "px";
  if (hero.scrollWidth > width)
    num.style.fontSize =
      Math.max(
        10,
        ((base * (width - unit.offsetWidth - parseFloat(getComputedStyle(hero).gap))) / num.offsetWidth) * 0.97,
      ) + "px";
  if (mobile.matches && at > 0 && at < last) {
    let px = parseFloat(getComputedStyle(line).fontSize);
    const page = $("page");
    while (($("book").offsetHeight > window.innerHeight + 1 || page.scrollHeight > page.clientHeight + 1) && px > 14) {
      px = Math.max(14, px - 0.5);
      line.style.fontSize = px + "px";
    }
  }
  if (!mobile.matches) {
    const allowance = $("page").clientHeight - $("action").offsetHeight - window.innerHeight * 0.115;
    let px = parseFloat(getComputedStyle(line).fontSize);
    while (copy.offsetHeight > allowance && px > 15) {
      line.style.fontSize = --px + "px";
    }
  }
}
function advance() {
  show(at === last ? 0 : at + 1);
}

const live = { main: null, extra: null };
let paused = false,
  still = motion.matches,
  saving = 0;
const historyData = yearbook?.race?.length
  ? { race: yearbook.race, legend: pages.find((s) => s.figure?.kind === "race")?.figure.legend }
  : null;
function transport() {
  $("transport").hidden = still;
  const icon = live.main ? (paused ? "playIcon" : "pauseIcon") : "again";
  const text = live.main ? (paused ? "继续" : "暂停") : "重播";
  const btn = $("playClip");
  btn.querySelector("use").setAttribute("href", "#" + icon);
  btn.querySelector("span").textContent = text;
  btn.setAttribute("aria-label", text + "本页动效");
  btn.title = text + "本页动效";
  $("settle").disabled = !live.main;
  $("flow").hidden = !!only;
  $("flow").setAttribute("aria-pressed", String(playing));
  $("flow").title = playing ? "停止自动翻页" : "自动播放整份年报";
  $("flow").textContent = playing ? "停止" : "连播";
  if (at === 0) $("action").firstChild.textContent = still ? "翻开年报" : "播放年报";
}
function stopCountdown() {
  clearTimeout(timer);
  $("track").querySelector(".countdown")?.classList.remove("countdown");
}
function schedule() {
  stopCountdown();
  live.main?.pause(paused || dialog.open || document.hidden);
  live.extra?.pause(!dialog.open || document.hidden);
  transport();
  if (
    playing &&
    !paused &&
    !live.main &&
    !dialog.open &&
    at !== last &&
    !document.hidden &&
    !touch &&
    !saving &&
    $("readout").hidden
  ) {
    const delay = pages[at].isReceipt ? 6000 : Math.min(6200, Math.max(3100, 1590 + pages[at].body.length * 64));
    if (!still) {
      const step = $("track").children[at];
      step.classList.add("countdown");
      step.style.setProperty("--delay", delay + "ms");
    }
    timer = setTimeout(advance, still ? Math.max(6000, delay) : delay);
  }
}
function animateScene(host, page, leaving = null, kind = "main") {
  live[kind]?.finish();
  if (kind === "main") paused = false;
  if (!still) {
    const clip = storyboard(host, page, historyData, leaving, () => {
      if (live[kind] !== clip) return;
      live[kind] = null;
      if (kind === "main") paused = false;
      schedule();
    });
    live[kind] = clip;
  }
  schedule();
}
function replay() {
  if (!still) animateScene($("page"), pages[at]);
}
function toggleClip() {
  if (!live.main) return replay();
  paused = !paused;
  schedule();
}
function flow() {
  playing = !playing;
  paused = false;
  if (playing && at === last) show(0);
  schedule();
}
function setStill(value) {
  still = value;
  live.main?.finish();
  live.extra?.finish();
  if (!value) replay();
  else schedule();
}

function metric(page) {
  return page.format === "clock"
    ? new Date(page.value * 1000).toISOString().slice(11, 19)
    : page.value.toLocaleString("en-US", { maximumFractionDigits: 3 });
}
function show(i) {
  if (i < 0 || i > last || (single != null && i !== single)) return;
  const page = pages[i],
    before = at;
  const leaving =
    before >= 0 && i !== before && !still && !document.hidden ? turnPage(page, i > before ? 1 : -1) : null;
  live.main?.finish();
  $("toast").hidden = true;
  at = i;
  if (at === last) playing = false;
  $("book").className = i === 0 ? "cover" : i === last ? "badge" : page.isReceipt ? "receipt" : "story";
  $("ticket").hidden = !page.isReceipt;
  $("book").toggleAttribute("data-figure", !!page.figure);
  const plot = $("chart");
  plot.hidden = !page.figure;
  plot.replaceChildren();
  delete plot.dataset.orientation;
  $("readout").hidden = true;
  document.documentElement.style.setProperty(
    "--paper",
    page.figure ? paperColor(page, colors) : colors[page.isReceipt ? "receipt" : page.art],
  );
  $("download").lastChild.textContent = page.isReceipt ? "保存小票" : i === last ? "保存称号" : "保存图片";
  $("heading").textContent = page.title;
  $("line").textContent = page.body;
  const percent = page.figure && page.unit.startsWith("%");
  $("num").textContent = metric(page) + (percent ? "%" : "");
  $("unit").textContent = percent ? page.unit.slice(1).trim() : page.unit || "";
  for (const id of ["metric", "heading", "line", "num", "unit"]) $(id).removeAttribute("style");
  if (i !== before) {
    $("art").alt = page.art === "honor" ? portraitDescription : "";
    $("art").src = images[page.art];
  }
  const action = $("action");
  action.hidden = false;
  if (!i) {
    action.innerHTML = '翻开年报<svg aria-hidden="true"><use href="#right"/></svg>';
    action.onclick = () => {
      if (!still) playing = true;
      advance();
    };
  } else if (i === last && bonus.length) {
    action.innerHTML = "还有 " + bonus.length + ' 个彩蛋 <svg aria-hidden="true"><use href="#right"/></svg>';
    action.onclick = () => encore(0);
  } else if (i === last) {
    action.innerHTML = '<svg aria-hidden="true"><use href="#save"/></svg>保存称号卡';
    action.onclick = save;
  } else if (page.isReceipt) {
    action.innerHTML = '<svg aria-hidden="true"><use href="#info"/></svg>查看明细';
    action.onclick = () => receiptDetails();
  } else {
    const key = page.figure?.kind === "heat" && yearbook?.days?.length ? "activity" : chapters?.[i - 1];
    const names = {
      activity: "放大日历",
      model: "看模型榜",
      mix: "打开模型月历",
      clock: "看全天作息",
      quota: "翻看额度条",
      launch: "看上新日历",
      tools: "打开工具箱",
      image: "逛逛画室",
      months: "看每月用量",
      totals: "看全年用量",
      cost: "看看账单",
    };
    action.hidden = !(yearbook && report.receipt && names[key]);
    if (!action.hidden) {
      action.innerHTML = names[key] + '<svg aria-hidden="true"><use href="#right"/></svg>';
      action.onclick = () => receiptDetails(key);
    }
  }
  $("prev").disabled = !i;
  $("advance").setAttribute("href", i === last ? "#again" : "#right");
  $("next").setAttribute("aria-label", i === last ? "重新阅读" : "下一页");
  [...$("track").children].forEach((el, k) =>
    k === i ? el.setAttribute("aria-current", "step") : el.removeAttribute("aria-current"),
  );
  fit();
  animateScene($("page"), page, leaving);
}
function modal(title) {
  live.extra?.finish();
  live.main?.pause(true);
  stopCountdown();
  dialog.className = "";
  $("inside").replaceChildren();
  $("caption").textContent = title;
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}
function paragraph(s) {
  const p = document.createElement("p");
  p.textContent = s;
  $("inside").append(p);
}
function receiptDetails(active = "totals", selectedMonth) {
  const r = report.receipt;
  const fmt = (n) => n.toLocaleString("en-US");
  const unit = (r.ledger === "native" || r.ledger === "combined") ? "条记录" : "次请求";
  modal("这一年的数字");
  if (yearbook) dialog.classList.add("almanac");
  const el = (box, tag, s = "", cls = "") => {
    const t = document.createElement(tag);
    t.textContent = s;
    t.className = cls;
    box.append(t);
    return t;
  };
  const bar = el($("inside"), "div", "", "sheets");
  const sheet = el($("inside"), "section", "", "sheet");
  const text = (s) => el(sheet, "p", s);
  const line = (key, value) => {
    const row = el(sheet, "div", "", "entry");
    el(row, "span", key);
    el(row, "b", value);
  };
  function totals() {
    line("累计 Token", fmt(r.tokens));
    if (breakdown) {
      for (const [key, name] of [
        ["fresh", "新输入"],
        ["read", "缓存读取"],
        ["write", "缓存写入"],
        ["unsplit", "未拆分输入"],
        ["output", "输出"],
      ])
        if (breakdown[key]) line(name, fmt(breakdown[key]));
    }
    line("最长连签", r.streak + " 天");
    line("周末也在忙", r.weekends + " 天");
  }
  function months() {
    const rows = breakdown.months;
    const max = Math.max(...rows.map((m) => m.tokens));
    const summary = el(sheet, "p", "", "month-total");
    summary.setAttribute("aria-live", "polite");
    const chart = el(sheet, "div", "", "months");
    const buttons = [];
    for (let i = 1; i <= 12; i++) {
      const row = rows.find((m) => m.month === i);
      const b = el(chart, "button");
      const pct = row ? (row.tokens / max) * 100 : 0;
      const label = i + " 月" + (row ? "，" + fmt(row.tokens) + " Token" : "，没有用量记录");
      b.title = label;
      b.setAttribute("aria-label", label);
      b.disabled = !row;
      el(b, "i").style.height = Math.max(pct, 2) + "%";
      el(b, "span", String(i));
      buttons.push(b);
      b.onclick = () => {
        for (const t of buttons) t.setAttribute("aria-pressed", String(t === b));
        summary.textContent = i + " 月 · " + fmt(row.tokens) + " Token";
        detail.textContent =
          row.days +
          " 天有用量，" +
          fmt(row.records) +
          unit +
          "。占累计 Token 的 " +
          ((row.tokens / r.tokens) * 100).toFixed(1) +
          "%。";
      };
    }
    const detail = text("");
    buttons[rows.find((m) => m.tokens === max).month - 1].click();
    text("点月份看详情");
  }
  function modelBoard() {
    if (!breakdown) {
      text(r.top ? r.top.name + " 以 " + fmt(r.top.records) + " " + unit + " 登顶。" : "第一名是位匿名选手。");
      return;
    }
    const { models, clients, modelCount, modelRecords } = breakdown;
    text(modelCount + " 款模型，共 " + fmt(modelRecords) + " " + unit + "。");
    for (const [i, m] of models.entries())
      line(m.name || "未公开型号 " + (i + 1), fmt(m.records) + " · " + m.days + " 天");
    el(sheet, "strong", "各客户端的用量记录");
    for (const a of clients) line(a.name || "未公开客户端", fmt(a.records) + " · " + a.days + " 天");
  }
  function cost() {
    if (r.hiddenCost) text("财务保密");
    else if (r.paid) {
      line("全年实付", r.paid.currency + " " + (r.paid.cents / 100).toFixed(r.paid.currency === "JPY" ? 0 : 2));
    } else if (r.estimatedCents != null) {
      line(
        "用量估价",
        r.estimatedCents === 0
          ? "不足 0.01 美元"
          : "US$ " + (r.estimatedCents / 100).toLocaleString("en-US", { minimumFractionDigits: 2 }),
      );
      if (r.quotedPct != null) line("有标价的 Token", r.quotedPct + "%");
    } else text("账单没留下价格。");
  }
  const parts = [
    ["totals", "用量", totals],
    ...(breakdown ? [["months", "月份", months]] : []),
    ["cost", "费用", cost],
  ];
  if (yearbook && breakdown) {
    bar.classList.add("chapters");
    parts.push(...bookTabs({ el, line, text, sheet, fmt, selectedMonth }));
  } else parts.splice(-1, 0, ["model", "模型", modelBoard]);
  for (const [key, name, draw] of parts) {
    const tab = el(bar, "button", name);
    tab.dataset.tab = key;
    tab.onclick = () => {
      for (const t of bar.children) t.setAttribute("aria-pressed", String(t === tab));
      sheet.replaceChildren();
      draw();
      dialog.scrollTop = 0;
    };
  }
  ([...bar.children].find((b) => b.dataset.tab === active) ?? bar.firstChild).click();
  if (!pages[at].isReceipt) {
    control("继续读", () => dialog.close(), "option");
    return;
  }
  control(
    "保存年度小票",
    () => {
      dialog.close();
      save();
    },
    "option",
  );
  if (!r.hiddenCost && (r.paid || r.estimatedCents != null))
    control(
      "保存隐去金额版",
      () => {
        dialog.close();
        save(true);
      },
      "option secondary",
    );
}
function guide() {
  modal("Dear Human · 制作同款");
  const phrase =
    "请用我发来的 Dear Human 仓库（按 AGENTS.md 操作）或已安装的 $dear-human 生成今年的 AI 年报。用本机记录写第三人称趣味故事，打开离线年报，给我称号卡和最好笑的一页。不要公开发布。";
  paragraph("把仓库链接和下面这段话一起发给本机 AI 助手。已安装 Skill 可以只发这段话。");
  paragraph(phrase);
  control(
    "复制生成指令",
    async () => {
      try {
        await navigator.clipboard.writeText(phrase);
        dialog.close();
        toast("已复制，可以交给 AI 了");
      } catch {
        paragraph("请长按或选中上面的指令复制。");
      }
    },
    "option",
  );
  if (download && publicURL) {
    const link = document.createElement("a");
    link.href = "/dear-human.tgz";
    link.download = "dear-human.tgz";
    link.textContent = "下载本站提供的安装包";
    $("inside").append(link);
    paragraph("使用 Node.js 22.16 或更高版本。确认信任来源后，在放有安装包的空目录里运行以下命令，安装到 Codex。");
    const commands = document.createElement("pre");
    commands.textContent = "npm install ./dear-human.tgz\nnpx dear-human skill install";
    $("inside").append(commands);
  }
  paragraph("支持 Codex、Claude Code、Cursor 等工具，也可读取 CC Switch 和 Magpie 账本。");
  control("返回目录", menu, "option secondary");
}
function menu() {
  modal("年报目录");
  control(
    still ? "开启动效" : "只看静态海报",
    () => {
      dialog.close();
      setStill(!still);
    },
    "option secondary",
  );
  if (yearbook && report.receipt) control("年度明细 · 月历、工具、作息", () => receiptDetails("mix"), "option");
  if (bonus.length) control("加映 · 另有 " + bonus.length + " 则故事", () => encore(0), "option secondary");
  if (!only)
    pages.forEach((page, i) => {
      const item = control(i ? page.title : "这台电脑的 AI 年报", () => {
        dialog.close();
        show(i);
      });
      const n = document.createElement("span");
      n.textContent = String(i + 1).padStart(2, "0");
      item.prepend(n);
      if (i === at) item.setAttribute("aria-current", "step");
    });
  if (!only)
    control(
      playing ? "暂停自动翻页" : "自动翻页",
      () => {
        dialog.close();
        flow();
      },
      "option secondary",
    );
  if (publicURL) control("复制分享链接", () => copyLink(), "option");
  control(
    "保存这一页",
    () => {
      dialog.close();
      save();
    },
    "option",
  );
  control("制作同款年报", guide, "option secondary");
}
async function copyLink() {
  try {
    await navigator.clipboard.writeText(publicURL);
    dialog.close();
    toast("链接已复制");
  } catch {
    paragraph(publicURL);
  }
}
async function save(hide = false, bonusIndex, calendar, share = false) {
  const index = at;
  saving++;
  stopCountdown();
  try {
    const mask = hide === true && pages[index].isReceipt;
    const extra = bonus[bonusIndex];
    const output = extra
      ? { version: 1, year: report.year, persona: report.persona, stories: [extra] }
      : mask
        ? { ...report, receipt: hideCost(report.receipt) }
        : report;
    const svg = calendar
      ? calendarPoster(calendar, report.year, images.calendar)
      : poster(output, extra ? 1 : index, images, colors, false, !!only || !!extra);
    const img = new Image();
    const print = svg.replace(/<svg[^>]*>/, (tag) => tag + "<style>" + $("fonts").textContent + "</style>");
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(print);
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    canvas.getContext("2d").drawImage(img, 0, 0);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw Error();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download =
      "dear-human-" +
      report.year +
      "-" +
      (calendar
        ? "model-calendar"
        : extra
          ? "extra-" + (bonusIndex + 1)
          : mask
            ? "receipt-hidden"
            : pages[index].isReceipt
              ? "receipt"
              : index + 1) +
      ".png";
    if (share) {
      URL.revokeObjectURL(a.href);
      const file = new File([blob], a.download, { type: "image/png" });
      await navigator.share({ files: [file] });
      return;
    }
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    toast("图片已生成");
  } catch (e) {
    if (e.name !== "AbortError") toast(share ? "分享失败，可先保存图片" : "无法生成图片，请换用浏览器打开此页");
  } finally {
    saving--;
    schedule();
  }
}
$("year").textContent = report.year + (demo ? " 体验样例" : " AI 年报");
if (publicURL && !demo) {
  const start = document.createElement("button");
  start.textContent = report.year + " · 制作同款";
  start.onclick = guide;
  $("year").replaceChildren(start);
}
if (pages.length > 18) $("track").classList.add("long");
pages.forEach((p, i) => {
  const b = document.createElement("button");
  b.setAttribute("aria-label", "第 " + (i + 1) + " 页 " + p.title);
  b.onclick = () => show(i);
  $("track").append(b);
});
$("menu").onclick = menu;
$("dismiss").onclick = () => dialog.close();
dialog.onclose = () => {
  live.extra?.finish();
  schedule();
};
$("playClip").onclick = toggleClip;
$("settle").onclick = () => live.main?.finish();
$("flow").onclick = flow;
motion.addEventListener("change", (e) => setStill(e.matches));
dialog.onclick = (e) => {
  if (e.target === dialog) dialog.close();
};
$("brand").onclick = () => show(0);
$("prev").onclick = () => show(at - 1);
$("next").onclick = advance;
$("download").onclick = save;
if (navigator.share && navigator.canShare?.({ files: [new File([""], "card.png", { type: "image/png" })] })) {
  $("sendpage").hidden = false;
  $("sendpage").onclick = () => save(false, undefined, undefined, true);
}
addEventListener("resize", () => {
  fit();
  if (!pages[at].figure) live.main?.finish();
});
document.addEventListener("visibilitychange", schedule);
document.addEventListener("keydown", (e) => {
  if (
    dialog.open &&
    dialog.classList.contains("encore") &&
    e.target.tagName !== "SELECT" &&
    ["ArrowLeft", "ArrowRight"].includes(e.key)
  ) {
    e.preventDefault();
    const index = Number(dialog.querySelector("select").value);
    encore((index + (e.key === "ArrowRight" ? 1 : -1) + bonus.length) % bonus.length);
    return;
  }
  if (dialog.open || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.defaultPrevented || (e.repeat && [" ", "r", "R"].includes(e.key))) return;
  if (e.key === " " && !e.target.closest("button,select,a,input,[role=button]")) {
    if (playing && !live.main) flow();
    else toggleClip();
  } else if (e.key.toLowerCase() === "r") replay();
  else if (e.key === "f") live.main?.finish();
  else if (["ArrowRight", "ArrowDown", "PageDown"].includes(e.key)) show(at + 1);
  else if (["ArrowLeft", "ArrowUp", "PageUp"].includes(e.key)) show(at - 1);
  else if (e.key === "Home") show(0);
  else if (e.key === "End") show(last);
  else return;
  e.preventDefault();
});
let touch;
$("page").addEventListener(
  "touchstart",
  (e) => {
    touch = e.touches.length === 1 ? e.touches[0] : null;
    stopCountdown();
  },
  { passive: true },
);
$("page").addEventListener(
  "touchend",
  (e) => {
    if (touch) {
      const t = e.changedTouches[0],
        dx = t.clientX - touch.clientX,
        dy = t.clientY - touch.clientY;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5) show(at - Math.sign(dx));
    }
    touch = null;
    schedule();
  },
  { passive: true },
);
$("page").addEventListener("touchcancel", () => {
  touch = null;
  schedule();
});
if (only) {
  $("track").hidden = true;
  document.querySelector(".arrows").hidden = true;
  $("brand").onclick = menu;
  $("brand").setAttribute("aria-label", "打开菜单");
  const link = document.createElement("button");
  link.id = "share";
  link.textContent = "复制分享链接";
  link.onclick = copyLink;
  document.querySelector("footer").append(link);
}
show(single ?? 0);
document.fonts?.ready.then(() => {
  if (!pages[at].figure) fit();
});
