(function () {
  const EBENCH = 'ศูนย์เอราวัณ (เกณฑ์เทียบ)';
  const ALS_OK = 'มูลนิธิร่วมกตัญญู';
  const MIN_CASES = 50;
  const LVLS = [['Basic', 'BLS', '#2f8a6a'], ['Advance', 'ALS', '#d9434b'], ['ML', 'ML', '#22e36a'], ['FR', 'FR', '#ecc86f'], ['CLS', 'CLS', '#9a6a10'], ['ERB', 'ERB', '#6b4f12'], ['ไม่ระบุ', 'เว้นว่าง', '#98a4ad']];
  const fmt = d3.format(',');
  const pct = d3.format('.0%');
  const pct1 = d3.format('.1%');
  const $ = (id) => document.getElementById(id);
  const wrap = $('zx');
  const tipEl = $('zx-tip');
  let unit = 'all';
  let zone = 'all';
  let F = [], E = [], LV = [], META = [], GEO = [], EX = [];
  let exUnit = null;
  let KY = [];
  let keyGrp = 'r25';
  // chips pick the colour within code 25; the right-hand chart is always every other code
  const KGROUPS = [['r25', 'รหัส 25 ทุกสี', '#5b6a63'], ['25 แดง', '25 แดง', '#c8323c'], ['25 เหลือง', '25 เหลือง', '#d9a21b'], ['25 เขียว', '25 เขียว', '#2f8a4a']];
  const grpOk = (g, k) => (k === 'all' ? true : k === 'r25' ? g.startsWith('25') : g === k);
  const KEYED = '#2f8a6a', UNKEYED = '#e58f8f';
  const ICONS = 10;   // 1 ambulance = 10% of a unit's cases in that group
  const TH = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  const thDate = (s) => { const [d, t] = s.split(' '); const [y, m, dd] = d.split('-'); return +dd + ' ' + TH[+m - 1] + ' ' + String((+y + 543) % 100) + ' · ' + t + ' น.'; };

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  const short = (s) => s.replace(/^มูลนิธิ/, '').replace(/^ศูนย์เอราวัณ \(เกณฑ์เทียบ\)$/, 'ศูนย์เอราวัณ (เทียบ)');
  const share = (n, d) => (d ? pct1(n / d) : '—');

  /* tooltip */
  function showTip(ev, title, lines) {
    tipEl.replaceChildren(el('div', 'zt-h', title));
    lines.forEach((l) => { const r = el('div', 'zt-r'); r.appendChild(el('span', null, l)); tipEl.appendChild(r); });
    tipEl.hidden = false;
    moveTip(ev);
  }
  function moveTip(ev) {
    const w = wrap.getBoundingClientRect();
    let x = ev.clientX - w.left + 14;
    const tw = tipEl.offsetWidth;
    if (x + tw > w.width - 4) x = ev.clientX - w.left - tw - 14;
    tipEl.style.left = Math.max(4, x) + 'px';
    tipEl.style.top = (ev.clientY - w.top + 14) + 'px';
  }
  function hideTip() { tipEl.hidden = true; }
  function hover(node, title, lines) {
    node.addEventListener('mouseenter', (e) => showTip(e, title, lines));
    node.addEventListener('mousemove', moveTip);
    node.addEventListener('mouseleave', hideTip);
  }

  /* red → amber → green for completeness (0–1) */
  function lerpHex(a, b) {
    const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    const A = p(a), B = p(b);
    return (t) => '#' + A.map((v, i) => Math.round(v + (B[i] - v) * Math.max(0, Math.min(1, t))).toString(16).padStart(2, '0')).join('');
  }
  const lo = lerpHex('#f2a5a5', '#f6d77a'), hi = lerpHex('#f6d77a', '#8fd3b0');
  const okColor = (t) => (t < 0.7 ? lo(t / 0.7) : hi((t - 0.7) / 0.3));
  const errColor = lerpHex('#f4f1ea', '#f08c8c');

  const inZone = (r) => zone === 'all' || +r.zone === zone;
  const isFd = (u) => u !== EBENCH;

  /* sum req/filled by key */
  function sumFields(filter, key) {
    const m = new Map();
    F.forEach((r) => {
      if (!inZone(r) || !filter(r)) return;
      const k = key(r);
      let x = m.get(k);
      if (!x) { x = { req: 0, filled: 0 }; m.set(k, x); }
      x.req += +r.req; x.filled += +r.filled;
    });
    return m;
  }
  const casesOf = (filter, key) => {
    const m = new Map();
    F.forEach((r) => { if (r.field === 'vehicle' && inZone(r) && filter(r)) { const k = key(r); m.set(k, (m.get(k) || 0) + +r.req); } });
    return m;
  };
  const metaOf = (kind) => META.filter((r) => r.kind === kind);

  function renderSide() {
    const cnt = casesOf(() => true, (r) => r.unit);
    const ub = $('bx-units');
    ub.replaceChildren();
    const mk = (box, label, n, on, fn, cls) => {
      const b = el('button', 'zx-item' + (cls ? ' ' + cls : ''));
      b.type = 'button';
      b.setAttribute('aria-pressed', String(on));
      b.append(el('span', null, label), el('b', null, fmt(n)));
      b.addEventListener('click', fn);
      box.appendChild(b);
    };
    const fdTotal = d3.sum([...cnt.entries()].filter((e) => isFd(e[0])), (e) => e[1]);
    mk(ub, 'ทุกมูลนิธิ / กู้ชีพ', fdTotal, unit === 'all', () => setUnit('all'));
    [...cnt.entries()].filter((e) => isFd(e[0])).sort((a, b) => b[1] - a[1]).forEach(([u, n]) => mk(ub, short(u), n, unit === u, () => setUnit(unit === u ? 'all' : u)));
    if (cnt.get(EBENCH)) mk(ub, 'ศูนย์เอราวัณ (เกณฑ์เทียบ)', cnt.get(EBENCH), unit === EBENCH, () => setUnit(unit === EBENCH ? 'all' : EBENCH));
    const zc = new Map();
    F.forEach((r) => { if (r.field === 'vehicle' && (unit === 'all' ? isFd(r.unit) : r.unit === unit)) zc.set(+r.zone, (zc.get(+r.zone) || 0) + +r.req); });
    const zb = $('bx-zones');
    zb.replaceChildren();
    mk(zb, 'ทั้ง กทม.', d3.sum([...zc.values()]), zone === 'all', () => setZone('all'), 'zx-all');
    d3.range(1, 12).forEach((z) => mk(zb, 'Zone ' + z, zc.get(z) || 0, zone === z, () => setZone(zone === z ? 'all' : z)));
    if (zc.get(0)) mk(zb, 'ไม่ระบุพื้นที่', zc.get(0), zone === 0, () => setZone(zone === 0 ? 'all' : 0), 'zx-all');
    $('bx-scope').textContent = 'ข้อมูล ต.ค. 68 – ก.ย. 69 · ' + (zone === 'all' ? 'ทั้ง กทม.' : zone === 0 ? 'เคสที่ไม่ระบุพื้นที่' : 'Zone ' + zone) + ' · ' + (unit === 'all' ? 'ทุกมูลนิธิ/กู้ชีพ' : unit);
  }

  function ranking() {
    const byU = sumFields(() => true, (r) => r.unit);
    const cases = casesOf(() => true, (r) => r.unit);
    return [...byU.entries()].map(([u, x]) => ({ u, score: x.req ? x.filled / x.req : 0, cases: cases.get(u) || 0, req: x.req, filled: x.filled }));
  }

  /* headline measure: case keyed complete = outcome + received, dispatched, left base, at scene, back at base */
  function keyRank() {
    const m = new Map();
    KY.forEach((r) => {
      if (!inZone(r)) return;
      const x = m.get(r.unit) || { n: 0, keyed: 0 };
      x.n += +r.n; x.keyed += +r.keyed;
      m.set(r.unit, x);
    });
    return [...m.entries()].map(([u, x]) => ({ u, cases: x.n, keyed: x.keyed, score: x.n ? x.keyed / x.n : 0 }));
  }

  function renderPraise() {
    const all = keyRank();
    const fd = all.filter((x) => isFd(x.u) && x.cases >= MIN_CASES).sort((a, b) => b.score - a.score);
    const bench = all.find((x) => x.u === EBENCH);
    const good = fd.filter((x) => x.score >= 0.9);
    const lead = $('bx-praise-lead');
    lead.replaceChildren();
    if (good.length) {
      lead.append(document.createTextNode('ขอชื่นชม '));
      good.forEach((x, i) => { if (i) lead.append(document.createTextNode(i === good.length - 1 ? ' และ ' : ' · ')); lead.append(el('b', null, x.u)); });
      lead.append(document.createTextNode(' ที่คีย์เคสครบเกิน 90% ของเคสที่ออก'));
    } else {
      lead.append(document.createTextNode('ยังไม่มีมูลนิธิที่คีย์เคสครบเกิน 90% ในพื้นที่นี้'));
    }
    const ol = $('bx-rank');
    ol.replaceChildren();
    const row = (x, i, cls) => {
      const li = el('li', cls + (unit === x.u ? ' on' : ''));
      const nm = el('span', 'nm', x.u === EBENCH ? 'ศูนย์เอราวัณ (เกณฑ์เทียบ)' : x.u);
      nm.appendChild(el('small', null, fmt(x.cases) + ' เคส BLS · ไม่ครบ ' + fmt(x.cases - x.keyed)));
      const tr = el('span', 'tr'); const sp = el('span'); sp.style.width = (x.score * 100) + '%'; sp.style.background = okColor(x.score); tr.appendChild(sp);
      li.append(el('span', 'no', i), nm, tr, el('span', 'v', pct(x.score)));
      li.addEventListener('click', () => setUnit(unit === x.u ? 'all' : x.u));
      hover(li, x.u, ['คีย์ครบ ' + fmt(x.keyed) + ' จาก ' + fmt(x.cases) + ' เคส (' + pct1(x.score) + ')', 'ไม่ครบ ' + fmt(x.cases - x.keyed) + ' เคส']);
      ol.appendChild(li);
    };
    fd.forEach((x, i) => row(x, String(i + 1), x.score >= 0.9 ? 'top' : ''));
    if (bench && bench.cases) row(bench, '—', 'bench');
    const small = all.filter((x) => isFd(x.u) && x.cases > 0 && x.cases < MIN_CASES);
    $('bx-rank-note').textContent = 'คีย์ครบ = มีผลการปฏิบัติงาน และเวลารับแจ้ง สั่งการ ออกจากฐาน ถึงที่เกิดเหตุ กลับถึงฐาน ครบทุกช่อง (ไม่นับเลขไมล์)' + (small.length ? ' · ไม่จัดอันดับหน่วยที่มีน้อยกว่า ' + MIN_CASES + ' เคสในพื้นที่นี้: ' + small.map((x) => short(x.u)).join(', ') : '');
  }

  function renderKpis() {
    const pick = (r) => (unit === 'all' ? isFd(r.unit) : r.unit === unit);
    const cases = d3.sum([...casesOf(pick, () => 1).values()]);
    const kr = keyRank().filter((x) => pick({ unit: x.u })).reduce((a, x) => ({ n: a.n + x.cases, keyed: a.keyed + x.keyed }), { n: 0, keyed: 0 });
    let lvN = 0, lvB = 0, kmU = 0, kmB = 0, dN = 0, dB = 0;
    E.forEach((r) => {
      if (!inZone(r) || !pick(r)) return;
      if (r.err === 'level') { lvN += +r.n; lvB += +r.base; } else if (r.err === 'km_usable') { kmU += +r.n; kmB += +r.base; } else if (r.err === 't_same3') { dN += +r.n; dB += +r.base; }
    });
    const box = $('bx-kpis');
    box.replaceChildren();
    const k = (cls, l, v, s) => { const d = el('div', 'bx-kpi ' + cls); d.append(el('span', 'l', l), el('span', 'v', v), el('span', 's', s)); box.appendChild(d); };
    k('', 'เคส BLS' + (unit === 'all' ? ' ของมูลนิธิ/กู้ชีพ' : ''), fmt(cases), 'ปีงบประมาณ 2569');
    k(kr.n && kr.keyed / kr.n >= 0.9 ? 'good' : 'warn', 'คีย์เคสครบ (ผล + เวลา 5 จุด)', kr.n ? pct1(kr.keyed / kr.n) : '—', fmt(kr.n - kr.keyed) + ' เคสไม่ครบ');
    k(dB && dN / dB <= 0.02 ? 'good' : 'warn', 'เวลาซ้ำ: ออกฐาน = ถึงเหตุ = กลับฐาน', dB ? pct1(dN / dB) : '—', fmt(dN) + ' เคส จาก ' + fmt(dB) + ' เคสที่มีเวลาครบ');
    k(lvN ? 'warn' : 'good', 'ลงระดับหน่วยไม่ใช่ BLS / เว้นว่าง', fmt(lvN), share(lvN, lvB) + ' ของเคสมูลนิธิทุกระดับ');
    k(kmB && kmU / kmB >= 0.9 ? 'good' : 'warn', 'เลขไมล์ใช้ได้ (ครบ 3 ช่องและไม่ผิดเกณฑ์)', kmB ? pct1(kmU / kmB) : '—', fmt(kmB - kmU) + ' เคสใช้ไม่ได้ (ว่างหรือผิดเกณฑ์)');
  }

  function renderHeat() {
    const fields = metaOf('field');
    const groups = [];
    fields.forEach((f) => { const g = groups.find((x) => x.g === f.group); if (g) g.n++; else groups.push({ g: f.group, n: 1 }); });
    const t = $('bx-heat');
    const g1 = el('tr', 'grp');
    g1.appendChild(el('th', null, ''));
    g1.appendChild(el('th', null, ''));
    groups.forEach((g) => { const th = el('th', null, g.g); th.colSpan = g.n; g1.appendChild(th); });
    const h = el('tr');
    h.append(el('th', null, 'มูลนิธิ / กู้ชีพ'), el('th', null, 'คะแนนรวม'));
    fields.forEach((f) => h.appendChild(el('th', null, f.label)));
    t.tHead.replaceChildren(g1, h);
    const cell = sumFields(() => true, (r) => r.unit + '|' + r.field);
    const rank = ranking().filter((x) => x.cases > 0);
    const fd = rank.filter((x) => isFd(x.u)).sort((a, b) => b.score - a.score);
    const bench = rank.filter((x) => !isFd(x.u));
    const tb = t.tBodies[0];
    tb.replaceChildren();
    fd.concat(bench).forEach((x) => {
      const tr = el('tr', (isFd(x.u) ? '' : 'bench') + (unit === x.u ? ' on' : ''));
      const td0 = el('td', null, x.u === EBENCH ? 'ศูนย์เอราวัณ (เกณฑ์เทียบ)' : x.u);
      td0.appendChild(el('small', null, fmt(x.cases) + ' เคส'));
      tr.appendChild(td0);
      const sc = el('td', 'c sc', pct(x.score)); sc.style.background = okColor(x.score); tr.appendChild(sc);
      fields.forEach((f) => {
        const c = cell.get(x.u + '|' + f.key);
        if (!c || !c.req) { tr.appendChild(el('td', 'na', '—')); return; }
        const v = c.filled / c.req;
        const td = el('td', 'c', pct(v));
        td.style.background = okColor(v);
        hover(td, short(x.u) + ' · ' + f.label, ['บันทึก ' + fmt(c.filled) + ' จาก ' + fmt(c.req) + ' เคสที่เกี่ยวข้อง', 'ยังว่าง ' + fmt(c.req - c.filled) + ' เคส']);
        tr.appendChild(td);
      });
      tr.addEventListener('click', () => setUnit(unit === x.u ? 'all' : x.u));
      tb.appendChild(tr);
    });
    const sc = $('bx-scale');
    sc.replaceChildren(el('span', null, 'ระดับสี'));
    [[0.3, '< 50%'], [0.75, '70–90%'], [1, '≥ 90%']].forEach(([v, l]) => { const i = el('i'); i.style.background = okColor(v); sc.append(i, el('span', null, l)); });
    $('bx-heat-note').textContent = 'กดแถวเพื่อดูเฉพาะมูลนิธินั้นในส่วนพื้นที่และ data error · เวลาและเลขไมล์คิดจากทุกเคสที่ออก · ข้อมูลผู้ป่วยคิดจากเคสที่ “พบเหตุ” · การนำส่งคิดจากเคสพบเหตุที่ไม่ได้ลงว่าเสียชีวิต ณ จุดเกิดเหตุหรือไม่มีการรักษา';
  }

  /* ---- area ---- */
  const polys = (g) => (g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []);
  const mercY = (lat) => Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360));
  function fitProjection(features, W, H, pad) {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    features.forEach((f) => polys(f.geometry).forEach((poly) => poly[0].forEach(([lon, lat]) => {
      const y = mercY(lat);
      if (lon < x0) x0 = lon; if (lon > x1) x1 = lon; if (y < y0) y0 = y; if (y > y1) y1 = y;
    })));
    const kx = (x1 - x0) * Math.PI / 180;
    const k = Math.min((W - 2 * pad) / (kx || 1), (H - 2 * pad) / ((y1 - y0) || 1));
    const ox = (W - kx * k) / 2, oy = (H - (y1 - y0) * k) / 2;
    const pt = ([lon, lat]) => [ox + (lon - x0) * Math.PI / 180 * k, oy + (y1 - mercY(lat)) * k];
    return (f) => polys(f.geometry).map((poly) => poly.map((ring) => 'M' + ring.map((c) => pt(c).map((v) => v.toFixed(1)).join(',')).join('L') + 'Z').join('')).join('');
  }
  function renderArea() {
    const pick = (r) => (unit === 'all' ? isFd(r.unit) : r.unit === unit);
    const byD = sumFields(pick, (r) => r.district);
    const casesD = casesOf(pick, (r) => r.district);
    const zoneOfD = new Map();
    F.forEach((r) => { if (+r.zone) { const s = zoneOfD.get(r.district) || new Set(); s.add(+r.zone); zoneOfD.set(r.district, s); } });
    const scopeD = (d) => zone === 'all' || (zoneOfD.get(d) || new Set()).has(zone);

    // map
    const box = $('bx-map');
    box.replaceChildren();
    const W = box.clientWidth, H = box.clientHeight;
    if (W && H && GEO.length) {
      const feats = GEO.map((g) => ({ district: g.district, geometry: typeof g.geometry === 'string' ? JSON.parse(g.geometry) : g.geometry }));
      const focus = feats.filter((f) => scopeD(f.district));
      const path = fitProjection(focus.length && zone !== 0 ? focus : feats, W, H, 8);
      const svg = d3.select(box).append('svg').attr('viewBox', '0 0 ' + W + ' ' + H);
      feats.forEach((f) => {
        const x = byD.get(f.district);
        const v = x && x.req ? x.filled / x.req : null;
        const n = casesD.get(f.district) || 0;
        const p = svg.append('path').attr('d', path(f)).attr('class', 'd' + (zone !== 'all' && scopeD(f.district) ? ' inz' : '')).style('fill', v == null || n < 20 ? 'transparent' : okColor(v));
        p.on('mouseenter', (e) => showTip(e, 'เขต' + f.district, [fmt(n) + ' เคส BLS', v == null ? 'ไม่มีเคส' : 'บันทึกครบ ' + pct1(v)])).on('mousemove', moveTip).on('mouseleave', hideTip);
      });
    }
    $('bx-map-note').textContent = (unit === 'all' ? 'ทุกมูลนิธิ/กู้ชีพ' : short(unit)) + ' · สีตามคะแนนความครบ · เขตที่มีน้อยกว่า 20 เคสไม่ระบายสี';
    const leg = $('bx-map-leg');
    leg.replaceChildren();
    const r = el('span', 'ramp');
    r.style.background = 'linear-gradient(90deg,' + [0, 0.35, 0.7, 0.85, 1].map(okColor).join(',') + ')';
    leg.append(el('span', null, '0%'), r, el('span', null, '100% ครบ'));

    // district table: who works here, and how complete
    const lead = new Map();
    F.forEach((r) => {
      if (r.field !== 'vehicle' || !inZone(r) || !isFd(r.unit)) return;
      const m = lead.get(r.district) || new Map();
      m.set(r.unit, (m.get(r.unit) || 0) + +r.req);
      lead.set(r.district, m);
    });
    const allD = sumFields((r) => isFd(r.unit), (r) => r.district);
    const t = $('bx-dist');
    const h = el('tr');
    // "lead foundation" is an overview reading; a single foundation's view shows only its own numbers
    const overview = unit === 'all';
    (overview ? [['เขต'], ['เคส BLS (มูลนิธิ)'], ['มูลนิธิหลักในเขต', 'lead'], ['ครบ (ทุกมูลนิธิ)']] : [['เขต'], ['เคส BLS'], ['บันทึกครบ']]).forEach(([x, cls]) => h.appendChild(el('th', cls || null, x)));
    t.tHead.replaceChildren(h);
    const tb = t.tBodies[0];
    tb.replaceChildren();
    const rows = [...lead.entries()].map(([d, m]) => {
      const tot = d3.sum([...m.values()]);
      const top = [...m.entries()].sort((a, b) => b[1] - a[1])[0];
      return { d, tot, top, a: allD.get(d) };
    }).filter((x) => x.tot > 0 && (overview || casesD.get(x.d))).sort((a, b) => (overview ? b.tot - a.tot : (casesD.get(b.d) || 0) - (casesD.get(a.d) || 0)));
    rows.forEach((x) => {
      const tr = el('tr');
      tr.appendChild(el('td', null, x.d));
      if (!overview) {
        const n = casesD.get(x.d) || 0, u = byD.get(x.d);
        tr.appendChild(el('td', null, fmt(n)));
        const uv = u && u.req ? u.filled / u.req : null;
        const c2 = el('td', 'c', uv == null ? '—' : pct(uv)); if (uv != null) c2.style.background = okColor(uv); tr.appendChild(c2);
        tb.appendChild(tr);
        return;
      }
      tr.appendChild(el('td', null, fmt(x.tot)));
      const ld = el('td', 'lead', short(x.top[0]));
      ld.appendChild(el('small', null, share(x.top[1], x.tot) + ' ของเคสในเขต'));
      tr.appendChild(ld);
      const v = x.a && x.a.req ? x.a.filled / x.a.req : null;
      const c = el('td', 'c', v == null ? '—' : pct(v)); if (v != null) c.style.background = okColor(v); tr.appendChild(c);
      const others = [...lead.get(x.d).entries()].sort((a, b) => b[1] - a[1]).map(([u, n]) => short(u) + ' ' + fmt(n));
      hover(tr, 'เขต' + x.d, others);
      tb.appendChild(tr);
    });
    $('bx-dist-h').textContent = overview ? 'รายเขต: มูลนิธิหลักในพื้นที่และความครบของข้อมูล' : 'รายเขต: ความครบของข้อมูล · ' + unit;
    $('bx-dist-note').textContent = overview
      ? 'เรียงตามจำนวนเคส · “มูลนิธิหลัก” คือหน่วยที่ออกเหตุในเขตนั้นมากที่สุด ใช้ดูว่าเขตที่ข้อมูลขาดเป็นพื้นที่ของมูลนิธิใด · วางเมาส์เพื่อดูทุกหน่วยในเขต'
      : 'เฉพาะเขตที่ ' + unit + ' ออกเหตุ · เรียงตามจำนวนเคส';
  }

  /* ---- errors ---- */
  function renderLevels() {
    const leg = $('bx-lvl-leg');
    leg.replaceChildren();
    LVLS.forEach(([, l, c]) => { const s = el('span'); const i = el('i', 'zx-sw'); i.style.background = c; s.append(i, el('span', null, l)); leg.appendChild(s); });
    const by = new Map();
    LV.forEach((r) => {
      if (!inZone(r)) return;
      const m = by.get(r.unit) || new Map();
      m.set(r.level, (m.get(r.level) || 0) + +r.n);
      by.set(r.unit, m);
    });
    const box = $('bx-lvl');
    box.replaceChildren();
    [...by.entries()].map(([u, m]) => {
      const tot = d3.sum([...m.values()]);
      const bad = tot - (m.get('Basic') || 0) - (u === ALS_OK ? (m.get('Advance') || 0) : 0);
      return { u, m, tot, bad };
    }).filter((x) => x.tot >= 20).sort((a, b) => b.bad / b.tot - a.bad / a.tot).forEach((x) => {
      const row = el('div', 'bx-lvl-row');
      row.appendChild(el('span', null, short(x.u)));
      const tr = el('div', 'zx-track');
      LVLS.forEach(([k, , c]) => { const v = x.m.get(k) || 0; if (!v) return; const s = el('span'); s.style.width = (v / x.tot * 100) + '%'; s.style.background = c; tr.appendChild(s); });
      row.appendChild(tr);
      const tt = el('span', 'tt');
      tt.append(el('b', null, fmt(x.bad)), document.createTextNode(share(x.bad, x.tot)));
      row.appendChild(tt);
      hover(row, x.u + ' · ' + fmt(x.tot) + ' เคส', LVLS.map(([k, l]) => l + ': ' + fmt(x.m.get(k) || 0)).concat(['ไม่ใช่ BLS' + (x.u === ALS_OK ? ' (ไม่นับ ALS)' : '') + ': ' + fmt(x.bad)]));
      box.appendChild(row);
    });
  }
  /* errors are only checkable where numbers exist; a low error count on few checkable cases is not "accurate data",
     so the table leads with how much of each unit's work could be checked at all */
  const MIN_COVER = 0.5;
  function renderErrors() {
    const errs = metaOf('error').filter((e) => e.key !== 'level');
    const t = $('bx-err');
    const h = el('tr');
    h.appendChild(el('th', null, 'หน่วย'));
    h.appendChild(el('th', 'use', 'เลขไมล์ใช้ได้ (% ของเคสทั้งหมด)'));
    h.appendChild(el('th', 'use', 'เวลาใช้ได้ (% ของเคสทั้งหมด)'));
    errs.forEach((e) => h.appendChild(el('th', null, e.label)));
    t.tHead.replaceChildren(h);
    const m = new Map();
    E.forEach((r) => {
      if (!inZone(r) || r.err === 'level') return;
      const k = r.unit + '|' + r.err;
      const x = m.get(k) || { n: 0, base: 0 };
      x.n += +r.n; x.base += +r.base;
      m.set(k, x);
    });
    const units = ranking().filter((x) => x.cases > 0);
    const useOf = (u, k) => { const c = m.get(u + '|' + k); return c && c.base ? c.n / c.base : 0; };
    const order = units.filter((x) => isFd(x.u)).sort((a, b) => useOf(b.u, 'km_usable') - useOf(a.u, 'km_usable')).concat(units.filter((x) => !isFd(x.u)));
    const tb = t.tBodies[0];
    tb.replaceChildren();
    order.forEach((x) => {
      const tr = el('tr', (isFd(x.u) ? '' : 'bench') + (unit === x.u ? ' on' : ''));
      const td0 = el('td', null, x.u === EBENCH ? 'ศูนย์เอราวัณ (เกณฑ์เทียบ)' : x.u);
      td0.appendChild(el('small', null, fmt(x.cases) + ' เคส'));
      tr.appendChild(td0);
      [['km_usable', 'เลขไมล์'], ['t_usable', 'เวลา']].forEach(([k, lb]) => {
        const c = m.get(x.u + '|' + k) || { n: 0, base: 0 };
        const v = c.base ? c.n / c.base : 0;
        const td = el('td', 'c use', pct(v));
        td.style.background = okColor(v);
        hover(td, short(x.u) + ' · ' + lb + 'ใช้ได้', [fmt(c.n) + ' จาก ' + fmt(c.base) + ' เคส มี' + lb + 'ครบและไม่ผิดเกณฑ์', fmt(c.base - c.n) + ' เคสว่างหรือผิดเกณฑ์']);
        tr.appendChild(td);
      });
      errs.forEach((e) => {
        const c = m.get(x.u + '|' + e.key);
        if (!c || !c.base) { tr.appendChild(el('td', 'na', 'ไม่มีข้อมูลให้ตรวจ')); return; }
        const cover = x.cases ? c.base / x.cases : 0;
        if (cover < MIN_COVER) {
          const td = el('td', 'na nocheck', 'ประเมินไม่ได้');
          td.appendChild(el('small', null, 'ตรวจได้ ' + pct(cover) + ' ของเคส'));
          hover(td, short(x.u) + ' · ' + e.label, ['มีตัวเลขให้ตรวจเพียง ' + fmt(c.base) + ' จาก ' + fmt(x.cases) + ' เคส', 'พบผิดเกณฑ์ ' + fmt(c.n) + ' เคสในส่วนที่ตรวจได้', 'ตัวเลขน้อยเพราะไม่มีข้อมูล ไม่ใช่เพราะบันทึกถูก']);
          tr.appendChild(td);
          return;
        }
        const rate = c.n / c.base * 1000;
        const td = el('td', 'c' + (c.n ? '' : ' na'), fmt(c.n));
        if (c.n) { td.appendChild(el('small', null, d3.format('.1f')(rate) + '/1,000')); td.style.background = errColor(Math.min(1, rate / 50)); }
        hover(td, short(x.u) + ' · ' + e.label, [fmt(c.n) + ' เคส จาก ' + fmt(c.base) + ' เคสที่ตรวจได้ (' + pct(cover) + ' ของเคสทั้งหมด)']);
        tr.appendChild(td);
      });
      tb.appendChild(tr);
    });
  }

  /* example cases: three most complete and three least complete closed cases per unit */
  function renderExamples() {
    const units = [...new Set(EX.map((e) => e.unit))];
    const rank = new Map(ranking().map((x) => [x.u, x.score]));
    units.sort((a, b) => (a === EBENCH) - (b === EBENCH) || (rank.get(b) || 0) - (rank.get(a) || 0));
    if (unit !== 'all' && units.includes(unit)) exUnit = unit;
    if (!exUnit || !units.includes(exUnit)) exUnit = units[0];
    const chips = $('bx-ex-units');
    chips.replaceChildren();
    units.forEach((u) => {
      const b = el('button', null, u === EBENCH ? 'ศูนย์เอราวัณ (เทียบ)' : short(u));
      b.type = 'button';
      b.setAttribute('aria-pressed', String(u === exUnit));
      b.addEventListener('click', () => { exUnit = u; renderExamples(); });
      chips.appendChild(b);
    });
    $('bx-ex-h').textContent = 'ตัวอย่างเคส · ' + (exUnit === EBENCH ? 'ศูนย์เอราวัณ (เกณฑ์เทียบ)' : exUnit);
    const no = (v, txt) => (v === '' || v == null ? el('span', 'no', txt || 'ไม่บันทึก') : null);
    const card = (e) => {
      const c = el('div', 'bx-card');
      const top = el('div', 'top');
      const v = e.req ? e.filled / e.req : 0;
      const sc = el('span', 'sc', e.filled + '/' + e.req + ' ช่อง');
      sc.style.background = okColor(v);
      sc.style.color = '#15201b';
      top.append(el('b', null, thDate(e.date)), el('span', 'id', e.id), el('span', null, 'เขต' + e.district + (e.tambon && e.tambon !== '0' ? ' · ' + e.tambon : '')),
        el('span', null, (e.outcome || 'ไม่บันทึกผล') + (e.combo ? ' · ' + e.combo : '')), sc);
      c.appendChild(top);
      const tl = el('div', 'bx-tl');
      [['สั่งการ', e.t_dispatch, null, true], ['ออกจากฐาน', e.t_depart, e.km_out], ['ถึงที่เกิดเหตุ', e.t_scene, e.km_scene], ['ถึงโรงพยาบาล', null, e.km_hosp], ['กลับถึงฐาน', e.t_back, e.km_back]].forEach(([lb, t, km, auto]) => {
        const d = el('div', auto ? 'auto' : null);
        d.appendChild(el('span', null, lb + (auto ? ' (อัตโนมัติ)' : '')));
        if (t !== null) d.appendChild(t ? el('b', null, t) : el('span', 'no', 'เวลา: ไม่บันทึก'));
        if (km !== null && km !== undefined) d.appendChild(km !== '' ? el('span', 'km', 'ไมล์ ' + fmt(km)) : el('span', 'no', 'ไมล์: ไม่บันทึก'));
        tl.appendChild(d);
      });
      c.appendChild(tl);
      if (e.outcome === 'พบเหตุ') {
        const pt = el('div', 'bx-pt');
        [['อายุ', e.age], ['เพศ', e.sex], ['ผลการดูแล', e.care], ['รพ.', e.hosp]].forEach(([lb, val]) => {
          const s1 = el('span'); s1.append(document.createTextNode(lb + ' ')); s1.appendChild(no(val) || el('b', null, val)); pt.appendChild(s1);
        });
        c.appendChild(pt);
      }
      const tags = el('div', 'bx-tags');
      (e.missing ? e.missing.split(' | ') : []).forEach((m) => tags.appendChild(el('span', null, 'ขาด: ' + m)));
      (e.errors ? e.errors.split(' | ') : []).forEach((m) => tags.appendChild(el('span', 'e', m)));
      if (tags.childNodes.length) c.appendChild(tags);
      return c;
    };
    ['best', 'worst'].forEach((k) => {
      const box = $(k === 'best' ? 'bx-ex-good' : 'bx-ex-bad');
      box.replaceChildren();
      EX.filter((e) => e.unit === exUnit && e.kind === k).sort((a, b) => a.i - b.i).forEach((e) => box.appendChild(card(e)));
    });
    const empty = META.find((m) => m.kind === 'empty' && m.key === exUnit);
    $('bx-ex-note').textContent = 'เลือกจากทั้งปีงบ ทั้ง กทม. · “ขาดมากที่สุด” เลือกจากเคสที่ลงผลปฏิบัติงานแล้ว (ปิดงานแล้ว) เพื่อไม่ให้เคสที่ยังไม่ปิดงานตอนดึงข้อมูลมาเป็นตัวอย่าง' +
      (empty && +empty.n ? ' · นอกจากนี้มีเคสที่ว่างทุกช่อง ' + fmt(+empty.n) + ' เคส (อาจเป็นการสั่งการที่ยกเลิก)' : '') +
      ' · เลขปฏิบัติการปิด 2 หลักท้าย เลขเต็มอยู่ในไฟล์ Excel สำหรับผู้นำเสนอ · เวลาสั่งการบันทึกอัตโนมัติโดยศูนย์สั่งการ';
  }

  /* code 25 vs other codes: was the outcome keyed at all (0/blank = nothing keyed after dispatch) */
  function sumKey(filter, key) {
    const m = new Map();
    KY.forEach((r) => {
      if (!inZone(r) || !filter(r)) return;
      const k = key(r);
      const x = m.get(k) || { n: 0, keyed: 0 };
      x.n += +r.n; x.keyed += +r.keyed;
      m.set(k, x);
    });
    return m;
  }
  function ambulance(color, outline) {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 16');
    svg.setAttribute('aria-hidden', 'true');
    const add = (tag, attrs) => { const e = document.createElementNS(NS, tag); Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v)); svg.appendChild(e); return e; };
    add('path', { d: 'M1 3.5h13.5v9H1zM14.5 6.5h4.2l3.8 3.6v2.4h-8z', fill: color, stroke: outline || 'none', 'stroke-width': outline ? 0.8 : 0 });
    add('path', { d: 'M6.1 5.5h1.8v1.6h1.6v1.8H7.9v1.6H6.1V8.9H4.5V7.1h1.6z', fill: outline ? outline : '#fff' });
    add('circle', { cx: 5, cy: 13, r: 1.9, fill: outline ? outline : '#24332c' });
    add('circle', { cx: 18, cy: 13, r: 1.9, fill: outline ? outline : '#24332c' });
    return svg;
  }
  function drawPicto(box, list, glabel) {
    box.replaceChildren();
    list.forEach((x) => {
      const row = el('div', 'bx-prow' + (isFd(x.u) ? '' : ' bench') + (unit === x.u ? ' on' : ''));
      const nm = el('span', 'nm', x.u === EBENCH ? 'ศูนย์เอราวัณ (เกณฑ์เทียบ)' : x.u);
      nm.appendChild(el('small', null, fmt(x.n) + ' เคส'));
      const icons = el('div', 'bx-icons');
      const on = Math.round(x.p * ICONS);
      for (let i = 0; i < ICONS; i++) icons.appendChild(i < on ? ambulance(KEYED) : ambulance('transparent', UNKEYED));
      const tt = el('span', 'tt');
      const b = el('b', null, pct(x.p)); b.style.color = x.p >= 0.9 ? KEYED : x.p >= 0.7 ? '#a86b00' : 'var(--bad)';
      tt.append(b, el('small', null, 'ไม่ครบ ' + fmt(x.n - x.keyed)));
      row.append(nm, icons, tt);
      row.addEventListener('click', () => setUnit(unit === x.u ? 'all' : x.u));
      hover(row, x.u + ' · ' + glabel, ['คีย์ครบ ' + fmt(x.keyed) + ' เคส (' + pct1(x.p) + ')', 'ไม่ครบ ' + fmt(x.n - x.keyed) + ' เคส']);
      box.appendChild(row);
    });
  }
  function renderKeying() {
    const chips = $('bx-key-grp');
    chips.replaceChildren();
    KGROUPS.forEach(([k, lb, c]) => {
      const b = el('button');
      b.type = 'button';
      b.setAttribute('aria-pressed', String(keyGrp === k));
      const i = el('i'); i.style.background = c;
      b.append(i, document.createTextNode(lb));
      b.addEventListener('click', () => { keyGrp = k; renderKeying(); });
      chips.appendChild(b);
    });
    const glabel = KGROUPS.find((g) => g[0] === keyGrp)[1];
    const byU = sumKey((r) => grpOk(r.grp, keyGrp), (r) => r.unit);
    const allU = sumKey(() => true, (r) => r.unit);
    const pick = (u) => (unit === 'all' ? isFd(u) : u === unit);
    const tot = [...byU.entries()].filter(([u]) => pick(u)).reduce((a, [, x]) => ({ n: a.n + x.n, keyed: a.keyed + x.keyed }), { n: 0, keyed: 0 });
    const other = [...sumKey((r) => r.grp === 'รหัสอื่น' && pick(r.unit), () => 1).values()][0] || { n: 0, keyed: 0 };
    const all = [...allU.entries()].filter(([u]) => pick(u)).reduce((a, [, x]) => a + x.n, 0);

    const lead = $('bx-key-lead');
    lead.replaceChildren();
    const k = (l, v, sub, color) => { const d = el('div', 'k'); const vv = el('span', 'v', v); if (color) vv.style.color = color; d.append(el('span', 'l', l), vv, el('span', 's', sub)); lead.appendChild(d); };
    const who = unit === 'all' ? 'มูลนิธิ/กู้ชีพ' : short(unit);
    k(glabel + ' · ' + who, fmt(tot.n), share(tot.n, all) + ' ของเคส BLS');
    k('คีย์ครบ (ผล + เวลา 5 จุด)', share(tot.keyed, tot.n), fmt(tot.keyed) + ' เคส', KEYED);
    k('ไม่ครบ', fmt(tot.n - tot.keyed), share(tot.n - tot.keyed, tot.n) + ' ของ' + glabel, 'var(--bad)');
    k('เทียบ: รหัสอื่นคีย์ครบ', share(other.keyed, other.n), 'จาก ' + fmt(other.n) + ' เคส · ไม่ครบ ' + fmt(other.n - other.keyed));

    const rows = [...byU.entries()].filter(([, x]) => x.n > 0).map(([u, x]) => ({ u, ...x, p: x.keyed / x.n }));
    const fd = rows.filter((x) => isFd(x.u)).sort((a, b) => b.p - a.p);
    const order = fd.concat(rows.filter((x) => !isFd(x.u)));
    $('bx-key-h25').textContent = glabel === 'รหัส 25 ทุกสี' ? 'รหัส 25 อุบัติเหตุยานยนต์ (ทุกสี)' : 'รหัส ' + glabel;
    const byO = sumKey((r) => r.grp === 'รหัสอื่น', (r) => r.unit);
    drawPicto($('bx-key-picto'), order, glabel);
    drawPicto($('bx-key-picto2'), order.map((x) => { const o = byO.get(x.u) || { n: 0, keyed: 0 }; return { u: x.u, n: o.n, keyed: o.keyed, p: o.n ? o.keyed / o.n : 0 }; }), 'รหัสอื่น');
    const leg = $('bx-key-leg');
    leg.replaceChildren();
    [[KEYED, 'คีย์ครบ'], [UNKEYED, 'ไม่ครบ']].forEach(([c, l]) => { const s1 = el('span'); const i = el('i', 'zx-sw'); i.style.background = c; s1.append(i, el('span', null, l)); leg.appendChild(s1); });
    leg.appendChild(el('span', null, '1 รูปรถ = 10% ของเคสในกลุ่มนั้นของแต่ละหน่วย'));
    $('bx-key-note').textContent = 'ซ้าย ' + glabel + ' · ขวา รหัสอื่นที่ไม่ใช่ 25 · ' + (zone === 'all' ? 'ทั้ง กทม.' : zone === 0 ? 'ไม่ระบุพื้นที่' : 'Zone ' + zone) + ' · เรียงจากคีย์ครบมากไปน้อย · กดแถวเพื่อเลือกมูลนิธิ · คีย์ครบ = มีผลการปฏิบัติงาน และเวลารับแจ้ง สั่งการ ออกจากฐาน ถึงที่เกิดเหตุ กลับถึงฐาน ครบทุกช่อง (ไม่นับเลขไมล์)';

    // matrix: unit x code group
    const cols = [['25 แดง', '#c8323c'], ['25 เหลือง', '#d9a21b'], ['25 เขียว', '#2f8a4a'], ['r25', '#5b6a63'], ['รหัสอื่น', '#6a7c8f']];
    const mt = $('bx-keym');
    const h = el('tr');
    h.appendChild(el('th', null, 'หน่วย'));
    cols.forEach(([g, c]) => { const th = el('th'); const i = el('i'); i.style.background = c; th.append(i, document.createTextNode(g === 'r25' ? 'รหัส 25 รวม' : g)); h.appendChild(th); });
    mt.tHead.replaceChildren(h);
    const cell = sumKey(() => true, (r) => r.unit + '|' + r.grp);
    const tb = mt.tBodies[0];
    tb.replaceChildren();
    order.forEach((x) => {
      const tr = el('tr', isFd(x.u) ? '' : 'bench');
      tr.appendChild(el('td', null, short(x.u)));
      cols.forEach(([g]) => {
        let c = { n: 0, keyed: 0 };
        cell.forEach((v, key) => { const [uu, gg] = key.split('|'); if (uu === x.u && grpOk(gg, g)) { c.n += v.n; c.keyed += v.keyed; } });
        if (!c.n) { tr.appendChild(el('td', 'na', '—')); return; }
        const v = c.keyed / c.n;
        const td = el('td', 'c', c.n < 10 ? '' : pct(v));
        td.appendChild(el('small', null, fmt(c.n) + ' เคส'));
        if (c.n >= 10) td.style.background = okColor(v);
        tr.appendChild(td);
      });
      tb.appendChild(tr);
    });

    // districts: code 25 keyed / not keyed
    const pickU = (r) => (unit === 'all' ? isFd(r.unit) : r.unit === unit);
    const d25 = sumKey((r) => pickU(r) && grpOk(r.grp, keyGrp), (r) => r.district);
    const dOther = sumKey((r) => pickU(r) && r.grp === 'รหัสอื่น', (r) => r.district);
    const leadU = new Map();
    KY.forEach((r) => {
      if (!inZone(r) || !isFd(r.unit) || !grpOk(r.grp, keyGrp)) return;
      const m = leadU.get(r.district) || new Map();
      m.set(r.unit, (m.get(r.unit) || 0) + +r.n);
      leadU.set(r.district, m);
    });
    const dt = $('bx-keyd');
    const hd = el('tr');
    const overview = unit === 'all';
    [['เขต']].concat(overview ? [['มูลนิธิหลักในเขต', 'lead']] : [], [[glabel + ' (เคส)'], ['คีย์ครบ'], ['ไม่ครบ'], ['% คีย์'], ['รหัสอื่น % คีย์']]).forEach(([t, cls]) => hd.appendChild(el('th', cls || null, t)));
    dt.tHead.replaceChildren(hd);
    const db = dt.tBodies[0];
    db.replaceChildren();
    [...d25.entries()].filter(([, x]) => x.n > 0).sort((a, b) => (b[1].n - b[1].keyed) - (a[1].n - a[1].keyed)).forEach(([d, x]) => {
      const tr = el('tr');
      tr.appendChild(el('td', null, d));
      const m = overview ? leadU.get(d) : null;
      if (overview) {
        const top = m ? [...m.entries()].sort((a, b) => b[1] - a[1])[0] : null;
        const ld = el('td', 'lead', top ? short(top[0]) : '—');
        if (top) ld.appendChild(el('small', null, share(top[1], d3.sum([...m.values()])) + ' ของเคสในเขต'));
        tr.appendChild(ld);
      }
      tr.appendChild(el('td', null, fmt(x.n)));
      tr.appendChild(el('td', null, fmt(x.keyed)));
      tr.appendChild(el('td', x.n - x.keyed ? 'bad' : null, fmt(x.n - x.keyed)));
      const v = x.keyed / x.n;
      const c = el('td', 'c', pct(v)); c.style.background = okColor(v); tr.appendChild(c);
      const o = dOther.get(d);
      const ov = o && o.n ? o.keyed / o.n : null;
      const c2 = el('td', 'c', ov == null ? '—' : pct(ov)); if (ov != null) c2.style.background = okColor(ov); tr.appendChild(c2);
      if (m) hover(tr, 'เขต' + d + ' · ' + glabel, [...m.entries()].sort((a, b) => b[1] - a[1]).map(([u, n]) => short(u) + ' ' + fmt(n) + ' เคส'));
      db.appendChild(tr);
    });
    $('bx-keyd-note').textContent = (overview ? 'ทุกมูลนิธิ/กู้ชีพ' : unit) + ' · เรียงตามจำนวนเคสที่ไม่ครบมากไปน้อย (เขตที่ควรตามก่อนอยู่บนสุด)' + (overview ? ' · วางเมาส์เพื่อดูทุกหน่วยในเขต' : '');
  }

  /* same minute for leaving base, arriving at scene and returning: pressed together at the end, not real timestamps */
  function renderDup() {
    const m = new Map();
    E.forEach((r) => {
      if (!inZone(r) || r.err !== 't_same3') return;
      const x = m.get(r.unit) || { n: 0, base: 0 };
      x.n += +r.n; x.base += +r.base;
      m.set(r.unit, x);
    });
    const cases = new Map(keyRank().map((x) => [x.u, x.cases]));
    const rows = [...m.entries()].map(([u, x]) => ({ u, ...x, cases: cases.get(u) || 0, p: x.base ? x.n / x.base : 0, cover: cases.get(u) ? x.base / cases.get(u) : 0 }))
      .filter((x) => x.cases >= 20);
    const ok = rows.filter((x) => isFd(x.u) && x.cover >= MIN_COVER).sort((a, b) => b.p - a.p);
    const low = rows.filter((x) => isFd(x.u) && x.cover < MIN_COVER);
    const bench = rows.filter((x) => !isFd(x.u));
    const max = Math.max(0.05, d3.max(rows, (x) => x.p) || 0);
    const box = $('bx-dup');
    box.replaceChildren();
    const line = (x, cls) => {
      const r = el('div', 'bx-dup-row' + (cls ? ' ' + cls : '') + (unit === x.u ? ' on' : ''));
      const nm = el('span', 'nm', x.u === EBENCH ? 'ศูนย์เอราวัณ (เกณฑ์เทียบ)' : x.u);
      nm.appendChild(el('small', null, 'ตรวจได้ ' + fmt(x.base) + ' เคส (มีเวลาครบ 3 ช่อง)'));
      r.appendChild(nm);
      if (cls === 'nocheck') {
        r.appendChild(el('span', 'na', 'ประเมินไม่ได้ · มีเวลาครบเพียง ' + pct(x.cover) + ' ของเคส'));
        r.appendChild(el('span', 'v', '—'));
      } else {
        const tr = el('div', 'tr'); const sp = el('span'); sp.style.width = (x.p / max * 100) + '%'; sp.style.background = x.p >= 0.1 ? 'var(--bad)' : x.p >= 0.02 ? '#e3a13b' : '#9fc9b5'; tr.appendChild(sp);
        r.appendChild(tr);
        const v = el('span', 'v'); v.append(el('b', null, pct1(x.p)), el('small', null, fmt(x.n) + ' เคส'));
        r.appendChild(v);
      }
      r.addEventListener('click', () => setUnit(unit === x.u ? 'all' : x.u));
      hover(r, x.u, ['เวลาออกฐาน = ถึงเหตุ = กลับฐาน ' + fmt(x.n) + ' เคส', 'จาก ' + fmt(x.base) + ' เคสที่มีเวลาครบ 3 ช่อง (' + pct(x.cover) + ' ของเคสทั้งหมด)']);
      box.appendChild(r);
    };
    ok.forEach((x) => line(x));
    low.forEach((x) => line(x, 'nocheck'));
    bench.forEach((x) => line(x, x.cover < MIN_COVER ? 'nocheck bench' : 'bench'));
    const tot = ok.concat(low).reduce((a, x) => ({ n: a.n + x.n, base: a.base + x.base }), { n: 0, base: 0 });
    $('bx-dup-note').textContent = 'เรียงจากซ้ำมากไปน้อย (ยิ่งมากยิ่งไม่ดี) · % คิดจากเคสที่มีเวลาครบทั้ง 3 ช่อง · ทุกมูลนิธิรวม ' + fmt(tot.n) + ' เคส (' + share(tot.n, tot.base) + ') · หน่วยที่มีเวลาครบไม่ถึงครึ่งของเคสแสดง “ประเมินไม่ได้” · ' + (zone === 'all' ? 'ทั้ง กทม.' : zone === 0 ? 'ไม่ระบุพื้นที่' : 'Zone ' + zone);
  }

  function renderFlow() {
    const tb = $('bx-flow').tBodies[0];
    tb.replaceChildren();
    metaOf('step').forEach((r) => {
      const tr = el('tr');
      tr.append(el('td', null, r.label), el('td', null, (r.key === 'drop' ? '−' : '') + fmt(+r.n)));
      tb.appendChild(tr);
    });
  }

  function setUnit(u) { unit = u; draw(); }
  function setZone(z) { zone = z; draw(); }

  function draw() {
    const ds = ['fields', 'errors', 'levels', 'meta', 'geo', 'keying'].map((k) => dash.data(k));
    const err = $('zx-err');
    if (ds.some((d) => d.status !== 'ok')) { err.hidden = ds.some((d) => d.status === 'loading'); return; }
    err.hidden = true;
    [F, E, LV, META, GEO, KY] = ds.map((d) => d.data);
    // example cases are case-level data: published only where the page is private, so the section hides without them
    const ex = dash.data('examples');
    EX = ex.status === 'ok' ? ex.data : [];
    $('bx-ex-box').hidden = !EX.length;
    $('bx-ex-sec').hidden = !EX.length;
    renderSide();
    renderPraise();
    renderKpis();
    renderKeying();
    renderDup();
    renderHeat();
    renderExamples();
    renderArea();
    renderLevels();
    renderErrors();
    renderFlow();
  }
  dash.onData(draw);
})();
