(function () {
  const TYPES = ['รัฐ ในสำนักการแพทย์', 'รัฐ นอกสำนักการแพทย์', 'เอกชน', 'นอก กทม.'];
  const TCOL = { 'รัฐ ในสำนักการแพทย์': 'var(--t1)', 'รัฐ นอกสำนักการแพทย์': 'var(--t2)', 'เอกชน': 'var(--t3)', 'นอก กทม.': 'var(--t4)' };
  const COLORS = [['แดง', 'var(--c-red)'], ['เหลือง', 'var(--c-yel)'], ['เขียว', 'var(--c-grn)'], ['ขาว', 'var(--c-wht)'], ['ไม่ระบุ', 'var(--c-unk)']];
  const LVLS = [['ALS', 'ALS (Advance)', 'var(--lv-adv)'], ['BLS', 'BLS (Basic)', 'var(--lv-basic)'], ['ML', 'ML', 'var(--lv-ml)'], ['อื่นๆ', 'อื่นๆ (CLS/FR/ERB)', 'var(--lv-oth)'], ['ไม่ระบุ', 'ไม่ระบุ', 'var(--lv-unk)']];
  const ORGS = [['ศูนย์เอราวัณ', 'รถศูนย์เอราวัณ', 'var(--g900)'], ['โรงพยาบาล', 'รถโรงพยาบาล', 'var(--t1)'], ['มูลนิธิ / กู้ชีพ', 'มูลนิธิ / กู้ชีพ', 'var(--t3)']];
  const AGES = [['เด็ก', 'เด็ก (ต่ำกว่า 15 ปี)'], ['ผู้ใหญ่', 'ผู้ใหญ่ (15–59 ปี)'], ['ผู้สูงอายุ', 'ผู้สูงอายุ (60 ปีขึ้นไป)'], ['ไม่ระบุ', 'ไม่ระบุอายุ']];
  const SEXES = [['ชาย', 'ชาย', 'var(--sx-m)'], ['หญิง', 'หญิง', 'var(--sx-f)'], ['ไม่ระบุ', 'ไม่ระบุ / ไม่มีข้อมูล', 'var(--c-wht)']];
  const CPRS = [['CPR', 'CPR อย่างเดียว'], ['AED/DF', 'ใช้ AED/DF (มีหรือไม่มี CPR)'], ['ไม่ได้ทำ (No)', 'ไม่ได้ทำ'], ['ไม่มีข้อมูล', 'ไม่มีข้อมูล']];
  const ACC = new Set(['3', '21', '22', '23', '24', '25']);
  const METS = [['n', 'เคสทั้งหมด'], ['red', 'รหัสสีแดง'], ['als', 'นำส่งโดย ALS'], ['cpr', 'ทำ CPR / AED']];
  const MONTHS = ['2025-10', '2025-11', '2025-12', '2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09'];
  const TH = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  const mlabel = (m) => TH[+m.slice(5) - 1] + ' ' + String((+m.slice(0, 4) + 543) % 100);
  const fmt = (v) => Math.round(v).toLocaleString('en-US');
  const pct = (n, d) => (d ? (100 * n / d).toFixed(n / d < 0.1 ? 1 : 0) + '%' : '—');
  const $ = (id) => document.getElementById(id);
  const wrap = $('zx');
  const tipEl = $('zx-tip');

  let H = [], META = {}, GEO = [];
  let type = 'all';      // ตัวกรองประเภทในแถบข้าง
  let hosp = null;       // ชื่อ รพ. ที่เลือก (null = ภาพรวมของประเภท)
  let rkType = 'รัฐ ในสำนักการแพทย์', rkMet = 'n', rkTop = 10;
  let query = '';

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  const short = (s) => s.replace(/^โรงพยาบาล/, 'รพ.');

  /* tooltip */
  function moveTip(ev) {
    const w = wrap.getBoundingClientRect();
    let x = ev.clientX - w.left + 14;
    if (x + tipEl.offsetWidth > w.width - 4) x = ev.clientX - w.left - tipEl.offsetWidth - 14;
    tipEl.style.left = Math.max(4, x) + 'px';
    tipEl.style.top = (ev.clientY - w.top + 14) + 'px';
  }
  function hover(node, title, lines) {
    node.addEventListener('mouseenter', (ev) => {
      tipEl.replaceChildren(el('div', 'zt-h', title));
      lines.forEach((l) => { const r = el('div', 'zt-r'); r.appendChild(el('span', null, l)); tipEl.appendChild(r); });
      tipEl.hidden = false; moveTip(ev);
    });
    node.addEventListener('mousemove', moveTip);
    node.addEventListener('mouseleave', () => { tipEl.hidden = true; });
  }

  /* รวมข้อมูลของ รพ. ที่เลือก หรือทุก รพ. ในประเภท */
  const pool = () => H.filter((r) => type === 'all' || r.type === type);
  function scopeRec() {
    if (hosp) return H.find((r) => r.hosp === hosp);
    const out = { hosp: null, n: 0, red: 0, als: 0, cpr: 0, erawan: 0 };
    pool().forEach((r) => {
      ['n', 'red', 'als', 'cpr', 'erawan'].forEach((k) => { out[k] += r[k]; });
      ['month', 'lvl', 'color', 'code', 'cc', 'age', 'sex', 'cprd', 'org', 'unit', 'dist'].forEach((k) => {
        out[k] = out[k] || {};
        Object.entries(r[k]).forEach(([a, b]) => { out[k][a] = (out[k][a] || 0) + b; });
      });
    });
    return out;
  }
  const get = (o, k) => (o && o[k]) || 0;

  function stacked(barId, legId, parts, total, note) {
    const bar = $(barId), leg = $(legId);
    bar.replaceChildren(); leg.replaceChildren();
    parts.forEach(([key, label, color, n]) => {
      if (n > 0) {
        const s = el('span'); s.style.width = (100 * n / total) + '%'; s.style.background = color;
        hover(s, label, [fmt(n) + ' เคส · ' + pct(n, total)]);
        bar.appendChild(s);
      }
      const d = el('div'); const sw = el('i', 'zx-sw'); sw.style.background = color;
      d.append(sw, el('span', null, label), el('b', null, pct(n, total)), el('small', null, fmt(n)));
      leg.appendChild(d);
    });
    if (note) leg.appendChild(el('small', null, note));
  }
  function rows(id, items, max, color) {
    const box = $(id); box.replaceChildren();
    items.forEach(([label, n, tip]) => {
      const r = el('div', 'zx-row');
      const tr = el('div', 'zx-track'); const s = el('span'); s.style.width = (100 * n / (max || 1)) + '%'; s.style.background = color || 'var(--bar)'; tr.appendChild(s);
      r.append(el('span', 'nm', label), tr, el('span', 'tt', tip));
      r.querySelector('.nm').title = label;
      box.appendChild(r);
    });
  }

  /* แถบข้าง */
  function renderSide() {
    const tbox = $('hx-types'); tbox.replaceChildren();
    [['all', 'ทุกประเภท', 'var(--gold)']].concat(TYPES.map((t) => [t, t, TCOL[t]])).forEach(([k, label, c]) => {
      const list = H.filter((r) => k === 'all' || r.type === k);
      const b = el('button', 'zx-item'); b.type = 'button'; b.setAttribute('aria-pressed', String(type === k && !hosp));
      const nm = el('span'); const sw = el('i', 'sw'); sw.style.background = c; nm.append(sw, document.createTextNode(label));
      b.append(nm, el('b', null, String(list.length)));
      b.title = fmt(list.reduce((a, r) => a + r.n, 0)) + ' เคส';
      b.addEventListener('click', () => { type = k; hosp = null; if (k !== 'all') rkType = k; render(); });
      tbox.appendChild(b);
    });
    const hbox = $('hx-hosps'); hbox.replaceChildren();
    const q = query.trim().replace(/^(รพ\.?|โรงพยาบาล)\s*/, '');
    const list = pool().filter((r) => !q || r.hosp.includes(q));
    list.forEach((r) => {
      const b = el('button', 'zx-item'); b.type = 'button'; b.setAttribute('aria-pressed', String(hosp === r.hosp));
      b.append(el('span', null, short(r.hosp)), el('b', null, fmt(r.n)));
      b.title = r.hosp + ' · ' + r.type;
      b.addEventListener('click', () => { hosp = r.hosp; render(); window.scrollTo({ top: 0, behavior: 'smooth' }); });
      hbox.appendChild(b);
    });
    if (!list.length) hbox.appendChild(el('p', 'hx-empty', 'ไม่พบโรงพยาบาลที่ค้นหา'));
  }

  function rankIn(R) {
    const same = H.filter((r) => r.type === R.type).sort((a, b) => b.n - a.n);
    return [same.findIndex((r) => r.hosp === R.hosp) + 1, same.length];
  }

  function render() {
    if (!H.length) return;
    renderSide();
    const R = scopeRec();
    const C = R.cprd;
    const cprN = get(C, 'CPR') + get(C, 'AED/DF');
    const scopeName = hosp ? R.hosp : (type === 'all' ? 'ทุกโรงพยาบาล' : 'โรงพยาบาลกลุ่ม' + type);
    $('hx-title').textContent = hosp ? R.hosp + ' · ' + R.type : scopeName + ' (' + pool().length + ' แห่ง)';
    $('hx-scope').textContent = 'เคสที่ศูนย์เอราวัณสั่งการและนำส่งเข้าห้องฉุกเฉิน 1 ต.ค. 68 – 30 ก.ย. 69 · ทุกหน่วยที่ออกปฏิบัติการ';
    document.title = 'การนำส่ง ' + (hosp ? short(R.hosp) : scopeName) + ' ปีงบ 2569';

    /* KPI */
    const kp = $('hx-kpis'); kp.replaceChildren();
    const acc = Object.entries(R.code).reduce((a, [c, n]) => a + (ACC.has(c) ? n : 0), 0);
    [['เคสที่นำส่ง', fmt(R.n), hosp ? (() => { const [i, of] = rankIn(R); return 'อันดับ ' + i + ' จาก ' + of + ' แห่งในกลุ่ม' + R.type; })() : 'เฉลี่ยเดือนละ ' + fmt(R.n / 12) + ' เคส'],
      ['รหัสสีแดง', pct(R.red, R.n), fmt(R.red) + ' เคส'],
      ['นำส่งโดยหน่วย ALS', pct(R.als, R.n), fmt(R.als) + ' เคส'],
      ['อุบัติเหตุ / บาดเจ็บ', pct(acc, R.n), fmt(acc) + ' เคส'],
      ['ทำ CPR / AED มาก่อน', fmt(cprN), 'เคส · ' + pct(cprN, R.n)]]
      .forEach(([l, n, p]) => { const t = el('div', 'hx-kpi'); t.append(el('span', 'l', l), el('span', 'n', n), el('span', 'p', p)); kp.appendChild(t); });

    /* รายเดือน */
    const mv = MONTHS.map((m) => get(R.month, m));
    const mx = Math.max(...mv, 1), top = mv.indexOf(Math.max(...mv)), low = mv.indexOf(Math.min(...mv));
    const mb = $('hx-month'); mb.replaceChildren();
    MONTHS.forEach((m, i) => {
      const c = el('div', 'hx-col' + (i === top ? ' hi' : ''));
      const b = el('div', 'b'); b.style.height = (100 * mv[i] / mx * 0.82) + '%';
      c.append(el('span', 'v', fmt(mv[i])), b, el('span', 'm', mlabel(m)));
      hover(c, mlabel(m), [fmt(mv[i]) + ' เคส · ' + pct(mv[i], R.n) + ' ของทั้งปี']);
      mb.appendChild(c);
    });
    $('hx-month-note').textContent = 'สูงสุด ' + mlabel(MONTHS[top]) + ' (' + fmt(mv[top]) + ' เคส) · ต่ำสุด ' + mlabel(MONTHS[low]) + ' (' + fmt(mv[low]) + ' เคส)';

    /* รหัสอาการ */
    const codes = Object.entries(R.code).filter(([c]) => c !== 'ไม่ระบุ').sort((a, b) => b[1] - a[1]).slice(0, 10);
    const leg = $('hx-code-leg'); leg.replaceChildren();
    COLORS.slice(0, 4).forEach(([k, c]) => { const s = el('span'); const sw = el('i', 'zx-sw'); sw.style.background = c; s.append(sw, document.createTextNode(k)); leg.appendChild(s); });
    const cb = $('hx-codes'); cb.replaceChildren();
    const cmax = codes.length ? codes[0][1] : 1;
    codes.forEach(([c, n]) => {
      const r = el('div', 'zx-row');
      const nm = el('span', 'nm'); nm.append(el('b', null, c), document.createTextNode(META.codes[c] || '')); nm.title = c + ' ' + (META.codes[c] || '');
      const tr = el('div', 'zx-track'); tr.style.width = (100 * n / cmax) + '%';
      COLORS.forEach(([k, col]) => {
        const v = get(R.cc, c + '|' + k); if (!v) return;
        const s = el('span'); s.style.width = (100 * v / n) + '%'; s.style.background = col; tr.appendChild(s);
      });
      hover(r, 'รหัส ' + c + ' ' + (META.codes[c] || ''), [fmt(n) + ' เคส · ' + pct(n, R.n) + ' ของเคสทั้งหมด'].concat(COLORS.map(([k]) => [k, get(R.cc, c + '|' + k)]).filter((x) => x[1]).map(([k, v]) => k + ' ' + fmt(v))));
      r.append(nm, tr, el('span', 'tt', fmt(n)));
      cb.appendChild(r);
    });

    stacked('hx-color', 'hx-color-leg', COLORS.map(([k, c]) => [k, k, c, get(R.color, k)]).filter((x) => x[3] || x[0] !== 'ขาว'), R.n);
    stacked('hx-acc', 'hx-acc-leg', [['acc', 'อุบัติเหตุ / บาดเจ็บ', 'var(--c-yel)', acc], ['ill', 'เจ็บป่วย', 'var(--t1)', R.n - acc - get(R.code, 'ไม่ระบุ')], ['unk', 'ไม่ระบุรหัส', 'var(--c-unk)', get(R.code, 'ไม่ระบุ')]].filter((x) => x[3] || x[0] !== 'unk'), R.n);

    /* ผู้ป่วย */
    rows('hx-age', AGES.map(([k, l]) => [l, get(R.age, k), pct(get(R.age, k), R.n)]), Math.max(...AGES.map(([k]) => get(R.age, k))), 'var(--ag-2)');
    stacked('hx-sex', 'hx-sex-leg', SEXES.map(([k, l, c]) => [k, l, c, get(R.sex, k)]), R.n);
    const big = $('hx-cpr-big'); big.replaceChildren(document.createTextNode(fmt(cprN)), el('small', null, 'เคสที่ทำ CPR หรือใช้ AED มาก่อนถึงโรงพยาบาล (' + pct(cprN, R.n) + ')'));
    rows('hx-cpr', CPRS.map(([k, l]) => [l, get(C, k), pct(get(C, k), R.n)]), Math.max(...CPRS.map(([k]) => get(C, k))), 'var(--o-dead)');

    /* หน่วย */
    stacked('hx-lvl', 'hx-lvl-leg', LVLS.map(([k, l, c]) => [k, l, c, get(R.lvl, k)]).filter((x) => x[3] || x[0] === 'ALS' || x[0] === 'BLS'), R.n);
    stacked('hx-org', 'hx-org-leg', ORGS.map(([k, l, c]) => [k, l, c, get(R.org, k)]), R.n);
    const units = Object.entries(R.unit).sort((a, b) => b[1] - a[1]).slice(0, 10);
    rows('hx-units', units.map(([u, n]) => [u, n, fmt(n) + ' · ' + pct(n, R.n)]), units.length ? units[0][1] : 1);
    $('hx-units').querySelectorAll('.zx-row').forEach((r) => { r.style.gridTemplateColumns = 'minmax(10rem, 22rem) minmax(0, 1fr) 7rem'; });

    renderMap(R);
    renderSummary(R, { mv, top, codes, acc, cprN, scopeName });
    renderRank();
  }

  /* แผนที่เขต */
  function renderMap(R) {
    const svg = $('hx-map'); svg.replaceChildren();
    const W = 560, Hh = 470;
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    const rings = (g) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates);
    GEO.forEach((d) => rings(d.geometry).forEach((p) => p[0].forEach(([x, y]) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); })));
    const k = Math.cos((y0 + y1) / 2 * Math.PI / 180);
    const s = Math.min((W - 10) / ((x1 - x0) * k), (Hh - 10) / (y1 - y0));
    const P = ([x, y]) => [5 + (x - x0) * k * s, 5 + (y1 - y) * s];
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + Hh);
    const vals = GEO.map((d) => get(R.dist, d.district));
    const mx = Math.max(...vals, 1);
    const ns = 'http://www.w3.org/2000/svg';
    GEO.forEach((d, i) => {
      const path = document.createElementNS(ns, 'path');
      path.setAttribute('d', rings(d.geometry).map((poly) => poly.map((ring) => 'M' + ring.map((p) => P(p).map((v) => v.toFixed(1)).join(',')).join('L') + 'Z').join('')).join(''));
      const t = Math.sqrt(vals[i] / mx);
      path.style.fill = vals[i] ? 'color-mix(in srgb, var(--g900) ' + Math.round(8 + 87 * t) + '%, var(--color-bg))' : 'color-mix(in srgb, var(--color-fg) 4%, var(--color-bg))';
      hover(path, 'เขต' + d.district, [fmt(vals[i]) + ' เคส · ' + pct(vals[i], R.n)]);
      svg.appendChild(path);
    });
    const td = $('hx-topd'); td.replaceChildren(el('h3', null, 'เขตที่ส่งผู้ป่วยมามากที่สุด'));
    Object.entries(R.dist).filter(([d]) => d !== 'ไม่ระบุ' && d !== 'นอก กทม.').sort((a, b) => b[1] - a[1]).slice(0, 8).forEach(([d, n]) => {
      const r = el('div'); r.append(el('span', null, d), el('span', null, fmt(n) + ' · ' + pct(n, R.n))); td.appendChild(r);
    });
    const sc = el('div', 'hx-scale'); sc.append(el('span', null, 'น้อย'), el('i'), el('span', null, 'มาก')); td.appendChild(sc);
    const out = get(R.dist, 'นอก กทม.'), un = get(R.dist, 'ไม่ระบุ');
    $('hx-map-note').textContent = 'เกิดเหตุนอก กทม. ' + fmt(out) + ' เคส · ไม่ระบุเขต ' + fmt(un) + ' เคส (ไม่แสดงบนแผนที่)';
  }

  /* สรุปผู้บริหาร */
  function renderSummary(R, x) {
    const ul = $('hx-sum'); ul.replaceChildren();
    const li = (k, parts, focus) => {
      const l = el('li'); l.appendChild(el('span', 'k', k));
      const v = el('span', 'v');
      parts.forEach((p) => v.append(typeof p === 'string' ? document.createTextNode(p) : el('b', null, p[0])));
      if (focus) v.appendChild(el('span', 'focus', focus));
      l.appendChild(v); ul.appendChild(l);
    };
    const n = R.n;
    const rk = hosp ? rankIn(R) : null;
    li('ปริมาณ', [x.scopeName + ' รับผู้ป่วยที่ระบบการแพทย์ฉุกเฉินนำส่ง ', [fmt(n) + ' เคส'], ' ในปีงบประมาณ 2569 เฉลี่ยเดือนละ ', [fmt(n / 12)], ' เคส'],
      (rk ? 'อันดับ ' + rk[0] + ' จาก ' + rk[1] + ' แห่งในกลุ่ม' + R.type + ' · ' : '') + 'เดือนที่มากที่สุดคือ ' + mlabel(MONTHS[x.top]) + ' (' + fmt(x.mv[x.top]) + ' เคส)');
    if (x.codes.length) {
      const [c1, n1] = x.codes[0];
      const c2 = x.codes[1];
      li('เป็นเคสอะไร', ['พบมากที่สุดคือรหัส ', [c1 + ' ' + (META.codes[c1] || '')], ' ' + pct(n1, n)].concat(c2 ? [' รองลงมาคือรหัส ', [c2[0] + ' ' + (META.codes[c2[0]] || '')], ' ' + pct(c2[1], n)] : []),
        'อุบัติเหตุ/บาดเจ็บ ' + pct(x.acc, n) + ' · เจ็บป่วย ' + pct(n - x.acc - get(R.code, 'ไม่ระบุ'), n));
    }
    li('ความรุนแรง', ['รหัสสีแดง ', [pct(R.red, n)], ' (' + fmt(R.red) + ' เคส) · นำส่งโดยหน่วย ALS ', [pct(R.als, n)]],
      'ทำ CPR หรือใช้ AED มาก่อนถึงโรงพยาบาล ' + fmt(x.cprN) + ' เคส · ผู้สูงอายุ ' + pct(get(R.age, 'ผู้สูงอายุ'), n));
    const d = Object.entries(R.dist).filter(([k]) => k !== 'ไม่ระบุ' && k !== 'นอก กทม.').sort((a, b) => b[1] - a[1]);
    const u = Object.entries(R.unit).sort((a, b) => b[1] - a[1]);
    if (d.length) li('มาจากไหน', ['ผู้ป่วยมาจากเขต', [d[0][0]], ' มากที่สุด ' + pct(d[0][1], n)].concat(d[1] ? [' รองลงมาคือเขต', [d[1][0]], ' ' + pct(d[1][1], n)] : []),
      'นำส่งโดยรถศูนย์เอราวัณ ' + pct(get(R.org, 'ศูนย์เอราวัณ'), n) + ' · มูลนิธิ/กู้ชีพ ' + pct(get(R.org, 'มูลนิธิ / กู้ชีพ'), n) + ' · รถโรงพยาบาล ' + pct(get(R.org, 'โรงพยาบาล'), n) + (u.length ? ' · หน่วยที่นำส่งมากที่สุด: ' + u[0][0] : ''));
  }

  /* อันดับ */
  function chips(id, opts, cur, set) {
    const box = $(id); box.replaceChildren();
    opts.forEach(([k, label, c]) => {
      const b = el('button', null); b.type = 'button'; b.setAttribute('aria-pressed', String(cur === k));
      if (c) { const i = el('i'); i.style.background = c; b.appendChild(i); }
      b.appendChild(document.createTextNode(label));
      b.addEventListener('click', () => { set(k); renderRank(); });
      box.appendChild(b);
    });
  }
  function renderRank() {
    chips('hx-rk-type', TYPES.map((t) => [t, t, TCOL[t]]), rkType, (v) => { rkType = v; });
    chips('hx-rk-met', METS, rkMet, (v) => { rkMet = v; });
    chips('hx-rk-top', [[10, 'Top 10'], [20, 'Top 20']], rkTop, (v) => { rkTop = v; });
    const list = H.filter((r) => r.type === rkType).sort((a, b) => b[rkMet] - a[rkMet] || b.n - a.n);
    const shown = list.slice(0, rkTop);
    const mx = shown.length ? shown[0][rkMet] || 1 : 1;
    const ol = $('hx-rank'); ol.replaceChildren();
    shown.forEach((r, i) => {
      const li = el('li', hosp === r.hosp ? 'pick' : '');
      const b = el('button'); b.type = 'button';
      const tr = el('span', 'tr'); tr.style.width = (100 * r[rkMet] / mx) + '%'; tr.style.background = TCOL[rkType];
      const trw = el('span', 'trw'); trw.appendChild(tr);
      const v = el('span', 'v', fmt(r[rkMet]));
      if (rkMet !== 'n') v.appendChild(el('small', null, pct(r[rkMet], r.n) + ' ของเคส'));
      b.append(el('span', 'no', String(i + 1)), el('span', 'nm', short(r.hosp)), trw, v);
      b.title = r.hosp + ' · ' + fmt(r.n) + ' เคส';
      b.addEventListener('click', () => { hosp = r.hosp; type = 'all'; render(); window.scrollTo({ top: 0, behavior: 'smooth' }); });
      li.appendChild(b); ol.appendChild(li);
    });
    const met = METS.find((m) => m[0] === rkMet)[1];
    $('hx-rank-h').textContent = 'อันดับโรงพยาบาลกลุ่ม' + rkType + ' ตาม' + met + ' (' + list.length + ' แห่ง)';
  }

  function renderSteps() {
    const t = $('hx-steps'); t.replaceChildren();
    (META.steps || []).forEach((s) => { const r = el('tr'); r.append(el('td', null, s.step), el('td', null, fmt(s.n))); t.appendChild(r); });
    if (META.linked_s1 != null) { const r = el('tr'); r.append(el('td', null, 'ในจำนวนนี้ ดึงเพศ/CPR จากแท็บข้อมูลผู้ป่วยได้'), el('td', null, fmt(META.linked_s1))); t.appendChild(r); }
  }

  $('hx-search').addEventListener('input', (e) => { query = e.target.value; renderSide(); });
  $('hx-print').addEventListener('click', () => window.print());

  dash.onData(() => {
    const h = dash.data('hosp'), m = dash.data('meta'), g = dash.data('geo');
    if (h.status !== 'ok' || m.status !== 'ok' || g.status !== 'ok') return;
    if (H.length) return;
    H = h.data; META = m.data; GEO = g.data;
    renderSteps();
    render();
  });
})();
