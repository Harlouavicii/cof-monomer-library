/* COF 实验室工作台扩展模块：
 *   1. 3D 晶体孔道预览（按需懒加载离线 3Dmol-min.js + cif.js，超胞 1×1×1 / 2×2×1 / 2×2×3）
 *   2. 模拟 PXRD 迷你预览 & 实测叠加对比工作台（Cu Kα, λ = 1.54184 Å）
 *   3. 稀土/COF 荧光光谱自动标峰 + 比率诊断 + CIE 1931 色度图工作台
 *
 * 依赖全局：MONOMERS, PCBC_RECIPES, PXRD_DB（可选降级）, showToast, escHtml, copyText,
 *           loadCifDb, downloadCif, currentTheme, S（运行期获取）
 */
(function(global){
  'use strict';

  const LAMBDA_CUKA = 1.54184;
  const _esc = s => (typeof escHtml === 'function' ? escHtml(s)
    : String(s ?? '').replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;'));
  const _toast = m => { if (typeof showToast === 'function') showToast(m); };
  const _theme = () => (typeof currentTheme === 'function' ? currentTheme() : 'dark');
  const _copy = (t, cb) => {
    if (typeof copyText === 'function') copyText(t, cb);
    else if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(()=>cb&&cb(true)).catch(()=>cb&&cb(false));
  };
  const _pxrdDb = () => (typeof PXRD_DB !== 'undefined' ? PXRD_DB : global.PXRD_DB) || {};
  const _cifDb = () => (typeof CIF_DB !== 'undefined' ? CIF_DB : global.CIF_DB) || {};
  const _monomers = () => (typeof MONOMERS !== 'undefined' ? MONOMERS : global.MONOMERS) || [];
  const _recipes = () => (typeof PCBC_RECIPES !== 'undefined' ? PCBC_RECIPES : global.PCBC_RECIPES) || {};

  function triggerBlobDownload(blob, filename){
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(()=>URL.revokeObjectURL(url), 5000);
  }

  /* ========================================================================
   * 0. 通用两列科学数据解析器（PXRD 实测谱 + 荧光光谱共用）
   * ======================================================================== */
  function parseTwoColData(text){
    const lines = String(text || '').split(/\r?\n/);
    const numRe = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;
    const raw = [];
    let skipped = 0;
    for (const ln of lines){
      const t = ln.trim();
      if (!t) continue;
      if (/^(#|;|\/\/|%|'|data_|_)/.test(t)){ skipped++; continue; }
      const parts = t.split(/[\s,;\t|，]+/).filter(Boolean);
      if (parts.length < 2){ skipped++; continue; }
      if (!numRe.test(parts[0]) || !numRe.test(parts[1])){ skipped++; continue; }
      const x = Number(parts[0]), y = Number(parts[1]);
      if (!Number.isFinite(x) || !Number.isFinite(y)){ skipped++; continue; }
      raw.push({ x, y });
    }
    raw.sort((a, b) => a.x - b.x);
    const pts = [];
    for (const p of raw){
      const prev = pts[pts.length - 1];
      if (prev && Math.abs(prev.x - p.x) < 1e-6){
        prev._n = (prev._n || 1) + 1;
        prev.y = prev.y + (p.y - prev.y) / prev._n;
      } else {
        pts.push({ x: p.x, y: p.y, _n: 1 });
      }
    }
    for (const p of pts) delete p._n;
    const minX = pts.length ? pts[0].x : 0;
    const maxX = pts.length ? pts[pts.length - 1].x : 0;
    let minY = Infinity, maxY = -Infinity;
    for (const p of pts){ if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y; }
    if (!pts.length){ minY = 0; maxY = 0; }
    return { pts, skipped, minX, maxX, minY, maxY };
  }

  /* ========================================================================
   * 1. 3D 晶体孔道预览（懒加载 3Dmol-min.js + 超胞展开）
   * ======================================================================== */
  function load3Dmol(){
    if (global.$3Dmol) return Promise.resolve();
    if (load3Dmol.p) return load3Dmol.p;
    load3Dmol.p = new Promise((ok, no)=>{
      const s = document.createElement('script');
      s.src = '3Dmol-min.js?v=254';
      s.onload = () => (global.$3Dmol ? ok() : no(new Error('3Dmol-min.js 载入但 $3Dmol 未定义')));
      s.onerror = () => no(new Error('3Dmol-min.js 加载失败（文件缺失或网络异常）'));
      document.head.appendChild(s);
    }).catch(e=>{
      load3Dmol.p = null;
      throw e;
    });
    return load3Dmol.p;
  }

  function expandCifSupercell(raw, na, nb, nc){
    na = Math.max(1, na | 0);
    nb = Math.max(1, nb | 0);
    nc = Math.max(1, nc | 0);
    if (na === 1 && nb === 1 && nc === 1) return raw;

    const lines = String(raw || '').split(/\r?\n/);
    const out = [];
    let i = 0;
    while (i < lines.length){
      const ln = lines[i];
      const mCell = ln.match(/^(_cell_length_([abc])\s+)([+-]?\d+(?:\.\d+)?)/);
      if (mCell){
        const mul = mCell[2] === 'a' ? na : mCell[2] === 'b' ? nb : nc;
        out.push(mCell[1] + (parseFloat(mCell[3]) * mul).toFixed(6));
        i++;
        continue;
      }
      if (/^\s*loop_\s*$/.test(ln)){
        let j = i + 1;
        const headers = [];
        while (j < lines.length && /^\s*_/.test(lines[j])){
          headers.push(lines[j].trim());
          j++;
        }
        const isAtomLoop = headers.some(h => h === '_atom_site_fract_x');
        if (!isAtomLoop){
          for (let k = i; k < j; k++) out.push(lines[k]);
          i = j;
          continue;
        }
        out.push(lines[i]);
        for (let k = i + 1; k < j; k++) out.push(lines[k]);

        const iSym = headers.indexOf('_atom_site_type_symbol');
        const iLbl = headers.indexOf('_atom_site_label');
        const iFx = headers.indexOf('_atom_site_fract_x');
        const iFy = headers.indexOf('_atom_site_fract_y');
        const iFz = headers.indexOf('_atom_site_fract_z');
        const iChg = headers.indexOf('_atom_site_charge');

        const baseAtoms = [];
        while (j < lines.length){
          const row = lines[j].trim();
          if (!row || /^(_|loop_|data_|#)/.test(row)) break;
          const tok = row.split(/\s+/);
          if (tok.length >= Math.max(iFx, iFy, iFz) + 1){
            const elem = iSym >= 0 ? tok[iSym] : tok[0].replace(/\d+$/, '');
            baseAtoms.push({
              elem,
              fx: parseFloat(tok[iFx]),
              fy: parseFloat(tok[iFy]),
              fz: parseFloat(tok[iFz]),
              chg: iChg >= 0 && tok[iChg] != null ? tok[iChg] : '0.00000'
            });
          }
          j++;
        }

        let seq = 0;
        for (let ic = 0; ic < nc; ic++){
          for (let ib = 0; ib < nb; ib++){
            for (let ia = 0; ia < na; ia++){
              for (const at of baseAtoms){
                const fx = ((at.fx + ia) / na).toFixed(9);
                const fy = ((at.fy + ib) / nb).toFixed(9);
                const fz = ((at.fz + ic) / nc).toFixed(9);
                const rowOut = new Array(headers.length).fill('0');
                if (iLbl >= 0) rowOut[iLbl] = `${at.elem}${seq++}`.padEnd(18);
                if (iSym >= 0) rowOut[iSym] = at.elem.padEnd(5);
                if (iFx >= 0) rowOut[iFx] = fx.padStart(12);
                if (iFy >= 0) rowOut[iFy] = fy.padStart(12);
                if (iFz >= 0) rowOut[iFz] = fz.padStart(12);
                if (iChg >= 0) rowOut[iChg] = String(at.chg).padStart(9);
                out.push(rowOut.join(' '));
              }
            }
          }
        }
        i = j;
        continue;
      }
      out.push(ln);
      i++;
    }
    return out.join('\n');
  }

  const _m3d = {
    key: null,
    cell: [2, 2, 1],
    style: 'stick',
    hideH: true,
    showBox: true,
    view: 'pore',
    viewer: null,
    ready: false
  };

  function ensure3dDialogShell(){
    const dlg = document.getElementById('mol3dDlg');
    if (!dlg) return null;
    if (dlg.dataset.built === '1') return dlg;
    dlg.dataset.built = '1';
    dlg.innerHTML = `
      <div class="xdlg-hd">
        <div class="xdlg-title">
          <h3 id="mol3dTitle">3D 晶体孔道预览</h3>
          <span class="xdlg-sub" id="mol3dMeta"></span>
        </div>
        <button type="button" class="cdlg-x" id="mol3dClose" aria-label="关闭">✕</button>
      </div>
      <div class="xdlg-bar" id="mol3dBar">
        <div class="xgrp">
          <span class="xglbl">超胞</span>
          <button type="button" class="xbtn" data-sc="1,1,1">1×1×1</button>
          <button type="button" class="xbtn on" data-sc="2,2,1">2×2×1</button>
          <button type="button" class="xbtn" data-sc="2,2,3">2×2×3</button>
        </div>
        <div class="xgrp">
          <span class="xglbl">视角</span>
          <button type="button" class="xbtn on" data-vp="pore">沿 c 轴看孔道</button>
          <button type="button" class="xbtn" data-vp="side">侧看 AA 堆叠</button>
        </div>
        <div class="xgrp">
          <span class="xglbl">样式</span>
          <button type="button" class="xbtn on" data-st="stick">棒状</button>
          <button type="button" class="xbtn" data-st="bs">球棍</button>
          <button type="button" class="xbtn" data-st="sphere">球体</button>
        </div>
        <div class="xgrp">
          <button type="button" class="xbtn on" id="m3dHideH">隐藏 H</button>
          <button type="button" class="xbtn on" id="m3dBox">晶胞框</button>
          <button type="button" class="xbtn acc" id="m3dPng">保存 PNG</button>
        </div>
      </div>
      <div class="mol3d-stage" id="mol3dStage">
        <div class="mol3d-host" id="mol3dHost"></div>
        <div class="mol3d-overlay" id="mol3dOverlay">正在按需载入 3D 引擎与骨架数据…</div>
      </div>
      <div class="xdlg-ft">
        <span class="hint" id="mol3dHint" style="margin:0">左键拖转 · 滚轮缩放 · 右键平移。层间距 c = 3.60 Å 为 pyCOFBuilder 默认值，仅供孔道与拓扑观察。</span>
        <span class="mol3d-atoms" id="mol3dAtoms"></span>
      </div>`;

    dlg.querySelector('#mol3dClose').onclick = () => dlg.close();
    dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
    dlg.querySelectorAll('[data-sc]').forEach(btn => {
      btn.onclick = () => {
        _m3d.cell = btn.dataset.sc.split(',').map(Number);
        dlg.querySelectorAll('[data-sc]').forEach(b => b.classList.toggle('on', b === btn));
        render3dModel();
      };
    });
    dlg.querySelectorAll('[data-vp]').forEach(btn => {
      btn.onclick = () => {
        _m3d.view = btn.dataset.vp;
        dlg.querySelectorAll('[data-vp]').forEach(b => b.classList.toggle('on', b === btn));
        apply3dCamera();
      };
    });
    dlg.querySelectorAll('[data-st]').forEach(btn => {
      btn.onclick = () => {
        _m3d.style = btn.dataset.st;
        dlg.querySelectorAll('[data-st]').forEach(b => b.classList.toggle('on', b === btn));
        apply3dStyle();
      };
    });
    dlg.querySelector('#m3dHideH').onclick = () => {
      _m3d.hideH = !_m3d.hideH;
      dlg.querySelector('#m3dHideH').classList.toggle('on', _m3d.hideH);
      apply3dStyle();
    };
    dlg.querySelector('#m3dBox').onclick = () => {
      _m3d.showBox = !_m3d.showBox;
      dlg.querySelector('#m3dBox').classList.toggle('on', _m3d.showBox);
      render3dModel();
    };
    dlg.querySelector('#m3dPng').onclick = () => {
      if (!_m3d.viewer) return;
      try {
        const uri = _m3d.viewer.pngURI();
        const a = document.createElement('a');
        a.href = uri;
        a.download = (_m3d.key ? _m3d.key.replace('|', '_') : 'COF') + '_3D.png';
        document.body.appendChild(a);
        a.click();
        a.remove();
        _toast('已保存 3D 骨架 PNG 截图');
      } catch(e){
        _toast('截图导出失败：' + e.message);
      }
    };
    return dlg;
  }

  function apply3dStyle(){
    const v = _m3d.viewer;
    if (!v) return;
    const isLight = _theme() === 'light';
    v.setBackgroundColor(isLight ? '#f8fafc' : '#0b0f17', 1);
    const cColor = isLight ? '#475569' : '#cbd5e1';
    const colors = {
      C: cColor, H: isLight ? '#94a3b8' : '#64748b',
      N: isLight ? '#2563eb' : '#60a5fa', O: isLight ? '#dc2626' : '#f87171',
      S: isLight ? '#d97706' : '#fbbf24', B: '#f472b6', F: '#2dd4bf', Cl: '#4ade80', Br: '#fb923c'
    };
    const colorscheme = { prop: 'elem', map: colors };
    let stObj;
    if (_m3d.style === 'bs') stObj = { stick: { radius: 0.16, colorscheme }, sphere: { scale: 0.28, colorscheme } };
    else if (_m3d.style === 'sphere') stObj = { sphere: { scale: 0.55, colorscheme } };
    else stObj = { stick: { radius: 0.15, colorscheme } };

    v.setStyle({}, {});
    if (_m3d.hideH){
      v.setStyle({ elem: 'H' }, { hidden: true });
      v.setStyle({ not: { elem: 'H' } }, stObj);
    } else {
      v.setStyle({}, stObj);
    }
    v.render();
  }

  function apply3dCamera(){
    const v = _m3d.viewer;
    if (!v) return;
    v.zoomTo();
    if (_m3d.view === 'side'){
      v.rotate(80, { x: 1, y: 0.12, z: 0 });
      v.zoom(0.92);
    } else {
      v.zoom(0.96);
    }
    v.render();
  }

  function render3dModel(){
    const rec = _recipes()[_m3d.key];
    const overlay = document.getElementById('mol3dOverlay');
    const atomsEl = document.getElementById('mol3dAtoms');
    if (!rec || !_m3d.viewer) return;
    const raw = _cifDb()[rec.name];
    if (!raw){
      if (overlay){ overlay.style.display = 'flex'; overlay.textContent = 'CIF 文本未找到'; }
      return;
    }
    const [na, nb, nc] = _m3d.cell;
    const cifTxt = expandCifSupercell(raw, na, nb, nc);
    const v = _m3d.viewer;
    v.clear();
    const m = v.addModel(cifTxt, 'cif');
    if (_m3d.showBox && m){
      v.addUnitCell(m, {
        box: { color: _theme() === 'light' ? '#0d9488' : '#2dd4bf', linewidth: 1.6 }
      });
    }
    apply3dStyle();
    apply3dCamera();
    if (overlay) overlay.style.display = 'none';
    if (atomsEl){
      const totalAtoms = rec.n * na * nb * nc;
      atomsEl.textContent = `${na}×${nb}×${nc} 超胞 · ${totalAtoms} 原子`;
    }
  }

  async function open3dModal(key){
    const rec = _recipes()[key];
    if (!rec) return;
    const dlg = ensure3dDialogShell();
    if (!dlg) return;
    _m3d.key = key;
    const ms = key.split('|').map(id => _monomers().find(m => m.id === id)).filter(Boolean);
    const pairLabel = ms.length === 2 ? `${ms[0].abbr} + ${ms[1].abbr}` : rec.name;
    dlg.querySelector('#mol3dTitle').textContent = `${pairLabel} · 3D 晶体孔道`;
    const poreTxt = rec.lcd != null ? ` · LCD ${rec.lcd} Å · SA ${rec.sa} m²/g` : '';
    dlg.querySelector('#mol3dMeta').textContent = `${rec.sg} · ${rec.cell}${poreTxt}`;
    const hint3d = dlg.querySelector('#mol3dHint');
    if (hint3d){
      hint3d.textContent = rec.opt
        ? `左键拖转 · 滚轮缩放 · 右键平移。已通过 Colab GPU ${rec.opt}（含 D3 色散）全晶胞弛豫（c = ${rec.c_opt ?? '—'} Å）。`
        : '左键拖转 · 滚轮缩放 · 右键平移。层间距 c = 3.60 Å 为 pyCOFBuilder 默认值，仅供孔道与拓扑观察。';
    }
    const overlay = dlg.querySelector('#mol3dOverlay');
    overlay.style.display = 'flex';
    overlay.innerHTML = '正在按需载入 3D 引擎与骨架数据…';
    if (!dlg.open) dlg.showModal();

    try{
      const waitCif = typeof loadCifDb === 'function' ? loadCifDb() : Promise.resolve();
      await Promise.all([load3Dmol(), waitCif]);
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      const host = dlg.querySelector('#mol3dHost');
      if (!_m3d.viewer){
        const testC = document.createElement('canvas');
        const hasGl = !!(testC.getContext('webgl2') || testC.getContext('webgl') || testC.getContext('experimental-webgl'));
        if (!hasGl) throw new Error('当前浏览器环境未开启 WebGL 硬件渲染，请直接下载 CIF 后用 VESTA 查看');
        _m3d.viewer = global.$3Dmol.createViewer(host, {
          backgroundColor: _theme() === 'light' ? '#f8fafc' : '#0b0f17',
          antialias: true
        });
      } else {
        _m3d.viewer.resize();
      }
      render3dModel();
    } catch(e){
      overlay.style.display = 'flex';
      overlay.innerHTML = `<div style="text-align:center;max-width:420px;line-height:1.7">
        <div style="color:var(--r-tx);font-weight:600;margin-bottom:6px">3D 渲染未启动</div>
        <div style="font-size:12px;color:var(--tx2);margin-bottom:10px">${_esc(e.message)}</div>
        <button type="button" class="cifbtn" style="width:auto;display:inline-flex;padding:7px 14px" id="m3dFallbackCif">⤓ 直接下载 CIF</button>
      </div>`;
      const fb = overlay.querySelector('#m3dFallbackCif');
      if (fb) fb.onclick = () => {
        if (typeof downloadCif === 'function'){
          const fakeBtn = document.createElement('button');
          fakeBtn.dataset.cif = key;
          downloadCif(fakeBtn);
        }
      };
    }
  }

  /* ========================================================================
   * 2. 模拟 PXRD 谱图生成 & 实测叠加对比工作台
   * ======================================================================== */
  function pxrdProfile(peaks, xMin, xMax, fwhm, nPts){
    peaks = peaks || [];
    fwhm = Math.max(0.05, Number(fwhm) || 0.35);
    nPts = nPts || 600;
    const step = (xMax - xMin) / (nPts - 1);
    const xs = new Array(nPts);
    const ys = new Float64Array(nPts);
    const ln2_4 = 4 * Math.LN2;
    const invH2 = 1 / (fwhm * fwhm);
    const cutoff = Math.max(4, 7 * fwhm);

    for (let i = 0; i < nPts; i++) xs[i] = xMin + i * step;
    for (let k = 0; k < peaks.length; k++){
      const x0 = peaks[k][0], amp = peaks[k][1];
      if (x0 < xMin - cutoff || x0 > xMax + cutoff || amp <= 0) continue;
      const i0 = Math.max(0, Math.floor((x0 - cutoff - xMin) / step));
      const i1 = Math.min(nPts - 1, Math.ceil((x0 + cutoff - xMin) / step));
      for (let i = i0; i <= i1; i++){
        const dx = xs[i] - x0;
        const u = dx * dx * invH2;
        const g = Math.exp(-ln2_4 * u);
        const l = 1 / (1 + 4 * u);
        ys[i] += amp * (0.5 * g + 0.5 * l);
      }
    }
    let maxY = 0;
    for (let i = 0; i < nPts; i++) if (ys[i] > maxY) maxY = ys[i];
    const norm = maxY > 0 ? 100 / maxY : 0;
    const out = new Array(nPts);
    for (let i = 0; i < nPts; i++) out[i] = { x: xs[i], y: ys[i] * norm };
    return out;
  }

  function pxrdMiniSvg(recName, pairKey){
    const peaks = _pxrdDb()[recName];
    if (!peaks || !peaks.length) return '';
    const xMin = 2, xMax = 30;
    const prof = pxrdProfile(peaks, xMin, xMax, 0.38, 280);
    const W = 340, H = 104, padL = 24, padR = 8, padT = 18, padB = 18;
    const pw = W - padL - padR, ph = H - padT - padB;
    const px = x => padL + ((x - xMin) / (xMax - xMin)) * pw;
    const py = y => padT + ph - (y / 100) * ph;

    let dPath = '';
    for (let i = 0; i < prof.length; i++){
      dPath += (i ? 'L' : 'M') + px(prof[i].x).toFixed(1) + ',' + py(prof[i].y).toFixed(1);
    }
    const areaPath = dPath + `L${px(xMax).toFixed(1)},${py(0).toFixed(1)}L${px(xMin).toFixed(1)},${py(0).toFixed(1)}Z`;

    // Pick top 4 non-overlapping peaks in 2..30 deg
    const cands = peaks.filter(p => p[0] >= xMin && p[0] <= xMax && p[1] >= 8)
      .slice().sort((a, b) => b[1] - a[1]);
    const placed = [];
    for (const pk of cands){
      if (placed.length >= 4) break;
      const xPx = px(pk[0]);
      if (placed.some(q => Math.abs(q.xPx - xPx) < 42)) continue;
      placed.push({ pk, xPx });
    }
    if (!placed.length && peaks[0]) placed.push({ pk: peaks[0], xPx: px(peaks[0][0]) });

    const ticks = [5, 10, 15, 20, 25, 30];
    const mainPk = peaks.reduce((a, b) => (b[1] > a[1] ? b : a), peaks[0]);

    return `<div class="pxrd-mini" data-pxrd="${_esc(pairKey || '')}" role="button" tabindex="0" title="点击展开完整模拟 PXRD 与实测谱图叠加对比">
      <div class="pxrd-mini-hd">
        <span>模拟 PXRD (Cu Kα)</span>
        <span class="pxrd-mini-meta">主峰 ${mainPk[0].toFixed(2)}° (${_esc(mainPk[3])}, d=${mainPk[2].toFixed(1)} Å) · 点此叠图 ↗</span>
      </div>
      <svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" aria-label="模拟 PXRD 谱图预览">
        <line x1="${padL}" y1="${padT+ph}" x2="${W-padR}" y2="${padT+ph}" stroke="var(--line2)" stroke-width="1"/>
        ${ticks.map(t => `<g>
          <line x1="${px(t).toFixed(1)}" y1="${padT+ph}" x2="${px(t).toFixed(1)}" y2="${padT+ph+3}" stroke="var(--line2)" stroke-width="1"/>
          <text x="${px(t).toFixed(1)}" y="${H-3}" font-size="8.5" fill="var(--tx3)" text-anchor="middle" font-family="ui-monospace,Menlo,monospace">${t}°</text>
        </g>`).join('')}
        ${peaks.filter(p => p[0] >= xMin && p[0] <= xMax).map(p =>
          `<line x1="${px(p[0]).toFixed(1)}" y1="${padT+ph}" x2="${px(p[0]).toFixed(1)}" y2="${py(p[1]*0.85).toFixed(1)}" stroke="var(--acc)" stroke-opacity=".28" stroke-width="1"/>`
        ).join('')}
        <path d="${areaPath}" fill="var(--acc)" fill-opacity=".12"/>
        <path d="${dPath}" fill="none" stroke="var(--acc)" stroke-width="1.5" stroke-linejoin="round"/>
        ${placed.map(({ pk, xPx }) => {
          const yTop = Math.max(padT + 2, py(pk[1]) - 3);
          const anchor = xPx > W - 36 ? 'end' : xPx < padL + 22 ? 'start' : 'middle';
          return `<text x="${xPx.toFixed(1)}" y="${yTop.toFixed(1)}" font-size="8" fill="var(--acc-tx)" text-anchor="${anchor}" font-family="ui-monospace,Menlo,monospace">(${_esc(pk[3])}) ${pk[0].toFixed(1)}°</text>`;
        }).join('')}
      </svg>
    </div>`;
  }

  function subtractRollingBaseline(pts, winDeg){
    if (!pts || pts.length < 5) return pts || [];
    const half = (winDeg || 2.5) / 2;
    const rawMin = new Array(pts.length);
    for (let i = 0; i < pts.length; i++){
      const xi = pts[i].x;
      let mn = pts[i].y;
      for (let j = i; j >= 0 && xi - pts[j].x <= half; j--) if (pts[j].y < mn) mn = pts[j].y;
      for (let j = i + 1; j < pts.length && pts[j].x - xi <= half; j++) if (pts[j].y < mn) mn = pts[j].y;
      rawMin[i] = mn;
    }
    // Smooth the lower envelope slightly
    const out = new Array(pts.length);
    for (let i = 0; i < pts.length; i++){
      const xi = pts[i].x;
      let sum = 0, cnt = 0;
      for (let j = i; j >= 0 && xi - pts[j].x <= half * 0.6; j--){ sum += rawMin[j]; cnt++; }
      for (let j = i + 1; j < pts.length && pts[j].x - xi <= half * 0.6; j++){ sum += rawMin[j]; cnt++; }
      const bkg = cnt ? sum / cnt : rawMin[i];
      out[i] = { x: xi, y: Math.max(0, pts[i].y - bkg) };
    }
    return out;
  }

  function interpolateAt(pts, x){
    if (!pts || !pts.length) return 0;
    if (x <= pts[0].x) return pts[0].y;
    if (x >= pts[pts.length - 1].x) return pts[pts.length - 1].y;
    let lo = 0, hi = pts.length - 1;
    while (lo + 1 < hi){
      const mid = (lo + hi) >> 1;
      if (pts[mid].x <= x) lo = mid; else hi = mid;
    }
    const dx = pts[hi].x - pts[lo].x;
    if (dx <= 0) return pts[lo].y;
    const t = (x - pts[lo].x) / dx;
    return pts[lo].y + t * (pts[hi].y - pts[lo].y);
  }

  const _px = {
    key: null,
    xMin: 2,
    xMax: 35,
    fwhm: 0.35,
    mode: 'stack',
    shift: 0,
    debase: false,
    expRaw: '',
    expPts: null,
    expName: '',
    lastSvg: ''
  };

  function makeSyntheticExpPxrd(peaks){
    // Realistic noisy + low-angle amorphous hump + +0.08 deg shift COF PXRD trace
    const rows = ['# Simulated demo experimental COF PXRD trace (2theta, intensity_cps)'];
    const prof = pxrdProfile(peaks, 2, 35, 0.48, 661); // 0.05 deg step
    for (let i = 0; i < prof.length; i++){
      const x = 2 + i * 0.05;
      // Shifted peak trace by reading prof near x - 0.08
      const xSrc = x - 0.08;
      let idx = (xSrc - 2) / 0.05;
      idx = Math.max(0, Math.min(prof.length - 1.001, idx));
      const i0 = Math.floor(idx), t = idx - i0;
      const sig = prof[i0].y * (1 - t) + prof[i0 + 1].y * t;
      const hump = 28 * Math.exp(-Math.pow((x - 21.5) / 7.5, 2)) + 12 * Math.exp(-x / 6);
      const noise = (Math.sin(i * 12.9898) * 43758.5453) % 1;
      const cps = Math.max(5, Math.round(sig * 32 + hump * 22 + Math.abs(noise) * 35));
      rows.push(`${x.toFixed(2)},${cps}`);
    }
    return rows.join('\n');
  }

  function processExpPxrd(){
    if (!_px.expPts || !_px.expPts.length) return null;
    const shifted = _px.expPts.map(p => ({ x: p.x + _px.shift, y: p.y }));
    const cleaned = _px.debase ? subtractRollingBaseline(shifted, 2.5) : shifted;
    const inWin = cleaned.filter(p => p.x >= _px.xMin && p.x <= _px.xMax);
    const src = inWin.length ? inWin : cleaned;
    let mn = Infinity, mx = -Infinity;
    for (const p of src){ if (p.y < mn) mn = p.y; if (p.y > mx) mx = p.y; }
    const floor = _px.debase ? 0 : Math.min(mn, 0);
    const span = Math.max(1e-9, mx - floor);
    return cleaned.map(p => ({ x: p.x, y: ((p.y - floor) / span) * 100 }));
  }

  function computePxrdMatch(peaks, expNorm){
    if (!expNorm || !expNorm.length || !peaks.length) return null;
    const cand = peaks.filter(p => p[1] >= 10).slice(0, 5);
    const targets = cand.length ? cand : peaks.slice(0, 3);
    let hits = 0, sumAbs = 0;
    const details = [];
    for (const pk of targets){
      const t0 = pk[0];
      const slice = expNorm.filter(p => p.x >= t0 - 0.35 && p.x <= t0 + 0.35);
      if (!slice.length){ details.push({ sim: t0, hkl: pk[3], hit: false }); continue; }
      let best = slice[0];
      for (const p of slice) if (p.y > best.y) best = p;
      // Baseline outside peak edges
      const sideL = interpolateAt(expNorm, t0 - 0.65);
      const sideR = interpolateAt(expNorm, t0 + 0.65);
      const localFloor = (sideL + sideR) / 2;
      const prom = best.y - localFloor;
      const isHit = best.y >= 10 && prom >= 6;
      if (isHit){
        hits++;
        sumAbs += Math.abs(best.x - t0);
        details.push({ sim: t0, exp: best.x, hkl: pk[3], hit: true });
      } else {
        details.push({ sim: t0, hkl: pk[3], hit: false });
      }
    }
    return {
      hits,
      total: targets.length,
      meanErr: hits ? sumAbs / hits : null,
      details
    };
  }

  function ensurePxrdDialogShell(){
    const dlg = document.getElementById('pxrdDlg');
    if (!dlg) return null;
    if (dlg.dataset.built === '1') return dlg;
    dlg.dataset.built = '1';
    dlg.innerHTML = `
      <div class="xdlg-hd">
        <div class="xdlg-title">
          <h3 id="pxrdTitle">模拟 PXRD 与实测谱图对比</h3>
          <span class="xdlg-sub" id="pxrdMeta">Cu Kα (λ = 1.54184 Å) · 2θ 衍射模拟</span>
        </div>
        <button type="button" class="cdlg-x" id="pxrdClose" aria-label="关闭">✕</button>
      </div>
      <div class="xdlg-bar">
        <div class="xgrp">
          <span class="xglbl">范围</span>
          <button type="button" class="xbtn" data-pr="2,15">2°–15° 低角</button>
          <button type="button" class="xbtn on" data-pr="2,35">2°–35° 常用</button>
          <button type="button" class="xbtn" data-pr="1.5,40">1.5°–40° 全段</button>
        </div>
        <div class="xgrp">
          <span class="xglbl">半峰宽 <b id="pxFwhmV">0.35°</b></span>
          <input type="range" id="pxFwhm" min="0.15" max="1.00" step="0.05" value="0.35" style="width:92px">
        </div>
        <div class="xgrp" id="pxCompGrp" style="display:none">
          <button type="button" class="xbtn on" data-pm="stack">上下错开</button>
          <button type="button" class="xbtn" data-pm="over">直接叠加</button>
          <span class="xglbl" style="margin-left:4px">零点 <b id="pxShiftV">+0.00°</b></span>
          <input type="range" id="pxShift" min="-0.50" max="0.50" step="0.01" value="0" style="width:86px">
          <button type="button" class="xbtn" id="pxDebase">去背景</button>
        </div>
        <div class="xgrp">
          <button type="button" class="xbtn acc" id="pxExportSvg">导出 SVG</button>
        </div>
      </div>
      <div class="pxrd-body">
        <div class="pxrd-plot-wrap" id="pxrdPlotWrap"></div>
        <div class="pxrd-readout" id="pxrdReadout">将鼠标移入谱图查看实时 2θ、晶面间距 d 与相对强度</div>
        <div class="pxrd-exp-box">
          <div class="pxrd-exp-hd">
            <b>导入实验实测 PXRD（.txt / .csv / .xy / .dat，纯本地解析）</b>
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              <label class="xbtn" style="cursor:pointer">选择文件<input type="file" id="pxFile" accept=".txt,.csv,.tsv,.xy,.dat,.asc" hidden></label>
              <button type="button" class="xbtn" id="pxDemoBtn">载入演示实测谱</button>
              <button type="button" class="xbtn" id="pxClrExp" style="display:none">清除实测</button>
            </div>
          </div>
          <div class="pxrd-drop" id="pxDrop">
            <textarea id="pxPaste" rows="2" placeholder="可直接拖拽 XRD 数据文件到这里，或粘贴两列数据（2θ, 强度）：如 4.62, 1850"></textarea>
          </div>
          <div id="pxMatchMsg"></div>
        </div>
        <details class="rxdet" style="margin-top:8px">
          <summary><span class="sum-l">模拟特征峰位表（前 15 强峰）</span><span class="sum-meta" id="pxPkCnt"></span></summary>
          <div class="rxdet-body" id="pxPkTable" style="padding-top:6px"></div>
        </details>
      </div>
      <div class="xdlg-ft">
        <span class="hint" id="pxrdHint" style="margin:0">模拟谱采用 pseudo-Voigt 展宽（Cu Kα, λ = 1.54184 Å）。P1 模型的 c 轴为 3.60 Å 默认值，(001) 峰位仅供参考。</span>
      </div>`;

    dlg.querySelector('#pxrdClose').onclick = () => dlg.close();
    dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
    dlg.querySelectorAll('[data-pr]').forEach(btn => {
      btn.onclick = () => {
        const [a, b] = btn.dataset.pr.split(',').map(Number);
        _px.xMin = a; _px.xMax = b;
        dlg.querySelectorAll('[data-pr]').forEach(x => x.classList.toggle('on', x === btn));
        renderPxrdModalPlot();
      };
    });
    dlg.querySelector('#pxFwhm').oninput = e => {
      _px.fwhm = parseFloat(e.target.value) || 0.35;
      dlg.querySelector('#pxFwhmV').textContent = _px.fwhm.toFixed(2) + '°';
      renderPxrdModalPlot();
    };
    dlg.querySelectorAll('[data-pm]').forEach(btn => {
      btn.onclick = () => {
        _px.mode = btn.dataset.pm;
        dlg.querySelectorAll('[data-pm]').forEach(x => x.classList.toggle('on', x === btn));
        renderPxrdModalPlot();
      };
    });
    dlg.querySelector('#pxShift').oninput = e => {
      _px.shift = parseFloat(e.target.value) || 0;
      dlg.querySelector('#pxShiftV').textContent = (_px.shift >= 0 ? '+' : '') + _px.shift.toFixed(2) + '°';
      renderPxrdModalPlot();
    };
    dlg.querySelector('#pxDebase').onclick = () => {
      _px.debase = !_px.debase;
      dlg.querySelector('#pxDebase').classList.toggle('on', _px.debase);
      renderPxrdModalPlot();
    };
    const loadExpText = (txt, label) => {
      const parsed = parseTwoColData(txt);
      if (parsed.pts.length < 5){
        _toast('未能识别有效两列 PXRD 数据（至少需要 5 个数据点）');
        return;
      }
      _px.expRaw = txt;
      _px.expPts = parsed.pts;
      _px.expName = label || '实测数据';
      renderPxrdModalPlot();
    };
    dlg.querySelector('#pxFile').onchange = e => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      const rd = new FileReader();
      rd.onload = () => loadExpText(rd.result, f.name);
      rd.readAsText(f);
      e.target.value = '';
    };
    const drop = dlg.querySelector('#pxDrop');
    drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('drag'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('drag'));
    drop.addEventListener('drop', e => {
      e.preventDefault();
      drop.classList.remove('drag');
      const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f){
        const rd = new FileReader();
        rd.onload = () => loadExpText(rd.result, f.name);
        rd.readAsText(f);
      }
    });
    let pasteT = null;
    dlg.querySelector('#pxPaste').addEventListener('input', e => {
      clearTimeout(pasteT);
      const val = e.target.value;
      pasteT = setTimeout(() => {
        if (!val.trim()) return;
        const parsed = parseTwoColData(val);
        if (parsed.pts.length >= 5) loadExpText(val, '粘贴实测谱');
      }, 260);
    });
    dlg.querySelector('#pxDemoBtn').onclick = () => {
      const rec = _recipes()[_px.key];
      const peaks = rec ? _pxrdDb()[rec.name] : null;
      if (!peaks) return;
      const txt = makeSyntheticExpPxrd(peaks);
      dlg.querySelector('#pxPaste').value = txt.split('\n').slice(0, 6).join('\n') + '\n...';
      loadExpText(txt, '演示实测谱（含非晶鼓包与 +0.08° 零点漂移）');
      _toast('已载入演示实测 PXRD（试试微调“零点”或点“去背景”）');
    };
    dlg.querySelector('#pxClrExp').onclick = () => {
      _px.expRaw = ''; _px.expPts = null; _px.expName = ''; _px.shift = 0;
      dlg.querySelector('#pxShift').value = 0;
      dlg.querySelector('#pxShiftV').textContent = '+0.00°';
      dlg.querySelector('#pxPaste').value = '';
      renderPxrdModalPlot();
    };
    dlg.querySelector('#pxExportSvg').onclick = () => {
      if (!_px.lastSvg) return;
      const rec = _recipes()[_px.key];
      const fn = (_px.key ? _px.key.replace('|', '_') : (rec ? rec.name : 'COF')) + '_PXRD.svg';
      triggerBlobDownload(new Blob([_px.lastSvg], { type: 'image/svg+xml;charset=utf-8' }), fn);
      _toast(`已导出 ${fn}`);
    };
    return dlg;
  }

  function renderPxrdModalPlot(){
    const dlg = document.getElementById('pxrdDlg');
    if (!dlg || !_px.key) return;
    const rec = _recipes()[_px.key];
    const peaks = rec ? _pxrdDb()[rec.name] : null;
    if (!peaks) return;

    const expNorm = processExpPxrd();
    const hasExp = !!(expNorm && expNorm.length);
    dlg.querySelector('#pxCompGrp').style.display = hasExp ? 'flex' : 'none';
    dlg.querySelector('#pxClrExp').style.display = hasExp ? 'inline-flex' : 'none';

    const xMin = _px.xMin, xMax = _px.xMax;
    const prof = pxrdProfile(peaks, xMin, xMax, _px.fwhm, 760);
    const W = 740, H = hasExp && _px.mode === 'stack' ? 320 : 270;
    const padL = 44, padR = 16, padT = 22, padB = 34;
    const pw = W - padL - padR, ph = H - padT - padB;
    const px = x => padL + ((x - xMin) / (xMax - xMin)) * pw;

    const mapSimY = v => {
      if (hasExp && _px.mode === 'stack') return padT + ph - (v / 100) * (ph * 0.44);
      return padT + ph - (v / 100) * ph;
    };
    const simBaseY = mapSimY(0);
    const mapExpY = v => {
      if (_px.mode === 'stack') return padT + ph * 0.48 - (v / 100) * (ph * 0.44);
      return padT + ph - (v / 100) * ph;
    };

    const isLight = _theme() === 'light';
    const cBg = isLight ? '#ffffff' : '#0e131e';
    const cGrid = isLight ? '#e2e8f0' : '#222b3d';
    const cAxis = isLight ? '#94a3b8' : '#465572';
    const cTxt = isLight ? '#475569' : '#94a3b8';
    const cSim = isLight ? '#0d9488' : '#2dd4bf';
    const cExp = isLight ? '#d97706' : '#fbbf24';

    let simPath = '';
    for (let i = 0; i < prof.length; i++){
      simPath += (i ? 'L' : 'M') + px(prof[i].x).toFixed(1) + ',' + mapSimY(prof[i].y).toFixed(1);
    }

    let expPath = '';
    if (hasExp){
      const visExp = expNorm.filter(p => p.x >= xMin && p.x <= xMax);
      // Downsample if > 1400 pts for crisp responsive SVG
      const stride = Math.max(1, Math.floor(visExp.length / 1000));
      for (let i = 0; i < visExp.length; i += stride){
        expPath += (i ? 'L' : 'M') + px(visExp[i].x).toFixed(1) + ',' + mapExpY(visExp[i].y).toFixed(1);
      }
    }

    // Peak labels (non-overlapping top 8)
    const labelCands = peaks.filter(p => p[0] >= xMin && p[0] <= xMax && p[1] >= 4)
      .slice().sort((a, b) => b[1] - a[1]);
    const placed = [];
    for (const pk of labelCands){
      if (placed.length >= 8) break;
      const xPx = px(pk[0]);
      if (placed.some(q => Math.abs(q.xPx - xPx) < 48)) continue;
      placed.push({ pk, xPx });
    }

    const stepTick = (xMax - xMin) <= 15 ? 2 : 5;
    const ticks = [];
    for (let t = Math.ceil(xMin / stepTick) * stepTick; t <= xMax + 0.001; t += stepTick){
      ticks.push(Number(t.toFixed(1)));
    }

    const svgStr = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" id="pxModalSvg" style="display:block;border-radius:8px;background:${cBg}">
      <rect x="0" y="0" width="${W}" height="${H}" fill="${cBg}" rx="8"/>
      ${ticks.map(t => `<g>
        <line x1="${px(t).toFixed(1)}" y1="${padT}" x2="${px(t).toFixed(1)}" y2="${padT+ph}" stroke="${cGrid}" stroke-width="1"/>
        <text x="${px(t).toFixed(1)}" y="${H-10}" font-size="10" fill="${cTxt}" text-anchor="middle" font-family="ui-monospace,Menlo,monospace">${t}°</text>
      </g>`).join('')}
      <text x="${W/2}" y="${H-1}" font-size="10" fill="${cTxt}" text-anchor="middle" font-family="sans-serif">2θ (deg, Cu Kα)</text>
      <text x="12" y="${H/2}" font-size="10" fill="${cTxt}" text-anchor="middle" transform="rotate(-90 12 ${H/2})" font-family="sans-serif">相对强度 (%)</text>
      <line x1="${padL}" y1="${simBaseY.toFixed(1)}" x2="${W-padR}" y2="${simBaseY.toFixed(1)}" stroke="${cAxis}" stroke-width="1"/>
      ${peaks.filter(p => p[0] >= xMin && p[0] <= xMax).map(p =>
        `<line x1="${px(p[0]).toFixed(1)}" y1="${simBaseY.toFixed(1)}" x2="${px(p[0]).toFixed(1)}" y2="${mapSimY(p[1]*0.9).toFixed(1)}" stroke="${cSim}" stroke-opacity=".26" stroke-width="1.2"/>`
      ).join('')}
      <path d="${simPath}" fill="none" stroke="${cSim}" stroke-width="1.75" stroke-linejoin="round"/>
      ${placed.map(({ pk, xPx }) => {
        const yTop = Math.max(padT + 10, mapSimY(pk[1]) - 5);
        return `<text x="${xPx.toFixed(1)}" y="${yTop.toFixed(1)}" font-size="9.5" fill="${cSim}" text-anchor="middle" font-family="ui-monospace,Menlo,monospace">(${_esc(pk[3])}) ${pk[0].toFixed(2)}°</text>`;
      }).join('')}
      ${hasExp ? `
        ${_px.mode === 'stack' ? `<line x1="${padL}" y1="${mapExpY(0).toFixed(1)}" x2="${W-padR}" y2="${mapExpY(0).toFixed(1)}" stroke="${cAxis}" stroke-dasharray="3 3" stroke-opacity=".6"/>` : ''}
        <path d="${expPath}" fill="none" stroke="${cExp}" stroke-width="1.5" stroke-linejoin="round" stroke-opacity=".92"/>
        <text x="${W-padR-6}" y="${padT+12}" font-size="10" fill="${cExp}" text-anchor="end" font-family="sans-serif">● 实测（${_px.expPts.length} 点）</text>
        <text x="${W-padR-6}" y="${simBaseY - 8}" font-size="10" fill="${cSim}" text-anchor="end" font-family="sans-serif">● 模拟 (${_esc(rec.sg)})</text>
      ` : `
        <text x="${W-padR-6}" y="${padT+12}" font-size="10" fill="${cSim}" text-anchor="end" font-family="sans-serif">● 模拟 PXRD（Cu Kα）</text>
      `}
      <line id="pxCrossX" x1="0" y1="${padT}" x2="0" y2="${padT+ph}" stroke="${cTxt}" stroke-dasharray="3 3" stroke-opacity="0" stroke-width="1"/>
    </svg>`;

    _px.lastSvg = svgStr;
    const wrap = dlg.querySelector('#pxrdPlotWrap');
    wrap.innerHTML = svgStr;

    const svgEl = wrap.querySelector('svg');
    const crossX = wrap.querySelector('#pxCrossX');
    const readout = dlg.querySelector('#pxrdReadout');
    svgEl.addEventListener('mousemove', e => {
      const rect = svgEl.getBoundingClientRect();
      const sx = ((e.clientX - rect.left) / rect.width) * W;
      if (sx < padL || sx > W - padR){ crossX.setAttribute('stroke-opacity', '0'); return; }
      const tth = xMin + ((sx - padL) / pw) * (xMax - xMin);
      const dSp = LAMBDA_CUKA / (2 * Math.sin((tth / 2) * Math.PI / 180));
      const simVal = interpolateAt(prof, tth);
      const expVal = hasExp ? interpolateAt(expNorm, tth) : null;
      crossX.setAttribute('x1', sx.toFixed(1));
      crossX.setAttribute('x2', sx.toFixed(1));
      crossX.setAttribute('stroke-opacity', '0.55');
      readout.innerHTML = `<b>2θ = ${tth.toFixed(2)}°</b> · d = ${dSp.toFixed(2)} Å · 模拟强度 ${simVal.toFixed(1)}%`
        + (expVal != null ? ` · 实测强度 ${expVal.toFixed(1)}%` : '');
    });
    svgEl.addEventListener('mouseleave', () => {
      crossX.setAttribute('stroke-opacity', '0');
    });

    // Match summary when experimental trace present
    const matchBox = dlg.querySelector('#pxMatchMsg');
    if (hasExp){
      const m = computePxrdMatch(peaks, expNorm);
      const cls = m.hits >= Math.max(2, m.total - 1) ? 'g' : m.hits > 0 ? 'y' : 'r';
      matchBox.innerHTML = `<div class="msg ${cls}" style="margin-top:8px">
        <b>低角度主峰匹配：${m.hits} / ${m.total}</b>${m.meanErr != null ? `（平均偏差 ${m.meanErr.toFixed(2)}°` + (_px.shift ? `，已含零点微调 ${_px.shift>=0?'+':''}${_px.shift.toFixed(2)}°` : '') + '）' : ''}
        <span class="fx">${m.details.map(d => `(${_esc(d.hkl)}) 模拟 ${d.sim.toFixed(2)}° → ${d.hit ? `实测 ${d.exp.toFixed(2)}° ✓` : '未检出'}`).join('　|　')}</span>
      </div>`;
    } else {
      matchBox.innerHTML = '';
    }

    // Peak table (Top 15 by intensity, listed in 2theta order)
    const top15 = peaks.slice().sort((a, b) => b[1] - a[1]).slice(0, 15).sort((a, b) => a[0] - b[0]);
    dlg.querySelector('#pxPkCnt').textContent = `共 ${peaks.length} 个特征峰（显示前 ${top15.length}）`;
    dlg.querySelector('#pxPkTable').innerHTML = `<div class="pk-tbl">
      <div class="pk-tr pk-th"><span>2θ (°)</span><span>d (Å)</span><span>相对强度</span><span>晶面 (hkl)</span></div>
      ${top15.map(p => `<div class="pk-tr"><span>${p[0].toFixed(2)}</span><span>${p[2].toFixed(2)}</span><span>${p[1].toFixed(1)}%</span><span>(${_esc(p[3])})</span></div>`).join('')}
    </div>`;
  }

  function openPxrdModal(key){
    const rec = _recipes()[key];
    if (!rec) return;
    if (!_pxrdDb()[rec.name]){
      _toast('该骨架暂未收录 PXRD 峰表');
      return;
    }
    const dlg = ensurePxrdDialogShell();
    if (!dlg) return;
    _px.key = key;
    const ms = key.split('|').map(id => _monomers().find(m => m.id === id)).filter(Boolean);
    const pairLabel = ms.length === 2 ? `${ms[0].abbr} + ${ms[1].abbr}` : rec.name;
    dlg.querySelector('#pxrdTitle').textContent = `${pairLabel} · 模拟 PXRD 与实测对比`;
    dlg.querySelector('#pxrdMeta').textContent = `${rec.sg} · ${rec.cell} · Cu Kα (λ = 1.54184 Å)`;
    const pHint = dlg.querySelector('#pxrdHint');
    if (pHint){
      pHint.textContent = rec.opt
        ? `模拟谱采用 pseudo-Voigt 展宽（Cu Kα, λ = 1.54184 Å），基于 Colab GPU ${rec.opt}（含 D3 色散）弛豫晶胞（c = ${rec.c_opt ?? '—'} Å）计算。`
        : '模拟谱采用 pseudo-Voigt 展宽（Cu Kα, λ = 1.54184 Å）。P1 模型的 c 轴为 3.60 Å 默认值，(001) 峰位仅供参考。';
    }
    renderPxrdModalPlot();
    if (!dlg.open) dlg.showModal();
  }

  /* ========================================================================
   * 3. 稀土/COF 荧光光谱自动标峰 + CIE 1931 色度图工作台
   * ======================================================================== */
  /* Exact CIE 1931 2-Degree Standard Observer (380–780 nm, 5 nm step) */
  const CIE_CMF_5NM = [
    [380,0.001368,0.000039,0.006450],[385,0.002236,0.000064,0.010550],
    [390,0.004243,0.000120,0.020050],[395,0.007650,0.000217,0.036210],
    [400,0.014310,0.000396,0.067850],[405,0.023190,0.000640,0.110200],
    [410,0.043510,0.001210,0.207400],[415,0.077630,0.002180,0.371300],
    [420,0.134380,0.004000,0.645600],[425,0.214770,0.007300,1.039050],
    [430,0.283900,0.011600,1.385600],[435,0.328500,0.016840,1.622960],
    [440,0.348280,0.023000,1.747060],[445,0.348060,0.029800,1.782600],
    [450,0.336200,0.038000,1.772110],[455,0.318700,0.048000,1.744100],
    [460,0.290800,0.060000,1.669200],[465,0.251100,0.073900,1.528100],
    [470,0.195360,0.090980,1.287640],[475,0.142100,0.112600,1.041900],
    [480,0.095640,0.139020,0.812950],[485,0.057950,0.169300,0.616200],
    [490,0.032010,0.208020,0.465180],[495,0.014700,0.258600,0.353300],
    [500,0.004900,0.323000,0.272000],[505,0.002400,0.407300,0.212300],
    [510,0.009300,0.503000,0.158200],[515,0.029100,0.608200,0.111700],
    [520,0.063270,0.710000,0.078250],[525,0.109600,0.793200,0.057250],
    [530,0.165500,0.862000,0.042160],[535,0.225750,0.914850,0.029840],
    [540,0.290400,0.954000,0.020300],[545,0.359700,0.980300,0.013400],
    [550,0.433450,0.994950,0.008750],[555,0.512050,1.000000,0.005750],
    [560,0.594500,0.995000,0.003900],[565,0.678400,0.978600,0.002750],
    [570,0.762100,0.952000,0.002100],[575,0.842500,0.915400,0.001800],
    [580,0.916300,0.870000,0.001650],[585,0.978600,0.816300,0.001400],
    [590,1.026300,0.757000,0.001100],[595,1.056700,0.694900,0.001000],
    [600,1.062200,0.631000,0.000800],[605,1.045600,0.566800,0.000600],
    [610,1.002600,0.503000,0.000340],[615,0.938400,0.441200,0.000240],
    [620,0.854450,0.381000,0.000190],[625,0.751400,0.321000,0.000100],
    [630,0.642400,0.265000,0.000050],[635,0.541900,0.217000,0.000030],
    [640,0.447900,0.175000,0.000020],[645,0.360800,0.138200,0.000010],
    [650,0.283500,0.107000,0.000000],[655,0.218700,0.081600,0.000000],
    [660,0.164900,0.061000,0.000000],[665,0.121200,0.044580,0.000000],
    [670,0.087400,0.032000,0.000000],[675,0.063600,0.023200,0.000000],
    [680,0.046770,0.017000,0.000000],[685,0.032900,0.011920,0.000000],
    [690,0.022700,0.008210,0.000000],[695,0.015840,0.005723,0.000000],
    [700,0.011359,0.004102,0.000000],[705,0.008111,0.002929,0.000000],
    [710,0.005790,0.002091,0.000000],[715,0.004109,0.001484,0.000000],
    [720,0.002899,0.001047,0.000000],[725,0.002049,0.000740,0.000000],
    [730,0.001440,0.000520,0.000000],[735,0.001000,0.000361,0.000000],
    [740,0.000690,0.000249,0.000000],[745,0.000476,0.000172,0.000000],
    [750,0.000332,0.000120,0.000000],[755,0.000235,0.000085,0.000000],
    [760,0.000166,0.000060,0.000000],[765,0.000117,0.000042,0.000000],
    [770,0.000083,0.000030,0.000000],[775,0.000059,0.000021,0.000000],
    [780,0.000042,0.000015,0.000000]
  ];

  const LN_EM_DB = {
    Eu: { label:'Eu³⁺', color:'#fb7185', lines:[
      { nm:579, tr:'⁵D₀ → ⁷F₀', note:'对称性禁阻（仅 Cs/Cn/Cnv 单一位点出现）' },
      { nm:592, tr:'⁵D₀ → ⁷F₁', note:'磁偶极 (MD) 跃迁，作不对称比参比内标' },
      { nm:615, tr:'⁵D₀ → ⁷F₂', note:'电偶极 (ED) 超灵敏主红峰，反映配位不对称性', primary:true },
      { nm:651, tr:'⁵D₀ → ⁷F₃', note:'弱红光次峰' },
      { nm:698, tr:'⁵D₀ → ⁷F₄', note:'深红光次峰（685–705 nm）' }
    ]},
    Tb: { label:'Tb³⁺', color:'#34d399', lines:[
      { nm:489, tr:'⁵D₄ → ⁷F₆', note:'蓝绿特征次峰' },
      { nm:545, tr:'⁵D₄ → ⁷F₅', note:'强特征绿峰（主分析峰）', primary:true },
      { nm:585, tr:'⁵D₄ → ⁷F₄', note:'黄绿次峰（注意与 Eu 592 接近）' },
      { nm:621, tr:'⁵D₄ → ⁷F₃', note:'红橙次峰（共掺时与 Eu 615 易重叠）' }
    ]},
    Sm: { label:'Sm³⁺', color:'#fb923c', lines:[
      { nm:563, tr:'⁴G₅/₂ → ⁶H₅/₂', note:'黄绿 MD 峰' },
      { nm:599, tr:'⁴G₅/₂ → ⁶H₇/₂', note:'橙红特征主峰', primary:true },
      { nm:646, tr:'⁴G₅/₂ → ⁶H₉/₂', note:'超灵敏红橙峰' },
      { nm:707, tr:'⁴G₅/₂ → ⁶H₁₁/₂', note:'近红次峰' }
    ]},
    Dy: { label:'Dy³⁺', color:'#c084fc', lines:[
      { nm:481, tr:'⁴F₉/₂ → ⁶H₁₅/₂', note:'蓝光 MD 特征峰' },
      { nm:573, tr:'⁴F₉/₂ → ⁶H₁₃/₂', note:'黄光 ED 超灵敏主峰 (Y/B 分子)', primary:true },
      { nm:663, tr:'⁴F₉/₂ → ⁶H₁₁/₂', note:'红光次峰' }
    ]}
  };

  function buildDemoSpectrum(kind){
    // Analytical smooth sum of Lorentzian/Gaussian peaks over 380..740 nm (1 nm step)
    const bands = {
      triple: [
        { mu:448, w:68, amp:36, type:'g' },
        { mu:489, w:8,  amp:32, type:'l' },
        { mu:545, w:9,  amp:72, type:'l' },
        { mu:585, w:8,  amp:14, type:'l' },
        { mu:592, w:8,  amp:20, type:'l' },
        { mu:615, w:9,  amp:100, type:'l' },
        { mu:651, w:9,  amp:10, type:'l' },
        { mu:698, w:11, amp:18, type:'l' }
      ],
      eu: [
        { mu:579, w:6,  amp:4,   type:'l' },
        { mu:592, w:7,  amp:18,  type:'l' },
        { mu:615, w:8,  amp:100, type:'l' },
        { mu:651, w:8,  amp:11,  type:'l' },
        { mu:698, w:11, amp:21,  type:'l' }
      ],
      tb: [
        { mu:489, w:8,  amp:42,  type:'l' },
        { mu:545, w:9,  amp:100, type:'l' },
        { mu:585, w:8,  amp:21,  type:'l' },
        { mu:621, w:8,  amp:10,  type:'l' }
      ],
      white: [
        { mu:462, w:64, amp:26,  type:'g' },
        { mu:489, w:9,  amp:24,  type:'l' },
        { mu:545, w:9,  amp:102, type:'l' },
        { mu:592, w:8,  amp:18,  type:'l' },
        { mu:615, w:9,  amp:78,  type:'l' },
        { mu:698, w:11, amp:14,  type:'l' }
      ]
    }[kind] || [];

    const out = ['# Wavelength(nm), Intensity(a.u.)'];
    for (let nm = 380; nm <= 740; nm += 1){
      let v = 12;
      for (const b of bands){
        const d = (nm - b.mu);
        if (b.type === 'g') v += b.amp * 800 * Math.exp(-4 * Math.LN2 * (d * d) / (b.w * b.w));
        else v += b.amp * 800 / (1 + 4 * (d * d) / (b.w * b.w));
      }
      out.push(`${nm},${Math.round(v)}`);
    }
    return out.join('\n');
  }

  const SPEC_DEMOS = {
    triple: { label:'COF + Tb³⁺ + Eu³⁺ 三重发射', desc:'水相吡啶/腙键 COF 蓝光宽带 (448 nm) + Tb³⁺ + Eu³⁺', text:()=>buildDemoSpectrum('triple') },
    eu:     { label:'Eu³⁺ 红光标准谱', desc:'典型 2,6-PDA / Eu³⁺ 敏化体系（R ≈ 5.5）', text:()=>buildDemoSpectrum('eu') },
    tb:     { label:'Tb³⁺ 绿光标准谱', desc:'⁵D₄ → ⁷F₆/₅/₄/₃ 经典四组发射', text:()=>buildDemoSpectrum('tb') },
    white:  { label:'近白光比率体系', desc:'蓝(COF) + 绿(Tb) + 红(Eu) 三原色接近白光点', text:()=>buildDemoSpectrum('white') }
  };

  function cmfAt(nm){
    if (nm < 380 || nm > 780) return [0, 0, 0];
    const pos = (nm - 380) / 5;
    const i0 = Math.min(CIE_CMF_5NM.length - 1, Math.floor(pos));
    const i1 = Math.min(CIE_CMF_5NM.length - 1, i0 + 1);
    const t = pos - i0;
    const a = CIE_CMF_5NM[i0], b = CIE_CMF_5NM[i1];
    return [a[1] + t * (b[1] - a[1]), a[2] + t * (b[2] - a[2]), a[3] + t * (b[3] - a[3])];
  }

  function xyzToHex(x, y){
    const X = x, Y = y, Z = Math.max(0, 1 - x - y);
    let r =  3.2406 * X - 1.5372 * Y - 0.4986 * Z;
    let g = -0.9689 * X + 1.8758 * Y + 0.0415 * Z;
    let b =  0.0557 * X - 0.2040 * Y + 1.0570 * Z;
    r = Math.max(0, r); g = Math.max(0, g); b = Math.max(0, b);
    const mx = Math.max(r, g, b, 1e-9);
    r /= mx; g /= mx; b /= mx;
    const gamma = c => c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
    const to2 = c => Math.max(0, Math.min(255, Math.round(gamma(c) * 255))).toString(16).padStart(2, '0');
    return '#' + to2(r) + to2(g) + to2(b);
  }

  const CIE_LOCUS = CIE_CMF_5NM.map(r => {
    const s = r[1] + r[2] + r[3];
    return { nm: r[0], x: r[1] / s, y: r[2] / s };
  });

  function raySegmentHit(ox, oy, dx, dy, ax, ay, bx, by){
    const sx = bx - ax, sy = by - ay;
    const denom = dx * sy - dy * sx;
    if (Math.abs(denom) < 1e-12) return null;
    const t = ((ax - ox) * sy - (ay - oy) * sx) / denom;
    const u = ((ax - ox) * dy - (ay - oy) * dx) / denom;
    if (t > 0 && u >= -1e-6 && u <= 1 + 1e-6) return { t, u: Math.max(0, Math.min(1, u)) };
    return null;
  }

  function dominantWavelengthAndPurity(x, y){
    const xw = 1 / 3, yw = 1 / 3;
    const dx = x - xw, dy = y - yw;
    if (Math.hypot(dx, dy) < 0.003) return { domNm: null, purity: 0, purple: false, compNm: null };
    const locus = CIE_LOCUS.filter(p => p.nm <= 700);
    for (let i = 0; i < locus.length - 1; i++){
      const hit = raySegmentHit(xw, yw, dx, dy, locus[i].x, locus[i].y, locus[i + 1].x, locus[i + 1].y);
      if (hit){
        const domNm = locus[i].nm + hit.u * (locus[i + 1].nm - locus[i].nm);
        return { domNm, purity: Math.min(100, (1 / hit.t) * 100), purple: false, compNm: null };
      }
    }
    const pFirst = locus[0], pLast = locus[locus.length - 1];
    const hitP = raySegmentHit(xw, yw, dx, dy, pLast.x, pLast.y, pFirst.x, pFirst.y);
    if (hitP){
      const purity = Math.min(100, (1 / hitP.t) * 100);
      let compNm = null;
      for (let i = 0; i < locus.length - 1; i++){
        const h2 = raySegmentHit(xw, yw, -dx, -dy, locus[i].x, locus[i].y, locus[i + 1].x, locus[i + 1].y);
        if (h2){ compNm = locus[i].nm + h2.u * (locus[i + 1].nm - locus[i].nm); break; }
      }
      return { domNm: null, purity, purple: true, compNm };
    }
    return { domNm: null, purity: 100, purple: false, compNm: null };
  }

  function computeCIE(pts){
    if (!pts || pts.length < 2) return null;
    const minP = pts[0].x, maxP = pts[pts.length - 1].x;
    const hasOverlap = maxP >= 380 && minP <= 780;
    if (!hasOverlap) return null;

    let X = 0, Y = 0, Z = 0;
    for (let nm = 380; nm <= 780; nm += 1){
      const w = (nm === 380 || nm === 780) ? 0.5 : 1.0;
      const spec = (nm < minP || nm > maxP) ? 0 : Math.max(0, interpolateAt(pts, nm));
      if (spec <= 0) continue;
      const [xb, yb, zb] = cmfAt(nm);
      X += w * spec * xb;
      Y += w * spec * yb;
      Z += w * spec * zb;
    }
    const sum = X + Y + Z;
    if (sum <= 0) return null;
    const x = X / sum, y = Y / sum;
    const hex = xyzToHex(x, y);
    const dp = dominantWavelengthAndPurity(x, y);
    let cct = null;
    if (Math.hypot(x - 0.3333, y - 0.3333) < 0.25 && Math.abs(0.1858 - y) > 0.02){
      const n = (x - 0.3320) / (0.1858 - y);
      const val = 449 * n * n * n + 3525 * n * n + 6823.3 * n + 5520.33;
      if (val >= 1500 && val <= 25000) cct = Math.round(val);
    }
    return { x, y, X, Y, Z, hex, cct, domNm: dp.domNm, purity: dp.purity, purple: dp.purple, compNm: dp.compNm };
  }

  function integrateWindow(pts, centerNm, halfWin){
    const a = centerNm - halfWin, b = centerNm + halfWin;
    let area = 0;
    const step = 0.5;
    for (let nm = a; nm <= b + 1e-6; nm += step){
      const w = (nm === a || nm >= b - 1e-6) ? 0.5 : 1.0;
      area += w * Math.max(0, interpolateAt(pts, nm)) * step;
    }
    return area;
  }

  function analyzeSpectrum(pts, opts){
    opts = opts || {};
    const ions = opts.ions || { Eu: true, Tb: true, Sm: false, Dy: false, COF: true };
    const tol = opts.tol != null ? opts.tol : 6;
    const minRel = opts.minRel != null ? opts.minRel : 5;
    const subBase = !!opts.subBase;
    const smooth = !!opts.smooth;

    if (!pts || pts.length < 3) return { work: [], peaks: [], diag: [], cie: null, minX: 0, maxX: 0 };

    let work = pts.map(p => ({ x: p.x, y: p.y }));
    if (smooth && work.length >= 5){
      const sm = work.map((p, i) => {
        if (i === 0 || i === work.length - 1) return { x: p.x, y: p.y };
        return { x: p.x, y: 0.25 * work[i - 1].y + 0.5 * p.y + 0.25 * work[i + 1].y };
      });
      work = sm;
    }
    let floor = 0;
    if (subBase){
      floor = Math.min(...work.map(p => p.y));
      work = work.map(p => ({ x: p.x, y: Math.max(0, p.y - floor) }));
    } else {
      work = work.map(p => ({ x: p.x, y: Math.max(0, p.y) }));
    }

    const maxY = Math.max(...work.map(p => p.y), 1e-9);
    const rel = work.map(p => ({ x: p.x, y: (p.y / maxY) * 100 }));

    // Local maxima
    const cands = [];
    for (let i = 1; i < rel.length - 1; i++){
      if (rel[i].y >= minRel && rel[i].y >= rel[i - 1].y && rel[i].y > rel[i + 1].y){
        cands.push({ idx: i, nm: rel[i].x, relI: rel[i].y, rawI: work[i].y });
      }
    }
    cands.sort((a, b) => b.relI - a.relI);
    const picked = [];
    for (const c of cands){
      if (picked.some(p => Math.abs(p.nm - c.nm) < 6)) continue;
      picked.push(c);
    }
    picked.sort((a, b) => a.nm - b.nm);

    // Estimate FWHM (track valley minimum to stop cleanly at neighboring overlapping bands)
    for (const pk of picked){
      const half = pk.relI / 2;
      let nmL = null, nmR = null, minL = rel[pk.idx].y, minR = rel[pk.idx].y;
      for (let i = pk.idx; i > 0; i--){
        if (rel[i].y < minL) minL = rel[i].y;
        if (rel[i - 1].y <= half && rel[i].y >= half){
          const dy = rel[i].y - rel[i - 1].y;
          const t = dy > 0 ? (half - rel[i - 1].y) / dy : 0.5;
          nmL = rel[i - 1].x + t * (rel[i].x - rel[i - 1].x);
          break;
        }
        if (i < pk.idx && rel[i - 1].y > minL + 1.5) break;
      }
      for (let i = pk.idx; i < rel.length - 1; i++){
        if (rel[i].y < minR) minR = rel[i].y;
        if (rel[i + 1].y <= half && rel[i].y >= half){
          const dy = rel[i].y - rel[i + 1].y;
          const t = dy > 0 ? (rel[i].y - half) / dy : 0.5;
          nmR = rel[i].x + t * (rel[i + 1].x - rel[i].x);
          break;
        }
        if (i > pk.idx && rel[i + 1].y > minR + 1.5) break;
      }
      if (nmL != null && nmR != null) pk.fwhm = nmR - nmL;
      else if (nmL != null) pk.fwhm = 2 * (pk.nm - nmL);
      else if (nmR != null) pk.fwhm = 2 * (nmR - pk.nm);
      else pk.fwhm = 10;
      pk.fwhm = Math.max(2, Math.round(pk.fwhm * 10) / 10);
    }

    const hasTb545 = !!ions.Tb && picked.some(p => Math.abs(p.nm - 545) <= 10 && p.fwhm < 35);

    // Assign peaks
    for (const pk of picked){
      if (ions.COF && pk.fwhm >= 35){
        pk.ion = 'COF';
        pk.ionLabel = 'COF 骨架';
        pk.color = _theme() === 'light' ? '#0d9488' : '#2dd4bf';
        pk.tr = '有机 π–π* / ICT 宽带发射';
        pk.note = `FWHM ≈ ${pk.fwhm} nm 宽峰，属共轭骨架本征荧光`;
        continue;
      }
      let best = null, bestScore = Infinity;
      for (const [ik, info] of Object.entries(LN_EM_DB)){
        if (!ions[ik]) continue;
        for (const ln of info.lines){
          const d = Math.abs(pk.nm - ln.nm);
          if (d > tol) continue;
          if (ik === 'Tb' && ln.nm === 621 && ions.Eu && !hasTb545) continue;
          const score = d - (ln.primary ? 0.6 : 0);
          if (score < bestScore){
            bestScore = score;
            best = { ik, info, ln, d };
          }
        }
      }
      if (best){
        pk.ion = best.ik;
        pk.ionLabel = best.info.label;
        pk.color = best.info.color;
        pk.tr = best.ln.tr;
        pk.lineNm = best.ln.nm;
        pk.note = best.ln.note + (best.d >= 0.5 ? `（偏移 ${(pk.nm - best.ln.nm >= 0 ? '+' : '') + (pk.nm - best.ln.nm).toFixed(1)} nm）` : '');
      } else {
        pk.ion = 'other';
        pk.ionLabel = '未匹配';
        pk.color = _theme() === 'light' ? '#64748b' : '#94a3b8';
        pk.tr = `${pk.nm.toFixed(1)} nm`;
        pk.note = pk.fwhm >= 35 ? '未勾选 COF 宽带或非 4f–4f 窄峰' : '超出所选稀土 ±' + tol + ' nm 容差范围';
      }
    }

    // Diagnostic ratios
    const diag = [];
    const findLine = (ik, nm) => picked.find(p => p.ion === ik && p.lineNm === nm);
    const eu615 = findLine('Eu', 615), eu592 = findLine('Eu', 592);
    if (eu615 && eu592){
      const rPeak = eu615.relI / Math.max(1e-6, eu592.relI);
      const a615 = integrateWindow(rel, eu615.nm, 10), a592 = integrateWindow(rel, eu592.nm, 10);
      const rArea = a615 / Math.max(1e-6, a592);
      const verdict = rPeak > 3 ? 'Eu³⁺ 处于明显低对称极化配位环境，红光色纯度高'
        : rPeak >= 1 ? 'Eu³⁺ 配位环境中等不对称，电偶极跃迁占优'
        : '磁偶极 592 nm 偏强，提示 Eu³⁺ 处于较高对称或水合环境';
      diag.push({
        title: 'Eu³⁺ 不对称比 R',
        val: `峰高比 ${rPeak.toFixed(2)}`,
        sub: `I(615)/I(592) 积分比 ${rArea.toFixed(2)} · ${verdict}`
      });
    }
    const tb545 = findLine('Tb', 545);
    if (eu615 && tb545){
      const rET = eu615.relI / Math.max(1e-6, tb545.relI);
      const aET = integrateWindow(rel, eu615.nm, 10) / Math.max(1e-6, integrateWindow(rel, tb545.nm, 10));
      diag.push({
        title: 'Eu³⁺ / Tb³⁺ 发射比',
        val: `峰高比 ${rET.toFixed(2)}`,
        sub: `I(615)/I(545) 积分比 ${aET.toFixed(2)} · 存在 Tb³⁺→Eu³⁺ 传能或共敏化，适于红绿比例调控`
      });
    }
    const dy573 = findLine('Dy', 573), dy481 = findLine('Dy', 481);
    if (dy573 && dy481){
      const rYB = dy573.relI / Math.max(1e-6, dy481.relI);
      diag.push({
        title: 'Dy³⁺ 黄蓝比 Y/B',
        val: `峰高比 ${rYB.toFixed(2)}`,
        sub: 'I(573)/I(481) · 反映 Dy³⁺ 配位点对称性与黄白光调节'
      });
    }

    // Custom ratio (user-selected l1/l2 or auto top-2 peaks)
    let l1 = Number(opts.l1), l2 = Number(opts.l2);
    if ((!l1 || !l2) && picked.length >= 2){
      const top2 = picked.slice().sort((a, b) => b.relI - a.relI).slice(0, 2);
      l1 = Math.round(top2[0].nm);
      l2 = Math.round(top2[1].nm);
    }
    let customRatio = null;
    if (l1 && l2){
      const i1 = interpolateAt(rel, l1), i2 = Math.max(1e-6, interpolateAt(rel, l2));
      const a1 = integrateWindow(rel, l1, 10), a2 = Math.max(1e-6, integrateWindow(rel, l2, 10));
      customRatio = { l1, l2, rPeak: i1 / i2, rArea: a1 / a2 };
    }

    const cie = computeCIE(work);
    return {
      work,
      rel,
      peaks: picked,
      diag,
      customRatio,
      cie,
      minX: rel[0].x,
      maxX: rel[rel.length - 1].x
    };
  }

  /* ---- 光谱工作台状态与局部持久化轨迹 ---- */
  function loadTraj(){
    try {
      const arr = JSON.parse(localStorage.getItem('cof-cie-traj') || '[]');
      return Array.isArray(arr) ? arr.slice(0, 24) : [];
    } catch(e){ return []; }
  }
  function saveTraj(arr){
    try { localStorage.setItem('cof-cie-traj', JSON.stringify(arr.slice(0, 24))); } catch(e){}
  }

  const _sp = {
    mode: 'single', /* 'single' | 'calib' */
    preset: 'triple',
    raw: buildDemoSpectrum('triple'),
    ions: { Eu: true, Tb: true, Sm: false, Dy: false, COF: true },
    minRel: 5,
    tol: 6,
    subBase: false,
    smooth: false,
    l1: '',
    l2: '',
    sampleName: 'COF+Tb+Eu',
    traj: loadTraj(),
    lastAnalysis: null,
    lastSvg: '',
    calib: {
      unit: 'μM',
      metric: 'ratioPeak', /* ratioPeak | ratioArea | single | sv */
      l1: 615,
      l2: 448,
      sigmaMode: 'auto', /* auto | manual */
      sigmaManual: '',
      items: [],
      lastCalibSvg: '',
      lastOverlaySvg: ''
    }
  };

  /* ---- 多浓度比率传感拟合 & LOD (3σ/k) 引擎 ---- */
  function parseConcFromName(name){
    const base = String(name || '').replace(/\.[^.]+$/, '');
    if (/^(blank|ck|ctrl|control|0+)$/i.test(base.trim())) return { conc: 0, unit: null };
    const mUnit = base.match(/(\d+(?:\.\d+)?)\s*(uM|μM|um|nM|nm|mM|ppm|ppb|mg\/mL|mg\/L|M)\b/i);
    if (mUnit){
      let u = mUnit[2];
      if (/^um$/i.test(u)) u = 'μM';
      return { conc: Number(mUnit[1]), unit: u };
    }
    const mNum = base.match(/(?:^|[_\-\s=])(\d+(?:\.\d+)?)(?:$|[_\-\s])/);
    if (mNum) return { conc: Number(mNum[1]), unit: null };
    return { conc: null, unit: null };
  }

  function parseMultiColMatrix(text){
    const lines = String(text || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    const numRe = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;
    let headerParts = null;
    const rows = [];
    for (const ln of lines){
      if (/^(#|;|\/\/|%)/.test(ln)) continue;
      const parts = ln.split(/[\s,;\t|]+/).filter(Boolean);
      if (parts.length < 3) continue;
      const allNum = parts.every(p => numRe.test(p));
      if (!allNum){
        if (!rows.length) headerParts = parts;
        continue;
      }
      const nums = parts.map(Number);
      if (nums.every(Number.isFinite)) rows.push(nums);
    }
    if (rows.length < 5) return [];
    const nCols = Math.min(...rows.map(r => r.length));
    if (nCols < 3) return [];
    rows.sort((a, b) => a[0] - b[0]);
    const out = [];
    for (let c = 1; c < nCols; c++){
      const rawLbl = (headerParts && headerParts[c]) ? headerParts[c] : `样本 ${c}`;
      const pc = parseConcFromName(rawLbl);
      const pts = rows.map(r => ({ x: r[0], y: r[c] }));
      out.push({
        id: 'cal_' + Date.now().toString(36) + '_' + c,
        label: rawLbl,
        conc: pc.conc != null ? pc.conc : c - 1,
        unitHint: pc.unit,
        pts,
        use: true
      });
    }
    return out;
  }

  function buildCalibDemo(){
    const specs = [
      { c: 0,   r: 0.080, cof: 1.00 },
      { c: 5,   r: 0.295, cof: 0.98 },
      { c: 10,  r: 0.502, cof: 0.96 },
      { c: 20,  r: 0.915, cof: 0.94 },
      { c: 40,  r: 1.762, cof: 0.90 },
      { c: 60,  r: 2.598, cof: 0.87 },
      { c: 100, r: 4.265, cof: 0.84 }
    ];
    return specs.map((sp, idx) => {
      const bands = [
        { mu: 448, w: 58, amp: 85 * sp.cof, type: 'g' },
        { mu: 592, w: 8,  amp: 14 * sp.r,   type: 'l' },
        { mu: 615, w: 9,  amp: 85 * sp.r,   type: 'l' },
        { mu: 651, w: 8,  amp: 11 * sp.r,   type: 'l' },
        { mu: 698, w: 10, amp: 20 * sp.r,   type: 'l' }
      ];
      const pts = [];
      for (let nm = 380; nm <= 740; nm += 2){
        let v = 18;
        for (const b of bands){
          const d = nm - b.mu;
          if (b.type === 'g') v += b.amp * 600 * Math.exp(-4 * Math.LN2 * (d * d) / (b.w * b.w));
          else v += b.amp * 600 / (1 + 4 * (d * d) / (b.w * b.w));
        }
        pts.push({ x: nm, y: Math.round(v) });
      }
      return { id: 'demo_' + idx, label: `${sp.c} μM`, conc: sp.c, pts, use: true };
    });
  }

  function loadCalibDemo(){
    _sp.calib.unit = 'μM';
    _sp.calib.metric = 'ratioPeak';
    _sp.calib.l1 = 615;
    _sp.calib.l2 = 448;
    _sp.calib.sigmaMode = 'auto';
    _sp.calib.items = buildCalibDemo();
    if (_sp.mode === 'calib'){
      renderSpecFilters(document.getElementById('filters'));
      renderSpecResultsAndRight();
    }
    return _sp.calib.items.length;
  }

  function prepCalibWork(pts){
    let work = (pts || []).map(p => ({ x: p.x, y: p.y }));
    if (_sp.smooth && work.length >= 5){
      work = work.map((p, i) => (i === 0 || i === work.length - 1)
        ? { x: p.x, y: p.y }
        : { x: p.x, y: 0.25 * work[i - 1].y + 0.5 * p.y + 0.25 * work[i + 1].y });
    }
    if (_sp.subBase && work.length){
      const floor = Math.min(...work.map(p => p.y));
      work = work.map(p => ({ x: p.x, y: Math.max(0, p.y - floor) }));
    } else {
      work = work.map(p => ({ x: p.x, y: Math.max(0, p.y) }));
    }
    return work;
  }

  function computeCalibration(){
    const cal = _sp.calib;
    const l1 = Number(cal.l1) || 615;
    const l2 = Number(cal.l2) || 448;
    const rawRows = cal.items.map((it, idx) => {
      const work = prepCalibWork(it.pts);
      const i1 = work.length ? interpolateAt(work, l1) : 0;
      const i2 = work.length ? Math.max(1e-6, interpolateAt(work, l2)) : 1;
      const a1 = work.length ? integrateWindow(work, l1, 10) : 0;
      const a2 = work.length ? Math.max(1e-6, integrateWindow(work, l2, 10)) : 1;
      const maxY = work.length ? Math.max(...work.map(p => p.y), 1e-6) : 1;
      const cie = computeCIE(work);
      return { idx, it, work, i1, i2, a1, a2, maxY, cie };
    });

    const sortedRef = rawRows.slice().sort((a, b) => (a.it.conc ?? 1e9) - (b.it.conc ?? 1e9));
    const blankRow = sortedRef.find(r => r.it.conc === 0) || sortedRef[0];
    const i0 = blankRow ? Math.max(1e-6, blankRow.i1) : 1;

    const rows = rawRows.map(r => {
      let y = 0;
      if (cal.metric === 'ratioPeak') y = r.i1 / r.i2;
      else if (cal.metric === 'ratioArea') y = r.a1 / r.a2;
      else if (cal.metric === 'sv') y = i0 / Math.max(1e-6, r.i1) - 1;
      else y = r.i1;
      return { ...r, conc: r.it.conc, use: r.it.use !== false, y };
    });

    const active = rows.filter(r => r.use && Number.isFinite(r.conc) && Number.isFinite(r.y));
    let fit = null;
    if (active.length >= 2){
      const n = active.length;
      const mx = active.reduce((s, r) => s + r.conc, 0) / n;
      const my = active.reduce((s, r) => s + r.y, 0) / n;
      let sxx = 0, sxy = 0, syy = 0;
      for (const r of active){
        const dx = r.conc - mx, dy = r.y - my;
        sxx += dx * dx; sxy += dx * dy; syy += dy * dy;
      }
      if (sxx > 1e-12){
        const k = sxy / sxx;
        const b = my - k * mx;
        let sse = 0;
        for (const r of active){
          const e = r.y - (k * r.conc + b);
          sse += e * e;
        }
        const r2 = syy > 1e-12 ? Math.max(0, Math.min(1, 1 - sse / syy)) : 1;
        const syx = n >= 3 ? Math.sqrt(sse / (n - 2)) : null;

        let sigma = null, sigmaSrc = '';
        const manualVal = Number(cal.sigmaManual);
        const blanks = rows.filter(r => r.conc === 0 && Number.isFinite(r.y));
        if (cal.sigmaMode === 'manual' && manualVal > 0){
          sigma = manualVal;
          sigmaSrc = `手动空白平行 σ = ${manualVal.toPrecision(3)}`;
        } else if (blanks.length >= 2){
          const bm = blanks.reduce((s, r) => s + r.y, 0) / blanks.length;
          const bvar = blanks.reduce((s, r) => s + (r.y - bm) * (r.y - bm), 0) / (blanks.length - 1);
          sigma = Math.sqrt(bvar);
          sigmaSrc = `c = 0 空白平行计算 (n=${blanks.length})`;
        } else if (syx != null){
          sigma = syx;
          sigmaSrc = '线性残差 s_{y/x} 估算（定稿建议填空白平行 σ）';
        }
        const lod = (sigma != null && Math.abs(k) > 1e-12) ? (3 * sigma) / Math.abs(k) : null;
        const loq = (sigma != null && Math.abs(k) > 1e-12) ? (10 * sigma) / Math.abs(k) : null;
        const cMin = Math.min(...active.map(r => r.conc));
        const cMax = Math.max(...active.map(r => r.conc));
        fit = { n, k, b, r2, syx, sigma, sigmaSrc, lod, loq, cMin, cMax };
      }
    }
    const maxGlobalY = Math.max(...rows.map(r => r.maxY), 1e-6);
    const activeRep = rows.filter(r => r.cie).pop() || rows[0] || null;
    return { rows, fit, maxGlobalY, repCie: activeRep ? activeRep.cie : null, l1, l2 };
  }

  function fmtSci(v){
    if (v == null || !Number.isFinite(v)) return '—';
    const av = Math.abs(v);
    if (av === 0) return '0';
    if (av >= 0.01 && av < 1000) return Number(v.toPrecision(4)).toString();
    return v.toExponential(2);
  }

  function setSpecMode(mode){
    _sp.mode = mode === 'calib' ? 'calib' : 'single';
    if (_sp.mode === 'calib' && !_sp.calib.items.length){
      loadCalibDemo();
      return;
    }
    const fbox = document.getElementById('filters');
    if (fbox) renderSpecFilters(fbox);
    renderSpecResultsAndRight();
  }

  function getAnalysis(){
    if (_sp.mode === 'calib'){
      const cal = computeCalibration();
      _sp.lastAnalysis = { mode: 'calib', calib: cal, peaks: [], cie: cal.repCie, work: [] };
      return _sp.lastAnalysis;
    }
    const parsed = parseTwoColData(_sp.raw);
    const res = analyzeSpectrum(parsed.pts, {
      ions: _sp.ions,
      tol: _sp.tol,
      minRel: _sp.minRel,
      subBase: _sp.subBase,
      smooth: _sp.smooth,
      l1: _sp.l1,
      l2: _sp.l2
    });
    res.mode = 'single';
    _sp.lastAnalysis = res;
    return res;
  }

  function syncRatioOptions(res){
    const s1 = document.getElementById('spL1'), s2 = document.getElementById('spL2');
    if (!s1 || !s2) return;
    const pks = res.peaks || [];
    const makeOpts = (curVal, defIdx) => {
      if (!pks.length) return '<option value="">—</option>';
      return pks.map((p, idx) => {
        const v = String(Math.round(p.nm));
        const sel = curVal ? (v === String(curVal)) : (idx === defIdx);
        return `<option value="${v}"${sel ? ' selected' : ''}>${v} nm (${_esc(p.ionLabel)})</option>`;
      }).join('');
    };
    const byInt = pks.slice().sort((a, b) => b.relI - a.relI);
    const def1 = pks.indexOf(byInt[0]);
    const def2 = pks.indexOf(byInt[1] || byInt[0]);
    s1.innerHTML = makeOpts(_sp.l1, Math.max(0, def1));
    s2.innerHTML = makeOpts(_sp.l2, Math.max(0, def2));
  }

  function renderSpecFilters(box){
    if (!box) return;
    const modeSwitch = `
      <div class="fgroup">
        <div class="flabel">工作模式</div>
        <div class="seg" style="width:100%;display:grid;grid-template-columns:1fr 1fr">
          <button type="button" data-spmode="single" class="${_sp.mode!=='calib'?'on':''}">单谱标峰</button>
          <button type="button" data-spmode="calib" class="${_sp.mode==='calib'?'on':''}">多浓度拟合 · LOD</button>
        </div>
      </div>`;

    if (_sp.mode === 'calib'){
      const cal = _sp.calib;
      box.innerHTML = `${modeSwitch}
        <div class="fgroup">
          <label class="sp-dropzone" id="calDropZone">
            <b>导入多条浓度光谱 / 矩阵表</b>
            <span>多选 .txt/.csv 文件，或单个多列对照表</span>
            <input type="file" id="calFiles" multiple accept=".txt,.csv,.tsv,.dat,.asc,.xy" hidden>
          </label>
          <div class="factions" style="margin-top:8px">
            <button type="button" class="reset" id="calDemoBtn">载入 7 点比率示范</button>
            <button type="button" class="reset" id="calClrBtn">清空系列</button>
          </div>
        </div>

        <details class="facc" open>
          <summary>定量判据与波长设定</summary>
          <div class="facc-body">
            <div class="sp-ctrl">
              <span>响应口径</span>
              <select id="calMetric" class="cal-sel">
                <option value="ratioPeak"${cal.metric==='ratioPeak'?' selected':''}>比率峰高 I(λ₁)/I(λ₂)</option>
                <option value="ratioArea"${cal.metric==='ratioArea'?' selected':''}>比率积分 (±10 nm)</option>
                <option value="single"${cal.metric==='single'?' selected':''}>单峰强度 I(λ₁)</option>
                <option value="sv"${cal.metric==='sv'?' selected':''}>Stern–Volmer (I₀/I − 1)</option>
              </select>
            </div>
            <div class="sp-ctrl">
              <span>目标峰 λ₁ (nm)</span>
              <input type="number" id="calL1" class="cal-num" value="${cal.l1}" min="250" max="900" step="1">
            </div>
            <div class="sp-ctrl" id="calL2Row" style="${cal.metric==='ratioPeak'||cal.metric==='ratioArea'?'':'display:none'}">
              <span>参比峰 λ₂ (nm)</span>
              <input type="number" id="calL2" class="cal-num" value="${cal.l2}" min="250" max="900" step="1">
            </div>
            <div class="sp-ctrl">
              <span>浓度单位</span>
              <select id="calUnit" class="cal-sel">
                ${['μM','nM','mM','ppm','ppb','mg/L','μg/mL'].map(u =>
                  `<option value="${u}"${cal.unit===u?' selected':''}>${u}</option>`).join('')}
              </select>
            </div>
          </div>
        </details>

        <details class="facc" open>
          <summary>检出限 LOD (3σ/|k|) 口径</summary>
          <div class="facc-body">
            <div class="chips" id="calSigMode">
              <button type="button" class="chip${cal.sigmaMode!=='manual'?' on':''}" data-sm="auto">自动 (空白组/残差)</button>
              <button type="button" class="chip${cal.sigmaMode==='manual'?' on':''}" data-sm="manual">手填空白 σ</button>
            </div>
            <div class="sp-ctrl" id="calSigInRow" style="margin-top:7px;${cal.sigmaMode==='manual'?'':'display:none'}">
              <span>空白标准偏差 σ</span>
              <input type="number" id="calSigVal" class="cal-num" value="${_esc(cal.sigmaManual)}" placeholder="如 0.015" step="any" min="0">
            </div>
            <div class="hint">文件命名如 <code>Eu_20uM.txt</code>、<code>blank.csv</code> 会自动识别浓度；也可以单传一个多列表，或在中间表格里直接修改浓度。</div>
          </div>
        </details>

        <details class="facc">
          <summary>前处理</summary>
          <div class="facc-body">
            <div class="chips">
              <button type="button" class="chip${_sp.subBase?' on':''}" id="spBaseBtn">扣除最低基线</button>
              <button type="button" class="chip${_sp.smooth?' on':''}" id="spSmoothBtn">3点平滑降噪</button>
            </div>
          </div>
        </details>`;

      box.querySelectorAll('[data-spmode]').forEach(b => { b.onclick = () => setSpecMode(b.dataset.spmode); });
      const handleCalFiles = fileList => {
        const files = [...(fileList || [])].filter(Boolean);
        if (!files.length) return;
        if (files.length === 1){
          const rd = new FileReader();
          rd.onload = () => {
            const mat = parseMultiColMatrix(rd.result);
            if (mat.length >= 2){
              const uHit = mat.find(x => x.unitHint);
              if (uHit) _sp.calib.unit = uHit.unitHint;
              _sp.calib.items = mat.sort((a, b) => a.conc - b.conc);
              renderSpecFilters(box);
              renderSpecResultsAndRight();
              _toast(`已从矩阵文件解析出 ${mat.length} 条浓度光谱`);
              return;
            }
            const parsed = parseTwoColData(rd.result);
            if (parsed.pts.length < 5){ _toast('未识别到有效光谱或矩阵列'); return; }
            const pc = parseConcFromName(files[0].name);
            if (pc.unit) _sp.calib.unit = pc.unit;
            _sp.calib.items.push({
              id: 'cal_' + Date.now().toString(36),
              label: files[0].name.replace(/\.[^.]+$/, ''),
              conc: pc.conc != null ? pc.conc : _sp.calib.items.length,
              pts: parsed.pts,
              use: true
            });
            _sp.calib.items.sort((a, b) => a.conc - b.conc);
            renderSpecFilters(box);
            renderSpecResultsAndRight();
            _toast(`已追加 ${files[0].name}`);
          };
          rd.readAsText(files[0]);
          return;
        }
        Promise.all(files.map(f => new Promise(res => {
          const rd = new FileReader();
          rd.onload = () => {
            const parsed = parseTwoColData(rd.result);
            const pc = parseConcFromName(f.name);
            res(parsed.pts.length >= 5 ? { name: f.name, label: f.name.replace(/\.[^.]+$/, ''), pc, pts: parsed.pts } : null);
          };
          rd.onerror = () => res(null);
          rd.readAsText(f);
        }))).then(list => {
          const valid = list.filter(Boolean);
          if (!valid.length){ _toast('所选文件未识别到有效光谱数据'); return; }
          const uHit = valid.find(x => x.pc.unit);
          if (uHit) _sp.calib.unit = uHit.pc.unit;
          _sp.calib.items = valid.map((v, i) => ({
            id: 'cal_' + Date.now().toString(36) + '_' + i,
            label: v.label,
            conc: v.pc.conc != null ? v.pc.conc : i,
            pts: v.pts,
            use: true
          })).sort((a, b) => a.conc - b.conc);
          renderSpecFilters(box);
          renderSpecResultsAndRight();
          _toast(`已导入 ${valid.length} 条浓度光谱并排序`);
        });
      };

      const dropZ = box.querySelector('#calDropZone');
      dropZ.addEventListener('dragover', e => { e.preventDefault(); dropZ.classList.add('drag'); });
      dropZ.addEventListener('dragleave', () => dropZ.classList.remove('drag'));
      dropZ.addEventListener('drop', e => {
        e.preventDefault(); dropZ.classList.remove('drag');
        handleCalFiles(e.dataTransfer && e.dataTransfer.files);
      });
      box.querySelector('#calFiles').onchange = e => { handleCalFiles(e.target.files); e.target.value = ''; };
      box.querySelector('#calDemoBtn').onclick = () => { loadCalibDemo(); _toast('已载入 7 点 COF+Eu³⁺ 比率拟合示范谱'); };
      box.querySelector('#calClrBtn').onclick = () => { _sp.calib.items = []; renderSpecResultsAndRight(); };
      box.querySelector('#calMetric').onchange = e => {
        _sp.calib.metric = e.target.value;
        box.querySelector('#calL2Row').style.display = (_sp.calib.metric === 'ratioPeak' || _sp.calib.metric === 'ratioArea') ? 'flex' : 'none';
        renderSpecResultsAndRight();
      };
      box.querySelector('#calL1').oninput = e => { const v = Number(e.target.value); if (v > 0){ _sp.calib.l1 = v; renderSpecResultsAndRight(); } };
      box.querySelector('#calL2').oninput = e => { const v = Number(e.target.value); if (v > 0){ _sp.calib.l2 = v; renderSpecResultsAndRight(); } };
      box.querySelector('#calUnit').onchange = e => { _sp.calib.unit = e.target.value; renderSpecResultsAndRight(); };
      box.querySelectorAll('#calSigMode button').forEach(b => {
        b.onclick = () => {
          _sp.calib.sigmaMode = b.dataset.sm;
          box.querySelectorAll('#calSigMode button').forEach(x => x.classList.toggle('on', x === b));
          box.querySelector('#calSigInRow').style.display = _sp.calib.sigmaMode === 'manual' ? 'flex' : 'none';
          renderSpecResultsAndRight();
        };
      });
      box.querySelector('#calSigVal').oninput = e => { _sp.calib.sigmaManual = e.target.value; renderSpecResultsAndRight(); };
      box.querySelector('#spBaseBtn').onclick = () => { _sp.subBase = !_sp.subBase; box.querySelector('#spBaseBtn').classList.toggle('on', _sp.subBase); renderSpecResultsAndRight(); };
      box.querySelector('#spSmoothBtn').onclick = () => { _sp.smooth = !_sp.smooth; box.querySelector('#spSmoothBtn').classList.toggle('on', _sp.smooth); renderSpecResultsAndRight(); };
      return;
    }

    const ionList = [
      ['Eu', 'Eu³⁺ (红)'], ['Tb', 'Tb³⁺ (绿)'], ['Sm', 'Sm³⁺ (橙)'], ['Dy', 'Dy³⁺ (黄蓝)'], ['COF', 'COF 宽带']
    ];
    const parsed0 = parseTwoColData(_sp.raw);
    const srcLbl = _sp.preset
      ? `${SPEC_DEMOS[_sp.preset].label} · ${parsed0.pts.length} 点`
      : parsed0.pts.length ? `自定义光谱 · ${parsed0.pts.length} 点` : '未载入数据';
    const pasteOpen = !_sp.preset && !_sp.raw;

    box.innerHTML = `${modeSwitch}
      <div class="fgroup">
        <label class="sp-dropzone" id="spDropZone">
          <b>导入或拖入荧光光谱文件</b>
          <span>${_esc(srcLbl)} · 支持 .txt / .csv / .dat</span>
          <input type="file" id="spFile" accept=".txt,.csv,.tsv,.dat,.asc,.xy" hidden>
        </label>
      </div>

      <details class="facc" open>
        <summary>标准示范谱</summary>
        <div class="facc-body">
          <div class="chips" id="spPresets">
            ${Object.entries(SPEC_DEMOS).map(([k, v]) =>
              `<button type="button" class="chip${_sp.preset===k?' on':''}" data-sp-pre="${k}" title="${_esc(v.desc)}">${_esc(v.label)}</button>`
            ).join('')}
          </div>
        </div>
      </details>

      <details class="facc" open>
        <summary>待识别离子与宽带</summary>
        <div class="facc-body">
          <div class="chips" id="spIons">
            ${ionList.map(([k, lbl]) =>
              `<button type="button" class="chip${_sp.ions[k]?' on':''}" data-ion="${k}">${lbl}</button>`
            ).join('')}
          </div>
        </div>
      </details>

      <details class="facc"${pasteOpen?' open':''} id="spPasteAcc">
        <summary>粘贴两列文本 <em class="fbadge on">${parsed0.pts.length} 点</em></summary>
        <div class="facc-body">
          <textarea class="sp-ta" id="spInput" rows="4" placeholder="粘贴两列荧光光谱（波长 nm, 强度），如：&#10;545, 24000&#10;615, 38000"></textarea>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-top:5px">
            <span class="hint" style="margin:0">自动跳过表头与注释</span>
            <button type="button" class="xbtn" id="spClr">清空</button>
          </div>
        </div>
      </details>

      <details class="facc">
        <summary>寻峰与降噪 <em class="fbadge on" id="spPeakBadge">${_sp.minRel}% · ±${_sp.tol}nm</em></summary>
        <div class="facc-body">
          <div class="sp-ctrl"><span>寻峰阈值 ≥ <b id="spThV">${_sp.minRel}%</b></span><input type="range" id="spTh" min="2" max="25" step="1" value="${_sp.minRel}"></div>
          <div class="sp-ctrl"><span>匹配容差 ±<b id="spTolV">${_sp.tol} nm</b></span><input type="range" id="spTol" min="2" max="12" step="1" value="${_sp.tol}"></div>
          <div class="chips" style="margin-top:7px">
            <button type="button" class="chip${_sp.subBase?' on':''}" id="spBaseBtn">扣除最低基线</button>
            <button type="button" class="chip${_sp.smooth?' on':''}" id="spSmoothBtn">3点平滑降噪</button>
          </div>
        </div>
      </details>

      <div class="fgroup" style="border-top:1px solid var(--line);padding-top:10px;margin-top:2px">
        <div class="flabel">自定义比率传感监控</div>
        <div class="sp-ratio-sel">
          <select id="spL1" aria-label="分子波长"></select>
          <span>/</span>
          <select id="spL2" aria-label="分母波长"></select>
        </div>
      </div>`;

    syncRatioOptions(getAnalysis());
    box.querySelectorAll('[data-spmode]').forEach(b => { b.onclick = () => setSpecMode(b.dataset.spmode); });

    const ta = box.querySelector('#spInput');
    ta.value = _sp.preset
      ? `# [${SPEC_DEMOS[_sp.preset].label}] (${parsed0.pts.length} 点, ${parsed0.minX}–${parsed0.maxX} nm)\n` + _sp.raw.split('\n').slice(1, 5).join('\n') + '\n...'
      : _sp.raw;

    const handleLoadedFile = (f) => {
      if (!f) return;
      const rd = new FileReader();
      rd.onload = () => {
        const p = parseTwoColData(rd.result);
        if (p.pts.length < 5){ _toast('文件未识别到有效两列光谱数据'); return; }
        _sp.preset = '';
        _sp.raw = rd.result;
        _sp.l1 = ''; _sp.l2 = '';
        _sp.sampleName = f.name.replace(/\.[^.]+$/, '');
        renderSpecFilters(box);
        renderSpecResultsAndRight();
        _toast(`已导入 ${f.name}（${p.pts.length} 点）`);
      };
      rd.readAsText(f);
    };
    const dropZ = box.querySelector('#spDropZone');
    dropZ.addEventListener('dragover', e => { e.preventDefault(); dropZ.classList.add('drag'); });
    dropZ.addEventListener('dragleave', () => dropZ.classList.remove('drag'));
    dropZ.addEventListener('drop', e => {
      e.preventDefault(); dropZ.classList.remove('drag');
      const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      handleLoadedFile(f);
    });

    let taT = null;
    const syncSourceMeta = txt => {
      const p0 = parseTwoColData(txt);
      const sp = box.querySelector('#spDropZone span');
      const bd = box.querySelector('#spPasteAcc .fbadge');
      if (sp) sp.textContent = (p0.pts.length ? `自定义光谱 · ${p0.pts.length} 点` : '未载入数据') + ' · 支持 .txt / .csv / .dat';
      if (bd) bd.textContent = `${p0.pts.length} 点`;
    };
    ta.addEventListener('input', () => {
      clearTimeout(taT);
      const val = ta.value;
      taT = setTimeout(() => {
        _sp.preset = '';
        _sp.raw = val;
        _sp.l1 = ''; _sp.l2 = '';
        box.querySelectorAll('[data-sp-pre]').forEach(b => b.classList.remove('on'));
        syncSourceMeta(val);
        renderSpecResultsAndRight();
      }, 220);
    });
    box.querySelector('#spFile').onchange = e => {
      handleLoadedFile(e.target.files && e.target.files[0]);
      e.target.value = '';
    };
    box.querySelector('#spClr').onclick = () => {
      _sp.preset = '';
      _sp.raw = '';
      _sp.l1 = ''; _sp.l2 = '';
      ta.value = '';
      box.querySelectorAll('[data-sp-pre]').forEach(b => b.classList.remove('on'));
      syncSourceMeta('');
      renderSpecResultsAndRight();
    };
    box.querySelectorAll('[data-sp-pre]').forEach(btn => {
      btn.onclick = () => {
        const k = btn.dataset.spPre;
        _sp.preset = k;
        _sp.raw = SPEC_DEMOS[k].text();
        _sp.l1 = ''; _sp.l2 = '';
        _sp.sampleName = k === 'triple' ? 'COF+Tb+Eu' : k === 'eu' ? 'Eu-PDA' : k === 'tb' ? 'Tb-COF' : '白光COF';
        renderSpecFilters(box);
        renderSpecResultsAndRight();
      };
    });
    box.querySelectorAll('[data-ion]').forEach(btn => {
      btn.onclick = () => {
        const k = btn.dataset.ion;
        _sp.ions[k] = !_sp.ions[k];
        btn.classList.toggle('on', _sp.ions[k]);
        renderSpecResultsAndRight();
      };
    });
    const syncPkBadge = () => {
      const b = box.querySelector('#spPeakBadge');
      if (b) b.textContent = `${_sp.minRel}% · ±${_sp.tol}nm`;
    };
    box.querySelector('#spTh').oninput = e => {
      _sp.minRel = Number(e.target.value) || 5;
      box.querySelector('#spThV').textContent = _sp.minRel + '%';
      syncPkBadge();
      renderSpecResultsAndRight();
    };
    box.querySelector('#spTol').oninput = e => {
      _sp.tol = Number(e.target.value) || 6;
      box.querySelector('#spTolV').textContent = _sp.tol + ' nm';
      syncPkBadge();
      renderSpecResultsAndRight();
    };
    box.querySelector('#spBaseBtn').onclick = () => {
      _sp.subBase = !_sp.subBase;
      box.querySelector('#spBaseBtn').classList.toggle('on', _sp.subBase);
      renderSpecResultsAndRight();
    };
    box.querySelector('#spSmoothBtn').onclick = () => {
      _sp.smooth = !_sp.smooth;
      box.querySelector('#spSmoothBtn').classList.toggle('on', _sp.smooth);
      renderSpecResultsAndRight();
    };
    box.querySelector('#spL1').onchange = e => { _sp.l1 = e.target.value; renderSpecResultsAndRight(); };
    box.querySelector('#spL2').onchange = e => { _sp.l2 = e.target.value; renderSpecResultsAndRight(); };
  }

  function renderSpecResultsAndRight(){
    const res = getAnalysis();
    if (_sp.mode !== 'calib') syncRatioOptions(res);
    renderSpecMain(document.getElementById('cards'), res);
    renderSpecRight(document.getElementById('detail'), res);
    if (typeof updateHeaderStats === 'function') updateHeaderStats(res);
  }

  function renderCalibMain(box, res){
    const cal = (res && res.calib) || computeCalibration();
    const cCfg = _sp.calib;
    const cntEl = document.getElementById('cnt');
    if (cntEl){
      const nAct = cal.rows.filter(r => r.use).length;
      cntEl.textContent = cal.rows.length
        ? `多浓度系列 ${cal.rows.length} 条（拟合 ${nAct} 点）${cal.fit ? ` · R²=${cal.fit.r2.toFixed(4)}` : ''}`
        : '多浓度定量拟合 (LOD)';
    }
    const topModeBar = `
      <div class="cal-top-bar">
        <div class="seg">
          <button type="button" data-spmode="single">单谱标峰</button>
          <button type="button" data-spmode="calib" class="on">多浓度拟合 · LOD</button>
        </div>
        <span class="hint" style="margin:0">一次导入梯度浓度光谱，自动算比率、线性方程、R²、LOD 与 CIE 变色轨迹</span>
      </div>`;

    if (!cal.rows.length){
      _sp.calib.lastCalibSvg = '';
      _sp.calib.lastOverlaySvg = '';
      box.innerHTML = `${topModeBar}
        <div class="sp-card" style="text-align:center;padding:30px 18px">
          <div style="font-size:13.5px;font-weight:650;margin-bottom:6px">尚未导入梯度浓度光谱</div>
          <div class="hint" style="margin:0 auto 14px;max-width:460px">在左栏多选不同浓度荧光文件（文件名带浓度如 <code>Eu_20uM.txt</code>）或单个多列表格导入；也可以下方一键加载示范或粘贴浓度-响应数据：</div>
          <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin-bottom:14px">
            <button type="button" class="xbtn acc" id="calMainDemo">载入 7 点 COF+Eu³⁺ 示范谱 (0–100 μM)</button>
          </div>
          <textarea class="sp-ta" id="calPasteMat" rows="4" placeholder="支持从 Excel/Origin 直接复制两类格式粘贴到这里：&#10;1) 多列光谱矩阵：波长(nm)    0uM    5uM    10uM ...&#10;2) 简洁两列响应表：浓度    I615/I448"></textarea>
        </div>`;
      box.querySelectorAll('[data-spmode]').forEach(b => { b.onclick = () => setSpecMode(b.dataset.spmode); });
      box.querySelector('#calMainDemo').onclick = () => { loadCalibDemo(); _toast('已载入 7 点比率传感示范谱'); };
      box.querySelector('#calPasteMat').addEventListener('paste', e => setTimeout(() => parseCalibPaste(e.target.value), 50));
      box.querySelector('#calPasteMat').addEventListener('change', e => parseCalibPaste(e.target.value));
      return;
    }

    const isLight = _theme() === 'light';
    const cBg = isLight ? '#ffffff' : '#101622';
    const cGrid = isLight ? '#e2e8f0' : '#222b3d';
    const cAxis = isLight ? '#94a3b8' : '#465572';
    const cTxt = isLight ? '#475569' : '#94a3b8';
    const cAcc = isLight ? '#0d9488' : '#2dd4bf';
    const cLine = isLight ? '#dc2626' : '#f87171';
    const palette = ['#0ea5e9','#14b8a6','#22c55e','#eab308','#f97316','#ef4444','#a855f7'];
    const rowCol = idx => {
      if (cal.rows.length <= 1) return palette[0];
      const pos = (idx / (cal.rows.length - 1)) * (palette.length - 1);
      return palette[Math.round(pos)];
    };

    // 1) Multi-spectrum overlay SVG
    const minXs = cal.rows.filter(r => r.work.length).map(r => r.work[0].x);
    const maxXs = cal.rows.filter(r => r.work.length).map(r => r.work[r.work.length - 1].x);
    const xMin = minXs.length ? Math.min(...minXs) : 380;
    const xMax = maxXs.length ? Math.max(...maxXs) : 740;
    const W = 680, Ho = 228, pL = 44, pR = 16, pT = 22, pB = 34;
    const pW = W - pL - pR, pH = Ho - pT - pB;
    const ox = x => pL + ((x - xMin) / Math.max(1, xMax - xMin)) * pW;
    const oy = y => pT + pH - (y / cal.maxGlobalY) * pH;
    const oTicks = [];
    for (let t = Math.ceil(xMin / 50) * 50; t <= xMax; t += 50) oTicks.push(t);

    const curvesHtml = cal.rows.map((r, idx) => {
      if (!r.work.length) return '';
      const stride = Math.max(1, Math.floor(r.work.length / 400));
      let d = '';
      for (let i = 0; i < r.work.length; i += stride){
        d += (i ? 'L' : 'M') + ox(r.work[i].x).toFixed(1) + ',' + oy(r.work[i].y).toFixed(1);
      }
      return `<path d="${d}" fill="none" stroke="${rowCol(idx)}" stroke-width="${r.use?1.7:1.0}" stroke-opacity="${r.use?0.92:0.35}" stroke-linejoin="round"/>`;
    }).join('');

    const showL2 = cCfg.metric === 'ratioPeak' || cCfg.metric === 'ratioArea';
    const overlaySvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${Ho}" width="100%" style="display:block;border-radius:8px;background:${cBg}">
      <rect x="0" y="0" width="${W}" height="${Ho}" fill="${cBg}" rx="8"/>
      ${oTicks.map(t => `<g><line x1="${ox(t).toFixed(1)}" y1="${pT}" x2="${ox(t).toFixed(1)}" y2="${pT+pH}" stroke="${cGrid}"/><text x="${ox(t).toFixed(1)}" y="${Ho-10}" font-size="9.5" fill="${cTxt}" text-anchor="middle" font-family="ui-monospace,Menlo,monospace">${t}</text></g>`).join('')}
      <line x1="${pL}" y1="${pT+pH}" x2="${W-pR}" y2="${pT+pH}" stroke="${cAxis}"/>
      <line x1="${ox(cal.l1).toFixed(1)}" y1="${pT}" x2="${ox(cal.l1).toFixed(1)}" y2="${pT+pH}" stroke="${cLine}" stroke-dasharray="4 3" stroke-width="1.2"/>
      <text x="${ox(cal.l1).toFixed(1)}" y="${pT-6}" font-size="9" font-weight="650" fill="${cLine}" text-anchor="middle" font-family="ui-monospace,Menlo,monospace">λ₁ ${cal.l1}</text>
      ${showL2 ? `<line x1="${ox(cal.l2).toFixed(1)}" y1="${pT}" x2="${ox(cal.l2).toFixed(1)}" y2="${pT+pH}" stroke="${cAcc}" stroke-dasharray="4 3" stroke-width="1.2"/><text x="${ox(cal.l2).toFixed(1)}" y="${pT-6}" font-size="9" font-weight="650" fill="${cAcc}" text-anchor="middle" font-family="ui-monospace,Menlo,monospace">λ₂ ${cal.l2}</text>` : ''}
      ${curvesHtml}
      <text x="${W-pR}" y="${Ho-10}" font-size="9" fill="${cTxt}" text-anchor="end">nm</text>
      <text x="14" y="${Ho/2}" font-size="9.5" fill="${cTxt}" text-anchor="middle" transform="rotate(-90 14 ${Ho/2})">强度 (a.u.)</text>
    </svg>`;
    cCfg.lastOverlaySvg = overlaySvg;

    // 2) Calibration Linear Fit SVG
    const Hc = 248, cpL = 54, cpR = 20, cpT = 24, cpB = 38;
    const cpW = W - cpL - cpR, cpH = Hc - cpT - cpB;
    const allC = cal.rows.map(r => r.conc).filter(Number.isFinite);
    const allY = cal.rows.map(r => r.y).filter(Number.isFinite);
    const maxC = Math.max(1e-6, ...allC), minC = Math.min(0, ...allC);
    const maxYv = Math.max(1e-6, ...allY), minYv = Math.min(0, ...allY);
    const xPad = (maxC - minC) * 0.08 || 1;
    const yPad = (maxYv - minYv) * 0.14 || 0.1;
    const cx0 = minC - xPad * 0.3, cx1 = maxC + xPad;
    const cy0 = minYv - yPad * 0.3, cy1 = maxYv + yPad;
    const fx = c => cpL + ((c - cx0) / (cx1 - cx0)) * cpW;
    const fy = y => cpT + cpH - ((y - cy0) / (cy1 - cy0)) * cpH;

    const fit = cal.fit;
    const metricNames = {
      ratioPeak: `I(${cal.l1}) / I(${cal.l2})`,
      ratioArea: `Area(${cal.l1}) / Area(${cal.l2})`,
      single: `I(${cal.l1})`,
      sv: `I₀/I(${cal.l1}) − 1`
    };
    const metricLbl = metricNames[cCfg.metric] || 'Response';

    let fitLineSvg = '', fitBoxSvg = '';
    if (fit){
      const lx1 = fit.cMin, lx2 = fit.cMax;
      fitLineSvg = `<line x1="${fx(lx1).toFixed(1)}" y1="${fy(fit.k*lx1+fit.b).toFixed(1)}" x2="${fx(lx2).toFixed(1)}" y2="${fy(fit.k*lx2+fit.b).toFixed(1)}" stroke="${cLine}" stroke-width="2" stroke-dasharray="5 3"/>`;
      const signB = fit.b >= 0 ? `+ ${fmtSci(fit.b)}` : `− ${fmtSci(Math.abs(fit.b))}`;
      const eqTxt = `y = ${fmtSci(fit.k)}x ${signB}`;
      const r2Txt = `R² = ${fit.r2.toFixed(4)}`;
      const lodTxt = fit.lod != null ? `LOD = ${fmtSci(fit.lod)} ${cCfg.unit}` : 'LOD: —';
      fitBoxSvg = `<g>
        <rect x="${cpL+10}" y="${cpT+6}" width="212" height="52" rx="6" fill="${isLight?'rgba(248,250,252,0.92)':'rgba(16,22,34,0.90)'}" stroke="${cGrid}"/>
        <text x="${cpL+18}" y="${cpT+22}" font-size="10.5" font-weight="650" fill="${isLight?'#0f172a':'#f1f5f9'}" font-family="ui-monospace,Menlo,monospace">${_esc(eqTxt)}</text>
        <text x="${cpL+18}" y="${cpT+37}" font-size="10" fill="${cAcc}" font-weight="650" font-family="ui-monospace,Menlo,monospace">${r2Txt}</text>
        <text x="${cpL+18}" y="${cpT+51}" font-size="10" fill="${cLine}" font-weight="600" font-family="ui-monospace,Menlo,monospace">${_esc(lodTxt)}</text>
      </g>`;
    }

    const calSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${Hc}" width="100%" style="display:block;border-radius:8px;background:${cBg}">
      <rect x="0" y="0" width="${W}" height="${Hc}" fill="${cBg}" rx="8"/>
      ${[0,0.25,0.5,0.75,1].map(f => {
        const yv = cy0 + f * (cy1 - cy0), ypx = fy(yv).toFixed(1);
        const xv = cx0 + f * (cx1 - cx0), xpx = fx(xv).toFixed(1);
        return `<line x1="${cpL}" y1="${ypx}" x2="${W-cpR}" y2="${ypx}" stroke="${cGrid}"/><text x="${cpL-6}" y="${Number(ypx)+3}" font-size="9" fill="${cTxt}" text-anchor="end" font-family="ui-monospace,Menlo,monospace">${fmtSci(yv)}</text>
          <line x1="${xpx}" y1="${cpT}" x2="${xpx}" y2="${cpT+cpH}" stroke="${cGrid}"/><text x="${xpx}" y="${Hc-12}" font-size="9" fill="${cTxt}" text-anchor="middle" font-family="ui-monospace,Menlo,monospace">${fmtSci(xv)}</text>`;
      }).join('')}
      <rect x="${cpL}" y="${cpT}" width="${cpW}" height="${cpH}" fill="none" stroke="${cAxis}"/>
      ${fitLineSvg}
      ${cal.rows.map((r, i) => {
        const xPx = fx(r.conc).toFixed(1), yPx = fy(r.y).toFixed(1), col = rowCol(i);
        return r.use
          ? `<circle cx="${xPx}" cy="${yPx}" r="4.5" fill="${col}" stroke="${isLight?'#fff':'#0b0f17'}" stroke-width="1.3"><title>${_esc(r.it.label)}: (${r.conc}, ${fmtSci(r.y)})</title></circle>`
          : `<circle cx="${xPx}" cy="${yPx}" r="4" fill="none" stroke="${cTxt}" stroke-width="1.3" opacity="0.65"><title>${_esc(r.it.label)} [未参与拟合]</title></circle>`;
      }).join('')}
      ${fitBoxSvg}
      <text x="${cpL+cpW/2}" y="${Hc-1}" font-size="9.5" fill="${cTxt}" text-anchor="middle">浓度 (${_esc(cCfg.unit)})</text>
      <text x="13" y="${cpT+cpH/2}" font-size="9.5" fill="${cTxt}" text-anchor="middle" transform="rotate(-90 13 ${cpT+cpH/2})">${_esc(metricLbl)}</text>
    </svg>`;
    cCfg.lastCalibSvg = calSvg;

    const eqStr = fit ? `y = ${fmtSci(fit.k)}x ${fit.b>=0?'+':'−'} ${fmtSci(Math.abs(fit.b))}` : '需勾选 ≥ 2 个点';
    box.innerHTML = `${topModeBar}
      <div class="sp-card">
        <div class="sp-sec-hd">
          <span>梯度光谱叠加（${cal.rows.length} 条）</span>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <button type="button" class="xbtn" id="calExpOvlSvg">导出叠加谱 SVG</button>
          </div>
        </div>
        <div class="sp-plot-box">${overlaySvg}</div>
      </div>

      <div class="sp-diag-grid cal-diag-4">
        <div class="sp-diag-card"><div class="sp-diag-hd"><span>拟合方程 (${_esc(metricLbl)})</span><b>${_esc(eqStr)}</b></div><div class="sp-diag-sub">${fit?`斜率 k = ${fmtSci(fit.k)} / ${cCfg.unit}`:'至少保留 2 个不同浓度点'}</div></div>
        <div class="sp-diag-card"><div class="sp-diag-hd"><span>线性相关系数</span><b>${fit?`R² = ${fit.r2.toFixed(4)}`:'—'}</b></div><div class="sp-diag-sub">${fit?(fit.r2>=0.995?'线性极佳，可直接用于工作曲线':fit.r2>=0.98?'线性良好，可尝试取消高浓度饱和点':'线性偏低，请检查饱和或浓度区间'):'—'}</div></div>
        <div class="sp-diag-card custom"><div class="sp-diag-hd"><span>检出限 LOD (3σ/|k|)</span><b>${fit&&fit.lod!=null?`${fmtSci(fit.lod)} ${_esc(cCfg.unit)}`:'—'}</b></div><div class="sp-diag-sub">${fit&&fit.sigmaSrc?_esc(fit.sigmaSrc):'至少需 3 点估算'}</div></div>
        <div class="sp-diag-card"><div class="sp-diag-hd"><span>LOQ 与线性范围</span><b>${fit&&fit.loq!=null?`${fmtSci(fit.loq)} ${_esc(cCfg.unit)}`:'—'}</b></div><div class="sp-diag-sub">${fit?`线性区间 ${fit.cMin}–${fit.cMax} ${cCfg.unit} (n=${fit.n})`:'—'}</div></div>
      </div>

      <div class="sp-card" style="margin-top:11px">
        <div class="sp-sec-hd">
          <span>工作曲线与检出限拟合</span>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <button type="button" class="xbtn acc" id="calSyncCie">全部同步到 CIE 轨迹 →</button>
            <button type="button" class="xbtn" id="calExpCalSvg">导出拟合图 SVG</button>
            <button type="button" class="xbtn" id="calExpCsv">导出汇总 CSV</button>
          </div>
        </div>
        <div class="sp-plot-box">${calSvg}</div>
      </div>

      <div class="sp-card" style="margin-top:11px">
        <div class="sp-sec-hd"><span>各浓度样本明细（勾选参与拟合 · 可直接改浓度）</span><span class="hint" style="margin:0">取消高浓度饱和点即可实时更新 R² 与 LOD</span></div>
        <div class="pk-tbl cal-tbl">
          <div class="pk-tr pk-th"><span>拟合</span><span>浓度 (${_esc(cCfg.unit)})</span><span>样本</span><span>响应 y</span><span>CIE (x, y)</span><span></span></div>
          ${cal.rows.map((r, i) => `
            <div class="pk-tr">
              <span><input type="checkbox" class="cal-use" data-cidx="${i}" ${r.use?'checked':''}></span>
              <span><input type="number" class="cal-conc-in" data-cidx="${i}" value="${r.conc}" step="any"></span>
              <span title="${_esc(r.it.label)}" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap"><i class="sp-dot" style="background:${rowCol(i)}"></i>${_esc(r.it.label)}</span>
              <span style="font-weight:600">${fmtSci(r.y)}</span>
              <span>${r.cie?`<i class="sp-dot" style="background:${r.cie.hex}"></i>(${r.cie.x.toFixed(3)}, ${r.cie.y.toFixed(3)})`:'—'}</span>
              <span><button type="button" class="traj-del" data-cdel="${i}" title="移除该样本">✕</button></span>
            </div>`).join('')}
        </div>
      </div>`;

    box.querySelectorAll('[data-spmode]').forEach(b => { b.onclick = () => setSpecMode(b.dataset.spmode); });
    box.querySelector('#calExpOvlSvg').onclick = () => {
      if (!cCfg.lastOverlaySvg) return;
      triggerBlobDownload(new Blob([cCfg.lastOverlaySvg], { type: 'image/svg+xml;charset=utf-8' }), 'COF_multi_spectra_overlay.svg');
    };
    box.querySelector('#calExpCalSvg').onclick = () => {
      if (!cCfg.lastCalibSvg) return;
      triggerBlobDownload(new Blob([cCfg.lastCalibSvg], { type: 'image/svg+xml;charset=utf-8' }), 'COF_calibration_LOD.svg');
    };
    box.querySelector('#calExpCsv').onclick = () => {
      const header = ['Sample', `Conc_${cCfg.unit}`, 'UsedInFit', 'Response_Y', 'CIE_x', 'CIE_y'];
      const lines = [header.join(',')].concat(cal.rows.map(r => [
        `"${String(r.it.label).replace(/"/g,'""')}"`, r.conc, r.use ? 1 : 0, r.y.toFixed(6),
        r.cie ? r.cie.x.toFixed(4) : '', r.cie ? r.cie.y.toFixed(4) : ''
      ].join(',')));
      triggerBlobDownload(new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' }), 'COF_calibration_summary.csv');
      _toast('已导出多浓度拟合汇总 CSV');
    };
    box.querySelector('#calSyncCie').onclick = () => {
      const pts = cal.rows.filter(r => r.cie).map(r => ({
        label: `${r.conc} ${cCfg.unit}`,
        x: r.cie.x,
        y: r.cie.y,
        hex: r.cie.hex
      }));
      if (!pts.length){ _toast('当前光谱不含 380–780 nm 可见区，无法算 CIE'); return; }
      _sp.traj = pts.slice(0, 24);
      saveTraj(_sp.traj);
      renderSpecRight(document.getElementById('detail'), res);
      _toast(`已同步 ${pts.length} 个浓度点至右侧 CIE 1931 变色轨迹`);
    };
    box.querySelectorAll('.cal-use').forEach(cb => {
      cb.onchange = () => { _sp.calib.items[Number(cb.dataset.cidx)].use = cb.checked; renderSpecResultsAndRight(); };
    });
    box.querySelectorAll('.cal-conc-in').forEach(inp => {
      inp.onchange = () => {
        const v = Number(inp.value);
        if (Number.isFinite(v)){
          _sp.calib.items[Number(inp.dataset.cidx)].conc = v;
          renderSpecResultsAndRight();
        }
      };
    });
    box.querySelectorAll('[data-cdel]').forEach(b => {
      b.onclick = () => { _sp.calib.items.splice(Number(b.dataset.cdel), 1); renderSpecResultsAndRight(); };
    });
  }

  function parseCalibPaste(txt){
    const mat = parseMultiColMatrix(txt);
    if (mat.length >= 2){
      _sp.calib.items = mat.sort((a, b) => a.conc - b.conc);
      renderSpecFilters(document.getElementById('filters'));
      renderSpecResultsAndRight();
      _toast(`已解析 ${mat.length} 列光谱矩阵`);
      return;
    }
    const two = parseTwoColData(txt);
    if (two.pts.length >= 2){
      _sp.calib.metric = 'single';
      _sp.calib.items = two.pts.map((p, i) => ({
        id: 'pt_' + i,
        label: `Conc ${p.x}`,
        conc: p.x,
        pts: [{ x: _sp.calib.l1 - 2, y: p.y }, { x: _sp.calib.l1, y: p.y }, { x: _sp.calib.l1 + 2, y: p.y }],
        use: true
      }));
      renderSpecFilters(document.getElementById('filters'));
      renderSpecResultsAndRight();
      _toast(`已导入 ${two.pts.length} 组 (浓度, 响应值) 数据`);
    } else {
      _toast('未识别到多列光谱矩阵或两列浓度-响应表');
    }
  }

  function renderSpecMain(box, res){
    if (!box) return;
    res = res || getAnalysis();
    if (_sp.mode === 'calib' || res.mode === 'calib'){
      renderCalibMain(box, res);
      return;
    }
    const cntEl = document.getElementById('cnt');
    if (cntEl) cntEl.textContent = res.work.length ? `已识别 ${res.peaks.length} 个发射峰（${res.minX.toFixed(0)}–${res.maxX.toFixed(0)} nm）` : '等待导入光谱';

    if (!res.work.length){
      box.innerHTML = `<div class="cal-top-bar"><div class="seg"><button type="button" data-spmode="single" class="on">单谱标峰</button><button type="button" data-spmode="calib">多浓度拟合 · LOD</button></div></div><div class="empty">请在左侧选择内置示范谱，或上传 / 粘贴两列发射光谱（波长 nm, 强度）。</div>`;
      box.querySelectorAll('[data-spmode]').forEach(b => { b.onclick = () => setSpecMode(b.dataset.spmode); });
      _sp.lastSvg = '';
      return;
    }

    const xMin = Math.min(380, Math.floor(res.minX / 10) * 10);
    const xMax = Math.max(720, Math.ceil(res.maxX / 10) * 10);
    const W = 680, H = 274, padL = 42, padR = 16, padT = 28, padB = 38;
    const pw = W - padL - padR, ph = H - padT - padB;
    const px = x => padL + ((x - xMin) / Math.max(1, xMax - xMin)) * pw;
    const py = y => padT + ph - (y / 100) * ph;

    const isLight = _theme() === 'light';
    const cBg = isLight ? '#ffffff' : '#101622';
    const cGrid = isLight ? '#e2e8f0' : '#222b3d';
    const cAxis = isLight ? '#94a3b8' : '#465572';
    const cTxt = isLight ? '#475569' : '#94a3b8';
    const cCurve = isLight ? '#0f172a' : '#e2e8f0';

    const stride = Math.max(1, Math.floor(res.rel.length / 900));
    let curveD = '';
    for (let i = 0; i < res.rel.length; i += stride){
      curveD += (i ? 'L' : 'M') + px(res.rel[i].x).toFixed(1) + ',' + py(res.rel[i].y).toFixed(1);
    }
    const areaD = curveD + `L${px(res.maxX).toFixed(1)},${py(0).toFixed(1)}L${px(res.minX).toFixed(1)},${py(0).toFixed(1)}Z`;

    // Non-overlapping peak annotations
    const pksSorted = res.peaks.slice().sort((a, b) => b.relI - a.relI);
    const placed = [];
    for (const pk of pksSorted){
      if (placed.length >= 10) break;
      const xPx = px(pk.nm);
      if (placed.some(q => Math.abs(q.xPx - xPx) < 42)) continue;
      placed.push({ pk, xPx });
    }

    const ticks = [];
    for (let t = Math.ceil(xMin / 50) * 50; t <= xMax; t += 50) ticks.push(t);

    // Visible spectrum rainbow gradient stops covering xMin..xMax
    const stops = [
      [380, '#6d28d9'], [420, '#4f46e5'], [450, '#2563eb'], [490, '#06b6d4'],
      [530, '#22c55e'], [570, '#eab308'], [600, '#f97316'], [640, '#ef4444'], [720, '#991b1b']
    ].map(([nm, col]) => {
      const pct = Math.max(0, Math.min(100, ((nm - xMin) / Math.max(1, xMax - xMin)) * 100));
      return `<stop offset="${pct.toFixed(1)}%" stop-color="${col}"/>`;
    }).join('');

    const svgStr = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" id="specMainSvg" style="display:block;border-radius:8px">
      <defs>
        <linearGradient id="visRainbow" x1="0%" y1="0%" x2="100%" y2="0%">${stops}</linearGradient>
        <linearGradient id="spArea" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="var(--acc)" stop-opacity="0.22"/>
          <stop offset="100%" stop-color="var(--acc)" stop-opacity="0.01"/>
        </linearGradient>
      </defs>
      <rect x="0" y="0" width="${W}" height="${H}" fill="${cBg}" rx="8"/>
      ${ticks.map(t => `<g>
        <line x1="${px(t).toFixed(1)}" y1="${padT}" x2="${px(t).toFixed(1)}" y2="${padT+ph}" stroke="${cGrid}" stroke-width="1"/>
        <text x="${px(t).toFixed(1)}" y="${H-8}" font-size="10" fill="${cTxt}" text-anchor="middle" font-family="ui-monospace,Menlo,monospace">${t}</text>
      </g>`).join('')}
      <rect x="${padL}" y="${padT+ph+4}" width="${pw}" height="5" rx="2.5" fill="url(#visRainbow)" opacity="0.88"/>
      <line x1="${padL}" y1="${padT+ph}" x2="${W-padR}" y2="${padT+ph}" stroke="${cAxis}" stroke-width="1"/>
      <text x="${W-padR}" y="${H-8}" font-size="9.5" fill="${cTxt}" text-anchor="end">nm</text>
      <text x="14" y="${H/2}" font-size="10" fill="${cTxt}" text-anchor="middle" transform="rotate(-90 14 ${H/2})">归一化强度 (%)</text>
      <path d="${areaD}" fill="url(#spArea)"/>
      <path d="${curveD}" fill="none" stroke="${cCurve}" stroke-width="1.65" stroke-linejoin="round"/>
      ${placed.map(({ pk, xPx }) => {
        const yP = py(pk.relI);
        const yTxt = Math.max(15, yP - 9);
        const lbl = pk.ion === 'COF' ? `COF ${pk.nm.toFixed(0)}`
          : pk.ion !== 'other' ? `${pk.ionLabel.replace('³⁺','')} ${pk.nm.toFixed(0)}`
          : `${pk.nm.toFixed(0)}`;
        return `<g>
          <circle cx="${xPx.toFixed(1)}" cy="${yP.toFixed(1)}" r="3.4" fill="${pk.color}"/>
          <text x="${xPx.toFixed(1)}" y="${yTxt.toFixed(1)}" font-size="9.5" font-weight="600" fill="${pk.color}" text-anchor="middle" font-family="ui-monospace,Menlo,monospace">${_esc(lbl)}</text>
        </g>`;
      }).join('')}
      <line id="spCrossX" x1="0" y1="${padT}" x2="0" y2="${padT+ph}" stroke="${cTxt}" stroke-dasharray="3 3" stroke-opacity="0" stroke-width="1"/>
    </svg>`;

    _sp.lastSvg = svgStr.replace(/var\(--acc\)/g, isLight ? '#0d9488' : '#2dd4bf');

    const ratioCardsHtml = res.diag.map(d => `
      <div class="sp-diag-card">
        <div class="sp-diag-hd"><span>${_esc(d.title)}</span><b>${_esc(d.val)}</b></div>
        <div class="sp-diag-sub">${_esc(d.sub)}</div>
      </div>`).join('')
      + (res.customRatio ? `
      <div class="sp-diag-card custom">
        <div class="sp-diag-hd"><span>自定义比率 I(${res.customRatio.l1})/I(${res.customRatio.l2})</span><b>峰高比 ${res.customRatio.rPeak.toFixed(2)}</b></div>
        <div class="sp-diag-sub">积分比 (±10 nm) ${res.customRatio.rArea.toFixed(2)} · 适于比率传感定量对比</div>
      </div>` : '');

    box.innerHTML = `
      <div class="cal-top-bar">
        <div class="seg">
          <button type="button" data-spmode="single" class="on">单谱标峰</button>
          <button type="button" data-spmode="calib">多浓度拟合 · LOD</button>
        </div>
        <span class="hint" style="margin:0">单谱自动区分 COF 宽带与 4f 锐峰；切换「多浓度拟合」算线性 R² 与 LOD</span>
      </div>
      <div class="sp-card">
        <div class="sp-plot-box" id="spPlotBox">${svgStr}</div>
        <div class="pxrd-readout" id="spReadout">将鼠标移入发射光谱查看任意波长即时强度（底部为 380–780 nm 可见光波段色带）</div>
      </div>
      ${ratioCardsHtml ? `<div class="sp-diag-grid">${ratioCardsHtml}</div>` : ''}
      <div class="sp-card" style="margin-top:12px">
        <div class="sp-sec-hd"><span>自动标峰与跃迁归属（${res.peaks.length} 个峰）</span><span class="hint" style="margin:0">宽带 FWHM ≥ 35 nm 自动区分于稀土锐峰</span></div>
        ${res.peaks.length ? `<div class="pk-tbl sp-tbl">
          <div class="pk-tr pk-th"><span>峰位</span><span>相对强度</span><span>半峰宽</span><span>归属与跃迁</span><span>判据说明</span></div>
          ${res.peaks.map(p => `<div class="pk-tr">
            <span style="font-weight:600">${p.nm.toFixed(1)} nm</span>
            <span>${p.relI.toFixed(1)}%</span>
            <span>${p.fwhm.toFixed(1)} nm</span>
            <span><i class="sp-dot" style="background:${p.color}"></i><b>${_esc(p.ionLabel)}</b> ${_esc(p.tr)}</span>
            <span class="sp-note">${_esc(p.note)}</span>
          </div>`).join('')}
        </div>` : '<div class="hint">当前阈值下未检测到显著发射峰，请调低左侧「寻峰阈值」。</div>'}
      </div>`;

    const svgEl = box.querySelector('#specMainSvg');
    box.querySelectorAll('[data-spmode]').forEach(b => { b.onclick = () => setSpecMode(b.dataset.spmode); });
    const cross = box.querySelector('#spCrossX');
    const read = box.querySelector('#spReadout');
    if (svgEl && cross && read){
      svgEl.addEventListener('mousemove', e => {
        const rect = svgEl.getBoundingClientRect();
        const sx = ((e.clientX - rect.left) / rect.width) * W;
        if (sx < padL || sx > W - padR){ cross.setAttribute('stroke-opacity', '0'); return; }
        const nm = xMin + ((sx - padL) / pw) * (xMax - xMin);
        const val = interpolateAt(res.rel, nm);
        cross.setAttribute('x1', sx.toFixed(1));
        cross.setAttribute('x2', sx.toFixed(1));
        cross.setAttribute('stroke-opacity', '0.55');
        read.innerHTML = `<b>λ = ${nm.toFixed(1)} nm</b> · 归一化强度 ${val.toFixed(1)}%`;
      });
      svgEl.addEventListener('mouseleave', () => cross.setAttribute('stroke-opacity', '0'));
    }
  }

  function drawCieCanvas(canvas, curCie, traj){
    if (!canvas || !canvas.getContext) return;
    const isLight = _theme() === 'light';
    const dpr = Math.min(2.5, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
    const cssSize = Math.max(260, Math.min(344, canvas.parentElement ? canvas.parentElement.clientWidth - 20 : 320));
    canvas.style.width = cssSize + 'px';
    canvas.style.height = cssSize + 'px';
    canvas.width = Math.round(cssSize * dpr);
    canvas.height = Math.round(cssSize * dpr);

    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const W = cssSize, H = cssSize;
    const padL = 36, padR = 18, padT = 20, padB = 30;
    const pw = W - padL - padR, ph = H - padT - padB;
    const maxX = 0.80, maxY = 0.90;
    const px = x => padL + (x / maxX) * pw;
    const py = y => padT + ph - (y / maxY) * ph;

    ctx.fillStyle = isLight ? '#ffffff' : '#0e131e';
    ctx.fillRect(0, 0, W, H);

    // Clip to CIE horseshoe and render true sRGB color fill
    const locus = CIE_LOCUS.filter(p => p.nm <= 700);
    ctx.save();
    ctx.beginPath();
    locus.forEach((p, idx) => {
      if (idx === 0) ctx.moveTo(px(p.x), py(p.y));
      else ctx.lineTo(px(p.x), py(p.y));
    });
    ctx.closePath();
    ctx.clip();

    const stepPx = 2;
    for (let cy = padT; cy <= padT + ph; cy += stepPx){
      const yv = ((padT + ph - cy) / ph) * maxY;
      if (yv <= 0) continue;
      for (let cx = padL; cx <= padL + pw; cx += stepPx){
        const xv = ((cx - padL) / pw) * maxX;
        if (xv + yv > 1.002) continue;
        ctx.fillStyle = xyzToHex(xv, yv);
        ctx.fillRect(cx, cy, stepPx + 0.5, stepPx + 0.5);
      }
    }
    ctx.restore();

    // Grid inside axis area
    ctx.strokeStyle = isLight ? 'rgba(15,23,42,0.10)' : 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1;
    for (let g = 0.2; g <= 0.8 + 1e-6; g += 0.2){
      ctx.beginPath(); ctx.moveTo(px(g), padT); ctx.lineTo(px(g), padT + ph); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(padL, py(g)); ctx.lineTo(padL + pw, py(g)); ctx.stroke();
    }

    // sRGB gamut triangle (D65)
    const srgbVerts = [[0.64, 0.33], [0.30, 0.60], [0.15, 0.06]];
    ctx.save();
    ctx.setLineDash([4, 3]);
    ctx.strokeStyle = 'rgba(255,255,255,0.68)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    srgbVerts.forEach(([vx, vy], i) => { if (i === 0) ctx.moveTo(px(vx), py(vy)); else ctx.lineTo(px(vx), py(vy)); });
    ctx.closePath();
    ctx.stroke();
    ctx.restore();

    // Horseshoe outer border
    ctx.strokeStyle = isLight ? '#0f172a' : '#e2e8f0';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    locus.forEach((p, i) => { if (i === 0) ctx.moveTo(px(p.x), py(p.y)); else ctx.lineTo(px(p.x), py(p.y)); });
    ctx.closePath();
    ctx.stroke();

    // Spectral locus wavelength ticks pushed radially outward from white point E
    const wlMarks = [465, 485, 505, 525, 555, 580, 605, 650];
    ctx.font = '8.5px ui-monospace, Menlo, monospace';
    ctx.fillStyle = isLight ? '#475569' : '#cbd5e1';
    ctx.textAlign = 'center';
    const ecx = px(0.32), ecy = py(0.32);
    for (const nm of wlMarks){
      const p = CIE_LOCUS.find(u => u.nm === nm);
      if (!p) continue;
      const gx = px(p.x), gy = py(p.y);
      ctx.fillRect(gx - 1.5, gy - 1.5, 3, 3);
      const vx = gx - ecx, vy = gy - ecy;
      const vlen = Math.max(1, Math.hypot(vx, vy));
      const off = p.y > 0.72 ? 10 : 12;
      ctx.fillText(String(nm), gx + (vx / vlen) * off, gy + (vy / vlen) * off + 3);
    }

    // Equal-energy white E (0.3333, 0.3333)
    const ex = px(1 / 3), ey = py(1 / 3);
    ctx.strokeStyle = 'rgba(15,23,42,0.85)';
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(ex, ey, 3.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 9px sans-serif';
    ctx.fillText('E', ex + 5, ey - 3);

    // Axes frame & labels
    ctx.strokeStyle = isLight ? '#64748b' : '#465572';
    ctx.lineWidth = 1;
    ctx.strokeRect(padL, padT, pw, ph);
    ctx.fillStyle = isLight ? '#475569' : '#94a3b8';
    ctx.font = '9.5px ui-monospace, Menlo, monospace';
    for (let g = 0; g <= 0.8 + 1e-6; g += 0.2){
      ctx.textAlign = 'center';
      ctx.fillText(g.toFixed(1), px(g), padT + ph + 12);
      ctx.textAlign = 'right';
      ctx.fillText(g.toFixed(1), padL - 5, py(g) + 3);
    }
    ctx.textAlign = 'center';
    ctx.fillText('CIE x', padL + pw / 2, H - 4);
    ctx.save();
    ctx.translate(10, padT + ph / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText('CIE y', 0, 0);
    ctx.restore();

    // Multi-sample trajectory polyline + numbered markers
    if (traj && traj.length){
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      traj.forEach((pt, i) => {
        if (i === 0) ctx.moveTo(px(pt.x), py(pt.y));
        else ctx.lineTo(px(pt.x), py(pt.y));
      });
      ctx.stroke();

      const pts = traj.map(pt => ({ x: px(pt.x), y: py(pt.y) }));
      const minGap = 15.5, bMinX = padL + 9, bMaxX = padL + pw - 9, bMinY = padT + 9, bMaxY = padT + ph - 9;
      const radii = [16, 23, 30];
      const angles = [-135, -90, -45, 0, 45, 90, 135, 180, -112, -67, 22, 157].map(d => d * Math.PI / 180);
      const placed = [];
      const dist = (x1, y1, x2, y2) => Math.hypot(x1 - x2, y1 - y2);

      pts.forEach((p, i) => {
        const ptClear = pts.every((q, j) => j === i || dist(p.x, p.y, q.x, q.y) >= minGap)
          && placed.every(b => dist(p.x, p.y, b.bx, b.by) >= minGap)
          && dist(p.x, p.y, ex, ey) >= 13;
        if (ptClear){
          placed.push({ idx: i, px: p.x, py: p.y, bx: p.x, by: p.y, leader: false });
          return;
        }
        let chosen = null, bestCand = null, bestScore = -1;
        for (const r of radii){
          for (const a of angles){
            const cx = p.x + Math.cos(a) * r, cy = p.y + Math.sin(a) * r;
            if (cx < bMinX || cx > bMaxX || cy < bMinY || cy > bMaxY) continue;
            const dBadge = placed.length ? Math.min(...placed.map(b => dist(cx, cy, b.bx, b.by))) : 999;
            const dPts = Math.min(...pts.map(q => dist(cx, cy, q.x, q.y)));
            const dWhite = dist(cx, cy, ex, ey);
            const score = Math.min(dBadge, dPts + 4, dWhite + 3);
            if (score > bestScore){ bestScore = score; bestCand = { cx, cy }; }
            if (!chosen && dBadge >= minGap && dPts >= 11 && dWhite >= 12){
              chosen = { cx, cy };
              break;
            }
          }
          if (chosen) break;
        }
        const pick = chosen || bestCand || { cx: Math.max(bMinX, Math.min(bMaxX, p.x)), cy: Math.max(bMinY, Math.min(bMaxY, p.y)) };
        placed.push({ idx: i, px: p.x, py: p.y, bx: pick.cx, by: pick.cy, leader: true });
      });

      ctx.strokeStyle = 'rgba(15,23,42,0.55)';
      ctx.lineWidth = 0.9;
      placed.forEach(b => {
        if (!b.leader) return;
        ctx.beginPath(); ctx.moveTo(b.px, b.py); ctx.lineTo(b.bx, b.by); ctx.stroke();
      });

      pts.forEach(p => {
        ctx.fillStyle = '#0f172a';
        ctx.beginPath(); ctx.arc(p.x, p.y, 3.2, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.1;
        ctx.stroke();
      });

      ctx.font = 'bold 8px ui-monospace, Menlo, monospace';
      ctx.textAlign = 'center';
      placed.forEach(b => {
        ctx.fillStyle = '#0f172a';
        ctx.beginPath(); ctx.arc(b.bx, b.by, 6.2, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.1;
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.fillText(String(b.idx + 1), b.bx, b.by + 2.8);
      });
    }

    // Current sample glowing crosshair
    if (curCie){
      const sx = px(curCie.x), sy = py(curCie.y);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.arc(sx, sy, 6.5, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(sx, sy, 6.5, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(sx - 10, sy); ctx.lineTo(sx - 4, sy);
      ctx.moveTo(sx + 4, sy);  ctx.lineTo(sx + 10, sy);
      ctx.moveTo(sx, sy - 10); ctx.lineTo(sx, sy - 4);
      ctx.moveTo(sx, sy + 4);  ctx.lineTo(sx, sy + 10);
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  function renderSpecRight(box, res){
    if (!box) return;
    res = res || getAnalysis();
    const c = res.cie;
    const coordStr = c ? `(${c.x.toFixed(4)}, ${c.y.toFixed(4)})` : '—';
    const domStr = !c ? '—' : c.purple
      ? `品红域${c.compNm ? `（互补 ${Math.round(c.compNm)} nm）` : ''}`
      : c.domNm ? `${c.domNm.toFixed(1)} nm` : '白光中心';

    box.innerHTML = `
      <div class="wb">
        <div class="wbhd"><h3>CIE 1931 色度图与轨迹</h3><span>2° 标准观察者</span></div>
        <div class="cie-canvas-wrap">
          <canvas id="cieCanvas" aria-label="CIE 1931 色度图"></canvas>
        </div>
        <div class="cie-swatch-row">
          <span class="cie-swatch" style="background:${c ? c.hex : 'var(--neutral)'}"></span>
          <div>
            <div class="cie-coord">${coordStr}</div>
            <div class="cie-sub">${c ? `纯度 ${c.purity.toFixed(1)}% · 主波长 ${domStr}` : '光谱需覆盖 380–780 nm 区间'}</div>
          </div>
          ${c ? `<button type="button" class="mini-cp" id="cieCopyBtn" style="margin-left:auto">复制坐标</button>` : ''}
        </div>
        <div class="kv" style="margin-top:8px"><span class="k">相关色温</span><span class="v">${c && c.cct ? c.cct + ' K' : '—（高纯单色 / 窄带光）'}</span></div>
        <div class="wbrow" style="margin-top:8px">
          <button type="button" id="cieSavePng" ${c ? '' : 'disabled'}>导出 CIE 图 (PNG)</button>
          <button type="button" id="spExpSvgRight" ${(_sp.mode === 'calib' ? _sp.calib.lastCalibSvg : _sp.lastSvg) ? '' : 'disabled'}>${_sp.mode === 'calib' ? '导出拟合图 (SVG)' : '导出光谱图 (SVG)'}</button>
        </div>
      </div>

      <div class="rxsec">
        <h3>多样本变色轨迹记录（${_sp.traj.length}）</h3>
        <div class="cie-traj-add">
          <input class="search" id="trajLabel" value="${_esc(_sp.sampleName)}" placeholder="样本标签，如 pH=3 / Cu²⁺ 50μM">
          <button type="button" class="xbtn acc" id="trajAddBtn" ${c ? '' : 'disabled'}>＋ 记入轨迹</button>
        </div>
        <div class="hint" style="margin:6px 0 8px">依次载入不同浓度/比例的光谱并记入轨迹，可在上方 CIE 图实时画出连续变色路径（本地持久保存）。</div>
        <div id="trajList">
          ${_sp.traj.length ? _sp.traj.map((pt, idx) => `
            <div class="traj-row">
              <span class="traj-num">${idx + 1}</span>
              <span class="traj-dot" style="background:${_esc(pt.hex)}"></span>
              <span class="traj-lbl">${_esc(pt.label)}</span>
              <span class="traj-xy">(${pt.x.toFixed(3)}, ${pt.y.toFixed(3)})</span>
              <button type="button" class="traj-del" data-tdel="${idx}" title="删除该点">✕</button>
            </div>`).join('')
            : '<div class="hint" style="margin:0">暂无轨迹点。可先切换「示范谱」并连续点击「记入轨迹」体验路径绘制。</div>'}
        </div>
        ${_sp.traj.length ? '<button type="button" class="wb-clr" id="trajClr" style="margin-top:8px">清空全部轨迹</button>' : ''}
      </div>`;

    drawCieCanvas(box.querySelector('#cieCanvas'), c, _sp.traj);

    const cpBtn = box.querySelector('#cieCopyBtn');
    if (cpBtn && c) cpBtn.onclick = () => _copy(`${c.x.toFixed(4)}, ${c.y.toFixed(4)}`, ok => {
      cpBtn.textContent = ok ? '已复制' : '失败';
      setTimeout(() => { cpBtn.textContent = '复制坐标'; }, 1200);
    });
    const pngBtn = box.querySelector('#cieSavePng');
    if (pngBtn) pngBtn.onclick = () => {
      const cvs = box.querySelector('#cieCanvas');
      if (!cvs) return;
      cvs.toBlob(blob => {
        if (blob) triggerBlobDownload(blob, (_sp.sampleName || 'COF') + '_CIE1931.png');
        _toast('已导出 CIE 1931 色度图 PNG');
      });
    };
    const svgBtn = box.querySelector('#spExpSvgRight');
    if (svgBtn) svgBtn.onclick = exportSpecSvg;

    const addBtn = box.querySelector('#trajAddBtn');
    if (addBtn && c) addBtn.onclick = () => {
      const lblInput = box.querySelector('#trajLabel');
      const lbl = (lblInput && lblInput.value.trim()) || `样本 ${_sp.traj.length + 1}`;
      _sp.sampleName = lbl;
      _sp.traj.push({ label: lbl, x: c.x, y: c.y, hex: c.hex });
      saveTraj(_sp.traj);
      renderSpecRight(box, res);
      _toast(`已记入轨迹点 #${_sp.traj.length}: ${lbl}`);
    };
    box.querySelectorAll('[data-tdel]').forEach(b => {
      b.onclick = () => {
        _sp.traj.splice(Number(b.dataset.tdel), 1);
        saveTraj(_sp.traj);
        renderSpecRight(box, res);
      };
    });
    const clrBtn = box.querySelector('#trajClr');
    if (clrBtn) clrBtn.onclick = () => {
      _sp.traj = [];
      saveTraj(_sp.traj);
      renderSpecRight(box, res);
    };
  }

  function exportSpecSvg(){
    if (_sp.mode === 'calib'){
      const svg = _sp.calib.lastCalibSvg || _sp.calib.lastOverlaySvg;
      if (!svg) return;
      triggerBlobDownload(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), 'COF_calibration_LOD.svg');
      _toast('已导出 COF_calibration_LOD.svg');
      return;
    }
    if (!_sp.lastSvg) return;
    const fn = (_sp.sampleName || 'COF_PL').replace(/[^\w\-.]+/g, '_') + '_spectrum.svg';
    triggerBlobDownload(new Blob([_sp.lastSvg], { type: 'image/svg+xml;charset=utf-8' }), fn);
    _toast(`已导出 ${fn}`);
  }

  /* ========================================================================
   * 4. FTIR 红外特征峰核对与实测叠加弹窗
   * ======================================================================== */
  const _ftirLinks = () => (typeof LINKAGES !== 'undefined' ? LINKAGES : global.LINKAGES) || {};
  const _ftirRules = () => (typeof LINKAGE_FTIR !== 'undefined' ? LINKAGE_FTIR : global.LINKAGE_FTIR) || {};
  const _ir = {
    linkId: 'imine',
    pairLabel: '',
    xMax: 4000,
    xMin: 400,
    yMode: 'T', /* T | A */
    expPts: null,
    expName: '',
    lastSvg: ''
  };

  function detectFtirYMode(pts){
    if (!pts || !pts.length) return 'T';
    const ys = pts.map(p => p.y).slice().sort((a, b) => a - b);
    const med = ys[Math.floor(ys.length * 0.5)];
    const p80 = ys[Math.floor(ys.length * 0.8)];
    const mn = ys[0], mx = ys[ys.length - 1];
    if (med > mn + 0.52 * (mx - mn) || (p80 > 50 && mn >= -2 && mx <= 110)) return 'T';
    return 'A';
  }

  function buildDemoFtir(linkId){
    const rule = _ftirRules()[linkId];
    const emerge = (rule && rule.emerge) || [];
    const vanish = (rule && rule.vanish) || [];
    const out = ['# Wavenumber(cm-1), Transmittance(%T)'];
    const skel = [
      { mu: 1598, w: 22, amp: 24 },
      { mu: 1502, w: 24, amp: 28 },
      { mu: 1412, w: 22, amp: 14 },
      { mu: 1175, w: 24, amp: 12 },
      { mu: 828,  w: 22, amp: 20 }
    ];
    for (let x = 4000; x >= 400; x -= 4){
      let t = 93.5 - 0.0008 * (4000 - x);
      for (const s of skel){
        const d = x - s.mu;
        t -= s.amp / (1 + (4 * d * d) / (s.w * s.w));
      }
      emerge.forEach((b, idx) => {
        const mu = (b.range[0] + b.range[1]) / 2;
        const w = Math.max(20, (b.range[1] - b.range[0]) * 0.9);
        const amp = b.key ? (44 - idx * 3) : 26;
        const d = x - mu;
        t -= amp / (1 + (4 * d * d) / (w * w));
      });
      vanish.forEach(b => {
        const mu = (b.range[0] + b.range[1]) / 2;
        const d = x - mu;
        t -= 2.5 / (1 + (4 * d * d) / (30 * 30));
      });
      t = Math.max(8, Math.min(98, t + Math.sin(x * 0.13) * 0.35));
      out.push(`${x},${t.toFixed(2)}`);
    }
    return out.join('\n');
  }

  function evaluateFtir(pts, rule, yMode){
    if (!pts || pts.length < 5 || !rule) return null;
    const vis = pts.filter(p => p.x >= 400 && p.x <= 4000);
    if (vis.length < 5) return null;
    const ys = vis.map(p => p.y);
    const minY = Math.min(...ys), maxY = Math.max(...ys);
    const span = Math.max(1e-6, maxY - minY);
    const depth = p => (yMode === 'T' ? ((maxY - p.y) / span) * 100 : ((p.y - minY) / span) * 100);

    const checkBand = (b, isVanish) => {
      const [lo, hi] = b.range;
      const pad = 10;
      const inWin = [];
      for (let i = 0; i < vis.length; i++){
        const x = vis[i].x;
        if (x < lo - pad || x > hi + pad) continue;
        const d = depth(vis[i]);
        const dL = i > 0 ? depth(vis[i - 1]) : d;
        const dR = i < vis.length - 1 ? depth(vis[i + 1]) : d;
        inWin.push({ x, d, isLocMax: d >= dL && d >= dR && d > 12 });
      }
      const locMax = inWin.filter(u => u.isLocMax).sort((a, b2) => b2.d - a.d)[0];
      const strictMax = inWin.filter(u => u.x >= lo && u.x <= hi).sort((a, b2) => b2.d - a.d)[0];
      const best = locMax || strictMax || { x: (lo + hi) / 2, d: 0, isLocMax: false };

      if (!isVanish){
        const hit = best.d >= 18;
        return { ...b, hit, peakX: best.x, depth: best.d, status: hit ? `✓ 已检出 ${Math.round(best.x)} cm⁻¹` : '未见明显吸收' };
      }
      const residue = best.isLocMax && best.d >= 26;
      const slight = best.isLocMax && best.d >= 14 && best.d < 26;
      return {
        ...b,
        clean: !residue,
        slight,
        peakX: best.x,
        depth: best.d,
        status: residue ? `⚠ 检出较强残留 (${Math.round(best.x)})`
          : slight ? `微量残留 (${Math.round(best.x)})`
          : '✓ 已基本消失'
      };
    };

    const emergeRows = (rule.emerge || []).map(b => checkBand(b, false));
    const vanishRows = (rule.vanish || []).map(b => checkBand(b, true));
    return {
      emergeHits: emergeRows.filter(r => r.hit).length,
      emergeTotal: emergeRows.length,
      vanishClean: vanishRows.filter(r => r.clean).length,
      vanishTotal: vanishRows.length,
      emergeRows,
      vanishRows
    };
  }

  function ensureFtirDialogShell(){
    const dlg = document.getElementById('ftirDlg');
    if (!dlg) return null;
    if (dlg.dataset.built === '1') return dlg;
    dlg.dataset.built = '1';
    dlg.innerHTML = `
      <div class="xdlg-hd">
        <div class="xdlg-title">
          <h3 id="ftirTitle">FTIR 成键特征峰核对</h3>
          <span class="xdlg-sub" id="ftirMeta">核对原料峰消失与新键峰生成（波数从左至右 4000 → 400 cm⁻¹）</span>
        </div>
        <button type="button" class="cdlg-x" id="ftirClose" aria-label="关闭">✕</button>
      </div>
      <div class="xdlg-bar">
        <div class="xgrp">
          <span class="xglbl">波数范围</span>
          <button type="button" class="xbtn on" data-fr="4000,400">4000–400 全谱</button>
          <button type="button" class="xbtn" data-fr="2000,900">2000–900 成键区</button>
        </div>
        <div class="xgrp">
          <span class="xglbl">纵轴</span>
          <button type="button" class="xbtn on" data-fym="T">透过率 %T</button>
          <button type="button" class="xbtn" data-fym="A">吸光度 Abs</button>
        </div>
        <div class="xgrp">
          <button type="button" class="xbtn acc" id="ftirExpSvg">导出 SVG</button>
        </div>
      </div>
      <div class="pxrd-body">
        <div class="pxrd-plot-wrap" id="ftirPlotWrap"></div>
        <div class="pxrd-readout" id="ftirReadout">导入实测 FTIR 谱图或载入示例谱，鼠标悬停查看任意波数读数</div>
        <div id="ftirCheckMsg"></div>
        <div class="pxrd-exp-box">
          <div class="pxrd-exp-hd">
            <b>导入实测 FTIR（.txt / .csv / .dpt / .dat，纯本地解析）</b>
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              <label class="xbtn" style="cursor:pointer">选择文件<input type="file" id="ftirFile" accept=".txt,.csv,.tsv,.dat,.dpt,.xy,.asc" hidden></label>
              <button type="button" class="xbtn" id="ftirDemoBtn">载入示例实测谱</button>
              <button type="button" class="xbtn" id="ftirClrExp" style="display:none">清除实测</button>
            </div>
          </div>
          <div class="pxrd-drop" id="ftirDrop">
            <textarea id="ftirPaste" rows="3" placeholder="直接拖拽 FTIR 数据文件到这里，或粘贴两列数据（波数 cm⁻¹, %T 或 Abs）：如 1620, 42.5"></textarea>
          </div>
        </div>
        <div id="ftirBandTbl" style="margin-top:9px"></div>
      </div>
      <div class="xdlg-ft">
        <span class="hint" id="ftirHint" style="margin:0">波数区间按常见芳香 COF / MOF 红外标定汇总；干燥压片或 ATR 测试结果仅在本地计算，不上传服务器。</span>
      </div>`;

    dlg.querySelector('#ftirClose').onclick = () => dlg.close();
    dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
    dlg.querySelectorAll('[data-fr]').forEach(b => {
      b.onclick = () => {
        const [hi, lo] = b.dataset.fr.split(',').map(Number);
        _ir.xMax = hi; _ir.xMin = lo;
        dlg.querySelectorAll('[data-fr]').forEach(x => x.classList.toggle('on', x === b));
        renderFtirModalBody();
      };
    });
    dlg.querySelectorAll('[data-fym]').forEach(b => {
      b.onclick = () => {
        _ir.yMode = b.dataset.fym;
        dlg.querySelectorAll('[data-fym]').forEach(x => x.classList.toggle('on', x === b));
        renderFtirModalBody();
      };
    });
    const loadFtirTxt = (txt, label) => {
      const p = parseTwoColData(txt);
      if (p.pts.length < 5){ _toast('未识别到有效两列 FTIR 数据（至少需 5 点）'); return; }
      _ir.expPts = p.pts;
      _ir.expName = label || '实测 FTIR';
      _ir.yMode = detectFtirYMode(p.pts);
      dlg.querySelectorAll('[data-fym]').forEach(x => x.classList.toggle('on', x.dataset.fym === _ir.yMode));
      renderFtirModalBody();
    };
    dlg.querySelector('#ftirFile').onchange = e => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      const rd = new FileReader();
      rd.onload = () => loadFtirTxt(rd.result, f.name);
      rd.readAsText(f);
      e.target.value = '';
    };
    const drop = dlg.querySelector('#ftirDrop');
    drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('drag'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('drag'));
    drop.addEventListener('drop', e => {
      e.preventDefault(); drop.classList.remove('drag');
      const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f){ const rd = new FileReader(); rd.onload = () => loadFtirTxt(rd.result, f.name); rd.readAsText(f); }
    });
    let irT = null;
    dlg.querySelector('#ftirPaste').addEventListener('input', e => {
      clearTimeout(irT);
      const val = e.target.value;
      irT = setTimeout(() => {
        if (!val.trim()) return;
        const p = parseTwoColData(val);
        if (p.pts.length >= 5) loadFtirTxt(val, '粘贴实测 FTIR');
      }, 240);
    });
    dlg.querySelector('#ftirDemoBtn').onclick = () => {
      const txt = buildDemoFtir(_ir.linkId);
      dlg.querySelector('#ftirPaste').value = txt.split('\n').slice(0, 2).join('\n') + '\n...';
      loadFtirTxt(txt, '示例实测 FTIR 谱');
      _toast('已载入对应连接键示例 FTIR 谱（可切 2000–900 放大查看）');
    };
    dlg.querySelector('#ftirClrExp').onclick = () => {
      _ir.expPts = null; _ir.expName = '';
      dlg.querySelector('#ftirPaste').value = '';
      renderFtirModalBody();
    };
    dlg.querySelector('#ftirExpSvg').onclick = () => {
      if (!_ir.lastSvg) return;
      triggerBlobDownload(new Blob([_ir.lastSvg], { type: 'image/svg+xml;charset=utf-8' }), `COF_${_ir.linkId}_FTIR.svg`);
      _toast(`已导出 COF_${_ir.linkId}_FTIR.svg`);
    };
    return dlg;
  }

  function renderFtirModalBody(){
    const dlg = document.getElementById('ftirDlg');
    if (!dlg) return;
    const rule = _ftirRules()[_ir.linkId];
    if (!rule) return;

    const hasExp = !!(_ir.expPts && _ir.expPts.length);
    dlg.querySelector('#ftirClrExp').style.display = hasExp ? 'inline-flex' : 'none';

    const W = 740, H = 264, padL = 46, padR = 16, padT = 46, padB = 34;
    const pw = W - padL - padR, ph = H - padT - padB;
    const xMax = _ir.xMax, xMin = _ir.xMin;
    const px = x => padL + ((xMax - x) / Math.max(1, xMax - xMin)) * pw; // IR inverted axis!

    const isLight = _theme() === 'light';
    const cBg = isLight ? '#ffffff' : '#0e131e';
    const cGrid = isLight ? '#e2e8f0' : '#222b3d';
    const cAxis = isLight ? '#94a3b8' : '#465572';
    const cTxt = isLight ? '#475569' : '#94a3b8';
    const cCurve = isLight ? '#0f172a' : '#e2e8f0';
    const cEm = isLight ? '#059669' : '#34d399';
    const cVa = isLight ? '#dc2626' : '#f87171';

    const visPts = hasExp ? _ir.expPts.filter(p => p.x >= xMin && p.x <= xMax) : [];
    const ys = visPts.length ? visPts.map(p => p.y) : [0, 100];
    const mnY = Math.min(...ys), mxY = Math.max(...ys);
    const yLo = _ir.yMode === 'T' ? Math.max(0, Math.floor(mnY / 5) * 5 - 4) : Math.min(0, mnY);
    const yHi = _ir.yMode === 'T' ? Math.min(104, Math.ceil(mxY / 5) * 5 + 3) : Math.max(0.1, mxY * 1.08);
    const py = y => padT + ph - ((y - yLo) / Math.max(1e-6, yHi - yLo)) * ph;

    // Shaded bands (emerge = green, vanish = red) with non-overlapping labels
    const allBands = []
      .concat((rule.vanish || []).map(b => ({ ...b, kind: 'vanish' })))
      .concat((rule.emerge || []).map(b => ({ ...b, kind: 'emerge' })))
      .filter(b => b.range[1] >= xMin && b.range[0] <= xMax)
      .sort((a, b) => b.range[1] - a.range[1]);

    const tierYs = [11, 22, 33, 43], tierRight = tierYs.map(() => -1e9);
    let bandsSvg = '';
    allBands.forEach(b => {
      const hiC = Math.min(xMax, b.range[1]), loC = Math.max(xMin, b.range[0]);
      const xL = px(hiC), xR = px(loC), bw = Math.max(4, xR - xL), xMid = (xL + xR) / 2;
      const col = b.kind === 'emerge' ? cEm : cVa;
      bandsSvg += `<rect x="${xL.toFixed(1)}" y="${padT}" width="${bw.toFixed(1)}" height="${ph}" fill="${col}" fill-opacity="0.14" stroke="${col}" stroke-opacity="0.35" stroke-dasharray="2 2"/>`;
      let estW = 8;
      for (const ch of String(b.label || '')) estW += ch.charCodeAt(0) > 127 ? 9.2 : 5.4;
      const halfW = estW / 2;
      const lx = Math.max(padL + halfW, Math.min(W - padR - halfW, xMid));
      let tier = tierRight.findIndex(r => lx - halfW >= r + 6);
      if (tier < 0){
        tier = 0;
        for (let t = 1; t < tierRight.length; t++) if (tierRight[t] < tierRight[tier]) tier = t;
      }
      tierRight[tier] = lx + halfW;
      const ty = tierYs[tier];
      bandsSvg += `<line x1="${xMid.toFixed(1)}" y1="${ty + 2}" x2="${xMid.toFixed(1)}" y2="${padT}" stroke="${col}" stroke-opacity="0.45" stroke-width="0.9"/>`;
      bandsSvg += `<text x="${lx.toFixed(1)}" y="${ty}" font-size="8.5" font-weight="600" fill="${col}" text-anchor="middle">${_esc(b.label)}</text>`;
    });

    const step = (xMax - xMin) <= 1200 ? 100 : 500;
    const ticks = [];
    for (let t = Math.floor(xMax / step) * step; t >= xMin; t -= step) ticks.push(t);

    let pathD = '';
    if (visPts.length){
      const rev = visPts.slice().sort((a, b) => b.x - a.x);
      const stride = Math.max(1, Math.floor(rev.length / 950));
      for (let i = 0; i < rev.length; i += stride){
        pathD += (i ? 'L' : 'M') + px(rev[i].x).toFixed(1) + ',' + py(rev[i].y).toFixed(1);
      }
    }

    const svgStr = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" id="ftirPlotSvg" style="display:block;border-radius:8px;background:${cBg}">
      <rect x="0" y="0" width="${W}" height="${H}" fill="${cBg}" rx="8"/>
      ${ticks.map(t => `<g><line x1="${px(t).toFixed(1)}" y1="${padT}" x2="${px(t).toFixed(1)}" y2="${padT+ph}" stroke="${cGrid}"/><text x="${px(t).toFixed(1)}" y="${H-10}" font-size="9.5" fill="${cTxt}" text-anchor="middle" font-family="ui-monospace,Menlo,monospace">${t}</text></g>`).join('')}
      ${bandsSvg}
      <line x1="${padL}" y1="${padT+ph}" x2="${W-padR}" y2="${padT+ph}" stroke="${cAxis}"/>
      <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT+ph}" stroke="${cAxis}"/>
      ${pathD ? `<path d="${pathD}" fill="none" stroke="${cCurve}" stroke-width="1.65" stroke-linejoin="round"/>`
        : `<text x="${padL+pw/2}" y="${padT+ph/2}" font-size="11.5" fill="${cTxt}" text-anchor="middle">已标出特征峰区间（绿=应长出，红=应消失）· 请下方导入或载入示例谱</text>`}
      <text x="${padL+pw/2}" y="${H-1}" font-size="9.5" fill="${cTxt}" text-anchor="middle">波数 ν (cm⁻¹)</text>
      <text x="14" y="${padT+ph/2}" font-size="9.5" fill="${cTxt}" text-anchor="middle" transform="rotate(-90 14 ${padT+ph/2})">${_ir.yMode === 'T' ? '透过率 (%T)' : '吸光度 (Abs)'}</text>
      <line id="ftirCrossX" x1="0" y1="${padT}" x2="0" y2="${padT+ph}" stroke="${cTxt}" stroke-dasharray="3 3" stroke-opacity="0" stroke-width="1"/>
    </svg>`;

    _ir.lastSvg = svgStr;
    const wrap = dlg.querySelector('#ftirPlotWrap');
    wrap.innerHTML = svgStr;
    const svgEl = wrap.querySelector('svg');
    const cross = wrap.querySelector('#ftirCrossX');
    const readout = dlg.querySelector('#ftirReadout');
    svgEl.addEventListener('mousemove', e => {
      const rect = svgEl.getBoundingClientRect();
      const sx = ((e.clientX - rect.left) / rect.width) * W;
      if (sx < padL || sx > W - padR){ cross.setAttribute('stroke-opacity', '0'); return; }
      const nu = xMax - ((sx - padL) / pw) * (xMax - xMin);
      const val = visPts.length ? interpolateAt(visPts, nu) : null;
      cross.setAttribute('x1', sx.toFixed(1));
      cross.setAttribute('x2', sx.toFixed(1));
      cross.setAttribute('stroke-opacity', '0.55');
      readout.innerHTML = `<b>ν = ${nu.toFixed(1)} cm⁻¹</b>` + (val != null ? ` · ${_ir.yMode === 'T' ? '%T' : 'Abs'} = ${val.toFixed(2)}` : ' · 未载入实测谱');
    });
    svgEl.addEventListener('mouseleave', () => cross.setAttribute('stroke-opacity', '0'));

    const ev = hasExp ? evaluateFtir(_ir.expPts, rule, _ir.yMode) : null;
    const msgBox = dlg.querySelector('#ftirCheckMsg');
    if (ev){
      const allGood = ev.emergeHits === ev.emergeTotal && ev.vanishClean === ev.vanishTotal;
      const cls = allGood ? 'g' : ev.emergeHits > 0 ? 'y' : 'r';
      msgBox.innerHTML = `<div class="msg ${cls}" style="margin-top:8px">
        <b>自动成键判读（${_esc(_ir.expName)}）：新生特征峰 ${ev.emergeHits}/${ev.emergeTotal} · 原料残留消除 ${ev.vanishClean}/${ev.vanishTotal}</b>
        <span class="fx">${rule.tip}</span>
      </div>`;
    } else {
      msgBox.innerHTML = '';
    }

    const tblRows = []
      .concat((ev ? ev.emergeRows : (rule.emerge || [])).map(r => ({ ...r, kind: 'emerge' })))
      .concat((ev ? ev.vanishRows : (rule.vanish || [])).map(r => ({ ...r, kind: 'vanish' })));
    dlg.querySelector('#ftirBandTbl').innerHTML = `<div class="pk-tbl sp-tbl ftir-tbl">
      <div class="pk-tr pk-th"><span>期望</span><span>官能团</span><span>波数窗 (cm⁻¹)</span><span>实测判定</span><span>化学说明</span></div>
      ${tblRows.map(r => `<div class="pk-tr">
        <span><span class="ftir-tag ${r.kind}">${r.kind==='emerge'?'↑ 应长出':'↓ 应消失'}</span></span>
        <span style="font-weight:600">${_esc(r.label)}</span>
        <span>${r.range[0]}–${r.range[1]}</span>
        <span style="font-weight:600;color:${r.status?(r.hit||r.clean?'var(--g-tx)':'var(--y-tx)'):'var(--tx3)'}">${r.status ? _esc(r.status) : '待导入实测'}</span>
        <span class="sp-note">${_esc(r.note)}</span>
      </div>`).join('')}
    </div>`;
  }

  function openFtirModal(linkId, pairLabel){
    const L = _ftirLinks()[linkId];
    const rule = _ftirRules()[linkId];
    if (!L || !rule){ _toast('暂未收录该连接键 FTIR 规则'); return; }
    const dlg = ensureFtirDialogShell();
    if (!dlg) return;
    _ir.linkId = linkId;
    _ir.pairLabel = pairLabel || L.name;
    dlg.querySelector('#ftirTitle').textContent = `${_ir.pairLabel} · ${L.name} FTIR 核对`;
    dlg.querySelector('#ftirMeta').textContent = rule.tip;
    renderFtirModalBody();
    if (!dlg.open) dlg.showModal();
  }

  function onThemeChange(){
    if (typeof S !== 'undefined' && S.view === 'spec'){
      renderSpecResultsAndRight();
    }
    const dlg3d = document.getElementById('mol3dDlg');
    if (dlg3d && dlg3d.open && _m3d.viewer){
      render3dModel();
    }
    const dlgPx = document.getElementById('pxrdDlg');
    if (dlgPx && dlgPx.open){
      renderPxrdModalPlot();
    }
    const dlgIr = document.getElementById('ftirDlg');
    if (dlgIr && dlgIr.open){
      renderFtirModalBody();
    }
  }

  /* ========================================================================
   * 5. 性能需求反推选材台（Reverse Requirement-Driven Designer, #reqDlg）
   * ======================================================================== */
  const _perfGroups = () => (typeof PERF_GROUPS !== 'undefined' ? PERF_GROUPS : global.PERF_GROUPS) || [];
  const _perfReqs = () => (typeof PERF_REQS !== 'undefined' ? PERF_REQS : global.PERF_REQS) || [];
  const _perfPresets = () => (typeof PERF_PRESETS !== 'undefined' ? PERF_PRESETS : global.PERF_PRESETS) || [];
  const _linkProps = () => (typeof LINKAGE_PROPS !== 'undefined' ? LINKAGE_PROPS : global.LINKAGE_PROPS) || {};
  const _anchorsMap = () => (typeof ANCHORS !== 'undefined' ? ANCHORS : global.ANCHORS) || {};
  const _conflictsList = () => (typeof CONFLICTS !== 'undefined' ? CONFLICTS : global.CONFLICTS) || [];
  const _traitsMap = () => (typeof MONOMER_TRAITS !== 'undefined' ? MONOMER_TRAITS : global.MONOMER_TRAITS) || {};
  const _litPairsMap = () => (typeof LIT_PAIRS !== 'undefined' ? LIT_PAIRS : global.LIT_PAIRS) || {};
  const _monoToposMap = () => (typeof MONO_TOPOS !== 'undefined' ? MONO_TOPOS : global.MONO_TOPOS) || {};
  const _feasibleMap = () => (typeof FEASIBLE_PARTNERS !== 'undefined' ? FEASIBLE_PARTNERS : global.FEASIBLE_PARTNERS) || {};

  const _req = {
    selected: new Set(),
    lastRes: null
  };

  function _fallbackFeasiblePairs(monomers, links){
    const out = {};
    monomers.forEach(m => { out[m.id] = []; });
    const order = (typeof RX_ORDER !== 'undefined' ? RX_ORDER : global.RX_ORDER) || Object.keys(links);
    const deg = { C2:2, C2v:'2v', C3:3, C4:4, C4t:'4t', C6:6 };
    const fn = m => Number(String(deg[m.role] || '2').replace(/\D/g, '')) || 2;
    const isSelfOnly = (a, b, l) => {
      if (l.req === 'aldOrtho') return (a.cof.includes('CHO') && a.orthoOH) || (b.cof.includes('CHO') && b.orthoOH);
      if (l.req === 'amineOAP') return (a.cof.includes('NH2') && a.oap) || (b.cof.includes('NH2') && b.oap);
      return true;
    };
    for (let i = 0; i < monomers.length; i++){
      for (let j = i + 1; j < monomers.length; j++){
        const a = monomers[i], b = monomers[j];
        if ((fn(a) >= 3 && fn(b) >= 3) || (fn(a) === 2 && fn(b) === 2)) continue;
        let hitLink = null;
        for (const lk of order){
          const L = links[lk];
          if (!L || L.self) continue;
          const [x, y] = L.need;
          const ok1 = a.cof.includes(x) && b.cof.includes(y);
          const ok2 = a.cof.includes(y) && b.cof.includes(x);
          if ((ok1 || ok2) && isSelfOnly(a, b, L)){ hitLink = lk; break; }
        }
        if (!hitLink) continue;
        const tNet = (a.role === 'C4t' || b.role === 'C4t') ? 'dia' : (fn(a) === 4 || fn(b) === 4 ? 'sql' : 'hcb');
        out[a.id].push({ m: b, link: hitLink, topoNet: tNet, hasCif: false, litN: 0 });
        out[b.id].push({ m: a, link: hitLink, topoNet: tNet, hasCif: false, litN: 0 });
      }
    }
    return out;
  }

  function evaluateRequirements(reqIds){
    const reqSet = new Set(Array.isArray(reqIds) ? reqIds : (reqIds instanceof Set ? [...reqIds] : []));
    const has = id => reqSet.has(id);
    const links = _ftirLinks();
    const linkProps = _linkProps();
    const anchorsMap = _anchorsMap();
    const conflicts = _conflictsList();
    const traits = _traitsMap();
    const perfReqs = _perfReqs();
    const monomers = _monomers();
    const recipes = _recipes();
    const litPairs = _litPairsMap();
    const monoTopos = _monoToposMap();
    const feasRaw = _feasibleMap();
    const feasible = Object.keys(feasRaw).length ? feasRaw : _fallbackFeasiblePairs(monomers, links);
    const rxOrder = (typeof RX_ORDER !== 'undefined' ? RX_ORDER : global.RX_ORDER) || Object.keys(links);

    if (!reqSet.size){
      return {
        reqIds: [],
        tradeoffs: [],
        linkages: { recommended: [], tradeoff: [], excluded: [] },
        anchors: [],
        motifs: [],
        monomers: [],
        pairs: []
      };
    }

    const traitSets = {};
    for (const [k, arr] of Object.entries(traits)) traitSets[k] = new Set(arr || []);

    // Build monomer-level pore index & literature presence index
    const poreByMono = {};
    for (const [key, rec] of Object.entries(recipes)){
      const parts = key.split('|');
      for (const pid of parts){
        if (!poreByMono[pid]) poreByMono[pid] = { maxLcd: 0, maxSa: 0, count: 0 };
        if (rec.lcd && rec.lcd > poreByMono[pid].maxLcd) poreByMono[pid].maxLcd = rec.lcd;
        if (rec.sa && rec.sa > poreByMono[pid].maxSa) poreByMono[pid].maxSa = rec.sa;
        poreByMono[pid].count++;
      }
    }
    const litMonos = new Set();
    for (const [key, arr] of Object.entries(litPairs)){
      if (arr && arr.length) key.split('|').forEach(id => litMonos.add(id));
    }

    // 1. Detect chemical trade-offs & conflicts across selected requirements
    const tradeoffs = [];
    if (has('water')){
      tradeoffs.push({
        level: 'info',
        title: '已自动排除高水解风险连接键',
        body: '硼酸酯与硼氧六环在含水或潮湿空气中极易可逆断键水解，已从候选连接键与配对中剔除。'
      });
    }
    if ((has('acid') || has('base')) && has('easyCryst')){
      tradeoffs.push({
        level: 'warn',
        title: '耐强酸碱 ↔ 温和易出晶存在天然权衡',
        body: '聚芳醚（PAE）、三嗪环与炔键虽极端耐酸碱，但不可逆缩合往往结晶难度大；建议优先折衷考虑 β-酮烯胺或耐水腙键（pH 4–9）。'
      });
    }
    if ((has('acid') || has('base')) && (has('emissive') || has('highT1'))){
      tradeoffs.push({
        level: 'warn',
        title: '耐强酸 ↔ 浅色高发光 / 高 T₁ 存在自吸收冲突',
        body: '经典 Tp β-酮烯胺虽耐强酸碱，但自身深橙红颜色会严重吸收蓝绿光；建议改看「浅色邻羟基醛（HTPB/DTFP）」「耐水腙键」「内螯合亚胺吡啶」或「聚芳醚（PAE）」。'
      });
    }
    if (has('base') && has('thermal')){
      tradeoffs.push({
        level: 'warn',
        title: '强碱条件需注意聚酰亚胺开环风险',
        body: '酰亚胺 COF 耐高温与强酸，但在强碱介质中环酰亚胺容易发生开环水解。'
      });
    }
    if (has('chiral') && has('dim3d')){
      tradeoffs.push({
        level: 'warn',
        title: '手性 + 3D 孔道复合筛选范围较窄',
        body: '同时具备手性与 3D 构筑块的现货组合极少（以联萘 BINOL 二醛配四面体节点为主）；若候选偏少可先放宽其一。'
      });
    }

    // 2. Score & classify all 12 linkages
    const linkEvalMap = {};
    const linkagesOut = { recommended: [], tradeoff: [], excluded: [] };
    for (const lk of rxOrder){
      const L = links[lk], p = linkProps[lk];
      if (!L || !p) continue;
      const exReasons = [];
      if (has('water') && p.water === 0) exReasons.push('遇水水解失稳');
      if (has('acid') && p.acid === 0) exReasons.push('强酸下易水解断链');
      if (has('base') && p.base === 0) exReasons.push('强碱下易水解失稳');
      if (exReasons.length){
        const item = { id: lk, name: L.name, self: !!L.self, score: -10, pct: 0, prop: p, reasons: exReasons, status: 'excluded' };
        linkEvalMap[lk] = item;
        linkagesOut.excluded.push(item);
        continue;
      }

      let num = 0, den = 0;
      const cavs = [], hits = [];
      const addAxis = (val, weight, lbl) => {
        num += val * weight;
        den += 3 * weight;
        if (val === 3) hits.push(lbl + '优');
        else if (val === 1) cavs.push(lbl + '偏弱');
      };
      if (has('water')) addAxis(p.water, 1.4, '耐水性');
      if (has('acid')) addAxis(p.acid, 1.5, '耐强酸');
      if (has('base')) addAxis(p.base, 1.5, '耐强碱');
      if (has('thermal')) addAxis(p.thermal, 1.2, '耐高温/溶剂');
      if (has('easyCryst')) addAxis(p.crystal, 1.3, '易结晶');
      if (has('emissive') || has('highT1')) addAxis(p.light, 1.2, '浅色低自吸收');
      if (!den){
        num = p.water + p.crystal + p.light;
        den = 9;
        if (p.crystal === 3) hits.push('易出高结晶');
        if (p.water >= 2) hits.push('耐水良好');
      }
      let extra = 0;
      if (has('lnSense') && !L.self && (lk === 'hydrazone' || lk === 'imine' || lk === 'bke' || lk === 'pae')) extra += 0.12;
      if (has('emissive') && lk === 'imine') extra += 0.04; // imine works well with TPE/TFPE AIE
      if (L.self && (has('lnSense') || has('hetero') || has('postMod'))) extra -= 0.18;
      const pct = Math.max(15, Math.min(99, Math.round(((num / den) + extra) * 100)));
      const item = {
        id: lk,
        name: L.name,
        self: !!L.self,
        score: num / den + extra,
        pct,
        prop: p,
        reasons: cavs.length ? cavs : (hits.length ? hits : [L.stab]),
        status: (cavs.length || pct < 62) ? 'tradeoff' : 'recommended'
      };
      linkEvalMap[lk] = item;
      linkagesOut[item.status].push(item);
    }
    linkagesOut.recommended.sort((a, b) => b.score - a.score);
    linkagesOut.tradeoff.sort((a, b) => b.score - a.score);
    const activeLinks = linkagesOut.recommended.concat(linkagesOut.tradeoff).map(x => x.id);
    const topRecLinks = linkagesOut.recommended.length ? linkagesOut.recommended.map(x => x.id) : activeLinks.slice(0, 3);

    // 3. Collect recommended functional groups (ANCHORS) + structural motifs + conflict compatibility
    const anchorHits = {};
    const motifs = [];
    for (const r of perfReqs){
      if (!has(r.id)) continue;
      if (r.motif && !motifs.includes(r.motif)) motifs.push(r.motif);
      if (r.anchors){
        r.anchors.forEach((ak, idx) => {
          if (!anchorsMap[ak]) return;
          if (!anchorHits[ak]) anchorHits[ak] = { key: ak, info: anchorsMap[ak], reqs: [], prio: idx };
          anchorHits[ak].reqs.push(r.label);
        });
      }
    }
    const checkLinksForAnchor = topRecLinks.slice(0, 4);
    const anchorsOut = Object.values(anchorHits).map(item => {
      const cs = conflicts.filter(c => c.a === item.key && c.l.some(lk => checkLinksForAnchor.includes(lk)));
      let compat = 'green', tip = '';
      for (const c of cs){
        const matchedLinks = c.l.filter(lk => checkLinksForAnchor.includes(lk)).map(lk => links[lk]?.name || lk).join('/');
        if (c.level === 'red'){
          compat = 'red';
          tip = `与 ${matchedLinks} 冲突：${c.fix}`;
          break;
        }
        if (c.level === 'yellow' && compat !== 'red'){
          compat = 'yellow';
          tip = `${matchedLinks} 需注意：${c.fix}`;
        }
        if (c.level === 'green' && !tip){
          tip = c.fix;
        }
      }
      return { ...item, compat, tip };
    }).sort((a, b) => {
      const ord = { green: 0, yellow: 1, red: 2 };
      return (ord[a.compat] - ord[b.compat]) || (b.reqs.length - a.reqs.length) || (a.prio - b.prio);
    });

    // Helper: evaluate single monomer coverage against requirements
    const funcReqs = ['lnSense', 'emissive', 'highT1', 'adsorb', 'postMod', 'chiral', 'redox', 'dim3d', 'hetero'];
    const activeFuncReqs = funcReqs.filter(id => has(id));

    function scoreMonoReqs(m){
      const hits = {};
      const cautions = [];
      let pts = 0;
      const pore = poreByMono[m.id] || { maxLcd: 0, maxSa: 0, count: 0 };
      const freeSet = new Set(m.free || []);
      const cofSet = new Set(m.cof || []);

      if (has('lnSense')){
        if (traitSets.lnPocket?.has(m.id)){
          hits.lnSense = '多齿配位/螯合口袋'; pts += 3.5;
        } else if (freeSet.has('PYR') || freeSet.has('COOH') || (freeSet.has('OH') && (m.orthoOH || m.oap))){
          hits.lnSense = '含 N/O 配位锚点'; pts += 2.1;
        }
      }
      if (has('emissive')){
        if (traitSets.aie?.has(m.id)){
          hits.emissive = 'AIE/防聚集高亮度'; pts += 3.6;
        } else if (m.role === 'C4t' || ['TFPPy','PyTA','TFPy','TAPPy','PhPhen','Acr','DCz','DAA','DBTB','HTPB'].includes(m.id)){
          hits.emissive = '荧光芳核'; pts += 2.0;
        }
      }
      if (has('highT1')){
        if (traitSets.highT1?.has(m.id)){
          hits.highT1 = '浅色/高 T₁'; pts += 3.1;
        }
        if (traitSets.deepColor?.has(m.id)){
          cautions.push('深色易自吸收');
          pts -= 3.2;
        }
      } else if (has('emissive') && traitSets.deepColor?.has(m.id)){
        cautions.push('深色共轭易自吸收');
        pts -= 1.6;
      }
      if (has('adsorb')){
        if (traitSets.heavyMetal?.has(m.id)){
          hits.adsorb = '强离子/重金属吸附位'; pts += 3.3;
        } else if (['SH','CN','COOH','SO3H','CROWN','PYR'].some(a => freeSet.has(a))){
          hits.adsorb = '功能吸附基团'; pts += 2.2;
        }
      }
      if (has('postMod')){
        if (traitSets.postMod?.has(m.id) || ['OH','COOH','BR','CN','SH','NH2','AZO'].some(a => freeSet.has(a))){
          hits.postMod = '可后修饰侧基'; pts += 2.8;
        }
      }
      if (has('chiral') && m.chiral){
        hits.chiral = '手性中心/轴手性'; pts += 4.5;
      }
      if (has('redox')){
        if (traitSets.redoxPhoto?.has(m.id) || ['QUINONE','AZO','TRI_N'].some(a => freeSet.has(a))){
          hits.redox = '光催化/氧化还原单元'; pts += 3.0;
        }
      }
      if (has('dim3d')){
        if (m.role === 'C4t'){ hits.dim3d = '3D 四面体节点'; pts += 4.2; }
        else if (monoTopos[m.id]?.has('dia') || monoTopos[m.id]?.has('ctn')){ hits.dim3d = '适配 3D 网'; pts += 1.6; }
      }
      if (has('hetero')){
        if (m.role === 'C2v'){ hits.hetero = 'C2v 异孔角型'; pts += 3.6; }
        else if (monoTopos[m.id]?.has('hetero')){ hits.hetero = '适配异孔'; pts += 1.4; }
      }
      if (has('largePore') && pore.maxLcd >= 15){
        hits.largePore = `大孔道 (最大 ${pore.maxLcd.toFixed(1)} Å)`; pts += 2.2;
      }
      if (has('highSA') && pore.maxSa >= 2000){
        hits.highSA = `高比表面 (最大 ${pore.maxSa} m²/g)`; pts += 2.0;
      }
      if (has('easyCryst') && traitSets.easyCrystal?.has(m.id)){
        hits.easyCryst = '易出晶经典块'; pts += 1.5;
      }
      if (has('hasLit')){
        const hasDoi = litMonos.has(m.id) || (m.papers && m.papers.some(p => p.doi));
        if (hasDoi){ hits.hasLit = '有实证文献'; pts += 1.4; }
        if (pore.count){ pts += 0.6; }
      }
      if (has('acid') || has('base')){
        if (m.orthoOH && m.id !== 'Tp'){ hits.stab = '邻羟基耐酸碱β-酮烯胺'; pts += 1.8; }
        else if (m.oap){ hits.stab = '闭环苯并恶唑潜质'; pts += 1.8; }
        else if (cofSet.has('ORF2')){ hits.stab = '二噁英聚芳醚极端耐蚀'; pts += 2.6; }
      }
      if (has('water') && !has('acid') && cofSet.has('NHNH2')){
        hits.stabWater = '耐水腙键酰肼'; pts += 1.6;
      }
      return { hits, cautions, pts, pore };
    }

    // 4. Score monomers (Top 12)
    const allowedSet = new Set(activeLinks);
    const monoCands = [];
    const monoEvalCache = {};
    for (const m of monomers){
      const ev = scoreMonoReqs(m);
      monoEvalCache[m.id] = ev;
      if (has('hasCas') && !m.cas) continue;
      const ps = feasible[m.id] || [];
      const selfOk = m.selfLink && allowedSet.has(m.selfLink);
      const validPs = ps.filter(p => allowedSet.has(p.link));
      if (!validPs.length && !selfOk) continue;

      let bestLinkScore = selfOk ? (linkEvalMap[m.selfLink]?.score || 0) : -1;
      for (const p of validPs){
        const ls = linkEvalMap[p.link]?.score || 0;
        if (ls > bestLinkScore) bestLinkScore = ls;
      }
      const total = ev.pts + bestLinkScore * 2.2;
      const reasons = Object.values(ev.hits).slice(0, 4);
      if (!reasons.length && bestLinkScore > 0){
        const topLk = selfOk ? m.selfLink : validPs[0]?.link;
        if (topLk && links[topLk]) reasons.push(`兼容 ${links[topLk].name}`);
      }
      monoCands.push({
        m,
        score: total,
        reasons,
        cautions: ev.cautions,
        hasCif: ev.pore.count > 0,
        hasLit: litMonos.has(m.id)
      });
    }
    monoCands.sort((a, b) => b.score - a.score || (b.hasLit - a.hasLit) || (b.hasCif - a.hasCif) || a.m.abbr.localeCompare(b.m.abbr));
    const maxMonoScore = Math.max(1, monoCands[0]?.score || 1);
    const monomersOut = monoCands.slice(0, 12).map(c => ({
      ...c,
      pct: Math.max(40, Math.min(99, Math.round((c.score / maxMonoScore) * 96)))
    }));

    // 5. Score feasible pairs (Top 8 with hub diversity cap <= 3 per monomer)
    const seenPairs = new Set();
    const pairCands = [];
    for (const a of monomers){
      if (has('hasCas') && !a.cas) continue;
      const evA = monoEvalCache[a.id];
      const ps = feasible[a.id] || [];
      for (const p of ps){
        const b = p.m;
        if (has('hasCas') && !b.cas) continue;
        const pairKey = [a.id, b.id].sort().join('|');
        if (seenPairs.has(pairKey)) continue;
        seenPairs.add(pairKey);

        // Pick best non-excluded linkage between a & b
        const lObj = linkEvalMap[p.link];
        if (!lObj || lObj.status === 'excluded') continue;
        const evB = monoEvalCache[b.id];
        const rec = recipes[pairKey] || null;
        const litArr = litPairs[pairKey] || [];

        let score = lObj.score * 3.0;
        const reasons = [];
        const warnings = [];
        const coveredSet = new Set();

        for (const rk of activeFuncReqs){
          const hA = evA.hits[rk], hB = evB.hits[rk];
          if (hA || hB){
            coveredSet.add(rk);
            score += (hA && hB) ? 3.2 : 2.6;
            if (hA && !reasons.includes(hA)) reasons.push(hA);
            if (hB && !reasons.includes(hB)) reasons.push(hB);
          }
        }
        // Extra synergy bonus when the pair covers >= 2 distinct requested functional criteria together
        if (activeFuncReqs.length >= 2 && coveredSet.size >= 2){
          score += coveredSet.size * 1.4;
        }
        if (has('highT1') && (traitSets.deepColor?.has(a.id) || traitSets.deepColor?.has(b.id))){
          score -= 4.2;
          warnings.push('含深色节点（自吸收偏重，易压暗蓝绿发光或拉低 T₁）');
        } else if (has('emissive') && (traitSets.deepColor?.has(a.id) || traitSets.deepColor?.has(b.id))){
          score -= 1.8;
          warnings.push('含深色发色团，注意自吸收');
        }

        // Pore & topology scoring directly from 175 relaxed CIF recipes
        if (has('largePore')){
          if (rec && rec.lcd >= 15){
            score += 3.5;
            reasons.push(`大孔径 ${rec.lcd.toFixed(1)} Å`);
          } else if (rec && rec.lcd > 0 && rec.lcd < 11){
            score -= 1.2;
          }
        }
        if (has('highSA')){
          if (rec && rec.sa >= 2000){
            score += 3.3;
            reasons.push(`比表面 ${rec.sa} m²/g`);
          }
        }
        if (has('dim3d') && (p.topoNet === 'dia' || p.topoNet === 'ctn')){
          score += 2.2;
        }
        if (has('hetero') && (a.role === 'C2v' || b.role === 'C2v')){
          score += 1.6;
        }
        if (has('easyCryst')){
          const ec = (evA.hits.easyCryst ? 1 : 0) + (evB.hits.easyCryst ? 1 : 0);
          score += ec * 0.9;
        }
        if (has('hasLit')){
          if (litArr.length) score += 2.8;
          if (rec) score += 1.5;
        } else {
          if (litArr.length) score += 0.7;
          if (rec) score += 0.4;
        }

        // Anchor x linkage conflict penalty on either monomer
        const bothFree = [...new Set([...(a.free || []), ...(b.free || [])])];
        for (const ak of bothFree){
          const cHit = conflicts.find(c => c.a === ak && c.l.includes(p.link));
          if (!cHit) continue;
          if (cHit.level === 'red'){
            score -= 6.0;
            warnings.push(`基团冲突(${anchorsMap[ak]?.short || ak}): ${cHit.msg.slice(0, 34)}…`);
          } else if (cHit.level === 'yellow'){
            score -= 0.7;
            if (!warnings.length) warnings.push(`需注意(${anchorsMap[ak]?.short || ak}): ${cHit.fix.slice(0, 32)}`);
          }
        }

        // Inner-chelating stability bonus for imine-pyridine pincers when water is checked
        if (has('water') && p.link === 'imine' && ((traitSets.lnPocket?.has(a.id) && a.free.includes('PYR')) || (traitSets.lnPocket?.has(b.id) && b.free.includes('PYR')))){
          score += 1.1;
          reasons.push('内螯合稳定亚胺');
        }

        if (!reasons.length) reasons.push(lObj.name);
        pairCands.push({
          a, b,
          link: p.link,
          linkName: lObj.name,
          topoNet: p.topoNet,
          score,
          reasons: reasons.slice(0, 4),
          warnings: warnings.slice(0, 2),
          recipe: rec,
          litN: litArr.length,
          hasCif: !!rec
        });
      }
    }

    pairCands.sort((x, y) =>
      (y.score - x.score) ||
      (y.litN - x.litN) ||
      ((y.hasCif ? 1 : 0) - (x.hasCif ? 1 : 0)) ||
      ((y.recipe?.sa || 0) - (x.recipe?.sa || 0)) ||
      x.a.abbr.localeCompare(y.a.abbr)
    );

    const pairsOut = [];
    const hubUse = {};
    for (const cand of pairCands){
      if ((hubUse[cand.a.id] || 0) >= 3 || (hubUse[cand.b.id] || 0) >= 3) continue;
      pairsOut.push(cand);
      hubUse[cand.a.id] = (hubUse[cand.a.id] || 0) + 1;
      hubUse[cand.b.id] = (hubUse[cand.b.id] || 0) + 1;
      if (pairsOut.length >= 8) break;
    }
    const maxPairScore = Math.max(1, pairsOut[0]?.score || 1);
    pairsOut.forEach(p => {
      p.pct = Math.max(45, Math.min(99, Math.round((p.score / maxPairScore) * 97)));
    });

    return {
      reqIds: [...reqSet],
      tradeoffs,
      linkages: linkagesOut,
      anchors: anchorsOut,
      motifs,
      monomers: monomersOut,
      pairs: pairsOut
    };
  }

  function ensureReqDialogShell(){
    const dlg = document.getElementById('reqDlg');
    if (!dlg || dlg.dataset.init) return dlg;
    dlg.dataset.init = '1';
    dlg.innerHTML = `
      <div class="xdlg-hd">
        <div class="xdlg-title">
          <h3 id="reqTitle">性能需求反推选材台</h3>
          <span class="xdlg-sub" id="reqSub">勾选稳定性、功能或孔道要求 → 自动反推连接键、官能团与可落地单体组合</span>
        </div>
        <div style="display:flex;gap:6px;align-items:center">
          <button type="button" class="xbtn" id="reqClrTop">清空需求</button>
          <button type="button" class="cdlg-x" id="reqClose" aria-label="关闭">×</button>
        </div>
      </div>
      <div class="xdlg-bar req-presets" id="reqPresets"></div>
      <div class="req-grid">
        <div class="req-left" id="reqLeft"></div>
        <div class="req-right" id="reqOut"></div>
      </div>
      <div class="xdlg-ft">
        <span class="hint" id="reqFootNote" style="margin:0">纯前端按化学规则、锚定冲突与 175 套模拟骨架参数实时计算</span>
        <div style="display:flex;gap:7px;flex-wrap:wrap;margin-left:auto">
          <button type="button" class="xbtn" id="reqClrBtn">清空已选</button>
          <button type="button" class="xbtn acc" id="reqApplyFilterBtn" disabled>套用到左栏筛选</button>
        </div>
      </div>`;

    dlg.querySelector('#reqClose').onclick = () => dlg.close();
    dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
    const clearAll = () => {
      _req.selected.clear();
      renderReqModalBody();
    };
    dlg.querySelector('#reqClrTop').onclick = clearAll;
    dlg.querySelector('#reqClrBtn').onclick = clearAll;
    dlg.querySelector('#reqApplyFilterBtn').onclick = () => {
      if (typeof S === 'undefined' || !_req.lastRes || !_req.selected.size) return;
      const res = _req.lastRes;
      S.view = 'mono';
      S.links.clear();
      const recLinks = res.linkages.recommended.filter(x => !x.self).slice(0, 3);
      (recLinks.length ? recLinks : res.linkages.tradeoff.filter(x => !x.self).slice(0, 2)).forEach(x => S.links.add(x.id));
      S.anchors.clear();
      res.anchors.filter(a => a.compat !== 'red').slice(0, 4).forEach(a => S.anchors.add(a.key));
      S.topos.clear();
      if (_req.selected.has('dim3d')){ S.topos.add('dia'); S.topos.add('ctn'); }
      if (_req.selected.has('hetero')) S.topos.add('hetero');
      S.onlyChiral = _req.selected.has('chiral');
      if (typeof renderTop === 'function') renderTop('mono');
      if (typeof renderFilters === 'function') renderFilters();
      if (typeof renderList === 'function') renderList();
      if (typeof autoRun === 'function') autoRun();
      if (typeof renderRight === 'function') renderRight();
      if (typeof isMobileNarrow === 'function' && isMobileNarrow()){
        S.mtab = 'lib';
        if (typeof applyMobileTab === 'function') applyMobileTab();
      }
      if (typeof syncHash === 'function') syncHash();
      dlg.close();
      _toast('已把推荐连接键与锚定基团套用到筛选栏');
    };
    return dlg;
  }

  function renderReqModalBody(){
    const dlg = document.getElementById('reqDlg');
    if (!dlg) return;

    const presets = _perfPresets();
    const groups = _perfGroups();
    const reqs = _perfReqs();
    const monomers = _monomers();
    const selArr = [..._req.selected];
    const sameSet = (a, b) => a.length === b.length && a.every(x => b.includes(x));

    // Presets strip
    const preHost = dlg.querySelector('#reqPresets');
    preHost.innerHTML = `<span class="xglbl">高频场景预设</span>` + presets.map(p => {
      const on = sameSet(p.reqs, selArr);
      return `<button type="button" class="xbtn${on ? ' on' : ''}" data-preset="${_esc(p.id)}">${_esc(p.label)}</button>`;
    }).join('');
    preHost.querySelectorAll('[data-preset]').forEach(btn => {
      btn.onclick = () => {
        const p = presets.find(x => x.id === btn.dataset.preset);
        if (!p) return;
        _req.selected = new Set(p.reqs);
        renderReqModalBody();
      };
    });

    // Left 4 groups of checkable requirement chips
    const left = dlg.querySelector('#reqLeft');
    left.innerHTML = groups.map(g => {
      const list = reqs.filter(r => r.grp === g.id);
      return `<div class="req-grp">
        <div class="req-grp-t">${_esc(g.title)}</div>
        <div class="req-chips">${list.map(r => {
          const on = _req.selected.has(r.id);
          return `<button type="button" class="req-chip${on ? ' on' : ''}" data-req="${_esc(r.id)}" title="${_esc(r.sub)}">
            <span>${on ? '✓ ' : '+ '}${_esc(r.label)}</span>
          </button>`;
        }).join('')}</div>
      </div>`;
    }).join('');
    left.querySelectorAll('[data-req]').forEach(b => {
      b.onclick = () => {
        const id = b.dataset.req;
        if (_req.selected.has(id)) _req.selected.delete(id);
        else _req.selected.add(id);
        renderReqModalBody();
      };
    });

    // Compute evaluation and render right panel
    const res = evaluateRequirements(_req.selected);
    _req.lastRes = res;
    const out = dlg.querySelector('#reqOut');
    const applyBtn = dlg.querySelector('#reqApplyFilterBtn');
    const footNote = dlg.querySelector('#reqFootNote');
    applyBtn.disabled = !res.reqIds.length;

    if (!res.reqIds.length){
      footNote.textContent = '请先从左侧勾选性能需求或点上方场景预设';
      out.innerHTML = `<div class="dplaceholder" style="margin-top:8px">
        <div style="font-size:13px;font-weight:600;color:var(--tx);margin-bottom:6px">还没勾选目标性能需求</div>
        <div>你可以点上方任意一个<b>高频场景预设</b>（例如「水相/体液稀土发光传感」），或在左侧勾选耐酸/耐碱/发光/大孔等要求；右侧会实时反推：</div>
        <div style="margin-top:8px;color:var(--acc-tx)">① 推荐连接键 &amp; 被排除连接键 → ② 推荐孔壁官能团与冲突预警 → ③ 可落地单体与一键装槽组合</div>
      </div>`;
      return;
    }

    footNote.textContent = `已选 ${res.reqIds.length} 项需求 · 命中 ${res.pairs.length} 组代表性组合、${res.monomers.length} 个优选单体`;

    const warnHtml = res.tradeoffs.map(t => `<div class="msg ${t.level === 'warn' ? 'y' : 'g'}" style="margin-bottom:8px">
      <b>${t.level === 'warn' ? '权衡提示：' : ''}${_esc(t.title)}</b>
      <span class="fx">${_esc(t.body)}</span>
    </div>`).join('');

    const recPills = res.linkages.recommended.map(x => `<span class="req-lk ok" title="${_esc(x.prop.note)}"><b>${_esc(x.name)}</b><em>${x.pct}% · ${_esc(x.reasons[0] || '')}</em></span>`).join('');
    const tdPills = res.linkages.tradeoff.map(x => `<span class="req-lk warn" title="${_esc(x.prop.note)}"><b>${_esc(x.name)}</b><em>折衷 · ${_esc(x.reasons[0] || '')}</em></span>`).join('');
    const exPills = res.linkages.excluded.map(x => `<span class="req-lk no" title="${_esc(x.prop.note)}"><b>✕ ${_esc(x.name)}</b><em>${_esc(x.reasons.join('、'))}</em></span>`).join('');

    const anchorHtml = res.anchors.length ? `<div class="req-tags">${res.anchors.map(a =>
      `<span class="req-anc ${a.compat}" title="${_esc(a.tip || a.reqs.join('、'))}"><b>${_esc(a.info.label)}</b>${a.compat==='red'?' ✕冲突':a.compat==='yellow'?' ⚠注意':' ✓'}</span>`
    ).join('')}</div>` : '<div class="hint" style="margin-top:2px">当前需求未指定特定悬挂锚定基团，优先按连接键与骨架发色/孔隙筛选。</div>';

    const motifHtml = res.motifs.length ? `<div class="req-motifs">${res.motifs.map(m => `<span class="tg a">${_esc(m)}</span>`).join('')}</div>` : '';

    const pairsHtml = res.pairs.length ? `<div class="req-pair-list">${res.pairs.map(p => {
      const k = [p.a.id, p.b.id].sort().join('|');
      const poreTxt = p.recipe ? `LCD ${p.recipe.lcd.toFixed(1)} Å · SA ${p.recipe.sa}` : '';
      return `<div class="req-pair-card">
        <div class="req-pair-hd">
          <div>
            <b>${_esc(p.a.abbr)} + ${_esc(p.b.abbr)}</b>
            <span class="req-lk-mini">${_esc(p.linkName)}</span>
            ${p.topoNet ? `<span class="req-lk-mini">${_esc(p.topoNet)}</span>` : ''}
          </div>
          <div style="display:flex;align-items:center;gap:6px">
            <span class="req-score">${p.pct}% 匹配</span>
            <button type="button" class="xbtn acc" data-load-pair="${_esc(p.a.id)}|${_esc(p.b.id)}|${_esc(p.link)}">装入反应台</button>
          </div>
        </div>
        <div class="req-pair-sub">${_esc(p.a.cn)} × ${_esc(p.b.cn)}${poreTxt ? ` · <span style="color:var(--acc-tx)">${poreTxt}</span>` : ''}${p.litN ? ` · <span style="color:var(--p-tx)">${p.litN} 篇文献</span>` : ''}</div>
        <div class="req-pair-reasons">${p.reasons.map(r => `<span class="tg">${_esc(r)}</span>`).join('')}${p.warnings.map(w => `<span class="tg warn">${_esc(w)}</span>`).join('')}</div>
      </div>`;
    }).join('')}</div>` : '<div class="msg y">当前需求过于严苛，暂无全部满足的双单体组合；可放宽右侧警告提到的冲突项再试。</div>';

    const monoHtml = res.monomers.length ? `<div class="req-mono-grid">${res.monomers.map(c => `<div class="req-mono-card" data-pick-mono="${_esc(c.m.id)}">
      <div class="req-mono-top">
        <b>${_esc(c.m.abbr)}</b>
        <span class="req-mono-role">${_esc(c.m.role)}</span>
        <span class="req-mono-pct">${c.pct}%</span>
      </div>
      <div class="req-mono-cn" title="${_esc(c.m.cn)}">${_esc(c.m.cn)}${c.m.cas ? ` · ${c.m.cas}` : ' · 无 CAS'}</div>
      <div class="req-pair-reasons">${c.reasons.map(r => `<span class="tg">${_esc(r)}</span>`).join('')}${c.cautions.map(w => `<span class="tg warn">${_esc(w)}</span>`).join('')}</div>
    </div>`).join('')}</div>` : '<div class="hint">当前条件下暂无可用候选单体。</div>';

    out.innerHTML = `
      ${warnHtml}
      <div class="req-sec">
        <div class="req-sec-h">① 推荐连接键（以及为何排除其他键型）</div>
        <div class="req-lk-list">${recPills}${tdPills}${exPills}</div>
      </div>
      <div class="req-sec">
        <div class="req-sec-h">② 推荐孔壁官能团与结构基元</div>
        ${anchorHtml}
        ${motifHtml}
      </div>
      <div class="req-sec">
        <div class="req-sec-h">③ 自动配对 · 高分可行组合（点选直接算投料与 3D/PXRD/FTIR）</div>
        ${pairsHtml}
      </div>
      <div class="req-sec">
        <div class="req-sec-h">④ 单体优选榜（Top ${res.monomers.length}，点击填入反应槽 1）</div>
        ${monoHtml}
      </div>`;

    out.querySelectorAll('[data-load-pair]').forEach(btn => {
      btn.onclick = () => {
        const [idA, idB, linkId] = btn.dataset.loadPair.split('|');
        const mA = monomers.find(x => x.id === idA), mB = monomers.find(x => x.id === idB);
        if (!mA || !mB || typeof S === 'undefined') return;
        S.view = 'mono';
        S.slots = [idA, idB];
        S.active = null;
        S.detail = null;
        S.links.clear();
        if (typeof solveReaction === 'function' && typeof RX_ORDER !== 'undefined'){
          const defRx = solveReaction([mA, mB], RX_ORDER);
          if (!defRx.ok || defRx.link !== linkId) S.links.add(linkId);
        }
        if (typeof autoRun === 'function') autoRun();
        if (typeof renderTop === 'function') renderTop('mono');
        if (typeof renderFilters === 'function') renderFilters();
        if (typeof renderList === 'function') renderList();
        if (typeof renderRight === 'function') renderRight();
        if (typeof isMobileNarrow === 'function' && isMobileNarrow()){
          S.mtab = 'rx';
          if (typeof applyMobileTab === 'function') applyMobileTab();
        }
        if (typeof syncHash === 'function') syncHash();
        dlg.close();
        _toast(`已装入推荐组合：${mA.abbr} + ${mB.abbr}`);
      };
    });

    out.querySelectorAll('[data-pick-mono]').forEach(card => {
      card.onclick = () => {
        const id = card.dataset.pickMono;
        const m = monomers.find(x => x.id === id);
        if (!m || typeof S === 'undefined') return;
        S.view = 'mono';
        S.slots[0] = id;
        if (S.slots[1] === id) S.slots[1] = null;
        S.active = S.slots[1] ? null : 1;
        S.detail = id;
        if (typeof autoRun === 'function') autoRun();
        if (typeof renderTop === 'function') renderTop('mono');
        if (typeof renderList === 'function') renderList();
        if (typeof renderRight === 'function') renderRight();
        if (typeof isMobileNarrow === 'function' && isMobileNarrow()){
          S.mtab = 'rx';
          if (typeof applyMobileTab === 'function') applyMobileTab();
        }
        if (typeof syncHash === 'function') syncHash();
        dlg.close();
        _toast(`已将 ${m.abbr} 填入槽 1，可在右栏挑选搭档`);
      };
    });
  }

  function openReqModal(){
    const dlg = ensureReqDialogShell();
    if (!dlg) return;
    renderReqModalBody();
    if (!dlg.open){
      if (typeof dlg.showModal === 'function') dlg.showModal();
      else dlg.setAttribute('open', 'open');
    }
  }

  global.LabTools = {
    parseTwoColData,
    parseMultiColMatrix,
    expandCifSupercell,
    load3Dmol,
    open3dModal,
    pxrdProfile,
    pxrdMiniSvg,
    openPxrdModal,
    openFtirModal,
    evaluateRequirements,
    openReqModal,
    CIE_CMF_5NM,
    LN_EM_DB,
    SPEC_DEMOS,
    computeCIE,
    analyzeSpectrum,
    getAnalysis,
    setSpecMode,
    loadCalibDemo,
    computeCalibration,
    drawCieCanvas,
    renderSpecFilters,
    renderSpecMain,
    renderSpecRight,
    exportSpecSvg,
    onThemeChange
  };
})(typeof window !== 'undefined' ? window : globalThis);
