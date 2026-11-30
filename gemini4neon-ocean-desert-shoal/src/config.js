// 场景全局配置、天时氛围预设、摄影机位与海岸礁石障碍物定义

export const TIME_PRESETS = {
  morning: {
    label: '清晨薄雾',
    sunElevation: 13.0,
    sunAzimuth: 140,
    cloudCoverage: 0.44,
    hazeDensity: 1.15,
    exposure: 1.02,
    waveAmplitude: 0.9,
    windStrength: 0.8,
  },
  noon: {
    label: '碧海晴昼',
    sunElevation: 58.0,
    sunAzimuth: 185,
    cloudCoverage: 0.32,
    hazeDensity: 0.65,
    exposure: 0.98,
    waveAmplitude: 1.05,
    windStrength: 0.95,
  },
  golden: {
    label: '黄金斜阳',
    sunElevation: 24.5,
    sunAzimuth: 156,
    cloudCoverage: 0.42,
    hazeDensity: 0.68,
    exposure: 1.02,
    waveAmplitude: 1.05,
    windStrength: 0.95,
  },
  sunset: {
    label: '绯红暮光',
    sunElevation: 5.8,
    sunAzimuth: 112,
    cloudCoverage: 0.54,
    hazeDensity: 1.05,
    exposure: 1.12,
    waveAmplitude: 1.2,
    windStrength: 1.1,
  },
  moonlight: {
    label: '澄澈月夜',
    sunElevation: -3.2,
    sunAzimuth: 126,
    cloudCoverage: 0.28,
    hazeDensity: 0.75,
    exposure: 1.18,
    waveAmplitude: 0.95,
    windStrength: 0.85,
  },
};

export const DEFAULT_STATE = {
  preset: 'golden',
  sunElevation: 24.5,
  sunAzimuth: 156,
  cloudCoverage: 0.42,
  hazeDensity: 0.68,
  exposure: 1.02,
  waveAmplitude: 1.05,
  windStrength: 0.95,
  tideLevel: 0.0,
  clarity: 1.0,
  foamAmount: 0.80,
  ripplePower: 1.05,
  rippleDamping: 0.0045,
  dragWakeMode: false,
  showWaveHeatmap: false,
  rainTest: false,
  autoTide: false,
  paused: false,
  audioEnabled: false,
};

// 6 个精选摄影构图机位（黄金三分构图：大洋、翡翠浅滩与沙漠沙丘层次分明）
export const CAMERA_PRESETS = [
  {
    name: '黄金沙湾',
    // 沿海岸线斜望海天一线：左侧巍峨金沙丘与湿沙古船礁石，中轴翡翠浅滩与弧形碎浪，右侧浩瀚深蓝动态海面！
    pos: [-64, 13.5, 34],
    target: [34, 2.0, 14],
  },
  {
    name: '浅滩冲刷',
    // 贴近镜面湿沙与冲刷水膜，欣赏水舌爬坡、蕾丝泡沫、浅滩焦散与远方波涛
    pos: [-16, 2.2, 13.5],
    target: [28, 0.8, 22.0],
  },
  {
    name: '沙丘之巅',
    // 站在高耸风成主沙丘锐脊之上，俯瞰沙漠直接滑入翡翠浅滩与辽阔深海
    pos: [-36, 27.5, -96],
    target: [18, 1.5, 42],
  },
  {
    name: '航拍浅洲',
    // 高空航拍展示金沙沙丘 -> 湿沙海湾 -> 翡翠浅滩沙洲 -> 碎浪白线 -> 普鲁士蓝深海
    pos: [-86, 54, 108],
    target: [22, 0, -6],
  },
  {
    name: '远洋涌浪',
    // 低空掠海视角体验立体深海涌浪与碎金波光，远眺黄金沙漠海岸线
    pos: [6, 5.2, 128],
    target: [-8, 5.0, -32],
  },
  {
    name: '古船滩头',
    // 半埋于湿沙浅滩的古木船、层理风化砂岩礁石与后方浩瀚大洋
    pos: [-39, 4.4, 18],
    target: [-14, 1.2, 12],
  },
];

// 海岸礁石与半埋古船等障碍物（供 3D 场景与海面接触泡沫着色器共享，最多 8 个）
export const COASTAL_OBSTACLES = [
  { x: -30.5, z: 3.5, radius: 4.8, height: 2.6, kind: 'rock-cluster' },
  { x: -46.0, z: 12.5, radius: 4.2, height: 2.2, kind: 'rock-shoal' },
  { x: -58.5, z: 22.0, radius: 3.6, height: 1.8, kind: 'rock-shoal' },
  { x: -24.5, z: 6.2, radius: 4.4, height: 1.6, kind: 'wreck' },
  { x: 56.0, z: 13.5, radius: 3.4, height: 1.9, kind: 'rock-spit' },
  { x: 74.0, z: 26.0, radius: 3.8, height: 1.6, kind: 'rock-shoal' },
  { x: 24.0, z: 9.0, radius: 1.9, height: 2.4, kind: 'pilings' },
  { x: -84.0, z: 8.0, radius: 5.8, height: 3.4, kind: 'rock-headland' },
];
