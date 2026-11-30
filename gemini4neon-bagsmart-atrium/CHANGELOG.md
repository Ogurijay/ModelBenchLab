# CHANGELOG — gemini4neon-bagsmart-atrium

## 2026-11-30

- 按用户要求同步并合并主线，将独立调试和预览端口由 `3076` 调整为 `3081`，避免与本机已有项目重叠；保留历史端口记录，门户路径不变。

## 2026-11-20
- **初始化项目**：创建 `gemini4neon-bagsmart-atrium`（登记端口 `3076`），确立基于 Three.js 0.186.1 WebGL2 的暗调轻奢建筑中庭（Obsidian Atelier）架构。
- **Blender 5.1.2 3D 资产与点云管线**：指挥 Codex `gpt-6.2-sol xhigh` 生成并验收 4 款 BAGSMART 真实包型 GLB（BLAST / CRUSH / REIKI / SOUND & TRINI）与中庭雕塑圆柏树，导出同源 28,000 点（包袋）及 18,000 点（树）`.points.bin` 二进制点云，包围盒误差 `< 0.017`。
- **核心 3D 交互实现**：实现 28,000 粒子 Curl-Noise Morphing、3D 指针排斥湍流、垂直扫描光波凝结（`PARTICLE ↔ HYBRID ↔ SOLID 3D`）、实时官方配色 PBR 联动、3D→2D 45° 折线锚点投影与 `/atelier` LiDAR 点云/CAD 线框双模态切换。
- **UI 与电商闭环**：复刻 Bricelab 风格 Preloader 蓄力入场、12 列 HUD 极简网格、双栏产品详情页、暗调侧滑购物车抽屉、图片灯箱与 390px 移动端底栏。
- **首轮视觉 QA 精修（10 项全修复）**：
  - 下调悬吊穿孔 LED 顶箱至 `y = 2.52` 并优化主展厅机位（`baseZ = 6.95`），使 `1440×900` 桌面端完整呈现顶箱灯阵 + 包袋 + 涟漪黑水池三层构图；
  - 提升 Bloom 阈值至 `0.94`、压低扫描光带过曝、钳制织物 `roughness >= 0.82` / `envMapIntensity = 0.34` 并加入中性暖白主塑形光，彻底消除浅色面料过曝并还原 `TRINI Mocha Cocoa` 真实浓郁棕调；
  - 精准校准 4 款包袋 45° 折线 3D 锚点并推远右侧卡片至安全负空间，同时外移 `<< / >>` 箭头，杜绝遮挡包身或碰撞按钮；
  - 提升全局 HUD 层级（`z-index: 42`）并加入 PDP/ATELIER 顶部暗渐隐顶眉，解决 `[occluded]` 不可点击与滚动文字重影；
  - 修复 ATELIER 切换时彻底隐藏中央包袋、更正 `[ FIVE PILLARS ]` 标题、加深右侧背景渐隐提升 LiDAR 树冠前小字对比度；
  - 升级详情页白底拆解图为暗黑装裱画册卡片风格，并为移动端 `390×844` 底栏补充价格、官方色板圆点快切及明确的状态切换指示。
- **Bricelab 完整鼠标物理与空间渲染管线内核级重写**：
  - 全新 GPU FBO Ping-Pong 物理引擎 + 28,224 颗 3D 法线受光立体微体素（`src/scene/gpuParticles.js`）：实现方向性鼠标快扫速度冲量犁沟、弹性过冲凸起、带克制金属闪光的立体碎片飞溅尾流、慢划局部凹陷 + 青白力场微网格光晕、Hooke 弹簧阻尼回弹及 `/atelier` 重力坍缩水池粒子盘；
  - Preloader 透明 3D 点阵透视空间 + 1.65s 分阶段蓄力蓝图显影（顶盒/水池线框 + 5 条水丝 → 径向柱廊/台阶 + 18,000 点圆柏点云）→ 球面青白 HDR 物化扫描波（Emissive Materialization Wave）+ 地面主柱网激光爆闪；
  - 升级黑水池为带同心圆涟漪 UV 折射扭曲的真实 `Reflector` 平面镜面反射（真实倒映中央微体素/实体 PBR 包袋与顶部 LED 矩阵），接入 `RectAreaLightUniformsLib` 真 LTC 区域面光源、左上高窗斜射 Gobo 窗格投影、`/atelier` 反向冰蓝溶解波与树冠鼠标荧光扰动；
  - 新增电影级后处理合成 Pass（`src/scene/postFx.js`）：动态 35mm 胶片颗粒、边缘微色散、物化波冲击感与暗角。
