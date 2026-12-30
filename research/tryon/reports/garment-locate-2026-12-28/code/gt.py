"""손으로 찍은 정답. 좌표는 확대 그림(왼쪽 위=box, 배율 z)의 픽셀이라 원본 좌표로 바꿔 쓴다. sl=사람의 오른팔 소매(정면이면 그림 왼쪽), sr=왼팔 소매.
뒤에 적힌 것이 앞을 덮는다: 몸판 < 소매 < 가리는 것(occ, hands)."""
import json, os, sys
import numpy as np
from PIL import Image, ImageDraw
O=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
G={}
exec(open(O+'/code/gt_test.py',encoding='utf-8').read()); 
if os.path.exists(O+'/code/gt_prac.py'): exec(open(O+'/code/gt_prac.py',encoding='utf-8').read())
def path(k): return next(p for p in (f'{O}/img/{k}.jpg',f'{O}/img/{k}.png') if os.path.exists(p))
def load(k):
    g=G[k]; (x0,y0),z=g['box'],g['z']; W,H=Image.open(path(k)).size; t=lambda P:[(x0+x/z,y0+y/z) for x,y in P]
    def m(Ps):
        im=Image.new('L',(W,H)); d=ImageDraw.Draw(im)
        for P in Ps: d.polygon(t(P),fill=1)
        return np.asarray(im)>0
    occ=m(g.get('occ',[])+g['hands']); sl=m([g['sl']] if g.get('sl') else [])&~occ; sr=m([g['sr']] if g.get('sr') else [])&~occ
    f=Image.new('L',(W,H)); cx,cy,rx,ry=g['face']; ImageDraw.Draw(f).ellipse((cx-rx,cy-ry,cx+rx,cy+ry),fill=1)
    body=m([g['body']])&~occ&~sl&~sr; a=[t(h) for h in g['hem']]
    if 'cm' in g: pc=1/g['cm']; how='알려진 축척'
    elif 'sh' in g: s=t(g['sh']); pc=float(np.hypot(s[0][0]-s[1][0],s[0][1]-s[1][1]))/(45 if g['sex']=='m' else 40); how='어깨너비'
    else: pc=(g['head'][1]-g['head'][0])/(23 if g['sex']=='m' else 22); how='머리 높이'
    return dict(body=body,sl=sl if g.get('sl') else None,sr=sr if g.get('sr') else None,hands=[m([h]) for h in g['hands']],face=np.asarray(f)>0,hem=a,cuffs={c:t(v) for c,v in g.get('cuffs',{}).items()},px_cm=pc,how=how,size=(W,H))
def overlay(k,out,h=900,box=None):
    g=load(k); a=np.asarray(Image.open(path(k)).convert('RGB'),float).copy()
    for m,c in ((g['body'],(255,0,0)),(g['sl'],(0,200,0)),(g['sr'],(0,90,255)),(g['face'],(255,255,0)),*[(q,(255,0,255)) for q in g['hands']]):
        if m is not None:
            e=m&~(np.roll(m,3,0)&np.roll(m,-3,0)&np.roll(m,3,1)&np.roll(m,-3,1)); a[m]=a[m]*.75+np.array(c)*.25; a[e]=c
    im=Image.fromarray(a.astype('uint8')); d=ImageDraw.Draw(im)
    for l in g['hem']: d.line(l,fill=(255,255,255),width=5); d.line(l,fill=(0,0,0),width=1)
    ys,xs=np.where(g['body']|(g['sl'] if g['sl'] is not None else False)|(g['sr'] if g['sr'] is not None else False)); p=int(3*g['px_cm'])
    im=im.crop((max(0,xs.min()-p),max(0,ys.min()-4*p),min(im.width,xs.max()+p),min(im.height,ys.max()+2*p))); im.thumbnail((h,h)); im.save(out); return g
