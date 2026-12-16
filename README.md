# COF 单体库 · 反应台 · 稀土敏化配体 · 光谱 & CIE 工作台

一个**纯静态、零构建、支持离线 PWA** 的共价有机框架（COF）与稀土发光（Ln-COF / Ln-MOF）科研工具。

- **在线访问（GitHub Pages）**：https://harlouavicii.github.io/cof-monomer-library/
- **仓库地址**：https://github.com/Harlouavicii/cof-monomer-library

---

## 核心功能一览

### 1. COF 单体库与反应台（132 单体 · 12 种连接键）
- **三段式拆解与智能筛选**：按「锚定基团 / 连接键 / 连接度 / 目标拓扑（`hcb`、`hcb 异孔`、`sql`、`3D dia`、`3D ctn`）/ 手性」快速筛选，支持按数字片段模糊检索 CAS（内置末位 mod-10 校验提示）。
- **化学计量配平与投料估算**：放入 1–3 个单体即可自动判定连接键、拓扑网络、重复单元化学式与副产物数，支持按「目标产物 mg」或「某单体固定 mmol」双向估算天平称样量。
- **文献搭配推荐**：集成 74 组 / 150 条 2021–2026 年实证文献配对，支持一键填槽及查看全部化学可行搭档。
- **性能需求反推选材台（✦ 需求反推）**：按「环境与稳定性 / 功能与光物理 / 孔道与拓扑 / 实验可落地性」18 项需求或 5 套高频场景预设勾选目标性能，自动排查化学权衡与冲突，实时反推推荐连接键、孔壁官能团、Top 12 单体及 Top 8 可行组合并支持一键装入反应台。
- **FTIR 成键特征峰核对**：反应后自动列出 12 类连接键各自「应新生特征峰」与「应消失原料峰」波数窗，支持导入 `.txt / .csv / .dpt / .dat` 实测红外谱自动对比判读并导出 SVG。

### 2. 3D 晶体结构库 & 模拟 PXRD 对比（175 套 GPU 弛豫骨架）
- 覆盖 43 个 `pyCOFBuilder` 构筑块组合及课题定制周期骨架，全部在 Google Colab T4 GPU 上采用 **`MACE-MP-0 (medium) + D3`** 完成全晶胞弛豫，并通过 `gemmi` 与 `pymatgen` 双校验。
- 内置 `3Dmol.js v2.5.4` 离线超胞孔道预览（`1×1×1` / `2×2×1` / `2×2×3`）、模拟 Cu Kα PXRD 曲线叠加实测谱对比（支持零点微调、滚动包络去背景、低角度主峰匹配）及几何孔隙指标（`LCD / PLD / SA / VF / ρ`）。

### 3. 稀土敏化配体库（27 条 · 天线效应）
- 涵盖吡啶羧酸（含 6 个 PDA 异构体完整横评）、芳羧酸、β-二酮、N-杂环、酚/磺基芳酸与大环 6 大类。
- 所有 CAS 号（27/27）经 PubChem 校验通过，26/27 条配有 CrossRef 核验文献与 DOI，19/27 条具备文献实测 `T₁` 能级与横向能量阶梯图；界面明确并列「能隙规则推算 ΔE」与「文献实测敏化强度」，冲突时以实测为准。

### 4. 荧光光谱标峰 · 多浓度拟合 (LOD) · CIE 1931 工作台
- **单谱自动标峰**：FWHM ≥ 35 nm 自动区分 COF 骨架宽带发射与 `Eu³⁺ / Tb³⁺ / Sm³⁺ / Dy³⁺` 4f 锐峰，计算 `Eu³⁺` 不对称比 `R = I(615)/I(592)`、`Eu/Tb` 传能比与 CIE 1931 `(x, y)` 坐标。
- **多浓度定量拟合与检出限 LOD**：支持一次导入多条梯度浓度光谱或单个多列光谱矩阵，支持比率峰高、比率积分、单峰与 Stern–Volmer 四种口径，自动完成线性拟合（`R²`、`LOD = 3σ/|k|`、`LOQ = 10σ/|k|`）、导出 CSV/SVG 并一键同步全部浓度点至右侧 CIE 变色轨迹。

---

## 本地运行

纯静态网页，无需 Node 构建或打包工具；在目录内启动任意静态 HTTP 服务即可使用完整 PWA 与离线缓存：

```bash
python3 -m http.server 8821 --bind 127.0.0.1
```

随后在浏览器打开 `http://127.0.0.1:8821/`。

## 数据来源与开源致谢

### 核心开源项目与科学计算库（直接用于构建与离线计算）
- [3dmol/3Dmol.js](https://github.com/3dmol/3Dmol.js)（`v2.5.4`，BSD-3-Clause）：网页端按需懒加载的离线 3D 分子与晶体孔道渲染引擎（`3Dmol-min.js`）。
- [lipelopesoliveira/pyCOFBuilder](https://github.com/lipelopesoliveira/pyCOFBuilder)：2D/3D COF 晶体骨架自动化拼接与构建块映射（`build_cof.py`、`cif.js`）。
- [ACEsuit/mace](https://github.com/ACEsuit/mace) & [ACEsuit/mace-foundations](https://github.com/ACEsuit/mace-foundations)（`MACE-MP-0 medium`）、[pfnet-research/torch-dftd](https://github.com/pfnet-research/torch-dftd) 与 [ASE](https://gitlab.com/ase/ase)：用于 Google Colab T4 GPU 上全库 175 套 COF 周期骨架的 `MACE-MP-0 + D3` 全晶胞弛豫。
- [rdkit/rdkit](https://github.com/rdkit/rdkit)（BSD-3-Clause）：离线批量校验 SMILES / 分子式并生成深浅双主题 2D 矢量结构图（`gen_mol_svg.py` → `mol-svg.js`）。
- [materialsproject/pymatgen](https://github.com/materialsproject/pymatgen)（MIT）：用于预计算 Cu Kα 模拟 PXRD 衍射峰表（`gen_pxrd_js.py` → `pxrd.js`）及晶体结构校验。
- [project-gemmi/gemmi](https://github.com/project-gemmi/gemmi)（MPL-2.0）：用于全库 CIF 晶体文件的解析与合法性双校验。
- [scipy/scipy](https://github.com/scipy/scipy)（BSD-3-Clause）：用于周期三维格点 `cKDTree` 与球面探针采样计算理论孔隙指标（`LCD / PLD / SA / VF / ρ`）。

### 功能设计与思路参考的 GitHub 项目
- [bracerino/xrdlicious](https://github.com/bracerino/xrdlicious)：参考了 CIF 模拟 PXRD 与实测衍射谱叠图比对的交互思路。
- [khanlatif001/RareEarthsLab](https://github.com/khanlatif001/RareEarthsLab)（MIT）：参考了稀土 4f–4f 特征发射峰指认与荧光光谱分析思路。
- [tbpaolini/SpectraChroma](https://github.com/tbpaolini/SpectraChroma) & [colorjs/color-spectrum](https://github.com/colorjs/color-spectrum)：参考了发射光谱积分换算 CIE 1931 `(x, y)` 色度坐标与色度图可视化思路。
- [danieleongari/CURATED-COFs](https://github.com/danieleongari/CURATED-COFs)（MIT）& [core-cof/CoRE-COF-Database](https://github.com/core-cof/CoRE-COF-Database)（MIT）：参考了实验 COF 数据库的文献核验规范与孔隙参数口径。

### 化学数据库、标准与算力支持
- [PubChem](https://pubchem.ncbi.nlm.nih.gov/)：化合物 CAS 号、分子式、SMILES 与 InChIKey 交叉核验（[引用规范](https://pubchem.ncbi.nlm.nih.gov/docs/citation-guidelines) · [PUG-REST 服务条款](https://pubchem.ncbi.nlm.nih.gov/docs/pug-rest)）。
- [CrossRef](https://www.crossref.org/) & [OpenAlex](https://openalex.org/)：文献元数据与 DOI 核验支持。
- **CIE 1931 2° 标准观察者配色函数**（380–780 nm，5 nm 步长）与 **Google Colab**（GPU 弛豫算力环境）。
- 详细字段规范、判据逻辑与扩库约定见 [说明-单体模块化设计.md](说明-单体模块化设计.md)。
