# BAGSMART × OBSIDIAN ATELIER — 3D 旗舰独立站

复刻 `bricelab.dev` 的暗调建筑中庭实时 3D 交互美学，并深度融合 **BAGSMART** 真实四大明星系列产品线（**BLAST / CRUSH / REIKI / SOUND & TRINI**），打造具备 **28,000 粒子 GPU 包袋变形（Morphing）↔ 实体 PBR 质感扫描凝结（Materialize）**、官方实时换色、双栏旗舰详情页与 `/atelier` LiDAR 点云架构视角的品牌独立站。

## 核心亮点

1. **Preloader 蓄力入场**：暗黑视口四角锚点框、5×5 像素矩阵、字符乱码解码（`data-decode`）与长按蓄力环（支持双击/Enter 快捷进入），镜头推进穿入中庭。
2. **Obsidian Atelier 暗调轻奢中庭**：程序化微水泥 PBR 柱廊、高窗斜射冷蓝体积光柱、柱脚暖琥珀地灯、实时同心涟漪黑镜水池与薄雾、悬吊穿孔 LED 点阵顶箱、左侧 Blender 精模圆柏雕塑树。
3. **28,000 粒子 Morphing ↔ 实体 PBR 扫描凝结**：
   - 基于 Blender 5.1.2 真实包袋表面同源采样的 `.points.bin`（与 `.glb` 亚毫米对齐），切换 4 大系列时执行 Curl-Noise 螺旋变形；
   - 鼠标移动驱动镜头视差与 3D 射线粒子湍流排斥；
   - 支持 **01 PARTICLE / 02 HYBRID / 03 SOLID 3D** 三态平滑切换（`Space` 快捷键或按钮触发），通过垂直扫描光波实现从全息点云到真实 PBR 实体包袋（含波浪绗缝、金属 O 环、撞色拼接）的无缝凝结，实体态支持拖拽 360° 赏析与官方多色实时换色。
4. **零抖动 3D 锚点 45° 折线 HUD & 电商闭环**：每帧投影包袋 3D 锚点驱动 45° 折线卡片，完整接入旗舰详情双栏画廊（Codex `image_gen` 暗调棚拍大片 + 原厂隔层结构图 + 灯箱缩放 + 实时换色联动 3D）及暗调侧滑购物车抽屉。
5. **LiDAR 点云 + CAD 线框双模态（`/atelier`）**：切换至 `ATELIER` 时，写实中庭瞬间解构为 LiDAR 扫描点云与 CAD 建筑线框，右侧页面滚动联动 3D 镜头俯仰推进。

## 启动与预览

- **统一门户单端口预览（推荐）**：在仓库根目录运行 `npm run dev`，访问 `http://localhost:3000/gemini4neon-bagsmart-atrium/`
- **独立并行调试端口（3076）**：
  - 根目录：`npm run dev:one -- gemini4neon-bagsmart-atrium`
  - 或本项目目录：`npm run dev`（锁定端口 `3076`，`strictPort: true`）
- **生产构建**：`npm run build`，预览：`npm run preview`（端口 `3076`）
- **临时产物位置**：探查脚本、预览图与中间日志均存放在 `E:\AgentScratch\antigravity\20261120-bagsmart-atrium\`，不污染仓库目录。
