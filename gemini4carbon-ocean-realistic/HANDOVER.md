# 交接文档 (HANDOVER) — gemini4carbon-ocean-realistic

## 1. 当前状态

- **完成度**：核心三维海洋模拟、物理浮力交互、全天候大气与水下光学、程序化声景及遥测 HUD 已完整实现，通过 `npm run build`、`npm run sync:check` 与实机 WebGL 2 浏览器多海况验证（`1920×1080` 稳定 **165 FPS**，控制台 **零错误零警告**，验收截图归档于 `tmp/gemini4carbon-ocean-realistic/`）。
- **登记信息**：目录 `gemini4carbon-ocean-realistic`，独立调试端口 `3078`，统一门户路由 `http://localhost:3000/gemini4carbon-ocean-realistic/`，任务映射 `code3d-ocean-001` (`v1`)。

## 2. 技术方案概览

- **波谱与网格 (`src/ocean/`)**：
  - `WaveSpectrum.js`：24 分量 JONSWAP 方向风浪谱 + 2 远洋长周期涌浪，CPU 采用两步不动点反演求解 Gerstner 水平偏移，与 GPU 顶点位移毫米级同源。
  - `WakeRippleSim.js`：`512×512` `RGBA16F` 双缓冲乒乓渲染目标，运行二维显式阻尼波动方程与风向泡沫/夜光藻激发平流。
  - `OceanGeometry.js` & `OceanMaterial.js`：`256×320` 相机中心连续径向网格（`0.11m` 近景至 `9200m` 远海平线），逐顶点 Nyquist 几何衰减 + 逐像素解析导数与 LEADR 亚像素斜率方差粗糙度补偿。
- **环境与实体 (`src/world/`)**：
  - `SkyAtmosphere.js`：共享 GLSL 大气散射、体积云、银河星野与日/月盘辐射模型。
  - `SeabedIsland.js`：同源海底与玄武岩灯塔礁岛地形、潮间带湿岩反光、水下折射焦散及双向旋转体积光束灯塔。
  - `ResearchVessel.js` & `BuoyAndProps.js`：8 点浮力科考船 `R/V CARBON-01`、系泊 NOAA 波浪遥测浮标与 4 类可投放海面浮体。
  - `WeatherFX.js` & `OceanAudio.js`：飞沫粒子池、暴风雨丝、3D 分叉闪电及纯 Web Audio 程序化海浪/引擎/滚雷声景。

## 3. 已知问题与约束

- 浏览器自动播放策略要求用户首次点击 `🔊 声景` 按钮或按 `M` 键后激活 Web Audio 上下文（默认静音待命，无控制台警告）。
- 极端缺少 `HalfFloat` 帧缓冲渲染支持的纯软件光栅环境会自动回退至静态空尾迹贴图，主波浪谱、泡沫与光学着色仍正常运行。

## 4. 下一步建议

- 可进一步扩展近岸 Boussinesq 浅水非线性卷波管状浪（Plunging Breaker）局部网格，或增加多船编队尾迹干涉实验场景。
