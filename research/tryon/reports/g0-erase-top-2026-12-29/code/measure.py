"""python measure.py <결과 폴더>  아래 끝·밑단·하의 비율·시간을 표로. 1cm = 몸통 길이/50 으로 어림"""
import json,sys,csv,glob,numpy as np
from PIL import Image
from hem import HEM,NOTE
d=sys.argv[1]; R=json.load(open(d+'/run.json',encoding='utf8')); W=[]
for n,r in R.items():
    if r is None: W.append(dict(id=n,note=NOTE[n])); continue
    m=np.asarray(Image.open(f'{d}/{n}.png'))>127; p=np.asarray(Image.open(f'{d}/{n}_person.png'))>127; h=np.asarray(Image.open(f'{d}/{n}_hands.png'))>127; H=m.shape[0]; cm=r['tl']/50; end=int(np.flatnonzero(m.any(1)).max())+1
    hy=HEM[n]; low=(p&~h); low[:int(H*(hy if hy else 100)/100)]=False
    W.append(dict(id=n,note=NOTE[n],hem_pct=hy,end_pct=round(100*end/H,1),end_minus_hem_cm=None if hy is None else round((end-H*hy/100)/cm,1),end_below_hip_cm=round((end-r['hip'])/cm,1),hem_below_hip_cm=None if hy is None else round((H*hy/100-r['hip'])/cm,1),frame_cut=end>=H-1,step='긴' if r['long'] else '기본',bottom_erased=None if low.sum()==0 else round(float((low&m).sum()/low.sum()),2),mask_share=round(float(m.mean()),2),hands='/'.join(r['hand_src']),sec=round(r['sec'],1)))
ks=max(W,key=len).keys()
with open(d+'/table.csv','w',newline='',encoding='utf-8-sig') as f: w=csv.DictWriter(f,ks); w.writeheader(); w.writerows(W)
for x in W: print(*x.values(),sep=' | ')
q=[x for x in W if x.get('hem_pct') and not x['frame_cut']]; a=np.array([[x['hem_below_hip_cm'],x['end_below_hip_cm']] for x in q]); print('밑단이 보이고 아래 끝이 사진 안인',len(q),'장: 골반 아래 cm 상관',round(float(np.corrcoef(a.T)[0,1]),2)); print('평균 시간',np.mean([x['sec'] for x in W if 'sec' in x]).round(1))
