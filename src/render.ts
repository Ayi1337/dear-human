import { readFileSync } from "node:fs";
import { storyColors, portraits, portraitFor } from "./art.js";
import type { Annual, Report, Published, Facts, Wrapped } from "./types.js";
import { hideCost } from "./collect/annual.js";
import { booklet, byDate, sum, raceFrames } from "./yearbook/summary.js";
import { calendarData, calendarPoster } from "./calendar.js";
import type { Yearbook } from "./yearbook/schema.js";
import { references } from "./yearbook/events.js";
import { checkPublic, inspectPublished, extras } from "./content/compose.js";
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

type PublishedPage = "cover" | "badge" | "story" | "receipt";
function assets(r: Report, only?: PublishedPage, calendar = false) {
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
export async function renderPng(r: Report, page?: string, wide = false, mask = false) {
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
  const svg = poster(r, i, bundle.images, bundle.colors, wide);
  const { rasterize } = await import("./png.js");
  return rasterize(svg);
}
export async function renderBonus(r: Report, story: Report["stories"][number]) {
  const single = checkPublic({ version: 1, year: r.year, persona: r.persona, stories: [story] });
  const { rasterize } = await import("./png.js");
  return rasterize(poster(single, 1, assets(single, "story").images, colors, false, true));
}
export async function renderCalendar(y: Yearbook, year: number) {
  const data = calendarData(booklet(y));
  if (!data.months.length || data.legend.length < 2) return;
  const { rasterize } = await import("./png.js");
  return rasterize(calendarPoster(data, year, picture("calendar")));
}
const attr = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
function asPages(input: Published) {
  if (!("only" in input)) return { report: input };
  const { only, year } = input;
  const report: Report =
    only === "story"
      ? {
          version: 1,
          year,
          persona: { name: input.story.title.slice(0, 8), tagline: "本机 AI 年度回放" },
          stories: [input.story],
        }
      : only === "receipt"
        ? {
            version: 1,
            year,
            persona: { name: "年度小票", tagline: "本机 AI 年度小票" },
            stories: [],
            receipt: input.receipt,
          }
        : { version: 1, year, persona: input.persona, stories: [] };
  return { report, only };
}
export function publication(r: Report, page?: string, mask = false): Published {
  if (mask && page !== "receipt") throw new Error("隐藏金额仅支持 --page receipt。");
  if (page == null) return r;
  const i = pageNumber(page, r);
  if (!i) throw new Error("单独发布请选故事页、小票或称号卡。");
  if (r.receipt && i === r.stories.length + 1)
    return { version: 1, year: r.year, only: "receipt", receipt: mask ? hideCost(r.receipt) : r.receipt };
  return i > r.stories.length
    ? { version: 1, year: r.year, only: "badge", persona: r.persona }
    : { version: 1, year: r.year, only: "story", story: r.stories[i - 1] };
}
export async function socialImage(input: Published) {
  const { report: r, only } = asPages(inspectPublished(input));
  const bundle = assets(r, only ?? "badge");
  const svg = poster(r, only ? 1 : pageNumber("badge", r), bundle.images, bundle.colors, true);
  const { rasterize } = await import("./png.js");
  return rasterize(svg);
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
  publicURL?: string;
  demo?: boolean;
  download?: boolean;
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
export function renderHtml(
  input: Published,
  { publicURL, demo = false, download = false, localAnnual, local }: PageOptions = {},
) {
  const { report: r, only } = asPages(inspectPublished(input));
  const label = only === "story" ? r.stories[0].title : r.persona.name;
  const name = attr(`${demo ? "体验样例 · " : ""}Dear Human, ${r.year} · ${label}`);
  const meta = publicURL
    ? `<meta property="og:title" content="${name}"><meta property="og:type" content="website"><meta property="og:description" content="${attr((only === "story" ? r.stories[0].body : r.persona.tagline).replaceAll("\n", " "))}"><meta property="og:image" content="${attr(publicURL)}/og.png"><meta property="og:url" content="${attr(publicURL)}"><meta name="twitter:card" content="summary_large_image">`
    : "";
  const privateView = !publicURL && !only && local?.facts.yearbook && !r.receipt?.hiddenCost ? local : undefined;
  const bonus = privateView ? extras(privateView.facts, privateView.wrapped) : [];
  let breakdown;
  if (!publicURL && !only && r.receipt && localAnnual) {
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
    ...assets({ ...r, stories: [...r.stories, ...bonus] }, only, !!privateView),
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
    publicURL,
    only,
    demo,
    download,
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
