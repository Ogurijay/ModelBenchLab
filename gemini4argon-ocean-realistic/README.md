<!-- modelbenchlab-access -->
统一预览（仓库根目录）：复用已有 3000 服务；未启动时执行 `npm run dev`，访问 http://localhost:3000/gemini4argon-ocean-realistic/ 。
并行开发（仓库根目录）：`npm run dev:one -- gemini4argon-ocean-realistic`，访问 http://localhost:3074/ 。项目 root 和依赖缓存独立，登记端口占用时先核对进程归属，不自动换号或结束其他会话的服务。
本项目的 `npm run preview` 在构建后使用同一登记端口 3074；先停止自己启动的独立开发服务再切换，端口占用时不会自动换号。
需要安装依赖时，在仓库根目录统一串行执行；不要在多个子项目中同时安装。截图、测试报告及生成中间产物写入项目 `tmp/`，构建产物使用 `dist/` 或 `build/`；保留正常热更新。
完整约定见 [公共规则 §4.1](../RULES.md#41-并行开发与刷新隔离)。下文子目录启动说明仅用于独立调试。
<!-- /modelbenchlab-access -->

# 苍澜 · 谱海面与灯塔科考站（Gemini 4 Argon）

ModelBenchLab 海洋模拟（`code3d-ocean-001` v1，mission `ocean`，variant `realistic`）的 Gemini 4 Argon 实现，题面见 [`benchmark/tasks/code-to-3d/ocean.md`](../benchmark/tasks/code-to-3d/ocean.md)。

## 核心特性

- **三级 Cascade GPU Stockham FFT 海面**：
  - 三个波数区间首尾相接、互不重叠的频谱域（`420 m` 远洋长涌与主风浪、`88 m` 中尺度碎浪、`19 m` 高频毛细闪光波），每级每帧在 WebGL2 `RGBA16F` 双路 MRT 上完成时间演化、$\log_2 N$ 水平与垂直 Stockham 蝶形逆变换、导数与泡沫合成。
  - **JONSWAP 风浪谱 + 独立定向涌浪谱**：Hasselmann 风区受限谱形与余弦幂次方向扩展，色散角频率 $\omega$ 量化至 $2\pi / 600\text{ s}$ 的整数倍，长时间运行相位零漂移。
- **多源白沫与近岸浅滩光学**：
  - GPU 乒乓累积雅可比行列式 $J$ 破碎浪冠白沫，叠加程序化 Worley 多尺度气泡纹理；
  - 西北岬角灯塔礁岛浅滩触发环岸拍岸浪花与绿松石色浅水透射；
  - 远洋科考船 `R/V Argon` 船首激波与船尾 V 字形开尔文尾迹泡沫；
  - 逐像素多级导数法线、距离自适应斜率方差 GGX 太阳光路、菲涅尔动态天穹反射与浪尖祖母绿次表面散射（SSS）。
- **瑞利/米氏大气散射天穹与动态环境光**：
  - 程序化瑞利-米氏天穹、太阳圆盘与多层自阴影积云（带银边透光与随风漂移）；
  - 实时 `CubeCamera` 与 `PMREMGenerator` 同步更新海面反射与船体/浮体 PBR 环境光。
- **CPU 低频同步逆 FFT 与 120Hz 多点浮力**：
  - CPU 端从同一份 `h0` 和 `omega` 提取 $64\times 64$ 低频子集做逆 FFT 并迭代反求拉格朗日水平位移，提供与 GPU 海面同源的波高、法线与水质点速度；
  - 驱动科考船 `R/V Argon`（12 采样点）、左红右绿航道浮标、`ARGON-01` 波浪遥测浮标及四类可投放浮体（科考补给木箱、SOLAS 救生圈、密封浮筒、深海声学探测球）的阿基米德浮力、水动力阻尼与静水扶正力矩。
- **西北岬角灯塔礁岛**：
  - 玄武岩柱状节理礁盘、避风栈桥码头、白石红顶灯塔（低太阳高度角或风暴下自动增强旋转菲涅尔光束）、守塔人石屋、太阳能气象站与码头补给货箱。
- **交互、遥测示波器与 lil-gui 面板**：
  - 默认开启 **信风正午（Trade Wind Noon）**，支持 5 档海况平滑过渡、点击海面投放浮体、拖拽提举与抛掷浮体、左下角实时绘制 `ARGON-01` 浮标波面位移 $\eta(t)$ 曲线，以及完整 `lil-gui` 调参面板（含「复制设置为 JSON」与「恢复默认参数」）。

## 操作说明

| 操作 | 说明 |
|---|---|
| 鼠标左键拖拽 / 滚轮 / 右键 | 轨道旋转 / 缩放 / 平移（自动限制在波面与礁石之上） |
| 点击海面 | 在点击位置投放当前选中的浮体并激起水花 |
| 按住浮体拖拽并松手 | 提起浮体并在三维海面上方抛掷 |
| `1` – `5` | 切换五档海况（1 信风正午 / 2 静谧晨海 / 3 琥珀金潮 / 4 劲风大浪 / 5 风暴前锋） |
| `F` | 切换「跟随科考船 R/V Argon」视角 |
| `I` | 切换「西北岬角灯塔礁岛」视角 |
| `V` | 切换「科考船舰桥甲板」第一人称随船摇摆视角 |
| `C` | 清空全部投放浮体 |
| `Space` | 暂停 / 继续海洋与物理演化 |
| `H` / `Esc` | 纯净观海模式（隐藏 / 恢复全部 UI 与调参面板） |

## 坐标约定与目录结构

世界坐标约定详见 [`PLAN.md`](./PLAN.md) 与 [`src/world/coords.js`](./src/world/coords.js)：单位为米（`1 unit = 1 m`），`+Y` 竖直向上，平均海平面位于 `y = 0`，科考船位于 `(4, 0, 3)`，岬角灯塔礁岛位于 `(-58, 0, -48)`。

```text
src/
  main.js                场景装配、渲染管线、交互、实时波高示波器与 window.__scene / __bench
  presets.js             五档海况预设（默认信风正午 trade_wind_noon）
  scene-hook.js          3d-scene-builder 多机位截图、线框、UI 显隐与悬浮检测钩子
  world/
    coords.js            全模块唯一坐标常量、groundHeight(x,z)、waterDepth(x,z) 与接地对齐工具
    island.js            玄武岩灯塔礁岛、栈桥码头、白石红顶灯塔旋转光束、守塔石屋与气象站
  ocean/
    spectrum.js          确定性 PRNG、JONSWAP 风浪谱 + 涌浪谱、600s 周期色散量化与蒲福风级
    fft.js               Stockham 1D/2D 逆快速傅里叶变换
    oceanGPU.js          WebGL2 三级 Cascade Stockham FFT + 雅可比泡沫乒乓累积管线
    oceanCPU.js          CPU 64×64 低频同步逆 FFT 与拉格朗日位移迭代反求
    ocean.js             海洋模拟门面与海况频谱平滑插值过渡
    grid.js              相机跟随的连续等比渐变海面网格（扩展至 18km 地平线）
    foamTexture.js       程序化周期 Worley 多尺度气泡纹理
    waterMaterial.js     三级 Cascade 写实海面着色器（菲涅尔、GGX 光路、SSS、多源白沫）
  sky/
    sky.js               瑞利/米氏大气散射天穹、程序积云与实时 CubeCamera / PMREM 环境反射
  objects/
    floaters.js          远洋科考船 R/V Argon、红绿航标、波浪遥测浮标与四类可投放浮体建模
  physics/
    buoyancy.js          120Hz 固定子步长多点阿基米德浮力、阻尼、扶正力矩、锚链与碰撞互斥
  fx/
    particles.js         落水飞溅水花与暴风雨幕粒子系统
  ui/
    gui.js               lil-gui 美术总监与海洋物理调参面板
tests/
  ocean.test.js          频谱、FFT、CPU 周期性、多点浮力平衡与礁岛建筑零悬空接地单元测试
```

## 运行与验证

```bash
# 仓库根目录统一预览（端口 3000）
npm run dev
# 访问 http://localhost:3000/gemini4argon-ocean-realistic/

# 独立调试（端口 3074）
npm run dev:one -- gemini4argon-ocean-realistic
# 或在子目录执行 vite --host 127.0.0.1 --port 3074 --strictPort

# 单元测试与生产构建
npm test --workspace gemini4argon-ocean-realistic
npm run build --workspace gemini4argon-ocean-realistic
```
