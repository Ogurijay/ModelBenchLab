# 改动记录（CHANGELOG）

## 2026-11-30

- 按用户要求同步并合并主线，将独立调试和预览端口由 `3075` 调整为 `3080`，避免与本机已有项目重叠；保留历史端口记录，门户路径不变。

## 2026-11-19

- **v6 写实克制精修：根治斜视深度误判假浪花、去 Worley 蜘蛛网、净化纯 FFT 流体法线与收敛水下特效**：
  - **原因**：响应用户反馈“效果有点夸张、不太真实，最主要是浪花太假了”。
  - **根因定位与修复**：
    1. **修复浅滩整片误触发假浪花 Bug**（`src/shaders/oceanNodeMaterial.js`）：原先用 `safeGeoDepth / NdotV` 对比硬件屏幕深度 `rawViewThickness` 判定水下物体，斜视浅滩斜坡时大面积误判触发 `sin(rawViewThickness * 5.2)` 抖动假条纹；现改用真实视线仰角 `V.y` 校准水体光程，并将礁石/船体接触泡沫改为基于真实几何位置的精确解析环沫，彻底消灭误判假浪花。
    2. **弃用 Worley 几何蜂窝蜘蛛网泡沫**（`src/textures/proceduralTextures.js`、`src/shaders/oceanNodeMaterial.js`、`src/shaders/desertNodeMaterial.js`）：改用多八度 Curl-warped 粉状湍流 FBM + 细腻有机微孔 + 柔和拉丝消散气雾，取消生硬二值切边，使 95%+ 海面保持纯净深邃大西洋质感，岸线、浅滩局部破浪与深海白帽均克制柔和羽化。
    3. **净化海面法线与真实大洋色板**（`src/shaders/oceanNodeMaterial.js`）：移除海面近景错误借用的沙纹贴图微法线，100% 回归纯净 3-Cascade JONSWAP FFT 流体法线 + 2D 波动方程坡度；浅滩水色去荧光绿改为自然青瓷玉色，取消屏幕折射夸张 RGB 色散，收敛逆光 SSS。
    4. **全局去夸张化**（`src/shaders/desertNodeMaterial.js`、`src/scene/createProps.js`、`src/ocean/splashParticles.js`、`src/ocean/waveSim2D.js`、`src/main.js`）：水下焦散去掉彩虹色散并将强度收敛至自然柔和水平（`0.26`）；HDR Bloom 阈值提高至 `1.85`、强度降至 `0.08` 保持镜头锐利；点击海面的水波高度、冲击泡沫与 3D 飞溅水珠收敛至自然物理尺度。
- **v5 真实双层物理浪花重构 + 实时 GPU 2D 浅水物理波动方程交互测试系统**：
  - **原因**：响应用户实机反馈“浪花状态看起来很假”以及“希望点击海面可模拟实时水面波动以测试实时水计算”。
  - **改动明细**：
    1. **浪花彻底物理重构**（`src/textures/proceduralTextures.js`、`src/shaders/oceanNodeMaterial.js`、`src/shaders/desertNodeMaterial.js`）：
       - 重写 512×512 泡沫图集：以细密流体湍流翻卷泡沫（R）、沿流向拉伸的极细中空丝绸泡网（G）、亚厘米高频微泡沫颗粒（B）和泡沫立体微高度（A）替代原先偏大的均匀 Worley 蜂窝网格；
       - 引入**双相位流向平流（Dual-Phase Flow Advection）**，消除静态贴图匀速滑行感；
       - 改用**双层真实泡沫物理合成**：底层水下充气海沫奶绿微泡团（局部遮蔽透射）+ 顶层亚厘米脆利撕裂边缘哑光白沫（带光照偏移立体凹凸阴影，并在厚泡沫处物理抑制水的镜面高光与天空镜像反射）；
       - 将碎浪带改造为带自然断裂调制（`breakMask`）的断续翻卷浪头与拉伸纤维丝尾，岸边冲刷改为极细断续白唇，大幅克制深海白帽阈值。
    2. **实时 GPU 2D 浅水物理波动方程求解器**（`src/ocean/waveSim2D.js`、`src/ocean/splashParticles.js`、`src/scene/createOcean.js`、`src/main.js`）：
       - 新增 WebGPU Compute `256×256`（WebGL2 自动兼容 `128×128`）9 点各向同性拉普拉斯 2D 波动方程求解器，融合真实浅滩水深波速 $c(h)$、海岸与砂岩礁石/古船硬反射边界、外围海绵吸收层及 64×64 CPU 浮体同步镜像；
       - 交互水波高度与解析坡度全链路接入海面顶点位移、片元法线（真实折射扭曲与太阳波光环）、冲击泡沫环、3D 重力抛射水花粒子、浮标/木箱物理推动与 Web Audio 落水噗通声；
       - 交互与测试面板升级：默认左键轻点海面直接激波（不冲突左键旋转视角），支持 `Alt + 拖动` / 「划水造浪」画 V 形尾波、「波场热力图（快捷键 `V`）」直观检验传播/干涉/礁石反射、「雨滴干涉测试」、冲击力度与阻尼调节及一键清空波场；投放浮体入水亦自动激起物理水波。
- **v4 次世代 WebGPU + TSL + 3-Cascade JONSWAP FFT 全面写实升级**：
  - **原因**：响应用户“往足够真实的角度来做，也允许用 WebGPU 升级”的需求，将渲染引擎与流体光学架构整体跃升至次世代照片级方案。
  - **改动明细**：
    1. **渲染架构**：迁移至 `three/webgpu` `WebGPURenderer` + `three/tsl` 节点着色器体系，内置 `RenderPipeline` + Selective HDR `bloom` 电影级后处理与 `scene.fogNode` 全场景统一线性大气透视，支持原生 WebGPU 优先并自动兼容 WebGL 2 回退；HUD 实时显示后端徽章与 FFT 波数规模。
    2. **海洋流体**：新增 `src/ocean/spectralFFT.js`，实现 3 级层叠 JONSWAP 海洋频谱 Stockham Radix-2 2D IFFT（WebGPU Compute 下 49,152 波零拷贝输出带硬件 Mipmap 的 `RGBA16F StorageTexture`，WebGL2 自动回退 12,288 波 JS IFFT），并同步供多点浮力系统采样。
    3. **真实水下折射与轮廓泡沫**：新增 `src/shaders/oceanNodeMaterial.js`，利用 `viewportDepthTexture` + `viewportSharedTexture` 实现硬件精度实景屏幕空间 Snell 色散折射与防穿帮保护，并基于硬件深度自动生成贴合砂岩、古木船、木桩真实几何轮廓的激浪接触泡沫。
    4. **程序化 PBR 纹理与水下焦散**：新增 `src/textures/proceduralTextures.js`（5 套 512×512 无缝 Mipmap 纹理：4 通道多孔泡沫、高频光学焦散、Y 型分叉沙漠风纹、层理风化砂岩、盐蚀老木板），升级 `src/shaders/desertNodeMaterial.js` 与 `src/scene/createProps.js`，实现水下双层色散焦散直接投射至海底金沙与浸水礁石、潮汐湿岩光泽、190 颗潮间带湿润海蚀鹅卵石及 WebGPU 原生 `SpriteNodeMaterial` 吹沙海雾广告牌；移除旧版 GLSL 着色器文件。
    5. **天穹与云层**：新增 `src/shaders/skyNodeMaterial.js`，引入 Ozone 臭氧吸收与双高度视差体积感积云（Beer-Powder 透射 + Henyey-Greenstein 太阳银边）。
- **v1~v3 初始构建与 WebGL2 三轮精修**：完成 `gemini4neon-ocean-desert-shoal` 首版实现、登记（端口 `3075`）、礁石无缝重构、黄金三分构图、多孔泡沫/风纹精修与 60 FPS / 0 ConsoleErrors 浏览器实机验收。
