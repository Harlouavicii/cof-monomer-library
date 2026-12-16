/* ============================================================
 * COF 单体模块库 — 数据层
 * 字段说明：
 *   cof      = 参与成键、构成骨架的基团（会被消耗）
 *   free     = 成键后仍保留、可用于锚定客体/后修饰的基团
 *   orthoOH  = 醛侧邻羟基（决定能否走 β-酮烯胺）
 *   oap      = 邻氨基酚（决定能否走苯并恶唑）
 *   cas      = CAS 登记号（已核校验位；空字符串 = 无确定结构或未收录）
 *   span     = 连接体跨度 S/M/L（三元混配的同构性判据）
 *   selfLink = 可自缩合的连接键（一元体系）
 *   conf     = 结构确认度：A=原文明确；B=据正文可推定；C=待核对 SI
 * ============================================================ */

const ANCHORS = {
  COOH:      { label: '羧基 —COOH',        short: 'COOH' },
  OH:        { label: '酚羟基 —OH',        short: 'OH' },
  NH2:       { label: '游离氨基 —NH₂',     short: 'NH₂' },
  SH:        { label: '巯基 —SH',          short: 'SH' },
  CN:        { label: '氰基 —CN',          short: 'CN' },
  PYR:       { label: '吡啶 / 联吡啶 N',   short: 'Py-N' },
  TRI_N:     { label: '三嗪环 N',          short: 'Tz-N' },
  BR:        { label: '芳卤 —Br',          short: 'Br' },
  CH3:       { label: '甲基 / 活性亚甲基', short: 'CH₃' },
  SO3H:      { label: '磺酸基 —SO₃H',      short: 'SO₃H' },
  BOH2:      { label: '硼酸 —B(OH)₂',      short: 'B(OH)₂' },
  CROWN:     { label: '冠醚',              short: 'Crown' },
  AZO:       { label: '偶氮苯 —N=N–',      short: 'Azo' },
  QUINONE:   { label: '醌羰基 C=O',        short: 'Quinone' }
};

/* 锚定基团 → 可执行的后修饰 / 配位反应 */
const ANCHOR_REACTIONS = {
  COOH: ['Ln³⁺（Eu/Tb）配位', 'UO₂²⁺ 配位', 'EDC/NHS 酰胺化接蛋白/抗体', '酯化'],
  OH:   ['磷酸化（POCl₃ / H₃PO₄）', '偶氮化（异氰酸酯 4-PC）', '醚化 / 酯化', '氢键识别位点'],
  NH2:  ['席夫碱接醛基探针', '酰胺 / 脲连接', '重氮化接枝', '配位 Au³⁺/Cu²⁺'],
  SH:   ['Au–S 自组装', '马来酰亚胺 Michael 加成', '二硫键交换'],
  CN:   ['偕胺肟化（NH₂OH）→ U(VI)', '水解 → COOH', '点击化学前体'],
  PYR:  ['AuCl₄⁻ / Au³⁺ 配位', 'Ln³⁺ 敏化发光', 'Cu²⁺/Ni²⁺ 配位', '质子化 → 阴离子识别'],
  TRI_N:['金属离子配位', '质子化 / 氢键', 'D–A 电子结构调控'],
  BR:   ['Suzuki / Sonogashira 偶联', 'Arbuzov 磷酸化', '取代引入 S/N 位点'],
  CH3:  ['Knoevenagel 缩合 → C=C 连接', 'σ–π 超共轭调控发光', '自由基溴化'],
  SO3H: ['质子传导', '静电吸附阳离子染料', '离子交换'],
  BOH2: ['硼酸酯动态共价键', '顺式二醇识别', '糖识别'],
  CROWN:['碱金属 / 铵离子识别', '尺寸选择性吸附'],
  AZO:  ['光致 trans–cis 异构（365 / 445 nm）', '光控孔径与释放', '主客体识别（环糊精/柱芳烃）'],
  QUINONE:['2e⁻/2H⁺ 可逆氧化还原', '超级电容器 / 电致变色', '光催化电子转移位点']
};

/* 库内若无"原生"该基团的单体，走间接路线：从另一个保留基团转化 */
const ANCHOR_ROUTES = {
  SH: [
    { from: 'BR', route: 'Pa-2Br 先与 CH₃COSK 反应得 S-Ac 保护型单体 → 成 COF → 羟胺脱保护', note: '游离硫醇会与醛生成硫缩醛，必须保护' },
    { from: 'OH', route: '酚羟基与 2-溴乙硫醇/硫代内酯醚化后水解', note: '会改变孔壁亲水性' }
  ],
  CN: [
    { from: 'BR', route: 'Pa-2Br + Zn(CN)₂ / Pd 或 CuCN（Rosenmund–von Braun）', note: '氰基对缩合惰性，可全程保留' }
  ],
  BOH2: [
    { from: 'BR', route: 'Pa-2Br 低温 n-BuLi 锂化 → B(OMe)₃ 淬灭 → 水解', note: '硼酸单体通常只能走硼酸酯 COF' }
  ],
  CROWN: [
    { from: 'OH', route: '邻二羟基单体 + 二溴代寡聚乙二醇关环（模板法）', note: '成环后再成 COF 更可控' }
  ],
  CH3: [
    { from: 'BR', route: 'Pa-2Br + MeMgBr / Suzuki 甲基化', note: '甲基若要走 Knoevenagel，它本身就是连接基' }
  ]
};


/* 连接键（成键规则） */
const LINKAGES = {
  imine:      { name: '亚胺 C=N',        need: ['CHO', 'NH2'],            cond: 'AcOH 催化，120 °C，3 d',        stab: '中（酸/水易水解）', cls: '亚胺类' },
  bke:        { name: 'β-酮烯胺',        need: ['CHO', 'NH2'],            cond: '需醛侧邻羟基，AcOH，120 °C',    stab: '高（烯醇-亚胺互变异构）', cls: '亚胺类', req: 'aldOrtho' },
  benzoxazole:{ name: '苯并恶唑',        need: ['CHO', 'NH2'],            cond: '需邻氨基酚，更高温强脱水',      stab: '很高', cls: '杂环类', req: 'amineOAP' },
  hydrazone:  { name: '腙 C=N–NH',       need: ['CHO', 'NHNH2'],          cond: 'AcOH，室温~120 °C',             stab: '中', cls: '亚胺类' },
  knoevenagel:{ name: 'C=C（Knoevenagel）', need: ['CHO', 'CH3'],         cond: '哌啶/醋酸，溶剂热',             stab: '高（全共轭 sp²）', cls: 'C=C 类' },
  cyanovinyl: { name: '氰基乙烯基',      need: ['CHO', 'CH2CN'],          cond: '碱性催化，溶剂热',              stab: '高', cls: 'C=C 类' },
  boronate:   { name: '硼酸酯',          need: ['BOH2', 'CATECHOL'],      cond: '脱水，甲苯共沸',                stab: '低（动态可逆）', cls: '硼酸酯类' },
  pae:        { name: '聚芳醚（二噁英）', need: ['ORF2', 'CATECHOL'],      cond: 'K₂CO₃/Et₃N，NMP/均三甲苯 160 °C', stab: '极高（耐浓酸/浓碱/沸水）', cls: '芳醚类' },
  boroxine:   { name: '硼氧六环',        need: ['BOH2', 'BOH2'],          cond: '甲苯/二氧六环共沸脱水，120 °C',  stab: '低（遇水水解）', cls: '硼酸酯类', self: true },
  triazine:   { name: '三嗪环',          need: ['CN', 'CN'],              cond: 'ZnCl₂ 离子热 400 °C',            stab: '极高', cls: '三嗪类', self: true },
  sonogashira:{ name: '炔键',            need: ['ALKYNE', 'BR'],          cond: 'Pd/Cu 催化',                    stab: '高', cls: 'C=C 类' },
  imide:      { name: '酰亚胺',          need: ['ANHYDRIDE', 'NH2'],      cond: '150–200 °C 或咪唑/溶剂热',       stab: '很高（耐溶剂/耐酸）', cls: '酰亚胺类' }
};

/* FTIR 红外成键特征峰核对（12 类连接键全覆盖，单位 cm⁻¹） */
const LINKAGE_FTIR = {
  imine: {
    vanish: [
      { range:[1685,1710], label:'醛基 C=O', note:'原料端基 –CHO 应明显减弱或消失' },
      { range:[2720,2850], label:'醛基 C–H', note:'2720/2820 双峰衰减辅助佐证醛耗尽' },
      { range:[3300,3460], label:'伯胺 N–H', note:'–NH₂ 对称/不对称双峰应基本消失' }
    ],
    emerge: [
      { range:[1610,1635], label:'亚胺 C=N', key:true, note:'成键核心判据：尖锐 –C=N– 伸缩峰（典型 ~1620 cm⁻¹）' },
      { range:[1580,1605], label:'芳环 C=C', note:'共轭芳环骨架伸缩与亚胺峰比肩出现' }
    ],
    tip: '看到 ~1700 cm⁻¹ 醛基消失、~1620 cm⁻¹ 长出尖锐 C=N 峰，即可判定亚胺成功缩合。'
  },
  bke: {
    vanish: [
      { range:[1640,1700], label:'醛基 C=O', note:'三醛原料游离 C=O 显著减弱或消失' },
      { range:[3300,3460], label:'伯胺 N–H', note:'伯胺双峰转为仲胺宽包或显著衰减' }
    ],
    emerge: [
      { range:[1605,1630], label:'酮式 C=O', note:'邻羟基互变为酮式 C=O（略低于游离醛羰基）' },
      { range:[1555,1595], label:'β-酮烯胺 C=C', key:true, note:'不可逆互变核心特征峰（典型 ~1575–1585 cm⁻¹ 强吸收）' },
      { range:[1245,1295], label:'烯胺 C–N', key:true, note:'~1255–1285 cm⁻¹ 新生 C–N 伸缩确认 β-酮烯胺骨架' }
    ],
    tip: 'β-酮烯胺已不可逆互变为酮式+烯胺：看 ~1620 (C=O) + ~1580 (C=C 强峰) + ~1260 (C–N)，而非普通亚胺 C=N 与游离酚 O–H。'
  },
  benzoxazole: {
    vanish: [
      { range:[1685,1710], label:'醛基 C=O', note:'游离醛羰基完全消失' },
      { range:[3300,3480], label:'邻氨基酚 N–H/O–H', note:'环化脱水后 –NH₂ 与酚 –OH 应一并消失' }
    ],
    emerge: [
      { range:[1610,1635], label:'恶唑环 C=N', key:true, note:'苯并恶唑芳环共轭 C=N 特征吸收' },
      { range:[1545,1575], label:'恶唑环骨架', note:'五元杂环面内伸缩振动' },
      { range:[1045,1085], label:'环内 C–O–C', key:true, note:'恶唑关环特征醚键吸收（区分未闭环亚胺中间体）' }
    ],
    tip: '除了醛/胺峰消失，必须同时看到 –OH/–NH₂ 宽峰消失以及恶唑 C=N（~1620）+ C–O–C（~1060），才算真正闭环而非停在亚胺。'
  },
  hydrazone: {
    vanish: [
      { range:[1690,1712], label:'醛基 C=O', note:'~1700 cm⁻¹ 游离醛基尖峰应显著衰减或消失' },
      { range:[2720,2850], label:'醛基 C–H', note:'2720/2820 醛 C–H 减弱可佐证端基耗尽' },
      { range:[3290,3370], label:'酰肼 –NH₂', note:'酰肼末端对称/不对称 –NH₂ 尖峰应明显下降' }
    ],
    emerge: [
      { range:[1655,1688], label:'酰肼 C=O', key:true, note:'酰胺 I 带 C=O 伸缩（典型 ~1665–1680 cm⁻¹，低于醛 C=O）' },
      { range:[1605,1635], label:'腙键 C=N', key:true, note:'新生 –C=N–NH– 亚胺特征峰（典型 ~1615–1628 cm⁻¹）' },
      { range:[3180,3290], label:'腙键 N–H', note:'缩合后形成的单峰仲酰胺 N–H 宽带' },
      { range:[1240,1290], label:'酰胺 III / C–N', note:'C–N–N 耦合弯曲-伸缩带' }
    ],
    tip: '对 TFPy/TFPE + 2,6-PDH/IDH 腙键缩合：看 ~1700 cm⁻¹ 醛基明显消退，并在 1665（C=O）+ 1620 cm⁻¹（C=N）位置拉出清晰双峰。'
  },
  knoevenagel: {
    vanish: [
      { range:[1685,1710], label:'醛基 C=O', note:'醛基羰基伸缩应消失' }
    ],
    emerge: [
      { range:[1620,1648], label:'反式乙烯基 C=C', key:true, note:'sp²-碳链新生反式 C=C 伸缩（常与芳环骨架部分重叠）' },
      { range:[955,990], label:'trans-CH=CH 面外弯曲', key:true, note:'~970 cm⁻¹ 强尖峰，是确认反式乙烯基生成的黄金指纹峰' }
    ],
    tip: 'Knoevenagel 全共轭键除了看 ~1630 cm⁻¹ C=C，~970 cm⁻¹ 的 trans-CH=CH 面外弯曲峰往往更干脆、最好认。'
  },
  cyanovinyl: {
    vanish: [
      { range:[1685,1710], label:'醛基 C=O', note:'~1700 cm⁻¹ 醛基应衰减消失' }
    ],
    emerge: [
      { range:[2210,2232], label:'共轭 –C≡N', key:true, note:'共轭乙烯基使 –C≡N 由未共轭 ~2250 cm⁻¹ 红移至 ~2220 cm⁻¹' },
      { range:[1605,1635], label:'氰基乙烯基 C=C', key:true, note:'新生共轭 C=C 键伸缩吸收' }
    ],
    tip: '关键看腈基峰是否从 ~2250 红移到 ~2220 cm⁻¹，同时 ~1700 醛峰消失、~1620 C=C 长起。'
  },
  boronate: {
    vanish: [
      { range:[3200,3480], label:'B–OH / 酚 O–H', note:'硼酸与邻二酚 O–H 宽峰脱水后显著减弱' }
    ],
    emerge: [
      { range:[1330,1385], label:'B–O 伸缩', key:true, note:'五元硼酸酯环极强 B–O 不对称伸缩（~1340–1370 cm⁻¹）' },
      { range:[1235,1265], label:'C–O 伸缩', key:true, note:'芳香 C–O–B 耦合吸收（~1245 cm⁻¹）' },
      { range:[1010,1045], label:'硼酸酯环呼吸', note:'~1025 cm⁻¹ 特征环振' }
    ],
    tip: '看 1350 (B–O) + 1245 cm⁻¹ (C–O) 强双峰并伴随 3300 cm⁻¹ 羟基宽峰消失；制样前务必真空干燥防空气吸水拆环。'
  },
  pae: {
    vanish: [
      { range:[3200,3500], label:'邻二酚 O–H', note:'羟基氢亲核取代消耗完毕后应消失' },
      { range:[1465,1510], label:'芳基 C–F', note:'多氟单体强 C–F 伸缩峰明显衰减' }
    ],
    emerge: [
      { range:[1240,1280], label:'二噁英 C–O–C (asym)', key:true, note:'聚芳醚特征芳醚键不对称伸缩（~1255 cm⁻¹ 强峰）' },
      { range:[1005,1045], label:'二噁英 C–O–C (sym)', key:true, note:'~1020–1035 cm⁻¹ 对称芳醚 C–O–C 伸缩' }
    ],
    tip: '聚芳醚骨架重点看 ~1255 与 ~1025 cm⁻¹ 这一对 C–O–C 芳醚峰长出，同时邻二酚 –OH 与部分 C–F 明显减弱。'
  },
  boroxine: {
    vanish: [
      { range:[3200,3450], label:'硼酸 –B(OH)₂ O–H', note:'脱水自缩合后羟基宽峰应基本消失' }
    ],
    emerge: [
      { range:[1340,1390], label:'B–O 伸缩', key:true, note:'六元 B₃O₃ 硼氧六环强 B–O 伸缩（~1375 cm⁻¹）' },
      { range:[700,725], label:'B₃O₃ 面外弯曲', key:true, note:'~710 cm⁻¹ 硼氧六环特征环弯曲峰' }
    ],
    tip: '除了 O–H 宽峰消失与 ~1375 cm⁻¹ B–O 强吸收，~710 cm⁻¹ 尖峰是 B₃O₃ 硼氧六环成环的关键证据。'
  },
  triazine: {
    vanish: [
      { range:[2220,2245], label:'芳腈 –C≡N', key:true, note:'~2230 cm⁻¹ 尖锐腈基峰几乎完全消失是三聚完全的标志' }
    ],
    emerge: [
      { range:[1505,1535], label:'三嗪环伸缩', key:true, note:'1,3,5-三嗪环经典强吸收（~1515 cm⁻¹）' },
      { range:[1345,1375], label:'三嗪环呼吸', key:true, note:'与 ~1515 cm⁻¹ 成对出现的强吸收（~1355 cm⁻¹）' },
      { range:[800,820], label:'三嗪面外弯曲', note:'~810 cm⁻¹ 环面外变形峰' }
    ],
    tip: 'CTF 离子热三聚判据极明确：~2230 cm⁻¹ 腈基彻底消失 + ~1515 / ~1355 cm⁻¹ 一对强峰长起来。'
  },
  sonogashira: {
    vanish: [
      { range:[3260,3315], label:'端炔 ≡C–H', note:'~3290 cm⁻¹ 尖锐端炔 C–H 伸缩应彻底消失' },
      { range:[2100,2130], label:'端炔 C≡C', note:'低波数端炔 C≡C 消失' }
    ],
    emerge: [
      { range:[2200,2235], label:'内炔 –C≡C–', key:true, note:'双芳基内炔对称性高，红外吸收较弱（推荐同时做拉曼 ~2215 cm⁻¹ 确证）' },
      { range:[1580,1610], label:'芳环 C=C', note:'共轭二芳基炔芳环骨架' }
    ],
    tip: '偶联后重点看 ~3290 cm⁻¹ 端炔 ≡C–H 消失；内炔 –C≡C–（~2215 cm⁻¹）红外常常很弱，拿拉曼补一针最稳。'
  },
  imide: {
    vanish: [
      { range:[1840,1870], label:'酸酐 C=O', note:'五元酸酐高频特征羰基峰（~1855 cm⁻¹）完全消失' },
      { range:[3300,3460], label:'伯胺 –NH₂', note:'伯胺双峰消失' }
    ],
    emerge: [
      { range:[1770,1790], label:'酰亚胺 asym C=O', key:true, note:'~1778 cm⁻¹ 环状酰亚胺不对称羰基伸缩' },
      { range:[1715,1735], label:'酰亚胺 sym C=O', key:true, note:'~1722 cm⁻¹ 强对称羰基伸缩，与 1778 组成双峰' },
      { range:[1350,1385], label:'酰亚胺 C–N–C', key:true, note:'~1365 cm⁻¹ 环酰亚胺伸缩确认闭环' }
    ],
    tip: '酸酐高波数 ~1855 cm⁻¹ 消失，同时出现 ~1778 + ~1722 cm⁻¹ 经典酰亚胺双峰与 ~1365 cm⁻¹ C–N–C，即可确认聚酰亚胺闭环。'
  }
};

/* 连接键多维性能评分表（0=极差/禁用，1=弱/有局限，2=良好，3=优异） */
const LINKAGE_PROPS = {
  imine:       { water:1, acid:0, base:2, thermal:2, crystal:3, light:2, note:'最易出高结晶、条件温和；强酸/长期偏酸水易水解（内螯合或邻羟基氢键可显著改善）' },
  bke:         { water:3, acid:3, base:3, thermal:3, crystal:2, light:1, note:'不可逆酮-烯胺互变锁死，耐浓酸浓碱沸水；但经典 Tp 骨架偏深橙红、蓝绿自吸收重' },
  benzoxazole: { water:3, acid:3, base:3, thermal:3, crystal:1, light:2, note:'芳杂环闭环极耐强酸碱与高温，蓝绿发光好；需高温氧化脱水、结晶较挑条件' },
  hydrazone:   { water:2, acid:2, base:2, thermal:2, crystal:3, light:3, note:'耐水与弱酸碱（pH 4–9 水样/体液稳）优于普通亚胺，结晶稳且浅色少自吸收' },
  knoevenagel: { water:3, acid:3, base:3, thermal:3, crystal:1, light:2, note:'全共轭 sp²-C=C 极耐酸碱与氧化；不可逆缩合较挑条件、结晶度常弱于亚胺' },
  cyanovinyl:  { water:3, acid:3, base:3, thermal:3, crystal:2, light:2, note:'氰基乙烯基 sp²-C 极耐酸碱且常具优异固态荧光；结晶条件较亚胺偏苛刻' },
  boronate:    { water:0, acid:0, base:0, thermal:2, crystal:3, light:3, note:'动态可逆极易出高结晶且浅色；极怕水与酸碱（潮湿空气即可水解），仅限无水体系' },
  pae:         { water:3, acid:3, base:3, thermal:3, crystal:1, light:3, note:'二噁英聚芳醚是化学稳定性天花板（耐浓酸/浓碱/沸水）且浅色不吃光；高温缩合、单体少且结晶偏难' },
  boroxine:    { water:0, acid:0, base:0, thermal:2, crystal:3, light:3, note:'一元自缩合易得高结晶浅色框架；遇水即水解，仅适合干燥气体吸附' },
  triazine:    { water:3, acid:3, base:3, thermal:3, crystal:1, light:1, note:'三嗪环耐极端酸碱与 400 °C 以上高温；离子热苛刻、常为深色低结晶粉末' },
  sonogashira: { water:3, acid:3, base:3, thermal:3, crystal:1, light:2, note:'全碳炔键极稳；Pd/Cu 不可逆偶联多得无定形 CMP，难获高结晶 PXRD' },
  imide:       { water:2, acid:3, base:1, thermal:3, crystal:2, light:2, note:'聚酰亚胺耐高温、耐强酸与有机溶剂；但强碱中酰亚胺环易开环水解，需 150–200 °C' }
};

/* 单体功能属性索引（供性能需求反推引擎与 selfCheck 核验） */
const MONOMER_TRAITS = {
  aie:        ['TPE','TFPE','PhPhen','HFPB','SBFNH2','SBFCHO','TAA','TFAda'],
  highT1:     ['CHDA','CHDH','TFAda','TAA','BTH','PDH26','DFP','HTPB','DTFP','TFPy','TAPPy','TFPE','TPE','LTDH'],
  deepColor:  ['Tp','TAPP','TFPP','DAAQ','BTD','BTDCHO','TTF','FloDA','BTT','ThTFB'],
  lnPocket:   ['PDH26','DFP','Bpy66DA','PhenDA','TpyCHO','Bpy','BPyDA','BpyDA','BpyDH','DAPhen38','DAPy26','BTPA','Pa2COOH','DABA','BD2COOH','DFBA','DHTP','CatDA','DHNDA'],
  heavyMetal: ['DABDT','DTTH','CNBD','Pa2COOH','BD2COOH','DABA','DFBA','Crown','PaSO3H','PhenDA','Bpy','Bpy66DA','DATz','PDH26','TPBH','Pa2OH','BD2OH','TAPO'],
  redoxPhoto: ['DAAQ','FloDA','TTF','TAPP','TFPP','BTD','BTDCHO','BTT','TT','BTDCA','AZO','DBTB','TFPT','TAPT','TFPy','TAPPy','DCz','TAPA','TFPA'],
  postMod:    ['Pa2OH','BD2OH','Pa2COOH','DABA','BD2COOH','DFBA','Pa2Br','CNBD','DABDT','TAB','DAB','AZO','PaSO3H','Crown'],
  easyCrystal:['Tp','TFB','PDA','DMTA','DHTA','BPDA','TFPB','TFPT','TFPPy','TFPy','TAPB','TAPT','Pa1','BD','Bpy','PyDA','DETH','DBTH','BTH','PDH26','TDH','IDH','BpyDA','DFP','TFPE','TPE','TAPPy']
};

/* 性能需求反推分组与维度定义 */
const PERF_GROUPS = [
  { id:'stab', title:'① 环境与稳定性（定连接键）' },
  { id:'func', title:'② 功能与光物理（定基团与发色团）' },
  { id:'pore', title:'③ 孔道与拓扑（联动 175 套模拟结构）' },
  { id:'prac', title:'④ 实验可落地性约束' }
];

const PERF_REQS = [
  { id:'water',     grp:'stab', label:'抗水解 / 水相 pH 4–9',   sub:'耐受水样、体液/尿液或潮湿环境（排除硼酸酯/硼氧六环）' },
  { id:'acid',      grp:'stab', label:'耐强酸环境',              sub:'1–6 M HCl/HNO₃ 或酸浸提环境稳固（排除常规亚胺）' },
  { id:'base',      grp:'stab', label:'耐强碱环境',              sub:'强碱性介质中不拆环、不水解（聚酰亚胺会提示开环风险）' },
  { id:'thermal',   grp:'stab', label:'耐高温 / 苛刻有机溶剂',   sub:'高热稳定与抗强极性溶剂溶胀' },
  { id:'lnSense',   grp:'func', label:'抓稀土 Ln³⁺ / 金属螯合',  sub:'需要吡啶/酰肼/联吡啶/邻二酚/羧基多齿配位口袋', anchors:['PYR','COOH','OH'], motif:'吡啶-酰肼/亚胺/羧基多齿配位袋' },
  { id:'emissive',  grp:'func', label:'强固态荧光 / 抗 ACQ',     sub:'优先 AIE 螺旋桨/3D 防π–π聚集核心，避开纯平面暗猝灭', motif:'AIE 螺旋桨 / 3D 防堆积发色核' },
  { id:'highT1',    grp:'func', label:'浅色低自吸收 / 高 T₁',   sub:'避免深橙红自吸收，保住蓝绿峰并利于敏化 Eu/Tb', motif:'浅色/腙键/环己烷破共轭高 T₁ 单元' },
  { id:'adsorb',    grp:'func', label:'重金属 / 提铀 / 离子吸附', sub:'优先软碱 —SH、偕胺肟 —CN、—COOH、冠醚与高密度 N 位点', anchors:['SH','CN','COOH','SO3H','CROWN','PYR'], motif:'孔壁 —SH / —CN / —COOH / 冠醚抓取位点' },
  { id:'postMod',   grp:'func', label:'可后修饰接枝位点',        sub:'成网后孔壁仍保留可进一步衍生化的官能团', anchors:['OH','COOH','BR','CN','SH','NH2','AZO'], motif:'惰性孔壁可衍生官能团' },
  { id:'chiral',    grp:'func', label:'手性识别 / CPL',          sub:'内置手性中心或轴手性联萘单元', motif:'轴手性 BINOL / 手性二胺/二酰肼' },
  { id:'redox',     grp:'func', label:'光催化 / 氧化还原 / 光控', sub:'富电子给体–受体 D–A、三嗪、醌羰基或偶氮光开关', anchors:['QUINONE','AZO','TRI_N','PYR'], motif:'D–A 共轭 / 醌 / 偶氮 / 富氮杂环' },
  { id:'largePore', grp:'pore', label:'大孔道 (LCD ≥ 15 Å)',     sub:'利好客体扩散与大分子包载' },
  { id:'highSA',    grp:'pore', label:'高比表面积 (SA ≥ 2000)',  sub:'优先理论比表面积 ≥ 2000 m²/g 的高孔隙骨架' },
  { id:'dim3d',     grp:'pore', label:'3D 开放孔道 (dia/ctn)',   sub:'引入四面体 C4t 节点构筑三维互联孔道', motif:'四面体 C4t 节点（TAM/TAA/SBF/Ada）' },
  { id:'hetero',    grp:'pore', label:'异孔 / 双孔网络',         sub:'含 C2v 角型连接体切出双孔分化', motif:'C2v 角型连接体 + C3/C6 节点' },
  { id:'easyCryst', grp:'prac', label:'优先易出晶 / 温和条件',   sub:'优先室温~120 °C 醋酸体系易拿尖锐 PXRD 的动态共价键' },
  { id:'hasCas',    grp:'prac', label:'只要商业 CAS 现货',       sub:'排除无公开 CAS 的复杂自合成单体' },
  { id:'hasLit',    grp:'prac', label:'优先有实证文献 / 3D 模型', sub:'优先库内已收录文献配对或已有 MACE-MP-0 弛豫骨架的组合' }
];

const PERF_PRESETS = [
  { id:'ln_water',    label:'水相/体液稀土发光传感',   reqs:['water','lnSense','emissive','highT1','easyCryst','hasCas'] },
  { id:'acid_adsorb', label:'强酸碱耐受 · 重金属/提铀', reqs:['water','acid','base','adsorb','hasCas'] },
  { id:'aie_fluor',   label:'高亮抗淬灭固态荧光',       reqs:['water','emissive','highT1','hasCas'] },
  { id:'photocat',    label:'耐酸碱光催化 / 氧化还原', reqs:['acid','base','redox','highSA','hasCas'] },
  { id:'beginner',    label:'新手首试 · 易出晶大孔现货', reqs:['largePore','easyCryst','hasCas','hasLit'] }
];

/* 拓扑规则：两种角色的配位数组合 → 网络 */
const TOPOLOGY = {
  '3-2': { net: 'hcb',   pore: '六边形孔', desc: '经典蜂窝网，最常见的 2D COF' },
  '3-2v':{ net: 'hcb',   pore: '异孔（冠胺孔）', desc: 'C2v 取代 C2，可在 hcb 中切出第二类孔' },
  '6-2v':{ net: 'hcb',   pore: '异孔（双孔）', desc: 'C6 节点 + C2v 连接 → 吸附孔/传质孔分化' },
  '4-2': { net: 'sql',   pore: '四方形孔', desc: '芘/TPE 四连接节点的标准网络' },
  '6-2': { net: 'hcb',   pore: '六边形孔（大）', desc: 'C6 节点 + C2 连接体，孔大但节点位阻高' },
  /* 说明：'3-3'（双节点）与 '2-2'（双连接体）不是成立的 COF 网络组合——
     两个多官能节点会互相耗尽配位，两个二连接体只能缩成线型链，
     故此处不设映射，由反应台给出明确提示。 */
  /* --- 一元（自缩合）专用 --- */
  '2-self':  { net: 'hcb', pore: '六边形孔（层状）', desc: '双官能单体先缩成三连接环（硼氧六环/三嗪环），再由自身骨架充当连接体 → hcb 层' },
  '4t-self': { net: 'ctn', pore: '三维笼状孔', desc: '四面体四硼酸自缩合 → ctn 3D 网络（COF-102 型）' },
  /* --- 3D 专用 --- */
  '4t-2': { net: 'dia', pore: '三维互穿孔道（手性螺旋）', desc: '四面体 C4 节点 + 线性 C2 → 金刚石型 3D 网络，孔道沿螺旋轴延伸' },
};

/* ------------------------------------------------------------
 * 单体库
 * role: C2 / C2v / C3 / C4 / C6
 * type: 'node'（节点，多官能） / 'linker'（连接体，双官能）
 * ---------------------------------------------------------- */
const MONOMERS = [
  /* ========== C3 醛：Tp 家族，闫冰组用得最多 ========== */
  {
    id: 'Tp', abbr: 'Tp', role: 'C3', type: 'node', conf: 'A', cas: '34374-88-4',
    cn: '1,3,5-三甲酰基间苯三酚',
    en: '2,4,6-trihydroxybenzene-1,3,5-tricarbaldehyde',
    formula: 'C₉H₆O₆',
    smiles: 'C(=O)C1=C(C(=C(C(=C1O)C=O)O)C=O)O',
    alias: ['1,3,5-triformylphloroglucinol', '2,4,6-triformylphloroglucinol', 'triformylphloroglucinol', 'TFPG', '2,4,6-三羟基-1,3,5-苯三甲醛'],
    core: '苯（三羟基）',
    cof: ['CHO'],
    free: ['OH'], orthoOH: true,
    freeNote: '2 个酚羟基转为烯醇式，参与分子内 O–H···N 氢键；可与金属配位、也可作氢键给体',
    why: '三向醛 + 邻羟基，是 β-酮烯胺化学的"钥匙"：邻羟基锁定烯醇式，使 C=N 不被水解，同时把荧光淬灭的亚胺 N 变成可质子化位点。闫冰组几乎全部吸附/传感工作都建于其上。',
    tags: ['β-酮烯胺核心', '节点', '化学稳定性高'],
    papers: [
      { t: 'TpPa-1 三乙胺"点位手术"提升发光，检 MGO', j: 'Anal. Chem. 2019, 91, 13183', doi: '10.1021/acs.analchem.9b03534' },
      { t: 'TpPa-2OH-Phos / TpDBD-Phos 磷酸化提铀', j: 'Adv. Funct. Mater. 2024, 34, 2313314', doi: '10.1002/adfm.202313314' },
      { t: 'TpPa-2COOH 吸附孔雀石绿', j: 'Sep. Purif. Technol. 2024, 348', doi: '' }
    ]
  },
  {
    id: 'TFB', abbr: 'TFB', role: 'C3', type: 'node', conf: 'A', cas: '3163-76-6',
    cn: '1,3,5-三甲酰基苯', en: 'benzene-1,3,5-tricarbaldehyde',
    formula: 'C₉H₆O₃', core: '苯',
    smiles: 'C1=C(C=C(C=C1C=O)C=O)C=O',
    alias: ['1,3,5-triformylbenzene', '1,3,5-benzenetricarboxaldehyde', 'benzene-1,3,5-tricarbaldehyde', 'BTCA'],
    codeNote: '代号冲突提醒：BTCA 在部分文献（以及本库的单体代号对照表）里指 1,3,5-苯三甲醛，即本条目；但本库另有一条 id 为 BTCA 的条目，指的是 1,2,4,5-苯四甲醛（C4 节点）。看代号时务必对一下醛基数目。',
    cof: ['CHO'], free: [],
    freeNote: '无额外官能团，纯"裸"节点，任何功能化都必须来自配对单体',
    why: '不含邻羟基 → 只能形成普通亚胺键，稳定性明显低于 Tp。适合做"对照组"或当需要更开放的孔道、且体系里不能有多余酚羟基时使用。',
    tags: ['亚胺节点', '对照/裸骨架'],
    papers: [{ t: '亚胺 COF 通用节点（组内作为 Tp 的对照）', j: '—', doi: '' }]
  },
  {
    id: 'ThTFB', abbr: 'ThTFB', role: 'C3', type: 'node', conf: 'B', cas: '',
    cn: '噻吩稠环三醛（含 n 个羟基，n = 1,2,3）', en: 'thiophene-fused triformyl building block, ThTFB-nOH',
    formula: '—', core: '噻吩稠环',
    cof: ['CHO'], free: ['OH'],
    freeNote: '"nOH"即羟基数目可控，是同一骨架上的官能团梯度（n=1,2,3）',
    why: '这是闫冰组做"官能团密度梯度"的典型设计：骨架不变，只改羟基数，用同一套后修饰把偶氮苯接上去，从而把"接多少"变成一个可调变量。做数据库时这类"同系物"应当作为一族（family）管理。',
    tags: ['官能团梯度', '偶氮后修饰平台', '含硫杂环'],
    papers: [{ t: '羟基密度调控偶氮功能化，光控吸附/检测苯胺', j: 'Adv. Funct. Mater. 2025, 35, 2424688', doi: '10.1002/adfm.202424688' }],
    caveat: '具体环系结构需按原文 SI 核对（此处按正文"含噻吩单元 + 可调羟基数"描述）'
  },
  {
    id: 'TMT', abbr: 'TMT', role: 'C3', type: 'node', conf: 'A', cas: '823-94-9',
    cn: '2,4,6-三甲基-1,3,5-三嗪', en: '2,4,6-trimethyl-1,3,5-triazine',
    formula: 'C₆H₉N₃', core: '三嗪',
    smiles: 'CC1=NC(=NC(=N1)C)C',
    cof: ['CH3'], free: ['TRI_N'],
    freeNote: '三个环氮可作为金属配位点 / 质子化位点，且是强吸电子 D–A 单元',
    why: '甲基就是活性亚甲基，与醛走 Knoevenagel 生成全共轭 C=C 键——不含亚胺 N，因此没有"亚胺淬灭"问题，荧光量子产率通常远高于亚胺 COF。这是闫冰组做高亮 COF 的另一条主线。',
    tags: ['C=C 连接', '全共轭', '强受体单元', '无亚胺淬灭'],
    papers: [{ t: 'TMT-TA-COOH 后修饰，检测 5-HT / 5-HIAA + 潜指纹', j: 'ACS Sustainable Chem. Eng. 2023', doi: '' }]
  },

  /* ========== C3 胺 ========== */
  {
    id: 'TAPT', abbr: 'TAPT', role: 'C3', type: 'node', conf: 'A', cas: '14544-47-9',
    cn: '2,4,6-三(4-氨基苯基)-1,3,5-三嗪', en: '4,4′,4′′-(1,3,5-triazine-2,4,6-triyl)trianiline',
    formula: 'C₂₁H₁₈N₆', core: '三嗪',
    smiles: 'C1=CC(=CC=C1C2=NC(=NC(=N2)C3=CC=C(C=C3)N)C4=CC=C(C=C4)N)N',
    alias: ['2,4,6-tris(4-aminophenyl)-1,3,5-triazine', '4,4′,4′′-(1,3,5-triazine-2,4,6-triyl)trianiline', 'Tta'],
    cof: ['NH2'], free: ['TRI_N'],
    freeNote: '三嗪环三个 N：可配位金属、可质子化、提供强吸电子 D–A 骨架',
    why: '最常用的 C3 胺节点。相对 TAPB，三嗪核让整个骨架变成电子受体，配 Tp 后形成 D–A 体系，荧光红移且对富电子分析物（苯胺、多巴胺）响应灵敏。',
    tags: ['C3 胺节点', 'D–A 骨架', '三嗪'],
    papers: [{ t: '三嗪类 COF 用于荧光传感与吸附（组内多篇）', j: '—', doi: '' }]
  },
  {
    id: 'TAPB', abbr: 'TAPB', role: 'C3', type: 'node', conf: 'A', cas: '118727-34-7',
    cn: '1,3,5-三(4-氨基苯基)苯', en: '1,3,5-tris(4-aminophenyl)benzene',
    formula: 'C₂₄H₂₁N₃', core: '苯（三苯基）',
    smiles: 'C1=CC(=CC=C1C2=CC(=CC(=C2)C3=CC=C(C=C3)N)C4=CC=C(C=C4)N)N',
    alias: ['1,3,5-tris(4-aminophenyl)benzene'],
    cof: ['NH2'], free: [],
    freeNote: '无侧基，纯烃骨架，孔壁"惰性"',
    why: '与 TAPT 相比少了三嗪氮：骨架更"绝缘"、更疏水，适合做孔道尺寸/疏水性对照，或当你不希望孔壁有额外配位位点时使用。',
    tags: ['C3 胺节点', '惰性孔壁'],
    papers: [{ t: 'hcb 拓扑常用 C3 胺', j: '—', doi: '' }]
  },

  /* ========== C4 ========== */
  {
    id: 'TFPPy', abbr: 'TFPPy', role: 'C4', type: 'node', conf: 'A', cas: '1415238-25-3',
    cn: '1,3,6,8-四(4-甲酰基苯基)芘', en: '1,3,6,8-tetrakis(4-formylphenyl)pyrene',
    formula: 'C₄₄H₂₆O₄', core: '芘',
    smiles: 'C1=CC(=CC=C1C=O)C2=CC(=C3C=CC4=C(C=C(C5=C4C3=C2C=C5)C6=CC=C(C=C6)C=O)C7=CC=C(C=C7)C=O)C8=CC=C(C=C8)C=O',
    alias: ['1,3,6,8-tetrakis(4-formylphenyl)pyrene'],
    cof: ['CHO'], free: [],
    freeNote: '芘核本身是大 π 体系 → 强荧光、易形成 π–π 堆叠、可作为激子迁移通道',
    why: '闫冰组 σ–π 超共轭那篇的主角骨架。芘的优势是刚性平面 + 高荧光；缺点是易聚集淬灭（ACQ），所以他们用"加甲基"这一招把芘从给体翻成受体。',
    tags: ['芘核', '四连接', '强荧光', 'ACQ 倾向'],
    papers: [{ t: 'σ–π 超共轭设计高性能荧光 COF', j: 'Angew. Chem. Int. Ed. 2025, e202425436', doi: '10.1002/anie.202425436' }]
  },
  {
    id: 'TFPPy-Me', abbr: 'TFPPy-2Me', role: 'C4', type: 'node', conf: 'B', cas: '',
    cn: '2,7-二甲基-1,3,6,8-四(4-甲酰基苯基)芘', en: '2,7-dimethyl-tetrakis(4-formylphenyl)pyrene',
    formula: '—', core: '芘（甲基取代）',
    cof: ['CHO'], free: ['CH3'],
    freeNote: '2,7-位甲基：σ–π 超共轭的"开关"，改变电子密度分布',
    why: '这是"一个甲基改变一切"的极端例子——量子产率提升 >100 倍，机制是甲基的 σ 轨道与芘的 π 体系超共轭，使芘由电子给体变为受体。做模块库时必须把它单独建条目，而不能当作 TFPPy 的一个"侧基版本"，因为它改变的是电子结构而非仅仅是位阻。',
    tags: ['σ–π 超共轭', '甲基调控', '荧光增强 100×'],
    papers: [{ t: '同上（甲基化芘单体）', j: 'Angew. Chem. Int. Ed. 2025, e202425436', doi: '10.1002/anie.202425436' }],
    caveat: '甲基具体取代位点（2,7-）依原文表述推定，建议按 SI 复核'
  },
  {
    id: 'PyTA', abbr: 'Py-TA', role: 'C4', type: 'node', conf: 'A', cas: '1610471-69-6',
    cn: '1,3,6,8-四(4-氨基苯基)芘', en: '1,3,6,8-tetrakis(4-aminophenyl)pyrene',
    formula: 'C₄₀H₃₀N₄', core: '芘',
    smiles: 'C1=CC(=CC=C1C2=CC(=C3C=CC4=C(C=C(C5=C4C3=C2C=C5)C6=CC=C(C=C6)N)C7=CC=C(C=C7)N)C8=CC=C(C=C8)N)N',
    alias: ['1,3,6,8-tetrakis(4-aminophenyl)pyrene'],
    cof: ['NH2'], free: [],
    freeNote: '芘核 π 体系；氨基全部成键后无游离胺',
    why: 'TFPPy 的"镜像"：把醛换成胺。用于与二醛（PDA/DHTA/BPDA）组 sql 网。选它还是 TFPPy 取决于你想让芘作为节点（4 连接）还是让配对的 C2 决定孔形。',
    tags: ['芘核', '四连接胺', 'sql 网'],
    papers: [{ t: '芘基四胺节点（组内/同类常用）', j: '—', doi: '' }]
  },
  {
    id: 'TPE', abbr: 'TPE-NH₂', role: 'C4', type: 'node', conf: 'A', cas: '78525-34-5',
    cn: '1,1,2,2-四(4-氨基苯基)乙烯', en: '1,1,2,2-tetrakis(4-aminophenyl)ethene',
    formula: 'C₂₆H₂₄N₄', core: '四苯乙烯（AIE）',
    smiles: 'C1=CC(=CC=C1C(=C(C2=CC=C(C=C2)N)C3=CC=C(C=C3)N)C4=CC=C(C=C4)N)N',
    alias: ['tetrakis(4-aminophenyl)ethylene', 'tetra-p-aminophenylethylene', 'tetrakis(4-aminophenyl)ethene'],
    cof: ['NH2'], free: [],
    freeNote: 'TPE 核：聚集诱导发光（AIE），固态/聚集态反而更亮',
    why: '与芘的 ACQ 恰好相反。若你的应用是"固态/膜/试纸发光传感"，TPE 节点比芘更不容易自淬灭；代价是骨架共平面性差、结晶度通常略低。',
    tags: ['AIE', '抗聚集淬灭', '固态发光'],
    papers: [{ t: 'AIE 型 COF 传感（同类策略，非组内首发）', j: '—', doi: '' }]
  },
  {
    id: 'HATP', abbr: 'HATP', role: 'C6', type: 'node', conf: 'A', cas: '1159202-33-1',
    cn: '2,3,6,7,10,11-六氨基三亚苯', en: '2,3,6,7,10,11-hexaaminotriphenylene',
    formula: 'C₁₈H₁₈N₆', core: '三亚苯',
    smiles: 'C1=C2C3=CC(=C(C=C3C4=CC(=C(C=C4C2=CC(=C1N)N)N)N)N)N',
    alias: ['2,3,6,7,10,11-hexaaminotriphenylene'],
    cof: ['NH2'], free: [],
    freeNote: '六个氨基全成键；三亚苯核为富电子大 π 平面',
    why: '闫冰组"节点工程"那篇的关键：把常规 C3 节点换成 C6，再配 C2v 连接体，就能在 hcb 网里切出两种孔——一种带冠胺构型（吸附孔），一种惰性（传质孔）。这是把"孔道功能分化"做成结构的思路，很值得借鉴。',
    tags: ['C6 节点', '异孔', '富电子给体', '冠胺孔'],
    papers: [{ t: 'C6 + C2v 构建异孔 COF，AuCl₄⁻ 吸附 2577 mg/g', j: 'Adv. Funct. Mater. 2026, 78013', doi: '' }],
    caveat: '原文 DOI 在不同转载中出现 10.1002/adfm.78013 与 10.1039/D5SC05993C 两种，需以期刊页面为准'
  },

  /* ========== C2 二胺：闫冰组的功能化主战场 ========== */
  {
    id: 'Pa1', abbr: 'Pa-1', role: 'C2', type: 'linker', conf: 'A', cas: '106-50-3', span: 'S',
    cn: '对苯二胺', en: 'benzene-1,4-diamine',
    formula: 'C₆H₈N₂', core: '苯',
    smiles: 'C1=CC(=CC=C1N)N',
    alias: ['p-phenylenediamine', '1,4-phenylenediamine', '对苯二胺', 'PDA', 'PPD'],
    codeNote: 'PDA 在文献里有两种用法：多数 COF 论文写作 PDA 指对苯二胺（即本条目）。本库另有一条 id 为 PDA 的条目，那是对苯二甲醛（文献通常写 TPA / PBA / TP）。搜索 PDA 会同时给出两条，按上下文判断。',
    cof: ['NH2'], free: [],
    freeNote: '无侧基，最"裸"的 C2 连接体',
    why: '基准单体。所有"要不要加官能团"的对照都从它开始。它的价值不在自己，而在于提供了一个孔壁完全惰性的参照系，方便你把性能差异归因到侧基上。',
    tags: ['基准连接体', '惰性孔壁'],
    papers: [{ t: 'TpPa-1（COF 传感经典体系）', j: 'Anal. Chem. 2019, 91, 13183', doi: '10.1021/acs.analchem.9b03534' }]
  },
  {
    id: 'Pa2OH', abbr: 'Pa-2OH / DBD', role: 'C2', type: 'linker', conf: 'A', cas: '10325-89-0', span: 'S',
    cn: '2,5-二羟基对苯二胺', en: '2,5-dihydroxybenzene-1,4-diamine',
    formula: 'C₆H₈N₂O₂', core: '苯（二羟基）',
    smiles: 'C1=C(C(=CC(=C1O)N)O)N',
    cof: ['NH2'], free: ['OH'], oap: true,
    freeNote: '两个酚羟基：可磷酸化、可偶氮化、可配位；同时也是 β-酮烯胺/苯并恶唑成环的"邻羟基"来源',
    why: '整个库里的"万能手柄"。同一个 Tp + DBD 体系，换条件就能得到 β-酮烯胺型（TpPa-2OH）或苯并恶唑型（TpDBD），而羟基都保留下来做后续磷酸化。注意它的双面性：邻羟基既是稳定骨架的关键，也是成环时会被消耗的基团。',
    tags: ['可磷酸化', '可偶氮化', '邻羟基', 'β-酮烯胺/苯并恶唑双路径'],
    papers: [
      { t: '磷酸功能化 β-酮烯胺/苯并恶唑 COF 提铀（410.9 / 633.3 mg/g）', j: 'Adv. Funct. Mater. 2024, 34, 2313314', doi: '10.1002/adfm.202313314' },
      { t: 'Tp-DBD 苯并恶唑型用于光增强铀富集', j: '（组内铀系列工作）', doi: '' }
    ]
  },
  {
    id: 'Pa2COOH', abbr: 'Pa-2COOH', role: 'C2', type: 'linker', conf: 'A', cas: '945-30-2', span: 'S',
    cn: '2,5-二氨基对苯二甲酸', en: '2,5-diaminoterephthalic acid',
    formula: 'C₈H₈N₂O₄', core: '苯（二羧基）',
    smiles: 'C1=C(C(=CC(=C1N)C(=O)O)N)C(=O)O',
    cof: ['NH2'], free: ['COOH'],
    freeNote: '两个羧基：Ln³⁺/UO₂²⁺ 配位、EDC/NHS 接生物分子、静电吸附阳离子染料',
    why: '把"配位"和"成键"分开的经典做法——羧基不参与 COF 成键，只负责抓金属。闫冰组用它接稀土做发光，也用它吸附孔雀石绿。风险是羧基在高温下可能与氨基成酰胺，导致结晶度下降，所以通常一步法、控制温度。',
    tags: ['稀土配位', '提铀', '接生物分子', '一步法友好'],
    papers: [{ t: 'TpPa-2COOH 吸附孔雀石绿 296.6 mg/g', j: 'Sep. Purif. Technol. 2024, 348', doi: '' }]
  },
  {
    id: 'PaSO3H', abbr: 'Pa-SO₃H', role: 'C2', type: 'linker', conf: 'A', cas: '88-45-9', span: 'S',
    cn: '2,5-二氨基苯磺酸', en: '2,5-diaminobenzenesulfonic acid',
    formula: 'C₆H₈N₂O₃S', core: '苯（磺酸）',
    smiles: 'C1=CC(=C(C=C1N)S(=O)(=O)O)N',
    alias: ['2,5-diaminobenzenesulfonic acid'],
    cof: ['NH2'], free: ['SO3H'],
    freeNote: '磺酸基：强酸性、亲水、可静电吸附阳离子、可做质子传导',
    why: '与 Pa-2COOH 功能类似但酸性更强、更亲水。适合在水相吸附/质子传导场景；缺点是强酸性会干扰亚胺缩合的酸催化平衡，有时反而需要更多醋酸。',
    tags: ['强酸性', '亲水', '静电吸附'],
    papers: [{ t: '磺酸功能化 COF（组内吸附系列）', j: '—', doi: '' }]
  },
  {
    id: 'TAB', abbr: 'TAB', role: 'C2', type: 'linker', conf: 'B', cas: '3204-61-3', span: 'S',
    cn: '1,2,4,5-四氨基苯', en: 'benzene-1,2,4,5-tetraamine',
    formula: 'C₆H₁₀N₄', core: '苯（四氨基）',
    smiles: 'C1=C(C(=CC(=C1N)N)N)N',
    alias: ['1,2,4,5-benzenetetraamine'],
    cof: ['NH2'], free: ['NH2'],
    freeNote: '四氨基中两个成键、两个游离 → 孔壁密布游离胺',
    why: '严格说它不是 C2 而是"2+2"型：一部分氨基成键，一部分留作锚定位点。这是"锚定基团与骨架基团同源"的极端案例——你必须靠化学计量和位阻选择性来控制哪两个反应，实际很难做到完全选择性，通常得到部分功能化骨架。做库时要标为"高风险"。',
    tags: ['氨基冗余', '选择性成键难', '高密位点'],
    papers: [{ t: '氨基富集型 COF（同类策略）', j: '—', doi: '' }],
    caveat: '是否严格按 2+2 选择性成键需按具体文献核实；一般难以完全控制'
  },
  {
    id: 'BD', abbr: 'BD', role: 'C2', type: 'linker', conf: 'A', cas: '92-87-5', span: 'M',
    cn: '联苯二胺（4,4′-二氨基联苯）', en: 'benzidine',
    formula: 'C₁₂H₁₂N₂', core: '联苯',
    smiles: 'C1=CC(=CC=C1C2=CC=C(C=C2)N)N',
    alias: ['4,4′-diaminobiphenyl', '4,4′-biphenyldiamine'],
    cof: ['NH2'], free: [],
    freeNote: '无侧基；联苯使孔道沿长轴拉长',
    why: '同样是"裸"连接体，但比 Pa-1 长一个苯环 → 孔道更大。做孔道尺寸梯度（Pa-1 → BD → 三联苯）时它是中间那一档。注意联苯的扭转角会影响骨架共平面性和荧光。',
    tags: ['延长孔道', '孔尺寸梯度'],
    papers: [{ t: '联苯型 C2 连接体（通用）', j: '—', doi: '' }]
  },
  {
    id: 'BD2OH', abbr: 'BD(OH)₂', role: 'C2', type: 'linker', conf: 'A', cas: '2373-98-0', span: 'M',
    cn: '3,3′-二羟基联苯胺', en: '3,3′-dihydroxybenzidine',
    formula: 'C₁₂H₁₂N₂O₂', core: '联苯（二羟基）',
    smiles: 'C1=CC(=C(C=C1C2=CC(=C(C=C2)N)O)O)N',
    cof: ['NH2'], free: ['OH'], oap: true,
    freeNote: '羟基位于氨基邻位 → 同样可走 β-酮烯胺；且两个羟基分处两个环，位阻更小',
    why: 'Pa-2OH 的"加长版"。当 Pa-2OH 的孔太小、客体进不去时，把二胺换成 BD(OH)₂ 就能在保留羟基化学的同时把孔放大。',
    tags: ['可后修饰', '扩大孔道', '邻羟基'],
    papers: [{ t: '羟基联苯胺型连接体（通用）', j: '—', doi: '' }]
  },
  {
    id: 'Bpy', abbr: 'Bpy-NH₂', role: 'C2', type: 'linker', conf: 'A', cas: '52382-48-6', span: 'M',
    cn: '5,5′-二氨基-2,2′-联吡啶', en: '5,5′-diamino-2,2′-bipyridine',
    formula: 'C₁₀H₁₀N₄', core: '联吡啶',
    smiles: 'C1=CC(=NC=C1N)C2=NC=C(C=C2)N',
    alias: ['2,2′-bipyridine-5,5′-diamine', '5,5′-diamino-2,2′-bipyridine'],
    cof: ['NH2'], free: ['PYR'],
    freeNote: '联吡啶的两个 N 朝内、不参与成键 → 天然的金属螯合位点（可配 Eu³⁺/Tb³⁺/Cu²⁺/Au³⁺）',
    why: '这是"成键基团与配位基团正交"的最干净范例：氨基在外侧成键，吡啶 N 在内侧朝孔道，两者互不干扰。若你要做 Ln³⁺ 功能化又不希望羧基带来的酸催化问题，联吡啶比羧基更温和。注：这也是你当前 CCOF 体系（Tp + Bpy 二胺）里的那个单体。',
    tags: ['金属螯合', '正交官能化', '稀土敏化', '手性体系常用'],
    papers: [{ t: '联吡啶型 COF 用于金属功能化（通用策略）', j: '—', doi: '' }]
  },
  {
    id: 'PyDA', abbr: 'PyDA', role: 'C2', type: 'linker', conf: 'A', cas: '4318-76-7', span: 'S',
    cn: '2,5-二氨基吡啶', en: '2,5-diaminopyridine',
    formula: 'C₅H₇N₃', core: '吡啶',
    smiles: 'C1=CC(=NC=C1N)N',
    alias: ['2,5-diaminopyridine', 'pyridine-2,5-diamine'],
    cof: ['NH2'], free: ['PYR'],
    freeNote: '环内吡啶 N 朝向孔道，与亚胺 N 共同构成"冠胺"配位口袋',
    why: '在 C6 + C2v 的异孔设计里，正是这类吡啶连接体与亚胺氮一起拼出了 C₂N 型冠胺孔——孔径恰好卡住 AuCl₄⁻。做库时它是"结构即功能"的代表：孔的形状本身就是吸附位点，不需要额外后修饰。2,5-位取代让环氮正好落在孔壁内侧，这是它比 3,5-异构体好用的原因。',
    tags: ['冠胺孔', 'AuCl₄⁻ 识别', '结构即功能', '金属配位'],
    papers: [
      { t: 'TpBpy（Tp + 2,5-二氨基吡啶）', j: 'J. Am. Chem. Soc. 2022, 144, 7822', doi: '10.1021/jacs.2c01814' },
      { t: '异孔 COF 的 C2v 吡啶类连接体（PDBD 同类）', j: 'Adv. Funct. Mater. 2026, 78013', doi: '' }
    ],
    caveat: '部分异孔工作用 PDBD / DFPT 等代号给出 C2v 单体，与本条的 2,5-二氨基吡啶不是同一个化合物，引用时按原文 SI 核对'
  },

  /* ========== C2 二醛 ========== */
  {
    id: 'PDA', abbr: 'PDA / TA', role: 'C2', type: 'linker', conf: 'A', cas: '623-27-8', span: 'S',
    cn: '对苯二甲醛', en: 'terephthalaldehyde',
    formula: 'C₈H₆O₂', core: '苯',
    smiles: 'C1=CC(=CC=C1C=O)C=O',
    alias: ['terephthalaldehyde', 'terephthaldehyde', 'p-phthalaldehyde', '1,4-phthalaldehyde', 'TPA', 'PBA', 'TP'],
    codeNote: '对苯二甲醛在文献里的代号并不统一：TPA / PBA / TP 最常见，TA 也见于闫冰组（TMT-TA 即 TMT + 对苯二甲醛）。本库沿用 id = PDA 是历史命名，注意与"文献里常把 PDA 指对苯二胺"区分开。',
    cof: ['CHO'], free: [],
    freeNote: '无侧基；与 TMT 走 Knoevenagel 得到全共轭 C=C 骨架',
    why: '最短的 C2 二醛，也是"极简骨架"的代表。与 TMT 搭配时得到 TMT-TA——无亚胺、全 sp² 共轭、荧光强，是闫冰组做高亮传感的骨架之一。',
    tags: ['最短连接体', 'C=C 骨架', '高荧光'],
    papers: [{ t: 'TMT-TA-COOH 检测 5-HT / 潜指纹', j: 'ACS Sustainable Chem. Eng. 2023', doi: '' }]
  },
  {
    id: 'DHTA', abbr: 'DHTA', role: 'C2', type: 'linker', conf: 'A', cas: '1951-36-6', span: 'S',
    cn: '2,5-二羟基对苯二甲醛', en: '2,5-dihydroxyterephthalaldehyde',
    formula: 'C₈H₆O₄', core: '苯（二羟基）',
    smiles: 'C1=C(C(=CC(=C1O)C=O)O)C=O',
    alias: ['2,5-dihydroxyterephthalaldehyde', '2,5-dihydroxy-1,4-benzenedicarboxaldehyde'],
    cof: ['CHO'], free: ['OH'], orthoOH: true,
    freeNote: '羟基在醛基邻位 → 与二胺缩合时自动走 β-酮烯胺，且羟基保留',
    why: '与 Pa-2OH 对称的"醛版手柄"：把邻羟基放在醛这一侧。意义在于——当你的功能基团必须放在胺单体上、又想要 β-酮烯胺稳定性时，就用 DHTA 提供邻羟基，胺单体可以完全自由设计。这个"邻羟基可以放在任一侧"的自由度是模块化的关键。',
    tags: ['邻羟基供体', 'β-酮烯胺', '解放胺单体'],
    papers: [{ t: '羟基醛型连接体（通用）', j: '—', doi: '' }]
  },
  {
    id: 'BPDA', abbr: 'BPDA', role: 'C2', type: 'linker', conf: 'A', cas: '66-98-8', span: 'M',
    cn: '4,4′-联苯二甲醛', en: '[1,1′-biphenyl]-4,4′-dicarbaldehyde',
    formula: 'C₁₄H₁₀O₂', core: '联苯',
    smiles: 'C1=CC(=CC=C1C=O)C2=CC=C(C=C2)C=O',
    cof: ['CHO'], free: [],
    freeNote: '无侧基，孔道加长版',
    why: '与 BD 配对的"长孔"方案。当需要容纳较大客体（如蛋白、染料、大环）时，从 PDA → BPDA 是最省事的一步放大。',
    tags: ['延长孔道', '大客体'],
    papers: [{ t: '联苯二醛（通用）', j: '—', doi: '' }]
  },
  {
    id: 'ThDA', abbr: 'ThDA', role: 'C2', type: 'linker', conf: 'A', cas: '932-95-6', span: 'S',
    cn: '2,5-噻吩二甲醛', en: 'thiophene-2,5-dicarbaldehyde',
    formula: 'C₆H₄O₂S', core: '噻吩',
    smiles: 'C1=C(SC(=C1)C=O)C=O',
    cof: ['CHO'], free: [],
    freeNote: '噻吩硫：soft 配位点，对 Au³⁺/Pd²⁺ 有亲和力；同时窄化带隙',
    why: '引入硫的少数"不生硬"的办法——硫在环内，不占侧基位置，却给了骨架软配位能力和更窄的带隙。做金回收/光催化时比后修饰接硫醇更稳定。',
    tags: ['含硫', '软配位', '窄带隙'],
    papers: [{ t: '噻吩类连接体（组内杂环系列）', j: '—', doi: '' }]
  },

  /* ========== 其他 ========== */
  {
    id: 'TAPA', abbr: 'TAPA', role: 'C3', type: 'node', conf: 'A', cas: '5981-09-9',
    cn: '三(4-氨基苯基)胺', en: 'tris(4-aminophenyl)amine',
    formula: 'C₁₈H₁₈N₄', core: '三苯胺',
    smiles: 'C1=CC(=CC=C1N)N(C2=CC=C(C=C2)N)C3=CC=C(C=C3)N',
    cof: ['NH2'], free: [],
    freeNote: '中心氮为富电子给体，强给电子性 + 空穴传输能力',
    why: '与 TAPB/TAPT 并列的第三个 C3 选择：三苯胺核是强给体，配强受体（如三嗪、芘甲基化后）能做出很强的 D–A 体系，适合光催化/光电。',
    tags: ['强给体', '空穴传输', 'D–A'],
    papers: [{ t: '三苯胺型 C3 节点（通用）', j: '—', doi: '' }]
  },
  {
    id: 'Pa2Br', abbr: 'Pa-2Br', role: 'C2', type: 'linker', conf: 'A', cas: '25462-61-7', span: 'S',
    cn: '2,5-二溴对苯二胺', en: '2,5-dibromobenzene-1,4-diamine',
    formula: 'C₆H₆Br₂N₂', core: '苯（二溴）',
    smiles: 'C1=C(C(=CC(=C1Br)N)Br)N',
    cof: ['NH2'], free: ['BR'],
    freeNote: '两个芳溴：Suzuki / Sonogashira / 氰化 / Arbuzov 磷酸化 / 锂化-硼化 的通用"接口"',
    why: '这是整个库里最重要的"转化枢纽"。溴本身对亚胺缩合完全惰性，所以你可以先老老实实做出高结晶度的 COF，再在孔壁上做 Pd 催化的任意衍生化——把"成骨架"和"上功能"在时间上彻底分开。闫冰组的 TpDBD-Phos 系列本质上就是这条路线的变体。',
    tags: ['后修饰枢纽', 'Suzuki 接口', 'Arbuzov 磷酸化', '先成骨架后上功能'],
    papers: [{ t: '卤代单体后修饰（组内磷酸化/偶联系列常用）', j: '—', doi: '' }]
  },
  {
    id: 'Crown', abbr: 'DAB18C6', role: 'C2', type: 'linker', conf: 'B', cas: '31406-52-7', span: 'L',
    cn: '4,4′-二氨基二苯并-18-冠-6', en: '4,4′-diaminodibenzo-18-crown-6',
    formula: 'C₂₀H₂₆N₂O₆', core: '二苯并冠醚',
    smiles: 'C1COC2=C(C=C(C=C2)N)OCCOCCOC3=C(C=C(C=C3)N)OCCO1',
    cof: ['NH2'], free: ['CROWN'],
    freeNote: '冠醚空腔：K⁺/Na⁺/NH₄⁺ 尺寸选择性识别，也可络合有机铵',
    why: '把"识别"做成结构的一部分：冠醚不是挂在侧链上的小分子，而是嵌在孔壁里的刚性单元，因此不会在循环中脱落。代价是单体体积大、溶解度差，成 COF 时结晶度普遍偏低。',
    tags: ['离子识别', '刚性大位阻', '位点不脱落'],
    papers: [{ t: '冠醚型 COF（碱金属/铵识别，同类策略）', j: '—', doi: '' }],
    caveat: '该类单体成 COF 的结晶度通常偏低，需按具体文献评估'
  },
  {
    id: 'BTCA', abbr: 'BTCA', role: 'C4', type: 'node', conf: 'A', cas: '14674-89-6',
    cn: '1,2,4,5-苯四甲醛', en: 'benzene-1,2,4,5-tetracarbaldehyde',
    formula: 'C₁₀H₆O₄', core: '苯',
    smiles: 'C1=C(C(=CC(=C1C=O)C=O)C=O)C=O',
    codeNote: '代号冲突提醒：本库的 BTCA 指四醛（C4）；但不少文献与单体代号表把 BTCA 用作 1,3,5-苯三甲醛（C3，本库 TFB）。用代号检索前先数醛基。',
    cof: ['CHO'], free: [],
    freeNote: '最小的四连接节点，孔道小但密度高',
    why: '当需要"高密度位点/小孔"而不是"大孔"时用它。与芘节点相比，BTCA 的骨架更紧凑，单位体积的活性位点更多——适合痕量吸附。',
    tags: ['小孔', '高位点密度', '四连接'],
    papers: [{ t: '四醛节点（通用）', j: '—', doi: '' }]
  },

  /* ============================================================
   * 以下为其他课题组 / 其他化学体系的代表单体
   * 目的：让"一元/二元/三元"三类体系都有真实分子可用，
   * 而不是只能拼闫冰组那一套 β-酮烯胺骨架。
   * ========================================================== */

  /* ---------- 硼酸酯体系（Yaghi）：一元自缩合 + 二元 ---------- */
  {
    id: 'BDBA', abbr: 'BDBA', role: 'C2', type: 'linker', conf: 'A', cas: '4612-26-4', span: 'S', selfLink: 'boroxine',
    cn: '1,4-苯二硼酸', en: 'benzene-1,4-diboronic acid',
    formula: 'C₆H₈B₂O₄', core: '苯',
    smiles: 'B(C1=CC=C(C=C1)B(O)O)(O)O',
    alias: ['benzene-1,4-diboronic acid'],
    cof: ['BOH2'], free: [],
    freeNote: '两个硼酸既可与儿茶酚成酯（二元），也可自身脱水成硼氧六环（一元）',
    why: '一元体系的标准范例：一个分子同时充当"节点"和"连接体"——三个硼酸缩成硼氧六环（三连接节点），苯撑就是连接体。Yaghi 的 COF-1 即由它独自成网。它同时是二元硼酸酯 COF 的连接体（配 HHTP 得 COF-5），所以这一个分子横跨一元与二元两种体系。',
    tags: ['一元自缩合', '硼氧六环', 'COF-1'],
    papers: [{ t: 'COF-1 / COF-5 的首次报道（硼酸自缩合与硼酸酯）', j: 'Science 2005, 310, 1166', doi: '10.1126/science.1116955' }]
  },
  {
    id: 'BPDBA', abbr: 'BPDBA', role: 'C2', type: 'linker', conf: 'A', cas: '4151-80-8', span: 'M', selfLink: 'boroxine',
    cn: '4,4′-联苯二硼酸', en: '[1,1′-biphenyl]-4,4′-diyldiboronic acid',
    formula: 'C₁₂H₁₂B₂O₄', core: '联苯',
    smiles: 'B(C1=CC=C(C=C1)C2=CC=C(C=C2)B(O)O)(O)O',
    cof: ['BOH2'], free: [],
    freeNote: '同 BDBA，但多一个苯环 → 孔道加长',
    why: '把 BDBA 拉长一档，用于 COF-10 系列。做孔尺寸梯度时这是硼酸酯体系里的"中档"；与 HHTP 搭配可把孔径从 COF-5 的 ~2.7 nm 放大到 ~3.4 nm。',
    tags: ['一元自缩合', '延长孔道', 'COF-10'],
    papers: [{ t: '硼酸酯 COF 的孔径扩展（COF-10 系列）', j: 'Science 2005, 310, 1166（同系列）', doi: '10.1126/science.1116955' }]
  },
  {
    id: 'HHTP', abbr: 'HHTP', role: 'C3', type: 'node', conf: 'A', cas: '4877-80-9', span: 'M',
    cn: '2,3,6,7,10,11-六羟基三亚苯', en: '2,3,6,7,10,11-hexahydroxytriphenylene',
    formula: 'C₁₈H₁₂O₆', core: '三亚苯（六羟基）',
    smiles: 'C1=C2C3=CC(=C(C=C3C4=CC(=C(C=C4C2=CC(=C1O)O)O)O)O)O',
    alias: ['2,3,6,7,10,11-hexahydroxytriphenylene', 'hexahydroxytriphenylene'],
    cof: ['CATECHOL'], free: [],
    freeNote: '三对邻二酚全部参与硼酸酯成键，成网后无游离羟基',
    why: '硼酸酯 COF 的"儿茶酚端"，与 HATP 是同一核的氧版本（HATP 给氨基、HHTP 给邻二酚）。除了配硼酸，它还能在成网后脱硼、与金属配位做成导电 COF——这是 Yaghi 组把 COF 从"绝缘多孔"推向"半导体"的关键一步。',
    tags: ['儿茶酚', '硼酸酯', '导电 COF 前体', '三亚苯核'],
    papers: [{ t: 'COF-5（HHTP + BDBA）', j: 'Science 2005, 310, 1166', doi: '10.1126/science.1116955' }]
  },
  {
    id: 'TBPM', abbr: 'TBPM', role: 'C4t', type: 'node', conf: 'A', cas: '153035-55-3', span: 'M', selfLink: 'boroxine',
    cn: '四(4-硼酸苯基)甲烷', en: 'tetrakis(4-boronylphenyl)methane',
    formula: 'C₂₅H₂₄B₄O₈', core: '四苯基甲烷（四面体）',
    smiles: 'B(C1=CC=C(C=C1)C(C2=CC=C(C=C2)B(O)O)(C3=CC=C(C=C3)B(O)O)C4=CC=C(C=C4)B(O)O)(O)O',
    cof: ['BOH2'], free: [],
    freeNote: '四个硼酸全部成键；中心 sp³ 碳提供四面体顶点',
    why: '3D 硼酸酯 COF 的代表（COF-102 型）。一元体系里唯一的"立体"选项：四面体节点自缩合成 ctn 网络，密度极低（0.41 g/cm³）、比表面积超过 3000 m²/g。做气体储存时一元 3D 比 2D 更有意义，因为孔是三维连通的。',
    tags: ['一元自缩合', '3D ctn', '超低密度', 'COF-102'],
    papers: [{ t: '3D 硼酸酯 COF（COF-102/103）', j: 'Science 2007, 316, 268', doi: '10.1126/science.1139915' }]
  },

  /* ---------- 卟啉体系（Jiang / 通用） ---------- */
  {
    id: 'TAPP', abbr: 'TAPP', role: 'C4', type: 'node', conf: 'A', cas: '22112-84-1', span: 'M',
    cn: '5,10,15,20-四(4-氨基苯基)卟啉', en: '5,10,15,20-tetrakis(4-aminophenyl)porphyrin',
    formula: 'C₄₄H₃₄N₈', core: '卟啉',
    smiles: 'C1=CC(=CC=C1C2=C3C=CC(=C(C4=NC(=C(C5=CC=C(N5)C(=C6C=CC2=N6)C7=CC=C(C=C7)N)C8=CC=C(C=C8)N)C=C4)C9=CC=C(C=C9)N)N3)N',
    alias: ['5,10,15,20-tetrakis(4-aminophenyl)porphyrin', '四(4-氨基苯基)卟啉'],
    cof: ['NH2'], free: [],
    freeNote: '卟啉中心两个 N–H 可金属化（Zn²⁺/Fe²⁺/Co²⁺），是天然的催化/光敏中心',
    why: '卟啉节点是光催化与氧还原的"标配"：吸光范围覆盖整个可见区、激发态寿命长、中心金属可换。四个氨基成网后，卟啉核恰好立在孔道中央，每个孔就是一个独立的反应器。与芘节点相比，它的功能来自核本身而不需要后修饰。',
    tags: ['卟啉', '光催化', '可金属化', '四连接'],
    papers: [{ t: '卟啉基 COF（COF-366 系列）用于光催化/电催化', j: '—', doi: '' }]
  },
  {
    id: 'TFPP', abbr: 'TFPP', role: 'C4', type: 'node', conf: 'A', cas: '150805-46-2', span: 'M',
    cn: '5,10,15,20-四(4-甲酰基苯基)卟啉', en: '5,10,15,20-tetrakis(4-formylphenyl)porphyrin',
    formula: 'C₄₈H₃₀N₄O₄', core: '卟啉',
    smiles: 'C1=CC(=CC=C1C=O)C2=C3C=CC(=C(C4=NC(=C(C5=CC=C(N5)C(=C6C=CC2=N6)C7=CC=C(C=C7)C=O)C8=CC=C(C=C8)C=O)C=C4)C9=CC=C(C=C9)C=O)N3',
    alias: ['5,10,15,20-tetrakis(4-formylphenyl)porphyrin'],
    cof: ['CHO'], free: [],
    freeNote: '卟啉中心可后金属化；醛基成网后无残留',
    why: 'TAPP 的"镜像"（醛代替胺）。当你的功能基团必须放在二胺上时就用它——比如要在孔壁上挂手性二胺或联吡啶，TFPP 提供醛端，胺端完全自由。',
    tags: ['卟啉', '醛端节点', '配对自由度高'],
    papers: [{ t: '卟啉 COF（醛端节点）', j: '—', doi: '' }]
  },

  /* ---------- 3D 亚胺（Yaghi） ---------- */
  {
    id: 'TAM', abbr: 'TAM', role: 'C4t', type: 'node', conf: 'A', cas: '60532-63-0', span: 'M',
    cn: '四(4-氨基苯基)甲烷', en: 'tetrakis(4-aminophenyl)methane',
    formula: 'C₂₅H₂₄N₄', core: '四苯基甲烷（四面体）',
    smiles: 'C1=CC(=CC=C1C(C2=CC=C(C=C2)N)(C3=CC=C(C=C3)N)C4=CC=C(C=C4)N)N',
    alias: ['tetrakis(4-aminophenyl)methane', 'tetra(p-aminophenyl)methane', '四(4-氨基苯基)甲烷'],
    cof: ['NH2'], free: [],
    freeNote: '四个氨基成键；中心 sp³ 碳使四个苯环呈四面体排布',
    why: '3D 亚胺 COF 的标准节点（COF-300）。它的价值在于"孔道有手性"：dia 网络的螺旋孔道本身是手性的，即使单体全为 achiral，也可能得到手性骨架——这是做手性分离/不对称催化的一条非手性单体路线，和你正在做的 CCOF 正好互为对照。',
    tags: ['3D dia', '四面体节点', '手性螺旋孔道', 'COF-300'],
    papers: [{ t: 'COF-300（TAM + 对苯二甲醛）', j: 'J. Am. Chem. Soc. 2009, 131, 4570', doi: '10.1021/ja8096256' }]
  },

  /* ---------- 聚酰亚胺（通用 / 朱广山系） ---------- */
  {
    id: 'PMDA', abbr: 'PMDA', role: 'C2', type: 'linker', conf: 'A', cas: '89-32-7', span: 'S',
    cn: '均苯四甲酸二酐', en: 'pyromellitic dianhydride',
    formula: 'C₁₀H₂O₆', core: '苯（二酐）',
    smiles: 'C1=C2C(=CC3=C1C(=O)OC3=O)C(=O)OC2=O',
    alias: ['pyromellitic dianhydride'],
    cof: ['ANHYDRIDE'], free: [],
    freeNote: '两个酸酐与二胺缩合成酰亚胺五元环，无残留基团',
    why: '酰亚胺 COF 的连接体。两个酸酐各与一个氨基缩合成五元酰亚胺环，所以它是"双官能"而不是四官能——配 C3 三胺（TAPT/TAPB）即得 hcb 网。相比亚胺键，酰亚胺键在强酸、强碱、常见有机溶剂里几乎不水解；代价是缩合温度高（150–200 °C）。',
    tags: ['酰亚胺', '耐强酸强碱', '高温缩合', '双官能连接体'],
    papers: [{ t: '聚酰亚胺 COF（PMDA + 三胺/二胺）', j: '—', doi: '' }]
  },

  /* ---------- 手性二胺（CCOF 体系，Cui / Jiang） ---------- */
  {
    id: 'DACH', abbr: 'DACH', role: 'C2', type: 'linker', conf: 'A', cas: '20439-47-8', span: 'S', chiral: true,
    cn: '(1R,2R)-1,2-二氨基环己烷', en: '(1R,2R)-cyclohexane-1,2-diamine',
    formula: 'C₆H₁₄N₂', core: '环己烷（手性）',
    smiles: 'C1CC[C@H]([C@@H](C1)N)N',
    alias: ['1,2-diaminocyclohexane'],
    cof: ['NH2'], free: [],
    freeNote: '两个氨基成键；环己烷的 C₂ 对称轴把手性传给整个骨架',
    why: '最"轻"的手性来源：不含芳环、只有一个手性环己烷。与三醛（Tp/TFB）缩合后，手性通过 C=N 的扭转传递到骨架，是 CCOF 里最常见的构筑单元之一。它的缺点也很清楚——脂肪族、无 π 体系，骨架共轭中断、荧光弱，所以做手性识别而不是做发光。',
    tags: ['手性', 'C₂ 对称', '脂肪族', 'CCOF 常用'],
    papers: [{ t: '手性共价有机框架（CCOF）的手性二胺路线', j: '—', doi: '' }]
  },
  {
    id: 'BINAM', abbr: 'BINAM', role: 'C2', type: 'linker', conf: 'A', cas: '4488-22-6', span: 'L', chiral: true,
    cn: '1,1′-联萘-2,2′-二胺', en: '1,1′-binaphthyl-2,2′-diamine',
    formula: 'C₂₀H₁₆N₂', core: '联萘（手性）',
    smiles: 'C1=CC=C2C(=C1)C=CC(=C2C3=C(C=CC4=CC=CC=C43)N)N',
    cof: ['NH2'], free: [],
    freeNote: '联萘的轴手性（R/S）固定，成网后构型不变；联萘核有强 π–π 堆叠',
    why: '比 DACH 更强的在手性：联萘轴手性构型稳定、可长期循环使用，且联萘核有荧光和 π 堆积能力——既能做手性识别，也能做 CPL/圆偏振发光。代价是单体体积大、两个萘环的扭转使骨架不易共平面，结晶度通常低于 DACH 体系。',
    tags: ['轴手性', 'CPL 候选', '大位阻', '联萘'],
    papers: [{ t: '联萘基手性 COF 用于不对称催化/手性识别', j: '—', doi: '' }],
    caveat: '手性 COF 的绝对构型与骨架层堆叠方式（ABC/AA）需按具体文献的 CD 与 PXRD 共同确认'
  },

  /* ---------- C=C / 炔键体系 ---------- */
  {
    id: 'PDAN', abbr: 'PDAN', role: 'C2', type: 'linker', conf: 'A', cas: '622-75-3', span: 'S',
    cn: '1,4-苯二乙腈', en: '2,2′-(1,4-phenylene)diacetonitrile',
    formula: 'C₁₀H₈N₂', core: '苯',
    smiles: 'C1=CC(=CC=C1CC#N)CC#N',
    cof: ['CH2CN'], free: [],
    freeNote: '两个活性亚甲基与醛缩合成氰基乙烯基（–C=C(CN)–）',
    why: '氰基乙烯基连接的必备单体：生成的 C=C 键上挂一个氰基，既是强吸电子基（窄带隙）又是氢键受体。与 Knoevenagel 的 TMT 路线相比，它不需要三嗪那样的刚性核，骨架更"软"、更容易做成膜。',
    tags: ['氰基乙烯基', '窄带隙', '全共轭'],
    papers: [{ t: '氰基乙烯基连接 COF', j: '—', doi: '' }]
  },
  {
    id: 'TEB', abbr: 'TEB', role: 'C3', type: 'node', conf: 'A', cas: '7567-63-7', span: 'S',
    cn: '1,3,5-三乙炔基苯', en: '1,3,5-triethynylbenzene',
    formula: 'C₁₂H₆', core: '苯',
    smiles: 'C#CC1=CC(=CC(=C1)C#C)C#C',
    cof: ['ALKYNE'], free: [],
    freeNote: '三个端炔与芳卤偶联；炔键保持线性、不引入额外位阻',
    why: '炔键 COF 的节点。炔键是"最细"的连接方式——不增加孔壁厚度，因此同样拓扑下孔径最大，且全 sp/sp² 共轭使骨架导电。缺点是端炔易发生 Glaser 自偶联（同分子间成二炔），投料时通常要过量芳卤并缓慢滴加以抑制。',
    tags: ['炔键', '最大孔径', 'sp 共轭', '需抑制自偶联'],
    papers: [{ t: 'Sonogashira 偶联型 COF', j: '—', doi: '' }]
  },
  {
    id: 'DBB', abbr: 'DBB', role: 'C2', type: 'linker', conf: 'A', cas: '106-37-6', span: 'S',
    cn: '1,4-二溴苯', en: '1,4-dibromobenzene',
    formula: 'C₆H₄Br₂', core: '苯',
    smiles: 'C1=CC(=CC=C1Br)Br',
    cof: ['BR'], free: [],
    freeNote: '两个芳溴为偶联位点；若只反应一个溴，另一个可留作后修饰（需控制化学计量）',
    why: '与 TEB 配对的"卤端"，也是炔键体系里最短的连接体。它提醒一件事：溴在亚胺体系里是惰性侧基（见 Pa-2Br），在 Sonogashira 体系里却是成键基团——同一个基团在不同连接化学里的角色完全相反，这正是模块化必须绑定"连接键"而不能只看基团的原因。',
    tags: ['芳卤', 'Sonogashira 底物', '角色依体系而变'],
    papers: [{ t: 'Sonogashira 偶联型 COF', j: '—', doi: '' }]
  },

  /* ---------- 大孔 C3 醛 / 三嗪自缩合 ---------- */
  {
    id: 'TFPB', abbr: 'TFPB', role: 'C3', type: 'node', conf: 'A', cas: '118688-53-2', span: 'M',
    cn: '1,3,5-三(4-甲酰基苯基)苯', en: '1,3,5-tris(4-formylphenyl)benzene',
    formula: 'C₂₇H₁₈O₃', core: '苯（三苯基）',
    smiles: 'C1=CC(=CC=C1C=O)C2=CC(=CC(=C2)C3=CC=C(C=C3)C=O)C4=CC=C(C=C4)C=O',
    alias: ['1,3,5-tris(4-formylphenyl)benzene', '1,3,5-tris(p-formylphenyl)benzene'],
    cof: ['CHO'], free: [],
    freeNote: '无侧基；三个苯环把醛端推远，孔径显著大于 TFB',
    why: 'Tp/TFB 的"放大版"：同样是三醛，但每个醛多隔一个苯环，孔径从 ~1.8 nm 提到 ~2.7 nm。当你要装酶、染料或大环客体、而 Tp 的孔又塞不进去时，这是不改变化学性质、只改变尺寸的最直接替换。',
    tags: ['大孔', '三连接', '尺寸放大', '裸骨架'],
    papers: [{ t: '大孔 hcb COF（TFPB + 二胺）', j: '—', doi: '' }]
  },
  {
    id: 'DCB', abbr: 'DCB', role: 'C2', type: 'linker', conf: 'A', cas: '623-26-7', span: 'S', selfLink: 'triazine',
    cn: '1,4-二氰基苯', en: 'terephthalonitrile',
    formula: 'C₈H₄N₂', core: '苯',
    smiles: 'C1=CC(=CC=C1C#N)C#N',
    cof: ['CN'], free: [],
    freeNote: '氰基在离子热条件下三聚成三嗪环，无残留',
    why: '一元三嗪体系（CTF-1）的单体：三个氰基在 ZnCl₂ 中聚成三嗪环，三嗪环即节点、苯撑即连接体。这条路线的特点是"极耐"，400 °C 离子热做出来的骨架在强酸、强碱、有机溶剂中都不分解，代价是完全无定形或半结晶、且比表面偏低。',
    tags: ['一元自缩合', '三嗪', 'CTF-1', '极端稳定'],
    papers: [{ t: 'CTF-1（离子热三嗪聚合）', j: 'Angew. Chem. Int. Ed. 2008, 47, 3450', doi: '10.1002/anie.200705710' }],
    caveat: '离子热法产物结晶度低，PXRD 常仅见宽峰；需按具体文献判断是否属"晶态 COF"'
  },
  /* ============================================================
   * 扩充批：补足"节点种类 / 孔尺寸 / 连接化学"三条轴的缺口
   * 每条 CAS 均经 PubChem 交叉核对（校验位通过）
   * ========================================================== */

  /* ---------- 三嗪 / 三苯胺：C3 节点 ---------- */
  {
    id: 'TFPT', abbr: 'TFPT', role: 'C3', type: 'node', conf: 'A', cas: '443922-06-3',
    cn: '2,4,6-三(4-甲酰基苯基)-1,3,5-三嗪',
    en: '2,4,6-tris(4-formylphenyl)-1,3,5-triazine',
    formula: 'C₂₄H₁₅N₃O₃', core: '三嗪（三苯基）',
    smiles: 'C1=CC(=CC=C1C=O)C2=NC(=NC(=N2)C3=CC=C(C=C3)C=O)C4=CC=C(C=C4)C=O',
    alias: ['4,4′,4′′-(1,3,5-triazine-2,4,6-triyl)tribenzaldehyde', '2,4,6-tris(4-formylphenyl)-1,3,5-triazine', 'Tz', '4,4′,4′′-(1,3,5-三嗪-2,4,6-三基)三苯甲醛'],
    cof: ['CHO'], free: ['TRI_N'],
    freeNote: '三嗪环三个 N 保留：配位 / 质子化位点，同时给骨架强吸电子性',
    why: 'TAPT 的"镜像"——同样是三嗪核，但把氨基换成醛。它的用途很具体：当你的功能基团必须长在二胺上（手性二胺、联吡啶二胺、冠醚二胺）时，用 TFPT 提供醛端，胺端就完全自由。三嗪核使骨架成为电子受体，配富电子二胺能拿到很强的 D–A 发光。',
    tags: ['三嗪节点', '醛端', 'D–A', '配对自由度高'],
    papers: [{ t: '三嗪类醛端节点（D–A 型 COF 通用）', j: '—', doi: '' }]
  },
  {
    id: 'TFPA', abbr: 'TFPA', role: 'C3', type: 'node', conf: 'A', cas: '119001-43-3',
    cn: '三(4-甲酰基苯基)胺', en: 'tris(4-formylphenyl)amine',
    formula: 'C₂₁H₁₅NO₃', core: '三苯胺',
    smiles: 'C1=CC(=CC=C1C=O)N(C2=CC=C(C=C2)C=O)C3=CC=C(C=C3)C=O',
    alias: ['tris(4-formylphenyl)amine', '4,4′,4′′-trinitrilotribenzaldehyde'],
    cof: ['CHO'], free: [],
    freeNote: '中心氮为强给电子体，成网后仍位于节点中心，是骨架的内建给体',
    why: '三苯胺核的三醛版本，与 TAPA（三胺）成对。相比 TFB（纯苯核），它的价值在于"给体在节点上"：配三嗪或芘类受体即构成 D–A 骨架，空穴传输能力让它在光电/光催化场景比裸苯节点更有优势。',
    tags: ['强给体', '空穴传输', '醛端节点', '光电'],
    papers: [{ t: '三苯胺型 C3 节点（光电 COF）', j: '—', doi: '' }]
  },

  /* ---------- 硼酸酯：三连接节点 ---------- */
  {
    id: 'TBTB', abbr: 'TBTB', role: 'C3', type: 'node', conf: 'A', cas: '89641-21-4',
    cn: '1,3,5-苯三硼酸', en: 'benzene-1,3,5-triyltriboronic acid',
    formula: 'C₆H₉B₃O₆', core: '苯',
    smiles: 'B(C1=CC(=CC(=C1)B(O)O)B(O)O)(O)O',
    alias: ['benzene-1,3,5-triyltriboronic acid'],
    cof: ['BOH2'], free: [], selfLink: 'boroxine',
    freeNote: '三个硼酸：可自缩合成硼氧六环（一元），也可与儿茶酚成酯（二元）',
    why: '硼酸酯体系里的"三连接节点"。它与 HHTP 配对给 hcb 而不是 sql——同为硼酸酯化学，节点官能度决定拓扑。它也提醒一件事：硼酸既能当节点（3 个 B(OH)₂）又能当连接体（2 个），同一个基团在不同分子上角色完全不同。',
    tags: ['硼酸酯', '三连接', '一元/二元通用'],
    papers: [{ t: '硼酸酯 COF 的三连接节点', j: '—', doi: '' }]
  },

  /* ---------- 3D：四面体醛 ---------- */
  {
    id: 'TFPM', abbr: 'TFPM', role: 'C4t', type: 'node', conf: 'A', cas: '617706-61-3',
    cn: '四(4-甲酰基苯基)甲烷', en: 'tetrakis(4-formylphenyl)methane',
    formula: 'C₂₉H₂₀O₄', core: '四苯基甲烷（四面体）',
    smiles: 'C1=CC(=CC=C1C=O)C(C2=CC=C(C=C2)C=O)(C3=CC=C(C=C3)C=O)C4=CC=C(C=C4)C=O',
    cof: ['CHO'], free: [],
    freeNote: '四个醛成键；中心 sp³ 碳提供四面体顶点',
    why: 'TAM 的"镜像"（醛代替胺），是 dia 网络的醛端版本。做 3D 手性孔道时这是必要的一半：手性单元（DACH、BINAM、氨基酸衍生物）基本都带氨基，所以想把手性放进 3D 骨架，节点必须是醛。这一点在库里很关键——它让"手性 + 3D"从不可能变成可配。',
    tags: ['3D dia', '四面体', '醛端', '手性骨架配对'],
    papers: [{ t: '四面体四醛节点（3D 亚胺 COF）', j: '—', doi: '' }]
  },

  /* ---------- C2 二胺：孔尺寸与孔壁电子结构 ---------- */
  {
    id: 'DATP', abbr: 'DATP', role: 'C2', type: 'linker', conf: 'A', cas: '3365-85-3', span: 'L',
    cn: '4,4″-二氨基对三联苯', en: '4,4″-diamino-p-terphenyl',
    formula: 'C₁₈H₁₆N₂', core: '三联苯',
    smiles: 'C1=CC(=CC=C1C2=CC=C(C=C2)N)C3=CC=C(C=C3)N',
    alias: ['4,4′′-diamino-p-terphenyl', 'diamino-p-terphenyl'],
    cof: ['NH2'], free: [],
    freeNote: '无侧基；三联苯把孔道拉到 Pa-1 的三倍长',
    why: '孔尺寸梯度的最长档（Pa-1 → BD → DATP）。但要说清代价：一味拉长连接体会让骨架柔性上升、层间穿插增加，DATP 体系的 BET 往往反而不如 BD 体系。真想要大孔，优先换节点（TFPB）而不是拉长连接体。',
    tags: ['延长孔道', '孔尺寸梯度', '大客体', '柔性上升'],
    papers: [{ t: '长链 C2 二胺（大孔 hcb）', j: '—', doi: '' }]
  },
  {
    id: 'DAN', abbr: 'DAN', role: 'C2', type: 'linker', conf: 'A', cas: '2243-62-1', span: 'S',
    cn: '1,5-二氨基萘', en: 'naphthalene-1,5-diamine',
    formula: 'C₁₀H₁₀N₂', core: '萘',
    smiles: 'C1=CC2=C(C=CC=C2N)C(=C1)N',
    cof: ['NH2'], free: [],
    freeNote: '无侧基；萘核比苯多一个环，π 面积更大',
    why: '官能团与 Pa-1 完全相同、只把苯换成萘。这类"同官能团、不同 π 核"的替换是研究 π–π 堆叠与发光的干净对照——孔径几乎不变，但层间距和荧光行为会明显不同，归因比换官能团清楚得多。',
    tags: ['萘核', 'π 堆叠', '对照实验', '同官能团替换'],
    papers: [{ t: '萘基 C2 连接体', j: '—', doi: '' }]
  },
  {
    id: 'DAT', abbr: 'DAT', role: 'C2', type: 'linker', conf: 'A', cas: '95-70-5', span: 'S',
    cn: '2,5-二氨基甲苯', en: '2,5-diaminotoluene',
    formula: 'C₇H₁₀N₂', core: '苯（甲基）',
    smiles: 'CC1=C(C=CC(=C1)N)N',
    cof: ['NH2'], free: ['CH3'],
    freeNote: '甲基朝孔道：σ–π 超共轭、轻微位阻，在 Knoevenagel 条件下则变成连接基',
    why: 'Pa-1 上加一个甲基的最小改动，价值在"微扰实验"：孔结构几乎不变，只改孔壁电子密度，因此任何性能差异都能较干净地归因到甲基。注意甲基的双重身份——亚胺体系里它是稳定侧基，Knoevenagel 体系里它会被消耗成 C=C。',
    tags: ['甲基微扰', 'σ–π 超共轭', '最小改动对照'],
    papers: [{ t: '甲基取代 C2 二胺（微扰对照）', j: '—', doi: '' }]
  },
  {
    id: 'ODA', abbr: 'ODA', role: 'C2', type: 'linker', conf: 'A', cas: '101-80-4', span: 'M',
    cn: '4,4′-二氨基二苯醚', en: '4,4′-oxydianiline',
    formula: 'C₁₂H₁₂N₂O', core: '二苯醚',
    smiles: 'C1=CC(=CC=C1N)OC2=CC=C(C=C2)N',
    cof: ['NH2'], free: [],
    freeNote: '醚氧朝孔道：弱氢键受体、可轻微配位，同时给骨架柔性',
    why: '与 BD 等长，但中间换成醚氧：孔径几乎不变，孔壁极性明显提高。水相吸附时润湿性比纯烃连接体好；代价是醚键让两个苯环可自由旋转，骨架柔性上升、结晶度下降——这也正是聚酰亚胺 COF 里 ODA 常给出半结晶产物的原因。',
    tags: ['醚键', '亲水孔壁', '柔性连接体'],
    papers: [{ t: '醚键 C2 二胺（聚酰亚胺/亚胺 COF 常用）', j: '—', doi: '' }]
  },
  {
    id: 'DDS', abbr: 'DDS', role: 'C2', type: 'linker', conf: 'A', cas: '80-08-0', span: 'M',
    cn: '4,4′-二氨基二苯砜', en: '4,4′-diaminodiphenyl sulfone',
    formula: 'C₁₂H₁₂N₂O₂S', core: '二苯砜',
    smiles: 'C1=CC(=CC=C1N)S(=O)(=O)C2=CC=C(C=C2)N',
    cof: ['NH2'], free: [],
    freeNote: '砜基强吸电子、耐氧化，让孔壁呈明显极性但整体不带电',
    why: '砜基是少见的"化学惰性 + 强极性"组合：不像磺酸那样改变体系酸度，却能把孔壁极化。做 CO₂ 吸附或极性小分子识别时，这种"极性但不带电"的孔壁比磺酸可控——磺酸会干扰缩合平衡，砜基不会。',
    tags: ['极性孔壁', 'CO₂ 吸附', '化学惰性', '耐氧化'],
    papers: [{ t: '砜基 C2 二胺', j: '—', doi: '' }]
  },
  {
    id: 'DCz', abbr: 'DCz', role: 'C2', type: 'linker', conf: 'A', cas: '86-71-5', span: 'M',
    cn: '3,6-二氨基咔唑', en: '9H-carbazole-3,6-diamine',
    formula: 'C₁₂H₁₁N₃', core: '咔唑',
    smiles: 'C1=CC2=C(C=C1N)C3=C(N2)C=CC(=C3)N',
    cof: ['NH2'], free: [],
    freeNote: '咔唑 N–H 朝孔道：氢键给体、碱性下可去质子化；核本身是强给体',
    why: '咔唑是光电领域最常用的空穴传输单元，做进主链的好处是"给体在骨架里"而非后修饰上去。缺点也很明确：强给电子的咔唑会把电子交给亚胺键，光致电子转移可能把荧光几乎淬灭——想做发光就别选它，想做光电/导电它很合适。',
    tags: ['咔唑', '空穴传输', '强给体', '可能淬灭发光'],
    papers: [{ t: '咔唑基 C2 连接体（光电 COF）', j: '—', doi: '' }]
  },
  {
    id: 'DAAQ', abbr: 'DAAQ', role: 'C2', type: 'linker', conf: 'A', cas: '131-14-6', span: 'M',
    cn: '2,6-二氨基蒽醌', en: '2,6-diaminoanthraquinone',
    formula: 'C₁₄H₁₀N₂O₂', core: '蒽醌（氧化还原活性）',
    smiles: 'C1=CC2=C(C=C1N)C(=O)C3=C(C2=O)C=C(C=C3)N',
    alias: ['2,6-diaminoanthraquinone'],
    cof: ['NH2'], free: ['QUINONE'],
    freeNote: '蒽醌的两个羰基可逆接受电子（2e⁻/2H⁺），是骨架内建的氧化还原位点',
    why: '把"氧化还原活性"做进骨架、而不是后修饰挂上去的少数单体之一，DAAQ-TFP 是超级电容器与电致变色的标准体系。但要清楚它的双面性：氨基接在缺电子的蒽醌环上，亲核性比苯二胺弱很多，缩合明显更慢、结晶度普遍偏低，通常得延长到 3–5 天。',
    tags: ['氧化还原', '超级电容器', '缺电子胺', '缩合慢'],
    papers: [{ t: 'DAAQ-TFP：赝电容型 β-酮烯胺 COF', j: 'J. Am. Chem. Soc. 2013, 135, 16821', doi: '10.1021/ja409438p' }],
    caveat: '蒽醌环上氨基亲核性弱，实际多需 3–5 d 或更高温度才能得到可分辨的 PXRD 峰'
  },
  {
    id: 'AZO', abbr: 'AZO', role: 'C2', type: 'linker', conf: 'A', cas: '538-41-0', span: 'L',
    cn: '4,4′-二氨基偶氮苯', en: '4,4′-diaminoazobenzene',
    formula: 'C₁₂H₁₂N₄', core: '偶氮苯（光响应）',
    smiles: 'C1=CC(=CC=C1N)N=NC2=CC=C(C=C2)N',
    alias: ['azobenzene-4,4′-diamine', '偶氮苯二胺'],
    cof: ['NH2'], free: ['AZO'],
    freeNote: '偶氮基 –N=N– 可逆光异构（trans↔cis），是骨架主链上的光开关',
    why: '把光响应做进主链：365 nm 下 trans→cis 使连接体长度缩短约 30%，孔道随之收缩，可做光控吸附/释放。与"后修饰挂偶氮侧基"相比，主链偶氮的构型变化直接改孔径，响应更强；代价是反复异构会疲劳、cis 态降低骨架有序度。',
    tags: ['光响应', '光控孔径', 'trans–cis', '按需释放'],
    papers: [{ t: '主链偶氮 COF 的光控吸附', j: '—', doi: '' }],
    caveat: '主链偶氮反复光异构会累积降低结晶度，循环次数有限；合成与存放需避光'
  },
  {
    id: 'DAB', abbr: 'DAB', role: 'C2', type: 'linker', conf: 'A', cas: '91-95-2', span: 'M',
    cn: '3,3′-二氨基联苯胺（3,3′,4,4′-四氨基联苯）',
    en: '3,3′-diaminobenzidine',
    formula: 'C₁₂H₁₄N₄', core: '联苯（四氨基）',
    smiles: 'C1=CC(=C(C=C1C2=CC(=C(C=C2)N)N)N)N',
    cof: ['NH2'], free: ['NH2'],
    freeNote: '四个氨基：两个成键、两个可游离（与 TAB 同理，选择性难完全控制）',
    why: '与 TAB 同类的"氨基冗余"单体，但更长、位点更分散。它在生化里更常见的身份是 DAB 显色底物，作为 COF 单体时价值在于提供高密度游离胺——适合接醛基探针或螯合金属，代价同样是"哪两个氨基先反应"难以完全控制，通常得到部分功能化的骨架。',
    tags: ['氨基冗余', '高密位点', '需控制选择性'],
    papers: [{ t: '四氨基联苯型单体（高密胺孔壁）', j: '—', doi: '' }]
  },
  {
    id: 'DABA', abbr: 'DABA', role: 'C2', type: 'linker', conf: 'A', cas: '610-74-2', span: 'S',
    cn: '2,5-二氨基苯甲酸', en: '2,5-diaminobenzoic acid',
    formula: 'C₇H₈N₂O₂', core: '苯（羧基）',
    smiles: 'C1=CC(=C(C=C1N)C(=O)O)N',
    cof: ['NH2'], free: ['COOH'],
    freeNote: '羧基朝孔道：配位金属、静电吸附、可酰胺化；但只有一个，位点密度低于 Pa-2COOH',
    why: 'Pa-2COOH 的单羧基版本。差别不只是数量：单羧基意味着孔壁上羧基是孤立分布而非成对，做金属配位时不会出现双齿螯合的竞争，单点位发光更干净。另外它便宜得多，适合先做可行性验证再换双羧基。',
    tags: ['单羧基', '孤立位点', '廉价', '可行性验证'],
    papers: [{ t: '单羧基 C2 二胺（稀土配位）', j: '—', doi: '' }]
  },

  /* ---------- 联吡啶：配位位点的两种朝向 ---------- */
  {
    id: 'BPyDA', abbr: 'BPyDA', role: 'C2', type: 'linker', conf: 'A', cas: '18511-69-8', span: 'S',
    cn: '4,4′-二氨基-2,2′-联吡啶', en: '4,4′-diamino-2,2′-bipyridine',
    formula: 'C₁₀H₁₀N₄', core: '联吡啶',
    smiles: 'C1=CN=C(C=C1N)C2=NC=CC(=C2)N',
    cof: ['NH2'], free: ['PYR'],
    freeNote: '联吡啶 N 朝孔道；与 5,5′-异构体相比，N 与氨基的相对距离不同',
    why: 'Bpy-NH₂ 的异构体：氨基在 4,4′ 位、吡啶 N 仍在 2,2′ 位。差别只在相对距离，但影响很实际——成网后 N 的可及性和配位几何都变了。做金属负载时值得与 5,5′ 版并列试，常常一个配得上、另一个被骨架挡住。',
    tags: ['联吡啶', '金属螯合', '异构体对照'],
    papers: [{ t: '联吡啶二胺异构体（配位 COF）', j: '—', doi: '' }]
  },
  {
    id: 'BpyDA', abbr: 'Bpy-DA', role: 'C2', type: 'linker', conf: 'A', cas: '135822-72-9', span: 'S',
    cn: '2,2′-联吡啶-5,5′-二甲醛', en: '2,2′-bipyridine-5,5′-dicarbaldehyde',
    formula: 'C₁₂H₈N₂O₂', core: '联吡啶（醛端）',
    smiles: 'C1=CC(=NC=C1C=O)C2=NC=C(C=C2)C=O',
    alias: ['2,2′-bipyridine-5,5′-dicarbaldehyde', '2,2′-bipyridyl-5,5′-dialdehyde', '2,2′-bipyridine-5,5′-dicarboxaldehyde'],
    cof: ['CHO'], free: ['PYR'],
    freeNote: '联吡啶 N 不参与缩合，成网后是孔壁上的螯合位点',
    why: 'Bpy-NH₂ 的"镜像"（醛代替胺）。它的组合价值最高：当功能基团必须放在二胺上（手性二胺、冠醚二胺、偶氮二胺）时，用它提供醛端，就能同时保留联吡啶的配位能力——这是把"手性"与"金属配位"放进同一骨架最省事的做法。',
    tags: ['联吡啶', '醛端', '手性+配位双功能'],
    papers: [{ t: '联吡啶二醛（双功能 COF）', j: '—', doi: '' }]
  },

  /* ---------- 噻吩：窄带隙 ---------- */
  {
    id: 'BTDCA', abbr: 'BTDCA', role: 'C2', type: 'linker', conf: 'A', cas: '32364-72-0', span: 'M',
    cn: '2,2′-联噻吩-5,5′-二甲醛', en: '[2,2′-bithiophene]-5,5′-dicarbaldehyde',
    formula: 'C₁₀H₆O₂S₂', core: '联噻吩',
    smiles: 'C1=C(SC(=C1)C2=CC=C(S2)C=O)C=O',
    cof: ['CHO'], free: [],
    freeNote: '两个噻吩硫朝外：软配位点 + 更窄带隙，比单噻吩更显著',
    why: '把 ThDA 拉长一档并加倍硫含量：带隙更窄、可见光吸收更强，是光催化产氢 COF 的常见连接体。代价有两个——联噻吩的扭转降低骨架共平面性；硫在强氧化条件下可能被氧化成亚砜，光催化循环里要注意。',
    tags: ['联噻吩', '窄带隙', '光催化', '软配位'],
    papers: [{ t: '联噻吩连接体（光催化 COF）', j: '—', doi: '' }]
  },

  /* ---------- 腙键：耐水解路线 ---------- */
  {
    id: 'DHTP', abbr: 'DHTP', role: 'C2', type: 'linker', conf: 'A', cas: '2245708-24-9', span: 'S',
    cn: '2,5-二羟基对苯二甲酰肼', en: '2,5-dihydroxyterephthalohydrazide',
    formula: 'C₈H₁₀N₄O₄', core: '苯（二羟基、二酰肼）',
    smiles: 'C1=C(C(=CC(=C1O)C(=O)NN)O)C(=O)NN',
    alias: ['2,5-dihydroxyterephthalohydrazide'],
    cof: ['NHNH2'], free: ['OH'], orthoOH: true,
    freeNote: '酰肼与醛成腙键；两个羟基保留，可继续磷酸化/偶氮化',
    why: '腙键 COF 的标准连接体（COF-42/43 系列）。腙键比亚胺多一个 N–H，能形成额外氢键，因此耐水解、pH 稳定性明显更好。实用价值很直接：如果你的体系必须在酸性或含水条件下工作，腙键比亚胺靠谱得多，这是"稳定性优先"时的首选替代。',
    tags: ['腙键', '耐水解', '羟基保留', 'pH 稳定'],
    papers: [{ t: 'COF-42/43：腙键晶态 COF', j: 'J. Am. Chem. Soc. 2011, 133, 11478', doi: '10.1021/ja204728y' }]
  },
  {
    id: 'DETH', abbr: 'DETH', role: 'C2', type: 'linker', conf: 'A', cas: '1136292-71-1', span: 'S',
    cn: '2,5-二乙氧基对苯二甲酰肼', en: '2,5-diethoxyterephthalohydrazide',
    formula: 'C₁₂H₁₈N₄O₄', core: '苯（二乙氧基、二酰肼）',
    smiles: 'CCOC1=CC(=C(C=C1C(=O)NN)OCC)C(=O)NN',
    alias: ['2,5-diethoxyterephthalohydrazide'],
    cof: ['NHNH2'], free: [],
    freeNote: '两个乙氧基提高单体溶解度，成网后朝孔道、增加孔壁亲水性',
    why: 'DHTP 的"可溶版"。乙氧基让这个体积偏大的酰肼更容易溶进反应溶剂，因此常能得到比羟基版更好的结晶度。做腙键 COF 时若遇到单体不溶、产物无定形，第一个该试的就是把羟基换成乙氧基——这是很实用的经验，不是理论推演。',
    tags: ['腙键', '高溶解度', '结晶度更好', '实用替换'],
    papers: [{ t: '二乙氧基酰肼（高结晶腙键 COF）', j: '—', doi: '' }]
  },

  /* ---------- 酰亚胺：耐溶剂电化学体系 ---------- */
  {
    id: 'NTCDA', abbr: 'NTCDA', role: 'C2', type: 'linker', conf: 'A', cas: '81-30-1', span: 'M',
    cn: '1,4,5,8-萘四甲酸二酐', en: 'naphthalene-1,4,5,8-tetracarboxylic dianhydride',
    formula: 'C₁₄H₄O₆', core: '萘（二酐）',
    smiles: 'C1=CC2=C3C(=CC=C4C3=C1C(=O)OC4=O)C(=O)OC2=O',
    alias: ['naphthalene-1,4,5,8-tetracarboxylic dianhydride'],
    cof: ['ANHYDRIDE'], free: [],
    freeNote: '两个酸酐各与一个氨基缩合成酰亚胺五元环，无残留基团',
    why: '与 PMDA 同类的酰亚胺连接体，但多一个萘环：π 体系更大、电子迁移率更高，是做 n 型半导体 COF 的常用单元。酰亚胺键的耐溶剂性让这类骨架能直接用于电化学器件而不水解，这是亚胺 COF 做不到的。',
    tags: ['酰亚胺', 'n 型半导体', '萘核', '耐溶剂'],
    papers: [{ t: '萘二酐型聚酰亚胺 COF', j: '—', doi: '' }]
  },
  {
    id: 'BPDAanh', abbr: 'BPDAanh', role: 'C2', type: 'linker', conf: 'A', cas: '2420-87-3', span: 'L',
    cn: '3,3′,4,4′-联苯四甲酸二酐', en: '3,3′,4,4′-biphenyltetracarboxylic dianhydride',
    formula: 'C₁₆H₆O₆', core: '联苯（二酐）',
    smiles: 'C1=CC2=C(C=C1C3=CC4=C(C=C3)C(=O)OC4=O)C(=O)OC2=O',
    alias: ['3,3′,4,4′-biphenyltetracarboxylic dianhydride'],
    cof: ['ANHYDRIDE'], free: [],
    freeNote: '同上，但联苯使其成为最长的酰亚胺连接体',
    why: '酰亚胺体系里最长的连接体。与 NTCDA 的刚性萘核不同，联苯可扭转，因此孔径更大而骨架更柔——做膜分离时这种柔性反而有利，无定形区能提高透气性；但如果目标是高结晶度，它会拖后腿。',
    tags: ['酰亚胺', '长连接体', '膜分离', '柔性'],
    papers: [{ t: '联苯二酐型聚酰亚胺 COF', j: '—', doi: '' }]
  },

  /* ---------- 一元三嗪：CTF 的孔尺寸梯度 ---------- */
  {
    id: 'DBN', abbr: 'DBN', role: 'C2', type: 'linker', conf: 'A', cas: '1591-30-6', span: 'M',
    selfLink: 'triazine',
    cn: '4,4′-联苯二甲腈', en: '[1,1′-biphenyl]-4,4′-dicarbonitrile',
    formula: 'C₁₄H₈N₂', core: '联苯',
    smiles: 'C1=CC(=CC=C1C#N)C2=CC=C(C=C2)C#N',
    cof: ['CN'], free: [],
    freeNote: '氰基在 ZnCl₂ 离子热条件下三聚成三嗪环，无残留',
    why: 'DCB 的加长版（CTF-10 型）：同样离子热三聚，但联苯让孔道翻倍。它说明"一元三嗪体系"也能做孔尺寸梯度——只是所有样品都受离子热法结晶度低的限制，PXRD 通常只有宽峰。',
    tags: ['一元自缩合', '三嗪', 'CTF', '加长孔道'],
    papers: [{ t: 'CTF 系列（离子热三嗪聚合）', j: 'Angew. Chem. Int. Ed. 2008, 47, 3450', doi: '10.1002/anie.200705710' }],
    caveat: '离子热法产物结晶度低，能否称"晶态 COF"需按具体文献判断'
  },

  /* ---------- 炔键：最大孔容 ---------- */
  {
    id: 'TEBP', abbr: 'TEBP', role: 'C3', type: 'node', conf: 'A', cas: '71866-86-9', span: 'L',
    cn: '1,3,5-三(4-乙炔基苯基)苯', en: '1,3,5-tris(4-ethynylphenyl)benzene',
    formula: 'C₃₀H₁₈', core: '苯（三苯基）',
    smiles: 'C#CC1=CC=C(C=C1)C2=CC(=CC(=C2)C3=CC=C(C=C3)C#C)C4=CC=C(C=C4)C#C',
    cof: ['ALKYNE'], free: [],
    freeNote: '三个端炔与芳卤偶联；苯撑把炔端推远',
    why: 'TEB 的放大版：多一层苯环后孔径显著增大，Sonogashira 体系的孔尺寸梯度靠它和 TEB 搭配实现。代价是端炔越多，Glaser 自偶联越难抑制，通常需要更慢的滴加和更稀的反应液。',
    tags: ['炔键', '大孔', 'sp 共轭', '易自偶联'],
    papers: [{ t: 'Sonogashira COF（大孔三炔节点）', j: '—', doi: '' }]
  },
  {
    id: 'DEBP', abbr: 'DEBP', role: 'C2', type: 'linker', conf: 'A', cas: '38215-38-2', span: 'M',
    cn: '4,4′-二乙炔基联苯', en: '4,4′-diethynylbiphenyl',
    formula: 'C₁₆H₁₀', core: '联苯',
    smiles: 'C#CC1=CC=C(C=C1)C2=CC=C(C=C2)C#C',
    cof: ['ALKYNE'], free: [],
    freeNote: '两个端炔为偶联位点',
    why: '炔键体系里的长连接体，与 TEB/TEBP 或芳卤配对。炔键是唯一"不增加孔壁厚度"的连接方式——同样孔径下孔容最大，这就是为什么 Sonogashira COF 的比表面常高于同等孔径的亚胺 COF。',
    tags: ['炔键', '线性连接', '最大孔容'],
    papers: [{ t: 'Sonogashira COF（长炔连接体）', j: '—', doi: '' }]
  },

  /* ========== 由 2021–2026 文献频次补入（每条的 CAS/SMILES 经 PubChem 核对） ========== */
  {
    id: 'DMTA', abbr: 'DMTA', role: 'C2', type: 'linker', conf: 'A', cas: '7310-97-6', span: 'M',
    cn: '2,5-二甲氧基对苯二甲醛', en: '2,5-dimethoxyterephthalaldehyde',
    formula: 'C₁₀H₁₀O₄', core: '苯（二甲氧基）',
    smiles: 'COC1=CC(=C(C=C1C=O)OC)C=O',
    alias: ['2,5-dimethoxybenzene-1,4-dicarboxaldehyde', 'DMTP'],
    cof: ['CHO'], free: [],
    freeNote: '两个甲氧基不参与缩合，朝孔道内侧；可视为"保护型羟基"，必要时脱甲基得到对位二酚位点',
    why: '甲氧基把亲水的孔壁改成疏水，水稳定性明显提高，这是 TPB-DMTP 系列能做水系/膜应用的原因；同时两个甲氧基的位阻抑制层间滑移，AA 堆积更稳。它是 2021–2026 文献里出现频率最高的二醛之一（10 篇），主要是和 TAPB 配。',
    tags: ['疏水孔壁', '水稳定', '抑制滑移', '高频配体'],
    papers: [
      { t: 'TPB-DMTP-COF 结构解析', j: 'J. Am. Chem. Soc. 2024, 146, 35427', doi: '10.1021/jacs.4c14535' },
      { t: 'DMTA + TAPB 体系（Nat. Synth.）', j: 'Nat. Synth. 2025, 4, 632', doi: '10.1038/s44160-025-00741-7' }
    ]
  },
  {
    id: 'TFPB4', abbr: 'TFPB4', role: 'C4', type: 'node', conf: 'A', cas: '883835-33-4', span: 'L',
    cn: '1,2,4,5-四(4-甲酰基苯基)苯', en: '1,2,4,5-tetrakis(4-formylphenyl)benzene',
    formula: 'C₃₄H₂₂O₄', core: '苯（四苯基）',
    smiles: 'C1=CC(=CC=C1C=O)C2=CC(=C(C=C2C3=CC=C(C=C3)C=O)C4=CC=C(C=C4)C=O)C5=CC=C(C=C5)C=O',
    alias: ['1,2,4,5-tetrakis-(4-formylphenyl)benzene'],
    cof: ['CHO'], free: [], orthoOH: false,
    freeNote: '惰性孔壁；中心苯环本身可作为 π 堆叠面',
    why: '四苯基苯核把四个醛撑成十字，孔径比芘四醛更大而合成成本低得多——它是 TpBpy 体系的醛端（与 2,5-二氨基吡啶配），也是"大孔亚胺 COF"里最常用的四连接醛。',
    tags: ['四连接', '大孔', 'TpBpy 醛端', '廉价替代芘'],
    papers: [
      { t: 'TpBpy（TFPB4 + 2,5-二氨基吡啶）', j: 'J. Am. Chem. Soc. 2022, 144, 7822', doi: '10.1021/jacs.2c01814' },
      { t: 'Ni-TpBpy 电催化', j: 'J. Am. Chem. Soc. 2024, 146, 858', doi: '10.1021/jacs.3c11169' }
    ]
  },
  {
    id: 'DAA', abbr: 'DAA', role: 'C2', type: 'linker', conf: 'A', cas: '46710-42-3', span: 'M',
    cn: '2,6-二氨基蒽', en: '2,6-diaminoanthracene',
    formula: 'C₁₄H₁₂N₂', core: '蒽',
    smiles: 'C1=CC(=CC2=CC3=C(C=C21)C=C(C=C3)N)N',
    alias: ['anthracene-2,6-diamine'],
    cof: ['NH2'], free: [],
    freeNote: '蒽环 9,10-位是裸露的 π 面，可做激基缔合物/π–π 识别位点',
    why: '直线型刚性芳核，比苯撑长、比联苯"平"，孔道截面更规整；蒽的强荧光与 9,10-位反应性使它在传感和光功能体系里反复出现（TpDa 系列）。缺点是蒽在强酸/光照下易氧化，缩合条件要温和。',
    tags: ['蒽核', '刚性直线', '强荧光', '易氧化'],
    papers: [
      { t: 'TpDa-COF', j: 'Angew. Chem. Int. Ed. 2024, 63, e202402205', doi: '10.1002/anie.202402205' },
      { t: 'TPDA 系列电化学', j: 'Angew. Chem. Int. Ed. 2024, 63, e202413071', doi: '10.1002/anie.202413071' }
    ]
  },
  {
    id: 'BTD', abbr: 'BTD', role: 'C2', type: 'linker', conf: 'A', cas: '1203707-77-0', span: 'M',
    cn: '4,7-二(4-氨基苯基)-2,1,3-苯并噻二唑', en: '4,7-bis(4-aminophenyl)-2,1,3-benzothiadiazole',
    formula: 'C₁₈H₁₄N₄S', core: '苯并噻二唑',
    smiles: 'C1=CC(=CC=C1C2=CC=C(C3=NSN=C23)C4=CC=C(C=C4)N)N',
    alias: ['BTD-NH2', '4,7-bis(4-aminophenyl)benzothiadiazole'],
    cof: ['NH2'], free: [],
    freeNote: '噻二唑环是强吸电子单元，环上 N/S 可作弱配位点，但主要作用是拉低带隙',
    why: '苯并噻二唑是标准的电子受体（A）块，与三苯胺/芘等给体（D）节点组成 D–A 骨架后带隙变窄、吸收红移到可见区，是做光催化和近红外响应的常用手段。它带两个氨基，直接当连接体用，不需要后修饰。',
    tags: ['D–A 骨架', '窄带隙', '可见光吸收', '电子受体'],
    papers: [
      { t: 'Tp-BT（给体–受体型 β-酮烯胺）', j: 'J. Am. Chem. Soc. 2025, 147, 39582', doi: '10.1021/jacs.5c12697' },
      { t: 'BT-Bpy-COF', j: 'Adv. Mater. 2026, 38, e73490', doi: '10.1002/adma.73490' }
    ]
  },
  {
    id: 'BTT', abbr: 'BTT', role: 'C3', type: 'node', conf: 'A', cas: '2243590-42-1', span: 'M',
    cn: '苯并三噻吩-2,5,8-三甲醛', en: 'benzo[1,2-b:3,4-b′:5,6-b″]trithiophene-2,5,8-tricarbaldehyde',
    formula: 'C₁₅H₆O₃S₃', core: '三噻吩（S 杂环稠合）',
    smiles: 'C1=C(SC2=C1C3=C(C=C(S3)C=O)C4=C2C=C(S4)C=O)C=O',
    alias: ['trithiophene-2,5,8-tricarbaldehyde', 'BTT-CHO'],
    cof: ['CHO'], free: [],
    freeNote: '三个硫原子朝向孔壁，可作软配位/电荷传输位点；核本身是强给体',
    why: '全硫稠合核平面性极好、HOMO 高度离域，带隙比苯撑体系窄一大截，是做光电/电化学 COF 的"给体节点"。三个醛呈 120° 排布给出标准六方孔，结晶度通常明显好于柔性节点——这也是它虽然合成步骤多、仍被反复使用的原因。',
    tags: ['全硫稠合', '窄带隙', '给体节点', '高结晶度'],
    papers: [
      { t: 'BTT-BPy-COF（BTT + 5,5′-二氨基-2,2′-联吡啶）', j: 'Angew. Chem. Int. Ed. 2023, 62, e202300224', doi: '10.1002/anie.202300224' },
      { t: 'BTT-AQ（BTT + 2,6-二氨基蒽醌）', j: 'Adv. Mater. 2026, 38, e20022', doi: '10.1002/adma.202520022' }
    ]
  },

  /* ========== 第九批（2026-11-23 扩库）：C2v 角型连接体 ==========
   * 库里此前一个 C2v 都没有，拓扑表里的 '3-2v' / '6-2v'（异孔 hcb）因此是空挂的。
   * 这批五个的 120° 张角本身就是"几何官能团"，不需要新节点就能切出双孔。 */

  {
    id: 'Mp', abbr: 'Mp', role: 'C2v', type: 'linker', conf: 'A', cas: '108-45-2', span: 'S',
    cn: '间苯二胺', en: 'benzene-1,3-diamine',
    formula: 'C₆H₈N₂', core: '苯',
    smiles: 'C1=CC(=CC(=C1)N)N',
    alias: ['m-phenylenediamine', '1,3-phenylenediamine', '间苯二胺', 'MPD'],
    cof: ['NH2'], free: [],
    freeNote: '无侧基；间位的 120° 张角本身就是"几何官能团"，孔形由它决定',
    why: '库内第一个角型连接体。对苯二胺给 180° 直链 → hcb 只有一种孔；间苯二胺给约 120° 折角，与 C3 节点组装时同一条 hcb 网络里会切出两种尺寸的孔（3-2v 异孔），是做孔道分级和尺寸选择性吸附最省事的办法——不用新节点、不用新连接键，只换一个异构体。代价是结晶度普遍比对位体系低，PXRD 峰更宽，投料时要给更长反应时间。',
    tags: ['C2v 角型', '异孔', '无侧基', '对位异构体对照'],
    papers: [
      { t: 'Tp + 间苯二胺，异孔结构用于分子筛分', j: 'Nat. Commun. 2025', doi: '10.1038/s41467-025-62371-z' }
    ]
  },
  {
    id: 'Pd', abbr: 'Pd', role: 'C2v', type: 'linker', conf: 'A', cas: '4318-78-9', span: 'S',
    cn: '3,5-二氨基吡啶', en: 'pyridine-3,5-diamine',
    formula: 'C₅H₇N₃', core: '吡啶',
    smiles: 'C1=C(C=NC=C1N)N',
    alias: ['3,5-diaminopyridine', 'pyridine-3,5-diamine', '3,5-二氨基吡啶'],
    cof: ['NH2'], free: ['PYR'],
    freeNote: '环上氮朝孔道内，是角型连接体里少见的"自带配位点"结构',
    why: '同时具备两件平时要拼两个单体才有的性质：120° 折角（异孔）+ 孔壁上的吡啶氮（金属配位/质子化）。对于需要"边锚定金属、边做分级孔"的体系，用它可以少一层后修饰。注意它的两个氨基比对苯二胺弱一些（吡啶环缺电子），缩合要适当延长；另外氮原子对强酸敏感，醋酸量不宜过高。',
    tags: ['C2v 角型', '异孔', '自带吡啶 N', '金属配位'],
    papers: [
      { t: 'TFB-PD（TFB + 3,5-二氨基吡啶）', j: 'Angew. Chem. Int. Ed. 2025', doi: '10.1002/anie.202511163' }
    ]
  },
  {
    id: 'Pm', abbr: 'Pm', role: 'C2v', type: 'linker', conf: 'A', cas: '2434-56-2', span: 'S',
    cn: '4,6-二氨基嘧啶', en: 'pyrimidine-4,6-diamine',
    formula: 'C₄H₆N₄', core: '嘧啶',
    smiles: 'C1=C(N=CN=C1N)N',
    alias: ['4,6-diaminopyrimidine', 'pyrimidine-4,6-diamine', '4,6-二氨基嘧啶'],
    cof: ['NH2'], free: ['PYR'],
    freeNote: '嘧啶的两个环氮都在孔壁上，比吡啶多一个氢键受体位点',
    why: '最小的角型连接体之一，环上两个氮使孔壁氢键受体密度高于 3,5-二氨基吡啶。因为核太小（只有四个碳），它在 hcb 里几乎不"撑孔"，常被用来微调孔径而不是造大孔——想做小孔径/高密度配位位点的膜或传感层时比 Mp 更合适。缺点同 MP：缺电子环使氨基亲核性下降，且小核容易导致层间错位、结晶度偏低。',
    tags: ['C2v 角型', '最小连接体', '双氢键受体', '孔径微调'],
    papers: [{ t: '嘧啶类角型连接体（领域通用单体）', j: '—', doi: '' }]
  },
  {
    id: 'DATz', abbr: 'DATz', role: 'C2v', type: 'linker', conf: 'A', cas: '1455-77-2', span: 'S',
    cn: '3,5-二氨基-1,2,4-三唑', en: '1H-1,2,4-triazole-3,5-diamine',
    formula: 'C₂H₅N₅', core: '三唑',
    smiles: 'C1(=NC(=NN1)N)N',
    alias: ['3,5-diamino-1,2,4-triazole', '1H-1,2,4-triazole-3,5-diamine', 'DAT'],
    cof: ['NH2'], free: ['TRI_N'],
    freeNote: '三唑环上三个氮可配位/质子化，且是强氢键给受体；环本身富含氮，耐燃、亲水',
    why: '含氮量最高的连接体（C₂H₅N₅，N 占质量 71%），做质子传导、CO₂ 捕获和金属配位时的"氮密度"远高于苯二胺。它只有两个碳，所以孔很小、骨架极亲水。实际使用要注意：三唑在强酸下会质子化并可能开环，缩合条件必须温和；另外它与醛生成的亚胺键紧邻三唑环，水解稳定性一般。',
    tags: ['C2v 角型', '高氮含量', '质子传导', '小孔'],
    papers: [
      { t: 'TPDT-COF（Tp + 3,5-二氨基-1,2,4-三唑）', j: 'J. Am. Chem. Soc. 2023', doi: '10.1021/jacs.2c12313' },
      { t: '三唑连接的 β-酮烯胺 COF', j: 'Angew. Chem. Int. Ed. 2022', doi: '10.1002/anie.202114707' }
    ]
  },
  {
    id: 'PhenDA', abbr: 'PhenDA', role: 'C2v', type: 'linker', conf: 'A', cas: '57709-62-3', span: 'M',
    cn: '1,10-菲咯啉-2,9-二甲醛', en: '1,10-phenanthroline-2,9-dicarbaldehyde',
    formula: 'C₁₄H₈N₂O₂', core: '菲咯啉',
    smiles: 'C1=CC2=C(C3=C1C=CC(=N3)C=O)N=C(C=C2)C=O',
    alias: ['phenanthroline-2,9-dicarbaldehyde', '1,10-phenanthroline-2,9-dicarboxaldehyde', 'Phen-CHO'],
    cof: ['CHO'], free: ['PYR'],
    freeNote: '两个氮呈螯合构型（cis,cis），对 Cu⁺/Fe²⁺/Ru²⁺ 的螯合常数比联吡啶高一个数量级',
    why: '醛端做金属配位的首选。联吡啶（BpyDA）的两个氮可以自由旋转，而菲咯啉是刚性稠环、两氮被锁在螯合构型里，配位更强也更"专一"；同时刚性骨架让它在网络中不像联吡啶那样容易扭曲失序。它是 2,9-位双醛，张角约 120°，所以同时也是个 V 形连接体——一个单体同时给"螯合位点"和"异孔几何"。',
    tags: ['C2v 角型', '刚性螯合', '强金属配位', '醛端'],
    papers: [
      { t: '菲咯啉二醛 + 三氨基胍，用于金属配位', j: 'Nat. Commun. 2022', doi: '10.1038/s41467-022-31393-2' },
      { t: 'DHP-COF / DHPD-COF（菲咯啉二醛 + 肼）', j: 'Angew. Chem. Int. Ed. 2026', doi: '10.1002/anie.7279758' }
    ]
  },

  /* ========== 第十批：补薄弱连接键的"另一条腿" ========== */

  {
    id: 'TT', abbr: 'TT', role: 'C2', type: 'linker', conf: 'A', cas: '37882-75-0', span: 'S',
    cn: '噻吩并[3,2-b]噻吩-2,5-二甲醛', en: 'thieno[3,2-b]thiophene-2,5-dicarbaldehyde',
    formula: 'C₈H₄O₂S₂', core: '噻吩并噻吩（稠合双噻吩）',
    smiles: 'C1=C(SC2=C1SC(=C2)C=O)C=O',
    alias: ['thieno[3,2-b]thiophene-2,5-dicarbaldehyde', 'TT-CHO', '噻吩并噻吩二甲醛'],
    cof: ['CHO'], free: [],
    freeNote: '两个硫朝向孔壁，可作软配位点；核是全平面稠环，π 堆叠强',
    why: '和库里已有的 2,5-噻吩二甲醛（ThDA）、联噻吩二甲醛（BTDCA）构成"噻吩家族"的第三级：单环 → 双环单键 → 双环稠合。稠合把两个噻吩锁成刚性平面，共轭长度增加但构象自由度归零，因此带隙更窄、层间 π–π 堆积更紧、载流子迁移率更高。做光电/场效应体系时，它比联噻吩的批间一致性明显好（联噻吩会转异构）。',
    tags: ['稠合噻吩', '全平面', '窄带隙', '高迁移率'],
    papers: [
      { t: 'COF-TT-TVT / COF-TT-BT（TT + 苯并噻二唑二胺）', j: 'Angew. Chem. Int. Ed. 2021', doi: '10.1002/anie.202112924' }
    ]
  },
  {
    id: 'CatDA', abbr: 'CatDA', role: 'C2', type: 'linker', conf: 'A', cas: '148063-59-6', span: 'S',
    cn: '2,3-二羟基对苯二甲醛', en: '2,3-dihydroxybenzene-1,4-dicarbaldehyde',
    formula: 'C₈H₆O₄', core: '苯（邻二酚）',
    smiles: 'C1=CC(=C(C(=C1C=O)O)O)C=O',
    alias: ['2,3-dihydroxyterephthalaldehyde', '2,3-dihydroxybenzene-1,4-dicarboxaldehyde', 'CatDA'],
    cof: ['CHO'], free: ['OH'], orthoOH: true,
    freeNote: '2,3-位是一对相邻酚羟基（邻二酚螯合口袋）；对硼酸端仅为单官能（C1）封端，不能独立作 C2 硼酸酯连接体；同时 2-位羟基邻接 1-位醛，与胺缩合可走 β-酮烯胺',
    why: '作为 C2 二醛可在 COF 孔壁原位引入 2,3-邻二酚螯合口袋，并与 2-位邻羟基协同走 β-酮烯胺稳定骨架（例如与 TAPT 组装 Co-COF）。需注意：它单环上只有 1 对邻二酚，对硼酸端仅为 C1 封端官能度，不能像拥有 3 对邻二酚的 HHTP 那样当作硼酸酯周期网的 C2 连接体。',
    tags: ['邻二酚口袋', 'β-酮烯胺', '金属螯合', 'C2 二醛'],
    caveat: '单环仅含 1 对邻二酚，对硼酸端仅为 C1 封端，本库不将其按 C2 硼酸酯连接体参与成网计算；实际按醛基走亚胺 / β-酮烯胺。',
    papers: [
      { t: 'Co-COF（2,3-二羟基对苯二甲醛 + 三嗪三胺）', j: 'Nat. Commun. 2023', doi: '10.1038/s41467-023-36779-4' }
    ]
  },
  {
    id: 'HTPB', abbr: 'HTPB', role: 'C3', type: 'node', conf: 'A', cas: '81502-74-1', span: 'S',
    cn: '2-羟基-1,3,5-苯三甲醛', en: '2-hydroxybenzene-1,3,5-tricarbaldehyde',
    formula: 'C₉H₆O₄', core: '苯（单羟基）',
    smiles: 'C1=C(C=C(C(=C1C=O)O)C=O)C=O',
    alias: ['2-hydroxy-1,3,5-benzenetricarbaldehyde', 'HTPB', '单羟基三醛'],
    cof: ['CHO'], free: ['OH'], orthoOH: false,
    freeNote: '唯一的酚羟基只邻接三个醛中的一个；另外两个醛是"裸"的',
    why: '它是 Tp（三羟基）和 TFB（零羟基）之间的中间态，用来验证"邻羟基是不是 β-酮烯胺的必要条件"这件事的边界：三个连接里只有一个能成烯醇-亚胺环，另两个只能停在普通亚胺。产物是 1/3 酮烯胺 + 2/3 亚胺的混合键，稳定性介于两者之间，且混合比例给了你一个连续可调的变量。做机理研究或"部分稳定化"时很有用。',
    tags: ['单羟基', '混合键', 'Tp/TFB 中间态', '机理探针'],
    caveat: '本库把 orthoOH 记为 false：三个醛里只有一个带邻羟基，不能按"满键 β-酮烯胺"算计量。实际产物是 1/3 酮烯胺 + 2/3 亚胺，需按混合模型单独配平，反应台给出的纯 bke 或纯 imine 结果都不适用。',
    papers: [
      { t: '单羟基三醛 + 2,6-二氨基吖啶', j: 'Angew. Chem. Int. Ed. 2022', doi: '10.1002/anie.202117738' }
    ]
  },
  {
    id: 'TTF', abbr: 'TTF', role: 'C4', type: 'node', conf: 'C', cas: '', span: 'M',
    cn: '四硫富瓦烯-2,3,6,7-四甲醛', en: 'tetrathiafulvalene-2,3,6,7-tetracarbaldehyde',
    formula: 'C₁₀H₄O₄S₄', core: '四硫富瓦烯（TTF）',
    alias: ['tetrathiafulvalene tetracarbaldehyde', 'TTF-CHO', '四硫富瓦烯四甲醛'],
    cof: ['CHO'], free: [],
    freeNote: 'TTF 核本身是强电子给体，可逆氧化成 TTF⁺/TTF²⁺，是整个骨架的氧化还原中心',
    why: '唯一一个"骨架自己会变价"的节点。TTF 可以两步单电子可逆氧化，成 COF 后既能做电子给体（配 BTD、蒽醌等受体做 D–A），又能做导电/电荷存储的活性层。缺点是四个醛都挂在同一个稠环上，位阻大、溶解性极差，缩合要在稀体系里慢做；而且 TTF 在强酸/氧气下会部分氧化成阳离子盐，颜色由橙变绿就是信号——投料和保存都要避氧。',
    tags: ['氧化还原活性', '强给体', 'D–A', '导电'],
    caveat: 'PubChem 未收录该四醛（仅有 TTF 母体），CAS 缺失、分子式按结构推算为 C₁₀H₄O₄S₄；实际文献多用"四(4-甲酰基苯基)TTF"延伸版，用前请按原文 SI 核对取代位置。',
    papers: [
      { t: 'PyTTF-COF（TTF 四醛 + 2,5-二氨基吡啶）', j: 'Angew. Chem. Int. Ed. 2026', doi: '10.1002/anie.202522720' }
    ]
  },
  {
    id: 'DBTH', abbr: 'DBTH', role: 'C2', type: 'linker', conf: 'A', cas: '1136292-72-2', span: 'M',
    cn: '2,5-二丁氧基对苯二甲酰肼', en: '2,5-dibutoxyterephthalohydrazide',
    formula: 'C₁₆H₂₆N₄O₄', core: '苯（二丁氧基）',
    smiles: 'CCCCOC1=CC(=C(C=C1C(=O)NN)OCCCC)C(=O)NN',
    alias: ['2,5-dibutoxyterephthalohydrazide', 'DBTH'],
    cof: ['NHNH2'], free: [],
    freeNote: '丁氧基朝孔壁，是"增溶/调亲疏水"的侧链，不参与成键',
    why: '把腙连接从"只有两个 DHTA/DETH"扩到三个。丁氧基比乙氧基长，作用不只是增溶：它把孔壁从亲水推向疏水，同一骨架下对水/有机蒸气的选择性会明显翻转，是研究"孔壁润湿性 vs 吸附选择性"最直接的变量。代价是长链占体积、比表面积下降。',
    tags: ['腙连接', '长链烷氧', '疏水孔壁', '增溶'],
    papers: [
      { t: 'ACOF-1（三吡啶三醛 + DBTH）', j: 'Nat. Commun. 2024', doi: '10.1038/s41467-024-46942-0' }
    ]
  },
  {
    id: 'DTTH', abbr: 'DTTH', role: 'C2', type: 'linker', conf: 'C', cas: '', span: 'M',
    cn: '2,5-双(2-甲硫基乙氧基)对苯二甲酰肼', en: '2,5-bis(2-(methylthio)ethoxy)terephthalohydrazide',
    formula: 'C₁₄H₂₂N₄O₄S₂', core: '苯（甲硫基乙氧基）',
    alias: ['2,5-bis(2-(methylthio)ethoxy)terephthalohydrazide', 'DTTH'],
    cof: ['NHNH2'], free: [],
    freeNote: '侧链末端是硫醚（—S—CH₃），对 Au/Pt/Pd 有软配位能力，也可被氧化成亚砜',
    why: '同样是腙连接，但侧链末端带硫醚——这是为"贵金属锚定"设计的：硫醚的软碱性质对 Au³⁺/Pd²⁺ 的亲和力远高于醚氧，而硫醚又不参与缩合、不被酸破坏。做催化剂负载或贵金属回收时，它比 DBTH 的纯烷氧链更有针对性。',
    tags: ['腙连接', '硫醚侧链', '贵金属锚定', '软配位'],
    caveat: '非商品化单体，PubChem/CAS 均无收录；分子式按结构推算为 C₁₄H₂₂N₄O₄S₂，取代位置需按原文 SI 核对。',
    papers: [
      { t: '硫醚侧链腙 COF，用于单原子催化剂锚定', j: 'Nat. Commun. 2024', doi: '10.1038/s41467-024-54959-8' }
    ]
  },

  /* ========== 第十一批：新型锚定基团（库内此前只能走间接路线） ========== */

  {
    id: 'DABDT', abbr: 'DABDT', role: 'C2', type: 'linker', conf: 'A', cas: '15657-79-1', span: 'S',
    cn: '2,5-二氨基-1,4-苯二硫酚', en: '2,5-diaminobenzene-1,4-dithiol',
    formula: 'C₆H₈N₂S₂', core: '苯（二氨基二硫酚）',
    smiles: 'C1=C(C(=CC(=C1S)N)S)N',
    alias: ['2,5-diaminobenzene-1,4-dithiol', '2,5-diamino-1,4-benzenedithiol', 'DABDT'],
    cof: ['NH2'], free: ['SH'],
    freeNote: '两个游离硫酚直接朝孔道，是 Au–S 自组装的原生位点，不必再做保护-脱保护',
    why: '它填的是本库一个明确的空白：此前"游离 —SH"只能靠 ANCHOR_ROUTES 里的间接路线（先接 S-Ac 再脱保护）。这个单体一步就把硫酚带到孔壁上，做 Au 纳米簇/单原子锚定、Hg²⁺/软金属吸附时省掉两步。但代价很实在：硫酚对氧极敏感，碱性和光照下会迅速氧化成二硫键交联，缩合又恰好在醋酸里加热——所以实际操作几乎都是用它的 S-Ac 保护型，成 COF 后再羟胺脱保护。',
    tags: ['原生硫酚', 'Au–S 锚定', '软金属吸附', '需避氧'],
    caveat: '游离二硫酚在空气中易氧化成二硫键交联，且可与醛生成硫缩醛。文献实际多用 S-Ac 保护型前体，成 COF 后脱保护；本条目按"游离硫酚保留基团"登记，反应台会给出黄色风险提示。',
    papers: [
      { t: '二氨基苯二硫酚基 COF（TFB 体系）', j: 'Nat. Commun. 2026', doi: '10.1038/s41467-025-68171-9' }
    ]
  },
  {
    id: 'CNBD', abbr: 'CNBD', role: 'C2', type: 'linker', conf: 'A', cas: '61382-01-2', span: 'M',
    cn: '3,3′-二氰基联苯胺', en: '4,4′-diamino-[1,1′-biphenyl]-3,3′-dicarbonitrile',
    formula: 'C₁₄H₁₀N₄', core: '联苯（二氰基）',
    smiles: 'C1=CC(=C(C=C1C2=CC(=C(C=C2)N)C#N)C#N)N',
    alias: ['4,4\'-diamino-[1,1\'-biphenyl]-3,3\'-dicarbonitrile', '3,3\'-dicyanobenzidine', 'CNBD'],
    cof: ['NH2'], free: ['CN'],
    freeNote: '两个氰基朝孔壁，成 COF 后走偕胺肟化变酰胺肟，是提铀的标准路线',
    why: '把"氰基锚点"从 C2 醛侧（DCB/DBN，那些要靠三嗪自缩合才用得上）搬到了胺侧，而且是联苯骨架——这意味着它可以直接和 Tp 走 β-酮烯胺，得到一个既稳定、又带偕胺肟前体的骨架。比"先做 COF 再想办法接氰基"简单得多。氰基邻位有氨基，缩合时要注意氰基在强酸高温下可能部分水解成酰胺。',
    tags: ['氰基锚点', '偕胺肟前体', '提铀', '联苯骨架'],
    papers: [
      { t: 'Tp + 二氰基联苯胺，偕胺肟化提铀', j: 'Nat. Commun. 2022', doi: '10.1038/s41467-022-30035-x' },
      { t: 'HH-COF', j: 'Nat. Commun. 2026', doi: '10.1038/s41467-026-74724-3' }
    ]
  },
  {
    id: 'FloDA', abbr: 'FloDA', role: 'C2', type: 'linker', conf: 'A', cas: '2915-84-6', span: 'M',
    cn: '2,7-二氨基-9-芴酮', en: '2,7-diamino-9H-fluoren-9-one',
    formula: 'C₁₃H₁₀N₂O', core: '芴酮',
    smiles: 'C1=CC2=C(C=C1N)C(=O)C3=C2C=CC(=C3)N',
    alias: ['2,7-diamino-9H-fluoren-9-one', '2,7-diaminofluorenone', 'FloDA'],
    cof: ['NH2'], free: ['QUINONE'],
    freeNote: '9-位酮羰基是强吸电子、可逆还原位点，也是氢键受体；它让芴核整体缺电子',
    why: '芴酮核同时给三样东西：刚性平面（结晶度好）、强吸电子（配 Tp 就是 D–A）、以及一个可以电化学还原的酮羰基（做氧还原/储锂的活性位）。它比蒽醌（DAAQ）更"轻"——只有一个羰基、骨架更小，因此孔道不会被大平面堵住，做电化学时离子扩散更好。注意酮羰基在强酸下稳定，但在碱性后修饰里可能被还原。',
    tags: ['芴酮核', '吸电子', '酮羰基活性位', 'D–A'],
    papers: [
      { t: 'FOO / FOOCOF-PDIU（Tp + 2,7-二氨基芴酮）', j: 'Nat. Commun. 2025', doi: '10.1038/s41467-025-57662-4' }
    ]
  },
  {
    id: 'Acr', abbr: 'Acr', role: 'C2', type: 'linker', conf: 'A', cas: '3407-94-1', span: 'M',
    cn: '2,6-二氨基吖啶', en: 'acridine-2,6-diamine',
    formula: 'C₁₃H₁₁N₃', core: '吖啶',
    smiles: 'C1=CC(=CC2=NC3=C(C=C21)C=C(C=C3)N)N',
    alias: ['2,6-diaminoacridine', 'acridine-2,6-diamine', 'Acr', '普鲁黄核'],
    cof: ['NH2'], free: ['PYR'],
    freeNote: '吖啶环氮在孔道内；质子化后整个核变成强荧光发色团（类似吖啶橙）',
    why: '含一个环氮的直线型 C2 连接体，但它的价值不在连接而在"光"：吖啶是经典荧光染料核，质子化/去质子化会大幅改变发射，且对 DNA/核酸有嵌入亲和力。做成 COF 后孔壁上的吖啶氮使其成为 pH 响应的荧光平台。它比蒽（DAA）多一个氮、比菲啶少一个稠环，荧光量子产率通常更高。',
    tags: ['吖啶核', 'pH 响应荧光', '强发色团', '直线型'],
    papers: [
      { t: '单羟基三醛 + 2,6-二氨基吖啶', j: 'Angew. Chem. Int. Ed. 2022', doi: '10.1002/anie.202117738' }
    ]
  },
  {
    id: 'PhPhen', abbr: 'PhPhen', role: 'C2', type: 'linker', conf: 'A', cas: '52009-64-0', span: 'M',
    cn: '3,8-二氨基-6-苯基菲啶', en: '6-phenylphenanthridine-3,8-diamine',
    formula: 'C₁₉H₁₅N₃', core: '菲啶（6-苯基）',
    smiles: 'C1=CC=C(C=C1)C2=C3C=C(C=CC3=C4C=CC(=CC4=N2)N)N',
    alias: ['3,8-diamino-6-phenylphenanthridine', '6-phenylphenanthridine-3,8-diamine', 'PhPhen'],
    cof: ['NH2'], free: ['PYR'],
    freeNote: '菲啶氮 + 6-位苯基朝孔心；苯基可自由旋转，是位阻/共轭的调节钮',
    why: '菲啶核比吖啶多一个稠环、共轭更长，同时 6-位挂一个苯基——这个苯基不是装饰：它垂直伸出骨架平面，既阻挡层间紧密堆积（提高剥离/分散性），又能与客体做 π–π 作用。做需要"抑制聚集猝灭"的发光 COF 时，这个 bulky 侧基比在孔壁上后接基团更有效。',
    tags: ['菲啶核', '大位阻苯基', '抗聚集猝灭', '长共轭'],
    papers: [
      { t: '三嗪三醛 + 3,8-二氨基-6-苯基菲啶', j: 'Nat. Commun. 2025', doi: '10.1038/s41467-025-59368-z' },
      { t: 'DpTb-COF（TFB + 菲啶二胺）', j: 'Nat. Commun. 2026', doi: '10.1038/s41467-026-74803-5' }
    ]
  },
  {
    id: 'PzDA', abbr: 'PzDA', role: 'C2', type: 'linker', conf: 'A', cas: '77666-94-5', span: 'S',
    cn: '吡嗪-2,5-二甲醛', en: 'pyrazine-2,5-dicarbaldehyde',
    formula: 'C₆H₄N₂O₂', core: '吡嗪',
    smiles: 'C1=C(N=CC(=N1)C=O)C=O',
    alias: ['pyrazine-2,5-dicarbaldehyde', 'pyrazine-2,5-dicarboxaldehyde', '2,5-diformylpyrazine', 'PzDA'],
    cof: ['CHO'], free: ['PYR'],
    freeNote: '吡嗪两个氮都对孔道，是强吸电子的配位/氢键位点',
    why: '最小的含氮直线型 C2 二醛。它做的事和对苯二甲醛（PDA）一样——当二连接体——但吡嗪环把骨架从"纯碳芳环"变成缺电子杂环：整个网络的 LUMO 下降、电子亲和力上升，同时孔壁上多了两个毗邻的氮。做 CO₂ 吸附（四极矩作用）或 n 型传输时，用它替换 PDA 是最小改动、最大电子结构变化的做法。',
    tags: ['吡嗪核', '缺电子', 'CO₂ 吸附', '直线型'],
    papers: [
      { t: '吡嗪二醛 + 卟啉四胺', j: 'Nat. Commun. 2023', doi: '10.1038/s41467-023-35999-y' }
    ]
  },
  {
    id: 'EDA', abbr: 'EDA', role: 'C2', type: 'linker', conf: 'A', cas: '107-15-3', span: 'S',
    cn: '乙二胺', en: 'ethane-1,2-diamine',
    formula: 'C₂H₈N₂', core: '脂肪链（无芳环）',
    smiles: 'C(CN)N',
    alias: ['ethylenediamine', 'ethane-1,2-diamine', '乙二胺', 'EDA'],
    cof: ['NH2'], free: [],
    freeNote: '无芳环、无侧基；两个氨基之间只有两个 sp³ 碳，可自由旋转',
    why: '库内唯一的脂肪族连接体，作用是当"反面教材 + 柔性掺杂剂"。纯脂肪二胺与三醛组装得不到有序二维网络（没有 π 堆积、没有刚性伸直构象），产物通常是无定形或低结晶——但它可以少量掺进刚性网络里制造缺陷、增加层间距、提高亲水性。做"缺陷工程"或需要柔性的膜材料时，它是唯一能提供纯 sp³ 链段的选项。',
    tags: ['脂肪族', '柔性链', '缺陷工程', '低结晶'],
    caveat: '纯 EDA + 三醛一般得不到有序 2D COF（无 π 堆积、构象不固定），文献中多作柔性共聚组分或用于构建无定形网络。若反应台给出 hcb 拓扑，仅代表化学计量成立，不代表结构有序。',
    papers: [
      { t: 'TFB + 乙二胺（柔性网络）', j: 'J. Am. Chem. Soc. 2025', doi: '10.1021/jacs.5c03079' }
    ]
  },

  /* ========== 第十一批（2026-12-01）：水相吡啶 / 腙键发光专题 ========== */
  {
    id: 'BTH', abbr: 'BTH', role: 'C3', type: 'node', conf: 'A', cas: '36997-31-6', span: 'S',
    cn: '1,3,5-苯三甲酰肼', en: 'benzene-1,3,5-tricarbohydrazide',
    formula: 'C₉H₁₂N₆O₃', core: '苯（三酰肼）',
    smiles: 'C1=C(C=C(C=C1C(=O)NN)C(=O)NN)C(=O)NN',
    alias: ['1,3,5-benzenetricarbohydrazide', 'benzene-1,3,5-tricarbohydrazide', 'trimesic trihydrazide', 'BTH', '均苯三甲酰肼'],
    cof: ['NHNH2'], free: [],
    freeNote: '三个酰肼基全部参与腙键缩合，形成富含 N/O 氢键与配位口袋的骨架；无游离侧基',
    why: '水相腙键发光 COF 的核心 C3 节点。与 Tp 不同，它和 Bpy-DA、PhenDA、DFP 等吡啶二醛缩合后呈浅色/青蓝发光，没有深橙红色内滤效应，三重态 T₁ 足够高以同时敏化 Tb³⁺（545 nm）和 Eu³⁺（615 nm），非常契合「蓝光本底 + Tb³⁺ + Eu³⁺」三峰比例荧光传感体系，且腙键耐水解性优于普通亚胺。',
    tags: ['腙键 C3 节点', '耐水解', '无内滤', '水相三峰发光'],
    papers: [
      { t: '腙键三酰肼 COF 用于金属/水相传感（通用基准节点）', j: '—', doi: '' }
    ]
  },
  {
    id: 'DFP', abbr: 'DFP', role: 'C2v', type: 'linker', conf: 'A', cas: '5431-44-7', span: 'S',
    cn: '2,6-吡啶二甲醛', en: 'pyridine-2,6-dicarbaldehyde',
    formula: 'C₇H₅NO₂', core: '吡啶（2,6-位）',
    smiles: 'C1=CC(=NC(=C1)C=O)C=O',
    alias: ['2,6-pyridinedicarboxaldehyde', 'pyridine-2,6-dicarbaldehyde', '2,6-diformylpyridine', 'DFP', '2,6-吡啶二甲醛'],
    cof: ['CHO'], free: ['PYR'],
    freeNote: '2,6-位张角约 120°（C2v 异孔几何），吡啶 N 与相邻亚胺/腙位点构成三齿/多齿稀土螯合口袋',
    why: '配体库里最强敏化剂 2,6-PDA 的醛端前体（已在配体详情中通过 mono:"DFP" 互指）。直接用它构筑骨架，就能把 2,6-吡啶天线位点内置进 COF 孔壁；配酰肼节点（BTH）或三胺（TAPB）可在水相里抓牢 Eu³⁺ 并挤出配位水。',
    tags: ['2,6-PDA 醛端前体', 'C2v 角型', '骨架内置天线', '稀土螯合'],
    papers: [
      { t: 'TAPB-DFP COF 固载 Eu³⁺ 水相检测氟甲喹（LOD 41 nM）', j: 'Spectrochim. Acta A 2024, 323, 124884', doi: '10.1016/j.saa.2024.124884' }
    ]
  },
  {
    id: 'TAPPy', abbr: 'TAPPy', role: 'C3', type: 'node', conf: 'A', cas: '83266-97-1', span: 'L',
    cn: '2,4,6-三(4-氨基苯基)吡啶', en: '2,4,6-tris(4-aminophenyl)pyridine',
    formula: 'C₂₃H₂₀N₄', core: '三苯基吡啶',
    smiles: 'C1=CC(=CC=C1C2=CC(=NC(=C2)C3=CC=C(C=C3)N)C4=CC=C(C=C4)N)N',
    alias: ['2,4,6-tris(4-aminophenyl)pyridine', '4,4′,4′′-(pyridine-2,4,6-triyl)trianiline', 'TAPPy', '三氨基苯基吡啶'],
    cof: ['NH2'], free: ['PYR'],
    freeNote: '中心吡啶 N 位于三向节点核心，缺电子特性可调节框架 ICT 带隙与质子化位点',
    why: '库内首个 C3 吡啶核三胺节点。当希望直接和带邻羟基的 C2 二醛（如 DHTA）走不可逆 β-酮烯胺路线、又想在三向节点中心保留吡啶氮时，用 TAPPy 可以把高耐水性、吡啶配位点与孔壁羟基集齐在一个骨架里。',
    tags: ['C3 吡啶节点', '三胺', 'β-酮烯胺兼容', '含氮大核'],
    papers: [
      { t: 'TAPPy 基吡啶 COF（吸附与光功能代表节点）', j: '—', doi: '' }
    ]
  },
  {
    id: 'TFPy', abbr: 'TFPy', role: 'C3', type: 'node', conf: 'A', cas: '2230887-26-8', span: 'L',
    cn: '2,4,6-三(4-甲酰基苯基)吡啶', en: '2,4,6-tris(4-formylphenyl)pyridine',
    formula: 'C₂₆H₁₇NO₃', core: '三苯基吡啶',
    smiles: 'C1=CC(=CC=C1C=O)C2=CC(=NC(=C2)C3=CC=C(C=C3)C=O)C4=CC=C(C=C4)C=O',
    alias: ['2,4,6-tris(4-formylphenyl)pyridine', '4,4′,4′′-(pyridine-2,4,6-triyl)tribenzaldehyde', 'TPP-3CHO', 'TFPy', '三甲酰基苯基吡啶'],
    cof: ['CHO'], free: ['PYR'],
    freeNote: '中心吡啶 N 朝向孔道，外围三个苯甲醛呈现 120° 平面三连接对称',
    why: 'TAPPy 的醛端镜像。它最突出的组合是与库内的二酰肼（DHTP / DETH / DBTH）反应，得到耐水解吡啶-腙键 COF：吡啶核提供发色与配位中心，长烷氧链（DETH/DBTH）提高结晶度并做局部疏水屏蔽，减少水分子对稀土激发态的淬灭。',
    tags: ['C3 吡啶节点', '三醛', '腙键搭档', '发光平台'],
    papers: [
      { t: 'TPP-3CHO 基高氮吡啶 COF（发光与催化通用节点）', j: '—', doi: '' }
    ]
  },

  /* ========== 第十二批（2026-12-01）：明星单体全量补齐（水相发光 / sp²-C / 3D / 手性 / PAE） ========== */
  {
    id: 'PDH26', abbr: '2,6-PDH', role: 'C2v', type: 'linker', conf: 'A', cas: '5112-36-7', span: 'S',
    cn: '2,6-吡啶二甲酰肼', en: 'pyridine-2,6-dicarbohydrazide',
    formula: 'C₇H₉N₅O₂', core: '吡啶（2,6-二酰肼）',
    smiles: 'C1=CC(=NC(=C1)C(=O)NN)C(=O)NN',
    alias: ['2,6-pyridinedicarbohydrazide', 'pyridine-2,6-dicarbohydrazide', '2,6-PDH', 'PDH', '2,6-吡啶二甲酰肼'],
    cof: ['NHNH2'], free: ['PYR'],
    freeNote: '2,6-位张角约 120°（C2v 异孔），吡啶 N 与两侧酰肼羰基 O 围成多齿稀土螯合口袋',
    why: '最强稀土天线 2,6-PDA 的酰肼直连版；库内首个吡啶二酰肼，可与 TFB/Tp/TFPPy/TFPy 等多醛一步构建耐水吡啶-腙 COF，吡啶 N 与双酰肼羰基 O 围成多齿螯合袋抓 Eu³⁺/Tb³⁺ 并排挤配位水。',
    tags: ['2,6-PDA 酰肼版', 'C2v 角型', '耐水腙键', '稀土多齿口袋'],
    papers: [
      { t: '2,6-吡啶二酰肼配位/腙键框架通用基准连接体', j: '—', doi: '' }
    ]
  },
  {
    id: 'BpyDH', abbr: 'Bpy-DH', role: 'C2', type: 'linker', conf: 'A', cas: '63361-67-1', span: 'M',
    cn: '2,2′-联吡啶-5,5′-二甲酰肼', en: "2,2'-bipyridine-5,5'-dicarbohydrazide",
    formula: 'C₁₂H₁₂N₆O₂', core: '2,2′-联吡啶（二酰肼）',
    smiles: 'NNC(=O)C1=CN=C(C=C1)C2=NC=C(C=C2)C(=O)NN',
    alias: ["2,2'-bipyridine-5,5'-dicarbohydrazide", 'BpyDH', 'Bpy-DH', '联吡啶二甲酰肼'],
    cof: ['NHNH2'], free: ['PYR'],
    freeNote: '5,5′-线性共轭保持刚性，联吡啶双氮与腙键羰基共同构成稳固金属锚定位点',
    why: '线性联吡啶二酰肼，与 2,6-PDH 互补：走标准 hcb/sql 腙键网络，结晶度更稳、耐水耐酸碱优于普通亚胺，联吡啶双氮与腙键协同锚定稀土或过渡金属。',
    tags: ['联吡啶二酰肼', '耐水腙键', '金属螯合', 'C2 线性'],
    papers: [
      { t: '联吡啶腙键 COF 用于发光传感与光催化（通用连接体）', j: '—', doi: '' }
    ]
  },
  {
    id: 'TFPE', abbr: 'TFPE', role: 'C4', type: 'node', conf: 'A', cas: '2170451-48-4', span: 'L',
    cn: '1,1,2,2-四(4-甲酰基苯基)乙烯', en: '1,1,2,2-tetrakis(4-formylphenyl)ethylene',
    formula: 'C₃₀H₂₀O₄', core: '四苯乙烯（AIE 四醛）',
    smiles: 'O=CC1=CC=C(C=C1)C(C2=CC=C(C=O)C=C2)=C(C3=CC=C(C=O)C=C3)C4=CC=C(C=O)C=C4',
    alias: ['1,1,2,2-tetrakis(4-formylphenyl)ethylene', "4,4',4'',4'''-(ethene-1,1,2,2-tetrayl)tetrabenzaldehyde", 'TPE-4CHO', 'TFPE', 'ETB', '四甲酰基苯基乙烯'],
    cof: ['CHO'], free: [],
    freeNote: '四个醛基全部参与成网，四苯乙烯核心受限旋转赋予强 AIE 固态荧光',
    why: '库内 AIE 四胺 TPE 的四醛孪生体。苯环受限旋转抑制固态聚集淬灭（AIE），既是 sql 骨架节点又是强蓝绿发光体/稀土天线，配 Bpy、Pa-2COOH 或 DBTH/DHTP 酰肼可构筑高亮水相发光 COF。',
    tags: ['AIE 四醛', 'C4 节点', '固态强发光', '稀土天线宿主'],
    papers: [
      { t: '四苯乙烯四醛（TPE-4CHO）基 AIE 发光 COF 通用平台', j: '—', doi: '' }
    ]
  },
  {
    id: 'DHNDA', abbr: 'DHNDA', role: 'C2', type: 'linker', conf: 'A', cas: '176443-00-8', span: 'M', orthoOH: true,
    cn: '1,5-二羟基萘-2,6-二甲醛', en: '1,5-dihydroxy-2,6-naphthalenedicarbaldehyde',
    formula: 'C₁₂H₈O₄', core: '萘（1,5-二羟基）',
    smiles: 'O=CC1=C(O)C2=C(C=C1)C(O)=C(C=O)C=C2',
    alias: ['1,5-dihydroxy-2,6-naphthalenedicarbaldehyde', '1,5-dihydroxynaphthalene-2,6-dicarbaldehyde', 'DHNDA', '1,5-二羟基萘-2,6-二甲醛'],
    cof: ['CHO'], free: ['OH'],
    freeNote: '两个酚羟基均在醛基邻位（orthoOH: true），成网后保留为邻羟基/酮烯胺 ESIPT 发光及稀土螯合位点',
    why: '与库内稀土实例 COF-TPDH 呼应的 ESIPT 明星二醛：两个酚羟基均位于醛基邻位（orthoOH: true），与胺缩合可走耐水 β-酮烯胺，分子内氢键产生 ESIPT 双发射并与 Eu³⁺ 螯合敏化发光；共轭面比 DHTA 更宽。',
    tags: ['邻羟基萘醛', 'β-酮烯胺', 'ESIPT 发光', '稀土螯合'],
    papers: [
      { t: 'DHNDA 基 ESIPT 荧光 COF 及其 Eu³⁺ 双模传感（COF-TPDH）', j: 'J. Environ. Chem. Eng. 2025', doi: '' }
    ]
  },
  {
    id: 'BTDCHO', abbr: 'BTD-CHO', role: 'C2', type: 'linker', conf: 'A', cas: '914651-17-5', span: 'L',
    cn: '4,7-二(4-甲酰基苯基)-2,1,3-苯并噻二唑', en: '4,7-bis(4-formylphenyl)-2,1,3-benzothiadiazole',
    formula: 'C₂₀H₁₂N₂O₂S', core: '苯并噻二唑（强受电子）',
    smiles: 'O=CC1=CC=C(C=C1)C2=CC=C(C3=CC=C(C=O)C=C3)C4=NSN=C24',
    alias: ['4,7-bis(4-formylphenyl)-2,1,3-benzothiadiazole', "4,4'-(benzo[c][1,2,5]thiadiazole-4,7-diyl)dibenzaldehyde", 'BTD-CHO', 'BT-CHO', '苯并噻二唑二甲醛'],
    cof: ['CHO'], free: [],
    freeNote: '苯并噻二唑缺电子核内置于线性主链，无游离侧基，构成 D–A 推拉电子发色中心',
    why: '库内 BTD 二胺的醛端搭档。强吸电子苯并噻二唑核与富电子胺/酰肼节点（TAPA、TAPPy、TAPB、BTH）形成给-受体（D–A）推拉电子结构，长波长荧光强、可见光吸收宽，适合发光传感与光催化。',
    tags: ['D–A 受电子核', '强荧光', '光催化', 'BTD 醛端'],
    papers: [
      { t: '苯并噻二唑二醛构筑 D–A 型发光/光催化 COF（通用连接体）', j: '—', doi: '' }
    ]
  },
  {
    id: 'DCTMP', abbr: 'DCTMP', role: 'C3', type: 'node', conf: 'A', cas: '1539-48-6', span: 'S',
    cn: '3,5-二氰基-2,4,6-三甲基吡啶', en: '3,5-dicyano-2,4,6-trimethylpyridine',
    formula: 'C₁₀H₉N₃', core: '二氰基吡啶（活性三甲基）',
    smiles: 'CC1=NC(C)=C(C#N)C(C)=C1C#N',
    alias: ['3,5-dicyano-2,4,6-trimethylpyridine', '2,4,6-trimethylpyridine-3,5-dicarbonitrile', 'DCTMP', '三甲基吡啶二甲腈'],
    cof: ['CH3'], free: ['PYR', 'CN'],
    freeNote: '三个活化甲基参与 Knoevenagel 缩合成 sp²-C=C 键；吡啶 N 与 3,5-位双氰基全部保留在孔壁',
    why: 'sp²-C=C 烯键吡啶 COF 头号明星节点（与 TMT 互补）。吡啶 N 与 3,5-双氰基强烈吸电子使三个甲基高度活化，与 Bpy-DA、BPDA、DFP、DHTA 等二醛经 Knoevenagel/Aldol 缩合生成全共轭 C=C 骨架——耐强酸强碱沸水、无亚胺淬灭，且孔壁同时保留吡啶 N 与可后修饰的氰基。',
    tags: ['sp²-C 烯键', 'C3 吡啶节点', '超耐水耐酸碱', '双氰基保留'],
    papers: [
      { t: 'An Olefin-Linked Covalent Organic Framework as a Flexible Thin-Film Electrode for a High-Performance Micro-Supercapacitor', j: 'Angew. Chem. Int. Ed. 2019, 58, 12065', doi: '10.1002/anie.201906234' }
    ]
  },
  {
    id: 'BPAN', abbr: 'BPAN', role: 'C2', type: 'linker', conf: 'A', cas: '7255-83-6', span: 'M',
    cn: '4,4′-联苯二乙腈', en: "4,4'-biphenyldiacetonitrile",
    formula: 'C₁₆H₁₂N₂', core: '联苯（二乙腈）',
    smiles: 'N#CCC1=CC=C(C=C1)C2=CC=C(CC#N)C=C2',
    alias: ["4,4'-biphenyldiacetonitrile", "2,2'-([1,1'-biphenyl]-4,4'-diyl)diacetonitrile", 'BPAN', 'BPDAN', '联苯二乙腈'],
    cof: ['CH2CN'], free: [],
    freeNote: '两侧 –CH₂CN 参与缩合生成氰基取代烯键（–C(CN)=CH–），构筑全共轭 sp²c 骨架',
    why: 'sp²c-COF 家族的经典扩孔连接体（与 PDAN 互补）。与 TFPPy、TFPB、TFPT、TFPy 等多醛走氰基乙烯基全共轭成键，彻底避免亚胺键水解与顺反异构淬灭，固态荧光量子产率与化学稳定性双高。',
    tags: ['sp²c-COF', '氰基乙烯基', '强荧光', '超耐水解'],
    papers: [
      { t: 'Restricted Growth of Vinylene-Linked Covalent Organic Frameworks along Two-Dimensional Plane Using Heterogeneous Catalysis (sp²c-COF-2 / HC-COF-4)', j: 'J. Am. Chem. Soc. 2024', doi: '10.1021/jacs.4c01836' }
    ]
  },
  {
    id: 'TPAN', abbr: 'TPAN', role: 'C3', type: 'node', conf: 'A', cas: '2311888-44-3', span: 'L',
    cn: '1,3,5-三(4-氰甲基苯基)苯', en: '1,3,5-tris(4-(cyanomethyl)phenyl)benzene',
    formula: 'C₃₀H₂₁N₃', core: '三苯基苯（三乙腈）',
    smiles: 'N#CCC1=CC=C(C=C1)C2=CC(=CC(=C2)C3=CC=C(CC#N)C=C3)C4=CC=C(CC#N)C=C4',
    alias: ['1,3,5-tris(4-(cyanomethyl)phenyl)benzene', "2,2'-(5'-(4-(cyanomethyl)phenyl)-[1,1':3',1''-terphenyl]-4,4''-diyl)diacetonitrile", 'TPAN', '三氰甲基苯基苯'],
    cof: ['CH2CN'], free: [],
    freeNote: '三个 –CH₂CN 全部缩合生成氰基乙烯基（–C(CN)=CH–），无游离侧基',
    why: '库内首个 C3 乙腈节点，填补“只有 C2 二乙腈、没有 C3 三乙腈节点”的空缺。加入后即可把库里所有 C2/C2v 二醛（包括 Bpy-DA、DFP、PhenDA、DHTA）全部拉进全共轭耐水氰基乙烯基（2D-CN-PPV）路线。',
    tags: ['C3 乙腈节点', '氰基乙烯基', '2D-CN-PPV', '全共轭'],
    papers: [
      { t: '三苯基苯三乙腈构筑全共轭氰基乙烯基 COF（通用 C3 节点）', j: '—', doi: '' }
    ]
  },
  {
    id: 'TAA', abbr: 'TAA', role: 'C4t', type: 'node', conf: 'A', cas: '158562-40-4', span: 'L',
    cn: '1,3,5,7-四(4-氨基苯基)金刚烷', en: '1,3,5,7-tetrakis(4-aminophenyl)adamantane',
    formula: 'C₃₄H₃₆N₄', core: '金刚烷（刚性四面体）',
    smiles: 'NC1=CC=C(C=C1)C23CC4(CC(C2)(CC(C4)(C3)C5=CC=C(N)C=C5)C6=CC=C(N)C=C6)C7=CC=C(N)C=C7',
    alias: ['1,3,5,7-tetrakis(4-aminophenyl)adamantane', "4,4',4'',4'''-(adamantane-1,3,5,7-tetrayl)tetraaniline", 'TAA', 'TAPA', '四氨基苯基金刚烷'],
    codeNote: '文献常把本单体缩写为 TAPA，但本库 TAPA 已指三(4-氨基苯基)胺（C3），故此处记为 TAA；搜 TAPA 会同时列出两条。',
    cof: ['NH2'], free: [],
    freeNote: '四个氨基全部参与成网，刚性金刚烷中心构成正四面体 3D dia 节点',
    why: '3D COF 绝对顶流四面体节点（如 COF-DL229）。相比四苯甲烷 TAM，金刚烷骨架更刚性、热稳定性更高、更不易过度穿插坍塌，配 PDA、DHTA、Bpy-DA、PMDA 等可构筑高比表面积 dia 3D 网络。',
    tags: ['3D 四面体', '金刚烷核', '高刚性', 'COF-DL229'],
    papers: [
      { t: 'A 3D Covalent Organic Framework with Exceptionally High Iodine Capture Capability (COF-DL229)', j: 'Chem. Eur. J. 2018, 24', doi: '10.1002/chem.201705405' }
    ]
  },
  {
    id: 'SBFNH2', abbr: 'SBF-NH2', role: 'C4t', type: 'node', conf: 'A', cas: '376356-61-5', span: 'M',
    cn: '2,2′,7,7′-四氨基-9,9′-螺二芴', en: "2,2',7,7'-tetraamino-9,9'-spirobifluorene",
    formula: 'C₂₅H₂₀N₄', core: '9,9′-螺二芴（正交四连接）',
    smiles: 'NC1=CC=C2C(=C1)C3(C4=C2C=CC(N)=C4)C5=C(C=CC(N)=C5)C6=C3C=C(N)C=C6',
    alias: ["2,2',7,7'-tetraamino-9,9'-spirobifluorene", "9,9'-spirobi[fluorene]-2,2',7,7'-tetraamine", 'SBF-NH2', 'SP-NH2', '四氨基螺二芴'],
    cof: ['NH2'], free: [],
    freeNote: '两个正交芴平面抑制堆叠荧光淬灭（抗 ACQ），四个氨基全部参与 3D 构网',
    why: '3D 发光 COF 明星节点。中心螺碳把两个芴平面锁定成 90° 正交几何，天然阻断 2D 层间 π–π 堆叠导致的聚集荧光淬灭（ACQ），同时兼具永久微孔与高固态荧光效率，非常适合构建发光传感 3D 框架。',
    tags: ['3D 正交螺环', '抗 ACQ 发光', 'C4t 节点', '高比表面'],
    papers: [
      { t: '9,9′-螺二芴四胺构筑抗聚集淬灭 3D 发光 COF 与聚酰亚胺（通用节点）', j: '—', doi: '' }
    ]
  },
  {
    id: 'BINOLDA', abbr: 'BINOL-DA', role: 'C2', type: 'linker', conf: 'A', cas: '121314-69-0', span: 'M', chiral: true, orthoOH: true,
    cn: '(R)-2,2′-二羟基-1,1′-联萘-3,3′-二甲醛', en: "(R)-2,2'-dihydroxy-[1,1'-binaphthalene]-3,3'-dicarbaldehyde",
    formula: 'C₂₂H₁₄O₄', core: '联萘酚（轴手性邻羟基）',
    smiles: 'O=CC1=CC2=CC=CC=C2C(C3=C(O)C(C=O)=CC4=CC=CC=C34)=C1O',
    alias: ["(R)-2,2'-dihydroxy-[1,1'-binaphthalene]-3,3'-dicarbaldehyde", "(R)-3,3'-diformyl-2,2'-dihydroxy-1,1'-binaphthyl", 'BINOL-DA', '(R)-BINOL-CHO', '手性联萘酚二醛'],
    cof: ['CHO'], free: ['OH'],
    freeNote: '轴手性 1,1′-联萘 + 2,2′-邻羟基，兼备 β-酮烯胺耐水成键、手性诱导与酚氧螯合能力',
    why: '手性 COF（CCOF）领域第一经典手性二醛，补齐“库里只有手性二胺、没有手性二醛”的短板。兼具稳定轴手性与邻羟基（可走 β-酮烯胺或与金属形成手性 Salen/酚氧配位位点），可用于不对称催化、手性荧光识别及稀土圆偏振发光（CPL）。',
    tags: ['轴手性 CCOF', '手性二醛', '邻羟基配位', 'CPL / 不对称催化'],
    papers: [
      { t: '(R)-BINOL-3,3′-二甲醛构筑手性 COF 与不对称催化/CPL（经典 CCOF 连接体）', j: '—', doi: '' }
    ]
  },
  {
    id: 'DPEN', abbr: 'DPEN', role: 'C2', type: 'linker', conf: 'A', cas: '35132-20-8', span: 'S', chiral: true,
    cn: '(1R,2R)-1,2-二苯基乙二胺', en: '(1R,2R)-1,2-diphenylethylenediamine',
    formula: 'C₁₄H₁₆N₂', core: '二苯基乙二胺（手性）',
    smiles: 'N[C@@H](C1=CC=CC=C1)[C@H](C2=CC=CC=C2)N',
    alias: ['(1R,2R)-1,2-diphenylethylenediamine', '(R,R)-DPEN', 'DPEN', '二苯基乙二胺'],
    cof: ['NH2'], free: [],
    freeNote: '两个氨基成键，(1R,2R)-双苯手性中心向骨架与 Salen 空腔传递刚性不对称环境',
    why: '与 DACH 齐名的最常用商业廉价手性二胺。相比环己二胺 DACH，两个刚性苯环提供更强的手性位阻诱导；与 Tp、DHTA、TFPB 等缩合可构建经典手性 Salen-COF 骨架。',
    tags: ['手性二胺', 'C₂ 对称', 'Salen-CCOF', '廉价易得'],
    papers: [
      { t: '(1R,2R)-DPEN 构筑手性 Salen-COF（经典 CCOF 二胺）', j: '—', doi: '' }
    ]
  },
  {
    id: 'DAPy26', abbr: '2,6-DAPy', role: 'C2v', type: 'linker', conf: 'A', cas: '141-86-6', span: 'S',
    cn: '2,6-二氨基吡啶', en: 'pyridine-2,6-diamine',
    formula: 'C₅H₇N₃', core: '吡啶（2,6-位）',
    smiles: 'NC1=NC(N)=CC=C1',
    alias: ['2,6-diaminopyridine', 'pyridine-2,6-diamine', '2,6-DAP', '2,6-DAPy', '2,6-二氨基吡啶'],
    cof: ['NH2'], free: ['PYR'],
    freeNote: '2,6-位张角约 120°（C2v 异孔几何），吡啶 N 与相邻亚胺/酮烯胺共同构成三齿金属口袋',
    why: '刚入库 DFP（2,6-吡啶二甲醛）的胺端孪生体，也是最便宜易得的 120° 折角 C2v 吡啶二胺。与 Tp、TFB、TFPPy、TFPy 等多醛缩合形成冠胺异孔吡啶 COF，吡啶 N 与双侧亚胺/酮烯胺氮共同构成三齿金属结合口袋。',
    tags: ['C2v 角型', 'DFP 胺端孪生', '极便宜', '三齿氮口袋'],
    papers: [
      { t: '2,6-二氨基吡啶基吡啶 COF（金属配位与微孔吸附通用连接体）', j: '—', doi: '' }
    ]
  },
  {
    id: 'Melamine', abbr: 'Melamine', role: 'C3', type: 'node', conf: 'A', cas: '108-78-1', span: 'S',
    cn: '三聚氰胺（2,4,6-三氨基-1,3,5-三嗪）', en: '1,3,5-triazine-2,4,6-triamine',
    formula: 'C₃H₆N₆', core: '1,3,5-三嗪（最小三胺）',
    smiles: 'NC1=NC(N)=NC(N)=N1',
    alias: ['melamine', '1,3,5-triazine-2,4,6-triamine', '2,4,6-triamino-1,3,5-triazine', 'MA', '三聚氰胺'],
    cof: ['NH2'], free: ['TRI_N'],
    freeNote: '三个氨基参与成网，中心三嗪三氮保留于超高含氮微孔骨架内',
    why: '价格极低、含氮量高达 66.7% 的最小 C3 三嗪节点（TAPT 的无苯环微孔版）。与 Tp、DHTA、PDA、DFP 等反应可得超微孔高氮 β-酮烯胺/亚胺网络（如 Tp-MA），富氮极性孔壁对金属离子与极性小分子亲和力极强。',
    tags: ['极便宜', '高氮微孔', 'C3 三嗪', 'Tp-MA'],
    papers: [
      { t: '三聚氰胺基富氮微孔 COF/SNW 网络（Tp-MA 等经典体系）', j: '—', doi: '' }
    ]
  },
  {
    id: 'HFPB', abbr: 'HFPB', role: 'C6', type: 'node', conf: 'A', cas: '1862220-96-9', span: 'L',
    cn: '六(4-甲酰基苯基)苯', en: 'hexakis(4-formylphenyl)benzene',
    formula: 'C₄₈H₃₀O₆', core: '六苯基苯（C6 六醛）',
    smiles: 'O=CC1=CC=C(C=C1)C2=C(C3=CC=C(C=O)C=C3)C(C4=CC=C(C=O)C=C4)=C(C5=CC=C(C=O)C=C5)C(C6=CC=C(C=O)C=C6)=C2C7=CC=C(C=O)C=C7',
    alias: ['hexakis(4-formylphenyl)benzene', "4,4',4'',4''',4'''',4'''''-(benzene-1,2,3,4,5,6-hexayl)hexabenzaldehyde", 'HFPB', 'HPB-6CHO', '六甲酰基苯基苯'],
    cof: ['CHO'], free: [],
    freeNote: '六个醛基全部参与 C6 成网，外围六苯环呈螺旋桨构象抑制紧密聚集淬灭',
    why: '库内首个 C6 六醛节点（此前全库 C6 仅有六胺 HATP）。六个外围苯环呈螺旋桨构象抑制聚集淬灭并赋予高连接稳定性，可与库内全部二胺（Pa-1、BD、Bpy、DPEN 等）解出高连接 6+2 网络。',
    tags: ['首个 C6 六醛', '六苯基苯', '高连接拓扑', '螺旋桨抗淬灭'],
    papers: [
      { t: '六(4-甲酰基苯基)苯构筑高连接 2D/3D COF（通用 C6 节点）', j: '—', doi: '' }
    ]
  },
  {
    id: 'TFPN', abbr: 'TFPN', role: 'C2', type: 'linker', conf: 'A', cas: '1835-49-0', span: 'S',
    cn: '2,3,5,6-四氟对苯二甲腈', en: '2,3,5,6-tetrafluoroterephthalonitrile',
    formula: 'C₈F₄N₂', core: '四氟苯二甲腈（邻二氟）',
    smiles: 'N#CC1=C(F)C(F)=C(C#N)C(F)=C1F',
    alias: ['2,3,5,6-tetrafluoroterephthalonitrile', 'tetrafluoroterephthalonitrile', 'TFTPN', 'TFPN', '四氟对苯二甲腈'],
    cof: ['ORF2'], free: ['CN'],
    freeNote: '两侧邻二氟与 HHTP 邻二酚成不可逆二噁英芳醚环（脱 HF），对位双 –CN 完整保留用于后修饰',
    why: '里程碑级聚芳醚 COF（PAE-COF，如 JUC-505 / COF-316）的核心连接体。在强吸电子双氰基活化下，两侧邻二氟与 HHTP 邻二酚发生不可逆亲核芳环取代（脱 HF）生成二噁英芳醚键——耐沸水、12 M HCl、18 M H₂SO₄、14 M NaOH 均不分解，且保留的 –CN 可后水解为 –COOH 或偕胺肟化用于金属/稀土捕集。',
    tags: ['PAE-COF 明星', 'JUC-505', '耐浓酸浓碱', '氰基后修饰'],
    papers: [
      { t: 'Chemically stable polyarylether-based covalent organic frameworks (JUC-505)', j: 'Nat. Chem. 2019, 11, 587', doi: '10.1038/s41557-019-0238-5' }
    ]
  },

  /* ========== 第十三批：2026-12-08 科研军火库扩充（22 个高价值/课题契合单体） ========== */
  {
    id: 'DTFP', abbr: 'DTFP', role: 'C3', type: 'node', conf: 'A', cas: '58343-11-6', span: 'S',
    cn: '2,4-二羟基-1,3,5-苯三甲醛', en: '2,4-dihydroxybenzene-1,3,5-tricarbaldehyde',
    formula: 'C₉H₆O₅', core: '苯（二羟基）',
    smiles: 'C1=C(C(=C(C(=C1C=O)O)C=O)O)C=O',
    alias: ['2,4-dihydroxybenzene-1,3,5-tricarbaldehyde', '2,4-dihydroxy-1,3,5-triformylbenzene', '2,4,6-triformylresorcinol', 'DTFP', '二羟基苯三甲醛'],
    cof: ['CHO'], free: ['OH'], orthoOH: false,
    caveat: '三个醛基共享两个邻羟基（至多 2/3 酮烯胺 + 1/3 亚胺混合键），本库将 orthoOH 记为 false 以防按满键 β-酮烯胺误算计量；配酰肼走腙键时不受此限。',
    freeNote: '2 个邻羟基构成 2/3 酮烯胺/分子内氢键保护，兼具浅色低自吸收与较高 T₁ 能级',
    why: '补齐 TFB(0-OH) → HTPB(1-OH) → DTFP(2-OH) → Tp(3-OH) 梯度邻羟基拼图（Nat. Commun. 2023）。相比满羟基 Tp，减少一个羟基可显著消除深橙红内滤效应并抬高三线态 T₁，配 DETH/DBTH/2,6-PDH 酰肼构筑浅色耐水 Eu³⁺ 发光 COF 极稳。',
    tags: ['梯度邻羟基', '2-OH 中间态', '浅色酮烯胺', '课题二方案 B'],
    papers: [
      { t: 'Tuning excited state electronic structure and charge transport in COFs (TFB/HTPB/DTFP/Tp-DETH)', j: 'Nat. Commun. 2023, 14, 1525', doi: '10.1038/s41467-023-36710-x' }
    ]
  },
  {
    id: 'DBTB', abbr: 'DBTB', role: 'C4', type: 'node', conf: 'A', cas: '286385-47-5', span: 'M',
    cn: '4,4′-二羟基联苯-3,3′,5,5′-四甲醛', en: "4,4'-dihydroxy-[1,1'-biphenyl]-3,3',5,5'-tetracarbaldehyde",
    formula: 'C₁₆H₁₀O₆', core: '联苯（双邻羟基四醛）',
    smiles: 'C1=C(C=C(C(=C1C=O)O)C=O)C2=CC(=C(C(=C2)C=O)O)C=O',
    alias: ["4,4'-dihydroxy-[1,1'-biphenyl]-3,3',5,5'-tetracarbaldehyde", "3,3',5,5'-tetraformyl-4,4'-biphenyldiol", 'DBTB', '二羟基联苯四甲醛'],
    cof: ['CHO'], free: ['OH'], orthoOH: false,
    caveat: '四个醛基共享两个邻羟基（至多 1/2 酮烯胺），orthoOH 记为 false；与 DETH 等酰肼反应时按腙键计算，同时注意光照下易产生光生自由基（可能淬灭常亮稀土，适合光门控防伪开关）。',
    freeNote: '两个 4,4′-酚羟基各邻接两侧醛基，形成分子内氢键与光致互变/自由基开关中心',
    why: '2024 Nat. Commun. 光致变色明星四醛：配 DETH 超声 1 h 即可宏量（>10 g）得高结晶 COF，50 次光照循环不分解。用于稀土体系时可做“光致自由基可逆开关调控发光”的动态加密/防伪材料。',
    tags: ['C4 邻羟基四醛', '超声 1h 宏量', '光致变色', '光门控开关'],
    papers: [
      { t: 'DBTB-DETH-COF reversible photochromic framework via rapid sonochemical synthesis', j: 'Nat. Commun. 2024, 15, 8484', doi: '10.1038/s41467-024-52788-3' }
    ]
  },
  {
    id: 'DHI', abbr: 'DHI', role: 'C2v', type: 'linker', conf: 'A', cas: '14969-34-7', span: 'S',
    cn: '4,6-二羟基间苯二甲醛', en: '4,6-dihydroxyisophthalaldehyde',
    formula: 'C₈H₆O₄', core: '间苯二酚（邻羟基 C2v）',
    smiles: 'C1=C(C(=CC(=C1C=O)O)O)C=O',
    alias: ['4,6-dihydroxyisophthalaldehyde', '4,6-dihydroxybenzene-1,3-dicarbaldehyde', 'DHI', '4,6-二羟基间苯二甲醛'],
    cof: ['CHO'], free: ['OH'], orthoOH: true,
    freeNote: '两个酚羟基均位于醛基邻位（orthoOH: true），120° 折角提供异孔 β-酮烯胺与 ESIPT 发光位点',
    why: 'DHTA（对位线性）的 120° 折角 C2v 孪生体，且两醛均有邻羟基可走满键 β-酮烯胺。配 TAPT/TAPB/TAPPy/HATP 可切出异孔耐水 ESIPT 骨架，共轭短、发射停留在蓝绿区，不与 Eu³⁺ 592/615 nm 叠峰。',
    tags: ['C2v 折角二醛', 'β-酮烯胺', '短共轭 ESIPT', 'DHTA 异构对照'],
    papers: [
      { t: '邻羟基间苯二甲醛基折角 β-酮烯胺与 ESIPT 发光 COF（DHTA 异构体）', j: '—', doi: '' }
    ]
  },
  {
    id: 'DHBPDA', abbr: 'DHBPDA', role: 'C2', type: 'linker', conf: 'A', cas: '14969-32-5', span: 'M',
    cn: '3,3′-二羟基联苯-4,4′-二甲醛', en: "3,3'-dihydroxy-[1,1'-biphenyl]-4,4'-dicarbaldehyde",
    formula: 'C₁₄H₁₀O₄', core: '联苯（邻羟基）',
    smiles: 'C1=CC(=C(C=C1C2=CC(=C(C=C2)C=O)O)O)C=O',
    alias: ["3,3'-dihydroxy-[1,1'-biphenyl]-4,4'-dicarbaldehyde", "3,3'-dihydroxybiphenyl-4,4'-dicarboxaldehyde", 'DHBPDA', '二羟基联苯二甲醛'],
    cof: ['CHO'], free: ['OH'], orthoOH: true,
    freeNote: '3,3′-酚羟基严格位于 4,4′-醛基邻位（orthoOH: true），联苯单键扭转抑制红移与堆叠',
    why: 'DHTA 的联苯扩孔版、同时避开 DHNDA（萘环）红移到 590–690 nm 与 Eu³⁺ 撞峰的陷阱。联苯非共平面扭转既放大孔径利好体液标志物传质，又把骨架 ESIPT 发射留在蓝绿窗口，配 SBF-NH2 / TAPPy / TAPB 极佳。',
    tags: ['邻羟基联苯二醛', 'β-酮烯胺', '扩孔不红移', 'ESIPT'],
    papers: [
      { t: '3,3′-二羟基联苯-4,4′-二甲醛构筑扩孔邻羟基 β-酮烯胺/ESIPT COF（通用连接体）', j: '—', doi: '' }
    ]
  },
  {
    id: 'TAPO', abbr: 'TAPO', role: 'C3', type: 'node', conf: 'A', cas: '114491-15-5', span: 'S',
    cn: '2,4,6-三氨基间苯三酚', en: '2,4,6-triaminobenzene-1,3,5-triol',
    formula: 'C₆H₉N₃O₃', core: '苯（三邻氨基酚）',
    smiles: 'C1(=C(C(=C(C(=C1O)N)O)N)O)N',
    alias: ['2,4,6-triaminobenzene-1,3,5-triol', '2,4,6-triaminophloroglucinol', 'TAPO', 'TABP', '三氨基间苯三酚'],
    cof: ['NH2'], free: ['OH'], oap: true,
    caveat: '市售多为三盐酸盐（3HCl）形态防氧化，投料称量按实际盐型换算分子量并在惰性气氛下加碱释放游离胺。',
    freeNote: '三个氨基两侧皆为邻羟基（oap: true），高温脱水闭环生成极稳全芳香苯并三噁唑（PBO）节点',
    why: '全库首个 C3 邻氨基酚节点（此前仅有 C2 邻氨基酚 Pa-2OH/BD(OH)₂）。加入后，库内所有带稀土口袋的 C2/C2v 二醛（Bpy-DA、DFP、PhenDA、Tpy-CHO、Bpy-6,6′-DA）全部能一步走进耐浓酸耐沸水的苯并噁唑 COF 路线，且无亚胺水解与翻转淬灭。',
    tags: ['首个 C3 邻氨基酚', '苯并噁唑 PBO-COF', '超耐酸碱水稳', '强蓝绿发光'],
    papers: [
      { t: '2,4,6-三氨基间苯三酚构筑超稳定苯并噁唑 COF（PBO-COF 经典节点）', j: '—', doi: '' }
    ]
  },
  {
    id: 'DABTz', abbr: 'DABTz', role: 'C2v', type: 'linker', conf: 'A', cas: '5407-51-2', span: 'S',
    cn: '2,6-二氨基苯并噻唑', en: 'benzo[d]thiazole-2,6-diamine',
    formula: 'C₇H₇N₃S', core: '苯并噻唑（不对称折角）',
    smiles: 'C1=CC2=C(C=C1N)SC(=N2)N',
    alias: ['2,6-diaminobenzothiazole', 'benzo[d]thiazole-2,6-diamine', 'DABTz', '2,6-二氨基苯并噻唑'],
    cof: ['NH2'], free: [],
    freeNote: '2,6-位不对称折角（C₁h）在 β-酮烯胺骨架中锁死 C–N/C=C 键扭转（AIRT），噻唑 N/S 可辅助配位',
    why: '2025 Angew. 破解传统 β-酮烯胺发光暗的王牌单体！与 Tp 缩合得 TpBa COF，不对称折角触发“角度诱导限制扭转（AIRT）”效应大幅抑制非辐射衰变，原料廉价市售；嫁接 Eu³⁺ 做三峰发光尚属空白蓝海。',
    tags: ['AIRT 限制扭转', 'β-酮烯胺增亮', '不对称 C2v', '2025 Angew.'],
    papers: [
      { t: 'Angle-induced restricted twisting (AIRT) in asymmetric β-ketoenamine TpBa COF', j: 'Angew. Chem. Int. Ed. 2025, 64, e202518097', doi: '10.1002/anie.202518097' }
    ]
  },
  {
    id: 'CHDA', abbr: 'CHDA', role: 'C2', type: 'linker', conf: 'A', cas: '2615-25-0', span: 'S',
    cn: '反式-1,4-二氨基环己烷', en: 'trans-1,4-diaminocyclohexane',
    formula: 'C₆H₁₄N₂', core: '饱和环己烷（破共轭）',
    smiles: 'C1CC(CCC1N)N',
    alias: ['trans-1,4-diaminocyclohexane', '(1r,4r)-cyclohexane-1,4-diamine', 'CHDA', '反式1,4-环己二胺'],
    cof: ['NH2'], free: [],
    caveat: '务必选购反式构型 CAS 2615-25-0（顺反混合物为 3114-70-3）；脂肪胺碱性较强，缩合结晶需精准控制醋酸/调制剂用量。',
    freeNote: '饱和脂环主动截断层内 π 共轭并撑大层间距，阻断层间 π–π 堆叠 ACQ 同时显著抬高三线态 T₁',
    why: '2023 JACS 创纪录 57% 固态 PLQY（配 TFPE）+ 耐酸稳定性的破局单体！一刀同时解决稀土 COF 两大死穴——“ACQ 聚集淬灭”和“全芳香共轭拉低 T₁ 敏化不了 Tb³⁺/Dy³⁺”，目前全球稀土发光 COF 领域几乎空白。',
    tags: ['57% PLQY 范式', '饱和破共轭', '高 T₁ 托底', '抗 ACQ'],
    papers: [
      { t: 'Saturated Linkers in Two-Dimensional COFs Boost Their Luminescence (57% PLQY)', j: 'J. Am. Chem. Soc. 2023, 145, 14417', doi: '10.1021/jacs.3c03614' }
    ]
  },
  {
    id: 'CHDH', abbr: 'CHDH', role: 'C2', type: 'linker', conf: 'A', cas: '13044-03-6', span: 'M',
    cn: '反式-1,4-环己烷二甲酰肼', en: 'trans-cyclohexane-1,4-dicarbohydrazide',
    formula: 'C₈H₁₆N₄O₂', core: '饱和环己烷（二酰肼）',
    smiles: 'C1CC(CCC1C(=O)NN)C(=O)NN',
    alias: ['trans-cyclohexane-1,4-dicarbohydrazide', 'trans-1,4-cyclohexanedicarbohydrazide', 'CHDH', '反式环己烷二甲酰肼'],
    cof: ['NHNH2'], free: [],
    caveat: '13044-03-6 为反式构型；非指定顺反异构常用 27327-67-9，合成晶态 COF 建议指定反式。',
    freeNote: '饱和环己烷截断共轭托高 T₁ + 双酰肼羰基氧可锚定 Ln³⁺，腙键耐水解且比脂肪胺更易调控结晶',
    why: 'CHDA 的酰肼升级版：兼得饱和脂环“高 PLQY + 高 T₁”与腙键“易结晶 + 耐尿液酸碱 + 羰基氧配位口袋”双重优势。配 TFPy、TFPE、HTPB、DTFP、BTPA 是极具潜力的单稀土高亮度新结构。',
    tags: ['饱和酰肼', '高 T₁ + 耐水腙键', '抗 ACQ', '配位羰基'],
    papers: [
      { t: '饱和环己烷二酰肼构筑非共轭高荧光耐水腙键 COF（CHDA 酰肼路线）', j: '—', doi: '' }
    ]
  },
  {
    id: 'BTPA', abbr: 'BTPA', role: 'C3', type: 'node', conf: 'A', cas: '', span: 'L',
    cn: '1,3,5-三(6-甲酰基吡啶-3-基)苯', en: "5,5',5''-(benzene-1,3,5-triyl)tripicolinaldehyde",
    formula: 'C₂₄H₁₅N₃O₃', core: '三吡啶基苯（2-吡啶甲醛臂）',
    smiles: 'C1=CC(=NC=C1C2=CC(=CC(=C2)C3=CN=C(C=C3)C=O)C4=CN=C(C=C4)C=O)C=O',
    alias: ["5,5',5''-(benzene-1,3,5-triyl)tripicolinaldehyde", '1,3,5-tris(6-formylpyridin-3-yl)benzene', 'BTPA', '三吡啶甲醛苯'],
    cof: ['CHO'], free: ['PYR'],
    caveat: 'PubChem 收录为 CID 102218697，目前无公开商业 CAS 号（可由 1,3,5-苯三硼酸频哪醇酯与 5-溴吡啶-2-甲醛一步 Suzuki 偶联制得）。',
    freeNote: '三个 2-吡啶甲醛臂的吡啶 N 紧邻醛基，与酰肼缩合后原位生成三齿吡啶-酰肼 N,N,O 稀土螯合口袋',
    why: '2024 Nat. Commun. 明星三吡啶节点！与常规 TFPy 不同，它的吡啶氮就在醛基邻位，配 DBTH/DETH/TDH 酰肼会直接在每条边长出“吡啶 N + 亚胺 N + 羰基 O”三齿口袋，把 DPA 天线逻辑内置进 C3 节点。',
    tags: ['2-吡啶甲醛臂', '原位 N,N,O 稀土袋', 'C3 节点', '2024 Nat. Commun.'],
    papers: [
      { t: 'Engineering the pore environment of antiparallel stacked COFs (BTPA-DBTH / ACOF-1)', j: 'Nat. Commun. 2024, 15, 4802', doi: '10.1038/s41467-024-46942-0' }
    ]
  },
  {
    id: 'Bpy66DA', abbr: "Bpy-6,6'-DA", role: 'C2v', type: 'linker', conf: 'A', cas: '49669-26-3', span: 'M',
    cn: '2,2′-联吡啶-6,6′-二甲醛', en: "[2,2'-bipyridine]-6,6'-dicarbaldehyde",
    formula: 'C₁₂H₈N₂O₂', core: '联吡啶（6,6′-位四齿口袋）',
    smiles: 'C1=CC(=NC(=C1)C2=CC=CC(=N2)C=O)C=O',
    alias: ["[2,2'-bipyridine]-6,6'-dicarbaldehyde", "2,2'-bipyridine-6,6'-dicarboxaldehyde", "Bpy-6,6'-DA", 'Bpy66DA', '6,6′-联吡啶二甲醛'],
    cof: ['CHO'], free: ['PYR'],
    freeNote: '6,6′-双醛紧邻 2,2′-联吡啶双氮，缩合胺或酰肼后直接围出 N,N,N,N 或 O,N,N,O 四齿超强稀土螯合钳',
    why: '现有 5,5′-BpyDA 的“强螯合升级版”。5,5′-位只提供双齿 N,N 容易被游离 DPA 或体液竞争配体拔走 Eu³⁺；6,6′-位把两个亚胺/酰肼臂拉到联吡啶氮身旁形成四齿包裹钳，大幅挤掉配位水并死锁 Eu³⁺ 抗浸出。',
    tags: ['四齿稀土钳', 'C2v 折角', '防 Eu 浸出', '联吡啶升级'],
    papers: [
      { t: '2,2′-联吡啶-6,6′-二甲醛构筑多齿稀土/过渡金属配位 COF（通用口袋连接体）', j: '—', doi: '' }
    ]
  },
  {
    id: 'DAPhen38', abbr: 'DAPhen', role: 'C2', type: 'linker', conf: 'A', cas: '1824344-35-5', span: 'M',
    cn: '3,8-二氨基-1,10-菲咯啉', en: '1,10-phenanthroline-3,8-diamine',
    formula: 'C₁₂H₁₀N₄', core: '1,10-菲咯啉（线性 C2）',
    smiles: 'C1=CC2=CC(=CN=C2C3=NC=C(C=C31)N)N',
    alias: ['3,8-diamino-1,10-phenanthroline', '1,10-phenanthroline-3,8-diamine', 'DAPhen', '3,8-二氨基菲咯啉'],
    cof: ['NH2'], free: ['PYR'],
    freeNote: '刚性 1,10-菲咯啉双氮 60° 螯合夹完整朝向孔道且 2,9-位无空间拥挤，T₁ ≈ 22,075 cm⁻¹ 精准匹配 Eu³⁺',
    why: '库内 PhenDA（2,9-二甲醛）的胺端搭档！此前全库没有菲咯啉二胺，无法与 Tp/HTPB/DTFP/TFPE/SBF-CHO 直接缩合。3,8-位呈线性 C2 易结晶，且把顶级稀土协同天线 phen（见配体库）直接共价锁进 β-酮烯胺或 3D 骨架。',
    tags: ['菲咯啉二胺', '内置 phen 天线', 'Eu³⁺ 强敏化', '线性 C2'],
    papers: [
      { t: 'Phenanthroline-integrated COFs for lanthanide/actinide chelation and sensing', j: 'Adv. Mater. 2025, 37, 2414659', doi: '10.1002/adma.202414659' }
    ]
  },
  {
    id: 'TpyCHO', abbr: 'Tpy-CHO', role: 'C2', type: 'linker', conf: 'A', cas: '228864-57-1', span: 'L',
    cn: '2,2′:6′,2″-三联吡啶-5,5″-二甲醛', en: "[2,2':6',2''-terpyridine]-5,5''-dicarbaldehyde",
    formula: 'C₁₇H₁₁N₃O₂', core: '三联吡啶（三齿 N,N,N 钳）',
    smiles: 'C1=CC(=NC(=C1)C2=NC=C(C=C2)C=O)C3=NC=C(C=C3)C=O',
    alias: ["[2,2':6',2''-terpyridine]-5,5''-dicarbaldehyde", "2,2':6',2''-terpyridine-5,5''-dicarboxaldehyde", 'Tpy-CHO', 'TpyCHO', '三联吡啶二甲醛'],
    cof: ['CHO'], free: ['PYR'],
    freeNote: '内置刚性三齿 N,N,N 三联吡啶螯合钳，对 Eu³⁺/Tb³⁺ 亲和力与挤水能力显著高于双齿联吡啶',
    why: '全库首个三联吡啶（terpyridine）单体！相比联吡啶，三联吡啶提供三齿刚性 N,N,N 配位口袋且摩尔吸光系数高，是稀土超分子发光的王牌天线。配 TAPB、TAPA、SBF-NH2、CHDA 或 TPBH 可构筑免外加 DPA 的长寿命 Eu³⁺-COF。',
    tags: ['首个三联吡啶', '三齿 N,N,N 钳', '内置稀土天线', '大孔 C2'],
    papers: [
      { t: '2,2′:6′,2″-三联吡啶-5,5″-二甲醛构筑三齿金属配位 COF（通用天线连接体）', j: '—', doi: '' }
    ]
  },
  {
    id: 'BD2COOH', abbr: 'BD-2COOH', role: 'C2', type: 'linker', conf: 'A', cas: '2130-56-5', span: 'M',
    cn: '3,3′-二羧基联苯胺', en: "4,4'-diamino-[1,1'-biphenyl]-3,3'-dicarboxylic acid",
    formula: 'C₁₄H₁₂N₂O₄', core: '联苯（双羧基）',
    smiles: 'C1=CC(=C(C=C1C2=CC(=C(C=C2)N)C(=O)O)C(=O)O)N',
    alias: ["4,4'-diamino-[1,1'-biphenyl]-3,3'-dicarboxylic acid", "3,3'-dicarboxybenzidine", 'BD-2COOH', 'BD2COOH', 'DCB', '3,3′-二羧基联苯胺'],
    codeNote: '部分文献将本单体简写为 DCB，但本库 DCB 已指 1,4-二氰基苯；此处 id 记为 BD2COOH，搜 DCB 会同时展示两条。',
    cof: ['NH2'], free: ['COOH'],
    freeNote: '两个邻位羧基提供强硬氧配位位点（极契合硬酸 Ln³⁺），且联苯跨度比 Pa-2COOH 更大',
    why: 'Pa-2COOH 的联苯扩孔版！稀土离子（Eu³⁺/Tb³⁺）属典型硬路易斯酸，对硬氧羧基亲和力远超中性氮；同时两个羧基位于氨基邻位，可与亚胺/酮烯胺氮协同形成 N,O 螯合袋，且更大孔径利好尿液/体液标志物快速扩散。',
    tags: ['硬氧双羧基', '扩孔联苯', '强锁 Eu/Tb', '体液传质快'],
    papers: [
      { t: '3,3′-二羧基联苯胺基羧基功能化 COF 用于稀土配位与荧光传感（经典羧基连接体）', j: '—', doi: '' }
    ]
  },
  {
    id: 'DFBA', abbr: 'DFBA', role: 'C2v', type: 'linker', conf: 'A', cas: '319488-75-0', span: 'S',
    cn: '3,5-二甲酰基苯甲酸', en: '3,5-diformylbenzoic acid',
    formula: 'C₉H₆O₄', core: '苯甲酸（C2v 二醛）',
    smiles: 'C1=C(C=C(C=C1C=O)C(=O)O)C=O',
    alias: ['3,5-diformylbenzoic acid', '5-carboxyisophthalaldehyde', 'DFBA', '3,5-二甲酰基苯甲酸'],
    cof: ['CHO'], free: ['COOH'],
    freeNote: '全库首个自带游离 –COOH 的醛单体，5-位羧基精准指向孔心用于锚定 Eu³⁺/Tb³⁺ 或接枝生物探针',
    why: '补齐“全库所有带羧基单体全在胺端、醛端为零”的长期短板！加入后，库里的发光胺节点（SBF-NH2、TPE、Py-TA、TAPPy、TAPB）及三酰肼（BTH、TPBH）全部可以直接一步挂上硬氧羧基锚定稀土或做 EDC/NHS 偶联。',
    tags: ['首个羧基醛', 'C2v 折角', '硬氧锚定 Ln³⁺', 'EDC 生物偶联'],
    papers: [
      { t: '3,5-二甲酰基苯甲酸构筑羧基孔壁 COF 与金属配位传感（通用羧基二醛）', j: '—', doi: '' }
    ]
  },
  {
    id: 'TDH', abbr: 'TDH', role: 'C2', type: 'linker', conf: 'A', cas: '136-64-1', span: 'S',
    cn: '对苯二甲酰肼', en: 'terephthalohydrazide',
    formula: 'C₈H₁₀N₄O₂', core: '苯（基准二酰肼）',
    smiles: 'C1=CC(=CC=C1C(=O)NN)C(=O)NN',
    alias: ['terephthalohydrazide', 'terephthalic dihydrazide', 'benzene-1,4-dicarbohydrazide', 'TDH', 'TFH', '对苯二甲酰肼'],
    cof: ['NHNH2'], free: [],
    freeNote: '无侧链的“裸”线性二酰肼基准；酰肼羰基氧与 NH 仍可提供氢键与弱配位位点',
    why: '酰肼 COF 最基础、最便宜的线性对照基准（补齐 DETH/DBTH/DHTP 缺少无侧链对照的空白）。做课题二方案 B 论文时，拿 TDH（无烷氧链）vs DETH（乙氧基）vs DBTH（丁氧基）对比 Eu³⁺ 寿命，可铁证疏水链排挤配位水的作用。',
    tags: ['酰肼基准对照', '极便宜现货', '疏水链对照组', '线性 C2'],
    papers: [
      { t: '对苯二甲酰肼基耐水腙键 COF（经典对照连接体）', j: '—', doi: '' }
    ]
  },
  {
    id: 'IDH', abbr: 'IDH', role: 'C2v', type: 'linker', conf: 'A', cas: '2760-98-7', span: 'S',
    cn: '间苯二甲酰肼', en: 'isophthalohydrazide',
    formula: 'C₈H₁₀N₄O₂', core: '间苯（C2v 二酰肼）',
    smiles: 'C1=CC(=CC(=C1)C(=O)NN)C(=O)NN',
    alias: ['isophthalohydrazide', 'isophthalic dihydrazide', 'benzene-1,3-dicarbohydrazide', 'IDH', '间苯二甲酰肼'],
    cof: ['NHNH2'], free: [],
    freeNote: '120° 折角无氮对照骨架，几何构型与 2,6-PDH 完全同构但少了中心吡啶 N',
    why: '课题二方案 A（2,6-PDH 吡啶口袋）写高水平机理章节必配的“无吡啶氮精准对照”！将 TFPE/TFPy + 2,6-PDH 与 TFPE/TFPy + IDH 平行合成，结构同构仅差一个吡啶氮，可一锤定音证明吡啶 N 三齿螯合对 Eu³⁺ 敏化与抗浸出的决定性贡献。',
    tags: ['2,6-PDH 精准对照', 'C2v 二酰肼', '极便宜现货', '机理实证'],
    papers: [
      { t: '间苯二甲酰肼作 2,6-吡啶二甲酰肼同构对照连接体（通用折角酰肼）', j: '—', doi: '' }
    ]
  },
  {
    id: 'BPDH', abbr: 'BPDH', role: 'C2', type: 'linker', conf: 'A', cas: '4073-75-0', span: 'M',
    cn: '4,4′-联苯二甲酰肼', en: "[1,1'-biphenyl]-4,4'-dicarbohydrazide",
    formula: 'C₁₄H₁₄N₄O₂', core: '联苯（线性二酰肼）',
    smiles: 'C1=CC(=CC=C1C2=CC=C(C=C2)C(=O)NN)C(=O)NN',
    alias: ["[1,1'-biphenyl]-4,4'-dicarbohydrazide", "biphenyl-4,4'-dicarbohydrazide", 'BPDH', '联苯二甲酰肼'],
    cof: ['NHNH2'], free: [],
    freeNote: '联苯跨度扩孔且无联吡啶氮，用作 Bpy-DH 的精准无氮对照组',
    why: '一方面是 TDH 的联苯扩孔版（放大孔径利好大分子标志物进出），另一方面是 Bpy-DH（2,2′-联吡啶-5,5′-二甲酰肼）的精准同构对照单体，用来定量拆分联吡啶氮配位对 Eu³⁺ 发光与选择性的净贡献。',
    tags: ['Bpy-DH 对照组', '扩孔联苯酰肼', '线性 C2'],
    papers: [
      { t: '4,4′-联苯二甲酰肼构筑扩孔腙键 COF 及联吡啶对照研究（通用连接体）', j: '—', doi: '' }
    ]
  },
  {
    id: 'TPBH', abbr: 'TPBH', role: 'C3', type: 'node', conf: 'A', cas: '1332896-69-1', span: 'L',
    cn: '1,3,5-三(4-酰肼基苯基)苯', en: "5'-(4-(hydrazinecarbonyl)phenyl)-[1,1':3',1''-terphenyl]-4,4''-dicarbohydrazide",
    formula: 'C₂₇H₂₄N₆O₃', core: '三苯基苯（C3 大孔三酰肼）',
    smiles: 'C1=CC(=CC=C1C2=CC(=CC(=C2)C3=CC=C(C=C3)C(=O)NN)C4=CC=C(C=C4)C(=O)NN)C(=O)NN',
    alias: ["5'-(4-(hydrazinecarbonyl)phenyl)-[1,1':3',1''-terphenyl]-4,4''-dicarbohydrazide", '1,3,5-tris(4-(hydrazinecarbonyl)phenyl)benzene', 'TPBH', 'TPH', '三苯基苯三酰肼'],
    cof: ['NHNH2'], free: [],
    freeNote: '三臂扩孔三酰肼节点，与含吡啶/菲咯啉/三联吡啶二醛配对时在孔壁均匀阵列耐水腙键口袋',
    why: '补齐“全库 C3 三酰肼只有极小孔 BTH”的短板！作为 TAPB/TFPB 的酰肼孪生体，TPBH 可把库里所有稀土天线二醛（DFP、PhenDA、Bpy-DA、Bpy-6,6′-DA、Tpy-CHO、DFBA、BINOL-6,6′-DA）全部拉进大孔耐水腙键 COF 体系。',
    tags: ['C3 扩孔三酰肼', '大孔腙键', '配天线二醛', 'TAPB 酰肼版'],
    papers: [
      { t: '1,3,5-三(4-酰肼基苯基)苯构筑大孔耐水腙键 COF（通用 C3 酰肼节点）', j: '—', doi: '' }
    ]
  },
  {
    id: 'SBFCHO', abbr: 'SBF-CHO', role: 'C4t', type: 'node', conf: 'A', cas: '124575-63-9', span: 'M',
    cn: '9,9′-螺二芴-2,2′,7,7′-四甲醛', en: "9,9'-spirobi[fluorene]-2,2',7,7'-tetracarbaldehyde",
    formula: 'C₂₉H₁₆O₄', core: '9,9′-螺二芴（3D 正交四醛）',
    smiles: 'C1=CC2=C(C=C1C=O)C3(C4=C2C=CC(=C4)C=O)C5=C(C=CC(=C5)C=O)C6=C3C=C(C=C6)C=O',
    alias: ["9,9'-spirobi[fluorene]-2,2',7,7'-tetracarbaldehyde", "2,2',7,7'-tetraformyl-9,9'-spirobifluorene", 'SBF-CHO', 'SBF-4CHO', 'SP-CHO', '螺二芴四甲醛'],
    cof: ['CHO'], free: [],
    freeNote: '两个 90° 正交芴平面强力抑制堆叠 ACQ，自带高亮刚性蓝光，四个醛基搭建 3D 开放孔道',
    why: 'SBF-NH2 的醛端孪生体（中科研伸等有现货）！加入后，库内全部含稀土配位位点的二胺/二酰肼（Bpy、DAPhen、BD-2COOH、2,6-PDH、Bpy-DH、CHDA）以及手性单体（DACH、DPEN、BINAM、L-TDH）全部可以直接一步搭建 3D 正交抗 ACQ 螺二芴发光/手性骨架！',
    tags: ['3D 螺二芴四醛', '抗 ACQ 蓝光', 'C4t 节点', '课题二方案 C 扩展'],
    papers: [
      { t: '9,9′-螺二芴四甲醛构筑 3D 抗聚集淬灭发光与手性 COF（通用 3D 四醛节点）', j: '—', doi: '' }
    ]
  },
  {
    id: 'TFAda', abbr: 'TFAda', role: 'C4t', type: 'node', conf: 'A', cas: '645401-15-6', span: 'L',
    cn: '1,3,5,7-四(4-甲酰基苯基)金刚烷', en: '1,3,5,7-tetrakis(4-formylphenyl)adamantane',
    formula: 'C₃₈H₃₂O₄', core: '金刚烷（刚性 3D 饱和四醛）',
    smiles: 'C1C2(CC3(CC1(CC(C2)(C3)C4=CC=C(C=C4)C=O)C5=CC=C(C=C5)C=O)C6=CC=C(C=C6)C=O)C7=CC=C(C=C7)C=O',
    alias: ['1,3,5,7-tetrakis(4-formylphenyl)adamantane', "4,4',4'',4'''-(adamantane-1,3,5,7-tetrayl)tetrabenzaldehyde", 'TFAda', 'TFPAda', '四甲酰基苯基金刚烷'],
    cof: ['CHO'], free: [],
    freeNote: '中心饱和金刚烷既锁定刚性正四面体 3D 拓扑，又天然切断四条芳臂之间的跨节点共轭、维持高 T₁',
    why: 'TAA（金刚烷四胺）的醛端孪生体。相比四苯甲烷 TFPM 更刚性、不易过度穿插坍塌；且饱和金刚烷核天然具备“阻断共轭托高 T₁ + 3D 抗 ACQ”双重光物理优势，配 Bpy、DAPhen、2,6-PDH、L-TDH 可构筑秒级响应 3D 稀土 COF。',
    tags: ['3D 金刚烷四醛', '跨节点破共轭', '高 T₁ + 抗穿插', 'C4t 节点'],
    papers: [
      { t: '1,3,5,7-四(4-甲酰基苯基)金刚烷构筑刚性 3D dia COF（TAA 醛端搭档）', j: '—', doi: '' }
    ]
  },
  {
    id: 'BINOL66DA', abbr: "BINOL-6,6'-DA", role: 'C2', type: 'linker', conf: 'A', cas: '264149-62-4', span: 'M', chiral: true, orthoOH: false,
    cn: '(R)-2,2′-二羟基-1,1′-联萘-6,6′-二甲醛', en: "(R)-2,2'-dihydroxy-[1,1'-binaphthalene]-6,6'-dicarbaldehyde",
    formula: 'C₂₂H₁₄O₄', core: '联萘酚（6,6′-线性轴手性）',
    smiles: 'C1=CC2=C(C=CC(=C2C3=C(C=CC4=C3C=CC(=C4)C=O)O)O)C=C1C=O',
    alias: ["(R)-2,2'-dihydroxy-[1,1'-binaphthalene]-6,6'-dicarbaldehyde", "(R)-6,6'-diformyl-1,1'-bi-2-naphthol", "BINOL-6,6'-DA", 'BINOL66DA', '手性6,6-联萘酚二甲醛'],
    cof: ['CHO'], free: ['OH'],
    caveat: '264149-62-4 为 (R)-构型，(S)-对映体为 1293999-95-7；因羟基在 2,2′-位、醛基在远端 6,6′-位，不构成邻羟基，orthoOH 为 false。',
    freeNote: '6,6′-醛基远离 2,2′-酚羟基，缩合位阻远低于 3,3′-BINOL-DA，且保留完整的 2,2′-轴手性双酚钳用于稀土手性配位与 CPL',
    why: '课题一（手性稀土 COF / CPL）升级重器！原有 3,3′-BINOL-DA 因醛基紧挨联萘拥挤区常较难结晶；换成 6,6′-线性位后结晶度大幅提高，且 2,2′-联萘酚羟基空出来专职螯合 Eu³⁺ 或修饰手性侧链，更利于放大圆偏振发光（CPL）与体液手性识别。',
    tags: ['轴手性 CCOF', '6,6′-高结晶', 'CPL 稀土手性', '课题一利器'],
    papers: [
      { t: '(R)/(S)-2,2′-二羟基-1,1′-联萘-6,6′-二甲醛构筑高结晶轴手性 COF 与 CPL（经典手性二醛）', j: '—', doi: '' }
    ]
  },
  {
    id: 'LTDH', abbr: 'L-TDH', role: 'C2', type: 'linker', conf: 'A', cas: '54789-92-3', span: 'S', chiral: true,
    cn: 'L-酒石酸二酰肼', en: '(2R,3R)-2,3-dihydroxysuccinohydrazide',
    formula: 'C₄H₁₀N₄O₄', core: '酒石酸（天然手性二酰肼）',
    smiles: '[C@@H]([C@H](C(=O)NN)O)(C(=O)NN)O',
    alias: ['(2R,3R)-2,3-dihydroxysuccinohydrazide', 'L-tartaric acid dihydrazide', 'tartaric dihydrazide', 'L-TDH', 'LTDH', 'L-酒石酸二酰肼'],
    cof: ['NHNH2'], free: ['OH'],
    freeNote: '天然 L-酒石酸双手性中心 + 双羟基 + 双酰肼羰基氧，兼顾饱和高 T₁、亲水体液识别与手性稀土螯合',
    why: '全库首个手性酰肼单体，原料极便宜！把“手性诱导 + 饱和碳链高 T₁ + 耐水腙键 + 双羟基手性氢键识别口袋”四合一，配 TFPy、TFPE、BTPA、SBF-CHO、HTPB 即可一步构筑低成本手性稀土腙键 COF，对尿液手性代谢物（如 D/L-乳酸、VMA、扁桃酸、氨基酸）具有天然亲和力。',
    tags: ['首个手性酰肼', '极便宜天然手性', '体液手性识别', '饱和高 T₁'],
    papers: [
      { t: 'L-酒石酸二酰肼构筑手性亲水腙键 COF 与手性识别（高性价比手性连接体）', j: '—', doi: '' }
    ]
  }
];

/* 冲突规则：锚定基团 × 连接键 */
const CONFLICTS = [
  { a: 'NH2', l: ['imine', 'bke', 'benzoxazole', 'hydrazone'], level: 'red',
    msg: '游离氨基与醛/酰肼是同一种化学反应。骨架缩合时它会被优先消耗，得不到"骨架完整 + 游离氨基"的产物。' ,
    fix: '三条路：① 先用 Boc / 邻苯二甲酰亚胺保护，成 COF 后脱保护；② 把氨基当作连接基（牺牲官能度，做成缺陷/边缘位点）；③ 换锚定基团（COOH、Py-N 更安全）。' },
  { a: 'SH', l: ['imine', 'bke', 'benzoxazole', 'hydrazone', 'knoevenagel'], level: 'yellow',
    msg: '硫醇在酸性/碱性缩合条件下可与醛生成硫缩醛，也可能被氧化成二硫键。',
    fix: '用 S-Ac（硫代乙酸酯）保护，成 COF 后羟胺脱保护；或先做 COF 再用卤代物亲核取代引入 —SH。' },
  { a: 'OH', l: ['benzoxazole'], level: 'red',
    msg: '邻羟基正是苯并恶唑成环的参与者，会被完全消耗，无法保留。',
    fix: '若必须保留羟基，就不要走苯并恶唑条件，改用 β-酮烯胺（同样需要邻羟基但不消耗它）。' },
  { a: 'OH', l: ['imine', 'bke'], level: 'green',
    msg: '酚羟基在亚胺/β-酮烯胺条件下可保留——TpPa-2OH、TpDBD 都是实例，羟基成键后仍在孔壁上。',
    fix: '可直接使用；这也是闫冰组磷酸化/偶氮化的入口。' },
  { a: 'COOH', l: ['imine', 'bke'], level: 'yellow',
    msg: '羧基会酸催化亚胺水解（降低结晶度），高温下还可能与氨基成酰胺。但 TpPa-2COOH 已证明"一步法"可行。',
    fix: '控制温度 ≤120 °C、缩短反应时间；或改用酯保护后水解。' },
  { a: 'CHO', l: ['imine', 'bke', 'hydrazone'], level: 'red',
    msg: '节点上的醛基在成网时全部消耗，产物中没有游离醛可供后续反应。',
    fix: '要留醛基只能降低官能度（如用 C2 醛 + C3 胺，让醛过量）或做"缺陷工程"，但会牺牲结晶度。' },
  { a: 'BOH2', l: ['imine', 'bke', 'hydrazone'], level: 'yellow',
    msg: '硼酸在含水/含氨基体系中易自缩合或与邻二酚成环，通常不属于亚胺 COF 的兼容基团。',
    fix: '硼酸只在硼酸酯 COF 体系内使用；跨体系请换成 COOH。' },
  { a: 'PYR', l: ['imine', 'bke', 'hydrazone', 'knoevenagel', 'cyanovinyl'], level: 'green',
    msg: '吡啶/联吡啶氮不参与缩合，成键后完整保留在孔壁，是最"干净"的金属配位位点。',
    fix: '可直接使用；注意强配位金属可能在成 COF 前就与单体结合，建议先成骨架再负载金属。' },
  { a: 'CH3', l: ['knoevenagel'], level: 'green',
    msg: '甲基就是活性亚甲基，Knoevenagel 条件下它本就该被消耗成 C=C——此时它不是"侧基"而是"连接基"。',
    fix: '若想保留甲基做 σ–π 超共轭，就配普通亚胺连接（如 TMT 不参与，改用其他节点）。' },
  { a: 'CN', l: ['imine', 'bke', 'knoevenagel', 'pae'], level: 'green',
    msg: '氰基对亚胺缩合惰性，可完整保留，成 COF 后走偕胺肟化。',
    fix: '可直接使用；这是提铀材料的标准路线。' },
  { a: 'BR', l: ['imine', 'bke'], level: 'green',
    msg: '芳卤对缩合惰性，可保留；后续 Suzuki/Sonogashira 或 Arbuzov 磷酸化。',
    fix: '可直接使用；注意 Pd 残留会干扰后续荧光测试。' },
  { a: 'SO3H', l: ['imine', 'bke'], level: 'yellow',
    msg: '强酸性磺酸会改变体系酸度，可能使缩合过快、结晶度下降。',
    fix: '减少外加醋酸量；或用磺酸酯保护后水解。' },
  { a: 'CROWN', l: ['imine', 'bke'], level: 'green',
    msg: '冠醚大位阻但不参与缩合；需注意其在孔内的空间占据可能堵塞孔道。',
    fix: '可直接使用，优先放在 C2 连接体上并把冠醚朝向孔心。' },
  { a: 'AZO', l: ['imine', 'bke', 'benzoxazole', 'hydrazone'], level: 'yellow',
    msg: '主链偶氮在酸性/高温缩合中可能被部分还原或提前异构；且反复光异构会累积降低骨架有序度。',
    fix: '全程避光、温度 ≤120 °C；若只求光响应而不求主链开关，可改为成 COF 后经 –Br 位点接偶氮侧基。' },
  { a: 'QUINONE', l: ['imine', 'bke', 'benzoxazole'], level: 'yellow',
    msg: '蒽醌环强烈缺电子，环上氨基亲核性明显弱于苯二胺，缩合慢、结晶度通常偏低。',
    fix: '延长至 3–5 d、适当提高酸量或改用耐压瓶；投料前先做小试确认 PXRD 有峰再加量。' }
];

/* ------------------------------------------------------------
 * 反应热力学 / 化学计量参数（新增：用于"反应台"推算产物式）
 *   bp : 每个成键事件脱去的小分子（null = 不脱去）
 *   n  : 每个事件脱去的小分子个数
 *   事件定义：一个连接基团（need[0]）与一个互补基团（need[1]）配对算 1 次；
 *             同基团自缩合（硼酸/腈）时，每消耗 1 个该基团算 1 次。
 * ---------------------------------------------------------- */
const LINKAGE_THERMO = {
  imine:       { bp: 'H2O', n: 1 },
  bke:         { bp: 'H2O', n: 1 },
  benzoxazole: { bp: 'H2O', n: 2 },
  hydrazone:   { bp: 'H2O', n: 1 },
  knoevenagel: { bp: 'H2O', n: 1 },
  cyanovinyl:  { bp: 'H2O', n: 1 },
  boronate:    { bp: 'H2O', n: 2 },
  pae:         { bp: 'HF',  n: 2 },
  boroxine:    { bp: 'H2O', n: 1 },
  triazine:    { bp: null,  n: 0 },
  sonogashira: { bp: 'HBr', n: 1 },
  imide:       { bp: 'H2O', n: 1 }
};

/* 原子量（产物式量计算用） */
const ATOMIC_MASS = {
  H:1.008, B:10.81, C:12.011, N:14.007, O:15.999, F:18.998, Na:22.990,
  Mg:24.305, Al:26.982, Si:28.085, P:30.974, S:32.06, Cl:35.45, K:39.098,
  Ca:40.078, Ti:47.867, Cr:51.996, Mn:54.938, Fe:55.845, Co:58.933,
  Ni:58.693, Cu:63.546, Zn:65.38, Br:79.904, Ag:107.868, I:126.904,
  Eu:151.964, Tb:158.925, Au:196.967, U:238.029
};

/* 反应优先级：有特定前提的缩合优先（β-酮烯胺 > 苯并恶唑 > 普通亚胺） */
const RX_ORDER = ['bke','benzoxazole','imine','hydrazone','knoevenagel','cyanovinyl','boronate','pae','imide','sonogashira','boroxine','triazine'];

/* ============================================================
 * 结构层对接：pyCOFBuilder 构建块映射
 *   验证方法：用 pyCOFBuilder 按映射建出框架，比较
 *   ① 框架原子总数 == 本页反应台产物原子总数
 *   ② 框架元素组成 == 本页产物化学式
 *   两条都通过才记为"已校验"，否则只作为"可能对应的块"提示。
 *   注意：pyCOFBuilder v0.0.9.4，层间距 c 默认 3.6 Å，未做优化。
 * ============================================================ */
const PCBC = {
  /* ---- 三连接节点 ---- */
  Tp:   'T3_BENZ_CHO_OH',   /* 2,4,6-三羟基间苯三甲醛：核 + CHO + 邻羟基 */
  TFB:  'T3_BENZ_CHO',
  TFPB: 'T3_TPBZ_CHO',      /* 1,3,5-三(4-甲酰基苯基)苯：5'-苯基-1,1':3',1''-三联苯核 */
  TFPA: 'T3_TPAM_CHO',      /* 三(4-甲酰基苯基)胺：triphenylamine 核 */
  TFPT: 'T3_TPTZ_CHO',      /* 三嗪节点：2,4,6-triphenyl-1,3,5-triazine 核 */
  BTT:  'T3_BTTP_CHO',      /* 苯并三噻吩：benzo[1,2-b:3,4-b':5,6-b'']trithiophene 核 */
  TMT:  'T3_TRZN_CH3',      /* 三甲基三嗪：1,3,5-triazine 核 + CH3 */
  TAPB: 'T3_TPBZ_NH2',
  TAPT: 'T3_TPTZ_NH2',
  TAPA: 'T3_TPAM_NH2',
  TBTB: 'T3_BENZ_BOH2',     /* 硼酸：本版本建不成框架，仅登记块名 */
  /* ---- 四连接节点 ---- */
  TFPP: 'S4_PHPR_CHO',      /* 四(4-甲酰基苯基)卟啉 = 苯基卟啉核 */
  TAPP: 'S4_PHPR_NH2',
  BTCA: 'S4_BENZ_CHO',      /* 1,2,4,5-苯四甲醛：苯核直接四取代 */
  /* ---- 二连接体 ---- */
  Pa1:   'L2_BENZ_NH2',
  Pa2OH: 'L2_BENZ_NH2_OH',  /* 2,5-二羟基对苯二胺 */
  PDA:   'L2_BENZ_CHO',
  DHTA:  'L2_BENZ_CHO_OH',  /* 2,5-二羟基对苯二甲醛 */
  PDAN:  'L2_BENZ_CH2CN',   /* 对苯二乙腈 */
  BD:    'L2_BPNY_NH2',
  BPDA:  'L2_BPNY_CHO',
  BPDBA: 'L2_BPNY_BOH2',
  Bpy:   'L2_2BPD_NH2',
  BpyDA: 'L2_2BPD_CHO',
  DATP:  'L2_TPNY_NH2',     /* 三联苯核 */
  DAA:   'L2_ANTR_NH2',     /* 蒽核 */
  DAN:   'L2_NAP2_NH2',     /* 1,5-萘核 */
  AZO:   'L2_DPDA_NH2',     /* 偶氮苯核 */
  TT:    'L2_TTPH_CHO',     /* 噻吩并[3,2-b]噻吩核 */
  PzDA:  'L2_PRZN_CHO',     /* 吡嗪核 */
  DBB:   'L2_BENZ_Br',
  BDBA:  'L2_BENZ_BOH2',
  /* ---- 2026-12-09 Colab 扩充内置构建块（+11 映射） ---- */
  TDH:       'L2_BENZ_CONHNH2',
  DHTP:      'L2_BENZ_CONHNH2_OH',
  BpyDH:     'L2_2BPD_CONHNH2',
  BPDH:      'L2_BPNY_CONHNH2',
  DMTA:      'L2_BENZ_CHO_OMe',
  BPAN:      'L2_BPNY_CH2CN',
  BTDCA:     'L2_BTPH_CHO',
  Pa2Br:     'L2_BENZ_NH2_Br',
  Pa2COOH:   'L2_BENZ_NH2_COOH',
  TPBH:      'T3_TPBZ_CONHNH2',
  DABDT:     'L2_BENZ_NH2_SH'
};

/* 常被认错的近亲块：给出提示，避免套错 */
const PCBC_TRAP = {
  TMT:  'TMT 是 2,4,6-三甲基三嗪（C=C 方向），库里的 T3_BENZ_NH2 是均苯三胺，分子式同为 C₆H₉N₃ 但结构完全不同，不能互换。',
  TFPP: '卟啉有两个相似的块：S4_PHPR 是四苯基卟啉（对的），S4_PORP 是卟啉直接挂官能团、少 4 个苯环，别选错。',
  HHTP: 'H6_HEXB_OH2 在 v0.0.9.4 里连接度为 6，硼酸酯缩合需要它按 3 连接使用，库本身不支持，需自己写 cjson。',
  TBTB: '硼酸酯体系（TBTB + HHTP 一类）在当前版本建不起来，映射只作以后扩展的占位。'
};

/* 拓扑自动判定（按节点/连接体的官能度） */
const PCBC_TOPO = { '3-2': 'HCB_A', '6-2': 'HCB_A', '4-2': 'SQL_A' };

/* 已逐条校验的配方：键为两个单体 id 排序后用 | 连接。
 * 共 175 条：含 pyCOFBuilder 扩展库 + 课题二定制骨架，
 * 全部经 Google Colab GPU MACE-MP-0 + D3 全晶胞弛豫，并计算模拟 PXRD 与理论孔隙参数。 */
const PCBC_RECIPES = {
  "AZO|BTCA":      { name:"S4_BENZ_CHO-L2_DPDA_NH2_H-SQL_A-AA", n:128, sg:"P2/m", cell:"a = 33.75 Å, b = 19.48 Å, c = 3.60 Å", comp:"C68H44N16", kb:6.0, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.6, lcd:5.3, pld:4.7, sa:1195, vf:2.3, rho:0.76 },
  "AZO|BTT":       { name:"T3_BTTP_CHO-L2_DPDA_NH2_H-HCB_A-AA", n:120, sg:"P6/m", cell:"a = b = 40.10 Å, c = 3.60 Å, γ = 120°", comp:"C66H36N12S6", kb:5.7, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.6, lcd:32.8, pld:32.7, sa:2186, vf:57.4, rho:0.39 },
  "AZO|TFB":       { name:"T3_BENZ_CHO-L2_DPDA_NH2_H-HCB_A-AA", n:102, sg:"P6/m", cell:"a = b = 32.99 Å, c = 3.60 Å, γ = 120°", comp:"C54H36N12", kb:4.9, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.6, lcd:25.7, pld:25.5, sa:2426, vf:49.8, rho:0.42 },
  "AZO|TFPA":      { name:"T3_TPAM_CHO-L2_DPDA_NH2_H-HCB_A-AA", n:146, sg:"P6", cell:"a = b = 42.43 Å, c = 4.64 Å, γ = 120°", comp:"C78H54N14", kb:6.8, opt:"MACE-MP-0-D3", c0:4.72, c_opt:4.64, lcd:35.2, pld:34.9, sa:3324, vf:61.1, rho:0.27 },
  "AZO|TFPB":      { name:"T3_TPBZ_CHO-L2_DPDA_NH2_H-HCB_A-AA", n:162, sg:"P6/m", cell:"a = b = 47.83 Å, c = 3.59 Å, γ = 120°", comp:"C90H60N12", kb:7.5, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.59, lcd:40.5, pld:40.4, sa:2471, vf:63.2, rho:0.31 },
  "AZO|TFPP":      { name:"S4_PHPR_CHO-L2_DPDA_NH2_H-SQL_A-AA", n:260, sg:"P2", cell:"a = b = 45.36 Å, c = 5.40 Å, γ = 90°", comp:"C144H92N24", kb:11.8, opt:"MACE-MP-0-D3", c0:5.42, c_opt:5.4, lcd:17.4, pld:16.8, sa:4718, vf:44.2, rho:0.32 },
  "AZO|TFPT":      { name:"T3_TPTZ_CHO-L2_DPDA_NH2_H-HCB_A-AA", n:156, sg:"P6/m", cell:"a = b = 47.33 Å, c = 3.59 Å, γ = 120°", comp:"C84H54N18", kb:7.2, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.59, lcd:40.0, pld:39.9, sa:2435, vf:62.9, rho:0.31 },
  "AZO|Tp":        { name:"T3_BENZ_CHO_OH-L2_DPDA_NH2_H-HCB_A-AA", n:108, sg:"P6/m", cell:"a = b = 32.93 Å, c = 3.58 Å, γ = 120°", comp:"C54H36N12O6", kb:5.1, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.58, lcd:25.5, pld:25.4, sa:2090, vf:49.2, rho:0.47 },
  "BD|BTCA":       { name:"S4_BENZ_CHO-L2_BPNY_NH2_H-SQL_A-AA", n:120, sg:"P2/m", cell:"a = 29.26 Å, b = 16.72 Å, c = 3.59 Å, γ = 89°", comp:"C68H44N8", kb:5.7, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.59, lcd:6.0, pld:5.4, sa:550, vf:3.1, rho:0.92 },
  "BD|BTT":        { name:"T3_BTTP_CHO-L2_BPNY_NH2_H-HCB_A-AA", n:114, sg:"P6/m", cell:"a = b = 37.08 Å, c = 3.60 Å, γ = 120°", comp:"C66H36N6S6", kb:5.4, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.6, lcd:30.4, pld:30.2, sa:2084, vf:54.4, rho:0.43 },
  "BD|TFB":        { name:"T3_BENZ_CHO-L2_BPNY_NH2_H-HCB_A-AA", n:96, sg:"P6/m", cell:"a = b = 29.78 Å, c = 3.60 Å, γ = 120°", comp:"C54H36N6", kb:4.6, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.6, lcd:23.0, pld:22.8, sa:2252, vf:45.2, rho:0.46 },
  "BD|TFPA":       { name:"T3_TPAM_CHO-L2_BPNY_NH2_H-HCB_A-AA", n:140, sg:"P6", cell:"a = b = 39.12 Å, c = 4.58 Å, γ = 120°", comp:"C78H54N8", kb:6.5, opt:"MACE-MP-0-D3", c0:4.72, c_opt:4.58, lcd:32.6, pld:32.4, sa:3091, vf:58.5, rho:0.3 },
  "BD|TFPB":       { name:"T3_TPBZ_CHO-L2_BPNY_NH2_H-HCB_A-AA", n:156, sg:"P6/m", cell:"a = b = 44.53 Å, c = 3.60 Å, γ = 120°", comp:"C90H60N6", kb:7.2, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.6, lcd:37.8, pld:37.7, sa:2380, vf:60.7, rho:0.33 },
  "BD|TFPP":       { name:"S4_PHPR_CHO-L2_BPNY_NH2_H-SQL_A-AA", n:252, sg:"P2", cell:"a = b = 42.04 Å, c = 5.39 Å, γ = 90°", comp:"C144H92N16", kb:11.5, opt:"MACE-MP-0-D3", c0:5.42, c_opt:5.39, lcd:17.4, pld:16.7, sa:3899, vf:41.7, rho:0.36 },
  "BD|TFPT":       { name:"T3_TPTZ_CHO-L2_BPNY_NH2_H-HCB_A-AA", n:150, sg:"P6/m", cell:"a = b = 44.25 Å, c = 3.59 Å, γ = 120°", comp:"C84H54N12", kb:7.0, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.59, lcd:37.4, pld:37.2, sa:2353, vf:60.5, rho:0.34 },
  "BD|Tp":         { name:"T3_BENZ_CHO_OH-L2_BPNY_NH2_H-HCB_A-AA", n:102, sg:"P6/m", cell:"a = b = 29.81 Å, c = 3.58 Å, γ = 120°", comp:"C54H36N6O6", kb:4.9, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.58, lcd:22.9, pld:22.7, sa:1944, vf:44.9, rho:0.52 },
  "BPAN|BTCA":     { name:"S4_BENZ_CHO_H-L2_BPNY_CH2CN_H_H_H_H-SQL_A-AA", n:136, sg:"P2/m", cell:"a = 30.11 Å, b = 17.82 Å, c = 3.59 Å, γ = 89°", comp:"C84H44N8", kb:6.4, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.59, lcd:3.5, pld:2.7, sa:5, vf:0.0, rho:1.0 },
  "BPAN|BTT":      { name:"T3_BTTP_CHO_H-L2_BPNY_CH2CN_H_H_H_H-HCB_A-AA", n:126, sg:"P6/m", cell:"a = b = 37.67 Å, c = 3.59 Å, γ = 120°", comp:"C78H36N6S6", kb:5.9, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.59, lcd:29.9, pld:29.7, sa:1894, vf:52.1, rho:0.47 },
  "BPAN|TFB":      { name:"T3_BENZ_CHO_H-L2_BPNY_CH2CN_H_H_H_H-HCB_A-AA", n:108, sg:"P6/m", cell:"a = b = 30.42 Å, c = 3.59 Å, γ = 120°", comp:"C66H36N6", kb:5.1, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.59, lcd:23.0, pld:22.8, sa:1846, vf:42.0, rho:0.53 },
  "BPAN|TFPA":     { name:"T3_TPAM_CHO_H_H-L2_BPNY_CH2CN_H_H_H_H-HCB_A-AA", n:152, sg:"P6", cell:"a = b = 39.49 Å, c = 4.59 Å, γ = 120°", comp:"C90H54N8", kb:7.1, opt:"MACE-MP-0-D3", c0:4.72, c_opt:4.59, lcd:32.5, pld:32.1, sa:2717, vf:55.6, rho:0.33 },
  "BPAN|TFPB":     { name:"T3_TPBZ_CHO_H_H_H_H_H-L2_BPNY_CH2CN_H_H_H_H-HCB_A-AA", n:168, sg:"P6/m", cell:"a = b = 45.54 Å, c = 3.59 Å, γ = 120°", comp:"C102H60N6", kb:7.8, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.59, lcd:37.2, pld:37.0, sa:2248, vf:59.5, rho:0.35 },
  "BPAN|TFPP":     { name:"S4_PHPR_CHO_H_H_H_H_H_H-L2_BPNY_CH2CN_H_H_H_H-SQL_A-AA", n:268, sg:"P2", cell:"a = b = 42.82 Å, c = 5.40 Å, γ = 90°", comp:"C160H92N16", kb:12.2, opt:"MACE-MP-0-D3", c0:5.42, c_opt:5.4, lcd:14.2, pld:13.5, sa:4205, vf:36.9, rho:0.38 },
  "BPAN|TFPT":     { name:"T3_TPTZ_CHO_H_H_H_H-L2_BPNY_CH2CN_H_H_H_H-HCB_A-AA", n:162, sg:"P6/m", cell:"a = b = 44.91 Å, c = 3.58 Å, γ = 120°", comp:"C96H54N12", kb:7.5, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.58, lcd:36.5, pld:36.3, sa:2208, vf:58.9, rho:0.36 },
  "BPDA|TAPA":     { name:"T3_TPAM_NH2-L2_BPNY_CHO_H-HCB_A-AA", n:140, sg:"P6", cell:"a = b = 39.21 Å, c = 4.59 Å, γ = 120°", comp:"C78H54N8", kb:6.5, opt:"MACE-MP-0-D3", c0:4.72, c_opt:4.59, lcd:32.0, pld:31.7, sa:3059, vf:58.4, rho:0.3 },
  "BPDA|TAPB":     { name:"T3_TPBZ_NH2-L2_BPNY_CHO_H-HCB_A-AA", n:156, sg:"P6/m", cell:"a = b = 44.63 Å, c = 3.60 Å, γ = 120°", comp:"C90H60N6", kb:7.2, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.6, lcd:37.1, pld:37.0, sa:2383, vf:60.8, rho:0.33 },
  "BPDA|TAPP":     { name:"S4_PHPR_NH2-L2_BPNY_CHO_H-SQL_A-AA", n:252, sg:"P2", cell:"a = b = 42.25 Å, c = 5.41 Å, γ = 90°", comp:"C144H92N16", kb:11.5, opt:"MACE-MP-0-D3", c0:5.42, c_opt:5.41, lcd:15.2, pld:14.5, sa:4629, vf:39.2, rho:0.35 },
  "BPDA|TAPT":     { name:"T3_TPTZ_NH2-L2_BPNY_CHO_H-HCB_A-AA", n:150, sg:"P6/m", cell:"a = b = 44.29 Å, c = 3.59 Å, γ = 120°", comp:"C84H54N12", kb:7.0, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.59, lcd:36.8, pld:36.6, sa:2360, vf:60.6, rho:0.33 },
  "BPDA|TMT":      { name:"T3_TRZN_CH3-L2_BPNY_CHO_H-HCB_A-AA", n:96, sg:"P6/m", cell:"a = b = 29.90 Å, c = 3.59 Å, γ = 120°", comp:"C54H36N6", kb:4.6, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.59, lcd:23.0, pld:22.7, sa:2315, vf:45.6, rho:0.46 },
  "BPDA|TPBH":     { name:"T3_TPBZ_CONHNH2_H_H_H_H_H-L2_BPNY_CHO_H_H_H_H-HCB_A-AA", n:180, sg:"P6/m", cell:"a = b = 52.24 Å, c = 3.59 Å, γ = 120°", comp:"C96H66N12O6", kb:8.3, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.59, lcd:44.4, pld:44.3, sa:2432, vf:65.9, rho:0.29 },
  "BPDH|BTCA":     { name:"S4_BENZ_CHO_H-L2_BPNY_CONHNH2_H_H_H_H-SQL_A-AA", n:152, sg:"P2/m", cell:"a = 37.77 Å, b = 21.71 Å, c = 3.60 Å", comp:"C76H52N16O8", kb:7.1, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.6, lcd:5.8, pld:5.2, sa:2010, vf:5.5, rho:0.74 },
  "BPDH|BTT":      { name:"T3_BTTP_CHO_H-L2_BPNY_CONHNH2_H_H_H_H-HCB_A-AA", n:138, sg:"P6/m", cell:"a = b = 44.35 Å, c = 3.58 Å, γ = 120°", comp:"C72H42N12O6S6", kb:6.5, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.58, lcd:37.1, pld:36.9, sa:2159, vf:60.8, rho:0.37 },
  "BPDH|TFB":      { name:"T3_BENZ_CHO_H-L2_BPNY_CONHNH2_H_H_H_H-HCB_A-AA", n:120, sg:"P6/m", cell:"a = b = 37.40 Å, c = 3.58 Å, γ = 120°", comp:"C60H42N12O6", kb:5.7, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.58, lcd:30.1, pld:29.9, sa:2337, vf:54.8, rho:0.39 },
  "BPDH|TFPA":     { name:"T3_TPAM_CHO_H_H-L2_BPNY_CONHNH2_H_H_H_H-HCB_A-AA", n:164, sg:"P6", cell:"a = b = 46.54 Å, c = 4.62 Å, γ = 120°", comp:"C84H60N14O6", kb:7.6, opt:"MACE-MP-0-D3", c0:4.72, c_opt:4.62, lcd:39.4, pld:39.2, sa:3155, vf:64.4, rho:0.26 },
  "BPDH|TFPB":     { name:"T3_TPBZ_CHO_H_H_H_H_H-L2_BPNY_CONHNH2_H_H_H_H-HCB_A-AA", n:180, sg:"P6/m", cell:"a = b = 52.05 Å, c = 3.58 Å, γ = 120°", comp:"C96H66N12O6", kb:8.3, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.58, lcd:44.7, pld:44.6, sa:2421, vf:65.7, rho:0.29 },
  "BPDH|TFPP":     { name:"S4_PHPR_CHO_H_H_H_H_H_H-L2_BPNY_CONHNH2_H_H_H_H-SQL_A-AA", n:284, sg:"P2", cell:"a = b = 48.78 Å, c = 5.40 Å, γ = 90°", comp:"C152H100N24O8", kb:12.9, opt:"MACE-MP-0-D3", c0:5.42, c_opt:5.4, lcd:17.2, pld:16.6, sa:5081, vf:46.9, rho:0.31 },
  "BPDH|TFPT":     { name:"T3_TPTZ_CHO_H_H_H_H-L2_BPNY_CONHNH2_H_H_H_H-HCB_A-AA", n:174, sg:"P6/m", cell:"a = b = 51.61 Å, c = 3.58 Å, γ = 120°", comp:"C90H60N18O6", kb:8.0, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.58, lcd:44.2, pld:44.1, sa:2389, vf:65.5, rho:0.3 },
  "BPDH|TFPy":     { name:"CUSTOM_TFPy_BPDH-HCB_A-AA", n:178, sg:"P2/m", cell:"a = 51.98 Å, b = 51.53 Å, c = 3.58 Å, γ = 120°", comp:"C94H64N14O6", kb:8.2, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.58, lcd:44.3, pld:44.2, sa:2401, vf:65.6, rho:0.3, src:"custom" },
  "BPDH|Tp":       { name:"T3_BENZ_CHO_OH-L2_BPNY_CONHNH2_H_H_H_H-HCB_A-AA", n:126, sg:"P6/m", cell:"a = b = 37.45 Å, c = 3.57 Å, γ = 120°", comp:"C60H42N12O12", kb:5.9, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.57, lcd:30.1, pld:29.9, sa:2047, vf:54.7, rho:0.43 },
  "BTCA|Bpy":      { name:"S4_BENZ_CHO-L2_2BPD_NH2_H-SQL_A-AA", n:112, sg:"P2/m", cell:"a = 28.93 Å, b = 16.52 Å, c = 3.60 Å, γ = 90°", comp:"C60H36N16", kb:5.3, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.6, lcd:6.0, pld:5.4, sa:499, vf:2.6, rho:0.95 },
  "BTCA|BpyDH":    { name:"S4_BENZ_CHO_H-L2_2BPD_CONHNH2_H_H_H-SQL_A-AA", n:144, sg:"P2/m", cell:"a = 37.81 Å, b = 21.72 Å, c = 3.60 Å", comp:"C68H44N24O8", kb:6.7, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.6, lcd:5.8, pld:5.2, sa:2207, vf:6.5, rho:0.75 },
  "BTCA|DAA":      { name:"S4_BENZ_CHO-L2_ANTR_NH2_H-SQL_A-AA", n:128, sg:"P2/m", cell:"a = 29.04 Å, b = 16.51 Å, c = 3.63 Å, γ = 88°", comp:"C76H44N8", kb:6.0, opt:"MACE-MP-0-D3", c0:3.61, c_opt:3.63, lcd:5.0, pld:4.3, sa:278, vf:0.9, rho:1.02 },
  "BTCA|DABDT":    { name:"S4_BENZ_CHO_H-L2_BENZ_NH2_SH_H-SQL_A-AA", n:88, sg:"P1", cell:"a = 23.81 Å, b = 13.46 Å, c = 3.58 Å", comp:"C44H28N8S8", kb:4.2, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.58, lcd:5.3, pld:4.6, sa:343, vf:1.6, rho:1.34 },
  "BTCA|DATP":     { name:"S4_BENZ_CHO-L2_TPNY_NH2_H-SQL_A-AA", n:160, sg:"P2/m", cell:"a = 37.28 Å, b = 21.60 Å, c = 3.60 Å", comp:"C92H60N8", kb:7.4, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.6, lcd:5.5, pld:4.8, sa:1298, vf:3.0, rho:0.73 },
  "BTCA|DHTP":     { name:"S4_BENZ_CHO_H-L2_BENZ_CONHNH2_OH_H-SQL_A-AA", n:120, sg:"P2/m", cell:"a = 30.48 Å, b = 17.53 Å, c = 3.59 Å", comp:"C52H36N16O16", kb:5.7, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.59, lcd:4.8, pld:4.1, sa:591, vf:1.2, rho:0.99 },
  "BTCA|Pa1":      { name:"S4_BENZ_CHO-L2_BENZ_NH2_H-SQL_A-AA", n:80, sg:"P2/m", cell:"a = 21.79 Å, b = 13.09 Å, c = 3.55 Å, γ = 86°", comp:"C44H28N8", kb:3.9, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.55, lcd:4.3, pld:3.6, sa:194, vf:0.3, rho:1.1 },
  "BTCA|TDH":      { name:"S4_BENZ_CHO_H-L2_BENZ_CONHNH2_H_H-SQL_A-AA", n:112, sg:"P2/m", cell:"a = 30.11 Å, b = 17.16 Å, c = 3.61 Å, γ = 89°", comp:"C52H36N16O8", kb:5.3, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.61, lcd:5.6, pld:5.0, sa:842, vf:4.0, rho:0.9 },
  "BTDCA|TAPA":    { name:"T3_TPAM_NH2_H_H-L2_BTPH_CHO_H_H-HCB_A-AA", n:122, sg:"P6", cell:"a = b = 36.77 Å, c = 4.57 Å, γ = 120°", comp:"C66H42N8S6", kb:5.7, opt:"MACE-MP-0-D3", c0:4.72, c_opt:4.57, lcd:28.1, pld:27.8, sa:2878, vf:54.7, rho:0.35 },
  "BTDCA|TAPB":    { name:"T3_TPBZ_NH2_H_H_H_H_H-L2_BTPH_CHO_H_H-HCB_A-AA", n:138, sg:"P6/m", cell:"a = b = 42.50 Å, c = 3.60 Å, γ = 120°", comp:"C78H48N6S6", kb:6.5, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.6, lcd:34.2, pld:34.0, sa:2263, vf:58.7, rho:0.37 },
  "BTDCA|TAPP":    { name:"S4_PHPR_NH2_H_H_H_H_H_H-L2_BTPH_CHO_H_H-SQL_A-AA", n:228, sg:"P2", cell:"a = b = 40.50 Å, c = 5.41 Å, γ = 90°", comp:"C128H76N16S8", kb:10.4, opt:"MACE-MP-0-D3", c0:5.42, c_opt:5.41, lcd:15.8, pld:15.1, sa:3780, vf:38.4, rho:0.39 },
  "BTDCA|TAPT":    { name:"T3_TPTZ_NH2_H_H_H_H-L2_BTPH_CHO_H_H-HCB_A-AA", n:132, sg:"P6/m", cell:"a = b = 41.20 Å, c = 3.53 Å, γ = 120°", comp:"C72H42N12S6", kb:6.2, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.53, lcd:31.9, pld:31.7, sa:2145, vf:56.6, rho:0.41 },
  "BTDCA|TMT":     { name:"T3_TRZN_CH3-L2_BTPH_CHO_H_H-HCB_A-AA", n:78, sg:"P6/m", cell:"a = b = 27.51 Å, c = 3.60 Å, γ = 120°", comp:"C42H24N6S6", kb:3.8, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.6, lcd:19.5, pld:19.2, sa:2078, vf:40.4, rho:0.57 },
  "BTDCA|TPBH":    { name:"T3_TPBZ_CONHNH2_H_H_H_H_H-L2_BTPH_CHO_H_H-HCB_A-AA", n:162, sg:"P6/m", cell:"a = b = 49.24 Å, c = 3.56 Å, γ = 120°", comp:"C84H54N12O6S6", kb:7.5, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.56, lcd:40.2, pld:40.1, sa:2263, vf:63.1, rho:0.34 },
  "BTT|Bpy":       { name:"T3_BTTP_CHO-L2_2BPD_NH2_H-HCB_A-AA", n:108, sg:"P6/m", cell:"a = b = 36.57 Å, c = 3.59 Å, γ = 120°", comp:"C60H30N12S6", kb:5.1, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.59, lcd:29.7, pld:29.5, sa:2051, vf:54.2, rho:0.44 },
  "BTT|BpyDH":     { name:"T3_BTTP_CHO_H-L2_2BPD_CONHNH2_H_H_H-HCB_A-AA", n:132, sg:"P6/m", cell:"a = b = 43.97 Å, c = 3.58 Å, γ = 120°", comp:"C66H36N18O6S6", kb:6.2, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.58, lcd:36.5, pld:36.4, sa:2135, vf:60.8, rho:0.38 },
  "BTT|DAA":       { name:"T3_BTTP_CHO-L2_ANTR_NH2_H-HCB_A-AA", n:120, sg:"P6/m", cell:"a = b = 37.48 Å, c = 3.61 Å, γ = 120°", comp:"C72H36N6S6", kb:5.7, opt:"MACE-MP-0-D3", c0:3.61, c_opt:3.61, lcd:28.7, pld:28.5, sa:2049, vf:53.2, rho:0.45 },
  "BTT|DABDT":     { name:"T3_BTTP_CHO_H-L2_BENZ_NH2_SH_H-HCB_A-AA", n:90, sg:"P6/m", cell:"a = b = 28.90 Å, c = 3.61 Å, γ = 120°", comp:"C48H24N6S12", kb:4.3, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.61, lcd:19.0, pld:18.7, sa:1641, vf:37.0, rho:0.68 },
  "BTT|DAN":       { name:"T3_BTTP_CHO-L2_NAP2_NH2_H-HCB_A-AA", n:102, sg:"P6/m", cell:"a = b = 30.54 Å, c = 3.60 Å, γ = 120°", comp:"C60H30N6S6", kb:4.9, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.6, lcd:21.0, pld:20.8, sa:1806, vf:41.4, rho:0.59 },
  "BTT|DATP":      { name:"T3_BTTP_CHO-L2_TPNY_NH2_H-HCB_A-AA", n:144, sg:"P6/m", cell:"a = b = 44.58 Å, c = 3.60 Å, γ = 120°", comp:"C84H48N6S6", kb:6.7, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.6, lcd:37.9, pld:37.8, sa:2186, vf:61.0, rho:0.36 },
  "BTT|DHTP":      { name:"T3_BTTP_CHO_H-L2_BENZ_CONHNH2_OH_H-HCB_A-AA", n:114, sg:"P6/m", cell:"a = b = 37.00 Å, c = 3.51 Å, γ = 120°", comp:"C54H30N12O12S6", kb:5.4, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.51, lcd:29.1, pld:29.0, sa:1848, vf:53.1, rho:0.49 },
  "BTT|PDAN":      { name:"T3_BTTP_CHO-L2_BENZ_CH2CN_H-HCB_A-AA", n:96, sg:"P6/m", cell:"a = b = 30.29 Å, c = 3.59 Å, γ = 120°", comp:"C60H24N6S6", kb:4.6, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.59, lcd:21.9, pld:21.7, sa:1722, vf:42.2, rho:0.59 },
  "BTT|Pa1":       { name:"T3_BTTP_CHO-L2_BENZ_NH2_H-HCB_A-AA", n:84, sg:"P6/m", cell:"a = b = 29.57 Å, c = 3.60 Å, γ = 120°", comp:"C48H24N6S6", kb:4.1, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.6, lcd:23.0, pld:22.8, sa:1922, vf:45.4, rho:0.53 },
  "BTT|Pa2Br":     { name:"T3_BTTP_CHO_H-L2_BENZ_NH2_Br_H-HCB_A-AA", n:84, sg:"P6/m", cell:"a = b = 29.70 Å, c = 3.60 Å, γ = 120°", comp:"C48H18Br6N6S6", kb:4.1, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.6, lcd:19.9, pld:19.6, sa:1352, vf:39.7, rho:0.82 },
  "BTT|Pa2COOH":   { name:"T3_BTTP_CHO_H-L2_BENZ_NH2_COOH_H-HCB_A-AA", n:102, sg:"P6", cell:"a = b = 29.54 Å, c = 4.43 Å, γ = 120°", comp:"C54H24N6O12S6", kb:4.9, opt:"MACE-MP-0-D3", c0:4.68, c_opt:4.43, lcd:19.8, pld:19.4, sa:2036, vf:40.0, rho:0.57 },
  "BTT|TDH":       { name:"T3_BTTP_CHO_H-L2_BENZ_CONHNH2_H_H-HCB_A-AA", n:108, sg:"P6/m", cell:"a = b = 37.10 Å, c = 3.59 Å, γ = 120°", comp:"C54H30N12O6S6", kb:5.1, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.59, lcd:30.0, pld:29.8, sa:2061, vf:54.8, rho:0.44 },
  "BpyDA|TAPA":    { name:"T3_TPAM_NH2-L2_2BPD_CHO_H-HCB_A-AA", n:134, sg:"P6", cell:"a = b = 38.92 Å, c = 4.62 Å, γ = 120°", comp:"C72H48N14", kb:6.3, opt:"MACE-MP-0-D3", c0:4.72, c_opt:4.62, lcd:31.5, pld:31.2, sa:3107, vf:58.2, rho:0.3 },
  "BpyDA|TAPB":    { name:"T3_TPBZ_NH2-L2_2BPD_CHO_H-HCB_A-AA", n:150, sg:"P6/m", cell:"a = b = 44.28 Å, c = 3.59 Å, γ = 120°", comp:"C84H54N12", kb:7.0, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.59, lcd:36.5, pld:36.4, sa:2388, vf:60.7, rho:0.34 },
  "BpyDA|TAPP":    { name:"S4_PHPR_NH2-L2_2BPD_CHO_H-SQL_A-AA", n:244, sg:"P2", cell:"a = b = 42.29 Å, c = 5.41 Å, γ = 90°", comp:"C136H84N24", kb:11.1, opt:"MACE-MP-0-D3", c0:5.42, c_opt:5.41, lcd:15.5, pld:14.8, sa:4702, vf:39.8, rho:0.35 },
  "BpyDA|TAPT":    { name:"T3_TPTZ_NH2-L2_2BPD_CHO_H-HCB_A-AA", n:144, sg:"P6/m", cell:"a = b = 43.82 Å, c = 3.59 Å, γ = 120°", comp:"C78H48N18", kb:6.7, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.59, lcd:36.2, pld:36.1, sa:2350, vf:60.4, rho:0.34 },
  "BpyDA|TMT":     { name:"T3_TRZN_CH3-L2_2BPD_CHO_H-HCB_A-AA", n:90, sg:"P6/m", cell:"a = b = 29.66 Å, c = 3.60 Å, γ = 120°", comp:"C48H30N12", kb:4.3, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.6, lcd:22.7, pld:22.5, sa:2322, vf:45.8, rho:0.47 },
  "BpyDA|TPBH":    { name:"T3_TPBZ_CONHNH2_H_H_H_H_H-L2_2BPD_CHO_H_H_H-HCB_A-AA", n:174, sg:"P6/m", cell:"a = b = 51.65 Å, c = 3.58 Å, γ = 120°", comp:"C90H60N18O6", kb:8.0, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.58, lcd:43.7, pld:43.6, sa:2388, vf:65.6, rho:0.3 },
  "BpyDH|TFB":     { name:"T3_BENZ_CHO_H-L2_2BPD_CONHNH2_H_H_H-HCB_A-AA", n:114, sg:"P6/m", cell:"a = b = 37.02 Å, c = 3.58 Å, γ = 120°", comp:"C54H36N18O6", kb:5.4, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.58, lcd:29.6, pld:29.5, sa:2316, vf:54.6, rho:0.4 },
  "BpyDH|TFPA":    { name:"T3_TPAM_CHO_H_H-L2_2BPD_CONHNH2_H_H_H-HCB_A-AA", n:158, sg:"P6", cell:"a = b = 46.26 Å, c = 4.63 Å, γ = 120°", comp:"C78H54N20O6", kb:7.3, opt:"MACE-MP-0-D3", c0:4.72, c_opt:4.63, lcd:38.9, pld:38.7, sa:3157, vf:64.2, rho:0.26 },
  "BpyDH|TFPB":    { name:"T3_TPBZ_CHO_H_H_H_H_H-L2_2BPD_CONHNH2_H_H_H-HCB_A-AA", n:174, sg:"P6/m", cell:"a = b = 51.72 Å, c = 3.58 Å, γ = 120°", comp:"C90H60N18O6", kb:8.0, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.58, lcd:44.1, pld:44.0, sa:2414, vf:65.7, rho:0.3 },
  "BpyDH|TFPP":    { name:"S4_PHPR_CHO_H_H_H_H_H_H-L2_2BPD_CONHNH2_H_H_H-SQL_A-AA", n:276, sg:"P2", cell:"a = b = 48.81 Å, c = 5.40 Å, γ = 90°", comp:"C144H92N32O8", kb:12.5, opt:"MACE-MP-0-D3", c0:5.42, c_opt:5.4, lcd:17.5, pld:16.9, sa:5031, vf:47.6, rho:0.31 },
  "BpyDH|TFPT":    { name:"T3_TPTZ_CHO_H_H_H_H-L2_2BPD_CONHNH2_H_H_H-HCB_A-AA", n:168, sg:"P6/m", cell:"a = b = 51.22 Å, c = 3.58 Å, γ = 120°", comp:"C84H54N24O6", kb:7.8, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.58, lcd:43.6, pld:43.5, sa:2361, vf:65.4, rho:0.31 },
  "BpyDH|TFPy":    { name:"CUSTOM_TFPy_BpyDH-HCB_A-AA", n:172, sg:"P2/m", cell:"a = 51.61 Å, b = 51.18 Å, c = 3.57 Å, γ = 120°", comp:"C88H58N20O6", kb:7.9, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.57, lcd:43.7, pld:43.6, sa:2396, vf:65.5, rho:0.3, src:"custom" },
  "BpyDH|Tp":      { name:"T3_BENZ_CHO_OH-L2_2BPD_CONHNH2_H_H_H-HCB_A-AA", n:120, sg:"P6/m", cell:"a = b = 37.12 Å, c = 3.57 Å, γ = 120°", comp:"C54H36N18O12", kb:5.7, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.57, lcd:29.8, pld:29.6, sa:2037, vf:54.7, rho:0.44 },
  "Bpy|TFB":       { name:"T3_BENZ_CHO-L2_2BPD_NH2_H-HCB_A-AA", n:90, sg:"P6/m", cell:"a = b = 29.46 Å, c = 3.59 Å, γ = 120°", comp:"C48H30N12", kb:4.3, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.59, lcd:22.7, pld:22.5, sa:2260, vf:45.4, rho:0.48 },
  "Bpy|TFPA":      { name:"T3_TPAM_CHO-L2_2BPD_NH2_H-HCB_A-AA", n:134, sg:"P6", cell:"a = b = 38.89 Å, c = 4.61 Å, γ = 120°", comp:"C72H48N14", kb:6.3, opt:"MACE-MP-0-D3", c0:4.72, c_opt:4.61, lcd:32.3, pld:32.0, sa:3116, vf:58.2, rho:0.31 },
  "Bpy|TFPB":      { name:"T3_TPBZ_CHO-L2_2BPD_NH2_H-HCB_A-AA", n:150, sg:"P6/m", cell:"a = b = 44.30 Å, c = 3.59 Å, γ = 120°", comp:"C84H54N12", kb:7.0, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.59, lcd:37.4, pld:37.3, sa:2379, vf:60.7, rho:0.33 },
  "Bpy|TFPP":      { name:"S4_PHPR_CHO-L2_2BPD_NH2_H-SQL_A-AA", n:244, sg:"P2", cell:"a = b = 42.07 Å, c = 5.39 Å, γ = 90°", comp:"C136H84N24", kb:11.1, opt:"MACE-MP-0-D3", c0:5.42, c_opt:5.39, lcd:19.8, pld:19.2, sa:3636, vf:44.1, rho:0.36 },
  "Bpy|TFPPy":     { name:"CUSTOM_TFPPy_Bpy-SQL_A-AA", n:220, sg:"P222", cell:"a = 37.06 Å, b = 42.27 Å, c = 3.89 Å", comp:"C128H76N16", kb:10.0, opt:"MACE-MP-0-D3", c0:3.96, c_opt:3.89, lcd:20.4, pld:20.1, sa:2177, vf:44.0, rho:0.5, src:"custom" },
  "Bpy|TFPT":      { name:"T3_TPTZ_CHO-L2_2BPD_NH2_H-HCB_A-AA", n:144, sg:"P6/m", cell:"a = b = 43.87 Å, c = 3.59 Å, γ = 120°", comp:"C78H48N18", kb:6.7, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.59, lcd:37.1, pld:37.0, sa:2342, vf:60.5, rho:0.34 },
  "Bpy|Tp":        { name:"T3_BENZ_CHO_OH-L2_2BPD_NH2_H-HCB_A-AA", n:96, sg:"P6/m", cell:"a = b = 29.45 Å, c = 3.58 Å, γ = 120°", comp:"C48H30N12O6", kb:4.6, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.58, lcd:22.7, pld:22.5, sa:1925, vf:44.8, rho:0.54 },
  "DAA|TFB":       { name:"T3_BENZ_CHO-L2_ANTR_NH2_H-HCB_A-AA", n:102, sg:"P6/m", cell:"a = b = 30.18 Å, c = 3.61 Å, γ = 120°", comp:"C60H36N6", kb:4.9, opt:"MACE-MP-0-D3", c0:3.61, c_opt:3.61, lcd:21.7, pld:21.4, sa:2205, vf:43.2, rho:0.49 },
  "DAA|TFPA":      { name:"T3_TPAM_CHO-L2_ANTR_NH2_H-HCB_A-AA", n:146, sg:"P6", cell:"a = b = 39.59 Å, c = 4.60 Å, γ = 120°", comp:"C84H54N8", kb:6.8, opt:"MACE-MP-0-D3", c0:4.72, c_opt:4.6, lcd:30.9, pld:30.6, sa:3041, vf:57.1, rho:0.31 },
  "DAA|TFPB":      { name:"T3_TPBZ_CHO-L2_ANTR_NH2_H-HCB_A-AA", n:162, sg:"P6/m", cell:"a = b = 45.12 Å, c = 3.60 Å, γ = 120°", comp:"C96H60N6", kb:7.5, opt:"MACE-MP-0-D3", c0:3.61, c_opt:3.6, lcd:36.3, pld:36.1, sa:2366, vf:59.9, rho:0.34 },
  "DAA|TFPP":      { name:"S4_PHPR_CHO-L2_ANTR_NH2_H-SQL_A-AA", n:260, sg:"P2", cell:"a = b = 42.35 Å, c = 5.39 Å, γ = 90°", comp:"C152H92N16", kb:11.8, opt:"MACE-MP-0-D3", c0:5.42, c_opt:5.39, lcd:16.9, pld:16.3, sa:3735, vf:41.1, rho:0.37 },
  "DAA|TFPT":      { name:"T3_TPTZ_CHO-L2_ANTR_NH2_H-HCB_A-AA", n:156, sg:"P6/m", cell:"a = b = 44.92 Å, c = 3.61 Å, γ = 120°", comp:"C90H54N12", kb:7.2, opt:"MACE-MP-0-D3", c0:3.61, c_opt:3.61, lcd:36.3, pld:36.1, sa:2332, vf:60.2, rho:0.34 },
  "DAA|Tp":        { name:"T3_BENZ_CHO_OH-L2_ANTR_NH2_H-HCB_A-AA", n:108, sg:"P6/m", cell:"a = b = 30.18 Å, c = 3.61 Å, γ = 120°", comp:"C60H36N6O6", kb:5.1, opt:"MACE-MP-0-D3", c0:3.61, c_opt:3.61, lcd:21.7, pld:21.5, sa:1875, vf:42.9, rho:0.55 },
  "DABDT|TFB":     { name:"T3_BENZ_CHO_H-L2_BENZ_NH2_SH_H-HCB_A-AA", n:72, sg:"P6/m", cell:"a = b = 22.31 Å, c = 3.60 Å, γ = 120°", comp:"C36H24N6S6", kb:3.5, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.6, lcd:12.8, pld:12.5, sa:1631, vf:22.1, rho:0.78 },
  "DABDT|TFPA":    { name:"T3_TPAM_CHO_H_H-L2_BENZ_NH2_SH_H-HCB_A-AA", n:116, sg:"P6", cell:"a = b = 31.83 Å, c = 4.67 Å, γ = 120°", comp:"C60H42N8S6", kb:5.5, opt:"MACE-MP-0-D3", c0:4.72, c_opt:4.67, lcd:22.7, pld:22.3, sa:2579, vf:46.5, rho:0.43 },
  "DABDT|TFPP":    { name:"S4_PHPR_CHO_H_H_H_H_H_H-L2_BENZ_NH2_SH_H-SQL_A-AA", n:220, sg:"P2", cell:"a = b = 35.72 Å, c = 5.38 Å, γ = 90°", comp:"C120H76N16S8", kb:10.1, opt:"MACE-MP-0-D3", c0:5.42, c_opt:5.38, lcd:16.7, pld:15.9, sa:2535, vf:35.8, rho:0.48 },
  "DABDT|Tp":      { name:"T3_BENZ_CHO_OH-L2_BENZ_NH2_SH_H-HCB_A-AA", n:78, sg:"P6/m", cell:"a = b = 22.47 Å, c = 3.59 Å, γ = 120°", comp:"C36H24N6O6S6", kb:3.8, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.59, lcd:13.1, pld:12.8, sa:1338, vf:22.9, rho:0.88 },
  "DAN|TFB":       { name:"T3_BENZ_CHO-L2_NAP2_NH2_H-HCB_A-AA", n:84, sg:"P6/m", cell:"a = b = 23.42 Å, c = 3.59 Å, γ = 120°", comp:"C48H30N6", kb:4.1, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.59, lcd:14.0, pld:13.6, sa:1877, vf:25.7, rho:0.67 },
  "DAN|TFPA":      { name:"T3_TPAM_CHO-L2_NAP2_NH2_H-HCB_A-AA", n:128, sg:"P6", cell:"a = b = 32.42 Å, c = 4.60 Å, γ = 120°", comp:"C72H48N8", kb:6.0, opt:"MACE-MP-0-D3", c0:4.72, c_opt:4.6, lcd:23.1, pld:22.7, sa:2796, vf:46.6, rho:0.41 },
  "DAN|TFPB":      { name:"T3_TPBZ_CHO-L2_NAP2_NH2_H-HCB_A-AA", n:144, sg:"P6/m", cell:"a = b = 37.98 Å, c = 3.60 Å, γ = 120°", comp:"C84H54N6", kb:6.7, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.6, lcd:28.4, pld:28.2, sa:2170, vf:51.5, rho:0.42 },
  "DAN|TFPT":      { name:"T3_TPTZ_CHO-L2_NAP2_NH2_H-HCB_A-AA", n:138, sg:"P6/m", cell:"a = b = 37.93 Å, c = 3.60 Å, γ = 120°", comp:"C78H48N12", kb:6.4, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.6, lcd:28.4, pld:28.2, sa:2160, vf:51.6, rho:0.43 },
  "DAN|Tp":        { name:"T3_BENZ_CHO_OH-L2_NAP2_NH2_H-HCB_A-AA", n:90, sg:"P6/m", cell:"a = b = 23.26 Å, c = 3.60 Å, γ = 120°", comp:"C48H30N6O6", kb:4.3, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.6, lcd:13.8, pld:13.5, sa:1561, vf:24.6, rho:0.78 },
  "DATP|TFB":      { name:"T3_BENZ_CHO-L2_TPNY_NH2_H-HCB_A-AA", n:126, sg:"P6/m", cell:"a = b = 37.28 Å, c = 3.60 Å, γ = 120°", comp:"C72H48N6", kb:5.9, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.6, lcd:30.5, pld:30.3, sa:2357, vf:54.3, rho:0.38 },
  "DATP|TFPA":     { name:"T3_TPAM_CHO-L2_TPNY_NH2_H-HCB_A-AA", n:170, sg:"P6", cell:"a = b = 46.56 Å, c = 4.57 Å, γ = 120°", comp:"C96H66N8", kb:7.8, opt:"MACE-MP-0-D3", c0:4.72, c_opt:4.57, lcd:39.9, pld:39.7, sa:3156, vf:64.1, rho:0.26 },
  "DATP|TFPB":     { name:"T3_TPBZ_CHO-L2_TPNY_NH2_H-HCB_A-AA", n:186, sg:"P6/m", cell:"a = b = 52.04 Å, c = 3.60 Å, γ = 120°", comp:"C108H72N6", kb:8.6, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.6, lcd:45.3, pld:45.2, sa:2427, vf:65.7, rho:0.29 },
  "DATP|TFPP":     { name:"S4_PHPR_CHO-L2_TPNY_NH2_H-SQL_A-AA", n:292, sg:"P2", cell:"a = b = 48.26 Å, c = 5.40 Å, γ = 90°", comp:"C168H108N16", kb:13.2, opt:"MACE-MP-0-D3", c0:5.42, c_opt:5.4, lcd:16.9, pld:16.3, sa:5222, vf:45.2, rho:0.31 },
  "DATP|TFPT":     { name:"T3_TPTZ_CHO-L2_TPNY_NH2_H-HCB_A-AA", n:180, sg:"P6/m", cell:"a = b = 51.89 Å, c = 3.60 Å, γ = 120°", comp:"C102H66N12", kb:8.3, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.6, lcd:45.1, pld:45.0, sa:2420, vf:65.7, rho:0.29 },
  "DATP|Tp":       { name:"T3_BENZ_CHO_OH-L2_TPNY_NH2_H-HCB_A-AA", n:132, sg:"P6/m", cell:"a = b = 37.28 Å, c = 3.60 Å, γ = 120°", comp:"C72H48N6O6", kb:6.2, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.6, lcd:30.5, pld:30.3, sa:2078, vf:54.1, rho:0.42 },
  "DHTA|TAPA":     { name:"T3_TPAM_NH2-L2_BENZ_CHO_OH_H-HCB_A-AA", n:116, sg:"P6", cell:"a = b = 32.01 Å, c = 4.63 Å, γ = 120°", comp:"C60H42N8O6", kb:5.5, opt:"MACE-MP-0-D3", c0:4.72, c_opt:4.63, lcd:25.1, pld:24.8, sa:2674, vf:49.8, rho:0.39 },
  "DHTA|TAPB":     { name:"T3_TPBZ_NH2-L2_BENZ_CHO_OH_H-HCB_A-AA", n:132, sg:"P6/m", cell:"a = b = 37.35 Å, c = 3.60 Å, γ = 120°", comp:"C72H48N6O6", kb:6.2, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.6, lcd:29.9, pld:29.8, sa:2076, vf:53.9, rho:0.42 },
  "DHTA|TAPP":     { name:"S4_PHPR_NH2-L2_BENZ_CHO_OH_H-SQL_A-AA", n:220, sg:"P2", cell:"a = b = 35.78 Å, c = 5.36 Å, γ = 90°", comp:"C120H76N16O8", kb:10.0, opt:"MACE-MP-0-D3", c0:5.42, c_opt:5.36, lcd:15.2, pld:14.5, sa:2871, vf:35.7, rho:0.45 },
  "DHTA|TAPT":     { name:"T3_TPTZ_NH2-L2_BENZ_CHO_OH_H-HCB_A-AA", n:126, sg:"P6/m", cell:"a = b = 36.82 Å, c = 3.59 Å, γ = 120°", comp:"C66H42N12O6", kb:5.9, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.59, lcd:29.7, pld:29.5, sa:2027, vf:53.3, rho:0.43 },
  "DHTA|TPBH":     { name:"T3_TPBZ_CONHNH2_H_H_H_H_H-L2_BENZ_CHO_OH_H-HCB_A-AA", n:156, sg:"P6/m", cell:"a = b = 44.87 Å, c = 3.58 Å, γ = 120°", comp:"C78H54N12O12", kb:7.2, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.58, lcd:37.7, pld:37.5, sa:2159, vf:60.8, rho:0.36 },
  "DHTP|TFB":      { name:"T3_BENZ_CHO_H-L2_BENZ_CONHNH2_OH_H-HCB_A-AA", n:96, sg:"P6/m", cell:"a = b = 30.45 Å, c = 3.54 Å, γ = 120°", comp:"C42H30N12O12", kb:4.6, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.54, lcd:22.9, pld:22.7, sa:1988, vf:45.5, rho:0.52 },
  "DHTP|TFPA":     { name:"T3_TPAM_CHO_H_H-L2_BENZ_CONHNH2_OH_H-HCB_A-AA", n:140, sg:"P6", cell:"a = b = 39.25 Å, c = 4.65 Å, γ = 120°", comp:"C66H48N14O12", kb:6.5, opt:"MACE-MP-0-D3", c0:4.72, c_opt:4.65, lcd:32.0, pld:31.7, sa:2824, vf:58.8, rho:0.33 },
  "DHTP|TFPB":     { name:"T3_TPBZ_CHO_H_H_H_H_H-L2_BENZ_CONHNH2_OH_H-HCB_A-AA", n:156, sg:"P1", cell:"a = b = 44.70 Å, c = 3.52 Å, γ = 120°", comp:"C78H54N12O12", kb:7.2, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.52, lcd:36.7, pld:36.6, sa:2157, vf:59.9, rho:0.37 },
  "DHTP|TFPP":     { name:"S4_PHPR_CHO_H_H_H_H_H_H-L2_BENZ_CONHNH2_OH_H-SQL_A-AA", n:252, sg:"P2", cell:"a = b = 42.62 Å, c = 5.40 Å, γ = 90°", comp:"C128H84N24O16", kb:11.5, opt:"MACE-MP-0-D3", c0:5.42, c_opt:5.4, lcd:17.8, pld:17.1, sa:3540, vf:43.0, rho:0.37 },
  "DHTP|TFPT":     { name:"T3_TPTZ_CHO_H_H_H_H-L2_BENZ_CONHNH2_OH_H-HCB_A-AA", n:150, sg:"P6/m", cell:"a = b = 44.35 Å, c = 3.53 Å, γ = 120°", comp:"C72H48N18O12", kb:7.0, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.53, lcd:36.3, pld:36.2, sa:2147, vf:59.7, rho:0.38 },
  "DHTP|Tp":       { name:"T3_BENZ_CHO_OH-L2_BENZ_CONHNH2_OH_H-HCB_A-AA", n:102, sg:"P6/m", cell:"a = b = 30.28 Å, c = 3.39 Å, γ = 120°", comp:"C42H30N12O18", kb:4.9, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.39, lcd:22.7, pld:22.5, sa:1624, vf:44.8, rho:0.61 },
  "DMTA|TAPA":     { name:"T3_TPAM_NH2_H_H-L2_BENZ_CHO_OMe_H-HCB_A-AA", n:134, sg:"P6", cell:"a = b = 31.97 Å, c = 5.04 Å, γ = 120°", comp:"C66H54N8O6", kb:6.3, opt:"MACE-MP-0-D3", c0:5.12, c_opt:5.04, lcd:23.4, pld:22.9, sa:2822, vf:46.8, rho:0.39 },
  "DMTA|TAPB":     { name:"T3_TPBZ_NH2_H_H_H_H_H-L2_BENZ_CHO_OMe_H-HCB_A-AA", n:150, sg:"P6", cell:"a = b = 37.50 Å, c = 5.03 Å, γ = 120°", comp:"C78H60N6O6", kb:7.0, opt:"MACE-MP-0-D3", c0:5.12, c_opt:5.03, lcd:29.3, pld:28.9, sa:2989, vf:53.9, rho:0.32 },
  "DMTA|TAPP":     { name:"S4_PHPR_NH2_H_H_H_H_H_H-L2_BENZ_CHO_OMe_H-SQL_A-AA", n:244, sg:"P2", cell:"a = b = 35.96 Å, c = 5.38 Å, γ = 90°", comp:"C128H92N16O8", kb:11.1, opt:"MACE-MP-0-D3", c0:5.42, c_opt:5.38, lcd:15.4, pld:14.7, sa:2795, vf:32.8, rho:0.47 },
  "DMTA|TAPT":     { name:"T3_TPTZ_NH2_H_H_H_H-L2_BENZ_CHO_OMe_H-HCB_A-AA", n:144, sg:"P6", cell:"a = b = 37.00 Å, c = 5.04 Å, γ = 120°", comp:"C72H54N12O6", kb:6.7, opt:"MACE-MP-0-D3", c0:5.12, c_opt:5.04, lcd:28.5, pld:28.1, sa:2956, vf:53.3, rho:0.33 },
  "DMTA|TMT":      { name:"T3_TRZN_CH3-L2_BENZ_CHO_OMe_H-HCB_A-AA", n:90, sg:"P6", cell:"a = b = 21.96 Å, c = 4.99 Å, γ = 120°", comp:"C42H36N6O6", kb:4.3, opt:"MACE-MP-0-D3", c0:5.12, c_opt:4.99, lcd:13.7, pld:12.9, sa:2229, vf:25.3, rho:0.57 },
  "DMTA|TPBH":     { name:"T3_TPBZ_CONHNH2_H_H_H_H_H-L2_BENZ_CHO_OMe_H-HCB_A-AA", n:174, sg:"P6", cell:"a = b = 44.60 Å, c = 4.98 Å, γ = 120°", comp:"C84H66N12O12", kb:8.0, opt:"MACE-MP-0-D3", c0:5.12, c_opt:4.98, lcd:36.6, pld:36.3, sa:3065, vf:61.1, rho:0.28 },
  "IDH|TFPE":      { name:"CUSTOM_TFPE_IDH-SQL_A-AA", n:180, sg:"P2_12_12", cell:"a = 24.30 Å, b = 35.84 Å, c = 5.22 Å", comp:"C92H64N16O8", kb:8.3, opt:"MACE-MP-0-D3", c0:5.4, c_opt:5.22, lcd:8.5, pld:7.6, sa:3010, vf:23.9, rho:0.56, src:"custom" },
  "IDH|TFPy":      { name:"CUSTOM_TFPy_IDH-HCB_A-AA", n:148, sg:"P1", cell:"a = 37.70 Å, b = 36.51 Å, c = 4.01 Å, γ = 56°", comp:"C76H52N14O6", kb:6.9, opt:"MACE-MP-0-D3", c0:4.2, c_opt:4.01, lcd:15.9, pld:15.4, sa:2614, vf:45.3, rho:0.45, src:"custom" },
  "PDAN|TFB":      { name:"T3_BENZ_CHO-L2_BENZ_CH2CN_H-HCB_A-AA", n:78, sg:"P6/m", cell:"a = b = 23.05 Å, c = 3.59 Å, γ = 120°", comp:"C48H24N6", kb:3.8, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.59, lcd:14.7, pld:14.4, sa:1558, vf:27.0, rho:0.69 },
  "PDAN|TFPA":     { name:"T3_TPAM_CHO-L2_BENZ_CH2CN_H-HCB_A-AA", n:122, sg:"P6", cell:"a = b = 32.25 Å, c = 4.58 Å, γ = 120°", comp:"C72H42N8", kb:5.7, opt:"MACE-MP-0-D3", c0:4.72, c_opt:4.58, lcd:24.6, pld:24.2, sa:2574, vf:46.8, rho:0.41 },
  "PDAN|TFPB":     { name:"T3_TPBZ_CHO-L2_BENZ_CH2CN_H-HCB_A-AA", n:138, sg:"P6/m", cell:"a = b = 38.05 Å, c = 3.59 Å, γ = 120°", comp:"C84H48N6", kb:6.4, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.59, lcd:29.3, pld:29.1, sa:2157, vf:52.3, rho:0.42 },
  "PDAN|TFPP":     { name:"S4_PHPR_CHO-L2_BENZ_CH2CN_H-SQL_A-AA", n:228, sg:"P2", cell:"a = b = 36.31 Å, c = 5.38 Å, γ = 90°", comp:"C136H76N16", kb:10.4, opt:"MACE-MP-0-D3", c0:5.42, c_opt:5.38, lcd:15.1, pld:14.3, sa:3021, vf:34.1, rho:0.45 },
  "PDAN|TFPT":     { name:"T3_TPTZ_CHO-L2_BENZ_CH2CN_H-HCB_A-AA", n:132, sg:"P6/m", cell:"a = b = 37.56 Å, c = 3.59 Å, γ = 120°", comp:"C78H42N12", kb:6.2, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.59, lcd:28.6, pld:28.5, sa:2109, vf:51.8, rho:0.43 },
  "PDA|TAPA":      { name:"T3_TPAM_NH2-L2_BENZ_CHO_H-HCB_A-AA", n:110, sg:"P6", cell:"a = b = 31.94 Å, c = 4.59 Å, γ = 120°", comp:"C60H42N8", kb:5.2, opt:"MACE-MP-0-D3", c0:4.72, c_opt:4.59, lcd:25.0, pld:24.6, sa:2961, vf:50.8, rho:0.36 },
  "PDA|TAPB":      { name:"T3_TPBZ_NH2-L2_BENZ_CHO_H-HCB_A-AA", n:126, sg:"P6/m", cell:"a = b = 37.35 Å, c = 3.60 Å, γ = 120°", comp:"C72H48N6", kb:5.9, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.6, lcd:30.0, pld:29.8, sa:2315, vf:54.6, rho:0.38 },
  "PDA|TAPP":      { name:"S4_PHPR_NH2-L2_BENZ_CHO_H-SQL_A-AA", n:212, sg:"P2", cell:"a = b = 35.72 Å, c = 5.35 Å, γ = 90°", comp:"C120H76N16", kb:9.7, opt:"MACE-MP-0-D3", c0:5.42, c_opt:5.35, lcd:15.0, pld:14.3, sa:3167, vf:36.4, rho:0.42 },
  "PDA|TAPT":      { name:"T3_TPTZ_NH2-L2_BENZ_CHO_H-HCB_A-AA", n:120, sg:"P6/m", cell:"a = b = 36.80 Å, c = 3.59 Å, γ = 120°", comp:"C66H42N12", kb:5.7, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.59, lcd:29.6, pld:29.5, sa:2258, vf:54.1, rho:0.4 },
  "PDA|TMT":       { name:"T3_TRZN_CH3-L2_BENZ_CHO_H-HCB_A-AA", n:66, sg:"P6/m", cell:"a = b = 22.37 Å, c = 3.60 Å, γ = 120°", comp:"C36H24N6", kb:3.3, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.6, lcd:15.6, pld:15.3, sa:2121, vf:32.8, rho:0.58 },
  "PDA|TPBH":      { name:"T3_TPBZ_CONHNH2_H_H_H_H_H-L2_BENZ_CHO_H_H-HCB_A-AA", n:150, sg:"P6/m", cell:"a = b = 44.76 Å, c = 3.58 Å, γ = 120°", comp:"C78H54N12O6", kb:7.0, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.58, lcd:37.5, pld:37.3, sa:2350, vf:61.2, rho:0.34 },
  "PDH26|TFPE":    { name:"CUSTOM_TFPE_PDH26-SQL_A-AA", n:176, sg:"P2", cell:"a = 24.20 Å, b = 35.49 Å, c = 5.16 Å", comp:"C88H60N20O8", kb:8.1, opt:"MACE-MP-0-D3", c0:5.4, c_opt:5.16, lcd:8.5, pld:7.6, sa:2931, vf:24.0, rho:0.57, src:"custom" },
  "PDH26|TFPy":    { name:"CUSTOM_TFPy_PDH26-HCB_A-AA", n:145, sg:"P1", cell:"a = 37.36 Å, b = 36.24 Å, c = 4.07 Å, γ = 57°", comp:"C73H49N17O6", kb:6.7, opt:"MACE-MP-0-D3", c0:4.2, c_opt:4.07, lcd:15.3, pld:14.9, sa:2687, vf:44.2, rho:0.46, src:"custom" },
  "PDH26|Tp":      { name:"CUSTOM_Tp_PDH26-HCB_A-AA", n:93, sg:"P1", cell:"a = 23.72 Å, b = 23.29 Å, c = 3.86 Å, α = 89°, γ = 60°", comp:"C39H27N15O12", kb:4.5, opt:"MACE-MP-0-D3", c0:4.2, c_opt:3.86, lcd:7.5, pld:7.0, sa:1997, vf:17.3, rho:0.8, src:"custom" },
  "Pa1|TFB":       { name:"T3_BENZ_CHO-L2_BENZ_NH2_H-HCB_A-AA", n:66, sg:"P6/m", cell:"a = b = 22.33 Å, c = 3.59 Å, γ = 120°", comp:"C36H24N6", kb:3.3, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.59, lcd:15.8, pld:15.5, sa:2095, vf:32.5, rho:0.58 },
  "Pa1|TFPA":      { name:"T3_TPAM_CHO-L2_BENZ_NH2_H-HCB_A-AA", n:110, sg:"P6", cell:"a = b = 31.75 Å, c = 4.56 Å, γ = 120°", comp:"C60H42N8", kb:5.2, opt:"MACE-MP-0-D3", c0:4.72, c_opt:4.56, lcd:25.2, pld:24.8, sa:2933, vf:50.6, rho:0.37 },
  "Pa1|TFPB":      { name:"T3_TPBZ_CHO-L2_BENZ_NH2_H-HCB_A-AA", n:126, sg:"P6/m", cell:"a = b = 37.05 Å, c = 3.60 Å, γ = 120°", comp:"C72H48N6", kb:5.9, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.6, lcd:30.4, pld:30.2, sa:2320, vf:54.0, rho:0.39 },
  "Pa1|TFPP":      { name:"S4_PHPR_CHO-L2_BENZ_NH2_H-SQL_A-AA", n:212, sg:"P2", cell:"a = b = 35.88 Å, c = 5.39 Å, γ = 90°", comp:"C120H76N16", kb:9.7, opt:"MACE-MP-0-D3", c0:5.42, c_opt:5.39, lcd:17.5, pld:16.8, sa:2987, vf:40.2, rho:0.42 },
  "Pa1|TFPT":      { name:"T3_TPTZ_CHO-L2_BENZ_NH2_H-HCB_A-AA", n:120, sg:"P6/m", cell:"a = b = 36.73 Å, c = 3.59 Å, γ = 120°", comp:"C66H42N12", kb:5.7, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.59, lcd:30.1, pld:29.9, sa:2271, vf:53.8, rho:0.4 },
  "Pa1|Tp":        { name:"T3_BENZ_CHO_OH-L2_BENZ_NH2_H-HCB_A-AA", n:72, sg:"P6/m", cell:"a = b = 22.34 Å, c = 3.58 Å, γ = 120°", comp:"C36H24N6O6", kb:3.5, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.58, lcd:15.7, pld:15.4, sa:1661, vf:31.6, rho:0.68 },
  "Pa2Br|TFB":     { name:"T3_BENZ_CHO_H-L2_BENZ_NH2_Br_H-HCB_A-AA", n:66, sg:"P6/m", cell:"a = b = 22.46 Å, c = 3.60 Å, γ = 120°", comp:"C36H18Br6N6", kb:3.3, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.6, lcd:13.1, pld:12.7, sa:1197, vf:22.5, rho:1.07 },
  "Pa2Br|TFPA":    { name:"T3_TPAM_CHO_H_H-L2_BENZ_NH2_Br_H-HCB_A-AA", n:110, sg:"P6", cell:"a = b = 31.65 Å, c = 4.62 Å, γ = 120°", comp:"C60H36Br6N8", kb:5.2, opt:"MACE-MP-0-D3", c0:4.72, c_opt:4.62, lcd:22.3, pld:22.0, sa:2017, vf:45.9, rho:0.56 },
  "Pa2Br|TFPB":    { name:"T3_TPBZ_CHO_H_H_H_H_H-L2_BENZ_NH2_Br_H-HCB_A-AA", n:126, sg:"P6/m", cell:"a = b = 37.15 Å, c = 3.60 Å, γ = 120°", comp:"C72H42Br6N6", kb:5.9, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.6, lcd:27.2, pld:27.1, sa:1639, vf:50.3, rho:0.57 },
  "Pa2Br|TFPP":    { name:"S4_PHPR_CHO_H_H_H_H_H_H-L2_BENZ_NH2_Br_H-SQL_A-AA", n:212, sg:"P2", cell:"a = b = 35.90 Å, c = 5.38 Å, γ = 90°", comp:"C120H68Br8N16", kb:9.7, opt:"MACE-MP-0-D3", c0:5.42, c_opt:5.38, lcd:17.3, pld:16.6, sa:2109, vf:36.1, rho:0.57 },
  "Pa2Br|TFPT":    { name:"T3_TPTZ_CHO_H_H_H_H-L2_BENZ_NH2_Br_H-HCB_A-AA", n:120, sg:"P6/m", cell:"a = b = 36.99 Å, c = 3.60 Å, γ = 120°", comp:"C66H36Br6N12", kb:5.7, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.6, lcd:27.2, pld:27.0, sa:1621, vf:50.4, rho:0.57 },
  "Pa2Br|Tp":      { name:"T3_BENZ_CHO_OH-L2_BENZ_NH2_Br_H-HCB_A-AA", n:72, sg:"P6/m", cell:"a = b = 22.46 Å, c = 3.59 Å, γ = 120°", comp:"C36H18Br6N6O6", kb:3.6, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.59, lcd:13.1, pld:12.8, sa:1000, vf:22.5, rho:1.17 },
  "Pa2COOH|TFB":   { name:"T3_BENZ_CHO_H-L2_BENZ_NH2_COOH_H-HCB_A-AA", n:84, sg:"P6", cell:"a = b = 22.38 Å, c = 4.40 Å, γ = 120°", comp:"C42H24N6O12", kb:4.1, opt:"MACE-MP-0-D3", c0:4.68, c_opt:4.4, lcd:13.4, pld:12.8, sa:1858, vf:23.8, rho:0.7 },
  "Pa2COOH|TFPA":  { name:"T3_TPAM_CHO_H_H-L2_BENZ_NH2_COOH_H-HCB_A-AA", n:128, sg:"P6", cell:"a = b = 31.90 Å, c = 4.63 Å, γ = 120°", comp:"C66H42N8O12", kb:6.0, opt:"MACE-MP-0-D3", c0:4.72, c_opt:4.63, lcd:22.5, pld:22.2, sa:2370, vf:45.8, rho:0.46 },
  "Pa2COOH|TFPB":  { name:"T3_TPBZ_CHO_H_H_H_H_H-L2_BENZ_NH2_COOH_H-HCB_A-AA", n:144, sg:"P6", cell:"a = b = 37.10 Å, c = 4.53 Å, γ = 120°", comp:"C78H48N6O12", kb:6.7, opt:"MACE-MP-0-D3", c0:4.68, c_opt:4.53, lcd:27.3, pld:27.0, sa:2540, vf:51.8, rho:0.39 },
  "Pa2COOH|TFPP":  { name:"S4_PHPR_CHO_H_H_H_H_H_H-L2_BENZ_NH2_COOH_H-SQL_A-AA", n:236, sg:"P2", cell:"a = b = 35.85 Å, c = 5.38 Å, γ = 90°", comp:"C128H76N16O16", kb:10.8, opt:"MACE-MP-0-D3", c0:5.42, c_opt:5.38, lcd:16.8, pld:16.3, sa:2408, vf:34.8, rho:0.5 },
  "Pa2COOH|TFPT":  { name:"T3_TPTZ_CHO_H_H_H_H-L2_BENZ_NH2_COOH_H-HCB_A-AA", n:138, sg:"P6", cell:"a = b = 36.66 Å, c = 4.51 Å, γ = 120°", comp:"C72H42N12O12", kb:6.5, opt:"MACE-MP-0-D3", c0:4.68, c_opt:4.51, lcd:27.2, pld:26.8, sa:2428, vf:51.2, rho:0.4 },
  "Pa2COOH|Tp":    { name:"T3_BENZ_CHO_OH-L2_BENZ_NH2_COOH_H-HCB_A-AA", n:90, sg:"P6", cell:"a = b = 22.42 Å, c = 4.46 Å, γ = 120°", comp:"C42H24N6O18", kb:4.3, opt:"MACE-MP-0-D3", c0:4.68, c_opt:4.46, lcd:13.3, pld:12.7, sa:1589, vf:23.6, rho:0.77 },
  "Pa2OH|Tp":      { name:"T3_BENZ_CHO_OH-L2_BENZ_NH2_OH_H-HCB_A-AA", n:78, sg:"P6/m", cell:"a = b = 22.59 Å, c = 3.40 Å, γ = 120°", comp:"C36H24N6O12", kb:3.8, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.4, lcd:14.9, pld:14.6, sa:1370, vf:28.9, rho:0.81 },
  "PzDA|TAPA":     { name:"T3_TPAM_NH2-L2_PRZN_CHO_H-HCB_A-AA", n:104, sg:"P6", cell:"a = b = 31.94 Å, c = 4.61 Å, γ = 120°", comp:"C54H36N14", kb:4.9, opt:"MACE-MP-0-D3", c0:4.72, c_opt:4.61, lcd:25.1, pld:24.7, sa:3017, vf:51.9, rho:0.36 },
  "PzDA|TAPB":     { name:"T3_TPBZ_NH2-L2_PRZN_CHO_H-HCB_A-AA", n:120, sg:"P6/m", cell:"a = b = 37.33 Å, c = 3.60 Å, γ = 120°", comp:"C66H42N12", kb:5.7, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.6, lcd:30.0, pld:29.9, sa:2362, vf:55.1, rho:0.38 },
  "PzDA|TAPP":     { name:"S4_PHPR_NH2-L2_PRZN_CHO_H-SQL_A-AA", n:204, sg:"P2", cell:"a = b = 35.86 Å, c = 5.36 Å, γ = 90°", comp:"C112H68N24", kb:9.3, opt:"MACE-MP-0-D3", c0:5.42, c_opt:5.36, lcd:15.2, pld:14.5, sa:3226, vf:37.5, rho:0.42 },
  "PzDA|TAPT":     { name:"T3_TPTZ_NH2-L2_PRZN_CHO_H-HCB_A-AA", n:114, sg:"P6/m", cell:"a = b = 36.82 Å, c = 3.59 Å, γ = 120°", comp:"C60H36N18", kb:5.4, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.59, lcd:29.7, pld:29.5, sa:2313, vf:54.7, rho:0.4 },
  "PzDA|TMT":      { name:"T3_TRZN_CH3-L2_PRZN_CHO_H-HCB_A-AA", n:60, sg:"P6/m", cell:"a = b = 22.17 Å, c = 3.59 Å, γ = 120°", comp:"C30H18N12", kb:3.0, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.59, lcd:15.1, pld:14.8, sa:2126, vf:33.7, rho:0.59 },
  "PzDA|TPBH":     { name:"T3_TPBZ_CONHNH2_H_H_H_H_H-L2_PRZN_CHO_H-HCB_A-AA", n:144, sg:"P6/m", cell:"a = b = 44.73 Å, c = 3.58 Å, γ = 120°", comp:"C72H48N18O6", kb:6.7, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.58, lcd:37.6, pld:37.4, sa:2387, vf:61.5, rho:0.34 },
  "TAPA|TT":       { name:"T3_TPAM_NH2-L2_TTPH_CHO_H-HCB_A-AA", n:110, sg:"P6", cell:"a = b = 34.83 Å, c = 4.61 Å, γ = 120°", comp:"C60H36N8S6", kb:5.2, opt:"MACE-MP-0-D3", c0:4.72, c_opt:4.61, lcd:27.8, pld:27.5, sa:2747, vf:54.3, rho:0.36 },
  "TAPB|TT":       { name:"T3_TPBZ_NH2-L2_TTPH_CHO_H-HCB_A-AA", n:126, sg:"P6/m", cell:"a = b = 40.21 Å, c = 3.59 Å, γ = 120°", comp:"C72H42N6S6", kb:5.9, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.59, lcd:32.9, pld:32.7, sa:2153, vf:57.6, rho:0.39 },
  "TAPP|TT":       { name:"S4_PHPR_NH2-L2_TTPH_CHO_H-SQL_A-AA", n:212, sg:"P2", cell:"a = b = 38.85 Å, c = 5.40 Å, γ = 90°", comp:"C120H68N16S8", kb:9.7, opt:"MACE-MP-0-D3", c0:5.42, c_opt:5.4, lcd:15.9, pld:15.2, sa:3555, vf:38.1, rho:0.41 },
  "TAPT|TT":       { name:"T3_TPTZ_NH2-L2_TTPH_CHO_H-HCB_A-AA", n:120, sg:"P6/m", cell:"a = b = 39.69 Å, c = 3.59 Å, γ = 120°", comp:"C66H36N12S6", kb:5.7, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.59, lcd:32.5, pld:32.4, sa:2114, vf:57.1, rho:0.4 },
  "TDH|TFB":       { name:"T3_BENZ_CHO_H-L2_BENZ_CONHNH2_H_H-HCB_A-AA", n:90, sg:"P6/m", cell:"a = b = 30.09 Å, c = 3.59 Å, γ = 120°", comp:"C42H30N12O6", kb:4.3, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.59, lcd:23.0, pld:22.8, sa:2234, vf:46.5, rho:0.47 },
  "TDH|TFPA":      { name:"T3_TPAM_CHO_H_H-L2_BENZ_CONHNH2_H_H-HCB_A-AA", n:134, sg:"P6", cell:"a = b = 39.19 Å, c = 4.62 Å, γ = 120°", comp:"C66H48N14O6", kb:6.3, opt:"MACE-MP-0-D3", c0:4.72, c_opt:4.62, lcd:32.3, pld:32.0, sa:3069, vf:59.0, rho:0.31 },
  "TDH|TFPB":      { name:"T3_TPBZ_CHO_H_H_H_H_H-L2_BENZ_CONHNH2_H_H-HCB_A-AA", n:150, sg:"P6/m", cell:"a = b = 44.58 Å, c = 3.58 Å, γ = 120°", comp:"C78H54N12O6", kb:7.0, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.58, lcd:37.5, pld:37.4, sa:2358, vf:60.8, rho:0.34 },
  "TDH|TFPP":      { name:"S4_PHPR_CHO_H_H_H_H_H_H-L2_BENZ_CONHNH2_H_H-SQL_A-AA", n:244, sg:"P2", cell:"a = b = 42.57 Å, c = 5.38 Å, γ = 90°", comp:"C128H84N24O8", kb:11.1, opt:"MACE-MP-0-D3", c0:5.42, c_opt:5.38, lcd:17.5, pld:16.9, sa:3863, vf:43.6, rho:0.36 },
  "TDH|TFPT":      { name:"T3_TPTZ_CHO_H_H_H_H-L2_BENZ_CONHNH2_H_H-HCB_A-AA", n:144, sg:"P6/m", cell:"a = b = 44.34 Å, c = 3.58 Å, γ = 120°", comp:"C72H48N18O6", kb:6.7, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.58, lcd:37.2, pld:37.1, sa:2347, vf:60.8, rho:0.34 },
  "TDH|Tp":        { name:"T3_BENZ_CHO_OH-L2_BENZ_CONHNH2_H_H-HCB_A-AA", n:96, sg:"P6/m", cell:"a = b = 30.14 Å, c = 3.58 Å, γ = 120°", comp:"C42H30N12O12", kb:4.6, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.58, lcd:23.1, pld:22.9, sa:1917, vf:46.3, rho:0.53 },
  "TMT|TT":        { name:"T3_TRZN_CH3-L2_TTPH_CHO_H-HCB_A-AA", n:66, sg:"P6/m", cell:"a = b = 25.31 Å, c = 3.59 Å, γ = 120°", comp:"C36H18N6S6", kb:3.3, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.59, lcd:18.5, pld:18.2, sa:1903, vf:39.2, rho:0.61 },
  "TPBH|TT":       { name:"T3_TPBZ_CONHNH2_H_H_H_H_H-L2_TTPH_CHO_H-HCB_A-AA", n:150, sg:"P6/m", cell:"a = b = 47.65 Å, c = 3.58 Å, γ = 120°", comp:"C78H48N12O6S6", kb:7.0, opt:"MACE-MP-0-D3", c0:3.6, c_opt:3.58, lcd:40.4, pld:40.2, sa:2219, vf:63.4, rho:0.34 }
};

/* 建不出来的组合：这 17 组两边的构建块都在，但 pyCOFBuilder 没能给出
 * 与反应台产物一致的框架。界面上会标「建不出来」并说明原因，不显示下载。
 * why: geom = 原子重叠建不出来 / linker = 连接子没闭环 */
const PCBC_FAIL = {
  "BPAN|Tp":       { why:"geom", n:null, exp:114, d:"0.28 Å", link:"cyanovinyl" },
  "BTCA|DAN":      { why:"geom", n:null, exp:104, d:"0.27 Å", link:"imine" },
  "BTCA|PDAN":     { why:"geom", n:null, exp:96, d:"0.59 Å", link:"cyanovinyl" },
  "BTCA|Pa2Br":    { why:"geom", n:null, exp:80, d:"0.61 Å", link:"imine" },
  "BTCA|Pa2COOH":  { why:"geom", n:null, exp:104, d:"0.50 Å", link:"imine" },
  "BTCA|Pa2OH":    { why:"linker", n:88, exp:64, d:"88/64", link:"benzoxazole" },
  "BTT|Pa2OH":     { why:"linker", n:90, exp:72, d:"90/72", link:"benzoxazole" },
  "DABDT|TFPB":    { why:"geom", n:null, exp:132, d:"0.75 Å", link:"imine" },
  "DABDT|TFPT":    { why:"geom", n:null, exp:126, d:"0.75 Å", link:"imine" },
  "DAN|TFPP":      { why:"geom", n:null, exp:236, d:"0.74 Å", link:"imine" },
  "DHTA|TMT":      { why:"geom", n:null, exp:72, d:"0.79 Å", link:"knoevenagel" },
  "PDAN|Tp":       { why:"geom", n:null, exp:84, d:"0.28 Å", link:"cyanovinyl" },
  "Pa2OH|TFB":     { why:"linker", n:72, exp:54, d:"72/54", link:"benzoxazole" },
  "Pa2OH|TFPA":    { why:"linker", n:116, exp:98, d:"116/98", link:"benzoxazole" },
  "Pa2OH|TFPB":    { why:"geom", n:null, exp:114, d:"0.75 Å", link:"benzoxazole" },
  "Pa2OH|TFPP":    { why:"linker", n:220, exp:196, d:"220/196", link:"benzoxazole" },
  "Pa2OH|TFPT":    { why:"geom", n:null, exp:108, d:"0.75 Å", link:"benzoxazole" }
};

/* ============================================================
 * 文献配对（2021–2026，共 74 组真实成对的单体组合、150 条引用）
 * 来源：COF_全量文献_2021-2026.xlsx 的「COF文献」表
 * 键 = 两个单体 id 排序后用 | 连接
 * 值 = [第一作者, 期刊, 年份, DOI, 文献内 COF 代号, 置信度]
 * 只收两边都能对上本库单体的行；同一 DOI 去重。
 * ========================================================== */
const LIT_PAIRS = {
  'Pa1|Tp': [
    ['Zhang, Y.', 'Sci. Adv.', '2021', '10.1126/sciadv.abe8706', '—', '高'],
    ['Zhang, W.', 'Nature', '2022', '10.1038/s41586-022-04443-4', '—', '高'],
    ['Yuan, Y.', 'Nat. Chem.', '2023', '10.1038/s41557-023-01273-3', 'Sc-COFs', '高'],
    ['Zhang, J.', 'J. Am. Chem. Soc.', '2023', '10.1021/jacs.3c06764', 'TpPa-COF', '中'],
    ['Ye, W.', 'Nat. Commun.', '2023', '10.1038/s41467-023-37296-0', '—', '高'],
    ['Zhang, J.', 'Nat. Commun.', '2024', '10.1038/s41467-024-53834-w', '—', '高'],
    ['Siow, W. J. S.', 'Angew. Chem. Int. Ed.', '2024', '10.1002/anie.202406830', 'TpPa-1', '中'],
    ['Lin, Z.', 'Nat. Commun.', '2025', '10.1038/s41467-025-57166-1', 'COF-1', '高'],
    ['Yan, D.', 'Angew. Chem. Int. Ed.', '2025', '10.1002/anie.202422851', 'TpPa-COF', '中'],
    ['Dai, Y.', 'J. Am. Chem. Soc.', '2025', '10.1021/jacs.5c13132', 'Tp-Pa；Tp-Pa-COFs', '中'],
    ['Zhang, J.', 'Nat. Commun.', '2025', '10.1038/s41467-025-60719-z', '—', '高'],
    ['Song, Y.', 'Nat. Commun.', '2025', '10.1038/s41467-025-61325-9', '—', '高'],
    ['Qi, L. H.', 'Nat. Commun.', '2026', '10.1038/s41467-026-68790-w', 'COF-MMMs', '高'],
    ['Zhao, Y.', 'J. Am. Chem. Soc.', '2026', '10.1021/jacs.6c11880', 'TP-PACOF；TP-PA', '中'],
  ],
  'PDA|TAM': [
    ['Chi, H.', 'Nat. Commun.', '2023', '10.1038/s41467-023-40831-8', 'COF-300；COF-300-AR', '高'],
    ['Yang, Y.', 'J. Am. Chem. Soc.', '2023', '10.1021/jacs.3c06621', 'COF-300', '高'],
    ['Zhang, G.', 'Angew. Chem. Int. Ed.', '2023', '10.1002/anie.202214569', 'COF-300', '中'],
    ['Wang, M.', 'J. Am. Chem. Soc.', '2024', '10.1021/jacs.3c11944', 'COF-300', '中'],
    ['Liu, S.', 'J. Am. Chem. Soc.', '2024', '10.1021/jacs.4c13377', 'COF-300', '中'],
    ['Zhou, Z.', 'J. Am. Chem. Soc.', '2024', '10.1021/jacs.4c13394', 'COF-300', '中'],
    ['Wei, L.', 'Nat. Commun.', '2024', '10.1038/s41467-024-46849-w', 'COF-305', '高'],
    ['Wu, T.', 'Adv. Mater.', '2025', '10.1002/adma.202415509', 'COF-300', '中'],
    ['Yao, A.', 'Nat. Commun.', '2025', '10.1038/s41467-025-56750-9', 'COF-300', '高'],
    ['Gao, X.', 'Nat. Commun.', '2025', '10.1038/s41467-025-60572-0', 'CCOF-300', '高'],
    ['Gao, W.', 'J. Am. Chem. Soc.', '2025', '10.1021/jacs.5c01638', 'COF-300', '中'],
    ['Wu, J.', 'Nat. Commun.', '2025', '10.1038/s41467-025-58130-9', 'COF-300；LZU-79', '高'],
    ['Wang, Q.', 'Sci. Adv.', '2025', '10.1126/sciadv.adz8131', 'COF-300', '中'],
  ],
  'DMTA|TAPB': [
    ['Yao, L.', 'J. Am. Chem. Soc.', '2022', '10.1021/jacs.2c01433', '—', '高'],
    ['Kang, C.', 'J. Am. Chem. Soc.', '2022', '10.1021/jacs.1c12708', '—', '高'],
    ['Carrington, M. E.', 'Chem', '2022', '10.1016/j.chempr.2022.07.013', '—', '高'],
    ['Cao, L.', 'Nat. Commun.', '2022', '10.1038/s41467-022-35594-7', '', '高'],
    ['Deng, L.', 'J. Am. Chem. Soc.', '2024', '10.1021/jacs.4c14535', 'TPB-DMTP-COF；TPB-DMTP', '中'],
    ['Cusin, L.', 'Nat. Synth.', '2025', '10.1038/s44160-025-00741-7', '—', '高'],
    ['Khosravi Farsani, J.', 'Sci. Adv.', '2026', '10.1126/sciadv.aee1769', '—', '高'],
    ['Kim, T.', 'Nat. Commun.', '2026', '10.1038/s41467-026-78524-7', '—', '高'],
    ['Mi, S.', 'Sci. Adv.', '2026', '10.1126/sciadv.aei4749', 'KA-CF', '高'],
  ],
  'PDA|TAPB': [
    ['Zhao, Z.', 'Nat. Commun.', '2021', '10.1038/s41467-021-26947-9', '—', '高'],
    ['Yang, Y.', 'Nat. Commun.', '2022', '10.1038/s41467-022-30319-2', 'QL-COFs；QL-COF', '高'],
    ['Qian, Y.', 'Nat. Commun.', '2023', '10.1038/s41467-023-38884-w', '—', '高'],
    ['Chen, D.', 'Nat. Commun.', '2024', '10.1038/s41467-024-55191-0', '—', '高'],
    ['Esrafili, A.', 'Nat. Commun.', '2024', '10.1038/s41467-024-54227-9', 'TRP2；YUMM1', '高'],
    ['Ju, Y.', 'Nat. Commun.', '2025', '10.1038/s41467-025-60960-6', '—', '高'],
    ['Xue, T.', 'Nat. Commun.', '2025', '10.1038/s41467-025-57311-w', 'SG-COFs', '高'],
  ],
  'PaSO3H|Tp': [
    ['Li, C.', 'Angew. Chem. Int. Ed.', '2022', '10.1002/anie.202206564', '', '高'],
    ['Liu, X.', 'J. Am. Chem. Soc.', '2024', '10.1021/jacs.3c11542', 'TpPa-SO3H', '高'],
    ['Wei, X.', 'Nat. Commun.', '2025', '10.1038/s41467-025-63650-5', 'COF-CDN', '高'],
    ['Du, J.', 'Nat. Commun.', '2025', '10.1038/s41467-025-63240-5', '—', '高'],
    ['Mu, Y.', 'Nat. Commun.', '2026', '10.1038/s41467-026-75417-7', '—', '高'],
  ],
  'Bpy|Tp': [
    ['Meng, Z.', 'Chem. Soc. Rev.', '2021', '10.1039/d1cs00600b', '（综述，无单一材料）', '高'],
    ['Kou, M.', 'Angew. Chem. Int. Ed.', '2022', '10.1002/anie.202200413', 'COF-TfpBpy', '高'],
    ['Yuan, J.', 'Nat. Commun.', '2022', '10.1038/s41467-022-31361-w', '—', '高'],
    ['Lin, C.', 'Sci. Adv.', '2023', '10.1126/sciadv.adi9442', 'TpBpy', '高'],
  ],
  'PyDA|TFPB4': [
    ['Jati, A.', 'J. Am. Chem. Soc.', '2022', '10.1021/jacs.2c01814', 'TpBpy', '中'],
    ['Chen, H.', 'J. Am. Chem. Soc.', '2022', '10.1021/jacs.2c00285', 'TpBpy', '中'],
    ['Luan, B.', 'Adv. Mater.', '2024', '10.1002/adma.202412653', 'TpBpy-COF；COF-316', '中'],
    ['Paul, S.', 'J. Am. Chem. Soc.', '2024', '10.1021/jacs.3c11169', 'TpBpy；Ni-TpBpy', '中'],
  ],
  'DAAQ|Tp': [
    ['Zhang, X.', 'Nat. Commun.', '2024', '10.1038/s41467-024-47023-y', '—', '高'],
    ['Guo, J.', 'Angew. Chem. Int. Ed.', '2025', '10.1002/anie.202517694', 'TpAQ-TZ；TpAR-TZ', '中'],
    ['Zhang, Z.', 'Angew. Chem. Int. Ed.', '2026', '10.1002/anie.202524857', 'Tp-DAAQ；Tp-DAA', '中'],
    ['Kou, Y.', 'Angew. Chem. Int. Ed.', '2026', '10.1002/anie.6384515', 'TPAQ-COF；i-TPAQ-COF', '中'],
  ],
  'TAPB|Tp': [
    ['Bag, S.', 'J. Am. Chem. Soc.', '2023', '10.1021/jacs.2c09838', 'COF-film；TpTab', '中'],
    ['Yang, H.', 'Nat. Commun.', '2023', '10.1038/s41467-023-38424-6', '—', '高'],
    ['Sridhar, V.', 'Adv. Mater.', '2023', '10.1002/adma.202301126', 'TpAzo-COF；TABP-PDA-COF', '高'],
    ['Li, X.', 'Nat. Commun.', '2025', '10.1038/s41467-024-55114-z', '—', '低'],
  ],
  'Pa1|TFB': [
    ['Chen, L.', 'Nat. Commun.', '2021', '10.1038/s41467-021-24838-7', '—', '高'],
    ['Zhang, L.', 'Nat. Commun.', '2023', '10.1038/s41467-023-43905-9', '—', '高'],
    ['Zadehnazari, A.', 'Nat. Commun.', '2025', '10.1038/s41467-025-66679-8', 'ATP-COF；ATP', '高'],
    ['Pan, Y.', 'Nat. Commun.', '2025', '10.1038/s41467-025-67569-9', 'TbPa-COF', '中'],
  ],
  'DAA|Tp': [
    ['Hao, Q.', 'Angew. Chem. Int. Ed.', '2021', '10.1002/anie.202100870', 'TPDA-PDA', '中'],
    ['Mei, D.', 'Angew. Chem. Int. Ed.', '2024', '10.1002/anie.202402205', 'TpDa-COF', '中'],
    ['Wang, Y.', 'Angew. Chem. Int. Ed.', '2024', '10.1002/anie.202413071', 'EC-COFs；TPDA-DHBD', '中'],
    ['Xing, Y.', 'Angew. Chem. Int. Ed.', '2026', '10.1002/anie.5704652', 'TPDA-COF；TPDA', '中'],
  ],
  'PDA|Pa1': [
    ['Xu, L.', 'Angew. Chem. Int. Ed.', '2025', '10.1002/anie.202508092', 'TAPA-COF；TAPA', '中'],
    ['Kumar Silori, G.', 'Angew. Chem. Int. Ed.', '2025', '10.1002/anie.202416046', 'TAPA-PDA', '中'],
    ['Kumar Silori, G.', 'Angew. Chem. Int. Ed.', '2025', '10.1002/anie.202423134', 'TAPA-PDA', '中'],
    ['Wen, Z.', 'J. Am. Chem. Soc.', '2026', '10.1021/jacs.6c14242', 'TAPD', '中'],
  ],
  'BTT|Bpy': [
    ['Dai, L.', 'Angew. Chem. Int. Ed.', '2023', '10.1002/anie.202300224', 'BTT-BPy-COF；BTT-BPy-PCOF', '中'],
    ['Che, Q.', 'Angew. Chem. Int. Ed.', '2024', '10.1002/anie.202409926', 'COF-BTT-BPy；COF-BTT', '中'],
    ['Xu, Q.', 'J. Am. Chem. Soc.', '2025', '10.1021/jacs.5c00432', 'Co-Btt-Bpy；Btt-Bpy', '中'],
  ],
  'PDA|PyTA': [
    ['Liu, M.', 'Nat. Commun.', '2022', '10.1038/s41467-022-29050-9', 'PyTTA-TPA', '中'],
    ['Wei, L.', 'J. Am. Chem. Soc.', '2024', '10.1021/jacs.4c11409', '—', '高'],
    ['Hua, C.', 'Nat. Commun.', '2025', '10.1038/s41467-025-67231-4', '—', '高'],
  ],
  'CNBD|Tp': [
    ['Li, C.', 'Nat. Commun.', '2022', '10.1038/s41467-022-30035-x', '—', '高'],
    ['Huang, C.', 'Nat. Commun.', '2026', '10.1038/s41467-026-71258-6', '—', '低'],
  ],
  'TAPT|TFPA': [
    ['Luo, R.', 'Nat. Commun.', '2021', '10.1038/s41467-021-27127-5', '—', '高'],
    ['Wang, J. R.', 'Nat. Commun.', '2024', '10.1038/s41467-024-45457-y', 'COF-Q；TFPA-TPB-COF', '高'],
  ],
  'TAPB|TFB': [
    ['Fu, S.', 'J. Am. Chem. Soc.', '2022', '10.1021/jacs.2c02408', 'TPB-TFB', '高'],
    ['Fonseca, J.', 'J. Am. Chem. Soc.', '2023', '10.1021/jacs.3c06265', '—', '高'],
  ],
  'PyDA|TFPT': [
    ['Zou, L.', 'Angew. Chem. Int. Ed.', '2023', '10.1002/anie.202309820', 'PyTTA-COF；PyTTA', '中'],
    ['Das, G.', 'J. Am. Chem. Soc.', '2026', '10.1021/jacs.6c01527', 'PY-TTA', '中'],
  ],
  'PDA|TAPP': [
    ['Zhen, W.', 'J. Am. Chem. Soc.', '2024', '10.1021/jacs.4c03519', '—', '中'],
    ['Zhou, Z.', 'Nat. Commun.', '2026', '10.1038/s41467-026-71240-2', 'IH-COF', '高'],
  ],
  'DHTA|TAPB': [
    ['Yu, F.', 'Nat. Commun.', '2022', '10.1038/s41467-022-28023-2', '—', '高'],
    ['Zhang, P.', 'Nat. Commun.', '2026', '10.1038/s41467-026-70161-4', '—', '高'],
  ],
  'DATz|Tp': [
    ['Li, C.', 'Angew. Chem. Int. Ed.', '2022', '10.1002/anie.202114707', '—', '高'],
    ['Yu, T. Y.', 'J. Am. Chem. Soc.', '2023', '10.1021/jacs.2c12313', 'TPDT-COF；TPDT', '中'],
  ],
  'PyDA|Tp': [
    ['Aldaqqa, N. M.', 'Angew. Chem. Int. Ed.', '2025', '10.1002/anie.202510345', '—', '高'],
    ['Li, X.', 'Adv. Mater.', '2026', '10.1002/adma.202523654', 'TFPPy-COF；TFPPy', '中'],
  ],
  'DETH|HTPB': [
    ['Chen, Z.', 'Nat. Commun.', '2023', '10.1038/s41467-023-36710-x', 'COF-4', '高'],
  ],
  'TAPB|TFPA': [
    ['Xie, Y.', 'Nat. Commun.', '2022', '10.1038/s41467-022-30663-3', '—', '高'],
  ],
  'CatDA|TAPT': [
    ['Zhang, Q.', 'Nat. Commun.', '2023', '10.1038/s41467-023-36779-4', 'Co-COF', '高'],
  ],
  'DETH|DHTA': [
    ['Mishra, B.', 'Adv. Mater.', '2025', '10.1002/adma.202413118', '—', '低'],
  ],
  'Bpy|DMTA': [
    ['Kong, X.', 'J. Am. Chem. Soc.', '2024', '10.1021/jacs.3c10691', '—', '高'],
  ],
  'BD|Tp': [
    ['Wang, X.', 'Nat. Commun.', '2022', '10.1038/s41467-022-28643-8', '—', '高'],
  ],
  'DHTA|TAM': [
    ['Zhou, Z.', 'Nat. Chem.', '2023', '10.1038/s41557-023-01181-6', 'COF-366', '高'],
  ],
  'Acr|HTPB': [
    ['Traxler, M.', 'Angew. Chem. Int. Ed.', '2022', '10.1002/anie.202117738', '—', '高'],
  ],
  'TFB|TPE': [
    ['Blätte, D.', 'J. Am. Chem. Soc.', '2024', '10.1021/jacs.3c14833', '—', '低'],
  ],
  'Pa1|TFPPy': [
    ['Auras, F.', 'Nat. Chem.', '2024', '10.1038/s41557-024-01527-8', '—', '高'],
  ],
  'BpyDA|PyDA': [
    ['Yang, X.', 'Nat. Commun.', '2024', '10.1038/s41467-024-46291-y', 'PY-BPY-COF；im-PY-BPY-COF', '中'],
  ],
  'BD|TFB': [
    ['Peng, L.', 'Nat. Commun.', '2021', '10.1038/s41467-021-24842-x', '—', '低'],
  ],
  'Mp|Tp': [
    ['Chen, Z.', 'Nat. Commun.', '2025', '10.1038/s41467-025-62371-z', '—', '高'],
  ],
  'FloDA|Tp': [
    ['Shen, R.', 'Nat. Commun.', '2025', '10.1038/s41467-025-57662-4', 'FOO；FOOCOF-PDIU', '高'],
  ],
  'DAAQ|TFPB': [
    ['Marrett, J. M.', 'Adv. Mater.', '2025', '10.1002/adma.202418707', '—', '低'],
  ],
  'PyTA|TFPB': [
    ['Zhu, D.', 'Nat. Commun.', '2023', '10.1038/s41467-023-38538-x', '—', '高'],
  ],
  'BTD|TT': [
    ['Li, C.', 'Angew. Chem. Int. Ed.', '2021', '10.1002/anie.202112924', 'COF-TT-TVT；COF-TT-BT', '中'],
  ],
  'DHTA|Pa1': [
    ['Sun, C.', 'Angew. Chem. Int. Ed.', '2023', '10.1002/anie.202217103', 'DHTA-Pa', '中'],
  ],
  'TAM|TFPB4': [
    ['Xie, Y.', 'Nat. Commun.', '2024', '10.1038/s41467-024-47377-3', 'COF-H；TPP-COF', '高'],
  ],
  'PyTA|Tp': [
    ['Du, X.', 'Nat. Commun.', '2025', '10.1038/s41467-025-58337-w', '—', '高'],
  ],
  'PDA|PyDA': [
    ['Deng, M.', 'J. Am. Chem. Soc.', '2025', '10.1021/jacs.4c15825', 'Py-BDA-COF；Py-BDA', '中'],
  ],
  'TAPB|TFPB': [
    ['Li, N.', 'Nat. Commun.', '2025', '10.1038/s41467-025-56307-w', '—', '高'],
  ],
  'BpyDA|TAPB': [
    ['Liu, Z.', 'J. Am. Chem. Soc.', '2025', '10.1021/jacs.5c09729', '—', '高'],
  ],
  'BTT|DAAQ': [
    ['Lin, B.', 'Adv. Mater.', '2026', '10.1002/adma.202520022', 'BTT-AQ；BTT-FO', '中'],
  ],
  'BTT|DETH': [
    ['Yang, J.', 'J. Am. Chem. Soc.', '2026', '10.1021/jacs.5c21545', '—', '中'],
  ],
  'DMTA|TAPT': [
    ['Lu, Z.', 'Angew. Chem. Int. Ed.', '2022', '10.1002/anie.202208898', 'PET-RCMP；TAT-DMTA-COF', '中'],
  ],
  'BTD|Tp': [
    ['Alberca, S.', 'J. Am. Chem. Soc.', '2025', '10.1021/jacs.5c12697', 'Tp-BT', '高'],
  ],
  'Pd|TFB': [
    ['Zhang, R.', 'Angew. Chem. Int. Ed.', '2025', '10.1002/anie.202511163', 'TFB-AD；TFB-PD', '中'],
  ],
  'TPE|Tp': [
    ['Liu, X.', 'Angew. Chem. Int. Ed.', '2026', '10.1002/anie.202520736', 'ETTA-TP', '中'],
  ],
  'PhPhen|TFPT': [
    ['Guo, J.', 'Nat. Commun.', '2025', '10.1038/s41467-025-59368-z', '—', '高'],
  ],
  'DABDT|TFB': [
    ['Liao, Y.', 'Nat. Commun.', '2026', '10.1038/s41467-025-68171-9', '—', '高'],
  ],
  'EDA|TFB': [
    ['Tran, L. D.', 'J. Am. Chem. Soc.', '2025', '10.1021/jacs.5c03079', '—', '高'],
  ],
  'AZO|Tp': [
    ['Bag, S.', 'Adv. Mater.', '2026', '10.1002/adma.202521292', 'TpAzo', '中'],
  ],
  'BTD|BpyDA': [
    ['Qin, L.', 'Adv. Mater.', '2026', '10.1002/adma.73490', 'BT-Bpy-COF；BT-Bpy', '中'],
  ],
  'BpyDA|TAPP': [
    ['Wang, S.', 'Angew. Chem. Int. Ed.', '2026', '10.1002/anie.5791449', 'TAPP-Bpy-COF；TAPP-Bpy', '中'],
  ],
  'PyDA|TTF': [
    ['Singh, A.', 'Angew. Chem. Int. Ed.', '2026', '10.1002/anie.202522720', 'PyTTF-COF；PyTTF', '中'],
  ],
  'PhPhen|TFB': [
    ['Qu, Y.', 'Nat. Commun.', '2026', '10.1038/s41467-026-74803-5', 'DpTb-COF', '中'],
  ],
  'PDA|TPE': [
    ['Zheng, Y.', 'Nat. Commun.', '2026', '10.1038/s41467-026-73712-x', '—', '高'],
  ],
  'BTT|TAPT': [
    ['Nan, Q.', 'Angew. Chem. Int. Ed.', '2026', '10.1002/anie.8141705', 'BTPC；BTT-TAT', '中'],
  ],
  'Bpy|TFPPy': [
    ['Xiao, C.', 'Nat. Commun.', '2026', '10.1038/s41467-026-76345-2', '—', '高'],
  ],
  'TAPT|TFPT': [
    ['Das, P.', 'J. Am. Chem. Soc.', '2024', '10.1021/jacs.4c02551', 'MCR-COFs；MCR', '高'],
  ],
  'DMTA|TAM': [
    ['Wei, L.', 'Nat. Commun.', '2024', '10.1038/s41467-024-46849-w', 'COF-305', '高'],
  ],
  'DFP|TAPB': [
    ['—', 'Spectrochim. Acta A', '2024', '10.1016/j.saa.2024.124884', 'TAPB-DFP COF', '高'],
  ],
  'HHTP|TFPN': [
    ['Guan, X.', 'Nat. Chem.', '2019', '10.1038/s41557-019-0238-5', 'JUC-505', '高'],
  ],
  'BPAN|TFPPy': [
    ['Cheng, Y.-Z.', 'J. Am. Chem. Soc.', '2024', '10.1021/jacs.4c01836', 'sp²c-COF-2 / HC-COF-4', '高'],
  ],
  'PDA|TAA': [
    ['Wang, C.', 'Chem. Eur. J.', '2018', '10.1002/chem.201705405', 'COF-DL229', '高'],
  ],
  'DETH|DTFP': [
    ['Chen, Z.', 'Nat. Commun.', '2023', '10.1038/s41467-023-36710-x', 'DTFP-DETH（2-OH 梯度系列）', '高'],
  ],
  'DETH|Tp': [
    ['Chen, Z.', 'Nat. Commun.', '2023', '10.1038/s41467-023-36710-x', 'Tp-DETH（3-OH 梯度对照）', '高'],
  ],
  'DBTB|DETH': [
    ['Li, X.-T.', 'Nat. Commun.', '2024', '10.1038/s41467-024-52788-3', 'DBTB-DETH-COF（超声 1 h 光致变色）', '高'],
  ],
  'DABTz|Tp': [
    ['Wang, L.', 'Angew. Chem. Int. Ed.', '2025', '10.1002/anie.202518097', 'TpBa COF（AIRT 限制扭转）', '高'],
  ],
  'BTPA|DBTH': [
    ['Xie, Y.', 'Nat. Commun.', '2024', '10.1038/s41467-024-46942-0', 'BTPA-DBTH（ACOF-1 吡啶-腙键）', '高'],
  ],
  'CHDA|TFPE': [
    ['Yang, M.', 'J. Am. Chem. Soc.', '2023', '10.1021/jacs.3c03614', 'TPE-CHDA 饱和阻断共轭 COF（57% PLQY）', '高'],
  ],
};

/* ==========================================================================
   配体 · 稀土敏化剂（antenna ligand）
   用途：Ln³⁺（Eu/Tb/Sm/Dy…）自身的 f–f 跃迁是宇称禁阻的，摩尔吸光系数
   通常 < 10 L·mol⁻¹·cm⁻¹，直接激发几乎不发光。要让稀土发光的物质"能测"，
   必须挂一个有共轭发色团的有机配体：配体吸光 → 系间窜越到三重态 → 把能量
   传给 Ln 的共振能级。这就是天线效应（antenna effect）。

   本表只收「敏化配体」这一层，不重复单体库里的构筑单元；两者有交集
   （如 2,6-吡啶二甲醛既是单体也是天线前体），在 lig.mono 字段互指。
   ========================================================================== */

/* 稀土离子共振能级（cm⁻¹，取文献常用值；不同晶场下 ±100 属正常） */
const LN_LEVELS = {
  Eu: { ion:'Eu³⁺', term:'⁵D₀',    e:17267, em:615,  cn:'铕', color:'#f87171' },
  Tb: { ion:'Tb³⁺', term:'⁵D₄',    e:20394, em:545,  cn:'铽', color:'#34d399' },
  Sm: { ion:'Sm³⁺', term:'⁴G₅/₂',  e:17825, em:598,  cn:'钐', color:'#fb923c' },
  Dy: { ion:'Dy³⁺', term:'⁴F₉/₂',  e:21000, em:573,  cn:'镝', color:'#a78bfa' },
  Nd: { ion:'Nd³⁺', term:'⁴F₃/₂',  e:11300, em:1064, cn:'钕', color:'#60a5fa' },
  Yb: { ion:'Yb³⁺', term:'²F₅/₂',  e:10200, em:980,  cn:'镱', color:'#fbbf24' },
};

/* 能隙判据：ΔE = T₁(配体) − E(Ln)，单位 cm⁻¹
   太小 → 热回传，配体自己先衰变；太大 → 传能速率掉下来。
   注意这是经验规则，2,6-PDA 这类存在 LMCT 通道的体系会"违规"却仍然高效。 */
const ANTENNA = {
  win:  [1000, 5500],   /* 可发生传能 */
  best: [2000, 4000],   /* 传能最有效 */
  src:  'Reinhoudt / Bünzli 经验规则（综述常用口径）',
  note: 'ΔE < 1000 cm⁻¹ 会热回传；> 5500 cm⁻¹ 传能速率过低。判据只看三重态，'
      + '不含 LMCT、直接布居 ⁵D₁/⁵D₂ 等旁路，所以会有"算出来不行、实测很亮"的例外。',
};

const LIG_CLASSES = {
  pda: { label:'吡啶羧酸',  short:'Py–CO₂H',  desc:'N 与羧基同环，能形成 N–O 螯合；异构体差异极大，是 Ln 敏化的主力骨架' },
  bza: { label:'芳羧酸',    short:'Ar–CO₂H',  desc:'苯/联苯/萘多羧酸，硬碱配位稳、热稳定好；天线效率随共轭长度变化' },
  nhet:{ label:'N-杂环',    short:'N,N',      desc:'菲咯啉、联吡啶类，多作辅助配体：协同敏化 + 挤掉配位水' },
  dik: { label:'β-二酮',    short:'O,O',      desc:'烯醇式双齿 O,O 螯合，吸光强、三重态可调；最经典的小分子敏化剂' },
  mac: { label:'大环/卟啉', short:'macro',    desc:'卟啉、酞菁，Soret 带强吸收；可同时敏化 Ln 与做光敏/催化' },
  oxy: { label:'酚/磺基芳酸', short:'O,O',    desc:'水杨酸、磺基水杨酸，螯合稳、水溶性好，常做三元配合物的第二配体' },
};

const LIGANDS = [
  /* ---------------- 吡啶羧酸：六个异构体，用户最关心的对比 ---------------- */
  {
    id:'PDA26', abbr:'2,6-PDA', iso:'2,6', cls:'pda',
    cn:'吡啶-2,6-二甲酸（二皮考啉酸）', en:'pyridine-2,6-dicarboxylic acid (dipicolinic acid, H₂dipic)',
    formula:'C₇H₅NO₄', cas:'499-83-2', smiles:'OC(=O)c1cccc(n1)C(O)=O',
    donors:'O,N,O', dent:'三齿', role:'骨架内置 / 辅助配体',
    t1:26330, t1note:'由文献 ΔE(Tb)=5 935 cm⁻¹ 反推（Tb ⁵D₄ = 20 394），非直接测得',
    sens:{ Eu:'强', Tb:'中', Sm:'中', Dy:'—' },
    ev:'[Eu(dipic)₃]³⁻ 溶液 Φ = 61%，曾被提议作量子产率二级标准；[Eu₂(DPA)₃]ₙ 固相 Φ 达 55%，寿命 1.9–2.2 ms；加 phen 后寿命升至 3.23 ms',
    why:'刚性 120° 夹角把两个羧基和吡啶 N 摆成一个"钳子"，三齿咬住 Ln 后配位球基本饱和，水分子挤不进来——这既避免了 O–H 的多声子淬灭，又让三个配体把金属完全包住。'
      + '它的 ΔE(Eu) 算出来约 9 000 cm⁻¹，按能隙规则属于"传能不足"，但实测很亮，说明这个体系还走了 LMCT 或直接布居 ⁵D₁/⁵D₂ 的旁路。',
    caveat:'六个异构体里唯一能三齿配位的，别用"都是吡啶二羧酸"替换。',
    mono:'DFP', monos:['DFP','PDH26','DAPy26'], tags:['三齿','标准敏化剂','可作主体骨架'],
    refs:[
      { t:'Pyridine-2,6-dicarboxylic acid for sensitization of europium(III) luminescence with very long lifetimes', j:'RSC Adv. 2015, 5, 85184', doi:'10.1039/C5RA08393A' },
      { t:'Luminescence properties of isomeric and tautomeric lanthanide pyridinedicarboxylates', j:'J. Alloys Compd. 2004, 380, 279', doi:'10.1016/j.jallcom.2004.03.049' },
    ],
  },
  {
    id:'PDA25', abbr:'2,5-PDA', iso:'2,5', cls:'pda',
    cn:'吡啶-2,5-二甲酸（异犬尿喹啉酸）', en:'pyridine-2,5-dicarboxylic acid (isocinchomeronic acid)',
    formula:'C₇H₅NO₄', cas:'100-26-5', smiles:'OC(=O)c1ccc(nc1)C(O)=O',
    donors:'N,O', dent:'双齿（N–O）', role:'骨架内置',
    t1:24390, t1note:'文献值 24 390 cm⁻¹（2,5-PDC 体系 77 K 磷光起始 410 nm；因质子化与晶格差异文献报道区间约 18 870–24 390 cm⁻¹）',
    sens:{ Eu:'中', Tb:'弱', Sm:'—', Dy:'—' },
    ev:'Eu³⁺ 均配物 Φ ≈ 21%（约为 2,6-PDA 的 1/2.6）；Stark 分裂与 2,6-PDA 明显不同，可作光谱指纹',
    why:'N 与 2-位羧基成五元螯合环，但 5-位羧基朝向环外、通常不参与配位（"闲置羧基"）。'
      + '结果是配位数填不满，水分子留在内界，量子产率被 O–H 淬灭拉低。它的价值在"闲置羧基"——可以当悬挂位点接别的功能基。',
    caveat:'XRD 里看到 5-位羧基没配位是正常的，不是结构解错了。',
    monos:['PyDA'], tags:['双齿','闲置羧基可后修饰'],
    refs:[
      { t:'Luminescence properties of isomeric and tautomeric lanthanide pyridinedicarboxylates', j:'J. Alloys Compd. 2004, 380, 279', doi:'10.1016/j.jallcom.2004.03.049' },
      { t:'Novel bimetallic lanthanide metal–organic frameworks (Ln-MOFs) for colour-tuning through energy-transfer between visible and near-infrared emitting Ln³⁺ ions', j:'J. Mater. Chem. C 2019, 7, 2751', doi:'10.1039/c8tc06445h' },
    ],
  },
  {
    id:'PDA23', abbr:'2,3-PDA', iso:'2,3', cls:'pda',
    cn:'吡啶-2,3-二甲酸（喹啉酸）', en:'pyridine-2,3-dicarboxylic acid (quinolinic acid)',
    formula:'C₇H₅NO₄', cas:'89-00-9', smiles:'OC(=O)c1cccnc1C(O)=O',
    donors:'N,O', dent:'双齿（N–O）', role:'骨架内置',
    t1:null, t1note:'未见报道',
    sens:{ Eu:'中', Tb:'—', Sm:'—', Dy:'—' },
    ev:'水相中 Eu³⁺ 发光较水合离子增强约三个数量级；ML₁–ML₃ 逐级络合，log K 可测',
    why:'两个羧基相邻，但真正咬住 Eu 的是吡啶 N 加 2-位羧基的 O，3-位羧基朝外。'
      + '邻位羧基之间的分子内氢键会让它更容易形成两性离子，进而影响溶解度与配位模式——这是它和 2,5 的实际差别。',
    caveat:'对光敏感，盐类久置会由白转浅蓝，称样时避光。',
    tags:['双齿','光敏需避光','生物配体背景'],
    refs:[
      { t:'A combined spectroscopic and theoretical study on coordination modes of 2,3- and 3,4-pyridine dicarboxylates with Eu(III)', j:'J. Mol. Liq. 2023', doi:'10.1016/j.molliq.2023.123491' },
      { t:'Two dimensional porous 3d–4f heterometallic coordination polymers constructed by pyridine-2,3-dicarboxylic acid', j:'CrystEngComm 2015, 17, 3852', doi:'10.1039/C5CE00009B' },
    ],
  },
  {
    id:'PDA24', abbr:'2,4-PDA', iso:'2,4', cls:'pda',
    cn:'吡啶-2,4-二甲酸（卢剔啶酸）', en:'pyridine-2,4-dicarboxylic acid (lutidinic acid)',
    formula:'C₇H₅NO₄', cas:'499-80-9', smiles:'OC(=O)c1ccnc(c1)C(O)=O',
    donors:'N,O', dent:'双齿（N–O）', role:'骨架内置',
    t1:null, t1note:'未见报道',
    sens:{ Eu:'中', Tb:'—', Sm:'—', Dy:'—' },
    ev:'文献偏少；已有 Ln₂(PDA)₃·nH₂O 盐的合成与光谱报道',
    why:'2-位羧基与 N 成螯合环，4-位羧基与 N 处于对位、指向相反，适合做桥联把配合物连成链或层。'
      + '敏化能力介于 2,6 与 2,5 之间，公开定量数据最少的一条。',
    caveat:'这是六个异构体里文献最少的一个，做课题前先自己测 T₁ 更稳妥。',
    tags:['双齿','易桥联成链'],
    refs:[
      { t:'Luminescence properties of isomeric and tautomeric lanthanide pyridinedicarboxylates', j:'J. Alloys Compd. 2004, 380, 279', doi:'10.1016/j.jallcom.2004.03.049' },
      { t:'Porous Lanthanide Metal–Organic Frameworks Using Pyridine-2,4-dicarboxylic Acid as a Linker', j:'Inorg. Chem. 2021, 60, 17810', doi:'10.1021/acs.inorgchem.1c02431' },
    ],
  },
  {
    id:'PDA34', abbr:'3,4-PDA', iso:'3,4', cls:'pda',
    cn:'吡啶-3,4-二甲酸（犬尿喹啉酸）', en:'pyridine-3,4-dicarboxylic acid (cinchomeronic acid)',
    formula:'C₇H₅NO₄', cas:'490-11-9', smiles:'OC(=O)c1ccncc1C(O)=O',
    donors:'O,O', dent:'双齿（O,O）', role:'骨架内置',
    t1:null, t1note:'未见报道',
    sens:{ Eu:'中', Tb:'—', Sm:'—', Dy:'—' },
    ev:'Eu 配合物发光较水合离子增强约三个数量级；配位被证实是 O,O 双齿，不是 N–O',
    why:'两个羧基处在 3、4 位，N 与最近羧基隔得太远，无法成五元螯合环。'
      + '于是它只靠两个羧基的 O 咬合——少了 N 这个软给体，配位强度和对 Ln 的极化能力都比 N–O 型弱一档。',
    caveat:'别默认"吡啶二羧酸都会用 N 配位"，这个异构体是 O,O 型。',
    tags:['O,O 双齿','无 N 参与配位'],
    refs:[
      { t:'A combined spectroscopic and theoretical study on coordination modes of 2,3- and 3,4-pyridine dicarboxylates with Eu(III)', j:'J. Mol. Liq. 2023', doi:'10.1016/j.molliq.2023.123491' },
    ],
  },
  {
    id:'PDA35', abbr:'3,5-PDA', iso:'3,5', cls:'pda',
    cn:'吡啶-3,5-二甲酸（二烟酸）', en:'pyridine-3,5-dicarboxylic acid (dinicotinic acid)',
    formula:'C₇H₅NO₄', cas:'499-81-0', smiles:'OC(=O)c1cncc(c1)C(O)=O',
    donors:'O / N', dent:'单齿或桥联', role:'骨架内置（成网优先）',
    t1:23809, t1note:'文献值 23 809 cm⁻¹（Gd-3,5-PDC 低温磷光 420 nm；虽能级在窗内，但桥联配位易留水，实测敏化仍偏弱）',
    sens:{ Eu:'弱', Tb:'弱', Sm:'—', Dy:'—' },
    ev:'主要作为 3D 开放骨架的刚性节点；[Ni(3,5-PDA)(H₂O)] 等配位聚合物报道多，敏化数据少',
    why:'N 在 3,5 位、两个羧基对称分列两侧，三者互不构成螯合环。它的强项是"刚性 + 对称"，'
      + '适合搭三维孔道；当敏化剂用则要靠另一条配体补位，单独用亮度上不去。',
    caveat:'选它是为了骨架几何，不是为了天线效率——这两个目标在这个分子上是矛盾的。',
    monos:['Pd'], tags:['刚性对称','3D 骨架','敏化弱'],
    refs:[
      { t:'Luminescence properties of isomeric and tautomeric lanthanide pyridinedicarboxylates', j:'J. Alloys Compd. 2004, 380, 279', doi:'10.1016/j.jallcom.2004.03.049' },
      { t:'Multifunctional Luminescent Material Eu(III) and Tb(III) Complexes with Pyridine-3,5-Dicarboxylic Acid Linker', j:'Inorg. Chem. 2019, 58, 3780', doi:'10.1021/acs.inorgchem.8b03319' },
    ],
  },

  /* ---------------- 其余吡啶羧酸 ---------------- */
  {
    id:'PYTA', abbr:'H₃PTC', iso:'2,4,6', cls:'pda',
    cn:'吡啶-2,4,6-三甲酸', en:'pyridine-2,4,6-tricarboxylic acid',
    formula:'C₈H₅NO₆', cas:'536-20-9', smiles:'OC(=O)c1cc(C(O)=O)nc(c1)C(O)=O',
    donors:'O,N,O', dent:'三齿（+ 悬挂羧基）', role:'骨架内置',
    t1:null, t1note:'未见同口径报道',
    sens:{ Eu:'中', Tb:'中', Sm:'—', Dy:'—' },
    ev:'常作为 Ln 配位聚合物的三连接节点；第四个羧基提供后修饰位点',
    why:'把 2,6-PDA 的三齿口袋保留下来，再在 4-位挂一个羧基——等于"能敏化 + 能接东西"二合一。'
      + '代价是 4-位羧基也参与配位时会打乱三齿构型，实际结构要按 XRD 定。',
    monos:['TFPy','TAPPy','DCTMP','BTPA','TpyCHO'], tags:['三齿 + 悬挂位点','可后修饰'],
    refs:[
      { t:'Coordination polymers with pyridine-2,4,6-tricarboxylic acid and alkaline-earth/lanthanide ions', j:'Dalton Trans. 2009, 1644', doi:'10.1039/b814066a' },
    ],
  },
  {
    id:'BPYDC', abbr:'H₂bpydc', iso:'—', cls:'pda',
    cn:"2,2'-联吡啶-5,5'-二甲酸", en:"2,2'-bipyridine-5,5'-dicarboxylic acid",
    formula:'C₁₂H₈N₂O₄', cas:'1802-30-8', smiles:'OC(=O)c1ccc(nc1)c2ccc(nc2)C(O)=O',
    donors:'N,N（+ 两个羧基）', dent:'双齿 N,N / 桥联', role:'骨架内置',
    t1:22624, t1note:'文献值 22 624 cm⁻¹（UiO-67-bpydc/Gd³⁺ 77 K 低温磷光测得；对 Tb³⁺ ΔE ≈ 2 230 cm⁻¹ 落入最佳传能窗）',
    sens:{ Eu:'中', Tb:'中', Sm:'—', Dy:'—' },
    ev:'MOF/COF 里最常用的"既能成网、又能配金属"的双功能连接体；联吡啶位点还常用来接 Ru/Ir 光敏剂',
    why:'两个吡啶各自咬一个金属：一边做骨架节点，一边留 N,N 给 Ln 或过渡金属。'
      + '共轭从两个环贯通，吸光范围比单吡啶红移，是"框架本身就是天线"的典型。',
    monos:['Bpy','BpyDA','BpyDH'], tags:['双功能','可接光敏剂','共轭长'],
    refs:[
      { t:'Postsynthetic lanthanide functionalization of nanosized metal–organic frameworks for highly sensitive ratiometric luminescent thermometry', j:'Chem. Commun. 2014, 50, 15235', doi:'10.1039/c4cc07038k' },
    ],
  },
  {
    id:'PIC', abbr:'Hpic', iso:'2', cls:'pda',
    cn:'吡啶-2-甲酸（皮考啉酸）', en:'pyridine-2-carboxylic acid (picolinic acid)',
    formula:'C₆H₅NO₂', cas:'98-98-6', smiles:'OC(=O)c1ccccn1',
    donors:'N,O', dent:'双齿（N–O）', role:'辅助配体',
    t1:25773, t1note:'文献值约 25 773 cm⁻¹（Gd³⁺-皮考啉酸配合物低温磷光；因配位与取代基差异约在 25 000–26 000 cm⁻¹ 浮动）',
    sens:{ Eu:'中', Tb:'—', Sm:'—', Dy:'—' },
    ev:'对 Eu³⁺ 传能效率高，常与 β-二酮组成三元配合物',
    why:'最小的 N–O 螯合单元，五元环张力合适。单羧酸撑不起骨架，但用来补配位数、替换水分子很称职。',
    tags:['最小 N–O 螯合','补配位'],
    refs:[
      { t:'Correlation between the lowest triplet state energy level of the ligand and lanthanide(III) luminescence quantum yield', j:'J. Lumin. 1997, 75, 149', doi:'10.1016/S0022-2313(97)00113-0' },
      { t:'6-Phosphoryl Picolinic Acids as Europium and Terbium Sensitizers', j:'Inorg. Chem. 2011, 50, 10082', doi:'10.1021/ic200983y' },
    ],
  },
  {
    id:'NIC', abbr:'Hnic', iso:'3', cls:'pda',
    cn:'吡啶-3-甲酸（烟酸）', en:'nicotinic acid (pyridine-3-carboxylic acid)',
    formula:'C₆H₅NO₂', cas:'59-67-6', smiles:'OC(=O)c1cccnc1',
    donors:'O（单齿）', dent:'单齿', role:'辅助配体',
    t1:23923, t1note:'文献值 23 923 cm⁻¹（Gd-烟酸配合物 77 K 磷光起始 418 nm；虽能级足够高，但单齿配位易留水导致实测偏弱）',
    sens:{ Eu:'弱', Tb:'—', Sm:'—', Dy:'—' },
    ev:'羧基与 N 处间位，不能螯合；只靠羧基 O 单齿配位',
    why:'常被误当成"和皮考啉酸差不多"。实际少了螯合环，配位弱、易被水取代，敏化贡献有限。',
    caveat:'做对照实验可以，别当主力敏化剂。',
    tags:['单齿','易被水取代'],
    refs:[
      { t:'Ligand-Dependent Ultrasonic-Assistant Self-Assemblies and Photophysical Properties of Lanthanide Nicotinic/Isonicotinic Complexes', j:'Inorg. Chem. 2009, 48, 3800', doi:'10.1021/ic9000279' },
    ],
  },

  /* ---------------- 芳羧酸 ---------------- */
  {
    id:'BTC', abbr:'H₃BTC', iso:'1,3,5', cls:'bza',
    cn:'均苯三甲酸', en:'benzene-1,3,5-tricarboxylic acid (trimesic acid)',
    formula:'C₉H₆O₆', cas:'554-95-0', smiles:'OC(=O)c1cc(cc(c1)C(O)=O)C(O)=O',
    donors:'O,O', dent:'双齿（羧基螯合）/ 桥联', role:'骨架内置',
    t1:24876, t1note:'文献值：¹S₁ = 32 465 cm⁻¹，³T₁ = 24 876 cm⁻¹（能隙 7 589 cm⁻¹）',
    sens:{ Eu:'中', Tb:'强', Sm:'中', Dy:'中' },
    ev:'ΔE(Tb) ≈ 4 480 cm⁻¹ 落在最佳窗口；Eu₀.₁Tb₀.₉BTC 是比率型 DPA 传感的经典体系',
    why:'三重态位置对 Tb 几乎是量身定做，对 Eu 偏"传能不足"——所以纯 Eu-BTC 常要 Tb 做桥（Tb→Eu 能量接力）。'
      + '这也是为什么很多 Ln-MOF 文献里 Eu/Tb 混掺比纯相更亮。',
    caveat:'ΔE(Eu) ≈ 7 600 cm⁻¹ 偏大，纯 Eu 体系亮度往往不如纯 Tb。',
    monos:['TFB','BTH','Tp','HTPB','DTFP'], tags:['三重态 24 876','Tb 优选','混掺更亮'],
    refs:[
      { t:'Ratiometric photoluminescent sensing of 2,6-pyridinedicarboxylic acid using bimetallic MOF nanorods', j:'RSC Adv. 2025', doi:'10.1039/d5ra05531b' },
    ],
  },
  {
    id:'BDC', abbr:'H₂BDC', iso:'1,4', cls:'bza',
    cn:'对苯二甲酸', en:'benzene-1,4-dicarboxylic acid (terephthalic acid)',
    formula:'C₈H₆O₄', cas:'100-21-0', smiles:'OC(=O)c1ccc(cc1)C(O)=O',
    donors:'O,O', dent:'桥联', role:'骨架内置',
    t1:23530, t1note:'文献值 23 530 cm⁻¹（Gd-对苯二甲酸配位聚合物 77 K 磷光 ~425 nm；不同框架报道区间 23 530–26 385 cm⁻¹，按保守低值口径取 23 530）',
    sens:{ Eu:'弱', Tb:'中', Sm:'—', Dy:'—' },
    ev:'Eu-BDC / Tb-BDC 是 Ln-MOF 的"教材体系"，但单独用时量子产率普遍偏低',
    why:'共轭只有一层苯环，吸收边约 310 nm，吸光能力有限；更关键的是羧基桥联让 Ln 周围常留水，'
      + 'O–H 淬灭吃掉大部分能量。要提亮通常得加 phen 或 β-二酮做第二配体。',
    caveat:'"能做出 Ln-MOF"不等于"能敏化"，这个分子是典型例子。',
    monos:['PDA','DHTA','Pa1','Pa2COOH','DHTP','TDH'], tags:['基础连接体','需第二配体'],
    refs:[
      { t:'Color and Brightness Tuning in Heteronuclear Lanthanide Terephthalate Coordination Polymers', j:'Eur. J. Inorg. Chem. 2013, 3464', doi:'10.1002/ejic.201300381' },
      { t:'Fluorescent Eu³⁺/Tb³⁺ Metal–Organic Frameworks for Ratiometric Temperature Sensing Regulated by Ligand Energy', j:'Inorg. Chem. 2022, 61, 14322', doi:'10.1021/acs.inorgchem.2c02025' },
    ],
  },
  {
    id:'BPDC', abbr:'H₂BPDC', iso:'4,4′', cls:'bza',
    cn:"联苯-4,4'-二甲酸", en:"biphenyl-4,4'-dicarboxylic acid",
    formula:'C₁₄H₁₀O₄', cas:'787-70-2', smiles:'OC(=O)c1ccc(cc1)c2ccc(cc2)C(O)=O',
    donors:'O,O', dent:'桥联', role:'骨架内置',
    t1:23310, t1note:'文献值 23 310 cm⁻¹（Gd-BPDC MOF 77 K 磷光测得；随联苯扭转角不同，报道范围约 20 410–24 390 cm⁻¹）',
    sens:{ Eu:'中', Tb:'中', Sm:'—', Dy:'—' },
    ev:'共轭延长后吸收红移，是增大孔径与提高吸光截面的常用折中',
    why:'两个苯环靠单键相连，扭转角决定共轭程度——也就是三重态位置。这个"可调"既是优点也是不确定源。',
    monos:['BPDA','BD','BPAN','BD2COOH','BPDH'], tags:['共轭可调','大孔'],
    refs:[
      { t:'Fluorescent Eu³⁺/Tb³⁺ Metal–Organic Frameworks for Ratiometric Temperature Sensing Regulated by Ligand Energy', j:'Inorg. Chem. 2022, 61, 14322', doi:'10.1021/acs.inorgchem.2c02025' },
    ],
  },
  {
    id:'BTEC', abbr:'H₄BTEC', iso:'1,2,4,5', cls:'bza',
    cn:'1,2,4,5-苯四甲酸（均苯四甲酸）', en:'benzene-1,2,4,5-tetracarboxylic acid (pyromellitic acid)',
    formula:'C₁₀H₆O₈', cas:'89-05-4', smiles:'OC(=O)c1cc(C(O)=O)c(cc1C(O)=O)C(O)=O',
    donors:'O,O', dent:'多齿桥联', role:'骨架内置',
    t1:24272, t1note:'文献值 24 272 cm⁻¹（Gd-均苯四甲酸 MOF 77 K 磷光测得；对 Tb³⁺ ΔE ≈ 3 878 cm⁻¹ 落在最佳传能窗口）',
    sens:{ Eu:'中', Tb:'中', Sm:'—', Dy:'—' },
    ev:'四羧酸易形成致密 Ln 配位网络，常用作稳定化基体',
    why:'四个羧基把 Ln 包得很紧，水分子少、稳定性好；但孔道小、客体进出受限，作传感时响应偏慢。',
    monos:['PMDA','BTCA'], tags:['四羧酸','高稳定','孔小'],
    refs:[
      { t:'A new highly sensitive cryogenic luminescent MOF thermometer built with pyromellitic acid', j:'J. Mater. Chem. C 2023, 11, 10951', doi:'10.1039/d3tc02125d' },
    ],
  },
  {
    id:'NDC', abbr:'H₂NDC', iso:'2,6', cls:'bza',
    cn:'2,6-萘二甲酸', en:'naphthalene-2,6-dicarboxylic acid',
    formula:'C₁₂H₈O₄', cas:'1141-38-4', smiles:'OC(=O)c1ccc2cc(ccc2c1)C(O)=O',
    donors:'O,O', dent:'桥联', role:'骨架内置',
    t1:18868, t1note:'文献值 18 868 cm⁻¹（2,6-NDC Ln-MOF 77 K 磷光 531 nm，S₁ = 27 027 cm⁻¹；低于 Tb³⁺ ⁵D₄，解释了其偏爱 Eu³⁺ 及热激活传能行为）',
    sens:{ Eu:'中', Tb:'中', Sm:'—', Dy:'—' },
    ev:'萘环吸收强、三重态偏低，常用来"往下压"以匹配红光/近红外 Ln',
    why:'十π 电子体系，吸收截面明显大于苯环，适合做薄层或低负载体系；'
      + '但三重态压低后对 Tb 可能不够高，选 Eu/Sm 更合适。',
    tags:['吸光强','适合 Eu/Sm'],
    refs:[
      { t:'Mixed-Metal and Mixed-Ligand Lanthanide Metal–Organic Frameworks Based on 2,6-Naphthalenedicarboxylate: Thermally Activated Sensitization and White-Light Emission', j:'Inorg. Chem. 2022, 61, 11959', doi:'10.1021/acs.inorgchem.2c01703' },
    ],
  },
  {
    id:'BTB', abbr:'H₃BTB', iso:'1,3,5', cls:'bza',
    cn:'1,3,5-三(4-羧基苯基)苯', en:'1,3,5-tris(4-carboxyphenyl)benzene',
    formula:'C₂₇H₁₈O₆', cas:'50446-44-1', smiles:'OC(=O)c1ccc(cc1)c2cc(cc(c2)c3ccc(cc3)C(O)=O)c4ccc(cc4)C(O)=O',
    donors:'O,O', dent:'桥联', role:'骨架内置',
    t1:null, t1note:'随外围苯环扭转角变化，Gd-BTB 体系报道多落在 22 000–25 000 cm⁻¹，未定单值',
    sens:{ Eu:'中', Tb:'中', Sm:'—', Dy:'—' },
    ev:'大三角节点，常搭 meso 孔 Ln-MOF；敏化依赖外圈苯环的共轭',
    why:'把苯环拉长到三臂末端，孔径上去了，但发色团与 Ln 的间距也变大，传能效率靠配位桥接力。',
    monos:['TFPB','TAPB','TPAN'], tags:['大孔节点','三角'],
    refs:[
      { t:'Rethinking Sensitized Luminescence in Lanthanide Coordination Polymers and MOFs: Band Sensitization and Beyond', j:'Inorg. Chem. 2016, 55, 7920', doi:'10.1021/acs.inorgchem.6b00878' },
    ],
  },

  /* ---------------- N-杂环：辅助配体 ---------------- */
  {
    id:'PHEN', abbr:'phen', iso:'1,10', cls:'nhet',
    cn:'1,10-菲咯啉', en:'1,10-phenanthroline',
    formula:'C₁₂H₈N₂', cas:'66-71-7', smiles:'c1cnc2c(c1)ccc3cccnc23',
    donors:'N,N', dent:'双齿 N,N', role:'辅助配体',
    t1:22075, t1note:'文献值 22 075 cm⁻¹',
    sens:{ Eu:'强', Tb:'中', Sm:'强', Dy:'中' },
    ev:'ΔE(Eu) ≈ 4 800 cm⁻¹、ΔE(Sm) ≈ 4 250 cm⁻¹，均在可用窗口；与 β-二酮协同后寿命可翻倍',
    why:'平面刚性、两个 N 夹角正好 60°，一口咬住 Ln 且把剩余配位水挤走。它自己吸光一般，'
      + '但"协同配体"这个角色极强：TTA-Eu-phen 是红光材料的标准三元组合。',
    caveat:'三重态对 Tb 偏近（ΔE 1 681 cm⁻¹），Tb 体系有回传风险。',
    monos:['PhenDA','DAPhen38'], tags:['协同配体','挤水','红光三元体系'],
    refs:[
      { t:'Features of luminescent properties of alginate aerogels with rare earth elements', j:'Gels 2022, 8, 617', doi:'10.3390/gels8100617' },
    ],
  },
  {
    id:'BPY', abbr:'bpy', iso:'2,2′', cls:'nhet',
    cn:"2,2'-联吡啶", en:"2,2'-bipyridine",
    formula:'C₁₀H₈N₂', cas:'366-18-7', smiles:'c1ccc(nc1)c2ccccn2',
    donors:'N,N', dent:'双齿 N,N', role:'辅助配体',
    t1:22100, t1note:'文献值约 22 100 cm⁻¹（Gd³⁺ 联吡啶配合物 77 K 磷光范围 21 600–22 900 cm⁻¹，取保守值 22 100）',
    sens:{ Eu:'中', Tb:'中', Sm:'—', Dy:'—' },
    ev:'常与 β-二酮组成 Eu(bpy)(dik)₃ 型三元配合物',
    why:'比 phen 少一个稠环，刚性差一些、三重态略低；优点是便宜、溶解性好、位阻小。',
    monos:['Bpy','BPyDA','BpyDA','BpyDH','Bpy66DA'], tags:['便宜','三元配合物'],
    refs:[
      { t:'Luminescent Eu(III) and Gd(III) Trisbipyridine Cryptates: Experimental and Theoretical Study of the Substituent Effects', j:'ChemPhysChem 2007, 8, 480', doi:'10.1002/cphc.200600669' },
      { t:'Correlation between the lowest triplet state energy level of the ligand and lanthanide(III) luminescence quantum yield', j:'J. Lumin. 1997, 75, 149', doi:'10.1016/S0022-2313(97)00113-0' },
    ],
  },
  {
    id:'BPY44', abbr:'4,4′-bpy', iso:'4,4′', cls:'nhet',
    cn:"4,4'-联吡啶", en:"4,4'-bipyridine",
    formula:'C₁₀H₈N₂', cas:'553-26-4', smiles:'c1ccncc1-c2ccncc2',
    donors:'N,N（跨环）', dent:'桥联（两末端）', role:'骨架/柱撑',
    t1:null, t1note:'未见报道',
    sens:{ Eu:'弱', Tb:'弱', Sm:'—', Dy:'—' },
    ev:'主要作柱撑配体撑开层状骨架，敏化贡献小',
    why:'两个 N 分处两端、共平面，天生是"柱子"而不是"夹子"。用它当敏化剂是角色错配。',
    caveat:'当柱撑可以，当天线不行。',
    tags:['柱撑','不螯合'],
    refs:[],
  },

  /* ---------------- β-二酮 ---------------- */
  {
    id:'TTA', abbr:'HTTA', iso:'—', cls:'dik',
    cn:'噻吩甲酰三氟丙酮', en:'2-thenoyltrifluoroacetone',
    formula:'C₈H₅F₃O₂S', cas:'326-91-0', smiles:'S1cccc1C(=O)CC(=O)C(F)(F)F',
    donors:'O,O', dent:'双齿 O,O（六元螯合环）', role:'后修饰接枝 / 辅助配体',
    t1:19048, t1note:'多源分歧：19 048 / 20 300 / 20 500 cm⁻¹，取最低报道值',
    sens:{ Eu:'强', Tb:'弱', Sm:'强', Dy:'弱' },
    ev:'ΔE(Eu) ≈ 1 800 cm⁻¹，是红光 Eu 配合物最常用的敏化剂之一；对 Tb 为负值（反向传能）',
    why:'CF₃ 拉低三重态，正好卡在 Eu 上方不远处——"刚刚好够、又不浪费"。'
      + '吸光靠噻吩环，摩尔吸光系数高。缺点是几乎不溶于水，必须靠接枝或做成配合物再复合。',
    caveat:'ΔE(Tb) = −1 346 cm⁻¹，对 Tb 是反向传能，别拿它敏化绿光。',
    tags:['红光专用','疏水','负 ΔE(Tb)'],
    refs:[
      { t:'Development of red-luminescent hybrids as contrast agents for cell imaging', j:'Opt. Mater. 2023', doi:'10.1016/j.optmat.2023.113946' },
    ],
  },
  {
    id:'HFA', abbr:'Hhfa', iso:'—', cls:'dik',
    cn:'六氟乙酰丙酮', en:'hexafluoroacetylacetone',
    formula:'C₅H₂F₆O₂', cas:'1522-22-1', smiles:'FC(F)(F)C(=O)CC(=O)C(F)(F)F',
    donors:'O,O', dent:'双齿 O,O', role:'辅助配体',
    t1:25000, t1note:'多源分歧：Gd(hfa)₃ 低温磷光常报 21 800–22 200 cm⁻¹，亦有文献按协同配位口径取 ~25 000 cm⁻¹',
    sens:{ Eu:'中', Tb:'中', Sm:'—', Dy:'—' },
    ev:'强吸电子使三重态抬高，常与 phen 搭配做挥发性/可升华配合物',
    why:'六个 F 把三重态顶到 25 000，能同时照顾 Tb；但 F 的强吸电子也让配合物极性大变，'

      + '溶解性和成膜性要另想办法。',
    tags:['三重态高','可升华'],
    refs:[
      { t:'Relations between Intramolecular Energy Transfer Efficiencies and Triplet State Energies in Rare Earth β-diketone Chelates', j:'Bull. Chem. Soc. Jpn. 1970, 43, 1955', doi:'10.1246/bcsj.43.1955' },
    ],
  },
  {
    id:'DBM', abbr:'HDBM', iso:'—', cls:'dik',
    cn:'二苯甲酰甲烷', en:'dibenzoylmethane',
    formula:'C₁₅H₁₂O₂', cas:'120-46-7', smiles:'O=C(c1ccccc1)CC(=O)c2ccccc2',
    donors:'O,O', dent:'双齿 O,O', role:'辅助配体',
    t1:20300, t1note:'多源分歧：20 300 / 20 660 / 22 200 cm⁻¹',
    sens:{ Eu:'强', Tb:'很弱', Sm:'强', Dy:'弱' },
    ev:'ΔE(Eu) ≈ 3 000 cm⁻¹ 落在最佳窗口；对 Tb 几乎为零（−94 cm⁻¹ 至 +1 900 之间）',
    why:'两个苯环延长共轭，吸收红移到 386 nm，红光很漂亮。但三重态与 Tb 几乎重合，'
      + 'Tb 体系会来回倒能量、效率崩掉。',
    caveat:'Eu/Sm 的好搭档，Tb 的坏搭档。',
    tags:['红光','Tb 不可用','吸收红移'],
    refs:[
      { t:'Features of luminescent properties of alginate aerogels with rare earth elements', j:'Gels 2022, 8, 617', doi:'10.3390/gels8100617' },
    ],
  },
  {
    id:'ACAC', abbr:'Hacac', iso:'—', cls:'dik',
    cn:'乙酰丙酮', en:'acetylacetone',
    formula:'C₅H₈O₂', cas:'123-54-6', smiles:'CC(=O)CC(=O)C',
    donors:'O,O', dent:'双齿 O,O', role:'辅助配体',
    t1:25310, t1note:'文献值 25 310 cm⁻¹（另有按吸收边折算的低值 16 700，口径不同，勿混用）',
    sens:{ Eu:'弱', Tb:'中', Sm:'—', Dy:'—' },
    ev:'ΔE(Tb) ≈ 4 900 cm⁻¹ 可用；ΔE(Eu) ≈ 8 000 cm⁻¹ 偏大',
    why:'最小的 β-二酮，模型化合物首选。三重态偏高，天然偏向绿光；红光要靠 TTA/DBM 这类压低三重态的取代基。',
    tags:['最小 β-二酮','偏绿光','模型分子'],
    refs:[
      { t:'Relations between Intramolecular Energy Transfer Efficiencies and Triplet State Energies in Rare Earth β-diketone Chelates', j:'Bull. Chem. Soc. Jpn. 1970, 43, 1955', doi:'10.1246/bcsj.43.1955' },
    ],
  },
  {
    id:'MELDRUM', abbr:'Meldrum', iso:'—', cls:'dik',
    cn:'米氏酸（2,2-二甲基-1,3-二噁烷-4,6-二酮）', en:"Meldrum's acid",
    formula:'C₆H₈O₄', cas:'2033-24-1', smiles:'CC1(C)OC(=O)CC(=O)O1',
    donors:'O,O', dent:'双齿（烯醇式）', role:'后修饰接枝',
    t1:null, t1note:'接枝后随连接方式变化，无法给单值',
    sens:{ Eu:'强', Tb:'—', Sm:'—', Dy:'—' },
    ev:'酯化接枝到 TT-COF 孔壁得 M-TT-COF，对 Eu³⁺ 呈 turn-on，LOD 3.94 μM',
    why:'本身是"β-二酮前体"：环内 1,3-二羰基在烯醇化后就是标准的双齿 O,O 位点。'
      + '它的意义在于把 β-二酮化学"搬进"COF 孔道——先接枝、后配 Eu，不必把配体做成单体。',
    caveat:'接枝率决定可用位点数，EDS/Eu 负载量要跟元素分析对账。',
    tags:['后修饰','把 β-二酮搬进孔道','turn-on Eu'],
    refs:[
      { t:'β-Diketone functionalized covalent organic framework for detection of Eu(III) and tetracycline antibiotics', j:'Microchem. J. 2023', doi:'10.1016/j.microc.2023.109603' },
    ],
  },

  /* ---------------- 大环 / 卟啉 ---------------- */
  {
    id:'TCPP', abbr:'TCPP', iso:'—', cls:'mac',
    cn:'5,10,15,20-四(4-羧基苯基)卟啉', en:'5,10,15,20-tetrakis(4-carboxyphenyl)porphyrin',
    formula:'C₄₈H₃₀N₄O₈', cas:'14609-54-2', smiles:'OC(=O)c1ccc(-c2c3ccc([nH]3)c(-c3ccc(C(=O)O)cc3)c3ccc(n3)c(-c3ccc(C(=O)O)cc3)c3ccc([nH]3)c(-c3ccc(C(=O)O)cc3)c3ccc2n3)cc1',
    donors:'N₄（中心）+ O（外圈）', dent:'四齿 N₄（可插 Zn/Pd）', role:'骨架内置 / 敏化中心',
    t1:12500, t1note:'自由碱卟啉 T₁ 约 12 310–14 500 cm⁻¹（取保守值 12 500；低于 Eu³⁺ ⁵D₀，仅高于近红外 Nd³⁺/Yb³⁺ 能级）',
    sens:{ Eu:'—', Tb:'—', Sm:'—', Dy:'—' },
    ev:'Soret 带 ε ~ 10⁵，吸光极强；主要作光敏/催化/光热，而非 Eu/Tb 天线',
    why:'卟啉三重态太低（< Eu ⁵D₀），能量传不上去，所以它不做 Ln 天线。'
      + '它的用法是"另一个角色"：接在 COF 里做单线态氧光敏剂，或插 Zn 后与 Ln 做能量接力。',
    caveat:'别把"吸光强"当成"能敏化 Ln"——能级位置比吸光系数更硬。',
    monos:['TFPP','TAPP'], tags:['吸光极强','三重态偏低','非 Ln 天线'],
    refs:[
      { t:'Porphyrins on acid: kinetics of the photoinduced-protonation of tetrakis(4-carboxyphenyl)porphyrin', j:'Phys. Chem. Chem. Phys. 2024, 26, 24524', doi:'10.1039/D4CP02542C' },
    ],
  },

  /* ---------------- 酚 / 磺基芳酸 ---------------- */
  {
    id:'SSA', abbr:'H₂SSA', iso:'—', cls:'oxy',
    cn:'5-磺基水杨酸', en:'5-sulfosalicylic acid',
    formula:'C₇H₆O₆S', cas:'97-05-2', smiles:'OC(=O)c1cc(ccc1O)S(=O)(=O)O',
    donors:'O,O（羧基 + 酚羟基）', dent:'双齿', role:'辅助配体',
    t1:null, t1note:'水杨酸类 Gd³⁺ 低温磷光常落在 23 300–24 700 cm⁻¹，因水合度与 pH 差异未定单值',
    sens:{ Eu:'中', Tb:'强', Sm:'—', Dy:'—' },
    ev:'经典 Tb 增敏剂：Tb³⁺-磺基水杨酸体系曾用于时间分辨荧光免疫分析',
    why:'酚羟基与羧基成六元螯合环，磺酸基提供水溶性——这是它比水杨酸更实用的原因。'
      + '对 Tb 的敏化在早年 TR-FIA 里用得非常多。',
    caveat:'磺酸基一般不配位，只负责溶解；别把它当三齿。',
    tags:['水溶性','经典 Tb 增敏','TR-FIA'],
    refs:[
      { t:'Intramolecular energy transfer models and energy band characteristic of rare-earth complexes with aromatic carboxylic acids', j:'J. Lumin. 2007, 122–123, 467', doi:'10.1016/j.jlumin.2006.01.208' },
    ],
  },
  {
    id:'SAL', abbr:'H₂sal', iso:'—', cls:'oxy',
    cn:'水杨酸', en:'salicylic acid (2-hydroxybenzoic acid)',
    formula:'C₇H₆O₃', cas:'69-72-7', smiles:'OC(=O)c1ccccc1O',
    donors:'O,O（羧基 + 酚羟基）', dent:'双齿', role:'辅助配体',
    t1:21880, t1note:'文献值 21 880 cm⁻¹（La/Gd 水杨酸配合物低温磷光 457 nm；不同基质下报道区间 21 880–23 800 cm⁻¹）',
    sens:{ Eu:'中', Tb:'中', Sm:'—', Dy:'—' },
    ev:'与 Ln 形成稳定双齿螯合，常作三元配合物的第二配体',
    why:'最便宜的"邻羟基羧酸"模型：验证邻位 O–O 螯合是否成立时，先用它试。'
      + '缺点是没有磺酸基，水中溶解度差，实际体系多用磺基化版本。',
    tags:['最简邻羟基羧酸','模型分子'],
    refs:[
      { t:'Study of lanthanide complexes with salicylic acid by photoacoustic and fluorescence spectroscopy', j:'Spectrochim. Acta A 2004, 60, 2065', doi:'10.1016/j.saa.2003.11.005' },
    ],
  },
];

/* ---------------------------------------------------------------------------
   已报道的 Ln-COF 实例：说明"敏化剂以什么方式进入 COF"
   这是这个板块真正想回答的问题——不是"哪个配体好"，而是"怎么把它装进去"
   --------------------------------------------------------------------------- */
const LN_COF_CASES = [
  {
    id:'TAPB-DFP',
    cof:'TAPB-DFP COF', link:'亚胺（–C=N–）', host:'TAPB + 2,6-吡啶二甲醛',
    how:'骨架内置：2,6-吡啶环直接长在骨架上，N 与相邻羧基/醛位点留出配位口袋',
    ln:'Eu³⁺', lig:'PDA26',
    perf:'氟甲喹 LOD 41 nM，0–30 μM 线性，5 次循环几乎不衰减',
    note:'DFT 给出氟甲喹三重态与 Eu ⁵D₀ 差 3 153 cm⁻¹，落在最佳窗口——注意天线是"客体+骨架"共同充当的',
    ref:{ t:'An Eu(III)-functionalized COF fluorescent probe for specific detection of Flumequine', j:'Spectrochim. Acta A 2024, 323, 124884', doi:'10.1016/j.saa.2024.124884' },
  },
  {
    id:'BTD',
    cof:'BTD COF', link:'腙键（–C=N–NH–）', host:'酰肼 + 醛，带羰基/羟基口袋',
    how:'口袋锚定：腙键的双质子给受体 + 羰基/羟基构成"binding pocket"，直接抓 Ln',
    ln:'Tb³⁺ / Eu³⁺', lig:null,
    perf:'Tb@BTD 相对灵敏度 1.404 %·K⁻¹（水，333 K）；Eu@BTD 1.118 %·K⁻¹；308–320 K 内 Eu 淬灭 22%',
    note:'1.5 h 快速结晶；靠骨架自身官能团抓金属，不额外接配体——最省事的一条路',
    ref:{ t:'Design and prompt synthesis of a hydrazone-linked COF with binding pockets for lanthanides', j:'J. Mater. Chem. A 2025, 13, 40201', doi:'10.1039/d5ta06543g' },
  },
  {
    id:'M-TT',
    cof:'M-TT-COF', link:'TT-COF + 米氏酸酯化', host:'TT-COF 孔壁接枝 β-二酮',
    how:'后修饰接枝：米氏酸酯化到孔壁，烯醇化后成 β-二酮 O,O 位点',
    ln:'Eu³⁺', lig:'MELDRUM',
    perf:'Eu³⁺ turn-on，LOD 3.94 μM；Eu@M-TT-COF 再测土霉素 LOD 0.56 μM',
    note:'典型"两步走"：先做 COF，再接配体，最后配金属。适合孔壁已有 –OH/–NH₂ 的骨架',
    ref:{ t:'β-Diketone functionalized COF for detection of Eu(III) and tetracycline antibiotics', j:'Microchem. J. 2023', doi:'10.1016/j.microc.2023.109603' },
  },
  {
    id:'A-COF',
    cof:'Tb@A-COF', link:'AIE-COF + ETBC 配体', host:'AIE 骨架，ETBC 作天线',
    how:'骨架内置：ETBC（四醛）既是连接体又是天线，传能给 Tb 中心',
    ln:'Tb³⁺', lig:null,
    perf:'ETBC 天线使发光增强 14.62 倍；ECL 检异丁酰芬太尼 LOD 8.97×10⁻¹⁶ g/L',
    note:'"连接体即天线"的代表：不必额外接配体，但要求连接体三重态刚好压过 Ln 能级',
    ref:{ t:'Synergistic coupling of antenna effect and Schottky junction in Tb-doped COF', j:'Anal. Chem. 2025, 97, 19695', doi:'10.1021/acs.analchem.5c03193' },
  },
  {
    id:'TPDH',
    cof:'COF-TPDH', link:'亚胺', host:'DHNDA（富羟基）+ TPBD',
    how:'骨架内置 + ESIPT：DHNDA 的分子内氢键给出 ESIPT，Eu 与 DHNDA-TPBD 螯合触发天线效应',
    ln:'Eu³⁺', lig:null,
    perf:'双模（荧光 + 比色）测有机溶剂含水量与 Fe³⁺',
    note:'ESIPT 与天线效应叠加；水会打断分子内氢键，所以对水特别敏感——这既是信号也是干扰',
    ref:{ t:'Manufacture of a fluorescent COF and its Eu³⁺-functionalized material for dual-functional sensing', j:'J. Environ. Chem. Eng. 2025', doi:'' },
  },
  {
    id:'DhaTab',
    cof:'DhaTab-COF-EuIL', link:'β-酮烯胺', host:'Dha + Tab',
    how:'后修饰：羧基/离子液体位点固载 Eu',
    ln:'Eu³⁺', lig:null,
    perf:'检测挥发性丙酮',
    note:'β-酮烯胺骨架本身耐水解，适合做"先建骨架、后装金属"的路线',
    ref:{ t:'Luminescent COF-Eu ionic liquid composite for acetone sensing', j:'（Liao et al.）', doi:'' },
  },
];
