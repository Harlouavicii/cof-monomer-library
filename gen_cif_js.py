#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把 /tmp/cif_result.json 里的 CIF 与校验数据，写成网页用的 cif.js 和 PCBC_RECIPES / PCBC_FAIL 块。

用法：python3 gen_cif_js.py            # 写到项目目录
     python3 gen_cif_js.py --dry      # 只打印统计

失败归因（三类，全部如实记录，不塞进可用清单）：
  geom   —— pyCOFBuilder 建框架时报原子重叠（<0.8 Å），几何参数下建不出来
  linker —— 连接子只做了亚胺缩合、没做闭环（苯并噁唑那类），原子数系统性偏多
  delta  —— 两侧对脱水数目的口径不一致（硼酸酯那类），差 6 个原子
"""
import json, os, re, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))
PROJ = HERE
CIFDIR = '/tmp/cifs'
RES = '/tmp/cif_result.json'

res = json.load(open(RES))
ok, bad = res['ok'], res['bad']

# 按框架名去重（不同单体可能映射到同一个块组合）
by_name = {}
for r in ok:
    t = open(os.path.join(CIFDIR, r['key'].replace('|', '__') + '.cif'), encoding='utf-8').read()
    r['text'] = t
    r['kb'] = round(len(t.encode()) / 1024, 1)
    prev = by_name.get(r['name'])
    if prev is None or len(t) > len(prev['text']):
        by_name[r['name']] = r


def classify(r):
    """给失败项归因，返回 (代号, 补充说明)"""
    err = str(r.get('err') or '')
    n, ne = r.get('n'), r.get('n_exp')
    if 'BondLenghError' in err or 'closer than' in err:
        d = ''
        m = re.search(r'closer than ([\d.]+) A', err)
        if m:
            d = f'{float(m.group(1)):.2f} Å'
        return 'geom', d
    if r.get('link') == 'benzoxazole':
        return 'linker', f'{n}/{ne}'
    if n is not None and ne is not None:
        return 'delta', f'{n}/{ne}'
    return 'delta', ''


fails = {}
for r in bad:
    why, extra = classify(r)
    fails[r['key']] = {'why': why, 'n': r.get('n'), 'exp': r.get('n_exp'),
                       'd': extra, 'link': r.get('link', '')}

print(f'组合 {len(ok)} 成功 / {len(bad)} 失败 → 框架去重后 {len(by_name)} 个 CIF')
print('总体积', round(sum(len(r["text"]) for r in by_name.values()) / 1024 / 1024, 2), 'MB')
import collections
print('失败归因:', dict(collections.Counter(v['why'] for v in fails.values())))


def cell_str(c):
    a, b, cc, al, be, ga = c
    if abs(a - b) < 0.02 and abs(al - 90) < .1 and abs(be - 90) < .1:
        return f'a = b = {a:.2f} Å, c = {cc:.2f} Å, γ = {ga:.0f}°'
    s = f'a = {a:.2f} Å, b = {b:.2f} Å, c = {cc:.2f} Å'
    ang = []
    for nm, v in (('α', al), ('β', be), ('γ', ga)):
        if abs(v - 90) > .1:
            ang.append(f'{nm} = {v:.0f}°')
    return s + (', ' + ', '.join(ang) if ang else '')


def q(s):
    return "'" + str(s).replace('\\', '\\\\').replace("'", "\\'") + "'"


# ---------- cif.js ----------
lines = [
    '/* CIF 结构文件库 —— 由 pyCOFBuilder v0.0.9.4 生成，请勿手改。',
    ' *',
    f' * 共 {len(by_name)} 个框架，覆盖 {len(ok)} 组单体配对；'
    f'另有 {len(bad)} 组建不出来（见 data.js 的 PCBC_FAIL）。',
    f' * 生成于 {time.strftime("%Y-%m-%d")}。',
    ' * 键 = 框架名（与 data.js 的 PCBC_RECIPES.name 一致）',
    ' * 值 = 完整 CIF 文本，网页点「下载 CIF」时直接落盘',
    ' *',
    ' * 生成方式：每个框架都用 pyCOFBuilder 真建一遍，再和网页反应台算出的',
    ' * 产物做「原子数 + 元素组成」双校验，只有两条都对上才收进来。',
    ' * 层间距 c 为库默认值，未做 vdW 优化。',
    ' *',
    ' * 用 var 而不是 const：网页靠 window.CIF_DB 判断加载是否完成，',
    ' * const 不挂到 window 上，会让「已载入」被误判成「载入但为空」。',
    ' *',
    ' * 本文件按需加载（点下载才拉），不影响首屏。',
    ' */',
    'var CIF_DB = {',
]
for name in sorted(by_name):
    r = by_name[name]
    lines.append(f'  {json.dumps(name)}:')
    lines.append('    ' + json.dumps(r['text'], ensure_ascii=False) + ',')
lines.append('};')
cif_js = '\n'.join(lines) + '\n'

# ---------- PCBC_RECIPES ----------
rl = ['/* 已逐条校验的配方：键为两个单体 id 排序后用 | 连接。',
      ' * n = 晶胞原子数，sg = 空间群，cell = 晶胞参数，comp = 元素组成，',
      ' * kb = cif.js 里那个文件的体积。这条记录存在 ⇔ 能下载 CIF。',
      f' * 共 {len(ok)} 条，全部由 pyCOFBuilder v0.0.9.4 建出并通过双校验。 */',
      'const PCBC_RECIPES = {']
for r in sorted(ok, key=lambda x: (x['key'])):
    rl.append(f"  {q(r['key'])+':':<15} {{ name:{q(r['name'])}, n:{r['n']}, sg:{q(r['sg'])}, "
              f"cell:{q(cell_str(r['cell']))}, comp:{q(r['comp'])}, kb:{r['kb']} }},")
rl[-1] = rl[-1].rstrip(',')
rl.append('};')
recipes_js = '\n'.join(rl) + '\n'

# ---------- PCBC_FAIL ----------
fl = ['/* 建不出来的组合：这 {n} 组两边的构建块都在，但 pyCOFBuilder 没能给出',
      ' * 与反应台产物一致的框架。界面上会标「建不出来」并说明原因，不显示下载。',
      ' * why: geom = 原子重叠建不出来 / linker = 连接子没闭环 / delta = 脱水数口径不一致',
      ' * d = 重叠距离或「框架/产物原子数」 */',
      'const PCBC_FAIL = {']
for k in sorted(fails):
    v = fails[k]
    fl.append(f"  {q(k)+':':<15} {{ why:{q(v['why'])}, n:{v['n'] if v['n'] is not None else 'null'}, "
              f"exp:{v['exp'] if v['exp'] is not None else 'null'}, d:{q(v['d'])}, link:{q(v['link'])} }},")
fl[-1] = fl[-1].rstrip(',')
fl.append('};')
fail_js = '\n'.join(fl) + '\n'
fail_js = fail_js.replace('{n}', str(len(bad)))

if '--dry' in sys.argv:
    print(cif_js[:400])
    print('...\n')
    print(recipes_js[:500])
    print('...\n')
    print(fail_js)
    sys.exit()

open(os.path.join(PROJ, 'cif.js'), 'w', encoding='utf-8').write(cif_js)
open('/tmp/recipes_block.js', 'w', encoding='utf-8').write(recipes_js)
open('/tmp/fail_block.js', 'w', encoding='utf-8').write(fail_js)
print('cif.js', round(len(cif_js.encode()) / 1024 / 1024, 2), 'MB →', PROJ)
print('PCBC_RECIPES →/tmp/recipes_block.js', len(ok), '条')
print('PCBC_FAIL    →/tmp/fail_block.js', len(fails), '条')
