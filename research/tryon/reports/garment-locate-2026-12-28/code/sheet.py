"""한눈에 보는 그림: 원본 · 정답 · 자동(노랑=누른 점, 분홍=빼라고 누른 점). python sheet.py"""
import csv,json
import numpy as np
from PIL import Image,ImageDraw,ImageFont
import gt
from photos import L
from concurrent.futures import ThreadPoolExecutor
O=gt.O; F=ImageFont.truetype('C:/Windows/Fonts/malgun.ttf',17); C=np.array([(0,0,0),(255,40,40),(0,210,0),(40,110,255)],float)
S={r['id']:r for f in ('test','practice') for r in csv.DictReader(open(f'{O}/{f}.csv',encoding='utf-8-sig'))}; P={k:v for f in ('test','practice') for k,v in json.load(open(f'{O}/points-{f}.json')).items()}
def one(l):
    k=l[0]; g=gt.load(k); a=np.asarray(Image.open(gt.path(k)).convert('RGB'),float); G=np.zeros(a.shape[:2],int); G[g['body']]=1
    for s,v in (('sl',2),('sr',3)):
        if g[s] is not None: G[g[s]]=v
    M=np.asarray(Image.open(f"{O}/mask-{'test' if k[0]=='T' else 'practice'}/{k}.png"))//80; ys,xs=np.where((G>0)|(M>0)); u=int(g['px_cm']); b=(max(0,xs.min()-6*u),max(0,ys.min()-22*u),min(a.shape[1],xs.max()+6*u),min(a.shape[0],ys.max()+8*u)); T=[]
    for m in (None,G,M):
        q=a.copy()
        if m is not None: w=m>0; q[w]=q[w]*.5+C[m[w]]*.5
        im=Image.fromarray(q.astype('uint8')); d=ImageDraw.Draw(im); R=max(3,(b[2]-b[0])//70)
        if m is not None:
            for h in g['hem']: d.line(h,fill=(255,255,255),width=max(2,R//2))
        if m is M and k in P:
            for t,c in (('pos',(255,255,0)),('neg',(255,0,255))):
                for x,y in P[k][t]: d.ellipse((x-R,y-R,x+R,y+R),fill=c,outline=(0,0,0))
        im=im.crop(b); im.thumbnail((225,330)); T.append(im)
    W=Image.new('RGB',(690,385),(25,25,25)); r=S[k]; ok=r['ok']=='True'; f=lambda c:r[c] and '%.2f'%float(r[c]) or '없음'
    ImageDraw.Draw(W).text((6,3),f"{k} {l[2]} · {l[3]} · {l[4]}소매 · 배경 {l[5]}   {'합격' if ok else '불합격'}\n밑단 {f('hem_cm')}cm  몸판 {f('iou_body')}  소매 {f('iou_sl')}/{f('iou_sr')}",font=F,fill=(120,255,120) if ok else (255,150,150))
    for i,t in enumerate(T): W.paste(t,(5+i*228,52))
    return W
with ThreadPoolExecutor(3) as e: A=list(e.map(one,sorted(L,key=lambda l:(l[0][0]=='P',l[0]))))
W=Image.new('RGB',(3*695,8*390+30)); ImageDraw.Draw(W).text((8,4),'칸마다 왼쪽부터 원본 · 정답 · 자동 결과 (빨강 몸판, 초록·파랑 소매, 흰 선 정답 밑단, 노랑 누른 점, 분홍 빼라고 누른 점). T=시험 16장, P=연습 8장',font=F,fill='white')
for i,q in enumerate(A): W.paste(q,(i%3*695,30+i//3*390))
W.save(f'{O}/all.jpg',quality=90)
