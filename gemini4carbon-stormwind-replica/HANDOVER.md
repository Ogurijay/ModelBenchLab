# 交接文档（HANDOVER）— `gemini4carbon-stormwind-replica`

## 1. 当前状态

- 已完成基于 Three.js (`0.186.1`, WebGL 2) 的 **3D 暴风城王都全景与内外可穿行展示**完整源码开发与仓库工程登记（独立端口 `3077`，统一门户路由 `/gemini4carbon-stormwind-replica/`）。
- 全场景 100% 程序化构建，无任何外部模型、贴图或音频二进制依赖，UI 全中文。

## 2. 技术架构与工程方案

- **目录与模块划分**：
  - `src/core/prng.js`：Mulberry32 确定性随机数与子流派生（`fork`），保证同种子重建完全一致的城市建筑与室内摆设。
  - `src/core/textures.js`：Canvas 2D 程序化合成花岗岩条石、半木灰泥、石板瓦片、橡木板、鹅卵石、纹脉大理石、暴风城金色雄狮战旗与大教堂玫瑰彩窗贴图（含凹凸贴图与 PMREM 环境反射贴图）。
  - `src/core/batcher.js`：按 `160m` 空间网格与材质键自动分桶合并静态三角面，自动计算世界尺度 UV，并将全城屋顶分离至 `roofGroup` 以支持零开销一键掀顶剖视。
  - `src/core/physics.js`：统一 `10m` 空间哈希网格，支持任意旋转有向包围盒（OBB）水平滑行推离、平面/斜坡/抛物线拱桥多层承载面自动抬腿（`0.56m`）、头顶楼板防穿模、运河浮力游泳与世界边界安全兜底。
  - `src/world/hollowBuilding.js`：`decomposeWallSegments()` 对门窗几何洞口进行精确矩形分解，同一份实心子块数据同时驱动墙体网格与物理碰撞盒；`decomposeSlabWithCutout()` 为 42 栋双层建筑切出真实二层楼梯井洞口，确保可顺畅走上二楼。
  - `src/world/landmarks.js`、`fortifications.js`、`terrainAndWater.js`、`propsAndLife.js`：构建圣光大教堂中殿、暴风要塞王座厅、法师区巫师圣所、矮人区大熔炉与矿道地铁、暴风城港口双三桅战舰与灯塔、雄狮之眠、英雄谷 6 尊巨像、可登城马道与 `InstancedMesh` 巡逻卫兵/市民。
  - `src/systems/atmosphere.js`：瑞利/米氏流云星空天穹着色器、24 小时昼夜循环与固定预分配 14 盏 `PointLight` 动态光源池（常驻 `visible=true` 杜绝 WebGL 着色器重编译卡顿，室内自动加权补光）。

## 3. 验收与运行核验记录（本地工程与实机运行核验）

- **独立端口（`http://localhost:3077/`）与统一门户路由（`http://localhost:3000/gemini4carbon-stormwind-replica/`）双通道核验通过**：
  - 自动化浏览器环境：Playwright + Google Chrome WebGL 2，分辨率 `1920×1080`（核验脚本与 8 张实机截图留存于 `tmp/gemini4carbon-stormwind-replica/`）。
  - **错误与网络核验**：`consoleErrors = []`、`pageErrors = []`（含内联 SVG 纹章图标，零 404 与零着色器警告）。
  - **性能遥测实测**：全场景稳定 **154–165 FPS（帧耗时 `6.06–6.51 ms`）**，各街区与俯瞰视角 `DrawCalls: 138–306`（含 2048 软阴影通道），实时三角面 `176,240–362,350`，常驻动态点光源池 `7–14` 盏。
  - **物理穿行与空心建筑实测**：
    - `walkThroughMainGate: true`：从英雄谷经正门顺畅步入贸易区中心广场（`z = 131.41`）；
    - `hollowDoorPassThrough: true`：从正午街道沿敞开门洞步入空心建筑 `狮王之傲旅店 · 一层`（`x = -26.31, z = 121`），白昼室内照明通透明亮；
    - `solidWallBlocking: true`：实心外墙对水平冲刺形成严密阻挡（阻停于 `x = -21.54`），无穿墙；
    - `climbStairsTo2F: true`：沿室内实木楼梯穿过二层楼梯井洞口顺畅登上 `狮王之傲旅店 · 二层`（`y = 4.14m`）；
    - `climbCityWallRampart: true`：沿城内登城大石阶走上 `y = 9.48m` 环城城墙马道；
    - `cathedralNave` / `keepThroneRoom`：圣光大教堂神圣中殿（`y = 3.72m`）与暴风要塞至高王雄狮王座厅（`y = 5.36m`）室内状态、陈设与采光全部正常；
    - `deterministicSeedRebuild: true`：切换随机种子再切回 `20261111` 重建完全一致且无残留网格泄漏。
- **仓库规范校验**：`npm --workspace gemini4carbon-stormwind-replica run build` 构建通过，`npm run sync:check` 与 `npm run policy:test` 全部通过。
- *说明：以上记录为本地工程结构与浏览器运行时验收证据，不等同于正式冻结题库下的盲评归档分数。*

## 4. 已知问题与边界

- 为严格遵守零外部二进制资产与高帧率预算，英雄谷雕像、卫兵市民与狮鹫采用风格化几何组合建模，非高精度雕刻骨骼网格。
- 正式基准评测单元 `code3d-stormwind-001` 当前在仓库内处于 `draft` 状态，结构与本地运行核验不替代正式归档盲评。

## 5. 下一步建议

- 可进一步扩展矿道地铁车厢内部穿梭支线或运河游船乘坐视角。
- 若后续开展正式 A 模式评测，按 `benchmark/methodology.md` 归档固定运镜采样记录。
