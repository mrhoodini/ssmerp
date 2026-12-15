# Ekstrak SSM REKAP VOLUME 2026.xlsx -> src/seed/rekap_volume.json  (python -I src/scripts/extractRekapVolume.py <xlsx> <out.json>)
import sys, json, re, datetime, openpyxl
from openpyxl.utils import get_column_letter as L
wb = openpyxl.load_workbook(sys.argv[1], data_only=True)
SHEETS = ['JANUARI','FEBRUARI','MARET','APRIL','MEI','JUNI','JULI','AGUSTUS','SEPTEMBER','OKTOBER','NOVEMBER','DESEMBER']
def n(v):
    return float(v) if isinstance(v,(int,float)) and not isinstance(v,bool) else 0.0
out = []
for name in SHEETS:
    ws = wb[name]
    hdr = None
    for r in range(1, 15):
        if any(isinstance(c.value, str) and c.value.strip().lower() == 'no induk' for c in ws[r]): hdr = r; break
    cols = {}; bands = []
    for c in ws[hdr]:
        v = c.value
        if not isinstance(v, str): continue
        t = v.strip().lower()
        if t == 'tgl': cols['tgl'] = c.column
        elif t == 'no induk': cols['no'] = c.column
        elif t == 'no pol': cols['pol'] = c.column
        elif t == 'no nota': cols['nota'] = c.column
        elif t == 'supplier': cols['sup'] = c.column
        elif t == 'alamat': cols['alamat'] = c.column
        elif t == 'grouping': cols['grp'] = c.column
        elif t.startswith('diameter'): bands.append((v.strip().replace('Diameter ','').strip(), c.column))
        elif t == 'total': cols['tot'] = c.column
        elif t.startswith('pph'): cols['pph'] = c.column
        elif t == 'payment': cols['pay'] = c.column
    cnt = 0
    for r in range(hdr + 2, ws.max_row + 1):
        tgl = ws.cell(r, cols['tgl']).value; no = ws.cell(r, cols['no']).value
        if not isinstance(tgl, datetime.datetime) or no in (None, ''): continue
        g = lambda k: ws.cell(r, cols[k]).value if k in cols else None
        rin = {}
        for lab, c0 in bands:
            btg, qty, pr = n(ws.cell(r, c0).value), n(ws.cell(r, c0 + 1).value), n(ws.cell(r, c0 + 2).value)
            if btg or qty: rin[lab] = [round(btg), round(qty, 3), round(pr)]
        pay = None
        if 'pay' in cols:
            pd, pt = ws.cell(r, cols['pay']).value, n(ws.cell(r, cols['pay'] + 3).value)
            if isinstance(pd, datetime.datetime) or pt: pay = [pd.strftime('%Y-%m-%d') if isinstance(pd, datetime.datetime) else None, pt]
        s = lambda v: (str(v).strip() if v not in (None, '') else None)
        out.append({'sheet': name, 'row': r, 'tgl': tgl.strftime('%Y-%m-%d'), 'no': str(int(no)) if isinstance(no, (int, float)) else str(no).strip().upper(),
                    'pol': s(g('pol')), 'nota': s(g('nota')) if not isinstance(g('nota'), (int, float)) else str(int(g('nota'))),
                    'sup': s(g('sup')), 'alamat': s(g('alamat')), 'grp': s(g('grp')), 'rin': rin, 'pay': pay,
                    'btg': round(n(ws.cell(r, cols['tot']).value)), 'qty': round(n(ws.cell(r, cols['tot'] + 1).value), 3)})
        cnt += 1
    print(name, cnt, [b[0] for b in bands])
json.dump({'sumber': 'SSM REKAP VOLUME 2026.xlsx', 'rows': out}, open(sys.argv[2], 'w'), ensure_ascii=False)
print(len(out))
