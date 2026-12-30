"""상의 자리 자동 찾기: 자세 점(MediaPipe) → 누를 점 자동 계산 → SAM 2.1 tiny → 몸판·소매 나누기. 정답(gt.py)은 쓰지 않는다."""
import os, sys, time
import numpy as np
from PIL import Image
from scipy import ndimage as nd
import torch
torch.jit.script=lambda f,*a,**k:f   # torch 2.16 에는 script 가 없다(변환 함수에만 쓰임)
torch.set_num_threads(8)
from sam2.build_sam import build_sam2
from sam2.sam2_image_predictor import SAM2ImagePredictor
import mediapipe as mp
from mediapipe.tasks.python import vision, BaseOptions
MD=os.environ.get('LOC_MODELS','models')
class Locator:
    @staticmethod
    def finish(Gs,sw,u):
        out={'body':Gs.copy()}
        out['sl'],out['sr']=sw['sl'],sw['sr']&~sw['sl']; out['body']&=~(out['sl']|out['sr'])
        r2=max(1,int(.01*u))
        for n in out:                                      # 큰 덩어리만 남긴다
            m=nd.binary_opening(out[n],iterations=r2); lab,c2=nd.label(m)
            if c2:
                z=np.bincount(lab.ravel()); z[0]=0; m=np.isin(lab,np.where(z>=(.01 if n=='body' else .08)*z.max())[0]); m=nd.binary_propagation(m,mask=out[n]) if n=='body' else m
            out[n]=nd.binary_fill_holes(m) if n!='body' else m
        out['body']&=~(out['sl']|out['sr'])
        return out
    @staticmethod
    def geodesic(a,Gs,J,sh,armpos,u,opt):
        """D: 어깨 끝~겨드랑이 선으로 위쪽을 자르고, 그 아래는 소매뼈와 몸통에서 출발해 틈·주름(색이 바뀌는 곳)을 넘기 어려운 길이로 나눈다"""
        from skimage.graph import MCP_Geometric
        q=min(1,opt.get('res',512)/max(Gs.shape)); h,w=(round(v*q) for v in Gs.shape); g=np.asarray(Image.fromarray(Gs).resize((w,h),Image.NEAREST)); im=np.asarray(Image.fromarray(a).resize((w,h),Image.BOX),float)
        J={i:p*q for i,p in J.items()}; U=u*q; b=nd.gaussian_filter(im,(opt.get('sig',1.),)*2+(0,)); gr=np.sqrt(sum(nd.sobel(b[...,c],i)**2 for c in range(3) for i in (0,1)))
        gr=gr/max(1e-6,np.percentile(gr[g],opt.get('pct',90)) if g.any() else 1); cost=np.where(g,1+opt.get('lam',6)*np.minimum(gr,opt.get('cap',3.)),1e4)
        Y,X=np.mgrid[0:h,0:w].astype(float); sm,hm=(J[11]+J[12])/2,(J[23]+J[24])/2; dn=(hm-sm)/max(1e-6,np.linalg.norm(hm-sm)); res={}
        from PIL import ImageDraw
        def raster(f): t=Image.new('L',(w,h)); f(ImageDraw.Draw(t)); return (np.asarray(t)>0)&g
        lines={}
        for n,(S,E,Wr,I) in sh.items():
            other=J[11] if S==12 else J[12]; e=np.array([-dn[1],dn[0]]); e=e*(1 if e@(J[S]-other)>=0 else -1); v=(J[E]-J[S])/max(1e-6,np.linalg.norm(J[E]-J[S]))
            Ap=J[S]+opt.get('ap',.22)*U*dn; deg=np.degrees(np.arctan2(v@e,v@dn)); tp=float(np.clip(opt.get('tp',.12)-opt.get('tk',.008)*(deg-8),opt.get('tmin',-.08),opt.get('tp',.12))); Tp=J[S]+tp*U*e-opt.get('tu',.02)*U*dn; t=(Tp-Ap)/np.linalg.norm(Tp-Ap); nn=np.array([-t[1],t[0]]); nn=nn*(1 if nn@(J[E]-(Ap+Tp)/2)>=0 else -1)
            lines[n]=(Ap,Tp,nn,e,(X-Ap[0])*nn[0]+(Y-Ap[1])*nn[1])
        ins=opt.get('ins',.05); A,B=lines['sl'],lines['sr']
        body=raster(lambda d:d.polygon([tuple(A[0]-ins*U*A[3]),tuple(B[0]-ins*U*B[3]),tuple(J[23]+U*(opt.get('ho',.05)*B[3]+opt.get('hd',.1)*dn)),tuple(J[24]+U*(opt.get('ho',.05)*A[3]+opt.get('hd',.1)*dn))],fill=1))
        for n,(S,E,Wr,I) in sh.items():
            Ap,Tp,nn,e,side=lines[n]
            if len(armpos[n])==0: res[n]=np.zeros_like(Gs); continue
            pts=[]; k=opt.get('wid',.05)
            for p in armpos[n]:                           # 소매 씨앗을 바깥 옷선 쪽으로 조금 옮긴다(자세 점이 몸판에 붙는 일이 있다)
                p=p*q; t=0
                while t<.3*U:
                    x,y=(p+(t+1)*e).round().astype(int)
                    if not(0<=x<w and 0<=y<h and g[y,x]): break
                    t+=1
                pts.append(tuple(p+opt.get('sh',.2)*min(t,.2*U)*e) if t<.3*U else tuple(p))
            arm=raster(lambda d:(d.line(pts,fill=1,width=max(1,int(k*U))),[d.ellipse((x-k/2*U,y-k/2*U,x+k/2*U,y+k/2*U),fill=1) for x,y in pts]))&(side>0)
            bs=body&~nd.binary_dilation(arm,iterations=max(1,int(.03*U)))
            if not arm.any() or not bs.any(): res[n]=np.zeros_like(Gs); continue
            f=lambda m:MCP_Geometric(cost).find_costs(np.argwhere(m))[0]
            m=(f(arm)<f(bs)*opt.get('bal',1.3))&g&(side>0)
            ln=Image.new('L',(w,h),1); ImageDraw.Draw(ln).line(pts+pts[-1:],fill=0,width=1); m&=nd.distance_transform_edt(np.asarray(ln))<opt.get('far',.28)*U   # 소매뼈에서 먼 조각은 몸판
            lf=(J[Wr]-J[E])/max(1e-6,np.linalg.norm(J[Wr]-J[E])) if len(pts)>3 else v; m&=((X-pts[-1][0])*lf[0]+(Y-pts[-1][1])*lf[1])<opt.get('end',.4)*U
            res[n]=np.asarray(Image.fromarray((m*255).astype('uint8')).resize(Gs.shape[::-1],Image.BILINEAR))>127; res[n]&=Gs
        return res
    def __init__(s):
        rd=lambda f:BaseOptions(model_asset_buffer=open(f'{MD}/{f}','rb').read())
        s.pose=vision.PoseLandmarker.create_from_options(vision.PoseLandmarkerOptions(base_options=rd('pose_full.task'),num_poses=1))
        s.cls=vision.ImageSegmenter.create_from_options(vision.ImageSegmenterOptions(base_options=rd('multiclass.tflite'),output_category_mask=True))
        m=build_sam2('configs/sam2.1/sam2.1_hiera_t.yaml',None,device='cpu'); m.load_state_dict(torch.load(f'{MD}/sam2.1_hiera_tiny.pt',map_location='cpu',weights_only=True)['model']); s.sam=SAM2ImagePredictor(m)
    def __call__(s,im,opt={}):
        T={}; t=time.time(); W,H=im.size; r=s.pose.detect(mp.Image(image_format=mp.ImageFormat.SRGB,data=np.asarray(im).copy())); T['pose']=time.time()-t
        if not r.pose_landmarks: return None
        J={i:np.array([l.x*W,l.y*H]) for i,l in enumerate(r.pose_landmarks[0])}
        sm,hm=(J[11]+J[12])/2,(J[23]+J[24])/2; tl=np.linalg.norm(hm-sm); u=max(tl,np.linalg.norm(J[11]-J[12]))   # 몸통 길이
        P=np.array([J[i] for i in (0,11,12,13,14,15,16,19,20,23,24)]); x0,y0=P.min(0)-.4*u; x1,y1=P.max(0)+.4*u; y0=min(y0,J[0][1]-.5*u); y1=max(y1,hm[1]+.75*u)
        b=[int(max(0,x0)),int(max(0,y0)),int(min(W,x1)),int(min(H,y1))]; o=np.array(b[:2],float); c=im.crop(b); k=min(1,1024/max(c.size)); c=c.resize((round(c.width*k),round(c.height*k)),Image.LANCZOS); a=np.asarray(c).copy(); h,w=a.shape[:2]
        J={i:(p-o)*k for i,p in J.items()}; u*=k; sm,hm=(J[11]+J[12])/2,(J[23]+J[24])/2
        t=time.time(); C=s.cls.segment(mp.Image(image_format=mp.ImageFormat.SRGB,data=a)).category_mask.numpy_view().reshape(h,w).copy(); T['class']=time.time()-t
        rad=max(2,int(.03*u))
        def at(p):
            x,y=int(round(p[0])),int(round(p[1]))
            if not(0<=x<w and 0<=y<h): return -1
            q=C[max(0,y-rad):y+rad+1,max(0,x-rad):x+rad+1].ravel(); return int(np.bincount(q,minlength=6).argmax())
        L=lambda p,q,t:p+(q-p)*t
        t=time.time()
        with torch.inference_mode(): s.sam.set_image(a)
        T['encode']=time.time()-t; t=time.time()
        def sam(pos,neg,low=None,box=None):
            pt=np.array(pos+neg); lb=np.array([1]*len(pos)+[0]*len(neg))
            with torch.inference_mode(): m,q,l=s.sam.predict(point_coords=pt,point_labels=lb,mask_input=low,box=box,multimask_output=False,return_logits=True)
            return m[0],l
        sh={'sl':(12,14,16,20),'sr':(11,13,15,19)}; pos=[]; neg=[J[0]]; skin=[]; armpos={}
        for f in (.15,.35,.55,.75):                       # 몸통 가운데와 양옆
            m=L(sm,hm,f)
            for g in (0,.5,-.5):
                q=m+g*((J[11]-J[12])*(1-f)+(J[23]-J[24])*f)/2
                if at(q)==4: pos.append(q)
        for n,(S,E,Wr,I) in sh.items():
            armpos[n]=[]
            hand=L(J[Wr],J[I],.6)
            for q in [L(J[S],J[E],f) for f in (.3,.55,.8)]+[L(J[E],J[Wr],f) for f in (.1,.35,.6,.8)]+[hand]:
                z=at(q)
                if z==4 and q is not hand: armpos[n].append(q)
                elif z in (2,3): skin.append(q); neg.append(q)
        for K,Hp in ((25,23),(26,24)): 
            for f in (.35,.6):
                q=L(J[Hp],J[K],f)
                if at(q)==4: neg.append(q)
        apos=armpos['sl']+armpos['sr']
        if not pos: pos=[L(sm,hm,.35)]
        g,l=sam(pos+apos,neg); g,l=sam(pos+apos,neg,low=l)
        G=g>0; sk=np.zeros_like(G)
        for q in skin:                                    # 맨살(손·팔)은 따로 찾아 뺀다
            m,_=sam([q],pos[:3]+[p for p in apos]); m=m>0
            if m.sum()<.6*u*u: sk|=m
        Gs=G&~sk
        # 몸판·소매 나누기 A: 팔뼈와 몸통 가운데 거리
        Y,X=np.mgrid[0:h,0:w].astype(np.float32)
        def seg(p,q):
            d=q-p; tt=np.clip(((X-p[0])*d[0]+(Y-p[1])*d[1])/max(1e-6,d@d),0,1); return np.hypot(X-p[0]-tt*d[0],Y-p[1]-tt*d[1])
        dt=np.full(G.shape,1e9,np.float32); dt=np.minimum(seg(J[12],J[24]),seg(J[11],J[23])); 
        # 몸통 네모 안은 거리 0
        from PIL import ImageDraw
        tq=Image.new('L',(w,h)); ImageDraw.Draw(tq).polygon([tuple(J[i]) for i in (12,11,23,24)],fill=1); dt[np.asarray(tq)>0]=0
        sw={}
        for n,(S,E,Wr,I) in sh.items():
            da=np.minimum(seg(J[S],J[E]),seg(J[E],J[Wr])); d=J[E]-J[S]; along=((X-J[S][0])*d[0]+(Y-J[S][1])*d[1])/max(1e-6,d@d)
            A=Gs&(da<dt*opt.get('ratio',1.))&(along>opt.get('along',.1)); sw[n]=A
        split=opt.get('split','D')
        if split=='B':                                    # B: SAM 에 소매만 다시 묻기 (연습에서 실패, 비교용)
            for n in sh:
                o2='sr' if n=='sl' else 'sl'
                if armpos[n]: m,_=sam(armpos[n],pos+armpos[o2]+skin); sw[n]=(m>0)&Gs
        if split=='D': sw=s.geodesic(a,Gs,J,sh,armpos,u,opt)
        s.last=(a,Gs,J,sh,armpos,u); out=s.finish(Gs,sw,u)
        T['decode']=time.time()-t
        def up(m):
            F=np.zeros((H,W),bool); F[b[1]:b[3],b[0]:b[2]]=np.asarray(Image.fromarray((m*255).astype('uint8')).resize((b[2]-b[0],b[3]-b[1]),Image.BILINEAR))>127; return F
        R={n:up(m) for n,m in out.items()}; R['G']=up(G); R['T']=T; inv=lambda q:tuple((np.array(q)/k+o).tolist()); R['pts']=dict(pos=[inv(q) for q in pos+apos],neg=[inv(q) for q in neg]); R['J']={i:inv(p) for i,p in J.items()}
        return R
