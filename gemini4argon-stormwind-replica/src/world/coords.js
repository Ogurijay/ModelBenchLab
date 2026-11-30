// Pure data & coordinate system for Stormwind City (gemini4argon-stormwind-replica).
// Zero Three.js dependencies so Node.js unit tests can import and validate directly.

export const DEFAULT_SEED = 20261110;

export function mulberry32(seed = DEFAULT_SEED) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const ELEV = {
  CANAL_BED: -3.2,
  WATER: -1.4,
  HARBOR_DOCK: 0.8,
  STREET: 0.0,
  CATHEDRAL_PLAZA: 1.6,
  CATHEDRAL_NAVE: 2.2,
  LIONS_REST: 2.4,
  KEEP_TERRACE: 9.6,
  KEEP_THRONE: 10.2,
  WALL_WALK: 11.2,
};

// Nine iconic districts + Canal Ring for HUD, Minimap, and Teleportation
export const DISTRICTS = [
  {
    id: 'valley',
    name: '英雄谷 · 暴风城正门',
    shortName: '英雄谷',
    subtitle: '远征军八英雄巨像 · 连拱石桥 · 王都双塔城门',
    color: '#4ea854',
    roofTheme: 'cobalt',
    bounds: { xMin: -95, xMax: 95, zMin: 110, zMax: 215 },
    spawn: { x: 0, y: 0.5, z: 182, yaw: 0, pitch: 0.06 },
    overview: { pos: [38, 42, 212], target: [0, 8, 132] },
  },
  {
    id: 'trade',
    name: '贸易区 · 中央喷泉广场',
    shortName: '贸易区',
    subtitle: '三层雄狮喷泉 · 银行与拍卖行 · 镀金玫瑰旅店',
    color: '#3b82f6',
    roofTheme: 'cobalt',
    bounds: { xMin: -38, xMax: 48, zMin: 22, zMax: 110 },
    spawn: { x: 0, y: 0.1, z: 82, yaw: 0, pitch: 0.04 },
    overview: { pos: [34, 38, 102], target: [0, 4, 62] },
  },
  {
    id: 'canals',
    name: '暴风城运河 · 石拱桥群',
    shortName: '运河环线',
    subtitle: '花岗岩驳岸 · 八座石拱桥 · 环城碧水航道',
    color: '#38bdf8',
    roofTheme: 'cobalt',
    bounds: { xMin: -130, xMax: 136, zMin: 8, zMax: 22 },
    spawn: { x: -20, y: 0.1, z: 25, yaw: -0.6, pitch: 0.02 },
    overview: { pos: [-26, 30, 42], target: [10, 2, 15] },
  },
  {
    id: 'cathedral',
    name: '大教堂广场 · 圣光大教堂',
    shortName: '大教堂广场',
    subtitle: '62米中央尖塔 · 玫瑰彩窗 · 可步入式哥特中殿与圣光祭坛',
    color: '#facc15',
    roofTheme: 'gold',
    bounds: { xMin: -85, xMax: 48, zMin: -125, zMax: 8 },
    spawn: { x: -24, y: 1.7, z: -26, yaw: 0, pitch: 0.12 },
    overview: { pos: [12, 42, -10], target: [-24, 14, -76] },
  },
  {
    id: 'keep',
    name: '暴风要塞 · 皇家王座厅',
    shortName: '暴风要塞',
    subtitle: '9.6米高台卫城 · 皇家大台阶 · 雄狮王座与战略沙盘',
    color: '#60a5fa',
    roofTheme: 'royal',
    bounds: { xMin: 52, xMax: 148, zMin: -195, zMax: -98 },
    spawn: { x: 96, y: 9.7, z: -124, yaw: 0, pitch: 0.08 },
    overview: { pos: [62, 46, -102], target: [96, 18, -162] },
  },
  {
    id: 'mage',
    name: '法师区 · 巫师圣所',
    shortName: '法师区',
    subtitle: '紫罗兰尖顶建筑群 · 浮空奥术环 · 巫师圣所与已宰的羔羊酒馆',
    color: '#a855f7',
    roofTheme: 'amethyst',
    bounds: { xMin: -132, xMax: -52, zMin: 22, zMax: 108 },
    spawn: { x: -72, y: 0.1, z: 65, yaw: Math.PI / 2, pitch: 0.1 },
    overview: { pos: [-56, 38, 102], target: [-94, 12, 65] },
  },
  {
    id: 'dwarven',
    name: '矮人区 · 大熔炉与矿道地铁',
    shortName: '矮人区',
    subtitle: '赤铜铁石工坊 · 沸腾岩浆大熔炉 · 铁炉堡矿道地铁入口',
    color: '#f97316',
    roofTheme: 'copper',
    bounds: { xMin: 62, xMax: 138, zMin: -98, zMax: 8 },
    spawn: { x: 82, y: 0.1, z: -38, yaw: -Math.PI / 3, pitch: 0.05 },
    overview: { pos: [68, 36, -6], target: [102, 8, -45] },
  },
  {
    id: 'oldtown',
    name: '旧城区 · 猪与哨子酒馆',
    shortName: '旧城区',
    subtitle: '赭红陶瓦街巷 · 勇士大厅 · 军情七处与剑术训练场',
    color: '#eab308',
    roofTheme: 'ochre',
    bounds: { xMin: 62, xMax: 138, zMin: 22, zMax: 108 },
    spawn: { x: 82, y: 0.1, z: 65, yaw: -Math.PI / 2, pitch: 0.04 },
    overview: { pos: [68, 34, 104], target: [100, 6, 65] },
  },
  {
    id: 'harbor',
    name: '暴风城港口 · 雄狮安息地',
    shortName: '暴风城港口',
    subtitle: '三座深水栈桥 · 两艘联盟三桅战舰 · 港口吊车与瓦里安纪念园',
    color: '#14b8a6',
    roofTheme: 'cobalt',
    bounds: { xMin: -235, xMax: -86, zMin: -145, zMax: 8 },
    spawn: { x: -154, y: 0.9, z: -65, yaw: Math.PI / 2, pitch: 0.04 },
    overview: { pos: [-122, 40, -12], target: [-185, 8, -72] },
  },
];

// Eight Canal Bridges connecting the districts across the 14m-wide canals
export const BRIDGES = [
  // Spanning Horizontal Main Canal (z in [8, 22], length = 16m along Z)
  { id: 'br_trade_cath', name: '圣光大桥', x: -8, z: 15, axis: 'z', span: 16, width: 10, deckY: 1.5 },
  { id: 'br_trade_cath_e', name: '中心运河桥', x: 24, z: 15, axis: 'z', span: 16, width: 8, deckY: 1.4 },
  { id: 'br_mage_park', name: '法师运河桥', x: -92, z: 15, axis: 'z', span: 16, width: 8.5, deckY: 1.4 },
  { id: 'br_old_dwarf', name: '铁砧石桥', x: 98, z: 15, axis: 'z', span: 16, width: 9, deckY: 1.4 },
  // Spanning West South Canal (x in [-52, -38], length = 16m along X)
  { id: 'br_trade_mage_s', name: '秘法南桥', x: -45, z: 65, axis: 'x', span: 16, width: 9, deckY: 1.4 },
  { id: 'br_trade_mage_n', name: '秘法北桥', x: -45, z: 36, axis: 'x', span: 16, width: 7.5, deckY: 1.3 },
  // Spanning East Canal (x in [48, 62], length = 16m along X)
  { id: 'br_trade_old', name: '旧城西桥', x: 55, z: 65, axis: 'x', span: 16, width: 9, deckY: 1.4 },
  { id: 'br_cath_dwarf', name: '熔炉西桥', x: 55, z: -42, axis: 'x', span: 16, width: 9, deckY: 1.4 },
];

// Valley of Heroes Grand Bridge spanning z in [126, 174]
export const HERO_BRIDGE = {
  x: 0,
  zMin: 126,
  zMax: 174,
  width: 16,
  deckY: 0.6,
};

// Eight Legendary Hero Statues flanking the Valley of Heroes Bridge & Gate Approach
export const HERO_STATUES = [
  {
    id: 'turalyon',
    name: '图拉杨将军',
    title: '洛丹伦联盟最高统帅 · 白银之手圣骑士',
    x: -10.2,
    z: 168,
    ry: Math.PI / 2,
    weapon: 'greatsword_shield',
    capeColor: '#1d4ed8',
    accentColor: '#fbbf24',
  },
  {
    id: 'alleria',
    name: '奥蕾莉亚·风行者',
    title: '奎尔萨拉斯首席游侠队长',
    x: 10.2,
    z: 168,
    ry: -Math.PI / 2,
    weapon: 'longbow',
    capeColor: '#15803d',
    accentColor: '#fde047',
  },
  {
    id: 'khadgar',
    name: '大法师卡德加',
    title: '肯瑞托远征军统帅 · 麦迪文之徒',
    x: -10.2,
    z: 154,
    ry: Math.PI / 2,
    weapon: 'staff_orb',
    capeColor: '#6d28d9',
    accentColor: '#38bdf8',
  },
  {
    id: 'danath',
    name: '达纳斯·托尔贝恩',
    title: '激流堡民兵统帅 · 荣耀堡指挥官',
    x: 10.2,
    z: 154,
    ry: -Math.PI / 2,
    weapon: 'broadsword_banner',
    capeColor: '#b91c1c',
    accentColor: '#f59e0b',
  },
  {
    id: 'kurdran',
    name: '库德兰·蛮锤',
    title: '鹰巢山狮鹫骑士领主 · 风暴战锤',
    x: -10.2,
    z: 140,
    ry: Math.PI / 2,
    weapon: 'warhammer',
    capeColor: '#0369a1',
    accentColor: '#fbbf24',
  },
  {
    id: 'lothar',
    name: '安度因·洛萨爵士',
    title: '艾泽拉斯雄狮 · 铁马兄弟会大元帅',
    x: 10.2,
    z: 140,
    ry: -Math.PI / 2,
    weapon: 'lion_greatsword',
    capeColor: '#1e40af',
    accentColor: '#facc15',
  },
  {
    id: 'uther',
    name: '乌瑟尔·光明使者',
    title: '白银之手骑士团第一圣骑士',
    x: -10.2,
    z: 126,
    ry: Math.PI / 2,
    weapon: 'paladin_hammer_tome',
    capeColor: '#1d4ed8',
    accentColor: '#fde047',
  },
  {
    id: 'varian',
    name: '瓦里安·乌瑞恩国王',
    title: '暴风城至高王 · 洛戈什 · 萨拉迈恩执剑者',
    x: 10.2,
    z: 126,
    ry: -Math.PI / 2,
    weapon: 'twin_blades',
    capeColor: '#1e3a8a',
    accentColor: '#fbbf24',
  },
];

// Four Enterable Major Landmarks
export const LANDMARKS = {
  cathedral: {
    id: 'cathedral',
    name: '圣光大教堂 (Cathedral of Light)',
    x: -24,
    y: ELEV.CATHEDRAL_PLAZA,
    z: -76,
    naveY: ELEV.CATHEDRAL_NAVE,
    width: 36,
    depth: 56,
    naveWidth: 26,
    naveDepth: 46,
    naveHeight: 17,
    spireHeight: 62,
    towerHeight: 46,
    doorWidth: 5.2,
    doorHeight: 6.8,
  },
  keep: {
    id: 'keep',
    name: '暴风要塞 (Stormwind Keep)',
    x: 96,
    y: ELEV.KEEP_TERRACE,
    z: -164,
    throneY: ELEV.KEEP_THRONE,
    width: 34,
    depth: 42,
    hallWidth: 24,
    hallDepth: 34,
    hallHeight: 15,
    donjonHeight: 52,
    doorWidth: 4.8,
    doorHeight: 6.2,
  },
  sanctum: {
    id: 'sanctum',
    name: '巫师圣所 (Wizard\'s Sanctum)',
    x: -94,
    y: ELEV.STREET,
    z: 65,
    radius: 10.5,
    hallHeight: 11,
    spireHeight: 46,
    doorWidth: 3.4,
    doorHeight: 4.4,
  },
  forge: {
    id: 'forge',
    name: '矮人大熔炉 (The Great Forge)',
    x: 102,
    y: ELEV.STREET,
    z: -45,
    radius: 12.5,
    domeHeight: 22,
  },
};

// Perimeter Curtain Wall Segments & 4 Walkable Rampart Staircases
// The wall encloses the city on the South, East, and North, with walkable ramparts at y = 11.2m
export const WALL_TOWERS = [
  { id: 'tw_gate_w', x: -11, z: 114, r: 5.2, h: 28, isGate: true },
  { id: 'tw_gate_e', x: 11, z: 114, r: 5.2, h: 28, isGate: true },
  { id: 'tw_sw_inner', x: -50, z: 114, r: 4.4, h: 22 },
  { id: 'tw_sw_corner', x: -136, z: 114, r: 5.0, h: 25 },
  { id: 'tw_w_mid', x: -136, z: 15, r: 4.6, h: 23 },
  { id: 'tw_nw_harbor_s', x: -136, z: -48, r: 4.8, h: 24 },
  { id: 'tw_nw_harbor_n', x: -136, z: -82, r: 4.8, h: 24 },
  { id: 'tw_nw_corner', x: -136, z: -132, r: 5.0, h: 25 },
  { id: 'tw_n_mid', x: -45, z: -132, r: 4.5, h: 22 },
  { id: 'tw_n_keep_w', x: 48, z: -132, r: 4.8, h: 24 },
  { id: 'tw_se_inner', x: 52, z: 114, r: 4.4, h: 22 },
  { id: 'tw_se_corner', x: 142, z: 114, r: 5.0, h: 25 },
  { id: 'tw_e_mid', x: 142, z: 15, r: 4.6, h: 23 },
  { id: 'tw_ne_corner', x: 142, z: -102, r: 5.0, h: 25 },
];

export const WALL_SEGMENTS = [
  // South Wall West of Gate
  { id: 'ws_south_w1', x1: -50, z1: 114, x2: -11, z2: 114, thickness: 4.2, walkY: ELEV.WALL_WALK },
  { id: 'ws_south_w2', x1: -136, z1: 114, x2: -50, z2: 114, thickness: 4.2, walkY: ELEV.WALL_WALK },
  // South Wall East of Gate
  { id: 'ws_south_e1', x1: 11, z1: 114, x2: 52, z2: 114, thickness: 4.2, walkY: ELEV.WALL_WALK },
  { id: 'ws_south_e2', x1: 52, z1: 114, x2: 142, z2: 114, thickness: 4.2, walkY: ELEV.WALL_WALK },
  // East Wall
  { id: 'ws_east_s', x1: 142, z1: 114, x2: 142, z2: 15, thickness: 4.2, walkY: ELEV.WALL_WALK },
  { id: 'ws_east_n', x1: 142, z1: 15, x2: 142, z2: -102, thickness: 4.2, walkY: ELEV.WALL_WALK },
  // West Wall (with open arch gateway at z in [-82, -48] for Harbor Grand Ramp)
  { id: 'ws_west_s', x1: -136, z1: 114, x2: -136, z2: 15, thickness: 4.2, walkY: ELEV.WALL_WALK },
  { id: 'ws_west_m', x1: -136, z1: 15, x2: -136, z2: -48, thickness: 4.2, walkY: ELEV.WALL_WALK },
  { id: 'ws_west_n', x1: -136, z1: -82, x2: -136, z2: -132, thickness: 4.2, walkY: ELEV.WALL_WALK },
  // North Wall (from NW corner to Keep West)
  { id: 'ws_north_w', x1: -136, z1: -132, x2: -45, z2: -132, thickness: 4.2, walkY: ELEV.WALL_WALK },
  { id: 'ws_north_e', x1: -45, z1: -132, x2: 48, z2: -132, thickness: 4.2, walkY: ELEV.WALL_WALK },
];

// Four Walkable Wall Staircases so players can climb from street level (y=0) onto the Wall Walk (y=11.2m)
export const WALL_STAIRS = [
  // Near Main Gate West (Trade District South-West)
  { id: 'wst_gate_w', x: -24, zStart: 94, zEnd: 112, width: 3.2, yStart: 0, yEnd: ELEV.WALL_WALK, axis: 'z' },
  // Near Main Gate East (Trade District South-East)
  { id: 'wst_gate_e', x: 24, zStart: 94, zEnd: 112, width: 3.2, yStart: 0, yEnd: ELEV.WALL_WALK, axis: 'z' },
  // In Old Town East
  { id: 'wst_oldtown', xStart: 122, xEnd: 140, z: 88, width: 3.2, yStart: 0, yEnd: ELEV.WALL_WALK, axis: 'x' },
  // In Mage Quarter West
  { id: 'wst_mage', xStart: -118, xEnd: -134, z: 88, width: 3.2, yStart: 0, yEnd: ELEV.WALL_WALK, axis: '-x' },
];

// 54 Hollow Enterable Ordinary Buildings across the Districts
// Every single building has real geometric door & window openings, collision-synced walls,
// interior furniture, light source, and (when stories === 2) a walkable staircase to the 2nd floor!
function createBuildingLots() {
  const rawLots = [
    // ==================== 1. TRADE DISTRICT (14 hollow buildings) ====================
    // West side of Main Street (facing East +X, ry = Math.PI / 2)
    { id: 'td_inn', name: '镀金玫瑰旅店', district: 'trade', type: 'inn', roof: 'cobalt', x: -24, y: 0, z: 92, w: 12, d: 10, stories: 2, ry: Math.PI / 2 },
    { id: 'td_bank', name: '暴风城皇家银行', district: 'trade', type: 'bank', roof: 'gold', x: -24, y: 0, z: 76, w: 13, d: 10, stories: 2, ry: Math.PI / 2 },
    { id: 'td_apothecary', name: '研钵与杵炼金行', district: 'trade', type: 'magic', roof: 'cobalt', x: -24, y: 0, z: 50, w: 11, d: 9.5, stories: 2, ry: Math.PI / 2 },
    { id: 'td_clothier', name: '邓肯布匹与成衣店', district: 'trade', type: 'tailor', roof: 'cobalt', x: -24, y: 0, z: 34, w: 11, d: 9.5, stories: 2, ry: Math.PI / 2 },

    // East side of Main Street (facing West -X, ry = -Math.PI / 2)
    { id: 'td_auction', name: '暴风城拍卖行', district: 'trade', type: 'auction', roof: 'gold', x: 24, y: 0, z: 92, w: 13, d: 10, stories: 2, ry: -Math.PI / 2 },
    { id: 'td_general', name: '艾尔文百货商行', district: 'trade', type: 'general', roof: 'cobalt', x: 24, y: 0, z: 76, w: 11.5, d: 9.5, stories: 2, ry: -Math.PI / 2 },
    { id: 'td_weapons', name: '狮心武器与铠甲铺', district: 'trade', type: 'blacksmith', roof: 'cobalt', x: 24, y: 0, z: 50, w: 11.5, d: 9.5, stories: 2, ry: -Math.PI / 2 },
    { id: 'td_cheese', name: '特里亚斯奶酪工坊', district: 'trade', type: 'general', roof: 'cobalt', x: 24, y: 0, z: 34, w: 11, d: 9.5, stories: 2, ry: -Math.PI / 2 },

    // Outer Trade District streets
    { id: 'td_house_e1', name: '运河西岸钟表铺', district: 'trade', type: 'general', roof: 'cobalt', x: 39, y: 0, z: 84, w: 10, d: 8.5, stories: 2, ry: -Math.PI / 2 },
    { id: 'td_house_e2', name: '贸易区商会公馆', district: 'trade', type: 'house', roof: 'cobalt', x: 39, y: 0, z: 46, w: 10, d: 8.5, stories: 2, ry: -Math.PI / 2 },
    { id: 'td_house_e3', name: '运河西岸花店', district: 'trade', type: 'house', roof: 'cobalt', x: 39, y: 0, z: 30, w: 9.5, d: 8.5, stories: 1, ry: -Math.PI / 2 },
    { id: 'td_house_n1', name: '南运河葡萄酒庄', district: 'trade', type: 'tavern', roof: 'cobalt', x: 8, y: 0, z: 31, w: 10.5, d: 8.5, stories: 2, ry: 0 },
    { id: 'td_house_w1', name: '西渠画廊与古董店', district: 'trade', type: 'general', roof: 'cobalt', x: -10, y: 0, z: 98, w: 10, d: 8.5, stories: 1, ry: Math.PI },
    { id: 'td_house_e4', name: '王都卫兵哨站', district: 'trade', type: 'barracks', roof: 'cobalt', x: 10, y: 0, z: 98, w: 10, d: 8.5, stories: 1, ry: Math.PI },

    // ==================== 2. MAGE QUARTER (10 hollow buildings) ====================
    { id: 'mq_lamb', name: '已宰的羔羊酒馆', district: 'mage', type: 'tavern', roof: 'amethyst', x: -66, y: 0, z: 84, w: 12, d: 10, stories: 2, ry: -Math.PI / 2 },
    { id: 'mq_talisman', name: '星界护符与魔杖店', district: 'mage', type: 'magic', roof: 'amethyst', x: -66, y: 0, z: 48, w: 11, d: 9.5, stories: 2, ry: -Math.PI / 2 },
    { id: 'mq_scribe', name: '达拉然铭文书斋', district: 'mage', type: 'magic', roof: 'amethyst', x: -84, y: 0, z: 34, w: 11, d: 9, stories: 2, ry: 0 },
    { id: 'mq_alchemy', name: '紫罗兰秘药工坊', district: 'mage', type: 'magic', roof: 'amethyst', x: -104, y: 0, z: 34, w: 11, d: 9, stories: 2, ry: 0 },
    { id: 'mq_tailor', name: '拉尔森魔纹裁缝铺', district: 'mage', type: 'tailor', roof: 'amethyst', x: -84, y: 0, z: 96, w: 11, d: 9, stories: 2, ry: Math.PI },
    { id: 'mq_astro', name: '观星学者公馆', district: 'mage', type: 'magic', roof: 'amethyst', x: -104, y: 0, z: 96, w: 11, d: 9, stories: 2, ry: Math.PI },
    { id: 'mq_west1', name: '奥术水晶研究会', district: 'mage', type: 'magic', roof: 'amethyst', x: -120, y: 0, z: 74, w: 10.5, d: 9, stories: 2, ry: Math.PI / 2 },
    { id: 'mq_west2', name: '法师区学者寓所', district: 'mage', type: 'house', roof: 'amethyst', x: -120, y: 0, z: 54, w: 10.5, d: 9, stories: 2, ry: Math.PI / 2 },
    { id: 'mq_west3', name: '秘法卷轴装帧坊', district: 'mage', type: 'magic', roof: 'amethyst', x: -120, y: 0, z: 36, w: 10, d: 8.5, stories: 1, ry: Math.PI / 2 },
    { id: 'mq_east3', name: '西渠法师旅舍', district: 'mage', type: 'inn', roof: 'amethyst', x: -120, y: 0, z: 94, w: 10.5, d: 8.5, stories: 1, ry: Math.PI / 2 },

    // ==================== 3. OLD TOWN (10 hollow buildings) ====================
    { id: 'ot_pig', name: '猪与哨子酒馆', district: 'oldtown', type: 'tavern', roof: 'ochre', x: 76, y: 0, z: 88, w: 12.5, d: 10, stories: 2, ry: Math.PI / 2 },
    { id: 'ot_champions', name: '勇士大厅军械库', district: 'oldtown', type: 'barracks', roof: 'ochre', x: 76, y: 0, z: 42, w: 12.5, d: 10, stories: 2, ry: Math.PI / 2 },
    { id: 'ot_si7', name: '军情七处指挥所', district: 'oldtown', type: 'barracks', roof: 'ochre', x: 124, y: 0, z: 65, w: 13, d: 10.5, stories: 2, ry: -Math.PI / 2 },
    { id: 'ot_smith', name: '旧城重甲锻造铺', district: 'oldtown', type: 'blacksmith', roof: 'ochre', x: 124, y: 0, z: 42, w: 11, d: 9.5, stories: 2, ry: -Math.PI / 2 },
    { id: 'ot_leather', name: '硬皮制革与马具工坊', district: 'oldtown', type: 'general', roof: 'ochre', x: 96, y: 0, z: 34, w: 11, d: 9, stories: 2, ry: 0 },
    { id: 'ot_butcher', name: '老镇熏肉与麦酒坊', district: 'oldtown', type: 'tavern', roof: 'ochre', x: 112, y: 0, z: 34, w: 10.5, d: 9, stories: 1, ry: 0 },
    { id: 'ot_south1', name: '佣兵公会驻地', district: 'oldtown', type: 'barracks', roof: 'ochre', x: 96, y: 0, z: 96, w: 11, d: 9, stories: 2, ry: Math.PI },
    { id: 'ot_south2', name: '老兵之家旅舍', district: 'oldtown', type: 'inn', roof: 'ochre', x: 112, y: 0, z: 96, w: 11, d: 9, stories: 2, ry: Math.PI },
    { id: 'ot_house1', name: '旧城石匠民居', district: 'oldtown', type: 'house', roof: 'ochre', x: 124, y: 0, z: 86, w: 10, d: 8.5, stories: 1, ry: -Math.PI / 2 },
    { id: 'ot_house2', name: '东渠守夜人哨屋', district: 'oldtown', type: 'house', roof: 'ochre', x: 76, y: 0, z: 65, w: 10, d: 8.5, stories: 1, ry: Math.PI / 2 },

    // ==================== 4. DWARVEN DISTRICT (9 hollow buildings) ====================
    { id: 'dw_anvil', name: '铜须铁砧兵器坊', district: 'dwarven', type: 'blacksmith', roof: 'copper', x: 76, y: 0, z: -16, w: 12, d: 9.5, stories: 2, ry: Math.PI / 2 },
    { id: 'dw_guns', name: '铁炉堡火枪与火药铺', district: 'dwarven', type: 'blacksmith', roof: 'copper', x: 76, y: 0, z: -64, w: 12, d: 9.5, stories: 2, ry: Math.PI / 2 },
    { id: 'dw_mining', name: '深山矿业与宝石行', district: 'dwarven', type: 'general', roof: 'copper', x: 76, y: 0, z: -84, w: 11, d: 9, stories: 2, ry: Math.PI / 2 },
    { id: 'dw_tavern', name: '金酒桶矮人酒馆', district: 'dwarven', type: 'tavern', roof: 'copper', x: 98, y: 0, z: -12, w: 12, d: 9.5, stories: 2, ry: Math.PI },
    { id: 'dw_eng', name: '侏儒发条与工程学工坊', district: 'dwarven', type: 'blacksmith', roof: 'copper', x: 120, y: 0, z: -12, w: 11.5, d: 9.5, stories: 2, ry: Math.PI },
    { id: 'dw_foundry', name: '黑铁合金冶炼室', district: 'dwarven', type: 'blacksmith', roof: 'copper', x: 98, y: 0, z: -82, w: 11.5, d: 9.5, stories: 2, ry: 0 },
    { id: 'dw_guild', name: '探险者协会分部', district: 'dwarven', type: 'general', roof: 'copper', x: 120, y: 0, z: -82, w: 11.5, d: 9.5, stories: 2, ry: 0 },
    { id: 'dw_house1', name: '矮人铸造师石屋', district: 'dwarven', type: 'house', roof: 'copper', x: 126, y: 0, z: -26, w: 10.5, d: 8.5, stories: 1, ry: -Math.PI / 2 },
    { id: 'dw_house2', name: '矿道技师宿舍', district: 'dwarven', type: 'house', roof: 'copper', x: 126, y: 0, z: -66, w: 10.5, d: 8.5, stories: 1, ry: -Math.PI / 2 },

    // ==================== 5. CATHEDRAL SQUARE (7 hollow buildings) ====================
    { id: 'cs_cityhall', name: '暴风城市政厅', district: 'cathedral', type: 'bank', roof: 'gold', x: 30, y: 0, z: -24, w: 12.5, d: 10, stories: 2, ry: -Math.PI / 2 },
    { id: 'cs_orphanage', name: '圣光孤儿院', district: 'cathedral', type: 'house', roof: 'cobalt', x: 30, y: 0, z: -48, w: 11.5, d: 9.5, stories: 2, ry: -Math.PI / 2 },
    { id: 'cs_clergy', name: '白银之手神职者学院', district: 'cathedral', type: 'magic', roof: 'gold', x: 30, y: 0, z: -72, w: 12, d: 9.5, stories: 2, ry: -Math.PI / 2 },
    { id: 'cs_hospital', name: '圣光仁爱医馆', district: 'cathedral', type: 'house', roof: 'cobalt', x: 30, y: 0, z: -96, w: 11.5, d: 9.5, stories: 2, ry: -Math.PI / 2 },
    { id: 'cs_west1', name: '大教堂钟琴乐师居所', district: 'cathedral', type: 'house', roof: 'cobalt', x: -74, y: 0, z: -14, w: 11, d: 9, stories: 2, ry: Math.PI / 2 },
    { id: 'cs_west2', name: '圣典抄写员书院', district: 'cathedral', type: 'magic', roof: 'gold', x: -74, y: 0, z: -98, w: 11, d: 9, stories: 2, ry: Math.PI / 2 },
    { id: 'cs_north1', name: '皇家近卫军北营', district: 'cathedral', type: 'barracks', roof: 'royal', x: -74, y: 0, z: -56, w: 12, d: 9.5, stories: 2, ry: Math.PI / 2 },

    // ==================== 6. STORMWIND HARBOR (4 hollow buildings) ====================
    { id: 'hb_admiral', name: '暴风港海军港务局', district: 'harbor', type: 'barracks', roof: 'royal', x: -154, y: ELEV.HARBOR_DOCK, z: -28, w: 12.5, d: 10, stories: 2, ry: 0 },
    { id: 'hb_tavern', name: '破浪号水手酒馆', district: 'harbor', type: 'tavern', roof: 'cobalt', x: -154, y: ELEV.HARBOR_DOCK, z: -102, w: 12, d: 9.5, stories: 2, ry: Math.PI },
    { id: 'hb_depot_n', name: '远征军北栈军需库', district: 'harbor', type: 'warehouse', roof: 'cobalt', x: -154, y: ELEV.HARBOR_DOCK, z: -122, w: 12, d: 9.5, stories: 1, ry: Math.PI / 2 },
    { id: 'hb_depot_s', name: '洛丹伦航线货运仓', district: 'harbor', type: 'warehouse', roof: 'cobalt', x: -154, y: ELEV.HARBOR_DOCK, z: -8, w: 12, d: 9.5, stories: 1, ry: Math.PI / 2 },
  ];

  return rawLots.map((lot, idx) => {
    const h1 = 4.2;
    const h2 = lot.stories === 2 ? 3.8 : 0;
    const totalWallH = h1 + h2;
    // Transform local front vector (0, 0, +1) by ry
    const cos = Math.cos(lot.ry);
    const sin = Math.sin(lot.ry);
    const doorWorldX = lot.x + sin * (lot.d / 2);
    const doorWorldZ = lot.z + cos * (lot.d / 2);
    const outsideEntryX = lot.x + sin * (lot.d / 2 + 2.2);
    const outsideEntryZ = lot.z + cos * (lot.d / 2 + 2.2);
    return {
      index: idx,
      ...lot,
      h1,
      h2,
      totalWallH,
      roofH: Math.max(3.6, lot.w * 0.36),
      doorWidth: 2.1,
      doorHeight: 2.95,
      doorWorldX,
      doorWorldZ,
      outsideEntryX,
      outsideEntryZ,
    };
  });
}

export const BUILDING_LOTS = createBuildingLots();

// Pure geometric water query functions
export function isCanalWater(x, z) {
  // 1) Horizontal Main Canal: z in [8, 22], x in [-132, 138]
  if (z >= 8 && z <= 22 && x >= -132 && x <= 138) return true;
  // 2) West South-Branch Canal: x in [-52, -38], z in [22, 110]
  if (x >= -52 && x <= -38 && z >= 22 && z <= 110) return true;
  // 3) East Full-Length Canal: x in [48, 62], z in [-118, 110]
  if (x >= 48 && x <= 62 && z >= -118 && z <= 110) return true;
  return false;
}

export function isMoatWater(x, z) {
  // Valley of Heroes Moat / River Basin: z in [132, 168], x in [-95, 95]
  return z >= 132 && z <= 168 && x >= -95 && x <= 95;
}

export function isHarborWater(x, z) {
  // Western sea beyond the Harbor Stone Quay at x = -170
  if (x < -170 && z >= -165 && z <= 45) return true;
  return false;
}

export function isBridgeAt(x, z) {
  // Hero bridge
  if (
    Math.abs(x - HERO_BRIDGE.x) <= HERO_BRIDGE.width / 2 &&
    z >= HERO_BRIDGE.zMin &&
    z <= HERO_BRIDGE.zMax
  ) {
    return HERO_BRIDGE;
  }
  for (const br of BRIDGES) {
    const hw = br.width / 2;
    const hs = br.span / 2 + 2.5; // include approach ramps
    if (br.axis === 'z') {
      if (Math.abs(x - br.x) <= hw && Math.abs(z - br.z) <= hs) return br;
    } else {
      if (Math.abs(z - br.z) <= hw && Math.abs(x - br.x) <= hs) return br;
    }
  }
  return null;
}

export function isWaterAt(x, z) {
  if (isBridgeAt(x, z)) return false;
  return isCanalWater(x, z) || isMoatWater(x, z) || isHarborWater(x, z);
}

// Base ground / terrain elevation query (walkable floors & bridge decks are further refined in CollisionWorld)
export function groundHeight(x, z) {
  // 1) Check Hero Bridge
  if (
    Math.abs(x - HERO_BRIDGE.x) <= HERO_BRIDGE.width / 2 &&
    z >= HERO_BRIDGE.zMin - 4 &&
    z <= HERO_BRIDGE.zMax + 4
  ) {
    const t = Math.max(0, 1 - Math.abs(z - 150) / 28);
    return HERO_BRIDGE.deckY * Math.sin(t * Math.PI * 0.5);
  }

  // 2) Check Canal Bridges
  for (const br of BRIDGES) {
    const hw = br.width / 2;
    const hs = br.span / 2 + 3.0;
    if (br.axis === 'z' && Math.abs(x - br.x) <= hw && Math.abs(z - br.z) <= hs) {
      const u = Math.max(0, 1 - Math.abs(z - br.z) / hs);
      return br.deckY * Math.sin(u * Math.PI * 0.5);
    }
    if (br.axis === 'x' && Math.abs(z - br.z) <= hw && Math.abs(x - br.x) <= hs) {
      const u = Math.max(0, 1 - Math.abs(x - br.x) / hs);
      return br.deckY * Math.sin(u * Math.PI * 0.5);
    }
  }

  // 3) Check Keep Royal Staircase: x in [88, 104], z in [-122, -98]
  if (x >= 88 && x <= 104 && z >= -122 && z <= -98) {
    const t = (-98 - z) / 24;
    return Math.max(0, Math.min(1, t)) * ELEV.KEEP_TERRACE;
  }

  // 4) Check Stormwind Keep High Terrace: x in [52, 146], z in [-195, -122]
  if (x >= 52 && x <= 146 && z >= -195 && z <= -122) {
    // Inside Keep Throne Room footprint: x in [79, 113], z in [-185, -143]
    if (x >= 79 && x <= 113 && z >= -185 && z <= -139) {
      if (z > -143) {
        const t = (-139 - z) / 4;
        return ELEV.KEEP_TERRACE + Math.max(0, Math.min(1, t)) * (ELEV.KEEP_THRONE - ELEV.KEEP_TERRACE);
      }
      return ELEV.KEEP_THRONE;
    }
    return ELEV.KEEP_TERRACE;
  }

  // 5) Check Cathedral Square Raised Plaza & Cathedral Nave
  if (x >= -64 && x <= 12 && z >= -118 && z <= -20) {
    // Plaza steps on South edge z in [-24, -20]
    if (z > -24) {
      const t = (-20 - z) / 4;
      return Math.max(0, Math.min(1, t)) * ELEV.CATHEDRAL_PLAZA;
    }
    // Cathedral steps & Nave: x in [-42, -6], z in [-104, -44]
    if (x >= -42 && x <= -6 && z >= -104 && z <= -44) {
      if (z > -48) {
        const t = (-44 - z) / 4;
        return ELEV.CATHEDRAL_PLAZA + Math.max(0, Math.min(1, t)) * (ELEV.CATHEDRAL_NAVE - ELEV.CATHEDRAL_PLAZA);
      }
      return ELEV.CATHEDRAL_NAVE;
    }
    return ELEV.CATHEDRAL_PLAZA;
  }

  // 6) Check Lion's Rest Park Terrace: x in [-132, -88], z in [-85, -22]
  if (x >= -132 && x <= -84 && z >= -85 && z <= -22) {
    if (x > -88) {
      const t = (-84 - x) / 4;
      return Math.max(0, Math.min(1, t)) * ELEV.LIONS_REST;
    }
    return ELEV.LIONS_REST;
  }

  // 7) Check Harbor Descending Avenue & Docks
  if (x >= -142 && x <= -122 && z >= -75 && z <= -55) {
    const t = (-122 - x) / 20;
    return Math.max(0, Math.min(1, t)) * ELEV.HARBOR_DOCK;
  }
  if (x >= -170 && x < -142 && z >= -138 && z <= 4) {
    return ELEV.HARBOR_DOCK;
  }
  // Three Harbor Piers extending west from x = -170 to x = -226
  const pierZs = [-96, -65, -34];
  for (const pz of pierZs) {
    if (x >= -226 && x <= -170 && Math.abs(z - pz) <= 5.5) {
      return ELEV.HARBOR_DOCK;
    }
  }

  // 8) Check Water Channels
  if (isCanalWater(x, z) || isMoatWater(x, z) || isHarborWater(x, z)) {
    return ELEV.WATER;
  }

  // 9) Valley of Heroes side hills outside the main road
  if (z > 116) {
    const roadClear = Math.max(0, Math.abs(x) - 22);
    return Math.min(18, roadClear * roadClear * 0.006);
  }

  return ELEV.STREET;
}

export function districtAt(x, z) {
  if (isCanalWater(x, z)) {
    return DISTRICTS.find((d) => d.id === 'canals');
  }
  for (const d of DISTRICTS) {
    if (d.id === 'canals') continue;
    const b = d.bounds;
    if (x >= b.xMin && x <= b.xMax && z >= b.zMin && z <= b.zMax) {
      return d;
    }
  }
  return DISTRICTS[1]; // default Trade District
}

export function findBuildingContaining(x, y, z) {
  for (const lot of BUILDING_LOTS) {
    const dx = x - lot.x;
    const dz = z - lot.z;
    const cos = Math.cos(-lot.ry);
    const sin = Math.sin(-lot.ry);
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    if (
      Math.abs(lx) <= lot.w / 2 - 0.15 &&
      Math.abs(lz) <= lot.d / 2 - 0.15 &&
      y >= lot.y - 0.3 &&
      y <= lot.y + lot.totalWallH + 1.5
    ) {
      const floor = y >= lot.y + lot.h1 - 0.3 ? 2 : 1;
      return { lot, floor };
    }
  }
  return null;
}
