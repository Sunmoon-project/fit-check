"""손으로 찍은 옷 자리. 원본 사진 픽셀 좌표.
L,R = 몸판 좌우 옆선(위→아래, 소매·손 뒤에 가려진 곳은 이어서 그림), hem = 밑단(왼→오른), front = 옷 앞에 있는 것(소매 s, 맨팔 a, 손 h, 가방·시계 o).
sh = 양 어깨 끝, 축척은 pc(px/cm)."""
import os
import numpy as np
from PIL import Image, ImageDraw
O=os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))),'warp-real-2026-12-29'); G={}; S=dict
for f in ('old_gt_test.py','old_gt_prac.py'): os.path.exists(f'{O}/gt/{f}') and exec(open(f'{O}/gt/{f}',encoding='utf-8').read())
OLD=G; A={}
def C(ox,oy,z,pan=0): return lambda P:[(ox+(x-pan)/z,oy+y/z) for x,y in P]
def old(k,*names):
    q=OLD[k]; t=lambda P:[(q['box'][0]+x/q['z'],q['box'][1]+y/q['z']) for x,y in P]; r=[]
    for n in names:
        if n in('sl','sr'): q.get(n) and r.append(('s',t(q[n])))
        elif n=='hands': r+=[('h',t(p)) for p in q['hands']]
        elif n=='occ': r+=[('o',t(p)) for p in q.get('occ',[])]
    return r
W3=lambda a,b,cm:float(np.hypot(a[0]-b[0],a[1]-b[1]))/cm
def add(k,grp,desc,src,L,R,hem,front,sh=None,sex='m',pc=None,top=None,face=None,how='어깨너비'):
    if pc is None: pc=W3(*sh,45 if sex=='m' else 40)
    A[k]=dict(grp=grp,desc=desc,src=src,L=L,R=R,hem=hem,front=front,pc=pc,top=top if top else (sh[0][1]+sh[1][1])/2,face=face or OLD[k]['face'],how=how)
# 실제 사진의 주소와 자리는 저장소에 없다. 아래는 입력 형식을 보여 주는 가짜 예다(지어낸 네모)
add('T00','정면','가짜 예','https://example.com/photo',[(200,300),(200,900)],[(600,300),(600,900)],[(200,900),(600,900)],[('s',[(140,320),(200,300),(200,600),(140,600)]),('h',[(140,600),(190,600),(190,660),(140,660)])],[(200,300),(600,300)],face=(400,150,50,70))
# ---- 2026-12-29 edge-repaint: 정면 9장의 손만 새 자리로 바꾼다. 나머지 자리는 이전과 같다
from hands import HANDS
OLDHANDS={k:[p for t,p in A[k]['front'] if t=='h'] for k in HANDS}
for k,q in HANDS.items(): A[k]['front']=[(t,p) for t,p in A[k]['front'] if t!='h']+[('h',p) for p in q['h']]
TUCK={}   # 바지에 넣어 입음: 만들지 않음
FRONT=[k for k in A if A[k]['grp']=='정면']; COVER=[k for k in A if A[k]['grp']=='가림']; SLANT=[k for k in A if A[k]['grp']=='비스듬']; PRAC=[k for k in A if A[k]['grp']=='연습']; TEST=FRONT+COVER+SLANT
def path(k): return next(p for p in (f'{O}/img/{k}.jpg',f'{O}/img/{k}.png') if os.path.exists(p))
def mask(size,polys):
    im=Image.new('L',size); d=ImageDraw.Draw(im)
    for p in polys: d.polygon(p,fill=1)
    return np.asarray(im)>0
def handmask(k,size): return mask(size,HANDS[k]['h'])&~mask(size,HANDS[k].get('hole',[]))
def load(k):
    """변형 코드가 받는 것 전부: 사진, 옷 자리(옆선·밑단), 앞에 있는 것, 얼굴, 축척(px/cm), 어깨 높이"""
    a=A[k]; im=Image.open(path(k)).convert('RGB'); f=Image.new('L',im.size); x,y,rx,ry=a['face']; ImageDraw.Draw(f).ellipse((x-rx,y-ry,x+rx,y+ry),fill=1)
    hm=handmask(k,im.size) if k in HANDS else mask(im.size,[p for t,p in a['front'] if t=='h']); return dict(img=np.asarray(im),L=a['L'],R=a['R'],hem=a['hem'],front=mask(im.size,[p for t,p in a['front'] if t!='h'])|hm,hands=hm,face=np.asarray(f)>0,pc=a['pc'],top=a['top'])
