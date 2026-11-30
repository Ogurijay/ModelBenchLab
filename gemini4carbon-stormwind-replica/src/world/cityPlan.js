// 暴风城全局总体规划图（坐标系：+X 东/暴风要塞，-X 西/暴风城港口，+Z 南/英雄谷正门，-Z 北/矮人区）
// 所有街区、运河、桥梁、54 栋真空心建筑地块与地标均严格对齐无重叠网格

export const FACE_SOUTH = 0;               // 门朝 +Z
export const FACE_EAST = Math.PI * 0.5;    // 门朝 +X
export const FACE_NORTH = Math.PI;         // 门朝 -Z
export const FACE_WEST = -Math.PI * 0.5;   // 门朝 -X

export const DISTRICT_THEMES = {
  trade: {
    id: 'trade',
    name: '贸易区',
    roofColors: [0x1f4f9c, 0x265cb2, 0x1b4386, 0x2d64ba],
    wallColors: [0xf5f1e7, 0xfaf6ee, 0xefe9dc],
    timberColor: 0x4e3521,
    plinthColor: 0xc9c6be,
  },
  mage: {
    id: 'mage',
    name: '法师区',
    roofColors: [0x5c3686, 0x6f439c, 0x266c7a, 0x4b2f75],
    wallColors: [0xf2edf7, 0xebe4f4, 0xf6f1f9],
    timberColor: 0x432d4f,
    plinthColor: 0xc5c0cf,
  },
  oldtown: {
    id: 'oldtown',
    name: '旧城区',
    roofColors: [0x943b2c, 0xa84735, 0x6e3a2d, 0x4d5461],
    wallColors: [0xebe0ce, 0xe4d7c1, 0xf0e6d6],
    timberColor: 0x3e2818,
    plinthColor: 0xb7b1a6,
  },
  cathedral: {
    id: 'cathedral',
    name: '圣光大教堂广场',
    roofColors: [0x1d4d9e, 0x2559ad],
    wallColors: [0xfaf8f2, 0xf5f2ea],
    timberColor: 0x69553a,
    plinthColor: 0xe3dfd6,
  },
  park: {
    id: 'park',
    name: '花园区与港口大道',
    roofColors: [0x235f8c, 0x2b6e6f, 0x235296],
    wallColors: [0xf4f1e8, 0xeef2ec],
    timberColor: 0x4b3622,
    plinthColor: 0xcac8c0,
  },
  royal: {
    id: 'royal',
    name: '王家广场',
    roofColors: [0x1b4896, 0x2255ab, 0x183e82],
    wallColors: [0xfaf7f0, 0xf4efe4],
    timberColor: 0x5c4429,
    plinthColor: 0xdad6cd,
  },
  dwarven: {
    id: 'dwarven',
    name: '矮人区',
    roofColors: [0x5e4a38, 0x4c4843, 0x735338, 0x3f464d],
    wallColors: [0xcbc3b8, 0xc0b8ac, 0xd4ccc0],
    timberColor: 0x332820,
    plinthColor: 0x99938b,
  },
  northguild: {
    id: 'northguild',
    name: '北城工匠区',
    roofColors: [0x265296, 0x385c78, 0x2b4b82],
    wallColors: [0xf0ebe0, 0xeae3d5],
    timberColor: 0x4a3320,
    plinthColor: 0xc2beb5,
  },
  abbey: {
    id: 'abbey',
    name: '修道院花园',
    roofColors: [0x2b588f, 0x3b6385],
    wallColors: [0xf6f3eb, 0xefeae0],
    timberColor: 0x523c28,
    plinthColor: 0xd0cdc4,
  },
  harbor: {
    id: 'harbor',
    name: '暴风城港口',
    roofColors: [0x214d8f, 0x2d5e9e],
    wallColors: [0xefeae0, 0xe7e0d2],
    timberColor: 0x422d1b,
    plinthColor: 0xbab6ae,
  },
};

// 环城运河与护城河区段定义（水面高度 -1.35m，河床 -3.2m）
export const CANAL_SEGMENTS = [
  // 西纵运河（分三段避开十字交汇重复）
  { id: 'canal-w-s', minX: -56, maxX: -40, minZ: 40, maxZ: 132, waterY: -1.35, bedY: -3.2 },
  { id: 'canal-w-c', minX: -56, maxX: -40, minZ: -80, maxZ: 24, waterY: -1.35, bedY: -3.2 },
  { id: 'canal-w-n', minX: -56, maxX: -40, minZ: -172, maxZ: -96, waterY: -1.35, bedY: -3.2 },
  // 东纵运河
  { id: 'canal-e-s', minX: 40, maxX: 56, minZ: 40, maxZ: 132, waterY: -1.35, bedY: -3.2 },
  { id: 'canal-e-c', minX: 40, maxX: 56, minZ: -80, maxZ: 24, waterY: -1.35, bedY: -3.2 },
  { id: 'canal-e-n', minX: 40, maxX: 56, minZ: -172, maxZ: -96, waterY: -1.35, bedY: -3.2 },
  // 南横运河（贯穿东西）
  { id: 'canal-s-full', minX: -134, maxX: 134, minZ: 24, maxZ: 40, waterY: -1.35, bedY: -3.2 },
  // 北横运河（贯穿东西）
  { id: 'canal-n-full', minX: -134, maxX: 134, minZ: -96, maxZ: -80, waterY: -1.35, bedY: -3.2 },
  // 城外南护城河（英雄谷桥下）
  { id: 'moat-south', minX: -158, maxX: 158, minZ: 147, maxZ: 193, waterY: -1.35, bedY: -3.6 },
];

// 11 座城内运河石拱桥（英雄谷连拱大桥由 fortifications 单独精雕）
export const CANAL_BRIDGES = [
  { id: 'br-trade-cath', name: '圣光大道拱桥', cx: 0, cz: 32, width: 13.5, span: 19.0, rotY: 0, archRise: 1.15 },
  { id: 'br-trade-mage', name: '法师运河石桥', cx: -48, cz: 88, width: 10.0, span: 19.0, rotY: FACE_EAST, archRise: 1.05 },
  { id: 'br-trade-old', name: '旧城运河石桥', cx: 48, cz: 88, width: 10.0, span: 19.0, rotY: FACE_EAST, archRise: 1.05 },
  { id: 'br-cath-park', name: '港口御道拱桥', cx: -48, cz: -40, width: 12.0, span: 19.0, rotY: FACE_EAST, archRise: 1.1 },
  { id: 'br-cath-royal', name: '要塞御道拱桥', cx: 48, cz: -38, width: 12.0, span: 19.0, rotY: FACE_EAST, archRise: 1.1 },
  { id: 'br-mage-park', name: '紫罗兰石桥', cx: -95, cz: 32, width: 9.5, span: 19.0, rotY: 0, archRise: 1.0 },
  { id: 'br-old-royal', name: '军情石桥', cx: 95, cz: 32, width: 9.5, span: 19.0, rotY: 0, archRise: 1.0 },
  { id: 'br-cath-north', name: '北圣光石桥', cx: 0, cz: -88, width: 10.5, span: 19.0, rotY: 0, archRise: 1.05 },
  { id: 'br-royal-dwarf', name: '铁炉大道石桥', cx: 95, cz: -88, width: 11.0, span: 19.0, rotY: 0, archRise: 1.05 },
  { id: 'br-park-abbey', name: '修道院石桥', cx: -95, cz: -88, width: 9.5, span: 19.0, rotY: 0, archRise: 1.0 },
  { id: 'br-guild-dwarf', name: '大熔炉西桥', cx: 48, cz: -135, width: 10.0, span: 19.0, rotY: FACE_EAST, archRise: 1.0 },
];

// 54 栋真空心可进入普通建筑精确地块清单（其中 42 栋为双层带楼梯井）
export const HOLLOW_BUILDING_PLOTS = [
  // ── 1. 贸易区 (Trade District, 8 栋) ──
  { id: 'T1', name: '狮王之傲旅店', district: 'trade', biz: 'tavern', cx: -27, cz: 121, baseY: 0, w: 11.2, d: 10.2, rotY: FACE_EAST, floors: 2 },
  { id: 'T2', name: '暴风城皇家银行', district: 'trade', biz: 'bank', cx: -27, cz: 106, baseY: 0, w: 10.6, d: 9.6, rotY: FACE_EAST, floors: 2 },
  { id: 'T3', name: '暴风城拍卖行', district: 'trade', biz: 'bank', cx: 27, cz: 121, baseY: 0, w: 11.2, d: 10.2, rotY: FACE_WEST, floors: 2 },
  { id: 'T4', name: '日常百货商行', district: 'trade', biz: 'bakery', cx: 27, cz: 106, baseY: 0, w: 10.4, d: 9.5, rotY: FACE_WEST, floors: 2 },
  { id: 'T5', name: '佩斯特药剂铺', district: 'trade', biz: 'alchemy', cx: -27, cz: 69, baseY: 0, w: 10.4, d: 9.5, rotY: FACE_EAST, floors: 2 },
  { id: 'T6', name: '邓肯皇家织物店', district: 'trade', biz: 'tailor', cx: -27, cz: 54, baseY: 0, w: 10.0, d: 9.4, rotY: FACE_EAST, floors: 2 },
  { id: 'T7', name: '麦香石炉面包房', district: 'trade', biz: 'bakery', cx: 27, cz: 69, baseY: 0, w: 10.4, d: 9.5, rotY: FACE_WEST, floors: 2 },
  { id: 'T8', name: '提瑞斯法奶酪酒庄', district: 'trade', biz: 'tavern', cx: 27, cz: 54, baseY: 0, w: 9.8, d: 9.2, rotY: FACE_WEST, floors: 1 },

  // ── 2. 法师区 (Mage Quarter, 8 栋) ──
  { id: 'M1', name: '已宰的羔羊酒馆', district: 'mage', biz: 'tavern', cx: -70, cz: 120, baseY: 0, w: 10.8, d: 9.8, rotY: FACE_WEST, floors: 2 },
  { id: 'M2', name: '星界附魔符文店', district: 'mage', biz: 'alchemy', cx: -70, cz: 104, baseY: 0, w: 10.2, d: 9.4, rotY: FACE_WEST, floors: 2 },
  { id: 'M3', name: '奥术炼金工坊', district: 'mage', biz: 'alchemy', cx: -70, cz: 69, baseY: 0, w: 10.2, d: 9.4, rotY: FACE_WEST, floors: 2 },
  { id: 'M4', name: '达拉然铭文书斋', district: 'mage', biz: 'library', cx: -70, cz: 53, baseY: 0, w: 9.8, d: 9.0, rotY: FACE_WEST, floors: 1 },
  { id: 'M5', name: '占星师观星宅邸', district: 'mage', biz: 'library', cx: -121, cz: 120, baseY: 0, w: 10.4, d: 9.6, rotY: FACE_EAST, floors: 2 },
  { id: 'M6', name: '紫罗兰秘法裁缝店', district: 'mage', biz: 'tailor', cx: -121, cz: 104, baseY: 0, w: 10.0, d: 9.2, rotY: FACE_EAST, floors: 2 },
  { id: 'M7', name: '银叶草药温室', district: 'mage', biz: 'alchemy', cx: -121, cz: 49, baseY: 0, w: 9.8, d: 9.0, rotY: FACE_EAST, floors: 1 },
  { id: 'M8', name: '肯瑞托学者寓所', district: 'mage', biz: 'residence', cx: -96, cz: 123, baseY: 0, w: 10.8, d: 9.4, rotY: FACE_NORTH, floors: 2 },

  // ── 3. 旧城区 (Old Town, 8 栋) ──
  { id: 'O1', name: '猪和哨声旅馆', district: 'oldtown', biz: 'tavern', cx: 70, cz: 120, baseY: 0, w: 11.2, d: 10.0, rotY: FACE_EAST, floors: 2 },
  { id: 'O2', name: '重甲与盾牌铁匠铺', district: 'oldtown', biz: 'smithy', cx: 70, cz: 104, baseY: 0, w: 10.2, d: 9.4, rotY: FACE_EAST, floors: 2 },
  { id: 'O3', name: '旧城制皮猎具坊', district: 'oldtown', biz: 'tailor', cx: 70, cz: 69, baseY: 0, w: 10.2, d: 9.4, rotY: FACE_EAST, floors: 2 },
  { id: 'O4', name: '佣兵军需补给站', district: 'oldtown', biz: 'bakery', cx: 70, cz: 53, baseY: 0, w: 9.8, d: 9.0, rotY: FACE_EAST, floors: 1 },
  { id: 'O5', name: '军情七处密探塔楼', district: 'oldtown', biz: 'barracks', cx: 121, cz: 119, baseY: 0, w: 11.4, d: 10.6, rotY: FACE_WEST, floors: 2 },
  { id: 'O6', name: '勇士大厅卫队营房', district: 'oldtown', biz: 'barracks', cx: 121, cz: 102, baseY: 0, w: 10.6, d: 9.6, rotY: FACE_WEST, floors: 2 },
  { id: 'O7', name: '暴风卫队制箭工坊', district: 'oldtown', biz: 'smithy', cx: 121, cz: 69, baseY: 0, w: 10.2, d: 9.4, rotY: FACE_WEST, floors: 2 },
  { id: 'O8', name: '老兵荣耀居所', district: 'oldtown', biz: 'residence', cx: 121, cz: 53, baseY: 0, w: 9.8, d: 9.0, rotY: FACE_WEST, floors: 1 },

  // ── 4. 圣光大教堂广场侧翼 (Cathedral Square, 2 栋, baseY = 3.2m) ──
  { id: 'C1', name: '圣光教团典籍馆', district: 'cathedral', biz: 'library', cx: -30, cz: 5, baseY: 3.2, w: 9.6, d: 10.4, rotY: FACE_EAST, floors: 2 },
  { id: 'C2', name: '白银之手骑士分厅', district: 'cathedral', biz: 'barracks', cx: 30, cz: 5, baseY: 3.2, w: 9.6, d: 10.4, rotY: FACE_WEST, floors: 2 },

  // ── 5. 花园区与港口大道 (Park & Harbor Blvd, 7 栋) ──
  { id: 'P1', name: '皇家海图测绘院', district: 'park', biz: 'library', cx: -70, cz: 11, baseY: 0, w: 10.2, d: 9.4, rotY: FACE_WEST, floors: 2 },
  { id: 'P2', name: '艾尔文茗茶香料馆', district: 'park', biz: 'bakery', cx: -121, cz: 11, baseY: 0, w: 10.2, d: 9.4, rotY: FACE_EAST, floors: 2 },
  { id: 'P3', name: '花园区林荫宅邸', district: 'park', biz: 'residence', cx: -70, cz: -18, baseY: 0, w: 10.2, d: 9.4, rotY: FACE_NORTH, floors: 2 },
  { id: 'P4', name: '皇家植物标本馆', district: 'park', biz: 'alchemy', cx: -121, cz: -18, baseY: 0, w: 10.0, d: 9.2, rotY: FACE_NORTH, floors: 1 },
  { id: 'P5', name: '远洋航运总商会', district: 'park', biz: 'bank', cx: -72, cz: -62, baseY: 0, w: 10.4, d: 9.6, rotY: FACE_SOUTH, floors: 2 },
  { id: 'P6', name: '库尔提拉斯使馆宅邸', district: 'park', biz: 'residence', cx: -96, cz: -62, baseY: 0, w: 10.6, d: 9.6, rotY: FACE_SOUTH, floors: 2 },
  { id: 'P7', name: '海风旅舍', district: 'park', biz: 'tavern', cx: -120, cz: -62, baseY: 0, w: 10.2, d: 9.4, rotY: FACE_SOUTH, floors: 2 },

  // ── 6. 王家广场 (Royal Plaza, 6 栋) ──
  { id: 'K1', name: '暴风王室纹章院', district: 'royal', biz: 'library', cx: 72, cz: 11, baseY: 0, w: 10.4, d: 9.6, rotY: FACE_NORTH, floors: 2 },
  { id: 'K2', name: '公爵议政官邸', district: 'royal', biz: 'residence', cx: 96, cz: 11, baseY: 0, w: 10.8, d: 9.6, rotY: FACE_NORTH, floors: 2 },
  { id: 'K3', name: '皇家近卫军官厅', district: 'royal', biz: 'barracks', cx: 120, cz: 11, baseY: 0, w: 10.2, d: 9.4, rotY: FACE_NORTH, floors: 2 },
  { id: 'K4', name: '王国财政赋税司', district: 'royal', biz: 'bank', cx: 72, cz: -17, baseY: 0, w: 10.4, d: 9.4, rotY: FACE_NORTH, floors: 2 },
  { id: 'K5', name: '王室书记官档案库', district: 'royal', biz: 'library', cx: 72, cz: -62, baseY: 0, w: 10.4, d: 9.6, rotY: FACE_SOUTH, floors: 2 },
  { id: 'K6', name: '狮心骑士团会堂', district: 'royal', biz: 'barracks', cx: 98, cz: -62, baseY: 0, w: 10.8, d: 9.6, rotY: FACE_SOUTH, floors: 2 },

  // ── 7. 矮人区 (Dwarven District, 6 栋) ──
  { id: 'D1', name: '石火矮人麦酒馆', district: 'dwarven', biz: 'tavern', cx: 70, cz: -109, baseY: 0, w: 10.6, d: 9.6, rotY: FACE_NORTH, floors: 2 },
  { id: 'D2', name: '博古斯精钢锻造坊', district: 'dwarven', biz: 'smithy', cx: 116, cz: -109, baseY: 0, w: 10.6, d: 9.6, rotY: FACE_NORTH, floors: 2 },
  { id: 'D3', name: '铁炉堡重甲铸造厅', district: 'dwarven', biz: 'smithy', cx: 70, cz: -161, baseY: 0, w: 10.6, d: 9.6, rotY: FACE_SOUTH, floors: 2 },
  { id: 'D4', name: '侏儒发条工程实验室', district: 'dwarven', biz: 'alchemy', cx: 94, cz: -162, baseY: 0, w: 10.4, d: 9.4, rotY: FACE_SOUTH, floors: 2 },
  { id: 'D5', name: '卡兹莫丹火器铺', district: 'dwarven', biz: 'smithy', cx: 117, cz: -161, baseY: 0, w: 10.0, d: 9.2, rotY: FACE_SOUTH, floors: 1 },
  { id: 'D6', name: '深山矿业公会厅', district: 'dwarven', biz: 'bank', cx: 66, cz: -135, baseY: 0, w: 9.4, d: 10.0, rotY: FACE_EAST, floors: 2 },

  // ── 8. 北城工匠区 (Northern Guilds, 4 栋) ──
  { id: 'N1', name: '皇家石匠行会', district: 'northguild', biz: 'smithy', cx: -25, cz: -114, baseY: 0, w: 10.4, d: 9.6, rotY: FACE_EAST, floors: 2 },
  { id: 'N2', name: '暴风造船木匠坊', district: 'northguild', biz: 'smithy', cx: 25, cz: -114, baseY: 0, w: 10.4, d: 9.6, rotY: FACE_WEST, floors: 2 },
  { id: 'N3', name: '彩绘玻璃与灯具坊', district: 'northguild', biz: 'tailor', cx: -25, cz: -154, baseY: 0, w: 10.4, d: 9.6, rotY: FACE_EAST, floors: 2 },
  { id: 'N4', name: '北城皇家粮仓烘坊', district: 'northguild', biz: 'bakery', cx: 25, cz: -154, baseY: 0, w: 10.0, d: 9.2, rotY: FACE_WEST, floors: 1 },

  // ── 9. 修道院花园区 (Abbey Quarter, 3 栋) ──
  { id: 'A1', name: '圣光修道院医馆', district: 'abbey', biz: 'alchemy', cx: -72, cz: -116, baseY: 0, w: 10.4, d: 9.6, rotY: FACE_WEST, floors: 2 },
  { id: 'A2', name: '钟楼守夜人居所', district: 'abbey', biz: 'residence', cx: -118, cz: -116, baseY: 0, w: 10.0, d: 9.4, rotY: FACE_EAST, floors: 2 },
  { id: 'A3', name: '静谧抄经藏书阁', district: 'abbey', biz: 'library', cx: -95, cz: -156, baseY: 0, w: 10.8, d: 9.6, rotY: FACE_SOUTH, floors: 1 },

  // ── 10. 暴风城港口下层码头 (Stormwind Harbor Quay, 2 栋, baseY = -4.2m) ──
  { id: 'H1', name: '锚链与海浪水手酒馆', district: 'harbor', biz: 'tavern', cx: -213, cz: -98, baseY: -4.2, w: 11.0, d: 10.0, rotY: FACE_EAST, floors: 2 },
  { id: 'H2', name: '暴风港务总署', district: 'harbor', biz: 'bank', cx: -213, cz: 10, baseY: -4.2, w: 11.0, d: 10.0, rotY: FACE_EAST, floors: 2 },
];

// 快速传送与导览点（含室外地标与一键直达室内验收点）
export const TELEPORT_WAYPOINTS = [
  { id: 'heroes', label: '英雄谷大桥', sub: '正门远征军巨像', x: 0, y: 0.4, z: 186, yaw: 0, pitch: 0.06 },
  { id: 'trade', label: '贸易区喷泉', sub: '中心广场与狮王之傲', x: 0, y: 0.2, z: 104, yaw: 0, pitch: 0.02 },
  { id: 'tavern-in', label: '狮王旅店内景', sub: '推门入室 · 可上二楼', x: -24.5, y: 0.25, z: 121, yaw: Math.PI * 0.5, pitch: -0.02 },
  { id: 'cathedral', label: '圣光大教堂', sub: '广场与中殿祭坛', x: 0, y: 3.35, z: 14, yaw: 0, pitch: 0.14 },
  { id: 'keep', label: '暴风要塞王座厅', sub: '至高王雄狮宝座', x: 162, y: 5.2, z: -38, yaw: -Math.PI * 0.5, pitch: 0.05 },
  { id: 'mage', label: '法师区巫师圣所', sub: '奥术浮环与紫罗兰街区', x: -82, y: 0.2, z: 88, yaw: Math.PI * 0.5, pitch: 0.15 },
  { id: 'dwarven', label: '矮人区大熔炉', sub: '岩浆铁砧与矿道地铁', x: 95, y: 0.2, z: -116, yaw: 0, pitch: 0.04 },
  { id: 'oldtown', label: '旧城区与军情七处', sub: '演武场与红瓦街巷', x: 96, y: 0.2, z: 98, yaw: 0, pitch: 0.04 },
  { id: 'rampart', label: '环城城墙马道', sub: '登城俯瞰护城河与王都', x: -28, y: 9.65, z: 140, yaw: -0.45, pitch: -0.08 },
  { id: 'harbor', label: '暴风城港口战舰', sub: '三桅战舰甲板与灯塔', x: -202, y: -4.0, z: -40, yaw: Math.PI * 0.5, pitch: 0.05 },
  { id: 'lionsrest', label: '雄狮之眠纪念园', sub: '临海大理石纪念穹顶', x: -162, y: 2.2, z: 68, yaw: Math.PI * 0.5, pitch: 0.02 },
];

// 根据世界坐标判定所属街区名称（用于 HUD 实时提示）
export function getDistrictNameAt(x, z) {
  if (z > 142) return '英雄谷 · 艾尔文林地';
  if (x < -142) {
    return z > 34 ? '雄狮之眠纪念园' : '暴风城港口';
  }
  if (x > 138 && z >= -84 && z <= 6) return '暴风要塞 · 王室高台';
  if (Math.abs(x) <= 40 && z >= 40) return '贸易区 · 中心广场';
  if (x < -56 && z >= 40) return '法师区';
  if (x > 56 && z >= 40) return '旧城区';
  if (Math.abs(x) <= 40 && z >= -80 && z <= 24) return '圣光大教堂广场';
  if (x < -56 && z >= -80 && z <= 24) return '花园区 · 港口大道';
  if (x > 56 && z >= -80 && z <= 24) return '王家议政广场';
  if (x > 56 && z < -96) return '矮人区 · 大熔炉';
  if (Math.abs(x) <= 40 && z < -96) return '北城工匠区';
  if (x < -56 && z < -96) return '修道院静谧花园';
  return '环城运河与石桥';
}
