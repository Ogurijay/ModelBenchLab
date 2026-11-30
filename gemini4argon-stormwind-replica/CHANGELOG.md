# Changelog — gemini4argon-stormwind-replica

## 2026-11-10 — 首版实现与门户接入

- **原因**：按用户需求基于 Three.js 实现 3D 暴风城展示（`gemini4argon-stormwind-replica`），满足 `code3d-stormwind-001` 奇幻王都全景（内外可穿行）规范并接入 ModelBenchLab。
- **内容**：
  - 新建 `gemini4argon-stormwind-replica` 子项目（登记端口 `3076`，Three.js `0.186.1`，Vite `8`）；
  - 实现暴风城九大区域、环城城墙（含 14 座敞廊角楼、4 处登城石阶与可步行马道）、环城运河与 8 座石拱桥、英雄谷连拱大桥与 8 尊远征军英雄雕像、暴风城港口与 2 艘联盟三桅战舰；
  - 实现 54 栋真空心可进入普通建筑（真实几何门窗洞口、推开的木门、42 栋带二楼开井与可步行楼梯、按业态布置室内家具与 Canvas 中文店招）及 4 座大型可进入地标（圣光大教堂哥特中殿、暴风要塞王座厅、巫师圣所奥术厅、矮人大熔炉）；
  - 实现 96m 分区 × 材质静态合批、58m 室内家具距离 LOD、16 盏动态光源池、完整昼夜流转、第一人称漫游/狮鹫飞行/全景俯瞰/环城航拍巡游、一键掀顶剖视（`X`）与可点击传送的九区雷达小地图；
  - 编写 `tests/stormwind.test.js` 验证 54/54 建筑推门进屋、42/42 双层建筑上二楼及地标/城墙马道通行，同步更新 `package.json`、`benchmark/registry.json` 与 `package-lock.json`。
