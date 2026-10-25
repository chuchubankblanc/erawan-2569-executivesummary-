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
    ('t_backward', 'เวลาย้อนลำดับ', 'เวลา'),
    ('age110', 'อายุ > 110 ปี', 'ข้อมูลผู้ป่วย'),
]
NO_TX = ('เสียชีวิต ณ จุดเกิดเหตุ', 'ไม่มีการรักษา')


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
    rows_out = []
    for r in bls.to_dict('records'):
        z = int(r['zone'])
        d = clean(r['amphoe']).removeprefix('เขต') if z else 'ไม่ระบุพื้นที่'
        u = r['u']
        found = clean(r['outcome']) == 'พบเหตุ'
        tx = found and clean(r['care']) not in NO_TX
        miss = []
        for key, col, label, _, scope in FIELDS:
            if scope == 'found' and not found or scope == 'tx' and not tx:
                continue
            ok = not blank(r[col])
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
        chk('km_scene40', ko and ks, ko and ks and ks - ko > 40)
        chk('km_total100', ko and kb, ko and kb and kb - ko > 100)
        chk('km_backward', len(seq) >= 2, any(y < x for x, y in zip(seq, seq[1:])))
        chk('km_same', len(seq) >= 3, len(seq) >= 3 and len(set(seq)) == 1)
        td, tp, ts, tb = (tod(r[c]) for c in ('เวลาสั่งการ', 'เวลาออกจากฐาน', 'เวลาถึงที่เกิดเหตุ', 'เวลากลับถึงฐาน'))
        rt = minutes(td, ts) if td is not None and ts is not None else None
        chk('t_zero', rt is not None, rt == 0)
        chk('t_120', rt is not None, rt is not None and rt > 120)
        chk('t_same', tp is not None and ts is not None, tp == ts)
        chk('t_backward', sum(t is not None for t in (td, tp, ts, tb)) >= 2,
            backward(td, tp) or backward(tp, ts) or backward(ts, tb) or (tp is None and backward(td, ts)))
        age = num(r['age'])
        chk('age110', age is not None, age is not None and age > 110)
        if a.cases_xlsx and (miss or errs):
            rows_out.append({'เลขปฏิบัติการ': r['id'], 'วัน-เวลารับแจ้ง': r['dtp'], 'หน่วย': u, 'รถ': clean(r['รถที่ออกปฏิบัติการ']),
                             'โซน': z or '', 'เขต': d, 'แขวง': clean(r['tambon']), 'ผลการปฏิบัติงาน': clean(r['outcome']),
                             'ช่องที่ไม่บันทึก': ', '.join(miss), 'data error': ', '.join(errs)})

    for r in fd_all.to_dict('records'):
        z = int(r['zone'])
        d = clean(r['amphoe']).removeprefix('เขต') if z else 'ไม่ระบุพื้นที่'
        u, lv = clean(r['unit']), r['lvl']
        levels[(u, z, d, lv)] += 1
        errors[(u, z, d, 'level', 'base')] += 1
        if lv != 'Basic' and not (u == ALS_OK and lv == 'Advance'):
            errors[(u, z, d, 'level', 'n')] += 1

    def pivot(counter, keys, measures):
        acc = {}
        for k, n in counter.items():
            row = acc.setdefault(k[:-1], dict(zip(keys, k[:-1]), **dict.fromkeys(measures, 0)))
            row[k[-1]] += int(n)
        return sorted(acc.values(), key=lambda x: tuple(str(x[k]) for k in keys))

    def dump(name, obj):
        (out / name).write_text(json.dumps(obj, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')

    dump('fields.json', pivot(fields, ['unit', 'zone', 'district', 'field'], ['req', 'filled']))
    dump('errors.json', pivot(errors, ['unit', 'zone', 'district', 'err'], ['n', 'base']))
    dump('levels.json', [{'unit': u, 'zone': z, 'district': d, 'level': lv, 'n': n} for (u, z, d, lv), n in sorted(levels.items())])
    dump('meta.json', [{'kind': 'step', 'key': s['kind'], 'label': s['step'], 'group': '', 'scope': '', 'n': s['n']} for s in steps]
         + [{'kind': 'field', 'key': k, 'label': lb, 'group': g, 'scope': sc, 'n': 0} for k, _, lb, g, sc in FIELDS]
         + [{'kind': 'error', 'key': k, 'label': lb, 'group': g, 'scope': '', 'n': 0} for k, lb, g in ERRORS])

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
        pd.DataFrame(rows_out).to_excel(a.cases_xlsx, index=False)
        print('wrote', a.cases_xlsx, len(rows_out), 'rows')
    for f in sorted(out.glob('*.json')):
        print(f'  {f.name}: {f.stat().st_size / 1024:,.0f} KB')


ERRORS_LABEL = [(k, lb) for k, lb, _ in ERRORS]

if __name__ == '__main__':
    main()
