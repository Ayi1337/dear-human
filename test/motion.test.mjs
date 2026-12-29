import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { raceFrames } from "../dist/yearbook/summary.js";
import { autoDraft, compose, display, extras } from "../dist/content/compose.js";
import { poster } from "../dist/poster.js";
import { colors, publication, renderHtml } from "../dist/render.js";
import { example } from "./yearbook-fixture.mjs";

test("累计榜保留换冠前后和月末快照，合并同日记录并过滤私有型号", () => {
  const day = (date, model, records, tokens = 0) => ({ date: "2026-" + date, model, records, tokens });
  const frames = raceFrames([
    day("02-12", "B", 8),
    day("02-02", "A", 3),
    day("02-11", "B", 5),
    day("01-31", "A", 4),
    day("02-11", "B", 1),
    day("02-12", "private-secret", 200),
    day("02-26", "A", 1),
    day("04-01", null, 777),
  ]);
  assert.deepEqual(
    frames.map(({ date, leaders, streak }) => [date, leaders[0].name, leaders[0].records, streak]),
    [
      ["2026-01-31", "A", 4, 1],
      ["2026-02-11", "A", 7, 12],
      ["2026-02-12", "B", 14, 1],
      ["2026-02-26", "B", 14, 15],
    ],
  );
  assert.deepEqual(frames[1].leaders[1], { name: "B", records: 6 });
  assert.doesNotMatch(JSON.stringify(frames), /secret|tokens/);
  assert.deepEqual(raceFrames([day("02-01", "A", 3)]), []);
  const tied = raceFrames([day("02-01", "X", 10), day("02-02", "Z", 10, 7)]);
  assert.equal(tied.at(-1).leaders[0].name, "Z");
});

const facts = example(),
  wrapped = compose(facts, autoDraft(facts)),
  report = display(wrapped);
test("榜单动画的终点匹配静态领奖台，公开页只携带最终名次", () => {
  const local = { localAnnual: facts.annual, local: { facts, wrapped } };
  const payload = (r, opts) =>
    JSON.parse(renderHtml(r, opts).split('id="payload" type="application/json">')[1].split("</script>")[0]);
  const result = payload(report, local),
    i = report.stories.findIndex((s) => s.scene === "podium");
  const frames = result.yearbook.race;
  assert.ok(frames.length > 1 && frames.length <= 18);
  assert.deepEqual(
    frames.at(-1).leaders,
    report.stories[i].figure.rows.map((r) => ({ name: r.label, records: r.amount })),
  );
  for (const r of [report, publication(report, String(i + 2))]) {
    const pub = payload(r, { ...local, publicURL: "https://example.org/s/demo" });
    assert.equal(pub.yearbook, undefined);
    assert.doesNotMatch(JSON.stringify(pub), /"leaders":/);
  }
});

test("静态导出不包含播放图层，移除动效分组后画面完全相同", () => {
  for (const s of report.stories.concat(extras(facts, wrapped))) {
    const pages = { ...report, stories: [s] };
    for (const wide of [true, false]) {
      const html = (live) => poster(pages, 1, { [s.art]: "data:image/png;base64," }, colors, wide, true, live);
      const original = html(false),
        live = html(true),
        stack = [];
      assert.match(live, /data-cue=/);
      assert.doesNotMatch(original, /data-cue=/);
      const stripped = live.replace(/<g\b[^>]*>|<\/g>/g, (t) => {
        if (t === "</g>") return stack.pop() ? "" : t;
        stack.push(t.includes("data-cue"));
        return stack.at(-1) ? "" : t;
      });
      assert.equal(stack.length, 0);
      assert.equal(stripped, original, s.title);
    }
  }
});

test("暂停和恢复不跳帧，跳到结果会恢复原图并取消下一帧", () => {
  const frames = new Map();
  let sequence = 0,
    ended = 0;
  const storyboard = runInNewContext(
    readFileSync(new URL("../web/motion.js", import.meta.url), "utf8") + "\nstoryboard",
    {
      requestAnimationFrame(fn) {
        frames.set(++sequence, fn);
        return sequence;
      },
      cancelAnimationFrame(id) {
        frames.delete(id);
      },
    },
  );
  const image = {
    tagName: "IMG",
    offsetWidth: 540,
    offsetHeight: 370,
    style: {},
    getAttribute: () => null,
    removeAttribute() {
      this.style = {};
    },
  };
  const page = { querySelector: (q) => (q === "#art" ? image : null), querySelectorAll: () => [] };
  const clip = storyboard(page, { art: "letter" }, null, null, () => ended++);
  const run = (time) => {
    const [[id, fn]] = frames;
    frames.delete(id);
    fn(time);
  };
  clip.pause(false);
  run(0);
  run(240);
  const mid = image.style.transform;
  assert.ok(mid);
  clip.pause(true);
  assert.equal(frames.size, 0);
  clip.pause(false);
  run(7100);
  assert.equal(image.style.transform, mid);
  run(7290);
  assert.notEqual(image.style.transform, mid);
  clip.finish();
  clip.finish();
  assert.equal(frames.size, 0);
  assert.deepEqual(image.style, {});
  assert.equal(ended, 1);
});

test("单页 HTML 内置中文和数字字形，文字不再使用描边加粗", () => {
  const sample = publication(report, "2");
  const html = renderHtml(sample);
  assert.match(html, /font-src data:/);
  for (const face of ["Round", "Sprint", "Note", "Text", "Strong"])
    assert.ok(html.includes('font-family:"DH ' + face + '"'));
  assert.match(html, /SIL Open Font License/);
  assert.doesNotMatch(html, /-webkit-text-stroke:/);
  const story = poster(report, 1, { [report.stories[0].art]: "data:image/png;base64," }, colors, false, true);
  const labels = [...story.matchAll(/<text [^>]+>/g)];
  assert.ok(labels.length > 10);
  for (const [t] of labels) {
    assert.match(t, /stroke="none"/);
    assert.doesNotMatch(t, /stroke-width|font-weight="900"/);
  }
});
