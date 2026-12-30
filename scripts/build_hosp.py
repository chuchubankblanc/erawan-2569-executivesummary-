"""สร้างข้อมูลสรุป "การนำส่งโรงพยาบาล ปีงบประมาณ 2569" รายโรงพยาบาลปลายทาง

ใช้:  python scripts/build_hosp.py <โฟลเดอร์ไฟล์รายเดือน .xlsx> [--out hosp/data]

ไฟล์รายเดือน (ต.ค. 68 – ก.ย. 69) แต่ละไฟล์มี 2 แท็บ
  แท็บที่ 2 "Sheet2 / มีข้อมูลการนำส่ง" = ข้อมูลหลัก (นับเคส รพ. เดือน รหัสอาการ สี หน่วย เขต)
  แท็บที่ 1 "Sheet1"                     = ใช้เติม อายุ (ถ้าแท็บ 2 ว่าง) เพศ และ CPR ด้วยเลขปฏิบัติการ
ชื่อ รพ. ในแท็บ 2 รวมชื่อด้วย config/hospital_map.csv และแบ่งประเภทด้วย config/hospital_types.csv
ห้าม commit ไฟล์ดิบขึ้น repo · ผลลัพธ์เป็นตัวเลขรวมเท่านั้น ไม่มีเลขปฏิบัติการ ไม่มีที่อยู่
"""
import argparse
import csv
import json
import sys
from collections import Counter, defaultdict
from pathlib import Path

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_data import CPR, ERAWAN, FY_END, FY_START, age_group, clean  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
TYPES = ['รัฐ ในสำนักการแพทย์', 'รัฐ นอกสำนักการแพทย์', 'เอกชน', 'นอก กทม.']
LEVEL = {'BLS': 'BLS', 'ALS': 'ALS', 'ML': 'ML', 'CLS': 'อื่นๆ', 'FR': 'อื่นๆ', 'ERB': 'อื่นๆ'}
S1 = {0: 'id', 16: 'age', 17: 'sex', 18: 'cpr'}


def group_of(u):
    if ERAWAN in u:
        return 'ศูนย์เอราวัณ'
    if 'โรงพยาบาล' in u or 'คณะแพทย' in u or 'วชิรพยาบาล' in u:
        return 'โรงพยาบาล'
    return 'มูลนิธิ / กู้ชีพ'


def most_filled(df, key):
    return df.assign(_f=df.notna().sum(axis=1)).sort_values('_f', ascending=False).drop_duplicates(key).drop(columns='_f')


def load(folder):
    s2, s1 = [], []
    files = sorted(Path(folder).glob('*.xlsx'))
    if len(files) != 12:
        print(f'คำเตือน: พบ {len(files)} ไฟล์ (ควรมี 12 เดือน)')
    for f in files:
        tabs = list(pd.read_excel(f, sheet_name=None, header=None, dtype=str).values())
        a, b = tabs[0], tabs[1]
        if str(a.iat[0, 0]).startswith('เลข'):
            a = a.iloc[1:]
        b.columns = [str(c).strip() for c in b.iloc[0]]
        s2.append(b.iloc[1:])
        s1.append(a[list(S1)].rename(columns=S1))
    return pd.concat(s2, ignore_index=True), pd.concat(s1, ignore_index=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('folder')
    ap.add_argument('--out', default=str(ROOT / 'hosp' / 'data'))
    a = ap.parse_args()
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)

    hmap = {r['sheet2_name']: r['hosp'] for r in csv.DictReader(open(ROOT / 'config' / 'hospital_map.csv', encoding='utf-8'))}
    htype = {r['hosp']: r for r in csv.DictReader(open(ROOT / 'config' / 'hospital_types.csv', encoding='utf-8'))}
    cpath = ROOT / 'config' / 'hospital_coords.csv'   # พิกัด รพ. จากไฟล์ที่ศูนย์เอราวัณให้มา (ใช้เทียบ รพ. ในรัศมี)
    coords = {r['hosp']: (float(r['lat']), float(r['lon'])) for r in csv.DictReader(open(cpath, encoding='utf-8'))} if cpath.exists() else {}

    df, s1 = load(a.folder)
    steps = [('แถวในแท็บข้อมูลหลัก (Sheet2) 12 เดือน', len(df))]
    df['dtp'] = pd.to_datetime(df['วัน-เวลา รับแจ้งเหตุ'], errors='coerce')
    df = df[(df.dtp >= pd.Timestamp(FY_START)) & (df.dtp < pd.Timestamp(FY_END) + pd.Timedelta(days=1))]
    steps.append(('อยู่ในปีงบประมาณ 2569 (1 ต.ค. 68 – 30 ก.ย. 69)', len(df)))
    df = most_filled(df, 'เลขปฏิบัติการ')
    steps.append(('ไม่นับเลขปฏิบัติการซ้ำ (1 เลข = 1 เคส)', len(df)))
    raw_h = df['นำส่งห้องฉุกเฉินโรงพยาบาล'].map(clean)
    df = df[~raw_h.isin(['', '0', '-'])].copy()
    steps.append(('มีชื่อโรงพยาบาลที่นำส่ง', len(df)))
    df['hosp'] = df['นำส่งห้องฉุกเฉินโรงพยาบาล'].map(lambda s: hmap.get(clean(s)))
    unknown = Counter(clean(s) for s, h in zip(df['นำส่งห้องฉุกเฉินโรงพยาบาล'], df.hosp) if h is None)
    if unknown:
        print('ชื่อ รพ. ที่ยังไม่อยู่ใน config/hospital_map.csv:', unknown.most_common(20))
    df = df[df.hosp.fillna('') != '']
    steps.append(('ชื่อเป็นโรงพยาบาลจริง (ตัดชื่อหน่วยกู้ชีพ/ชื่อที่จับคู่ไม่ได้)', len(df)))

    s1 = most_filled(s1, 'id').set_index('id')
    df = df.join(s1, on='เลขปฏิบัติการ', rsuffix='_s1')
    linked = int(df['sex'].notna().sum())

    # แยก 2 ชุด: เคสที่ทำ CPR/AED (แถบ "เคส CPR") และเคสอื่นทั้งหมด (หน้าหลัก ไม่รวมเหตุ CPR)
    H = defaultdict(lambda: defaultdict(Counter))
    HC = defaultdict(lambda: defaultdict(Counter))
    TOT = defaultdict(Counter)
    rows = df.to_dict('records')
    for r in rows:
        h = r['hosp']
        u = clean(r['หน่วยที่ออกปฏิบัติการ']) or 'ไม่ระบุหน่วย'
        lv = LEVEL.get(clean(r['จัดหน่วยบริการระดับ']), 'ไม่ระบุ')
        color = clean(r['รหัสอาการ(สี)']) or 'ไม่ระบุ'
        code = clean(r['รหัสอาการ(รหัส)'])
        code = code if code.isdigit() and 1 <= int(code) <= 26 else 'ไม่ระบุ'
        age = age_group(r['อายุ']) if age_group(r['อายุ']) != 'ไม่ระบุ' else age_group(r.get('age'))
        sex = clean(r.get('sex'))
        sex = sex if sex in ('ชาย', 'หญิง') else 'ไม่ระบุ'
        cpr = CPR.get(clean(r.get('cpr')), 'ไม่มีข้อมูล')
        prov = clean(r['จังหวัด'])
        dist = clean(r['อำเภอ']) if prov == 'กรุงเทพมหานคร' else ('นอก กทม.' if prov else 'ไม่ระบุ')
        dims = {'month': r['dtp'].strftime('%Y-%m'), 'lvl': lv, 'color': color, 'code': code, 'cc': f'{code}|{color}',
                'age': age, 'sex': sex, 'cprd': cpr, 'org': group_of(u), 'unit': u.replace('ศูนย์บริการการแพทย์ฉุกเฉินกรุงเทพมหานคร (ศูนย์เอราวัณ)', 'ศูนย์เอราวัณ'),
                'dist': dist}
        bucket = HC if cpr in ('CPR', 'AED/DF') else H
        for k, v in dims.items():
            bucket[h][k][v] += 1
            TOT[k][v] += 1

    def records(B):
      recs = []
      for h, d in B.items():
        n = sum(d['lvl'].values())
        t = htype.get(h, {})
        recs.append({
            'hosp': h, 'type': t.get('type', 'ไม่ระบุ'), 'n': n,
            'red': d['color']['แดง'], 'als': d['lvl']['ALS'], 'cpr': d['cprd']['CPR'] + d['cprd']['AED/DF'],
            'erawan': d['org']['ศูนย์เอราวัณ'],
            **{k: dict(v.most_common(40 if k == 'unit' else None)) for k, v in d.items()},
            'units_total': len(d['unit']),
            **({'lat': coords[h][0], 'lon': coords[h][1]} if h in coords else {}),
        })
      recs.sort(key=lambda r: -r['n'])
      return recs

    recs, crecs = records(H), records(HC)
    missing = sorted({r['hosp'] for r in recs if r['type'] == 'ไม่ระบุ'})
    if missing:
        print('รพ. ที่ยังไม่มีประเภทใน config/hospital_types.csv:', missing)
    meta = {'steps': [{'step': s, 'n': n} for s, n in steps], 'linked_s1': linked, 'types': TYPES,
            'total': {k: dict(v) for k, v in TOT.items()}, 'hospitals': len(recs), 'cpr_cases': sum(r['n'] for r in crecs),
            'codes': {r['code']: r['name'] for r in csv.DictReader(open(ROOT / 'config' / 'symptom_codes.csv', encoding='utf-8'))}}
    for name, obj in (('hosp', recs), ('cpr', crecs), ('meta', meta)):
        (out / f'{name}.json').write_text(json.dumps(obj, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    geo = ROOT / 'docs' / 'data' / 'geo.json'
    (out / 'geo.json').write_text(geo.read_text(encoding='utf-8'), encoding='utf-8')
    for s, n in steps:
        print(f'{n:>8,}  {s}')
    print(f'{linked:>8,}  เคสที่เติมเพศ/CPR จาก Sheet1 ได้')
    print('โรงพยาบาล', len(recs), '· ประเภท', Counter(r['type'] for r in recs))
    print('wrote', out)


if __name__ == '__main__':
    main()
