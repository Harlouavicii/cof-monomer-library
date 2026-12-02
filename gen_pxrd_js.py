#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""从 cif.js 预计算全部 90 个 COF 骨架的模拟 PXRD 峰表，输出 pxrd.js (var PXRD_DB)。

用法：
  /Users/tim/.local/bin/uv run --with pymatgen python gen_pxrd_js.py

说明：
  - 波长：Cu Kα (λ = 1.54184 Å)，角度范围 2θ = 1.5°–40.0°
  - 对 P1 晶胞中的简并衍射峰（Δ2θ ≤ 0.05°）进行归并求和并取强主面 (hkl)
  - 归一化至 I_max = 100.0，过滤保留 I_rel >= 1.0（不足 5 个峰时补足前 5 强峰），上限 40 峰
  - 格式：var PXRD_DB = { "FRAMEWORK_NAME": [[twoTheta, relInt, dSpacing, hklStr], ...] }
"""
import json
import math
import os
import re
import time

from pymatgen.core import Structure
from pymatgen.analysis.diffraction.xrd import XRDCalculator

HERE = os.path.dirname(os.path.abspath(__file__))
CIF_JS_PATH = os.path.join(HERE, 'cif.js')
DATA_JS_PATH = os.path.join(HERE, 'data.js')
OUT_JS_PATH = os.path.join(HERE, 'pxrd.js')

LAMBDA_CUKA = 1.54184


def parse_cif_js(path):
    txt = open(path, encoding='utf-8').read()
    items = re.findall(r'"([^"]+)":\s*\n\s*(".*"),', txt)
    out = {}
    for name, raw_json in items:
        out[name] = json.loads(raw_json)
    return out


def parse_recipe_names(path):
    txt = open(path, encoding='utf-8').read()
    m = re.search(r'const PCBC_RECIPES = \{(.*?)\n\};', txt, re.S)
    if not m:
        raise RuntimeError('PCBC_RECIPES not found in data.js')
    return set(re.findall(r"name:'([^']+)'", m.group(1)))


def format_hkl(hkl):
    """Convert pymatgen 3-index (h,k,l) or hexagonal 4-index (h,k,i,l) into compact Miller string."""
    if len(hkl) == 4:
        h4, k4, i4, l4 = int(hkl[0]), int(hkl[1]), int(hkl[2]), int(hkl[3])
        # Pick cyclic/negated equivalent with h >= k >= 0 (classic 100, 110, 200, 210, 001 convention)
        candidates = []
        for sgn in (1, -1):
            a, b, c, l = sgn * h4, sgn * k4, sgn * i4, sgn * l4
            for (hx, kx) in ((a, b), (b, c), (c, a)):
                if hx >= 0 and kx >= 0:
                    candidates.append((hx, kx, l if l >= 0 else -l))
        if candidates:
            # Prefer hx >= kx >= 0, smallest |l| sign already non-negative
            h, k, l = max(candidates, key=lambda t: (t[0] >= t[1], t[0], t[1]))
        else:
            h, k, l = h4, k4, l4
    else:
        h, k, l = int(hkl[0]), int(hkl[1]), int(hkl[2])
    assert not (h == 0 and k == 0 and l == 0), f'Invalid (0,0,0) hkl from {hkl}'
    if 0 <= h <= 9 and 0 <= k <= 9 and 0 <= l <= 9:
        return f'{h}{k}{l}'
    return f'{h} {k} {l}'


def compute_peaks(cif_text, calc):
    st = Structure.from_str(cif_text, fmt='cif')
    pat = calc.get_pattern(st, two_theta_range=(1.5, 40.0))
    raw = []
    for x, y, hkls in zip(pat.x, pat.y, pat.hkls):
        if y <= 0:
            continue
        hkl = hkls[0]['hkl'] if hkls else (0, 0, 0)
        raw.append((float(x), float(y), tuple(int(v) for v in hkl)))

    raw.sort(key=lambda r: r[0])

    # Cluster degenerate peaks within Δ2θ <= 0.05° of cluster start
    clusters = []
    for item in raw:
        if not clusters or (item[0] - clusters[-1][0][0]) > 0.05:
            clusters.append([item])
        else:
            clusters[-1].append(item)

    merged = []
    for cl in clusters:
        i_sum = sum(r[1] for r in cl)
        if i_sum <= 0:
            continue
        tth_avg = sum(r[0] * r[1] for r in cl) / i_sum
        dom = max(cl, key=lambda r: r[1])
        merged.append((tth_avg, i_sum, format_hkl(dom[2])))

    if not merged:
        return []

    max_i = max(m[1] for m in merged)
    normed = []
    for tth, inten, hkl_str in merged:
        irel = (inten / max_i) * 100.0
        d = LAMBDA_CUKA / (2.0 * math.sin(math.radians(tth / 2.0)))
        normed.append([round(tth, 2), round(irel, 1), round(d, 2), hkl_str])

    # Keep I_rel >= 1.0, ensure >= 5 peaks, cap at 40 peaks by intensity then sort by 2theta
    kept = [p for p in normed if p[1] >= 1.0]
    if len(kept) < 5:
        kept = sorted(normed, key=lambda p: p[1], reverse=True)[:5]
    if len(kept) > 40:
        kept = sorted(kept, key=lambda p: p[1], reverse=True)[:40]

    kept.sort(key=lambda p: p[0])

    # Re-verify Bragg & normalization invariants
    assert len(kept) >= 5, f'Expected >= 5 peaks, got {len(kept)}'
    assert abs(max(p[1] for p in kept) - 100.0) < 0.05, 'Max intensity must be 100.0'
    for tth, irel, d, _ in kept:
        bragg = 2.0 * d * math.sin(math.radians(tth / 2.0))
        err = abs(bragg - LAMBDA_CUKA)
        assert err < 0.02, f'Bragg check failed: 2θ={tth}, d={d}, err={err:.4f}'

    return kept


def main():
    t0 = time.time()
    cifs = parse_cif_js(CIF_JS_PATH)
    recipe_names = parse_recipe_names(DATA_JS_PATH)

    missing_in_cif = sorted(recipe_names - set(cifs.keys()))
    extra_in_cif = sorted(set(cifs.keys()) - recipe_names)
    if missing_in_cif or extra_in_cif:
        raise RuntimeError(
            f'Framework mismatch! missing_in_cif={missing_in_cif}, extra_in_cif={extra_in_cif}'
        )

    calc = XRDCalculator(wavelength='CuKa')
    db = {}
    peak_counts = []
    for idx, name in enumerate(sorted(cifs.keys()), 1):
        peaks = compute_peaks(cifs[name], calc)
        db[name] = peaks
        peak_counts.append(len(peaks))
        if idx % 15 == 0 or idx == len(cifs):
            print(f'[{idx:2d}/{len(cifs)}] computed {name}: {len(peaks)} peaks, main 2θ={max(peaks, key=lambda p: p[1])[0]:.2f}°')

    lines = [
        '/* 预计算模拟 PXRD 峰表 —— 由 pymatgen XRDCalculator (Cu Kα, λ = 1.54184 Å) 生成，请勿手改。',
        f' * 覆盖 {len(db)} 个骨架（与 PCBC_RECIPES 100% 一一对应）；生成于 {time.strftime("%Y-%m-%d")}。',
        ' * 每条格式：[twoTheta, relInt, dSpacing, hklStr]，2θ 范围 1.5°–40.0°，I_max = 100.0。',
        ' * 注意：P1 模型层间距 c 默认 3.60 Å，未做 vdW 优化，(001) 等 c 轴反射峰仅作拓扑与常规堆积参考。',
        ' * 使用 var 挂载至 window.PXRD_DB。',
        ' */',
        'var PXRD_DB = {'
    ]
    names = sorted(db.keys())
    for i, name in enumerate(names):
        comma = ',' if i < len(names) - 1 else ''
        lines.append(f'  {json.dumps(name)}: {json.dumps(db[name], ensure_ascii=False, separators=(",", ":"))}{comma}')
    lines.append('};')

    out_text = '\n'.join(lines) + '\n'
    with open(OUT_JS_PATH, 'w', encoding='utf-8') as f:
        f.write(out_text)

    size_kb = os.path.getsize(OUT_JS_PATH) / 1024.0
    print(f'Done in {time.time() - t0:.2f}s -> {OUT_JS_PATH} ({size_kb:.1f} KB)')
    print(f'Frameworks: {len(db)}, peaks min={min(peak_counts)}, max={max(peak_counts)}, avg={sum(peak_counts)/len(peak_counts):.1f}')


if __name__ == '__main__':
    main()
