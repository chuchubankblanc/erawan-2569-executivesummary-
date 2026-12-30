"""ประกอบหน้า dashboard จาก src/

  python scripts/build_site.py [--page bls]                 -> docs/index.html หรือ docs/bls/index.html (GitHub Pages)
  python scripts/build_site.py [--page bls] --artifact F B L -> build/artifact_index.html หรือ build/bls_artifact_index.html
     F/R/B/L = URL ของฟอนต์ Regular, Bold และโลโก้ที่อัปโหลดไว้ใน artifact (/_blob/...)
"""
import argparse
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'src'


def fill(text, **kw):
    for k, v in kw.items():
        text = text.replace('{{' + k + '}}', v)
    return text


PAGES = {
    'main': {'src': ('style.css', 'body.html', 'app.js'), 'out': 'docs/index.html', 'assets': 'assets/',
             'title': 'Executive Summary ศูนย์เอราวัณ 2569', 'artifact': 'build/artifact_index.html',
             'ids': ['cases', 'traits', 'units', 'zones', 'screening', 'unitstats', 'hospstats', 'codes', 'unitmap', 'colormap', 'geo']},
    'bls': {'src': (('style.css', 'bls_style.css'), 'bls_body.html', 'bls_app.js'), 'out': 'docs/bls/index.html', 'assets': '../assets/',
            'title': 'สรุปการบันทึกข้อมูลมูลนิธิ 2569', 'artifact': 'build/bls_artifact_index.html',
            'ids': ['fields', 'errors', 'levels', 'meta', 'geo', 'keying', 'examples']},
    'hosp': {'src': (('style.css', 'hosp_style.css'), 'hosp_body.html', 'hosp_app.js'), 'out': 'hosp/index.html', 'assets': 'assets/',
             'title': 'การนำส่งโรงพยาบาล ปีงบประมาณ 2569', 'artifact': 'build/hosp_artifact_index.html',
             'ids': ['hosp', 'cpr', 'meta', 'geo']},
}


def read(names):
    names = names if isinstance(names, tuple) else (names,)
    return '\n'.join((SRC / n).read_text(encoding='utf-8') for n in names)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--page', choices=sorted(PAGES), default='main')
    ap.add_argument('--artifact', nargs=3, metavar=('FONT_REG', 'FONT_BOLD', 'LOGO'))
    a = ap.parse_args()
    pg = PAGES[a.page]
    css, body, js = (read(n) for n in pg['src'])
    if a.artifact:
        reg, bold, logo = a.artifact
        out = ROOT / pg['artifact']
        out.parent.mkdir(exist_ok=True)
        page = '<style>\n' + css + '</style>\n\n' + body + '\n<script>\n' + js + '</script>\n'
        out.write_text(fill(page, FONT_REG=reg, FONT_BOLD=bold, LOGO=logo), encoding='utf-8')
    else:
        out = ROOT / pg['out']
        out.parent.mkdir(parents=True, exist_ok=True)
        css = fill(css, FONT_REG=pg['assets'] + 'SaoChingcha-Regular.otf', FONT_BOLD=pg['assets'] + 'SaoChingcha-Bold.otf')
        body = fill(body, LOGO=pg['assets'] + 'erawan-logo.png')
        tpl = (SRC / 'standalone.html').read_text(encoding='utf-8')
        out.write_text(fill(tpl, CSS=css, BODY=body, JS=js, TITLE=pg['title'], ASSETS=pg['assets'],
                            IDS=json.dumps(pg['ids'], ensure_ascii=False)), encoding='utf-8')
    print('wrote', out, f'{out.stat().st_size / 1024:,.0f} KB')


if __name__ == '__main__':
    main()
