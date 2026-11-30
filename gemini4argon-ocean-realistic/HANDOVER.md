# 交接 — 苍澜 · 谱海面与灯塔科考站 (`gemini4argon-ocean-realistic`)

## 当前状态（2026-10-29）

- **模型登记**：`Gemini 4 Argon`，目录 `gemini4argon-ocean-realistic`，调试端口 `3074`，任务 `code3d-ocean-001` v1（mission `ocean`，variant `realistic`）。
- **Three.js 基线核验**：改动前已核对本仓库 `package.json`、`package-lock.json` 与 npm 官方注册表最新稳定版，均为 **Three.js `0.186.1`**（r186），未发现可升级版本；阴影类型显式采用 r186 标准的 `THREE.PCFShadowMap`。
- **功能与架构完成情况**：
  1. WebGL2 三级 Cascade Stockham 逆 FFT 海面（`240 m / 56 m / 15 m`）与雅可比泡沫乒乓累积；
  2. CPU $64\times 64$ 低频同步逆 FFT 副本与拉格朗日水平位移迭代反求；
  3. 瑞利/米氏大气散射天穹、动态自阴影积云层、实时 `CubeCamera` 与 `PMREMGenerator` 环境光，配合 4x MSAA 半精度浮点 `EffectComposer` 后期管线；
  4. 远洋科考船 `R/V Argon`（12 点浮力）、左红右绿航道浮标、`ARGON-01` 波浪遥测浮标（驱动左下角实时波面位移 $\eta(t)$ 示波器）、四类可点击投放与拖拽抛掷的浮体（木箱/救生圈/密封浮筒/声学探测球）；
  5. 西北岬角灯塔礁岛（三平面无拉伸玄武岩陡崖与六棱柱断崖簇、石砌桥台与避风栈桥码头、白石红顶灯塔旋转光束、守塔石屋、气象站、码头货箱），静态建筑与道具全部对齐 `groundHeight(x, z)` 并通过 `checkGrounding()` 零悬空检测；
  6. 默认开启「信风正午（Trade Wind Noon）」，支持 5 档海况平滑过渡、4 种观察机位与 `lil-gui` 调参面板。
- **验证与六轮独立 Critic 评审情况**：
  - 单元测试 `npm test --workspace gemini4argon-ocean-realistic`：5/5 通过；
  - 生产构建 `npm run build --workspace gemini4argon-ocean-realistic`：通过；
  - 多机位截图与 `checkGrounding()` 悬浮检测：控制台 0 错误，页面错误 0，悬浮 0 项，1600×900 视口下 `107 Draw Calls` / `40.7 万三角面` / `132 FPS`；
  - 经 `3d-scene-builder` 六轮独立 Critic 子代理对抗式评审（`R1: 4.8` → `R2: 6.3` → `R3: 6.8` → `R4: 5.9` → `R5: 7.0` → `R6: 7.7 / 10`，无阻断项，其中技术健康 9.0、构图 8.0；未满 9.0 的原因在于纯程序化基础几何拼装在近景特写中仍具一定风格化低模感，以及不透明海面在水线交界处缺少真实水下体积折射，完整演进见 `tmp/progress/progress.html` 与 `tmp/progress/critic-log.md`）；
  - 仓库结构校验 `npm run sync:check`、`npm run benchmark:check`、`npm run policy:test`（16/16）：全部通过。
- **评测状态说明**：工程与运行自检不等同于正式盲评；关联的测试单元 `benchmark/tasks/public/code3d-ocean-001.v1.json` 仍为 `draft`，尚未生成正式 A/B 模式运行记录。

## 技术方案摘要

- **频谱同源与时间周期性**：`src/ocean/spectrum.js` 使用确定性 PRNG 生成 `h0` 与量化至 $2\pi/600\text{ s}$ 整数倍的 `omega`，GPU 与 CPU 共享同一套频谱与 Stockham 蝶形公式；海面采样统一对齐半纹素偏移 `0.5 / N`。
- **多源白沫与近岸交互**：`src/ocean/waterMaterial.js` 采用旋转无理数矩阵与域扭曲（Domain Warping）采样消除泡沫纹理平铺感，综合 GPU 雅可比乒乓泡沫、礁岛距离场拍岸碎浪环、科考船船首激波与船尾 V 字形开尔文尾迹泡沫，以及全部浮体的水线弯月面（Meniscus）泡沫环。
- **接地与防穿模**：`src/world/coords.js` 提供 `groundHeight(x, z)` 与 `placeGrounded()`，相机每帧执行 `enforceCameraSafety()`，确保始终高于当地动态波面与礁石地面之上至少 `1.15 m`。

## 已知边界

- 海面采用不透明物理反射 + 次表面散射着色器，未实现水下体积折射、水下焦散或水下潜航视角。
- 浮体之间采用水平球体互斥碰撞与多点体素浸没采样，非精确三角网格刚体碰撞求解器。
- 科考船 `R/V Argon` 由锚链系泊在主观察海域随浪摇摆，未提供螺旋桨推进航行操纵。

## 下一步

1. 待 `code3d-ocean-001` 测试单元冻结逐字输入与固定 GPU 档位协议后，按 `benchmark/methodology.md` 采集三次独立样本并归档至 `benchmark/runs/`。
2. 可选扩展：为科考船和浮体增加水下折射通道或动态局部波纹高度场交互。
