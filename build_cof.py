#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
build_cof.py — 把网页反应台算出的组合，真正建出 COF 结构并写出 CIF。

用法（三种等价写法）：

    python3 build_cof.py Tp Pa1
    python3 build_cof.py Pa1 Tp --supercell 2 2 1
    python3 build_cof.py "T3_BENZ_CHO_OH-L2_BENZ_NH2_H-HCB_A-AA"

单体 id 与构建块的对应关系直接从 data.js 里的 PCBC / PCBC_RECIPES 读取，
不在这里另抄一份，改了 data.js 这个脚本就跟着变。

依赖：  pip install pycofbuilder
        （会连带装 ase / pymatgen / scipy / simplejson / gemmi）

注意：pyCOFBuilder 的层间距是固定默认值（约 3.6 Å），没有做 vdW 优化。
      出来的 CIF 用来核对拓扑、孔道形状和原子数，不要直接拿去精修发表。
"""

import argparse
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
DATA_JS = os.path.join(HERE, "data.js")


def load_tables(path=DATA_JS):
    """从 data.js 里抠出 PCBC 和 PCBC_RECIPES 两个对象。"""
    if not os.path.exists(path):
        sys.exit(f"找不到 {path}，请把这个脚本和 data.js 放在同一目录。")
    src = open(path, encoding="utf-8").read()

    m = re.search(r"const PCBC\s*=\s*\{(.*?)\n\};", src, re.S)
    if not m:
        sys.exit("data.js 里没有找到 PCBC 映射表。")
    bb = dict(re.findall(r"(\w+)\s*:\s*'([^']+)'", m.group(1)))

    rec = {}
    m = re.search(r"const PCBC_RECIPES\s*=\s*\{(.*?)\n\};", src, re.S)
    if m:
        for chunk in re.finditer(r"'([^']+)'\s*:\s*\{(.*?)\}", m.group(1), re.S):
            key, body = chunk.group(1), chunk.group(2)
            nm = re.search(r"name\s*:\s*'([^']+)'", body)
            nn = re.search(r"n\s*:\s*(\d+)", body)
            if nm:
                rec[key] = {"name": nm.group(1), "n": int(nn.group(1)) if nn else None}
    return bb, rec


# 构建块名前缀 → 官能度
FUNCT = {"T3": 3, "S4": 4, "D4": 4, "R4": 4, "H6": 6, "L2": 2}
TOPO = {3: "HCB_A", 4: "SQL_A", 6: "HCB_A"}


def topo_of(block):
    return FUNCT.get(block.split("_")[0], 0)


def compose_name(ids, bb, rec):
    """两个单体 id → pyCOFBuilder 框架名。"""
    if len(ids) != 2:
        sys.exit("目前只支持二元体系（一个节点 + 一个连接体）。")

    key = "|".join(sorted(ids))
    if key in rec:                       # 已校验过的组合，直接用验证时的名字
        return rec[key]["name"], rec[key]

    missing = [i for i in ids if i not in bb]
    if missing:
        sys.exit(
            "这些单体在 data.js 的 PCBC 表里没有对应构建块："
            + "、".join(missing)
            + "\n可用的有：" + "、".join(sorted(bb))
        )

    node = [i for i in ids if topo_of(bb[i]) >= 3]
    link = [i for i in ids if topo_of(bb[i]) == 2]
    if len(node) != 1 or len(link) != 1:
        sys.exit("需要一个三连接以上的节点 + 一个二连接体，当前两个单体官能度不对。")

    if topo_of(bb[link[0]]) != 2:
        sys.exit("连接体的构建块连接度不是 2，请检查 data.js 的 PCBC 表。")

    top = TOPO.get(topo_of(bb[node[0]]))
    if not top:
        sys.exit(f"{bb[node[0]]} 的官能度没有对应的默认拓扑。")

    name = f"{bb[node[0]]}-{bb[link[0]]}_H-{top}-AA"
    return name, None


def main():
    ap = argparse.ArgumentParser(description="把网页上的 COF 组合建出 CIF")
    ap.add_argument("args", nargs="+", help="两个单体 id，或一个完整框架名")
    ap.add_argument("--supercell", nargs=3, type=int, default=[1, 1, 1],
                    metavar=("NX", "NY", "NZ"))
    ap.add_argument("--out", default=os.path.join(HERE, "out"), help="输出目录")
    ap.add_argument("--name", default=None, help="输出文件名（不含扩展名）")
    a = ap.parse_args()

    bb, rec = load_tables()

    if len(a.args) == 1 and "-" in a.args[0]:
        fw_name, known = a.args[0], None
    else:
        fw_name, known = compose_name(a.args, bb, rec)

    try:
        import pycofbuilder as pcb
    except ImportError:
        sys.exit("没装 pyCOFBuilder：pip install pycofbuilder")

    import contextlib
    import io

    print(f"框架名  {fw_name}")
    try:
        with contextlib.redirect_stdout(io.StringIO()):
            fw = pcb.Framework(fw_name)
    except Exception as e:
        sys.exit(f"建不出来：{type(e).__name__}: {e}\n"
                 "常见原因：官能度不匹配、这个拓扑在该版本里没实现、或堆叠方式要换。")

    comp = fw.composition
    print(f"原子数  {fw.n_atoms}")
    print(f"组成    {comp}")
    print(f"空间群  {fw.space_group}")
    cp = [round(float(x), 2) for x in fw.cellParameters]
    print(f"晶胞    a={cp[0]} b={cp[1]} c={cp[2]}  α={cp[3]} β={cp[4]} γ={cp[5]}")

    if known and known.get("n"):
        ok = "一致" if fw.n_atoms == known["n"] else "不一致，请复查"
        print(f"校验    data.js 记录 {known['n']} 原子 → {ok}")
    elif not known:
        print("\n注意    这个组合没有在 data.js 里登记过，脚本只按官能度拼了名字，"
          "\n        没有核对两个单体的基团是否互补。请先在网页反应台按「反应」，"
          "\n        看到绿色产物式再回来生成 CIF——否则 pyCOFBuilder 也会照着错名字建出一个假结构。")

    os.makedirs(a.out, exist_ok=True)
    stem = a.name or re.sub(r"[^A-Za-z0-9_.-]", "_", fw_name)
    cwd = os.getcwd()
    try:
        os.chdir(a.out)
        fw.save(fmt="cif", supercell=tuple(a.supercell))
    finally:
        os.chdir(cwd)
    made = [f for f in os.listdir(a.out) if f.lower().endswith(".cif")]
    print(f"\nCIF 已写到 {a.out}")
    for f in sorted(made):
        print("  " + f)
    print("\n提醒：c 轴是库默认层间距，未优化；只可用于看拓扑，不要直接用于精修。")


if __name__ == "__main__":
    main()
