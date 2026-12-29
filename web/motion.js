function turnPage(to, dir, inset) {
  const kind = to.isReceipt ? "receipt" : to.scene || to.art;
  const book = document.getElementById("book");
  const ghost = document.createElement("div");
  ghost.className = "turn";
  ghost.inert = true;
  ghost.setAttribute("aria-hidden", "true");
  const face = document.createElement("div"),
    edge = document.createElement("div");
  face.className = "previous";
  face.style.background = getComputedStyle(document.documentElement).getPropertyValue("--paper");
  if (inset) {
    face.append(inset.snapshot);
    ghost.classList.add("mini");
  } else {
    const shadow = face.attachShadow({ mode: "closed" });
    const layer = book.cloneNode(true);
    for (const bar of layer.querySelectorAll("header,footer,#toast,#readout")) bar.style.visibility = "hidden";
    shadow.append(document.querySelector("head style").cloneNode(true), layer);
  }
  const group = {
    envelope: ["tiles", "letter"],
    blinds: ["terminal", "tree", "silence", "off", "keypress", "typing", "tools", "spines"],
    steps: ["skyline", "climb", "rank", "residents", "scale", "winners", "session", "twin", "loop", "columns", "hours"],
    iris: ["half", "duet", "alarm", "honor", "museum", "overlap", "fraction", "replay", "retake", "lights"],
    paper: ["price", "badge", "holiday", "receipt", "contactSheet", "booth", "contact", "recovered"],
    burst: ["battle", "boom", "charge", "rostrum"],
    bands: ["podium", "ribbon", "overtake", "score", "slope", "switch", "rope"],
    shutter: ["film"],
    wave: ["waves", "daybreak"],
    rush: ["sprint", "lag"],
    sweep: ["ping", "midnight", "parallel"],
  };
  const mode = Object.keys(group).find((k) => group[k].includes(kind)) || "paper";
  const color = {
    envelope: "#fff9e8",
    iris: "#fff000",
    blinds: "#62dfad",
    bands: "#6541ec",
    paper: "#fff9e8",
    shutter: "#100e12",
    burst: "#fff000",
    steps: "#fff000",
    rush: "#fff000",
    wave: "#ad8bf9",
    sweep: "#fff000",
  }[mode];
  edge.style.background = color;
  edge.className = "edge";
  if (mode === "shutter") edge.style.background = "repeating-linear-gradient(90deg,#100e12 0 19px,#fff9e8 19px 34px)";
  ghost.append(edge, face);
  (inset?.host || document.body).append(ghost);
  const poly = (pts) => "polygon(" + pts.map(([x, y]) => `${dir > 0 ? x : 100 - x}% ${y}%`).join(",") + ")";
  function shape(t) {
    const u = t * 1.4 - 0.2;
    if (mode === "iris") return `circle(${(1 - t) * 73}${inset ? "%" : "vmax"} at 50% 50%)`;
    if (mode === "burst") {
      const r = 116 * (1 - t);
      return poly(
        Array.from({ length: 32 }, (_, i) => {
          const a = (i * Math.PI) / 16 + t * 0.17;
          const d = i % 2 ? r * 0.68 : r;
          return [50 + d * Math.cos(a), 50 + d * Math.sin(a)];
        }),
      );
    }
    if (mode === "envelope") {
      const y = 133 * (1 - t) - 33;
      return poly([
        [0, -1],
        [100, -1],
        [100, y],
        [50, y + 33],
        [0, y],
      ]);
    }
    if (mode === "steps" || mode === "wave") {
      const n = mode === "steps" ? 8 : 36,
        pts = [
          [0, -2],
          [100, -2],
        ];
      for (let i = n; i > 0; i--) {
        const y = 148 * (1 - t) - 24 + (mode === "steps" ? i * 5 - 22 : 13 * Math.sin(i * 0.28 + t * 4));
        pts.push([(i * 100) / n, y]);
        if (n === 8) pts.push([((i - 1) * 100) / n, y]);
      }
      pts.push([0, pts.at(-1)[1]]);
      return poly(pts);
    }
    if (mode === "sweep") {
      const pts = [[50, 50]];
      for (let i = 0; i <= 48; i++) {
        const a = (t + ((1 - t) * i) / 48) * 2 * Math.PI;
        pts.push([50 + 72 * Math.sin(a), 50 - 72 * Math.cos(a)]);
      }
      return poly(pts);
    }
    if (mode === "shutter") {
      return poly([
        [0, -1],
        [100, -1],
        [100, 50 - 52 * t],
        [0, 50 - 52 * t],
        [0, 50 + 52 * t],
        [100, 50 + 52 * t],
        [100, 101],
        [0, 101],
      ]);
    }
    if (mode === "paper") {
      const y = u * 100,
        pts = [
          [0, 103],
          [100, 103],
        ];
      for (let i = 32; i >= 0; i--) pts.push([(i * 100) / 32, y + (i % 2 ? 1.5 : 0) - i * 0.19]);
      return poly(pts);
    }
    if (mode === "rush")
      return poly([
        [100, -1],
        [100, 101],
        [100 * u + 8, 101],
        [100 * u - 12, 101],
        [100 * u + 9, 0],
      ]);
    const n = mode === "bands" ? 6 : 13,
      pts = [
        [101, 0],
        [101, 100],
      ];
    for (let i = n; i > 0; i--) {
      const x = 100 * u + (n === 6 ? ((i % 3) - 1) * 17 : i * 2.6 - 17);
      pts.push([x, (i * 100) / n], [x, ((i - 1) * 100) / n]);
    }
    return poly(pts);
  }
  return {
    remove: () => ghost.remove(),
    draw(t) {
      if (t === 1) {
        ghost.remove();
        return;
      }
      const ease = (v) => v * v * (3 - 2 * v);
      edge.style.clipPath = shape(ease(Math.max(0, (t - 0.095) / 0.905)));
      face.style.clipPath = shape(ease(Math.min(1, t / 0.905)));
    },
  };
}

function storyboard(host, story, history, outgoing, done) {
  const queue = [],
    restore = [];
  const all = (selector, parent = host) => (parent ? [...parent.querySelectorAll(selector)] : []);
  const one = (selector, parent = host) => parent?.querySelector(selector);
  const cues = (name, parent = svg) => all(`[data-cue="${name}"]`, parent);
  const get = (name, parent) => cues(name, parent)[0] ?? null;
  const svg = one("#chart > svg, .extra-page > svg > svg");
  const motif = story.isReceipt
    ? "receipt"
    : svg
      ? { heat: "tiles", race: "ribbon", months: "skyline" }[story.figure.kind] || story.scene
      : story.art;
  const { min, max, round, PI, sin } = Math;
  const clamp = (t) => max(0, min(1, t));
  const out = (t) => 1 - (1 - t) ** 3;
  const smooth = (t) => t * t * (3 - 2 * t);
  const bounce = (t) => 1 + (t - 1) ** 2 * (2.35 * t - 1);
  const lerp = (from, to, p) => from + (to - from) * p;
  const fmt = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
  const attr = (node, name, v) => node.setAttribute(name, v);
  const track = (start, length, draw) => queue.push({ start, length, draw, last: -1 });
  const undo = (fn) => restore.push(fn);
  function preserve(node, ...keys) {
    const values = keys.map((k) => node.getAttribute(k));
    undo(() => keys.forEach((k, i) => (values[i] === null ? node.removeAttribute(k) : attr(node, k, values[i]))));
  }
  function content(node) {
    const original = node.textContent;
    undo(() => (node.textContent = original));
    return original;
  }
  const temporary = (node) => {
    undo(() => node.remove());
    return node;
  };
  function paint(node, start, span, sample, origin = [0.5, 0.5]) {
    if (!node) return;
    const inSvg = typeof node.getBBox === "function" && node.tagName !== "svg";
    const {
      x,
      y,
      width: w,
      height: h,
    } = inSvg ? node.getBBox() : { x: 0, y: 0, width: node.offsetWidth, height: node.offsetHeight };
    const ox = x + w * origin[0],
      oy = y + h * origin[1],
      base = node.getAttribute("transform") || "";
    if (inSvg) preserve(node, "transform", "opacity");
    else preserve(node, "style");
    track(start, span, (t) => {
      const { alpha = 1, x = 0, y = 0, k = 1, sx = k, sy = k, angle = 0 } = sample(t, w, h);
      if (inSvg) {
        attr(node, "opacity", clamp(alpha));
        attr(
          node,
          "transform",
          `translate(${x + ox} ${y + oy}) rotate(${angle}) scale(${max(0.0001, sx)} ${max(0.0001, sy)}) translate(${-ox} ${-oy}) ${base}`,
        );
      } else {
        node.style.opacity = clamp(alpha);
        node.style.transform = `translate(${x}px,${y}px) rotate(${angle}deg) scale(${sx},${sy})`;
      }
    });
  }
  const fade = (node, time, span = 215) => paint(node, time, span, (p) => ({ alpha: smooth(p) }));
  const rise = (node, t, delta = 34, span = 380) =>
    paint(node, t, span, (p) => ({ alpha: p * 2, y: (1 - out(p)) * delta }));
  const slide = (node, t, delta = 120, span = 430, angle = 0) =>
    paint(node, t, span, (p) => ({ alpha: p * 3, x: (1 - out(p)) * delta, angle: (1 - out(p)) * angle }));
  const pop = (node, t, span = 440, angle = -13) =>
    paint(node, t, span, (p) => ({ alpha: p * 4, k: 0.54 + 0.46 * bounce(p), angle: (1 - bounce(p)) * angle }));
  const stamp = (node, t) =>
    paint(node, t, 340, (p) => ({ alpha: p * 5, k: 1 + 0.57 * (1 - bounce(p)), angle: (1 - out(p)) * 12 }));
  const grow = (node, t, span = 590, horizontal = false) =>
    paint(
      node,
      t,
      span,
      (p) => ({
        alpha: p * 10,
        [horizontal ? "sx" : "sy"]: smooth(p),
      }),
      horizontal ? [0, 0.5] : [0.5, 1],
    );
  const swing = (node, t, dir = 1) =>
    paint(
      node,
      t,
      1090,
      (p) => ({
        alpha: p * 6,
        y: -165 * (1 - out(min(1, p * 2.5))),
        angle: dir * 23 * (1 - p) ** 2 * Math.cos(4 * PI * p),
      }),
      [0.5, 0],
    );
  const flip = (node, t, vertical) =>
    paint(node, t, 610, (p) => ({ alpha: p * 6, [vertical ? "sy" : "sx"]: bounce(p), angle: (1 - out(p)) * -6 }));
  function trace(node, t, span = 450) {
    if (!node?.getTotalLength) return;
    const len = node.getTotalLength() + 4;
    preserve(node, "stroke-dasharray", "stroke-dashoffset", "opacity");
    track(t, span, (p) => {
      attr(node, "stroke-dasharray", `${len} ${len}`);
      attr(node, "stroke-dashoffset", len * (1 - smooth(p)));
      attr(node, "opacity", min(1, p * 35));
    });
  }
  function number(node, t, span = 940, curve = out) {
    if (!node) return;
    const template = node.textContent;
    const match = template.match(/[\d,]+(?:\.(\d+))?/);
    if (!match) return;
    const total = Number(match[0].replaceAll(",", ""));
    if (!Number.isFinite(total)) return;
    const places = match[1]?.length || 0;
    const format = places
      ? new Intl.NumberFormat("en-US", { minimumFractionDigits: places, maximumFractionDigits: places })
      : fmt;
    content(node);
    track(t, span, (p) => {
      const v = p === 1 ? template : template.replace(match[0], format.format(total * curve(p)));
      if (node.textContent !== v) node.textContent = v;
    });
  }
  function typeIn(node, t, span) {
    if (!node) return;
    const chars = Array.from(content(node));
    track(t, span, (p) => {
      const next = chars.slice(0, Math.floor(p * chars.length)).join("") + (p < 1 ? "▏" : "");
      if (next !== node.textContent) node.textContent = next;
    });
  }
  function pulse(node, t, span = 400) {
    paint(node, t, span, (p) => ({ k: 1 + 0.23 * sin(p * PI), angle: -6 * sin(2 * p * PI) }));
  }
  function confetti(x, y, r, t) {
    const kit = atelier(),
      burst = temporary(document.createElementNS(svg.namespaceURI, "g"));
    attr(burst, "aria-hidden", "true");
    attr(burst, "pointer-events", "none");
    svg.append(burst);
    for (let i = 0; i < 14; i++) {
      const a = (2 * PI * i) / 14,
        c = [kit.gold, kit.mint, kit.purple, kit.berry][i % 4];
      const piece = document.createElementNS(svg.namespaceURI, "g");
      piece.innerHTML = i % 3 === 0 ? kit.spark(0, 0, 19, c) : kit.box(-6, -15, 12, 30, 4, c, 3);
      burst.append(piece);
      track(t + 20 * (i % 4), 640 + (i % 5) * 45, (p) => {
        const d = r * (0.29 + (0.66 + 0.13 * sin(i)) * out(p));
        attr(piece, "opacity", clamp(min(p * 9, (1 - p) * 4)));
        attr(
          piece,
          "transform",
          `translate(${x + Math.cos(a) * d} ${y + sin(a) * d * 0.74 + p * p * 80}) rotate(${i * 30 + p * 201}) scale(${1 - p * 0.46})`,
        );
      });
    }
  }
  const lead = outgoing ? 150 : 0;
  let reveal = 1080,
    metricStart = 275,
    countTime = 860,
    artStart = 330,
    markTime,
    sealTime,
    tagTime,
    labelTime;

  function sprint() {
    const stops = history?.race,
      towers = cues("tower");
    if (!stops?.length || !towers.length) return 0;
    const finish = stops.at(-1).leaders;
    if (
      !towers.every(
        (_, i) => finish[i]?.name === story.figure.rows[i].label && finish[i].records === story.figure.rows[i].amount,
      )
    )
      return 0;
    const { box, type, ink, gold, ivory, tones, disc, star, units } = atelier();
    const wide = svg.viewBox.baseVal.width > 1200;
    const left = wide ? 695 : 54,
      top = wide ? 60 : 480,
      w = wide ? 1000 : 970,
      step = wide ? 145 : 125;
    const race = temporary(document.createElementNS(svg.namespaceURI, "g"));
    attr(race, "data-race", "");
    attr(race, "aria-hidden", "true");
    attr(race, "pointer-events", "none");
    attr(race, "transform", `translate(${left} ${top})`);
    svg.append(race);
    const names = [...new Set(stops.flatMap((f) => f.leaders.map((r) => r.name)))];
    if (stops.some((s) => s.leaders.some((v, i) => s.leaders.findIndex((x) => x.name === v.name) !== i))) {
      race.remove();
      return 0;
    }
    const rows = names.map((name, i) => {
      const idx = history.legend?.indexOf(name) ?? -1;
      const color = idx >= 0 ? tones[idx % tones.length] : tones[(i + 2) % 7];
      return (
        `<g data-runner="${i}">` +
        box(86, 68, w - 95, 32, 9, ivory, 4) +
        `<rect x="86" y="68" height="32" rx="9" width="0" fill="${color}" stroke="${ink}" stroke-width="4"/>` +
        type(87, 47, name, 51, w - 378, "start", ink, 0.049) +
        type(w - 12, 47, "00,000", 52, 249, "end", ink, 0.051, true) +
        `</g>`
      );
    });
    const positions = Array.from(
      { length: 4 },
      (_, i) =>
        `<g data-position="${i}" transform="translate(0 ${112 + i * step})">` +
        (i ? type(30, 72, "0" + (i + 1), 41, 56, "middle", ink, 0.05, true) : star(32, 50, 36, gold)) +
        "</g>",
    );
    race.innerHTML =
      `<g transform="rotate(-3 120 36)">` +
      box(5, 7, 228, 78, 12, ink, 0) +
      box(0, 0, 228, 78, 12, gold, 6) +
      type(114, 59, "00.00", 57, 190, "middle", ink, 0.056, true) +
      `</g>` +
      type(264, 58, story.unit.includes("请求") ? "累计请求" : "累计记录", 44, 218) +
      `<g data-gap="">` +
      box(w - 447, 3, 438, 72, 36, ink, 0) +
      type(w - 228, 55, "换冠 · 领先 000,000", 40, 396, "middle", ivory, 0.021) +
      "</g>" +
      positions.join("") +
      rows.join("");
    const date = one("text", race),
      gap = one("[data-gap]", race),
      spots = all("[data-position]", race);
    const actors = all("[data-runner]", race).map((el, i) => ({
      el,
      name: names[i],
      bar: el.querySelector("rect:nth-child(2)"),
      amount: el.lastElementChild,
    }));
    const months = [...new Set(stops.map((stop) => stop.date.slice(0, 2)))];
    const frames = [];
    const stride = min(542, 4930 / stops.length);
    let end = 0;
    for (const [i, stop] of stops.entries()) {
      const prev = stops[i - 1]?.leaders || [],
        curr = stop.leaders;
      const change = i > 0 && prev[0].name !== curr[0].name;
      const span = change ? 600 : stride * 0.77;
      const pause = i === stops.length - 1 ? 680 : change ? 740 : stride * 0.23;
      const moves = actors.map((actor) => {
        const a = prev.findIndex((x) => x.name === actor.name),
          b = curr.findIndex((x) => x.name === actor.name);
        const start = prev[a]?.records || 0,
          finish = curr[b]?.records || 0;
        return { ...actor, a, b, start, finish };
      });
      const margin = curr[0].records - (curr[1]?.records || 0);
      const position = (i) => months.indexOf(stops[max(i, 0)].date.slice(0, 2));
      frames.push({ time: end, span, change, stop, prev, curr, moves, margin, from: position(i - 1), to: position(i) });
      end += span + pause;
    }
    const start = 175;

    const railWidth = wide ? 476 : 910;
    const rail = temporary(document.createElementNS(svg.namespaceURI, "g"));
    const gapX = railWidth / max(1, months.length - 1);
    const dots = months.map(
      (m, i) =>
        disc(i * gapX, 0, wide ? 10 : 14, ivory, 4) +
        type(i * gapX, wide ? 56 : 70, m, wide ? 27 : 40, gapX * 0.86, "middle", ink, 0.035, true),
    );
    attr(rail, "aria-hidden", "true");
    attr(rail, "transform", wide ? "translate(63 742)" : "translate(86 1109)");
    rail.innerHTML = atelier().line(0, 0, railWidth, 0, 6) + dots.join("") + star(0, 0, wide ? 21 : 25, gold);
    if (months.length > 1) svg.append(rail);
    const marker = rail.lastElementChild;
    const next = one("text", get("metric"));
    const unit = next?.nextElementSibling;
    const unitX = Number(unit?.getAttribute("x"));
    const px = Number(next?.getAttribute("font-size"));
    const original = next ? content(next) : "";
    if (unit) preserve(unit, "x");
    let last;
    track(start, end + 260, (p) => {
      const ms = p * (end + 260),
        frame = frames.findLast((f) => ms >= f.time);
      const { time, span, change, stop, prev, curr, moves, margin } = frame;
      const u = clamp((ms - time) / span);
      const s = smooth(change ? clamp((u - 0.27) / 0.68) : u);
      const progress = change ? smooth(clamp(u / 0.57)) : s;
      let scale = 0;
      for (const m of moves) {
        m.records = round(lerp(m.start, m.b < 0 ? m.start : m.finish, progress));
        scale = max(scale, m.records);
      }
      if (last !== frame) {
        last = frame;
        date.textContent = stop.date;
        race.dataset.date = stop.date;
        race.dataset.leader = curr[0].name;
        gap.lastElementChild.textContent = change
          ? margin
            ? "换冠 · 领先 " + fmt.format(margin)
            : "并列第一"
          : "守擂第 " + stop.streak + " 天";
        attr(gap.firstElementChild, "fill", change ? ink : ivory);
        attr(gap.firstElementChild, "stroke", ink);
        attr(gap.firstElementChild, "stroke-width", 4);
        attr(gap.lastElementChild, "fill", change ? ivory : ink);
        for (const move of moves) {
          const { el, a, b } = move;
          attr(el, "visibility", a < 0 && b < 0 ? "hidden" : "visible");
          if (b === 0) race.append(el);
        }
      }
      const alpha = clamp(min(ms / 234, 1 - (ms - end) / 260));
      attr(rail, "opacity", alpha);
      attr(race, "opacity", alpha);
      attr(
        marker,
        "transform",
        "translate(" +
          lerp(frame.from, frame.to, s) * gapX +
          " 0) scale(" +
          ((wide ? 0.42 : 0.5) + sin(u * PI) * 0.22) +
          ")",
      );
      attr(gap, "opacity", change ? clamp((u - 0.9) * 10) : 1);
      attr(gap, "transform", `translate(${change ? (1 - s) * 58 : 0} 0)`);
      spots.forEach((r, i) => attr(r, "opacity", i < curr.length ? (i < prev.length ? 1 : s) : 0));
      for (const { el, bar, amount, a, b, records } of moves) {
        if (a < 0 && b < 0) continue;
        const entering = a < 0,
          leaving = b < 0,
          moved = a !== b && !entering && !leaving;
        const y = entering ? b + (1 - s) * 0.17 : leaving ? a + 0.15 * s : lerp(a, b, s);
        const x = entering ? (1 - s) * 25 : leaving ? -49 * s : moved ? sin(PI * s) * (b < a ? -17 : 22) : 0;
        const distance = min(
          1,
          ...moves
            .filter((m) => m.a >= 0 && m.b >= 0 && m.b !== b && (m.a > m.b || entering))
            .map((m) => Math.abs(y - lerp(m.a, m.b, s))),
        );
        attr(el, "transform", `translate(${x} ${112 + y * step})`);
        const alpha = entering ? clamp((s - (prev.length ? 0.38 : 0)) * 2.46) : leaving ? clamp(1 - 3.1 * s) : 1;
        attr(el, "opacity", b > a ? alpha * clamp((distance - 0.58) * 3.4) : alpha);
        const str = fmt.format(records);
        if (amount.textContent !== str) amount.textContent = str;
        attr(bar, "width", (w - 95) * min(1, records / max(1, scale, prev.length ? 0 : curr[0].records)));
      }
      if (next) {
        const value = fmt.format(scale);
        if (next.textContent !== value) next.textContent = value;
        if (unit) attr(unit, "x", unitX + px * (units(value) - units(original)));
      }
    });
    return end + start + 145;
  }
  function calendar() {
    const cells = all("[data-day]", svg).filter((cell) => /[1-4]/.test(story.figure.tiles[+cell.dataset.day]));
    const badge = one("text", get("seal"));
    if (!cells.length || !badge) return;
    const final = content(badge);
    const duration = min(3200, 920 + cells.length * 10);
    const shapes = cells.map((cell) => {
      const rect = one("rect", cell);
      preserve(rect, "fill", "transform");
      const x = Number(rect.getAttribute("x")) + Number(rect.getAttribute("width")) / 2;
      const y = Number(rect.getAttribute("y")) + Number(rect.getAttribute("height")) / 2;
      const shade = rect.getAttribute("fill");
      attr(rect, "fill", "#e7d8b5");
      return { rect, x, y, shade };
    });
    let lit = 0;
    track(350, duration, (p) => {
      const head = round(cells.length * (p * 0.67 + 0.33 * smooth(p)));
      if (lit === head && p) return;
      for (let i = lit; i < head; i++) {
        const { rect, shade } = shapes[i];
        attr(rect, "fill", shade);
      }
      badge.textContent = final.replace(/[\d,]+/, fmt.format(head));
      lit = head;
    });
    shapes.forEach(({ rect, x, y, shade }, i) => {
      const threshold = (i + 0.5) / cells.length;
      let l = 0,
        h = 1;
      for (let j = 0; j < 12; j++) {
        const t = (l + h) / 2;
        if (t * 0.67 + 0.33 * smooth(t) < threshold) l = t;
        else h = t;
      }
      track(350 + duration * h, 205, (p) => {
        if (p === 0) return;
        const k = 1 + 0.3 * sin(PI * p);
        attr(rect, "transform", `translate(${x} ${y}) scale(${k}) translate(${-x} ${-y})`);
        attr(rect, "fill", p < 0.22 ? "#ff8e36" : shade);
      });
    });
    const months = all("svg > text", one("svg", svg)).slice(0, 12);
    months.forEach((n, i) => rise(n, i * 34, 14, 240));
    const seal = get("seal");
    paint(seal, 0, duration + 960, (p) => {
      const ms = p * (duration + 960),
        a = clamp((ms - 100) / 350),
        b = clamp((ms - duration - 360) / 480);
      return {
        alpha: a * 4,
        k: 0.5 + 0.5 * bounce(a) + 0.22 * sin(PI * b),
        angle: (1 - out(a)) * 19 - 7 * sin(2 * PI * b),
      };
    });
    const { x, y, width, height } = seal.getBBox();
    confetti(x + width / 2, y + height / 2, 178, 350 + duration);
    reveal = duration + 385;
  }
  function ribbon() {
    const rows = cues("row"),
      mix = story.figure.rows;
    const each = min(256, 2190 / rows.length);
    rows.forEach((row, i) => {
      const t = 235 + each * i;
      const [month, winner, pct] = all("text", row);
      slide(month, t, -30, 251);
      grow(get("mix", row), t + 41, 432, true);
      rise(winner, t + 187, 27, 327);
      fade(pct, t + 261);
      number(pct, t + 240, 389);
      pop(get("star", row), t + 285, 478, 54);
    });
    const final = one("text", get("seal") || get("metric"));
    const wins = mix.map((r, i) => !!i && r.value !== mix[i - 1].value);
    let run = 0;
    const counts = wins.map((w) => (run = w ? run + 1 : 0));
    const best = max(...counts, 0);
    if (final && best === story.value) {
      const text = content(final);
      track(493, each * (rows.length - 1) || 1, (p) => {
        const i = Math.floor(p * (rows.length - 1));
        final.textContent = text.replace(/[\d,]+/, max(...counts.slice(0, i + 1)));
      });
      countTime = 0;
    }
    sealTime = 60;
    markTime = 420;
    reveal = 410 + each * rows.length;
  }
  function rhythm() {
    if (story.figure.kind === "months") {
      const months = cues("month");
      months.forEach((m, i) => {
        const time = 178 + i * 105;
        grow(one("rect", m), time, 557);
        rise(one("text", m), time - 75, 20, 256);
        pop(get("star", m), time + 507, 512, 58);
      });
      reveal = 1820;
      fade(one("svg > text", one("svg", svg)), 1470);
      countTime = 1440;
      return;
    }
    const rows = cues("row");
    const step = motif === "daybreak" ? 57 : 59;
    const offset = motif === "daybreak" ? 241 : 40;
    rows.forEach((row, i) => {
      const start = 165 + i * offset;
      const [label, value] = all("text", row);
      slide(label, start, -63);
      const peak = story.figure.rows[i].series.indexOf(100);
      all("rect", row).forEach((bar, j) => {
        grow(bar, start + step * j, 366);
      });
      const t = peak > 0 ? start + step * peak + 277 : start + 430;
      pop(get("star", row), t, 467, 55);
      slide(value, t, 64, 390);
    });
    reveal = 165 + step * 24 + offset * (rows.length - 1) + 255;
    metricStart = motif === "waves" ? 880 : 505;
    countTime = 0;
  }
  function crown() {
    const end = sprint();
    const towers = cues("tower");
    if (!towers.length) return;
    const start = end || 315;
    const gold = start + (towers.length - 1) * 210;
    towers.forEach((node, i) => {
      const t = i === 1 ? gold : i === 2 ? start : gold - 210;
      paint(node, t, 512, (p) => ({ alpha: p * 6, sy: 0.38 + 0.62 * bounce(p) }), [0.5, 1]);
    });
    cues("place").forEach((n, i) => pop(n, gold - 20 - i * 202, 359, 7));
    pop(get("flag"), gold + 320, 506, -49);
    const { x, y, width } = towers[1].getBBox();
    confetti(x + width / 2, y - 46, 241, gold + 326);
    reveal = gold + 461;
    markTime = gold + 205;
    if (end) countTime = 0;
  }
  function rings() {
    const dials = cues("ring");
    dials.forEach((node, i) => {
      const t = 257 + i * 456;
      fade(node, t - 182, 282);
      const arc = one("path", node) || (node.children.length === 4 ? node.children[1] : null);
      trace(arc, t, 1150);
      const score = one("text", cues("fraction")[i]);
      rise(score, t + 50);
      number(score, t, 1150, smooth);
    });
    reveal = 1465 + (dials.length - 1) * 456;
    tagTime = 1060;
  }
  function bars() {
    cues("row").forEach((row, i) => {
      const t = 298 + i * 225;
      const box = all("rect", row);
      if (box.length > 2) grow(box[1], t + 100, 704, true);
      const [label, value] = all("text", row);
      slide(label, t, -67);
      slide(value, t + 147, 60);
      if (box.length) number(value, t + 147, 661);
    });
  }

  function clockwork() {
    const dial = get("clock");
    paint(dial, 75, 2190, (p) => {
      const ms = p * 2190,
        enter = clamp(ms / 580),
        buzz = clamp((ms - 1575) / 520);
      return {
        alpha: enter * 4,
        k: 0.7 + 0.3 * bounce(enter),
        angle: -23 * (1 - bounce(enter)) + 4 * sin(11 * PI * buzz) * sin(PI * buzz),
      };
    });
    cues("minutes").forEach((tick, i) => fade(tick, 235 + i * 19, 97));
    cues("bell").forEach((bell, i) =>
      paint(bell, 1600, 526, (p) => ({ angle: 17 * sin(10 * PI * p) * sin(PI * p) * (i ? -1 : 1) })),
    );
    const timer = one("text", get("timer"));
    const label = content(timer);
    const previous = story.figure.rows[0]?.label;
    track(396, 1064, (p) => {
      timer.textContent = p < 0.84 ? previous : label;
    });
    fade(timer, 359, 316);
    const sweep = temporary(document.createElementNS(svg.namespaceURI, "path"));
    get("timer").parentNode.append(sweep);
    for (const [k, v] of Object.entries({
      d: "M0 -259 V-212",
      stroke: "#6541ec",
      "stroke-width": 17,
      "stroke-linecap": "round",
    }))
      attr(sweep, k, v);
    track(235, 1240, (p) => {
      attr(sweep, "transform", "rotate(" + 360 * p + ")");
      attr(sweep, "opacity", clamp(min(p * 15, (1 - p) * 15)));
    });
    metricStart = 1320;
    countTime = 0;
    tagTime = 1650;
    artStart = 1160;
    markTime = 1300;
    reveal = 2080;
  }
  function lastMinute() {
    const time = one("text", get("counter"));
    const target = content(time);
    const hand = one("circle", get("hand"));
    const ticks = cues("second");
    const sec = story.value % 60;
    const start = sec ? 370 : 0;
    const span = sec ? 1940 : 200;
    const x = Number(hand.getAttribute("cx"));
    const left = one("path", get("ruler")).getPointAtLength(0).x;
    preserve(hand, "cx");
    const status = all("text", get("alert"))[1];
    const arrived = content(status);
    track(start, span, (p) => (status.textContent = p < 1 ? "等待消息…" : arrived));
    paint(status, start + span, 376, (p) => ({ k: 1 + 0.16 * sin(p * PI) }));
    rise(get("alert"), 95, -124, 540);
    trace(one("path", get("ruler")), 138, 517);
    ticks.forEach((n, i) => grow(n, 140 + i * 7, 173));
    track(start, span, (p) => {
      const k = 1 - (1 - p) ** 1.56;
      attr(hand, "cx", lerp(left, x, k));
      time.textContent = target.slice(0, -2) + String(Math.floor(sec * k)).padStart(2, "0");
    });
    pulse(get("hand"), start + span, 310);
    paint(get("counter"), start + span, 391, (p) => ({ k: 1 + 0.075 * sin(PI * p) }));
    const ring = temporary(hand.cloneNode(false));
    hand.parentNode.append(ring);
    attr(ring, "fill", "none");
    attr(ring, "stroke", "#6541ec");
    track(start + span, 486, (p) => {
      attr(ring, "r", 23 + out(p) * 78);
      attr(ring, "opacity", p === 0 ? 0 : 1 - p);
    });
    artStart = 1250;
    const posted = one("text", get("posted"));
    if (posted) {
      const seconds = parseInt(story.figure.rows[2].value);
      rise(get("timeLeft"), start + span, 14, 227);
      const begin = start + span + 475;
      pop(get("posting"), begin, 473, -7);
      const stop = content(posted);
      const note = one("text", get("posting")),
        finalNote = content(note);
      track(begin + 100, 820, (p) => {
        const spent = Math.floor(seconds * p);
        note.textContent = p === 1 ? finalNote : spent ? "已过 " + spent + " 秒" : "开始计时";
        posted.textContent = p === 1 ? stop : new Date((story.value + spent) * 1000).toISOString().slice(11, 19);
      });
      reveal = begin + 962;
    } else reveal = start + span + 168;
  }
  function stopwatch() {
    const timeline = get("timeline"),
      path = one("path", timeline);
    const dots = all("circle", timeline);
    const duration = one("text", get("duration"));
    const t = duration.textContent.match(/^(\d+)\s*分\s*(\d+)\s*秒$/);
    const span = t ? 1680 : 1170;
    const total = t ? Number(t[1]) * 60 + Number(t[2]) : 0;
    pop(dots[0], 119);
    trace(path, 318, span);
    pop(dots[1], span + 217);
    rise(duration, 245);
    if (t) {
      content(duration);
      track(318, span, (p) => {
        const secs = round(total * smooth(p));
        duration.textContent = Math.floor(secs / 60) + " 分 " + String(secs % 60).padStart(2, "0") + " 秒";
      });
    } else number(duration, 318, span);
    const start = path.getPointAtLength(0),
      end = path.getPointAtLength(path.getTotalLength());
    const bolt = get("bolt");
    const { x, width } = bolt.getBBox();
    paint(bolt, 318, span + 394, (p) => {
      const u = clamp((p * (span + 394)) / span),
        v = clamp((p * (span + 394) - span) / 394);
      return {
        x: lerp(lerp(start.x, end.x, smooth(u)), x + width / 2, out(v)) - x - width / 2,
        alpha: p * 9,
        k: 1 + 0.19 * sin(PI * v),
        angle: 12 * sin(PI * u),
      };
    });
    reveal = span + 450;
  }
  function duel() {
    const labels = cues("scores"),
      fills = cues("fill"),
      hatch = cues("hatch");
    grow(get("flag"), 108, 425);
    const elapsed = story.figure.rows[0]?.amount / max(1, story.figure.rows[1]?.amount);
    const close = elapsed > 1 && elapsed < 1.1;
    fills.forEach((bar, i) => {
      const t = i ? 166 : 562,
        span = i ? 940 : 1340;
      const [name, score] = all("text", labels[i]);
      slide(name, t, -62);
      fade(score, t + 58);
      number(score, t + 58, span, smooth);
      grow(bar, t + 58, span, true);
      hatch.slice(i * 3, i * 3 + 3).forEach((n, j) => fade(n, t + 190 + j * 52));
    });
    if (close) {
      const panel = temporary(document.createElementNS(svg.namespaceURI, "g"));
      const { x, y, width } = labels[0].getBBox();
      const amount = fmt.format(story.figure.rows[0].amount - story.figure.rows[1].amount);
      const kit = atelier();
      panel.innerHTML = kit.label(x + width * 0.48, y + 69, 236, 71, "+" + amount, kit.ink, kit.ivory);
      svg.append(panel);
      paint(panel, 1930, 1390, (p) => ({
        alpha: min(p * 6, (1 - p) * 5),
        k: 0.75 + 0.25 * bounce(min(1, p * 3)),
        angle: -7 * sin(PI * p),
        y: -22 * smooth(p),
      }));
    }
    metricStart = 976;
    reveal = 2015;
  }

  function mainScene() {
    const counter = one("text", get("counter"));
    switch (motif) {
      case "tiles":
        return calendar();
      case "ribbon":
        return ribbon();
      case "skyline":
      case "waves":
      case "daybreak":
        return rhythm();
      case "podium":
        return crown();
      case "half":
      case "duet":
      case "fraction":
        return rings();
      case "alarm":
        return clockwork();
      case "ping":
        return lastMinute();
      case "sprint":
      case "lag":
        return stopwatch();
      case "overtake":
        return duel();
      case "terminal":
        pop(get("bubble"), 38, 407, 7);
        paint(get("terminal"), 185, 429, (p) => ({ alpha: p * 4, sy: bounce(p), sx: 0.92 + 0.08 * out(p) }));
        typeIn(one("text", get("wake")), 478, 399);
        fade(counter, 713);
        number(counter, 713, 1190, smooth);
        slide(get("peek"), 867, 72);
        typeIn(one("text", get("prompt")), 1456, 618);
        markTime = 1575;
        artStart = 840;
        reveal = 1950;
        break;
      case "price": {
        slide(get("bill"), 104, -415, 602, -17);
        fade(counter, 346);
        number(counter, 330, 1540, smooth);
        const coin = one("circle", get("bill"));
        stamp(coin, 1440);
        stamp(all("text", get("bill")).at(-1), 1440);
        markTime = 1510;
        artStart = 1140;
        reveal = 1870;
        break;
      }
      case "battle": {
        const [a, b] = cues("bubble");
        slide(a, 240, -324, 425, -12);
        slide(b, 485, 330, 410, 13);
        stamp(get("match"), 783);
        metricStart = 926;
        sealTime = 1529;
        artStart = 704;
        reveal = 1640;
        break;
      }
      case "climb": {
        cues("step").forEach((n, i) => grow(n, 237 + i * 372, 556));
        trace(one("path", get("glide")), 473, 1051);
        artStart = 1057;
        metricStart = 583;
        reveal = 1583;
        break;
      }
      case "rank": {
        const rows = cues("ranking");
        rows.forEach((row, i) => {
          const t = 180 + (rows.length - 1 - i) * 199;
          const score = all("text", row)[2];
          slide(row, t, 146, 390);
          trace(all("path", row).at(-1), t + 55, 583);
          number(score, t + 42, 604);
        });
        grow(get("highlight"), 155 + rows.length * 199, 530, true);
        reveal = 681 + rows.length * 199;
        break;
      }
      case "badge": {
        swing(get("pass"), 89, -1);
        flip(counter, 691, false);
        number(counter, 806, 982);
        const cells = all("rect", get("meter"));
        cells.forEach((cell, i) => grow(cell, 830 + 23 * i, 184));
        metricStart = 836;
        artStart = 472;
        reveal = 1792;
        break;
      }
      case "tree": {
        labelTime = 119;
        tagTime = 476;
        const branch = all("path", get("branch"));
        trace(branch[0], 235, 1010);
        trace(branch[1], 443, 463);
        cues("bot").forEach((bot, i) => {
          const t = 610 + 177 * i;
          trace(one("path", bot), t, 262);
          all("circle,rect", bot).forEach((n) => pop(n, t + 152, 313, 6));
        });
        metricStart = 573;
        sealTime = 1697;
        artStart = 1265;
        reveal = 1774;
        break;
      }
      case "museum":
        swing(get("frame"), 51);
        artStart = 534;
        labelTime = 1495;
        reveal = 1655;
        break;
      case "film":
        paint(get("film"), 42, 761, (p) => ({ x: (1 - out(p)) * -614, alpha: p * 4, angle: (1 - out(p)) * 7 }));
        ["left", "middle", "right"].forEach((kind, i) => {
          const t = 422 + i * 437;
          const value = one("text", get(kind));
          flip(value, t, true);
          number(value, t, 712);
        });
        tagTime = 244;
        reveal = 2029;
        break;
      case "holiday": {
        const calendar = get("calendar");
        paint(calendar, 124, 653, (p) => ({ alpha: p * 4, sy: bounce(p), angle: 14 * (1 - out(p)) }), [0.5, 0]);
        const date = one("text", calendar);
        const m = date.textContent.match(/^(\d+ 月 )(\d+)( 日)$/);
        if (m) {
          content(date);
          track(397, 918, (p) => (date.textContent = m[1] + round(1 + (Number(m[2]) - 1) * out(p)) + m[3]));
        }
        number(counter, 671, 911);
        pop(get("hero"), 1257);
        tagTime = 1487;
        reveal = 1765;
        break;
      }
      case "residents": {
        const tickets = cues("ticket");
        tickets.forEach((n, i) => {
          const t = 380 + i * min(202, 1670 / tickets.length);
          paint(n, t, 395, (p) => ({
            alpha: p * 5,
            y: (1 - bounce(p)) * -164,
            angle: (i % 2 ? -13 : 13) * (1 - out(p)),
          }));
        });
        countTime = 202 * min(tickets.length, 8);
        metricStart = 306;
        reveal = 653 + min(202 * tickets.length, 1670);
        break;
      }
      case "boom": {
        const burst = get("burst");
        const { x, y, width, height } = burst.getBBox();
        paint(burst, 483, 550, (p) => ({ k: 0.17 + 0.83 * bounce(p), angle: 26 * (1 - bounce(p)), alpha: p * 5 }));
        number(counter, 484, 501);
        confetti(x + width * 0.5, y + height * 0.5, width * 0.65, 561);
        bars();
        artStart = 734;
        reveal = 1424;
        break;
      }
      case "silence": {
        const [outer, hole] = cues("silhouette");
        paint(outer, 125, 822, (p) => ({ k: 0.58 + 0.42 * out(p), alpha: p * 5 }));
        paint(hole, 548, 669, (p) => ({ k: bounce(p), alpha: p * 5 }));
        trace(one("path", get("track")), 340, 1541);
        artStart = 858;
        tagTime = 1874;
        reveal = 2074;
        break;
      }
      case "scale": {
        trace(one("path", get("separator")), 185);
        const columns = cues("column");
        columns.forEach((n, i) => {
          const t = 242 + i * 539;
          const [v, l] = all("text", n);
          const bar = one("rect", n);
          grow(bar, t, 596);
          const h = Number(bar.getAttribute("height"));
          paint(v, t, 596, (p) => ({ y: h * (1 - smooth(p)), alpha: p * 3 }));
          number(v, t, 596, smooth);
          fade(l, t);
        });
        metricStart = 491;
        reveal = 442 + columns.length * 539;
        break;
      }
      case "off":
        pop(get("bubble"), 475, 446, 10);
        tagTime = 1441;
        metricStart = 1262;
        artStart = 110;
        reveal = 1680;
        break;
      default:
        bonusScene();
    }
  }

  function bonusScene() {
    const chain = (name, stride, doIt, base = 219) => cues(name).forEach((n, i) => doIt(n, base + i * stride, i));
    switch (motif) {
      case "keypress":
      case "typing":
        chain("key", 233, (node, t) =>
          paint(node, t, 497, (p) => ({
            alpha: p * 6,
            y: -57 * (1 - out(p)) + 29 * Math.pow(sin(PI * p), 4),
            sy: 1 - 0.13 * sin(p * PI),
          })),
        );
        metricStart = 650;
        tagTime = 1096;
        break;
      case "retake":
      case "replay":
        pop(get("reel"), 81, 473, 0);
        chain("hole", 36, (n, t) => pop(n, t, 206));
        tagTime = 990;
        break;
      case "recovered":
        slide(get("invoice"), 189, 342, 535, 21);
        typeIn(one("text", get("counter")), 641, 680);
        tagTime = 1329;
        break;
      case "winners":
      case "twin":
      case "session":
        chain("note", 291, (n, t, i) => slide(n, t, (i % 2 ? -1 : 1) * 212, 527, i % 2 ? 7 : -6));
        break;
      case "spines": {
        const books = cues("book").reverse();
        books.forEach((n, i) => rise(n, 190 + i * 194, -145, 462));
        break;
      }
      case "tools":
        chain(
          "drawer",
          211,
          (n, t) => paint(n, t, 530, (p) => ({ alpha: p * 5, sy: bounce(p), sx: 0.92 + 0.08 * bounce(p) })),
          123,
        );
        break;
      case "score":
        chain("board", 174, (n, t) => {
          flip(n, t, true);
          number(all("text", n).at(-1), t + 185, 760);
        });
        stamp(get("versus"), 876);
        break;
      case "parallel":
        chain("watch", 159, (n, t) => pop(n, t));
        chain("hands", 43, (n, t) => fade(n, t, 108));
        chain("elapsed", 218, (n, t) => flip(n, t, true), 645);
        break;
      case "booth":
        chain("awning", 52, (n, t) => grow(n, t, 360));
        tagTime = 1125;
        break;
      case "contact":
        chain("print", 214, (n, t, i) => slide(n, t, i % 2 ? -200 : 213, 515, i % 2 ? -14 : 15));
        fade(get("exposure"), 954, 660);
        artStart = 912;
        break;
      case "overlap":
        chain("sides", 0, (n, t, i) => slide(n, t, i ? 267 : -267, 789));
        fade(get("join"), 589, 433);
        chain("section", 0, (n, t, i) => pop(n, i === 1 ? 998 : 450, 489, 0));
        break;
      case "midnight":
        chain("yesterday", 114, (n, t) => fade(n, t));
        flip(get("split"), 694, true);
        chain("today", 111, (n, t) => slide(n, t, 67, 392), 798);
        sealTime = 1290;
        break;
      case "switch":
        all(":scope > path", svg).forEach((p, i) => trace(p, 430 + 607 * i, 643));
        sealTime = 1588;
        tagTime = 157;
        break;
      case "slope":
        chain("trend", 177, (n, t) => {
          trace(one("path", n), t, 810);
          all("circle", n).forEach((el, i) => pop(el, t + i * 698));
          all("text", n).forEach((el, i) => fade(el, t + i * 698));
        });
        break;
      case "charge":
        chain("battery", 730, (n, t, i) => {
          grow(get("bar", n), t, 748, true);
          number(one("text", n), t, 748, smooth);
          if (i) fade(n, t - 120, 263);
        });
        stamp(get("bolt"), 819);
        break;
      case "contactSheet":
        chain("photo", 134, (n, t, i) =>
          paint(
            n,
            t,
            571,
            (p) => ({ alpha: p * 5, angle: lerp(22 - i * 5, 0, out(p)), y: 107 * (1 - out(p)) }),
            [0.5, 1],
          ),
        );
        break;
      case "lights": {
        const panel = get("signals");
        rise(panel, 120, -111, 432);
        all("circle", panel).forEach((n, i) =>
          paint(n, 421 + i * 398, 361, (p) => ({ alpha: 0.2 + 0.8 * smooth(p), k: 0.93 + 0.07 * bounce(p) })),
        );
        all("text", panel).forEach((n, i) => fade(n, 449 + i * 398));
        break;
      }
      case "rostrum":
        cues("medal")
          .reverse()
          .forEach((n, i) => stamp(n, 421 + i * 299));
        break;
      case "loop":
        trace(one("path", get("spine")), 289, 845);
        chain("stop", 394, (n, t) => slide(n, t, 127, 392));
        break;
      case "hours":
        chain("hour", 56, (n, t, i) => flip(n, t, !!(i % 2)));
        break;
      default:
        bars();
    }
    reveal = max(1190, ...queue.map((q) => q.start + q.length - 85));
  }

  function opening() {
    const final = story.art === "honor";
    const art = one("#art");
    if (story.isReceipt) {
      const sheet = one("#ticket svg");
      preserve(sheet, "style");
      track(70, 1770, (p) => {
        const y = round((1 - p) * 100);
        sheet.style.clipPath = "inset(0 0 " + y + "% 0)";
        sheet.style.transform = "translateY(" + -0.045 * y + "px)";
      });
      all("#ticket g > text").forEach((n) => {
        const pos = Number(n.getAttribute("y"));
        if (pos > 0) fade(n, 121 + 2.3 * pos, 175);
      });
      stamp(one("#ticket g > g"), 1750);
      slide(art, 913, 94, 733, 5);
      return;
    }
    paint(art, 89, 914, (p) => ({
      alpha: p * 4,
      x: 79 * (1 - out(p)),
      y: (1 - bounce(p)) * (final ? -80 : 65),
      k: 0.79 + 0.21 * bounce(p),
      angle: (1 - bounce(p)) * (final ? -16 : 10),
    }));
    rise(one("#heading"), 154, 53, 488);
    if (final) stamp(one("#num"), 657);
    else slide(one("#num"), 419, -122, 564, -7);
    trace(one(".scratch path"), final ? 877 : 714, 535);
    rise(one("#line"), 1155, 20, 511);
    pop(one("#action"), 1273, 480, 3);
  }
  function beats() {
    mainScene();
    cues("title").forEach((title, i) => rise(title, 61 + 127 * i, 48, 429));
    cues("metric").forEach((m) => {
      const [value, unit] = all("text", m);
      rise(value, metricStart, 41, 403);
      if (countTime && story.format !== "clock") number(value, metricStart, countTime);
      slide(unit, metricStart + 158, 49, 416);
    });
    cues("art").forEach((art, i) => {
      paint(art, artStart + 83 * i, 823, (p) => {
        const silent = motif === "silence" || motif === "off";
        const k = silent ? smooth(p) : bounce(p);
        return {
          alpha: p * 3,
          y: (1 - k) * (silent ? -38 : 98),
          k: 0.83 + 0.17 * k,
          angle: (1 - k) * (i % 2 ? 9 : -10),
        };
      });
    });
    cues("swish").forEach((g, i) =>
      trace(
        one("path", g),
        markTime ?? (g.closest('[data-cue="metric"]') ? metricStart + max(257, countTime * 0.61) : 327) + i * 95,
        494,
      ),
    );
    cues("tag").forEach((n, i) => stamp(n, (tagTime ?? 919) + i * 212));
    cues("seal").forEach((n) => {
      if (motif !== "tiles") stamp(n, sealTime ?? 1081);
    });
    cues("label").forEach((n, i) => slide(n, (labelTime ?? 548) + i * 179, -75));
    for (const part of ["spark", "rays"]) {
      cues(part).forEach((n, i) => {
        if (!n.closest('[data-cue="flag"]')) pop(n, artStart + 369 + i * 134, 483, part === "spark" ? 67 : 9);
      });
    }
    cues("line").forEach((node, i) => rise(node, reveal + i * 431, 29, 408));
  }
  try {
    if (svg) beats();
    else opening();
  } catch (e) {
    restore.reverse().forEach((undo) => undo());
    outgoing?.remove();
    throw e;
  }

  if (outgoing) {
    track(-lead, 436, outgoing.draw);
    undo(outgoing.remove);
  }
  const length = max(...queue.map((q) => q.start + q.length), 0) + lead;
  let started,
    elapsed = 0,
    raf,
    ended = false,
    paused = true;
  function seek(ms) {
    for (const q of queue) {
      const progress = clamp((ms - lead - q.start) / q.length);
      if (progress === q.last) continue;
      q.last = progress;
      q.draw(progress);
    }
  }
  function finish() {
    if (ended) return;
    ended = true;
    cancelAnimationFrame(raf);
    restore.reverse().forEach((fn) => fn());
    done();
  }
  function step(now) {
    if (paused || ended) return;
    if (started == null) started = now - elapsed;
    elapsed = now - started;
    if (elapsed >= length) return finish();
    seek(elapsed);
    raf = requestAnimationFrame(step);
  }
  function pause(state) {
    if (paused === state || ended) return;
    paused = state;
    cancelAnimationFrame(raf);
    if (!paused) {
      started = null;
      raf = requestAnimationFrame(step);
    }
  }
  seek(0);
  return { length, pause, finish };
}
