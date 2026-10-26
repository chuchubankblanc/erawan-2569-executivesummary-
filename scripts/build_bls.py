"""สรุปการออกปฏิบัติการระดับ Basic (BLS) ปีงบ 2569 สำหรับการประชุม BLS

ใช้:  python scripts/build_bls.py <raw.xlsb|raw.xlsx|raw.csv|raw.zip> [--out docs/bls/data] [--cases-xlsx <path>]

กลุ่มที่วิเคราะห์: เคสระดับ BLS ของมูลนิธิ/กู้ชีพ และรถศูนย์เอราวัณ (เกณฑ์เทียบ)
ผลลัพธ์ (ตัวเลขรวม ไม่มีเลขปฏิบัติการ):
  fields.json  {unit, zone, district, field, req, filled}   ความครบของแต่ละช่อง เฉพาะเคสที่ช่องนั้นเกี่ยวข้อง
  errors.json  {unit, zone, district, err, n, base}          data error และจำนวนเคสที่ตรวจได้
  levels.json  {unit, zone, district, level, n}              ระดับหน่วยที่มูลนิธิลง (ทุกระดับ)
  meta.json    ขั้นตอนคัดเคส และรายชื่อช่อง/error
--cases-xlsx เขียนรายการเคสที่ขาดข้อมูลหรือมี error พร้อมเลขปฏิบัติการ สำหรับส่งให้มูลนิธิ (ห้าม commit)
"""
import argparse
import json
from collections import Counter
from pathlib import Path

import pandas as pd

from build_data import ERAWAN, LEVEL, ROOT, blank, clean, load_cases

FOUNDATION = ('มูลนิธิ', 'กู้ชีพ')
ALS_OK = 'มูลนิธิร่วมกตัญญู'   # มูลนิธินี้ออกเหตุ ALS ด้วย ไม่นับเป็น error
EBENCH = 'ศูนย์เอราวัณ (เกณฑ์เทียบ)'

# (key, คอลัมน์, ชื่อที่แสดง, กลุ่ม, ใช้กับเคสไหน)  all = ทุกเคสที่ออก · found = พบเหตุ · tx = พบเหตุและควรนำส่ง
FIELDS = [
    ('vehicle', 'รถที่ออกปฏิบัติการ', 'รถที่ออก', 'ข้อมูลการออกเหตุ', 'all'),
    ('outcome', 'outcome', 'ผลการปฏิบัติงาน', 'ข้อมูลการออกเหตุ', 'all'),
    ('opzone', 'พี้นที่ปฏิบัติการ', 'ในพื้นที่/นอกพื้นที่', 'ข้อมูลการออกเหตุ', 'all'),
    ('area', 'amphoe', 'เขต/แขวงที่เกิดเหตุ', 'ข้อมูลการออกเหตุ', 'all'),
    ('t_depart', 'เวลาออกจากฐาน', 'เวลาออกจากฐาน', 'เวลา (หลังสั่งการ)', 'all'),
    ('t_scene', 'เวลาถึงที่เกิดเหตุ', 'เวลาถึงที่เกิดเหตุ', 'เวลา (หลังสั่งการ)', 'all'),
    ('t_back', 'เวลากลับถึงฐาน', 'เวลากลับถึงฐาน', 'เวลา (หลังสั่งการ)', 'all'),
    ('km_out', 'เลขกม.ออกจากฐาน', 'เลขไมล์ออกจากฐาน', 'เลขไมล์', 'all'),
    ('km_scene', 'เลขกม.ถึงจุดเกิดเหตุ', 'เลขไมล์ถึงจุดเกิดเหตุ', 'เลขไมล์', 'all'),
    ('km_back', 'เลขกม.กลับถึงฐาน', 'เลขไมล์กลับถึงฐาน', 'เลขไมล์', 'all'),
    ('age', 'age', 'อายุ', 'ข้อมูลผู้ป่วย', 'found'),
    ('sex', 'sex', 'เพศ', 'ข้อมูลผู้ป่วย', 'found'),
    ('care', 'care', 'ผลการดูแลรักษาเบื้องต้น', 'ข้อมูลผู้ป่วย', 'found'),
    ('code_scene', 'รหัสอาการ(จุดเกิดเหตุ)', 'รหัสอาการ ณ จุดเกิดเหตุ', 'ข้อมูลผู้ป่วย', 'found'),
    ('hosp', 'hosp', 'โรงพยาบาลที่นำส่ง', 'การนำส่ง', 'tx'),
    ('km_hosp', 'เลขกม.ถึงโรงพยาบาล', 'เลขไมล์ถึงโรงพยาบาล', 'การนำส่ง', 'tx'),
    ('code_er', 'รหัสอาการ(ห้องฉุกเฉิน)', 'รหัสอาการ ณ ห้องฉุกเฉิน', 'การนำส่ง', 'tx'),
]
ERRORS = [
    ('level', 'ลงระดับหน่วยไม่ใช่ BLS หรือเว้นว่าง', 'ระดับหน่วย'),
    ('km_scene40', 'ระยะถึงจุดเกิดเหตุ > 40 กม.', 'เลขไมล์'),
    ('km_total100', 'ระยะทั้งเคส (ออก→กลับฐาน) > 100 กม.', 'เลขไมล์'),
    ('km_backward', 'เลขไมล์ถอยหลัง', 'เลขไมล์'),
    ('km_same', 'เลขไมล์ทุกช่องเท่ากัน (รถไม่ได้วิ่ง)', 'เลขไมล์'),
    ('t_zero', 'สั่งการ→ถึงเหตุ 0 นาที', 'เวลา'),
    ('t_120', 'สั่งการ→ถึงเหตุ > 120 นาที', 'เวลา'),
    ('t_same', 'เวลาออกจากฐาน = เวลาถึงเหตุ', 'เวลา'),
    ('t_same3', 'เวลาซ้ำ: ออกจากฐาน = ถึงเหตุ = กลับฐาน', 'เวลา'),
    ('t_backward', 'เวลาย้อนลำดับ', 'เวลา'),
    ('age110', 'อายุ > 110 ปี', 'ข้อมูลผู้ป่วย'),
]
NO_TX = ('เสียชีวิต ณ จุดเกิดเหตุ', 'ไม่มีการรักษา')


# "คีย์ครบ" = ผลการปฏิบัติงาน และเวลาทุกจุด (รับแจ้ง สั่งการ ออกจากฐาน ถึงที่เกิดเหตุ กลับถึงฐาน) ไม่นับเลขไมล์
KEY_FIELDS = [('outcome', 'ผลการปฏิบัติงาน'), ('เวลารับแจ้ง', 'เวลารับแจ้ง'), ('เวลาสั่งการ', 'เวลาสั่งการ'),
              ('เวลาออกจากฐาน', 'เวลาออกจากฐาน'), ('เวลาถึงที่เกิดเหตุ', 'เวลาถึงที่เกิดเหตุ'), ('เวลากลับถึงฐาน', 'เวลากลับถึงฐาน')]
CODE_GROUPS = ['25 แดง', '25 เหลือง', '25 เขียว', '25 ขาว/ไม่ระบุสี', 'รหัสอื่น']


def code_group(r):
    """รหัส 25 (อุบัติเหตุยานยนต์) แยกตามสี และรหัสอื่นทั้งหมด (รวมเคสที่ไม่มีรหัส)"""
    if clean(r['code']) != '25':
        return 'รหัสอื่น'
    c = clean(r['color'])
    return '25 ' + c if c in ('แดง', 'เหลือง', 'เขียว') else '25 ขาว/ไม่ระบุสี'


def num(v):
    try:
        x = float(clean(v))
    except ValueError:
        return None
    return x if x > 0 else None


def tod(v):
    """เวลาในไฟล์เป็นสัดส่วนของวัน (0.5 = 12:00); 0 หรือว่าง = ไม่บันทึก"""
    x = num(v)
    return x % 1 if x is not None else None


def minutes(a, b):
    """นาทีจาก a ถึง b ข้ามเที่ยงคืนได้"""
    return round(((b - a) % 1) * 1440)


def backward(a, b):
    """b มาก่อน a โดยไม่ใช่การข้ามเที่ยงคืน (ย้อนไม่เกิน 12 ชม.)"""
    return a is not None and b is not None and -0.5 < b - a < 0


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('raw')
    ap.add_argument('--out', default=str(ROOT / 'docs' / 'bls' / 'data'))
    ap.add_argument('--zones', default=str(ROOT / 'config' / 'zones.csv'))
    ap.add_argument('--cases-xlsx')
    ap.add_argument('--keying-dir', help='เขียนไฟล์ Excel รายมูลนิธิ 4 ชีต: รหัส 25 / รหัสอื่น × คีย์ครบ / ไม่ครบ (มีเลขปฏิบัติการ ห้าม commit)')
    ap.add_argument('--dup-dir', help='เขียนไฟล์ Excel รายมูลนิธิ: เคสที่เวลาออกจากฐาน = ถึงเหตุ = กลับฐาน (มีเลขปฏิบัติการ ห้าม commit)')
    ap.add_argument('--per-unit-dir', help='เขียนไฟล์ Excel แยกรายมูลนิธิ (มีเลขปฏิบัติการ ห้าม commit)')
    a = ap.parse_args()
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)

    df, steps, _, _, _, _ = load_cases(a.raw, a.zones, keep_noloc=True)
    unit = df['unit'].map(clean)
    is_fd = unit.map(lambda u: u.startswith(FOUNDATION) or ' กู้ชีพ' in u or 'มูลนิธิ' in u)
    is_er = unit.str.contains(ERAWAN)
    df['lvl'] = df['level'].map(lambda v: LEVEL.get(clean(v).upper(), 'ไม่ระบุ'))
    fd_all = df[is_fd].copy()
    bls = df[(is_fd | is_er) & (df['lvl'] == 'Basic')].copy()
    bls['u'] = [EBENCH if ERAWAN in clean(x) else clean(x) for x in bls['unit']]
    steps = steps + [
        {'step': 'เคสของมูลนิธิ/กู้ชีพ (ทุกระดับ ใช้ตรวจการลงระดับหน่วย)', 'n': len(fd_all), 'kind': 'sub'},
        {'step': 'เคส BLS ของมูลนิธิ/กู้ชีพ', 'n': int((bls['u'] != EBENCH).sum()), 'kind': 'sub'},
        {'step': 'เคส BLS ของรถศูนย์เอราวัณ (เกณฑ์เทียบ)', 'n': int((bls['u'] == EBENCH).sum()), 'kind': 'sub'},
    ]

    fields, errors, levels = Counter(), Counter(), Counter()
    keying = Counter()   # (หน่วย, โซน, เขต, กลุ่มรหัส, n|keyed)
    rows_out, good_rows, key_rows, dup_rows = [], [], [], []
    cand = {}   # หน่วย -> เคสทั้งหมด สำหรับเลือกตัวอย่างดีสุด/แย่สุด
    for r in bls.to_dict('records'):
        z = int(r['zone'])
        d = clean(r['amphoe']).removeprefix('เขต') if z else 'ไม่ระบุพื้นที่'
        u = r['u']
        found = clean(r['outcome']) == 'พบเหตุ'
        grp = code_group(r)
        kmiss = [lb for col, lb in KEY_FIELDS if blank(r[col])]
        keying[(u, z, d, grp, 'n')] += 1
        keying[(u, z, d, grp, 'keyed')] += not kmiss
        if a.keying_dir:
            key_rows.append({'หน่วย': u, 'is25': grp != 'รหัสอื่น', 'keyed': not kmiss,
                             'เลขปฏิบัติการ': r['id'], 'วัน-เวลารับแจ้ง': r['dtp'], 'รถ': clean(r['รถที่ออกปฏิบัติการ']),
                             'โซน': z, 'เขต': d, 'แขวง': clean(r['tambon']),
                             'รหัสอาการ': clean(r['code']) + clean(r['color']) + clean(r['grade']),
                             'ผลการปฏิบัติงาน': clean(r['outcome']) if not blank(r['outcome']) else '(0 หรือว่าง)',
                             'ช่องที่ขาด': ', '.join(kmiss)})
        tx = found and clean(r['care']) not in NO_TX
        miss, req = [], 0
        for key, col, label, _, scope in FIELDS:
            if scope == 'found' and not found or scope == 'tx' and not tx:
                continue
            ok = not blank(r[col])
            req += 1
            fields[(u, z, d, key, 'req')] += 1
            fields[(u, z, d, key, 'filled')] += ok
            if not ok:
                miss.append(label)

        errs = []
        def chk(key, applicable, bad):
            if applicable:
                errors[(u, z, d, key, 'base')] += 1
                if bad:
                    errors[(u, z, d, key, 'n')] += 1
                    errs.append(dict(ERRORS_LABEL)[key])
        km = [num(r[c]) for c in ('เลขกม.ออกจากฐาน', 'เลขกม.ถึงจุดเกิดเหตุ', 'เลขกม.ถึงโรงพยาบาล', 'เลขกม.กลับถึงฐาน')]
        ko, ks, kh, kb = km
        seq = [k for k in km if k is not None]
        e0 = len(errs)
        chk('km_scene40', ko and ks, ko and ks and ks - ko > 40)
        chk('km_total100', ko and kb, ko and kb and kb - ko > 100)
        chk('km_backward', len(seq) >= 2, any(y < x for x, y in zip(seq, seq[1:])))
        chk('km_same', len(seq) >= 3, len(seq) >= 3 and len(set(seq)) == 1)
        e1 = len(errs)
        td, tp, ts, tb = (tod(r[c]) for c in ('เวลาสั่งการ', 'เวลาออกจากฐาน', 'เวลาถึงที่เกิดเหตุ', 'เวลากลับถึงฐาน'))
        rt = minutes(td, ts) if td is not None and ts is not None else None
        chk('t_zero', rt is not None, rt == 0)
        chk('t_120', rt is not None, rt is not None and rt > 120)
        chk('t_same', tp is not None and ts is not None, tp == ts)
        # กดทีเดียวทั้ง 3 ช่อง: เทียบระดับนาที ตรวจเฉพาะเคสที่มีเวลาครบ 3 ช่อง
        mm = [None if t is None else round(t * 1440) for t in (tp, ts, tb)]
        chk('t_same3', None not in mm, None not in mm and mm[0] == mm[1] == mm[2])
        if a.dup_dir and None not in mm:
            dup_rows.append({'หน่วย': u, 'dup': mm[0] == mm[1] == mm[2], 'เลขปฏิบัติการ': r['id'], 'วัน-เวลารับแจ้ง': r['dtp'],
                             'รถ': clean(r['รถที่ออกปฏิบัติการ']), 'โซน': z, 'เขต': d, 'แขวง': clean(r['tambon']),
                             'รหัสอาการ': clean(r['code']) + clean(r['color']) + clean(r['grade']), 'ผลการปฏิบัติงาน': clean(r['outcome']),
                             'เวลาสั่งการ': hhmm(td), 'เวลาออกจากฐาน': hhmm(tp), 'เวลาถึงที่เกิดเหตุ': hhmm(ts), 'เวลากลับถึงฐาน': hhmm(tb)})
        chk('t_backward', sum(t is not None for t in (td, tp, ts, tb)) >= 2,
            backward(td, tp) or backward(tp, ts) or backward(ts, tb) or (tp is None and backward(td, ts)))
        e2 = len(errs)
        # ใช้ได้ = ทุกช่องที่จำเป็นมีตัวเลข และไม่ผิดเกณฑ์ข้อใด ฐานคือเคสทั้งหมด (ไม่ใช่เฉพาะเคสที่ตรวจได้)
        for key, ok in (('km_usable', None not in (ko, ks, kb) and e1 == e0), ('t_usable', None not in (td, tp, ts, tb) and e2 == e1)):
            errors[(u, z, d, key, 'base')] += 1
            errors[(u, z, d, key, 'n')] += ok
        age = num(r['age'])
        chk('age110', age is not None, age is not None and age > 110)
        cand.setdefault(u, []).append(((req - len(miss)) / req, len(errs), req, r, miss, errs, (td, tp, ts, tb), km))
        if a.per_unit_dir and req == len(FIELDS) and not miss and not errs:
            good_rows.append({'เลขปฏิบัติการ': r['id'], 'วัน-เวลารับแจ้ง': r['dtp'], 'หน่วย': u, 'รถ': clean(r['รถที่ออกปฏิบัติการ']),
                              'โซน': z, 'เขต': d, 'แขวง': clean(r['tambon']),
                              'รหัสอาการ': clean(r['code']) + clean(r['color']) + clean(r['grade']), 'โรงพยาบาลที่นำส่ง': clean(r['hosp'])})
        if (a.cases_xlsx or a.per_unit_dir) and (miss or errs):
            rows_out.append({'เลขปฏิบัติการ': r['id'], 'วัน-เวลารับแจ้ง': r['dtp'], 'หน่วย': u, 'รถ': clean(r['รถที่ออกปฏิบัติการ']),
                             'โซน': z, 'เขต': d, 'แขวง': clean(r['tambon']), 'ผลการปฏิบัติงาน': clean(r['outcome']),
                             'จำนวนช่องที่ไม่บันทึก': len(miss), 'ช่องที่ไม่บันทึก': ', '.join(miss), 'data error': ', '.join(errs)})

    level_rows = []
    for r in fd_all.to_dict('records'):
        z = int(r['zone'])
        d = clean(r['amphoe']).removeprefix('เขต') if z else 'ไม่ระบุพื้นที่'
        u, lv = clean(r['unit']), r['lvl']
        levels[(u, z, d, lv)] += 1
        errors[(u, z, d, 'level', 'base')] += 1
        if lv != 'Basic' and not (u == ALS_OK and lv == 'Advance'):
            errors[(u, z, d, 'level', 'n')] += 1
            level_rows.append({'เลขปฏิบัติการ': r['id'], 'วัน-เวลารับแจ้ง': r['dtp'], 'หน่วย': u, 'รถ': clean(r['รถที่ออกปฏิบัติการ']),
                               'โซน': z, 'เขต': d, 'แขวง': clean(r['tambon']),
                               'ระดับที่ลง': clean(r['level']) or '(เว้นว่าง)', 'ผลการปฏิบัติงาน': clean(r['outcome'])})

    # ตัวอย่างเคส: บันทึกครบที่สุด 3 เคส (ไม่มี error, ช่องที่ต้องบันทึกมากที่สุดก่อน) และขาดมากที่สุด 3 เคส
    hm = lambda t: '' if t is None else f'{int(t * 1440) // 60:02d}:{int(t * 1440) % 60:02d}'
    examples, empty = [], {}
    for u, cs in cand.items():
        best = sorted(cs, key=lambda c: (-c[0], c[1], -c[2], -c[3]['dtp'].timestamp()))[:3]
        # เคสที่ว่างทุกช่องอาจเป็นการสั่งการที่ยกเลิก นับแยกไว้
        empty[u] = sum(1 for c in cs if c[0] == 0)
        # เลือกจากเคสที่ลงผลปฏิบัติงานแล้ว (ปิดงานแล้ว) เพื่อไม่ให้เคสที่ยังไม่ปิดงานตอนดึงไฟล์มาเป็นตัวอย่าง
        pool = [c for c in cs if not blank(c[3]['outcome'])] or [c for c in cs if c[0] > 0] or cs
        worst = sorted(pool, key=lambda c: (c[0], -c[1], -c[2], -c[3]['dtp'].timestamp()))[:3]
        for kind, picks in (('best', best), ('worst', worst)):
            for i, (score, nerr, req, r, miss, errs, times, km) in enumerate(picks):
                cid = clean(r['id'])
                combo = '' if any(blank(r[k]) for k in ('code', 'color', 'grade')) else clean(r['code']) + clean(r['color']) + clean(r['grade'])
                examples.append({
                    'unit': u, 'kind': kind, 'i': i + 1, 'id': cid[:-2] + 'xx', 'id_full': cid,
                    'date': r['dtp'].strftime('%Y-%m-%d %H:%M'), 'district': 'ไม่ระบุ' if blank(r['amphoe']) else clean(r['amphoe']).removeprefix('เขต'),
                    'tambon': clean(r['tambon']).removeprefix('แขวง'), 'outcome': '' if blank(r['outcome']) else clean(r['outcome']),
                    'combo': combo, 'level': r['lvl'],
                    't_dispatch': hm(times[0]), 't_depart': hm(times[1]), 't_scene': hm(times[2]), 't_back': hm(times[3]),
                    'km_out': km[0] or '', 'km_scene': km[1] or '', 'km_hosp': km[2] or '', 'km_back': km[3] or '',
                    'age': '' if blank(r['age']) else clean(r['age']), 'sex': '' if blank(r['sex']) else clean(r['sex']),
                    'care': '' if blank(r['care']) else clean(r['care']), 'hosp': '' if blank(r['hosp']) else clean(r['hosp']),
                    'req': req, 'filled': req - len(miss), 'missing': ' | '.join(miss), 'errors': ' | '.join(errs)})

    def pivot(counter, keys, measures):
        acc = {}
        for k, n in counter.items():
            row = acc.setdefault(k[:-1], dict(zip(keys, k[:-1]), **dict.fromkeys(measures, 0)))
            row[k[-1]] += int(n)
        return sorted(acc.values(), key=lambda x: tuple(str(x[k]) for k in keys))

    def dump(name, obj):
        (out / name).write_text(json.dumps(obj, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')

    dump('keying.json', pivot(keying, ['unit', 'zone', 'district', 'grp'], ['n', 'keyed']))
    dump('fields.json', pivot(fields, ['unit', 'zone', 'district', 'field'], ['req', 'filled']))
    dump('errors.json', pivot(errors, ['unit', 'zone', 'district', 'err'], ['n', 'base']))
    dump('examples.json', [{k: v for k, v in e.items() if k != 'id_full'} for e in examples])
    dump('levels.json', [{'unit': u, 'zone': z, 'district': d, 'level': lv, 'n': n} for (u, z, d, lv), n in sorted(levels.items())])
    dump('meta.json', [{'kind': 'step', 'key': s['kind'], 'label': s['step'], 'group': '', 'scope': '', 'n': s['n']} for s in steps]
         + [{'kind': 'field', 'key': k, 'label': lb, 'group': g, 'scope': sc, 'n': 0} for k, _, lb, g, sc in FIELDS]
         + [{'kind': 'error', 'key': k, 'label': lb, 'group': g, 'scope': '', 'n': 0} for k, lb, g in ERRORS]
         + [{'kind': 'empty', 'key': u, 'label': 'เคสที่ว่างทุกช่องที่ต้องบันทึก', 'group': '', 'scope': '', 'n': n} for u, n in sorted(empty.items())])

    geo = ROOT / 'docs' / 'data' / 'geo.json'
    if geo.exists():
        (out / 'geo.json').write_bytes(geo.read_bytes())
    for s in steps:
        print(f"  {s['step']}: {s['n']:,}")
    tot = Counter()
    for (u, z, d, key, m), n in fields.items():
        tot[(u, m)] += n
    for u in sorted({k[0] for k in tot}, key=lambda u: -tot[(u, 'req')]):
        print(f"  {u}: ครบ {tot[(u, 'filled')] / tot[(u, 'req')]:.1%} ({tot[(u, 'req')]:,} ช่องที่ต้องกรอก)")
    if a.cases_xlsx:
        with pd.ExcelWriter(a.cases_xlsx, engine='openpyxl') as xw:
            pd.DataFrame(rows_out).to_excel(xw, sheet_name='เคสที่ต้องแก้', index=False)
            ex = pd.DataFrame(examples).drop(columns=['id']).rename(columns={'id_full': 'เลขปฏิบัติการ'})
            ex.to_excel(xw, sheet_name='ตัวอย่างดีสุด-แย่สุด', index=False)
            highlight_errors(xw.sheets['เคสที่ต้องแก้'], list(pd.DataFrame(rows_out).columns))
        print('wrote', a.cases_xlsx, len(rows_out), 'rows')
    if a.dup_dir:
        write_dup(Path(a.dup_dir), dup_rows)
    if a.keying_dir:
        write_keying(Path(a.keying_dir), key_rows)
    if a.per_unit_dir:
        write_per_unit(Path(a.per_unit_dir), rows_out, level_rows, fields, errors, good_rows)
    for f in sorted(out.glob('*.json')):
        print(f'  {f.name}: {f.stat().st_size / 1024:,.0f} KB')


def write_per_unit(folder, rows_out, level_rows, fields, errors, good_rows):
    """หนึ่งไฟล์ต่อหนึ่งมูลนิธิ: สรุป · ทำดี ครบ 17 ช่อง · เคส BLS ที่ต้องแก้ · เคสที่ลงระดับหน่วยผิด (เรียงตามโซน เขต วันที่)"""
    from openpyxl.utils import get_column_letter
    folder.mkdir(parents=True, exist_ok=True)
    cases, lv, good = pd.DataFrame(rows_out), pd.DataFrame(level_rows), pd.DataFrame(good_rows)
    sort = ['โซน', 'เขต', 'แขวง', 'วัน-เวลารับแจ้ง']
    units = sorted(set(cases['หน่วย']) | set(lv['หน่วย'] if len(lv) else []))
    for u in units:
        fs, es = Counter(), Counter()
        for (uu, _, _, key, m), n in fields.items():
            if uu == u:
                fs[(key, m)] += n
        for (uu, _, _, key, m), n in errors.items():
            if uu == u:
                es[(key, m)] += n
        n_cases = fs[('vehicle', 'req')]
        req = sum(n for (k, m), n in fs.items() if m == 'req')
        filled = sum(n for (k, m), n in fs.items() if m == 'filled')
        summ = [['หน่วย', u, '', ''], ['เคส BLS ปีงบ 2569 (ต.ค. 68 – ก.ย. 69)', n_cases, '', ''],
                ['คะแนนความครบ (ช่องที่บันทึก ÷ ช่องที่ต้องบันทึก)', f'{filled / req:.1%}' if req else '—', '', ''],
                ['เคสที่บันทึกครบ 17 ช่อง และไม่มี data error (ชีต “ทำดี ครบ 17 ช่อง”)', int((good['หน่วย'] == u).sum()) if len(good) else 0, '', ''], ['', '', '', ''],
                ['ช่องข้อมูล', 'เคสที่ต้องบันทึก', 'บันทึกแล้ว', 'ยังว่าง']]
        summ += [[lb, fs[(k, 'req')], fs[(k, 'filled')], fs[(k, 'req')] - fs[(k, 'filled')]] for k, _, lb, _, _ in FIELDS if fs[(k, 'req')]]
        summ += [['', '', '', ''], ['data error', 'เคสที่ผิดเกณฑ์', 'เคสที่ตรวจได้', '']]
        summ += [[lb, es[(k, 'n')], es[(k, 'base')], ''] for k, lb, _ in ERRORS if es[(k, 'base')]]
        summ += [['เลขไมล์ใช้ได้ (ครบและไม่ผิดเกณฑ์)', es[('km_usable', 'n')], es[('km_usable', 'base')], ''],
                 ['เวลาใช้ได้ (ครบและไม่ผิดเกณฑ์)', es[('t_usable', 'n')], es[('t_usable', 'base')], ''],
                 ['', '', '', ''], ['หมายเหตุ: ช่องที่ต้องบันทึกคิดตามความเกี่ยวข้องของเคส (ข้อมูลผู้ป่วยเฉพาะเคสพบเหตุ, โรงพยาบาลเฉพาะเคสที่ควรนำส่ง)', '', '', ''],
                 ['เวลาสั่งการบันทึกอัตโนมัติโดยศูนย์สั่งการ เวลาและเลขไมล์หลังสั่งการต้องบันทึกโดยหน่วยที่ออก', '', '', ''],
                 ['โซน 0 = ไม่ระบุพื้นที่ (ไม่ได้ลงเขต/แขวงที่เกิดเหตุ) · กรองคอลัมน์ “จำนวนช่องที่ไม่บันทึก” เพื่อดูเคสที่ขาดมากก่อน', '', '', '']]
        path = folder / f"BLS_2569_{u.replace('/', '-').replace(' ', '_')}.xlsx"
        with pd.ExcelWriter(path, engine='openpyxl') as xw:
            pd.DataFrame(summ).to_excel(xw, sheet_name='สรุป', index=False, header=False)
            sheets = [('สรุป', None)]
            gu = good[good['หน่วย'] == u].sort_values(sort) if len(good) else good
            if len(gu):
                gu.drop(columns=['หน่วย']).to_excel(xw, sheet_name='ทำดี ครบ 17 ช่อง', index=False)
                sheets.append(('ทำดี ครบ 17 ช่อง', gu))
            cu = cases[cases['หน่วย'] == u].sort_values(sort) if len(cases) else cases
            if len(cu):
                cu.drop(columns=['หน่วย']).to_excel(xw, sheet_name='เคส BLS ที่ต้องแก้', index=False)
                sheets.append(('เคส BLS ที่ต้องแก้', cu))
            lu = lv[lv['หน่วย'] == u].sort_values(sort) if len(lv) else lv
            if len(lu):
                lu.drop(columns=['หน่วย']).to_excel(xw, sheet_name='ลงระดับหน่วยผิด', index=False)
                sheets.append(('ลงระดับหน่วยผิด', lu))
            for name, df in sheets:
                ws = xw.sheets[name]
                ws.sheet_view.rightToLeft = False
                if df is None:
                    ws.column_dimensions['A'].width = 52
                    for c in 'BCD':
                        ws.column_dimensions[c].width = 16
                    # กลุ่ม data error ในชีตสรุปเป็นสีเหลือง
                    on = False
                    for row in ws.iter_rows():
                        head = str(row[0].value or '')
                        if head == 'data error':
                            on = True
                        elif head == '' or head.startswith('หมายเหตุ'):
                            on = False
                        if on:
                            for c in row:
                                c.fill = YELLOW
                    continue
                ws.freeze_panes = 'A2'
                ws.auto_filter.ref = ws.dimensions
                cols = list(df.drop(columns=['หน่วย']).columns)
                for i, col in enumerate(cols, 1):
                    ws.column_dimensions[get_column_letter(i)].width = 60 if col in ('ช่องที่ไม่บันทึก', 'data error') else 36 if col == 'โรงพยาบาลที่นำส่ง' else 18
                highlight_errors(ws, cols)
                if name == 'ลงระดับหน่วยผิด':   # ทั้งชีตเป็น data error
                    ws.sheet_properties.tabColor = 'F2C200'
                    for row in ws.iter_rows():
                        for c in row:
                            c.fill = YELLOW
        print('wrote', path.name, len(gu), 'complete,', len(cu), 'to fix,', len(lu), 'level rows')


def hhmm(t):
    return '' if t is None else f'{round(t * 1440) // 60 % 24:02d}:{round(t * 1440) % 60:02d}'


def write_dup(folder, dup_rows):
    """หนึ่งไฟล์ต่อหนึ่งมูลนิธิ: สรุป · สรุปตามรถ · รายการเคสที่เวลาซ้ำ 3 ช่อง (ตรวจเฉพาะเคสที่มีเวลาครบ 3 ช่อง)"""
    from openpyxl.utils import get_column_letter
    folder.mkdir(parents=True, exist_ok=True)
    df = pd.DataFrame(dup_rows)
    sort = ['โซน', 'เขต', 'แขวง', 'วัน-เวลารับแจ้ง']
    for u, du in df.groupby('หน่วย'):
        dd = du[du['dup']]
        if not len(dd):
            continue
        # dict keys, not keyword names: Python NFKC-normalises identifiers and would alter Thai "ซ้ำ"
        veh = du.groupby('รถ').agg(**{'เคสที่มีเวลาครบ': ('dup', 'size'), 'เวลาซ้ำ': ('dup', 'sum')}).reset_index()
        veh['% เวลาซ้ำ'] = (veh['เวลาซ้ำ'] / veh['เคสที่มีเวลาครบ'] * 100).round(1)
        veh = veh[veh['เวลาซ้ำ'] > 0].sort_values(['เวลาซ้ำ', '% เวลาซ้ำ'], ascending=False)
        summ = pd.DataFrame([['หน่วย', u], ['เคส BLS ที่มีเวลาออกจากฐาน ถึงเหตุ กลับฐาน ครบ', len(du)],
                             ['เวลาซ้ำ (ออกจากฐาน = ถึงเหตุ = กลับฐาน)', len(dd)], ['สัดส่วน', f'{len(dd) / len(du):.1%}'], ['', ''],
                             ['เวลาซ้ำแปลว่ากดเวลาทั้ง 3 ช่องพร้อมกัน (มักเป็นตอนจบงาน) ไม่ใช่เวลาจริงของแต่ละขั้น', ''],
                             ['ชีต “สรุปตามรถ” ช่วยหาว่ารถคันใดเกิดบ่อย', '']])
        path = folder / f"BLS_2569_เวลาซ้ำ_{u.replace('/', '-').replace(' ', '_')}.xlsx"
        with pd.ExcelWriter(path, engine='openpyxl') as xw:
            summ.to_excel(xw, sheet_name='สรุป', index=False, header=False)
            xw.sheets['สรุป'].column_dimensions['A'].width = 70
            xw.sheets['สรุป'].column_dimensions['B'].width = 40
            veh.to_excel(xw, sheet_name='สรุปตามรถ', index=False)
            cases = dd.sort_values(sort).drop(columns=['หน่วย', 'dup'])
            cases.to_excel(xw, sheet_name='เคสเวลาซ้ำ', index=False)
            for name, cols in (('สรุปตามรถ', list(veh.columns)), ('เคสเวลาซ้ำ', list(cases.columns))):
                ws = xw.sheets[name]
                ws.freeze_panes = 'A2'
                ws.auto_filter.ref = ws.dimensions
                for i, col in enumerate(cols, 1):
                    ws.column_dimensions[get_column_letter(i)].width = 20
            ws = xw.sheets['เคสเวลาซ้ำ']
            for row in ws.iter_rows(min_row=1, min_col=cols.index('เวลาออกจากฐาน') + 1, max_col=cols.index('เวลากลับถึงฐาน') + 1):
                for c in row:
                    c.fill = YELLOW
        print('wrote', path.name, len(dd), 'of', len(du), 'vehicles', len(veh))


def write_keying(folder, key_rows):
    """หนึ่งไฟล์ต่อหนึ่งมูลนิธิ 4 ชีต: รหัส 25 คีย์ครบ / ไม่ครบ · รหัสอื่น คีย์ครบ / ไม่ครบ (คีย์ครบตาม KEY_FIELDS)"""
    from openpyxl.utils import get_column_letter
    folder.mkdir(parents=True, exist_ok=True)
    df = pd.DataFrame(key_rows)
    sort = ['โซน', 'เขต', 'แขวง', 'วัน-เวลารับแจ้ง']
    sheets = [('1. รหัส25 คีย์ครบ', True, True), ('2. รหัส25 ไม่ครบ', True, False),
              ('3. รหัสอื่น คีย์ครบ', False, True), ('4. รหัสอื่น ไม่ครบ', False, False)]
    for u, du in df.groupby('หน่วย'):
        path = folder / f"BLS_2569_คีย์ผลปฏิบัติงาน_{u.replace('/', '-').replace(' ', '_')}.xlsx"
        counts = []
        with pd.ExcelWriter(path, engine='openpyxl') as xw:
            for name, is25, keyed in sheets:
                part = du[(du['is25'] == is25) & (du['keyed'] == keyed)].sort_values(sort).drop(columns=['หน่วย', 'is25', 'keyed'] + (['ช่องที่ขาด'] if keyed else []))
                part.to_excel(xw, sheet_name=name, index=False)
                ws = xw.sheets[name]
                ws.freeze_panes = 'A2'
                ws.auto_filter.ref = ws.dimensions
                ws.sheet_properties.tabColor = '2F8A6A' if keyed else 'D9434B'
                for i, col in enumerate(part.columns, 1):
                    ws.column_dimensions[get_column_letter(i)].width = 70 if col == 'ช่องที่ขาด' else 20
                if not keyed:
                    for row in ws.iter_rows(min_row=2):
                        for c in row:
                            c.fill = PINK
                counts.append(len(part))
        print('wrote', path.name, counts)


def _pink():
    from openpyxl.styles import PatternFill
    return PatternFill('solid', start_color='FBE3E3', end_color='FBE3E3')


PINK = _pink()


def _yellow():
    from openpyxl.styles import PatternFill
    return PatternFill('solid', start_color='FFF2A8', end_color='FFF2A8')


YELLOW = _yellow()


def highlight_errors(ws, cols):
    """แถวที่มี data error เป็นพื้นสีเหลือง (หัวคอลัมน์ data error ก็เหลือง)"""
    if 'data error' not in cols:
        return
    j = cols.index('data error')
    ws.cell(row=1, column=j + 1).fill = YELLOW
    for row in ws.iter_rows(min_row=2):
        if row[j].value not in (None, ''):
            for c in row:
                c.fill = YELLOW


ERRORS_LABEL = [(k, lb) for k, lb, _ in ERRORS]

if __name__ == '__main__':
    main()
