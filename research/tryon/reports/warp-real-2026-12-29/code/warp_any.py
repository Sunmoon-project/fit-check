"""일반 사진용 옷 길이 변형. 사진별 좌표·색·흰 벽 조건이 없다.
입력(annot.load): 사진, 옆선 L·R, 밑단 hem, 앞에 있는 것 front, 축척 pc, 어깨 높이 top. 바꿀 값은 cm 하나.
python warp_any.py T|P 저장폴더 [fill=fold|telea|ns|shift] [사진이름,...]"""
import os, sys
for v in ('OMP_NUM_THREADS','OPENBLAS_NUM_THREADS','NUMBA_NUM_THREADS','MKL_NUM_THREADS'): os.environ[v]='1'
import numpy as np, cv2
from PIL import Image, ImageDraw
from scipy import ndimage as nd
cv2.setNumThreads(1)
START,BAND=.35,3.5            # 늘이기 시작 = 어깨~밑단의 35%, 밑단 띠 3.5cm 는 모양 그대로
def aa(size,polys,k=4):
    im=Image.new('L',(size[0]*k,size[1]*k)); d=ImageDraw.Draw(im)
    for p in polys: d.polygon([((x+.5)*k,(y+.5)*k) for x,y in p],fill=255)
    return np.asarray(im.resize(size,Image.BOX),np.float32)/255
def matte(img,m,b,known):
    """손으로 찍은 자리의 가장자리 b 픽셀 안에서만 투명도를 다시 구한다(closed-form matting, PyMatting, MIT)"""
    from pymatting import estimate_alpha_cf
    h=m>.5; k=cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(2*b+1,2*b+1)); fg=cv2.erode(h.astype(np.uint8),k)>0; bg=cv2.dilate(h.astype(np.uint8),k)==0
    t=np.full(h.shape,.5); t[fg]=1; t[bg]=0; t[known]=np.where(h[known],1,0)
    try: a=estimate_alpha_cf(img.astype(np.float64)/255,t,laplacian_kwargs=dict(epsilon=1e-5))
    except Exception as e: print('투명도 계산 실패, 다각형을 씀',e); return m
    return np.where(t==.5,np.clip((a-.05)/.9,0,1),t).astype(np.float32)
def nearest(img,ok):
    i=nd.distance_transform_edt(~ok,return_distances=False,return_indices=True); return img[i[0],i[1]]
def colfold(img,hole,ok,down):
    """구멍을 세로로 접어 채운다. down=True 면 구멍 아래쪽, False 면 위쪽 그림을 거울처럼 쓴다. 쓸 수 없는 곳은 가까운 색"""
    if not down: return colfold(img[::-1],hole[::-1],ok[::-1],True)[::-1]
    H,W=hole.shape; Y=np.arange(H)[:,None]; e=np.full((H+1,W),H,int)
    for y in range(H-1,-1,-1): e[y]=np.where(hole[y],e[y+1],y)
    s=2*e[:H]-Y; good=hole&(s<H); s=np.clip(s,0,H-1); X=np.broadcast_to(np.arange(W),(H,W)); good&=ok[s,X]; o=img.copy(); o[good]=img[s,X][good]
    bad=hole&~good
    if bad.any(): n=nearest(o,~bad&(ok|good)); n=cv2.GaussianBlur(n,(0,0),1.5); o[bad]=n[bad]
    return o
def prep(d):
    pc=d['pc']; hem=np.array(d['hem'],float); L,R=np.array(d['L'],float),np.array(d['R'],float); H,W=d['img'].shape[:2]
    y0=d['top']+START*(np.median(hem[:,1])-d['top']); xs=np.r_[L[:,0],R[:,0],hem[:,0]]
    bx=[max(0,int(xs.min()-8*pc)),max(0,int(y0-2*pc)),min(W,int(xs.max()+8*pc)),min(H,int(hem[:,1].max()+14*pc))]; o=np.array(bx[:2]); L,R,hem=L-o,R-o,hem-o; y0-=o[1]
    img=d['img'][bx[1]:bx[3],bx[0]:bx[2]].astype(np.float32); fr=d['front'][bx[1]:bx[3],bx[0]:bx[2]]; h,w=fr.shape; b=max(2,int(round(.2*pc)))
    if L[0,1]>0: L=np.r_[[[L[0,0],-1]],L]
    if R[0,1]>0: R=np.r_[[[R[0,0],-1]],R]
    body=aa((w,h),[[*map(tuple,L),*map(tuple,hem),*map(tuple,R[::-1])]])
    frd=cv2.dilate(fr.astype(np.uint8),np.ones((3,3),np.uint8))>0
    A=matte(img,body,b,frd); Af=matte(img,cv2.GaussianBlur(fr.astype(np.float32),(0,0),.7),b,np.zeros_like(fr)); Af[fr&~(cv2.dilate((~fr).astype(np.uint8),np.ones((2*b+1,2*b+1)))>0)]=1
    Y=np.arange(h); f=lambda P:nd.gaussian_filter1d(np.interp(Y,P[:,1],P[:,0]),.3*pc,mode='nearest')
    hc=nd.gaussian_filter1d(np.interp(np.arange(w),hem[:,0],hem[:,1]),.3*pc,mode='nearest')
    return dict(img=img,A=A,Af=Af,l=f(L),r=f(R),hc=hc,yc=(hem[0,1],hem[-1,1]),y0=y0,yb=hem[:,1].min()-BAND*pc,pc=pc,bx=bx,body=body)
def ramp(t,e=.22):
    t=np.clip(t,0,1); k=1/(1-e); return np.where(t<e,k*t*t/(2*e),np.where(t>1-e,1-k*(1-t)**2/(2*e),k*(t-e/2)))
def shade(P,I,ok):
    """밑단 바로 아래의 그늘: 밑단에서 1.2cm 아래와의 밝기 비율을 넓게 고르게 한 것"""
    n=max(4,int(1.2*P['pc'])); h,w=ok.shape; lum=I.mean(-1); X=np.arange(w); v=[]; m=[]
    for t in range(1,2*n):
        y=np.clip((P['hc']+t).astype(int),0,h-1); v.append(lum[y,X]); m.append(ok[y,X])
    v,m=np.array(v),np.array(m).astype(float); s=1.2*P['pc']; g=lambda a:nd.gaussian_filter(a,(1,s)); q=g(v*m)/np.maximum(g(m),1e-3)
    ref=np.median(q[n:],0); r=np.clip(q[:n]/np.maximum(ref,1),.6,1); fade=1-np.clip((np.arange(n)-n*.6)/(n*.4),0,1); return 1-(1-r)*fade[:,None]
def under(P,r,h1,shape):
    """세로줄마다 밑단 h1 아래에 그늘 r 을 놓은 밝기 배율"""
    h,w=shape; t=np.arange(h)[:,None]-h1[None]; n=len(r); q=np.ones(shape,np.float32); m=(t>=-2)&(t<n-1); X=np.broadcast_to(np.arange(w),shape); q[m]=r[np.clip(t,0,n-1).astype(int)[m],X[m]]; return q
def warp(P,cm,fill='fold'):
    img,A,Af,l,r,pc,y0,yb=(P[k] for k in('img','A','Af','l','r','pc','y0','yb')); h,w=A.shape; D=cm*pc; Y=np.arange(h,dtype=float); yb=max(yb,y0+6*pc); X=np.arange(w,dtype=float)[None]
    el=lambda c:cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(2*max(1,int(round(c*pc)))+1,)*2); grow=lambda m,c:cv2.dilate(m.astype(np.uint8),el(c))>0
    A=np.clip((cv2.GaussianBlur(A,(0,0),.8)-.5)*1.25+.5,0,1); nf=Af<.02; near=grow(~nf,.3); vis=(A>.98)&~near; out_=(A<.02)&~near
    # 옷 천: 앞에 있는 것에 가린 곳을 세로로 접어 채우고, 가장자리 바깥은 가까운 안쪽 색
    ins=P['body']>.5; F=colfold(img,ins&near,vis,D>0); F=nearest(F,(ins&near)|vis)
    # 옮길 자리. 옆선은 옛 밑단 띠 위에서는 제자리, 띠부터 함께 움직인다. 가로로는 옆선 가까이만 맞춘다
    fwd=Y+D*ramp((Y-y0)/(yb-y0)); src=np.where(Y>=yb+D,Y-D,np.interp(Y,fwd,Y))
    def edge(e,sg):
        eb=np.interp(yb,Y,e); q=np.interp(Y-D,Y,e)
        if D>0:
            i=(Y>yb-6*pc)&(Y<=yb); k=np.polyfit(Y[i],e[i],1)[0] if i.sum()>3 else 0; k=sg*np.clip(sg*k,0,.25)
            return np.where(Y<=yb,e,np.where(Y<yb+D,eb+k*(Y-yb),q+k*D))
        return np.where(Y<=yb+D,e,q+np.interp(yb+D,Y,e)-eb)
    l1,r1=edge(l,-1),edge(r,1); wd=np.maximum(r1-l1,1)[:,None]*.35
    wl=np.clip(1-(X-l1[:,None])/wd,0,1)**1.5; wr=np.clip(1-(r1[:,None]-X)/wd,0,1)**1.5
    mx=(X+wl*(np.interp(src,Y,l)-l1)[:,None]+wr*(np.interp(src,Y,r)-r1)[:,None]).astype(np.float32); my=np.repeat(src[:,None],w,1).astype(np.float32)
    A1=np.clip(cv2.remap(A,mx,my,cv2.INTER_LINEAR,borderValue=0),0,1)[...,None]; F1=np.clip(cv2.remap(F.astype(np.float32),mx,my,cv2.INTER_CUBIC,borderMode=cv2.BORDER_REPLICATE),0,255)
    # 바탕: 옷과 앞에 있는 것을 뺀 사진. 옷이 있던 자리는 채운다
    hc=P['hc']; h1=hc+D; base=np.where(nf[...,None],img,nearest(img,~near)); sh=shade(P,img,out_)
    col=nd.gaussian_filter1d(((X[0]>l[int(min(max(P['yc']),h-1))]-0)&(X[0]<r[int(min(max(P['yc']),h-1))])).astype(float),.5*pc); sh=1-(1-sh)*col[None]
    # 손·소매 가장자리: 색이 앞에 있는 것에 가까운 픽셀은 그만큼 앞의 것으로 본다
    fc=nearest(img,Af>.98); v=fc-base; n2=(v**2).sum(-1); ac=np.clip(((img-base)*v).sum(-1)/np.maximum(n2,1),0,1); ring=near&(Af<.98)&(n2>900); Af=np.where(ring,np.maximum(Af,np.clip(ac*1.3-.1,0,1)),Af)
    u0,u1=under(P,sh,hc,(h,w))[...,None],under(P,sh,h1,(h,w))[...,None]; clean=base
    # 줄일 때는 옛 밑단 바로 아래의 그늘진 0.9cm 도 새로 채운다
    band=(Y[:,None]>hc-pc)&(Y[:,None]<hc+.9*pc)&(X>l[-1])&(X<r[-1]) if D<0 else np.zeros((h,w),bool); old=grow(A>.02,.15)|band; hole=old|near; src_ok=~hole; fold_ok=np.zeros((h,w),bool)
    ends=np.where(hole,Y[:,None],0); low=(old&~near).any(0)   # 그 줄의 구멍이 밑단에서 끝나는 세로줄만 접어 채운다
    below=np.clip((hc+(1.2 if D<0 else .5)*pc).astype(int),0,h-1); okc=src_ok[below,np.arange(w)]; fold_ok=np.repeat(okc[None],h,0)
    q=cv2.inpaint(clean.astype(np.uint8),(hole*255).astype(np.uint8),4,cv2.INPAINT_TELEA if fill!='ns' else cv2.INPAINT_NS).astype(np.float32) if fill in('telea','ns','fold') else None
    if fill=='fold': f=colfold(clean,hole,src_ok,True); B=np.where((hole&fold_ok&(Y[:,None]>P['yb']-pc+min(D,0)))[...,None],f,np.where(hole[...,None],q,clean))
    elif fill=='shift':
        a=max(0,int(P['yb']-4*pc)); c=clean[a:].astype(np.uint8); m=hole[a:].astype(np.uint8); lab=cv2.cvtColor(c,cv2.COLOR_RGB2LAB); q=np.zeros_like(lab); cv2.xphoto.inpaint(lab,(1-m)*255,q,cv2.xphoto.INPAINT_SHIFTMAP); q=cv2.cvtColor(q,cv2.COLOR_LAB2RGB).astype(np.float32)
        B=nearest(clean,src_ok); B[a:]=np.where(m[...,None]>0,q,clean[a:])
    else: B=np.where(hole[...,None],q,clean)
    new=A1*F1+(1-A1)*B*u1; ch=(1-Af)[...,None]*(new-base)
    # 옷이 없던 곳이고 새 옷도 안 덮는 곳은 그늘만 바꾼다
    far=~grow(np.maximum(A,A1[...,0])>.02,.15); far&=~band; ch[far]=((1-Af)[...,None]*base*(np.clip(u1/(u0 if D>0 else 1),.6,1.6)-1))[far]
    # 옆선이 제자리인 줄: 옆선 바깥과 바로 안쪽은 원래 픽셀 그대로
    t=np.minimum(X-l[:,None],r[:,None]-X)/pc; keep=np.clip((t-.15)/.45,0,1); free=np.clip((Y-(yb+min(D,0)-pc))/pc,0,1)[:,None]; ch*=(keep*(1-free)+free)[...,None]
    ch*=np.clip((Y-y0+pc)/pc,0,1)[:,None,None]
    return np.clip(np.round(img+ch),0,255).astype(np.uint8)
def cached(k,d):
    """느린 투명도 계산만 저장해 다시 쓴다. 입력이나 prep·matte 코드가 바뀌면 새로 계산한다. WARP_CACHE 가 없으면 저장하지 않는다"""
    c=os.environ.get('WARP_CACHE')
    if not c: return prep(d)
    import hashlib, inspect, pickle
    h=hashlib.sha256(pickle.dumps(d)+''.join(inspect.getsource(f) for f in(prep,matte,aa)).encode()).hexdigest()[:16]; f=f'{c}/{k}-{h}.pkl'
    if os.path.exists(f): return pickle.load(open(f,'rb'))
    P=prep(d); os.makedirs(c,exist_ok=True); pickle.dump(P,open(f,'wb')); return P
def one(a):
    k,out,fill=a; import annot; d=annot.load(k); P=cached(k,d); x0,y0,x1,y1=P['bx']
    for cm in (-3,3,6):
        o=d['img'].copy(); o[y0:y1,x0:x1]=warp(P,cm,fill); Image.fromarray(o).save(f'{out}/{k}_{cm:+d}.png',compress_level=1)
    return k
if __name__=='__main__':
    import annot, time; from concurrent.futures import ProcessPoolExecutor
    g,out=sys.argv[1:3]; fill=sys.argv[3] if len(sys.argv)>3 else 'fold'; ks=sys.argv[4].split(',') if len(sys.argv)>4 else (annot.TEST if g=='T' else annot.PRAC); os.makedirs(out,exist_ok=True); t=time.time()
    with ProcessPoolExecutor(4) as e:
        for k in e.map(one,[(k,out,fill) for k in ks]): print(k,end=' ',flush=True)
    print('%.0f초'%(time.time()-t))
