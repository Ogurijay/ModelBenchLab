# Changelog — gemini4argon-ocean-realistic

## 2026-10-29 — 首版实现与门户接入

- **原因**：按用户指令与项目规则，基于 Gemini 4 Argon 开发 `ocean` 任务 `realistic` 变体的 3D 海面模拟并接入 ModelBenchLab。
- **内容**：
  - 新建 `gemini4argon-ocean-realistic` 子项目（登记端口 `3074`，Three.js `0.186.1`，Vite `8`）；
  - 实现 WebGL2 三级 Cascade Stockham FFT 海面（`420 m / 88 m / 19 m`）、JONSWAP 风浪谱 + 涌浪谱、雅可比泡沫乒乓累积与 CPU $64\times 64$ 低频同步逆 FFT 浮力场；
  - 实现瑞利/米氏大气散射天穹、多层自阴影程序积云与实时 `CubeCamera` / `PMREMGenerator` 环境反射；
  - 构建远洋科考船 `R/V Argon`、红绿航道浮标、`ARGON-01` 波浪遥测浮标（含 HUD 实时波面位移 $\eta(t)$ 示波器）、西北岬角灯塔礁岛（玄武岩地形、栈桥码头、旋转光束灯塔、守塔石屋、气象站）及四类可投放/可拖拽浮体；
  - 提供默认「信风正午」在内的五档海况平滑切换、四种观察视角与 `lil-gui` 调参面板，接入 `window.__scene` 与 `window.__bench` 评审钩子；
  - 同步更新根 `package.json`、`benchmark/registry.json` 与 `package-lock.json`，通过单元测试、生产构建与仓库结构检查。
