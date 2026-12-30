"""python lines.py <결과 폴더...>  골반 아래로 사진에 보이는 몸(손 제외) 중 지운 몫: 두 단계(C) 와 모두 긴 선(L)"""
import json,sys,numpy as np
from PIL import Image
A=[]
for d in sys.argv[1:]:
    for n,r in json.load(open(d+'/run.json')).items():
        g=lambda k:np.asarray(Image.open(f'{d}/{n}_{k}.png'))>127
        p,h=g('person'),g('hands'); H=p.shape[0]; low=p&~h; low[:int(max(0,r['hip']))]=False; cm=r['tl']/50
        if low.sum()<200: A.append((n,r['long'],None,None,None)); continue
        A.append((n,r['long'],(low&g('C')).sum()/low.sum(),(low&g('L')).sum()/low.sum(),(H-r['hip'])/cm))
for a in A: print(a[0],'긴' if a[1] else '기본',*(['-']*3 if a[2] is None else [f'{a[2]:.0%}',f'{a[3]:.0%}',f'골반 아래 {a[4]:.0f}cm 보임']))
B=[a for a in A if a[2] is not None]; F=[a for a in B if a[4]>=57.5]
print(len(B),'평균 C %.0f%% L %.0f%%'%(100*np.mean([a[2] for a in B]),100*np.mean([a[3] for a in B])),'| 골반 아래 57cm 넘게 보이는',len(F),'장 C %.0f%% L %.0f%%'%(100*np.mean([a[2] for a in F]),100*np.mean([a[3] for a in F])),'| 긴 선 고름',sum(a[1] for a in A))
