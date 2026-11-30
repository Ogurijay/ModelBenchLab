# 交接记录（HANDOVER）

> 2026-11-30 同步说明：独立调试与预览端口改为 `3080`，保留本机已有项目端口；本轮不改场景逻辑或渲染依赖。

## 当前状态

- **状态**：已完成次世代 **WebGPU + TSL + 3-Cascade JONSWAP FFT + 实景屏幕空间折射 + 双层物理浪花重构 + 实时 GPU 256×256 2D 浅水物理波动方程（点击激波 / 划水造浪 / 热力可视化 / 3D 水花飞溅）** 升级；已完成 Node 侧全 TSL 节点图构建、80 帧 PDE 数值稳定性校验及 `vite build` 生产构建校验。
- **登记信息**：
  - 目录：`gemini4neon-ocean-desert-shoal`
  - 独立调试端口：`3080`（`strictPort: true`）
  - 统一预览入口：`http://localhost:3000/gemini4neon-ocean-desert-shoal/`
  - 渲染后端：`WebGPU` 优先（49,152 波 GPU Compute FFT），自动透明回退 `WebGL 2`（12,288 波 JS FFT）
  - 归属任务：`mission = ocean`，`variant = desert-shoal`，`task_id = code3d-ocean-001`（v1）
- **校验区分说明（2026-11-19）**：
  - **历史 WebGL2 首版运行验收（v3）**：已完成 1440×900 浏览器实机验收（0 ConsoleErrors、稳态 60 FPS、交互与多机位/天时验证通过）。
  - **本轮 WebGPU 升级版（v4）静态与构建核验**：
    - `spectralFFT.js` 3 级 JONSWAP 频谱幅值校验通过（Cascade 0/1/2 总 `Hs ≈ 1.08m`，斜率与雅可比折叠处于物理合理区间）；
    - Node 侧全部 TSL 材质与 49,152 波 WebGPU Compute 节点图实例化零报错；
    - `npm --workspace=gemini4neon-ocean-desert-shoal run build` 构建成功；
  - **待补**：本轮 WebGPU 升级版在浏览器子代理实机截屏验收时因模型服务端返回 `503 No capacity` 中断，新版 WGSL 实机渲染画质与 FPS 待用户在 `http://localhost:3080/` 刷新查看或后续恢复浏览器验收后补记。

## 技术方案

- **核心渲染管线**：`three/webgpu` `WebGPURenderer` + `RenderPipeline` + `pass(scene, camera)` + Selective HDR `bloom(0.22, 0.46, 1.18)` + `ACESFilmicToneMapping` + `scene.fogNode` 全局线性物理大气透视。
- **模块清单**：
  - `src/ocean/spectralFFT.js`：3 级层叠 JONSWAP 频谱（168m / 42m / 9.5m），WebGPU 下运行 Stockham Radix-2 2D IFFT Compute Pipeline 输出 `RGBA16F StorageTexture`（带自动硬件 Mipmap），WebGL2 自动回退 JS Stockham 2D IFFT。
  - `src/textures/proceduralTextures.js`：512×512 无缝多孔泡沫、光学焦散、Y 型分叉沙漠风纹、沉积层理砂岩、盐蚀老木板程序化 PBR 纹理包。
  - `src/math/terrain.js` & `src/math/terrainTSL.js`：CPU 与 TSL 100% 同源解析弯曲沙湾、水下浅洲、海滩弧扇、风成沙丘与 Swash 冲刷水舌。
  - `src/shaders/oceanNodeMaterial.js`：TSL 物理海面（3-Cascade FFT 位移与硬件 Mipmap 法线、`viewportDepthTexture` + `viewportSharedTexture` RGB 色散实景折射、Beer-Lambert 光谱吸收、逆光 SSS、硬件深度轮廓接触泡沫与 4 通道立体泡沫）。
  - `src/shaders/desertNodeMaterial.js`：`MeshStandardNodeMaterial` 沙漠浅滩（Y 型分叉风纹法线图、同步镜面湿沙、石英微闪、水下双层色散焦散直接投射）。
  - `src/shaders/skyNodeMaterial.js` & `src/scene/createSky.js`：Rayleigh + Ozone + Mie 大气与双高度层体积感积云/卷云、PMREM 动态环境反射。
  - `src/scene/createProps.js` & `src/scene/buoyancy.js`：实时潮汐湿岩+水下焦散层理砂岩、盐蚀古木渔船、旧木桩、190 颗潮间带湿润鹅卵石、TSL 风摆沙漠灌草、海鸥、`SpriteNodeMaterial` 吹沙海雾广告牌及 FFT 同步多点浮力系统。

## 已知问题与风险提示

- 浏览器端首次运行 WebGPU Compute 3-Cascade FFT 及 `viewportSharedTexture` 实景折射仍需经真实浏览器（含 Chrome/Edge WebGPU 硬件后端与 WebGL2 回退）现场目视复核，重点观察 WGSL 编译日志、`viewportSharedTexture` 浅滩折射边缘过渡、以及 Selective HDR Bloom 强度。
- 根目录 `npm run sync:check` 报告的 17 处历史遗留目录/别名漂移与本项目无关。

## 下一步

1. 在 `http://localhost:3080/` 完成 WebGPU 升级版实机视觉复核，按真机观感微调 FFT 波浪陡度、实景折射偏移强度、Bloom 阈值与水下焦散亮度。
2. 如需纳入统一门户（`:3000`），启动或重启根目录 `npm run dev` 后即可经 `http://localhost:3000/gemini4neon-ocean-desert-shoal/` 访问。
