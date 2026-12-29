import { readFileSync } from "node:fs";
import { storyColors, portraits, portraitFor } from "./art.js";
import type { Annual, Report, Facts, Wrapped } from "./types.js";
import { hideCost } from "./collect/annual.js";
import { booklet, byDate, sum, raceFrames } from "./yearbook/summary.js";
import { calendarData, calendarPoster } from "./calendar.js";
import type { Yearbook } from "./yearbook/schema.js";
import { references } from "./yearbook/events.js";
import { checkPublic, display, extras } from "./content/compose.js";
import { brand } from "./content/figures.js";
import { atelier } from "./ink.js";
import { spread, paperColor } from "./spread.js";
import { figureSvg } from "./figure.js";
import { front, poster } from "./poster.js";
import { fontStyles, fontLicenses } from "./fonts.js";
import { ticket } from "./ticket.js";

const web = (path: string) => readFileSync(new URL("../web/" + path, import.meta.url));
export const colors = { ...storyColors, letter: "#d7ceff", receipt: "#baf4de" };
const files = new Map<string, string>();
function picture(key: string) {
  if (!Object.hasOwn(colors, key) && !Object.hasOwn(portraits, key)) throw new Error("未知插画");
  if (!files.has(key)) files.set(key, "data:image/png;base64," + web("art/" + key + ".png").toString("base64"));
  return files.get(key)!;
}

function assets(r: Report, only?: "cover" | "badge" | "story" | "receipt", calendar = false) {
  const images: Record<string, string> = {};
  const palette: Record<string, string> = { ...colors };
  let portraitDescription;
  if (!only || only === "cover") images.letter = picture("letter");
  if (!only || only === "badge") {
    const id = portraitFor(r.persona);
    portraitDescription = portraits[id][1];
    images.honor = picture(id);
    palette.honor = portraits[id][2];
  }
  if (calendar) images.calendar = picture("calendar");
  if (r.receipt && (!only || only === "receipt")) images.paper = picture("paper");
  if (!only || only === "story") for (const s of r.stories) images[s.art] = picture(s.art);
  return { images, colors: palette, portraitDescription };
}
export function pageNumber(page: string | undefined, r: Report) {
  const last = r.stories.length + 1 + Number(!!r.receipt);
  if (page === "cover") return 0;
  if (page === "receipt") {
    if (!r.receipt) throw new Error("这份年报没有用量小票。");
    return last - 1;
  }
  if (page == null || page === "badge") return last;
  const n = Number(page) - 1;
  if (!/^[1-9]\d*$/.test(page) || n > last)
    throw new Error("页码应包含封面，从 1 开始。也可以使用 cover、receipt 或 badge。");
  return n;
}
export async function* renderPages(input: Report) {
  const report = checkPublic(input);
  const bundle = assets(report);
  const { rasterize } = await import("./png.js");
  const last = pageNumber("badge", report);
  for (let i = 0; i <= last; i++) {
    yield rasterize(poster(report, i, bundle.images, bundle.colors));
  }
}
export async function renderPng(r: Report, page?: string, mask = false) {
  r = checkPublic(r);
  if (mask) {
    if (page !== "receipt" || !r.receipt) throw new Error("隐藏金额仅支持 --page receipt。");
    r.receipt = hideCost(r.receipt);
  }
  const i = pageNumber(page, r);
  const story = r.stories[i - 1];
  const bundle = story
    ? assets({ ...r, stories: [story] }, "story")
    : assets(r, i === 0 ? "cover" : i === pageNumber("badge", r) ? "badge" : "receipt");
  const svg = poster(r, i, bundle.images, bundle.colors);
  const { rasterize } = await import("./png.js");
  return rasterize(svg);
}
export async function renderBonus(r: Report, story: Report["stories"][number]) {
  const single = checkPublic({ version: 1, year: r.year, persona: r.persona, stories: [story] });
  const { rasterize } = await import("./png.js");
  return rasterize(poster(single, 1, assets(single, "story").images, colors, true));
}
export async function renderCalendar(y: Yearbook, year: number) {
  const data = calendarData(booklet(y));
  if (!data.months.length || data.legend.length < 2) return;
  const { rasterize } = await import("./png.js");
  return rasterize(calendarPoster(data, year, picture("calendar")));
}
const attr = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
// 放到网上的版本。隐去金额时，讲费用的故事和引用金额的称号签名也一起拿掉。
const costStories = ["annual.estimate", "annual.paid"];
export function shareable(wrapped: Wrapped, hide = false): Report {
  if (!hide) return display(wrapped);
  const stories = wrapped.stories.filter((s) => !costStories.includes(s.id));
  if (!stories.length) throw new Error("这份年报只有费用故事，隐去金额后没有可分享的内容。");
  const report = display({ ...wrapped, stories });
  if (report.receipt) report.receipt = hideCost(report.receipt);
  if (wrapped.credit && costStories.includes(wrapped.credit.id)) report.persona.tagline = "账本已经合上，金额保密。";
  return report;
}
const players = new Map<boolean, string>();
function player(local: boolean) {
  const cached = players.get(local);
  if (cached) return cached;
  // 这些函数也在离线页面里执行，不能引用未嵌入的模块变量。
  const functions = {
    ticket,
    hideCost,
    atelier,
    spread,
    paperColor,
    figureSvg,
    front,
    poster,
    ...(local ? { calendarData, calendarPoster } : {}),
  };
  const scripts = ["motion.js", "player.js", ...(local ? ["yearbook.js"] : [])];
  const js = [
    ...Object.entries(functions).map(([name, fn]) => "const " + name + "=" + fn.toString() + ";"),
    ...scripts.map((name) => web(name).toString()),
  ].join("\n");
  players.set(local, js);
  return js;
}

type PageOptions = {
  shared?: boolean;
  demo?: boolean;
  localAnnual?: Annual;
  local?: { facts: Facts; wrapped: Wrapped };
};
function section(id: string) {
  if (id.startsWith("annual.")) {
    if (id === "annual.estimate" || id === "annual.paid") return "cost";
    if (id === "annual.model") return "model";
    if (["annual.peak", "annual.peakTokens", "annual.month"].includes(id)) return "months";
    return "totals";
  }
  const map: Record<string, string> = {
    book: "totals",
    app: "tools",
    tools: "tools",
    month: "mix",
    model: "model",
    clock: "clock",
    quota: "quota",
    reset: "quota",
    launch: "launch",
    image: "image",
    history: "tools",
  };
  return map[id.split(".")[0]];
}
export function renderHtml(input: Report, { shared = false, demo = false, localAnnual, local }: PageOptions = {}) {
  const r = checkPublic(input);
  const name = attr(`${demo ? "体验样例 · " : ""}Dear Human, ${r.year} · ${r.persona.name}`);
  const meta = shared
    ? `<meta property="og:title" content="${name}"><meta property="og:type" content="website"><meta property="og:description" content="${attr(r.persona.tagline.replaceAll("\n", " "))}">`
    : "";
  const privateView = !shared && local?.facts.yearbook && !r.receipt?.hiddenCost ? local : undefined;
  const bonus = privateView ? extras(privateView.facts, privateView.wrapped) : [];
  let breakdown;
  if (!shared && r.receipt && localAnnual) {
    const { first, last, fresh, read, write, unsplit, output, models, modelCount, modelRecords, clients, months } =
      localAnnual;
    breakdown = {
      first,
      last,
      fresh,
      read,
      write,
      unsplit,
      output,
      models,
      modelCount,
      modelRecords,
      clients,
      months,
    };
  }
  const data = JSON.stringify({
    report: r,
    ...assets({ ...r, stories: [...r.stories, ...bonus] }, undefined, !!privateView),
    ...(privateView
      ? {
          bonus,
          chapters: privateView.wrapped.stories.map((s) => section(s.id)),
          yearbook: {
            ...booklet(privateView.facts.yearbook!),
            references,
            race: r.stories.some((s) => s.scene === "podium")
              ? raceFrames(privateView.facts.yearbook!.daily).map(({ date, leaders, streak }) => ({
                  streak,
                  date: date.slice(5).replace("-", "."),
                  leaders: leaders.map(({ name, records }) => ({ name: brand(name), records })),
                }))
              : undefined,
            days: byDate(privateView.facts.yearbook!.daily).map((group) => [
              group[0].date,
              sum(group, (r) => r.records),
              sum(group, (r) => r.tokens),
            ]),
            zone: privateView.facts.timeZone,
            until: privateView.facts.until,
          },
        }
      : {}),
    shared,
    demo,
    breakdown,
  }).replaceAll("<", "\\u003c");
  return web("index.html")
    .toString()
    .replace(/<!--(\w+)-->/g, (_, k: string) => {
      switch (k) {
        case "TITLE":
          return name;
        case "META":
          return meta;
        case "DATA":
          return data;
        case "CSS":
          return web("style.css").toString();
        case "FONTS":
          return fontStyles();
        case "LICENSES":
          return fontLicenses().replaceAll("<", "&lt;");
        case "PLAYER":
          return player(!!privateView);
        default:
          throw new Error("未知模板标记 " + k);
      }
    });
}
