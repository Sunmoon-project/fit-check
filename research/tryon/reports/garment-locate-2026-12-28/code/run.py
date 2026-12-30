"""python run.py P|T [출력 이름]  자동으로 찾아 mask/ 에 저장하고 정답과 비교해 csv 로 쓴다. LOC_MODELS=모델 폴더"""
import sys,os,csv,json,time
import numpy as np,psutil
from PIL import Image
import gt,locate,score_locate as sc
from photos import L
O=gt.O; pre=sys.argv[1]; out=sys.argv[2] if len(sys.argv)>2 else {'P':'practice','T':'test'}[pre]; os.makedirs(f'{O}/mask-{out}',exist_ok=True)
t=time.time(); X=locate.Locator(); print('모델 불러오기 %.1f초'%(time.time()-t)); rows=[]; pts={}
for l in L:
    k=l[0]
    if k[0]!=pre: continue
    im=Image.open(gt.path(k)).convert('RGB'); t=time.time(); r=X(im); dt=time.time()-t; g=gt.load(k); o=sc.score(g,r)
    W,H=g['size']; m=np.zeros((H,W),'uint8')
    if r:
        m[r['body']]=1; m[r['sl']]=2; m[r['sr']]=3; pts[k]=r['pts']|dict(J=r['J'])
    Image.fromarray(m*80).save(f'{O}/mask-{out}/{k}.png')
    rows.append(dict(id=k,group=l[2],cloth=l[3],sleeve=l[4],bg=l[5],found=bool(r),scale=g['how'],px_per_cm=round(g['px_cm'],2),sec=round(dt,2),**{a:(round(b,3) if isinstance(b,float) else b) for a,b in o.items()}))
    print(k,l[2],'밑단 %.2f(가운데 %.2f) 몸판 %.3f 소매 %s/%s 전체 %.3f 살 [%s] %s %.1f초'%(o['hem_cm'],o['hem_med'],o['iou_body'],o['iou_sl'] and round(o['iou_sl'],2),o['iou_sr'] and round(o['iou_sr'],2),o['iou_all'],o['skin'],'합격' if o['ok'] else '-',dt),flush=True)
ks=[]
for r in rows: ks+=[c for c in r if c not in ks]
with open(f'{O}/{out}.csv','w',newline='',encoding='utf-8-sig') as f: w=csv.DictWriter(f,ks); w.writeheader(); w.writerows(rows)
json.dump(pts,open(f'{O}/points-{out}.json','w'))
for G in sorted({r['group'] for r in rows}):
    q=[r for r in rows if r['group']==G]; sl=[r[c] for r in q for c in ('iou_sl','iou_sr') if r[c] is not None]; M=lambda c:np.mean([r[c] for r in q])
    print(f'== {G} {len(q)}장 | ① 밑단 평균 {M("hem_cm"):.2f}cm, 2cm 넘음 {sum(r["hem_cm"]>2 for r in q)}장 | ② 몸판 {M("iou_body"):.3f} 소매 {np.mean(sl):.3f} | ③ 얼굴·손 {sum(bool(r["skin"]) for r in q)}장 | ④ {sum(r["ok"] for r in q)}/{len(q)}')
print('한 장 평균 %.1f초, 최대 메모리 %dMB'%(np.mean([r['sec'] for r in rows]),psutil.Process().memory_info().peak_wset>>20))
