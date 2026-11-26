# 沙海潮生 · NAMIB SHOAL（WebGPU 3-Cascade FFT 写实海面与沙漠浅滩模拟）

基于 **Three.js（WebGPU + TSL，支持 WebGL 2 自动无缝回退）** 实现的次世代写实海洋与沙漠浅滩衔接场景。灵感源自纳米比亚海岸“流沙入海”地貌，通过 **WebGPU Compute 3 级层叠 JONSWAP 海洋频谱 2D IFFT**、**硬件深度实景屏幕空间物理折射**、**高分辨率程序化 PBR 物理贴图**与 **Selective HDR Bloom 电影级后处理**，呈现深蓝远洋、破碎碎浪带、清澈翡翠浅滩、镜面湿沙冲刷带与连绵风成沙漠沙丘的无缝衔接。

## 启动与访问

- **统一门户预览（推荐）**：在仓库根目录运行 `npm run dev`，访问：
  `http://localhost:3000/gemini4neon-ocean-desert-shoal/`
- **独立并行调试（锁定端口 3075）**：
  - 根目录：`npm run dev:one -- gemini4neon-ocean-desert-shoal`
  - 或在项目目录：`npm run dev`（锁定 `vite --port 3075 --strictPort`，访问 `http://localhost:3075/`）
- **生产构建与预览**：在项目目录执行 `npm run build` / `npm run preview`（端口 `3075`）。
- **构建与临时产物位置**：生产构建输出至本项目 `dist/`；截图、评测与调试临时产物放在仓库根 `tmp/` 或外部指定暂存目录，不混入源码目录。

## 核心技术亮点（WebGPU / TSL 升级版）

1. **WebGPU Compute 3 级层叠 JONSWAP 海洋频谱 2D IFFT**（`src/ocean/spectralFFT.js`）：
   - 严格波数带通切分的 3 级物理频谱：Cascade 0 宏涌浪（168m）、Cascade 1 中尺度风浪与 Choppy 碎浪（42m）、Cascade 2 高频毛细鱼鳞波（9.5m）。
   - WebGPU 后端运行全 GPU Stockham Radix-2 2D IFFT（`3 × 128² = 49,152` 色散波，双实场复数打包，零 CPU 拷贝，输出带硬件三线性 Mipmap 的 `RGBA16F StorageTexture`）；WebGL 2 回退环境自动切换同源 JS 2D IFFT（`3 × 64² = 12,288` 色散波），共用同一套 TSL 材质。
   - CPU 侧同步维护轻量级 Cascade 0 高度场，供多点浮力与相机防穿海精确采样。
2. **硬件深度实景屏幕空间折射与立体多孔泡沫**（`src/shaders/oceanNodeMaterial.js`）：
   - 基于 TSL `viewportDepthTexture` + `viewportSharedTexture` 读取真实场景硬件水深与折射画面（带微妙 RGB 光学色散与水上物体防穿帮保护），让水下金沙焦散、风化砂岩水下基座、古木渔船水下船板、旧木桩桩身均呈现真实液态弯曲折射与 Beer-Lambert 指数光谱吸收。
   - 基于硬件水深自动生成严丝合缝包裹真实几何轮廓的**物体接触泡沫**，结合 512×512 4 通道多孔蜂窝泡沫图集与微高度阴影，同步呈现海岸蕾丝沫、浅滩破碎拍岸浪与 FFT 雅可比折叠深海白帽浪。
3. **高分辨率无缝程序化 PBR 物理纹理工坊**（`src/textures/proceduralTextures.js`）：
   - 内存零外部依赖极速烘焙 5 套 512×512 无缝 Mipmap 纹理：多孔海洋泡沫图集、高频光学焦散、自然 Y 型分叉风成沙纹法线图、水平沉积层理风化砂岩、海盐开裂风化老木板。
4. **沙漠浅滩动态镜面湿沙与水下双层色散焦散**（`src/shaders/desertNodeMaterial.js`）：
   - 基于 `MeshStandardNodeMaterial`，保留 `PCFSoftShadowMap` 软阴影、动态 PMREM 环境反射与 `scene.fogNode` 统一线性物理大气透视。
   - 与海浪冲刷 Swash 实时同步的镜面湿沙带（粗糙度由干沙 `0.88` 骤降至 `0.048`）、干沙石英 HDR 微闪星点，并将双层相移 RGB 色散焦散直接投射在水下金沙浅滩与浸水砂岩礁石上。
5. **物理大气天穹、体积感多层积云与 Selective HDR Bloom**（`src/shaders/skyNodeMaterial.js`、`src/main.js`）：
   - Rayleigh + Ozone + 收窄型 Mie 散射天穹、双高度视差体积感积云（Beer-Powder 透射 + Henyey-Greenstein 银边）与丝状卷云。
   - `RenderPipeline` + `pass(scene, camera)` + Selective HDR `bloom`（仅太阳日冕、碎金波光、石英晶闪与航标灯柔和泛光）。
   - 海岸道具升级：潮汐湿岩层理砂岩、盐蚀古木渔船、旧木桩、190 颗潮间带湿润海蚀鹅卵石、TSL 风摆耐盐灌草、盘旋海鸥、WebGPU 原生 `SpriteNodeMaterial` 广告牌流沙与海雾粒子、多点浮力搁浅及 Web Audio 程序化海浪声景。

## 交互操作

- **轨道观察**：左键旋转、右键平移、滚轮缩放（自动防穿海面与防穿沙丘保护）。
- **摄影机位**：底部切换栏或快捷键 `1` ~ `6`（黄金沙湾 / 浅滩冲刷 / 沙丘之巅 / 航拍浅洲 / 远洋涌浪 / 古船滩头）。
- **点击激波（实时 2D PDE 水计算）**：左键轻点海面任意位置即可在 GPU 256×256 浅水物理波动方程中激起真实物理水波（支持浅水减速、礁石/古船反射、多波叠加干涉、3D 飞溅水花、浮体受浪推动及落水音效）。
- **划水造浪与测试工具**：按住 `Alt + 拖动海面` 或开启右侧「划水造浪」连续绘制 V 形尾波；按 `V` 或点击「波场热力」直观查看实时 2D 波动方程等高线干涉；支持「雨滴干涉」测试与一键清空波场。
- **投放浮体**：点击面板「投放漂浮物」或 `Shift + 左键点击海面`（入水瞬间自动激起物理扩散水波与水花）。
- **快捷键**：`H` 隐藏/恢复纯净视图，`M` 开关风浪环境音，`Space` 暂停/继续时间。
