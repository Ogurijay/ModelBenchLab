# 参考资料与物理规范 — gemini4argon-ocean-realistic

## 1. 海洋物理与频谱合成参考

1. **Tessendorf (2001)**, *Simulating Ocean Water* (SIGGRAPH Course Notes):
   - 海面高度场表示为复频谱逆傅里叶变换：
     $$\eta(\mathbf{x}, t) = \sum_{\mathbf{k}} \tilde{h}(\mathbf{k}, t) e^{i \mathbf{k} \cdot \mathbf{x}}$$
   - 水平 ચો皮 (Choppiness) 位移：
     $$\mathbf{D}(\mathbf{x}, t) = \sum_{\mathbf{k}} -i \frac{\mathbf{k}}{|\mathbf{k}|} \tilde{h}(\mathbf{k}, t) e^{i \mathbf{k} \cdot \mathbf{x}}$$
   - 雅可比行列式 $J(\mathbf{x}) = (1 + \lambda \partial_x D_x)(1 + \lambda \partial_z D_z) - \lambda^2 (\partial_z D_x)^2$ 判据：$J < J_{\text{threshold}}$ 时波峰发生卷曲破碎并注入白沫（Foam）。

2. **Hasselmann et al. (1973)**, *Measurements of Wind-Wave Growth and Swell Decay during the Joint North Sea Wave Project (JONSWAP)*:
   - 频谱能量分布与风速 $U_{10}$、风区长度 $F$（Fetch）相关，峰升高因子 $\gamma \approx 3.3$，方向扩展采用 Mitsuyasu / Hasselmann $\cos^{2s}((\theta - \theta_w)/2)$ 分布。
   - 多级 Cascade 划分：
     - Cascade 0（$L_0 = 420\text{ m}$）：长重力波与涌浪主体，主宰船体升沉与远景大尺度起伏；
     - Cascade 1（$L_1 = 88\text{ m}$）：中等尺度风浪，提供中景波面破碎与斜率变化；
     - Cascade 2（$L_2 = 19\text{ m}$）：短重力-毛细波细节，提供近景高频闪光法线与细碎浪花。

3. **Hillaire (2020)** & **Bruneton & Neyret (2008)**, *Precomputed Atmospheric Scattering / Real-Time Sky-View Rendering*:
   - 瑞利散射（Rayleigh，波长依赖 $\lambda^{-4}$，塑造正午深邃钴蓝天顶与日落琥珀霞光）+ 米氏气溶胶散射（Mie，Henyey-Greenstein 相函数 $g \approx 0.8$，塑造太阳晕环与海面光路）+ 臭氧层吸收（Chappuis 带，增强晨昏天顶青蓝色调）。

## 2. 视觉与场景尺度参考

- **主视觉基调（信风正午 Trade Wind Noon）**：
  - 北纬 20°–30° 副热带远洋正午至午后（太阳高度角 $42^\circ$，方位角 $148^\circ$）；
  - 深水区呈现高纯度钴蓝（`#031b33`），浪尖受阳光斜射与背光透射呈现祖母绿/青碧色次表面散射（`#0ea5a0`）；
  - 浪冠白沫具有多尺度气泡肌理，海面随距离延伸出自然的太阳高光光路（Sun Glitter Road）。
- **远洋科考船（R/V Argon）**：
  - 船长 $16.8\text{ m}$，船宽 $5.2\text{ m}$，吃水 $1.45\text{ m}$，干舷 $1.65\text{ m}$，桅杆顶高 $9.6\text{ m}$；
  - 橙白科考涂装，前倾破浪首柱、舰桥驾驶室、后甲板橙色 A 字科考吊架、救生筏舱、左红右绿航行灯与旋转雷达。
- **灯塔礁岛（Headland Reef & Lighthouse）**：
  - 位于主观察区西北侧 $(x = -58\text{ m}, z = -48\text{ m})$，玄武岩礁盘半径 $26\text{ m}$，主峰高程 $+14.2\text{ m}$；
  - 岛顶圆柱形白石红顶灯塔（底座 $+13.8\text{ m}$，塔高 $18.5\text{ m}$，灯笼顶标高 $+32.3\text{ m}$），配守塔石屋、太阳能气象站及东南侧避风栈桥码头。
