# 改动记录（CHANGELOG）— `gemini4carbon-stormwind-replica`

## 2026-11-11

- **新增项目 `gemini4carbon-stormwind-replica`（端口 `3077`）**：
  - **原因**：响应用户请求“基于ThreeJS，实现3D暴风城展示”，在 ModelBenchLab `stormwind`（`code3d-stormwind-001`）任务下构建 Gemini 4 Carbon 的全程序化 3D 暴风城王都全景与内外可穿行实现。
  - **内容**：
    - 实现九大标志性街区、环城可登城马道城墙、十字下沉式运河与 11 座石拱桥、英雄谷大桥与 6 尊远征军英雄巨像；
    - 实现 54 栋门窗几何切洞且碰撞同源的真空心普通建筑（含 42 栋可上二楼的双层楼梯井建筑、九大室内业态）及圣光大教堂中殿、暴风要塞王座厅、巫师圣所等可步入地标，外加港口两艘可登船三桅战舰；
    - 实现第一人称漫游、狮鹫飞行、全景俯瞰、航拍巡游、一键掀顶剖视、完整昼夜循环、14 盏零重编译动态光源池、雷达小地图传送及确定性种子重建；
    - 完成都铎半木斜撑立面、花箱细节、多部件盔甲卫兵 `InstancedMesh`、自然岩壁群山、`160m` 空间合批优化与水体着色器修正；
    - 通过 Playwright `1920×1080` WebGL 2 独立端口（`:3077`）与统一门户（`:3000/gemini4carbon-stormwind-replica/`）实机核验（154–165 FPS、零控制台报错、门洞穿行/二楼楼梯/城墙马道全通过），同步登记根 `package.json` workspaces、`benchmark/registry.json` 与 `package-lock.json`。
