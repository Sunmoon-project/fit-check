"""다시 그릴 자리를 코드로 정한다. 사진별 값은 없다. 입력: 옷 자리(annot), 새 손 자리(hands), 축척, cm.
2차에서 바꾼 규칙(생성 전 1번, 모든 사진 같음): 앞에 있는 것 전부의 외곽선 ±1.5cm, 줄일 때 옛 밑단 아래 0.9 -> BELOW cm.
모델 입력은 blank.py 가 만든다. python region.py -> ../region/*.png(자리), ../region_overlay.jpg"""
import os, sys, json
import numpy as np, cv2
from PIL import Image, ImageDraw
from annot import *
from hands import CUT
import warp_any
N=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); W=1.5; CMS=(-3,3); AREA=1024*1024; BELOW=2.0
def geom(k,cm):
    """늘인 뒤의 옆선과 밑단(warp_any.warp 의 edge 와 같은 식). 전체 사진 좌표"""
    d=load(k); P=warp_any.cached(k,d); l,r,pc,y0,yb,hc=(P[q] for q in('l','r','pc','y0','yb','hc')); h=len(l); Y=np.arange(h,dtype=float); D=cm*pc; yb=max(yb,y0+6*pc)
    def edge(e,sg):
        eb=np.interp(yb,Y,e); q=np.interp(Y-D,Y,e)
        if D>0:
            i=(Y>yb-6*pc)&(Y<=yb); a=np.polyfit(Y[i],e[i],1)[0] if i.sum()>3 else 0; a=sg*np.clip(sg*a,0,.25)
            return np.where(Y<=yb,e,np.where(Y<yb+D,eb+a*(Y-yb),q+a*D))
        return np.where(Y<=yb+D,e,q+np.interp(yb+D,Y,e)-eb)
    return d,P,dict(l0=l,r0=r,l1=edge(l,-1),r1=edge(r,1),h0=hc,h1=hc+D,yc=P['yc'],D=D,y0=y0,pc=pc,ox=P['bx'][0],oy=P['bx'][1],h=h,w=P['A'].shape[1])
def seg(im,pts):
    q=np.round(np.array(pts)*8).astype(np.int32); cv2.polylines(im,[q.reshape(-1,1,2)],False,1,1,cv2.LINE_8,3)
def outline(k,shape):
    s=np.zeros(shape,np.uint8); pc=A[k]['pc']
    for t,p in A[k]['front']:
        if t=='h': continue   # 2차: 소매뿐 아니라 맨팔·소지품까지, 옷 앞에 있는 것 전부의 외곽선
        for a,b in zip(p,p[1:]+p[:1]):
            if (abs(a[0]-b[0])<1e-6 or abs(a[1]-b[1])<1e-6) and np.hypot(a[0]-b[0],a[1]-b[1])>2*pc: continue   # 자리를 찍을 때 잘라 적은 선
            seg(s,[a,b])
    h=np.zeros(shape,np.uint8)
    for p in HANDS[k]['h']+HANDS[k].get('hole',[]):
        for a,b in zip(p,p[1:]+p[:1]):
            if (a,b) in CUT.get(k,[]) or (b,a) in CUT.get(k,[]): continue
            seg(h,[a,b])
    return s>0,h>0
def garment(g,shape,front):
    """늘인 뒤 옷이 있는 자리(앞에 있는 것 제외)"""
    m=np.zeros(shape,bool); Y,X=np.mgrid[0:g['h'],0:g['w']]; q=(X>g['l1'][:,None])&(X<g['r1'][:,None])&(Y<g['h1'][None]); m[g['oy']:g['oy']+g['h'],g['ox']:g['ox']+g['w']]=q; return m&~front
def region(k,cm):
    d,P,g=geom(k,cm); shape=d['front'].shape; pc=g['pc']; Hh,Ww=shape; line=np.zeros(shape,np.uint8); oy,ox=g['oy'],g['ox']
    hs=lambda i:g['yc'][i]+max(g['D'],0) if g['D']>0 else g['yc'][i]   # 줄일 때는 옛 옆선 끝까지
    for i,(a0,a1) in enumerate((('l0','l1'),('r0','r1'))):
        for e,end in ((g[a1],g['yc'][i]+g['D']),(g[a0],g['yc'][i])):
            y=np.arange(int(np.ceil(g['y0'])),int(min(end,g['h']-1))+1); x=np.clip(np.round(e[y]).astype(int)+ox,0,Ww-1); yy=y+oy; ok=~d['front'][yy,x]; line[yy[ok],x[ok]]=1
    s,h=outline(k,shape); src=(line>0)|s|h; dist=cv2.distanceTransform((~src).astype(np.uint8),cv2.DIST_L2,5); band=dist<=W*pc
    new=np.zeros(shape,bool)
    if cm<0:
        Y,X=np.mgrid[0:g['h'],0:g['w']]; q=(Y>g['h1'][None]+.3*pc)&(Y<g['h0'][None]+BELOW*pc)&(X>np.minimum(g['l0'],g['l1'])[:,None])&(X<np.maximum(g['r0'],g['r1'])[:,None]); new[oy:oy+g['h'],ox:ox+g['w']]=q
    R=band|(new&~d['front']); R[:int(oy+g['y0'])]=False; hand,face=d['hands'],d['face']; R&=~hand&~face
    return R,d,g,dict(side=line>0,sleeve=s,hand=h,new=new)
def crop(R,pc):
    ys,xs=np.where(R); m=3*pc; H,Wd=R.shape; b=[max(0,int(xs.min()-m)),max(0,int(ys.min()-m)),min(Wd,int(xs.max()+m)),min(H,int(ys.max()+m))]; w,h=b[2]-b[0],b[3]-b[1]; z=(AREA/(w*h))**.5
    return b,(int(w*z)//16*16,int(h*z)//16*16)
def blocks(R,b,size):
    """모델은 16픽셀 칸으로 자리를 받는다. 자리가 조금이라도 든 칸은 모두 켠다(2차)"""
    c=np.asarray(Image.fromarray(np.uint8(R[b[1]:b[3],b[0]:b[2]])*255).resize(size,Image.BILINEAR),float)/255; w,h=size; q=c.reshape(h//16,16,w//16,16).mean((1,3))>0; return np.kron(q,np.ones((16,16),np.uint8)).astype(np.uint8)*255
if __name__=='__main__':
    for f in('region',): os.makedirs(f'{N}/{f}',exist_ok=True)
    T=[]; meta={}
    for k in FRONT:
        for cm in CMS:
            R,d,g,q=region(k,cm); n=f'{k}_{cm:+d}'; im=Image.open(f'{N}/before/{n}.png').convert('RGB'); b,size=crop(R,g['pc']); meta[n]=dict(box=b,size=size,region_px=int(R.sum()),hand_px=int(d['hands'].sum()),pc=round(g['pc'],3),scale=round(size[0]/(b[2]-b[0]),3))
            Image.fromarray(np.uint8(R)*255).save(f'{N}/region/{n}.png'); pass
            a=np.asarray(im,float).copy(); a[R]=a[R]*.55+np.array([255,0,255])*.45; a[d['hands']]=a[d['hands']]*.6+np.array([0,255,0])*.4; v=Image.fromarray(np.uint8(a)).crop(b); z=520/v.height; v=v.resize((int(v.width*z),520)); T.append((n,v)); print(n,meta[n],flush=True)
    json.dump(meta,open(f'{N}/region/meta.json','w'),indent=1)
    rows=[]
    for i in range(0,18,6):
        w=sum(v.width+6 for _,v in T[i:i+6]); r=Image.new('RGB',(w,540)); x=0
        for n,v in T[i:i+6]: r.paste(v,(x,20)); ImageDraw.Draw(r).text((x+3,4),n,fill=(255,255,0)); x+=v.width+6
        rows.append(r)
    o=Image.new('RGB',(max(r.width for r in rows),540*3)); [o.paste(r,(0,540*i)) for i,r in enumerate(rows)]; o.save(f'{N}/region_overlay.jpg',quality=90); print(o.size)
