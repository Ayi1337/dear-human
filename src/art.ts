export const storyColors = {
  team: "#baf9e5",
  night: "#bdceff",
  movie: "#ffd2b3",
  paper: "#bfe8ff",
  repair: "#cdf1a9",
  coffee: "#ffcfd9",
  detective: "#ffe9a4",
  calendar: "#ffe6a2",
  rookie: "#bce4ff",
  wallet: "#ffcddf",
  repeat: "#ddceff",
  bindery: "#bce6ff",
  prize: "#ffc39e",
  keys: "#bfe8ff",
  camera: "#ffe6a2",
  painter: "#ffd2b3",
  meeting: "#c5edff",
  slice: "#ffdf98",
  summit: "#c4dcff",
  timer: "#ffd5bf",
  beeper: "#c7ccff",
  launch: "#b8e8ff",
  power: "#ffd4ad",
  scale: "#ffe3a8",
  standby: "#ffd6e4",
  baton: "#ffcebe",
  juggle: "#c9efa0",
  identity: "#ffdf91",
  duet: "#c6d5ff",
  peak: "#ffd3c8",
} as const;
type Illustration = keyof typeof storyColors;
// 写稿时看不到图，用这些说明避免文案和画面打架。
export const storyScenes: Record<Illustration, string> = {
  team: "一群小电脑围着它欢呼",
  night: "戴着睡帽，一手闹钟一手咖啡",
  movie: "戴红贝雷帽，举着场记板，脚边是胶片",
  paper: "吐出一长串打印纸",
  repair: "扛着扳手，旁边是工具箱",
  coffee: "拔掉插头，闭眼捧着咖啡",
  detective: "戴侦探帽，举着放大镜看材料",
  calendar: "在日历上打勾",
  rookie: "举着新人工牌，胸前戴大红花",
  wallet: "打开空钱包，飞出一只飞蛾",
  repeat: "戴着眼镜看书",
  bindery: "用胶带修补一本旧书",
  prize: "戴王冠、披斗篷，举着星星权杖",
  keys: "用力按一颗巨大的 Tab 键",
  camera: "举着相机，旁边是刚打印的照片",
  painter: "戴贝雷帽，拿着画笔和调色盘",
  meeting: "三台小电脑围着圆桌开会",
  slice: "两手抓着披萨，正在吃",
  summit: "登上雪山，举着红旗",
  timer: "戴着目镜修怀表",
  beeper: "瞪大眼睛，按下红色呼叫铃",
  launch: "骑着火箭起飞",
  power: "满头大汗，给大电池插电",
  scale: "端着天平，两边放着积木",
  standby: "抱着枕头睡着了，插头已经拔掉",
  baton: "两台电脑接力跑，正在交棒",
  juggle: "抛接扳手、螺丝刀和插头",
  identity: "举着面具，贴着假胡子，挂着工牌",
  duet: "左右手各举一个闹钟",
  peak: "顶着冰袋冒热气，仪表指针打到红区",
};
export const storyIds = Object.keys(storyColors) as Illustration[];

// 顺序只影响关键词重叠时的选择。命名过的角色先精确匹配。
export const portraits = {
  foreman: [
    "赛博包工头",
    "安全帽、蓝图和施工小队",
    "#ffcf9f",
    /包工|工头|带队|工地|施工|监工|分身|外包|带班|组长|招兵|助手|分包|小弟|工长|班长|工厂/,
  ],
  dispatcher: [
    "深夜总调度",
    "月下接线台、耳机和跳线",
    "#c4c4ff",
    /调度|调音|接线|接单|指挥|总控|控台|调配|电台|并行|枢纽/,
  ],
  courier: [
    "轻描淡写派单员",
    "信使、订单和纸飞机",
    "#bdeaff",
    /派单|发单|发包|派件|传令|快递|信使|邮差|投递|快跑|信箱|接力|发货/,
  ],
  mini: ["超短剧导演", "放大镜里的微型摄影机", "#9ce3d9", /短剧|微短|超短|微型|迷你|极简|精简|微电影/],
  terminal: [
    "终端导演",
    "礼帽、指挥棒和飞起的键帽",
    "#d0bbff",
    /终端|命令|键盘|回车|键帽|敲键|程序员|魔法|巫师|脚本|shell|cli|bash|tab键/i,
  ],
  encore: [
    "返场导演",
    "红幕、玫瑰和谢幕礼",
    "#ffdfa4",
    /返场|谢幕|重拍|加映|剧场|安可|剧院|重来|续集|续订|再来|继续|补拍|加戏/,
  ],
  director: [
    "短句总导演",
    "导演椅、扩音器和胶片",
    "#ffbdb9",
    /导演|短句|编剧|片场|制片|电影|开机|镜头|大片|剪辑|一句|剧组|分镜/,
  ],
  weekend: [
    "周末合伙人",
    "躺椅、草帽和柠檬汽水",
    "#a5e8ed",
    /周末|双休|假期|假日|周六|周日|礼拜|摸鱼|度假|海边|休息|沙滩|躺平/,
  ],
  stargazer: [
    "星夜派",
    "星星贝雷帽、望远镜和行星",
    "#c6c8ff",
    /星夜|星辰|星空|星星|观星|行星|天文|星光|星河|宇宙|星际/,
  ],
  lunar: ["月亮合伙人", "和月亮握手的夜班搭档", "#b9caff", /月亮|月光|凌晨|通宵|晚睡|不眠|夜/],
  collector: [
    "红灯收藏家",
    "信号灯和一罐红灯泡",
    "#b7ebdb",
    /红灯|红绿灯|报错|排错|排雷|重试|救火|故障|调试|急救|修补|修理|维修|修复|debug|bug/i,
  ],
  stamp: [
    "打卡钉子户",
    "考勤表、印泥盒和大红印章",
    "#c0edc7",
    /打卡|签到|连签|活跃日|考勤|出勤|全勤|钉子户|盖章|印章|日历/,
  ],
  clockmaker: [
    "钟表匠",
    "齿轮、螺丝刀和修表目镜",
    "#ffdab1",
    /钟表|计时|时间|时差|分钟|闹钟|准点|秒表|时钟|早起|守时|时区|时光/,
  ],
  curator: [
    "模型集邮家",
    "邮票簿和机器人纪念邮票",
    "#b6e5ff",
    /集邮|尝鲜|收藏|换模|切换|模型|试用|新品|上新|体验|图鉴|评测|探索|博物馆|首发|开荒/,
  ],
  artist: [
    "像素造梦师",
    "画框、铅笔和像素爱心",
    "#ffc9e0",
    /像素|生图|画|美术|插图|艺术|造梦|绘|设计|摄影|调色|色彩|影像|快门|相册|出图/,
  ],
  deck: ["缓存复读机", "耳机、老磁带和倒带的铅笔", "#ffc9a4", /缓存|复读|倒带|前情|回放|磁带|重读|复习|cache/i],
  packer: ["上下文压缩师", "坐在塞满文件的旅行箱上", "#b3ebdf", /压缩|打包|上下文|行李|收纳|整理|精简师|compact/i],
  accountant: [
    "Token精算师",
    "计算器和金币",
    "#c9efad",
    /精算|会计|账|财务|算钱|钱|预算|金币|钱包|花费|成本|打折|省|富|付费|吞金|token/i,
  ],
  keeper: [
    "额度守门员",
    "飞扑的守门员和闪电球",
    "#fee191",
    /守门|额度|限流|重置|续航|球|冲刺|运动|射门|破门|冠军|绝杀|防守|体能|电量/,
  ],
  grower: [
    "灵感饲养员",
    "浇水壶和灯泡盆栽",
    "#d4ee98",
    /灵感|饲养|种|园丁|培育|脑洞|点子|创作|构思|栽|新芽|花匠|写作|想法|发芽/,
  ],
} as const;
export type Portrait = keyof typeof portraits;
export const portraitIds = Object.keys(portraits) as Portrait[];
export const portraitCatalog = portraitIds.map((id) => {
  const [name, description] = portraits[id];
  return { id, name, description };
});
type PersonaArt = { name: string; tagline: string; portrait?: Portrait };
const byIllustration: Record<Illustration, Portrait> = {
  team: "foreman",
  night: "lunar",
  movie: "encore",
  paper: "courier",
  repair: "collector",
  coffee: "weekend",
  detective: "director",
  calendar: "stamp",
  rookie: "curator",
  wallet: "accountant",
  repeat: "deck",
  bindery: "curator",
  prize: "curator",
  keys: "terminal",
  camera: "director",
  painter: "artist",
  meeting: "dispatcher",
  slice: "accountant",
  summit: "curator",
  timer: "clockmaker",
  beeper: "courier",
  launch: "curator",
  power: "keeper",
  scale: "accountant",
  standby: "keeper",
  baton: "courier",
  juggle: "dispatcher",
  identity: "curator",
  duet: "dispatcher",
  peak: "keeper",
};
export function portraitFor({ name, tagline, portrait }: PersonaArt, topic?: string): Portrait {
  const title = name.normalize("NFKC").replace(/\s/g, "").toLowerCase();
  const exact = portraitIds.find((id) => portraits[id][0].toLowerCase() === title);
  if (exact) return exact;
  if (portrait && Object.hasOwn(portraits, portrait)) return portrait;
  for (const value of [title, tagline]) {
    const match = portraitIds.find((id) => portraits[id][3].test(value));
    if (match) return match;
  }
  if (topic === "claude.compress") return "packer";
  if (topic === "clock.weekend") return "weekend";
  if (topic === "annual.tokens") return "accountant";
  if (topic === "clock.midnight") return "stargazer";
  if (topic === "brevity.tinyCost") return "mini";
  return topic ? byIllustration[storyArt(topic)] : "grower";
}

const subjects: Record<Illustration, string[]> = {
  calendar: [
    "annual.days",
    "habits.days",
    "month.carousel",
    "clock.calendar",
    "history.extraDays",
    "time.streak",
    "claude.historyDays",
    "claude.cacheDays",
  ],
  repeat: ["annual.tokens", "book.cache", "bill.cacheShare"],
  bindery: ["claude.maxRead"],
  prize: ["annual.model", "model.double", "model.medals", "model.dominant"],
  wallet: ["annual.estimate", "annual.paid"],
  peak: ["annual.peak", "annual.month", "clock.outlier", "quota.red"],
  paper: [
    "annual.records",
    "model.fresh",
    "brevity.tinyMax",
    "files.temporary",
    "route.recordTries",
    "work.partial",
    "claude.sessions",
    "route.requests",
    "bill.biggestCalls",
    "history.archive",
    "history.trueProxy",
  ],
  slice: ["book.half", "book.ratio"],
  scale: [
    "book.average",
    "book.double",
    "model.volume",
    "month.twelve",
    "reset.control",
    "claude.compress",
    "bill.compRepeat",
    "history.mirrors",
  ],
  detective: ["model.names", "model.shadow", "image.review", "phrases.peek", "proxy.priceMask"],
  juggle: ["app.list", "image.parallel", "tools.mcp", "work.mostTools", "claude.tools"],
  meeting: ["app.mix", "model.turns", "grok.calls", "time.mostThreads"],
  identity: ["app.brand"],
  baton: ["app.rival", "month.wait", "month.comeback", "clock.swap", "clock.switch", "launch.flip", "time.returnTrip"],
  duet: ["app.collision", "clock.same", "clock.weekend", "clock.both", "habits.splitDays"],
  team: [
    "model.tail",
    "month.trio",
    "agents.children",
    "agents.maxBurst",
    "agents.maxFamily",
    "claude.maxChildren",
    "claude.crew",
    "route.saved",
  ],
  summit: ["model.straight", "month.coup"],
  rookie: ["month.guest", "image.director", "launch.stay"],
  night: ["clock.user", "clock.midnight", "clock.three", "proxy.busyHour", "time.lateDays"],
  standby: ["clock.silent", "launch.fade", "reset.empty", "time.maxGapDays"],
  timer: ["clock.all", "habits.rhythm", "clock.gap", "phrases.brief", "time.allHours", "time.quickReturn"],
  beeper: ["clock.hit", "chat.inputs", "brevity.dispatch", "brevity.moreAfterAction"],
  painter: ["image.census", "image.direct", "image.claude", "image.agy"],
  movie: ["image.flow", "image.alpha", "scene.film", "visual.twice", "work.solo", "time.interrupted"],
  camera: ["image.factory", "image.burst", "scene.gallery", "visual.samePath", "image.peak"],
  launch: ["launch.first", "launch.signed", "launch.batch"],
  power: ["quota.flip", "reset.busy", "reset.join"],
  keys: ["cursor.tab", "mix.contPunct", "brevity.tinyCost", "claude.bash", "work.terminal"],
  repair: [
    "phrases.improve",
    "scene.mcp",
    "mix.collision",
    "retry.recover",
    "claude.maxEdit",
    "retry.firstFail",
    "work.maxRepeats",
  ],
  coffee: ["time.overtime", "mix.thankTools", "work.turns"],
};
const byTopic = new Map(storyIds.flatMap((art) => subjects[art].map((id) => [id, art] as const)));
export const storyArt = (id: string) => byTopic.get(id) ?? "detective";
const related: Partial<Record<Illustration, Illustration[]>> = {
  team: ["meeting", "juggle"],
  meeting: ["team", "duet"],
  coffee: ["standby", "night"],
  paper: ["repeat", "keys"],
  repeat: ["bindery", "paper", "detective"],
  bindery: ["repeat", "paper"],
  calendar: ["timer", "duet"],
  prize: ["summit", "rookie"],
  night: ["duet", "timer", "standby"],
  detective: ["identity", "paper"],
  rookie: ["launch", "prize"],
  launch: ["rookie", "summit"],
  repair: ["juggle", "keys"],
  baton: ["summit", "launch"],
  timer: ["duet", "calendar", "standby"],
  duet: ["timer", "night"],
  scale: ["slice", "duet"],
  peak: ["power", "summit"],
  power: ["peak", "standby"],
  camera: ["painter", "movie"],
  painter: ["movie", "camera"],
  movie: ["camera", "painter"],
  juggle: ["repair", "team"],
  standby: ["coffee", "night"],
  keys: ["beeper", "repair"],
  beeper: ["keys", "meeting"],
  summit: ["launch", "prize"],
  wallet: ["paper", "scale"],
  slice: ["scale", "wallet"],
};

export function illustrateStories<T extends { id: string; art: Illustration }>(
  stories: T[],
  pinned = new Set<string>(),
) {
  // 手写指定的插画优先。留出后续选题的首选图，月历页只画图表。
  const used = new Map<Illustration, number>();
  const upcoming = new Set<Illustration>();
  for (const s of stories) {
    if (s.id === "month.carousel") continue;
    if (pinned.has(s.id)) used.set(s.art, (used.get(s.art) ?? 0) + 1);
    else upcoming.add(s.art);
  }
  let previous: Illustration | undefined;
  return stories.map((s) => {
    if (s.id === "month.carousel" || pinned.has(s.id)) {
      previous = s.id === "month.carousel" ? undefined : s.art;
      return s;
    }
    const first = s.art;
    upcoming.delete(first);
    const options = [first, ...(related[first] ?? [])];
    const score = (id: Illustration) =>
      (used.get(id) ?? 0) * 3 + Number(upcoming.has(id)) + Number(id === previous) * 4;
    const art = options.reduce((best, id) => (score(id) < score(best) ? id : best));
    used.set(art, (used.get(art) ?? 0) + 1);
    previous = art;
    return { ...s, art };
  });
}
