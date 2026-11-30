# PLAN.md — 苍澜 · 谱海面与灯塔科考站 (`gemini4argon-ocean-realistic`)

## 1. 创意方向与参考

- **概念图与情绪板**：`refs/concept-moodboard.svg` 与 `refs/README.md`
- **默认海况基调**：**信风正午（Trade Wind Noon）** —— 晴朗高能见度远洋正午偏午后（太阳高度角 `42°`、方位角 `148°`），深海钴蓝（`#031b33`）与浪尖祖母绿次表面散射（`#0ea5a0`）形成鲜明冷暖与明暗层次；同时支持 5 档海况（`1` 信风正午 / `2` 静谧晨海 / `3` 琥珀金潮 / `4` 劲风大浪 / `5` 风暴前锋）平滑过渡。
- **核心构成**：
  1. **三级 Cascade GPU Stockham FFT 海面 + CPU 低频同步逆 FFT**：JONSWAP 风浪谱 + 独立涌浪分量 + Choppiness 水平尖浪位移 + 雅可比行列式泡沫乒乓累积。
  2. **远洋科考船 `R/V Argon`**：12 采样点阿基米德浮力与水动力阻尼驱动，含破浪船首、驾驶台、艉部橙色 A 字吊架、旋转雷达、航行灯与船尾 Kelvin 泡沫尾迹。
  3. **西北岬角灯塔礁岛（Headland Lighthouse Island）**：玄武岩层状崖壁与浅滩礁盘，顶部白石红顶灯塔（夜间/风暴开启旋转菲涅尔光束）、守塔石屋、气象站与栈桥码头，近岸浅水区触发拍岸浪与环岛泡沫带。
  4. **浮标群与可交互浮体**：红/绿航道浮标、黄色波浪遥测浮标（驱动 HUD 实时波高示波器），以及支持点击海面投放、鼠标拖拽提举抛掷的科考补给木箱、SOLAS 救生圈、密封浮筒、声学探测球。

## 2. 世界坐标约定（`src/world/coords.js`）

- **单位**：米（`1 unit = 1 m`），右手坐标系，`+Y` 竖直向上，`+X` 向东，`+Z` 向南。
- **基准面**：平均海平面（Mean Sea Level, MSL）位于 `y = 0`。
- **陆地/栈桥地面高度函数 `groundHeight(x, z)`**：
  - 岬角灯塔礁岛中心位于 `(x = -58, z = -48)`，基底半径 `26 m`，岩台顶面标高 `+13.8 m`；
  - 避风栈桥码头位于 `x ∈ [-41, -25]`, `z ∈ [-36, -30]`，甲板顶面标高 `+2.40 m`；
  - 所有静态岛屿建筑与码头道具通过 `groundHeight(x, z)` 求取地面高度，并用包围盒 `min.y` 严格贴合地面。
- **关键物体尺寸表**：

| 物体 | 位置 `(x, z)` | 尺寸（长 × 宽 × 高） | 接地 / 浮力方式 |
|---|---|---|---|
| 灯塔礁岛岩体 (`island-terrain`) | `(-58, -48)` | `52 m × 52 m × 14.2 m` | `userData.ground = true` |
| 避风栈桥码头 (`island-jetty`) | `(-33, -33)` | `16 m × 4.2 m × 2.4 m` | `userData.ground = true` |
| 岬角灯塔 (`lighthouse-tower`) | `(-58, -48)` | `Ø 6.4 m × 18.5 m` | `userData.grounded = true` |
| 守塔人石屋 (`keeper-house`) | `(-50.5, -45.5)` | `6.8 m × 4.8 m × 4.6 m` | `userData.grounded = true` |
| 气象观测站 (`weather-station`) | `(-63.5, -43.0)` | `2.6 m × 2.6 m × 4.2 m` | `userData.grounded = true` |
| 栈桥补给货箱组 (`jetty-cargo`) | `(-29.5, -33.0)` | `2.2 m × 1.8 m × 1.4 m` | `userData.grounded = true` |
| 远洋科考船 (`R/V Argon`) | `(4.0, 3.0)` | `16.8 m × 5.2 m × 9.6 m` | 12 点多点浮力 + 锚链 |
| 红/绿航道浮标 (`channel-buoys`) | `(-18, -14)`, `(22, -20)` | `Ø 2.6 m × 5.4 m` | 多点浮力 + 系泊锚链 |
| 波浪遥测浮标 (`telemetry-buoy`) | `(-9, 12)` | `Ø 2.2 m × 4.2 m` | 多点浮力 + 实时波高采样 |
| 可投放浮体 (`crate/ring/barrel/sphere`) | 点击投放 / 初始散落 | `0.8 m – 1.5 m` | 多点浮力 + 拖拽抛掷 |

## 3. 模块拆分

- `src/world/coords.js`：世界坐标常量、礁岛地形高度函数 `groundHeight(x, z)`、浅滩水深函数 `waterDepth(x, z)`、评审机位定义。
- `src/ocean/spectrum.js`：确定性 PRNG、JONSWAP 风浪谱 + 涌浪谱生成、色散关系 $\omega$ 量化、蒲福风级换算。
- `src/ocean/fft.js`：CPU 复数 Stockham 逆 FFT 与导数合成（供 CPU 低频浮力场及回退管线共用）。
- `src/ocean/oceanGPU.js`：WebGL2 三级 Cascade GPU Stockham FFT + 雅可比泡沫乒乓累积管线。
- `src/ocean/oceanCPU.js`：CPU 低频同步逆 FFT 副本、拉格朗日水平位移迭代反求、波面高度/法线/水质点速度查询。
- `src/ocean/ocean.js`：门面类，协调波谱过渡、GPU/CPU 同步更新与一致性校验 `cpuGpuCheck()`。
- `src/ocean/grid.js`：相机跟随的多分辨率径向嵌套海面网格（近处加密、扩展至 `18 km` 地平线）。
- `src/ocean/waterMaterial.js`：海面着色器（三级 Cascade 位移与法线、距离自适应 GGX 太阳光路、菲涅尔反射、浪尖次表面散射、多源泡沫与浅滩岸线浪花）。
- `src/ocean/foamTexture.js`：程序化无缝平铺气泡分形纹理。
- `src/sky/sky.js`：瑞利/米氏/臭氧大气散射天穹、太阳盘、动态积云层、星空及实时 CubeMap/PMREM 环境光烘焙。
- `src/world/island.js`：西北岬角灯塔礁岛、玄武岩地形、栈桥码头、灯塔建筑、旋转光束、守塔石屋与气象站。
- `src/objects/floaters.js`：科考船 `R/V Argon`、红绿航标、黄色遥测浮标及四类可投放浮体的程序化精细建模。
- `src/physics/buoyancy.js`：120Hz 固定子步长多点阿基米德浮力、水动力阻尼、扶正力矩、系泊锚链、球体互斥碰撞与鼠标射线抓取抛掷。
- `src/fx/particles.js`：入水飞溅水花粒子与暴风雨幕粒子。
- `src/ui/gui.js`：基于 `lil-gui` 的美术总监与物理调参面板（含「复制设置为 JSON」与「恢复默认」）。
- `src/scene-hook.js`：标准 `window.__scene` 与 `window.__bench` 评审与自动化测试钩子。

## 4. 评审机位清单

- `overview`：`pos: [34, 15.5, 38]`, `target: [-14, 2.2, -12]`, `fov: 48`（3/4 俯角总览，同框呈现科考船、浮标群、灯塔礁岛与远洋天际线）
- `closeup`：`pos: [13.5, 4.3, 12.0]`, `target: [3.5, 1.6, 2.5]`, `fov: 38`（科考船与近景波面材质、泡沫、次表面散射特写）
- `low`：`pos: [19.5, 2.3, 21.5]`, `target: [-24, 4.5, -20]`, `fov: 52`（贴海低机位，检验波峰轮廓、浮体吃水线与礁岛接地）
- `island`：`pos: [-18, 11.5, -6]`, `target: [-54, 14.0, -45]`, `fov: 44`（灯塔礁岛、栈桥码头与环岛拍岸浪近景）

## 5. 有意为之清单（Critic 豁免项）

1. **海面动态浮体（科考船 `R/V Argon`、航道浮标、遥测浮标、木箱、救生圈、浮筒、探测球）**：它们漂浮在实时起伏的动态海浪表面（部分浸入水中以产生真实阿基米德排水量），并非放置在静态陆地上的建筑，因此不标记 `userData.grounded`，而由 `window.__bench.getState().floaters` 验证吃水合理性。
2. **灯塔礁岛上的静态建筑与码头道具**：全部标记 `userData.grounded = true`，相对于礁岛地面与栈桥甲板（`userData.ground = true`）严格零悬空落地。
3. **不透明海面网格**：采用基于物理反射与次表面散射的不透明海面着色，浸入水线以下的船底与浮体下半部被海面自然遮挡。
