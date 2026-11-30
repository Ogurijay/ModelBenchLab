// 五档海况与时段预设（默认打开用户选定的 trade_wind_noon「信风正午」）
// 校准阳光角度与色盘：太阳方位角 196°、高度角 19° 使太阳位于画面右上方（对齐 concept-moodboard.svg），
// 并在右半海面拉出明亮的黄金太阳光路 (Sun Glitter Road)，同时保证晴空钴蓝与海面明亮通透。

export const PRESET_ORDER = [
  'trade_wind_noon',
  'calm_morning',
  'golden_swell',
  'gale_rollers',
  'storm_front'
];

export const PRESETS = {
  trade_wind_noon: {
    id: 'trade_wind_noon',
    key: '1',
    name: '信风正午',
    en: 'Trade Wind Noon',
    desc: '副热带高能见度信风海面，深海钴蓝、祖母绿浪尖透射、明亮太阳光路与积云倒影',
    sea: {
      windSpeed: 8.6,
      windDir: 32,
      fetchKm: 165,
      spread: 1.18,
      swellHeight: 0.74,
      swellPeriod: 10.6,
      swellDir: -24,
      choppiness: 1.12,
      damping: 0.010
    },
    sky: {
      sunElevation: 19.5,
      sunAzimuth: 196.0,
      cloudCover: 0.34,
      cloudDensity: 0.66,
      haze: 0.18,
      rain: 0.0
    },
    look: {
      deepColor: '#042240',
      scatterColor: '#0ea5a0',
      sss: 1.55,
      roughness: 0.072,
      foamAmount: 0.92,
      foamThreshold: 0.34,
      exposure: 0.90,
      bloom: 0.08,
      fogKm: 14.5
    }
  },

  calm_morning: {
    id: 'calm_morning',
    key: '2',
    name: '静谧晨海',
    en: 'Calm Morning',
    desc: '微风拂过绸缎般的长涌，清透天青色晨雾与柔和日出光泽',
    sea: {
      windSpeed: 3.6,
      windDir: 55,
      fetchKm: 80,
      spread: 1.4,
      swellHeight: 0.38,
      swellPeriod: 11.8,
      swellDir: 15,
      choppiness: 0.88,
      damping: 0.01
    },
    sky: {
      sunElevation: 15.5,
      sunAzimuth: 192.0,
      cloudCover: 0.24,
      cloudDensity: 0.55,
      haze: 0.22,
      rain: 0.0
    },
    look: {
      deepColor: '#0d4270',
      scatterColor: '#2dd4bf',
      sss: 1.42,
      roughness: 0.058,
      foamAmount: 0.52,
      foamThreshold: 0.38,
      exposure: 0.94,
      bloom: 0.10,
      fogKm: 11.5
    }
  },

  golden_swell: {
    id: 'golden_swell',
    key: '3',
    name: '琥珀金潮',
    en: 'Golden Swell',
    desc: '低角度暖金落日，强烈菲涅尔天空反射与祖母绿浪尖背光透射',
    sea: {
      windSpeed: 10.2,
      windDir: 18,
      fetchKm: 220,
      spread: 1.08,
      swellHeight: 1.12,
      swellPeriod: 12.2,
      swellDir: -38,
      choppiness: 1.22,
      damping: 0.009
    },
    sky: {
      sunElevation: 8.5,
      sunAzimuth: 200.0,
      cloudCover: 0.40,
      cloudDensity: 0.72,
      haze: 0.28,
      rain: 0.0
    },
    look: {
      deepColor: '#082c52',
      scatterColor: '#0d9488',
      sss: 1.60,
      roughness: 0.068,
      foamAmount: 1.02,
      foamThreshold: 0.30,
      exposure: 0.92,
      bloom: 0.14,
      fogKm: 9.5
    }
  },

  gale_rollers: {
    id: 'gale_rollers',
    key: '4',
    name: '劲风大浪',
    en: 'Gale Rollers',
    desc: '7 级疾风掀起层叠白沫大浪，科考船显著纵摇与横摇',
    sea: {
      windSpeed: 14.6,
      windDir: 25,
      fetchKm: 310,
      spread: 0.95,
      swellHeight: 1.62,
      swellPeriod: 12.8,
      swellDir: -15,
      choppiness: 1.32,
      damping: 0.009
    },
    sky: {
      sunElevation: 21.0,
      sunAzimuth: 194.0,
      cloudCover: 0.68,
      cloudDensity: 0.82,
      haze: 0.32,
      rain: 0.15
    },
    look: {
      deepColor: '#072a4a',
      scatterColor: '#0d9488',
      sss: 1.22,
      roughness: 0.076,
      foamAmount: 1.22,
      foamThreshold: 0.26,
      exposure: 0.88,
      bloom: 0.08,
      fogKm: 6.8
    }
  },

  storm_front: {
    id: 'storm_front',
    key: '5',
    name: '风暴前锋',
    en: 'Storm Front',
    desc: '9 级烈风与积雨云压境，浪冠破碎成条带白沫，灯塔旋转光束划破雨幕',
    sea: {
      windSpeed: 18.8,
      windDir: 12,
      fetchKm: 420,
      spread: 0.88,
      swellHeight: 2.15,
      swellPeriod: 13.6,
      swellDir: -28,
      choppiness: 1.42,
      damping: 0.009
    },
    sky: {
      sunElevation: 5.5,
      sunAzimuth: 198.0,
      cloudCover: 0.92,
      cloudDensity: 0.95,
      haze: 0.55,
      rain: 0.85
    },
    look: {
      deepColor: '#051c33',
      scatterColor: '#0b6b6e',
      sss: 0.95,
      roughness: 0.085,
      foamAmount: 1.42,
      foamThreshold: 0.22,
      exposure: 0.84,
      bloom: 0.12,
      fogKm: 4.0
    }
  }
};
