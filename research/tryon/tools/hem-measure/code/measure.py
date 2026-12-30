"""밑단 재기 도구. 그림과 축척만 받는다.
python measure.py 결과.csv 그림:축척 ...            (아무 그림)
python measure.py 결과.csv --list t [i n]            (목록의 판정용 t / 연습용 p, n 개로 나눈 i 번째 몫)"""
import sys, os, json, csv, time, pickle
from cands import *
from decide import decide
O=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); R=os.path.dirname(O)
if __name__=='__main__':
    out=sys.argv[1]
    if sys.argv[2]=='--list':
        J=[(a['id'],f"{R}/{a['file']}",a['cm_per_px']) for a in json.load(open(f'{O}/lists.json',encoding='utf-8')) if a['id'][1]==sys.argv[3]]
        if len(sys.argv)>4: J=J[int(sys.argv[4])::int(sys.argv[5])]
    else: J=[(p.rsplit(':',1)[0],)*2+(float(p.rsplit(':',1)[1]),) for p in sys.argv[2:]]
    c=Cands(); rows=[]; md=os.environ.get('HEM_MASKS')
    if md: os.makedirs(md,exist_ok=True)
    for k,p,cm in J:
        t=time.time(); r=c(Image.open(p)); y,why,raw=decide(r,cm); rows.append(dict(id=k,hem_y=''if y is None else round(y,2),hem_cm='모름' if y is None else round(y*cm,2),why=why,cands=json.dumps(raw),sec=round(time.time()-t,1))); print(*rows[-1].values(),flush=True)
        if md and r: pickle.dump(dict(m=r['M'].get('S'),a=r['a'],k=r['k'],o=r['o']),open(f'{md}/{k}.pkl','wb'))
    with open(out,'w',newline='',encoding='utf-8-sig') as f: w=csv.DictWriter(f,rows[0].keys()); w.writeheader(); w.writerows(rows)
