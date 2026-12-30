"""지금 입은 상의를 지울 자리(마스크). 사람이 점을 찍지 않는다. 값은 몸통 길이 tl(어깨 가운데~골반 가운데, 약 50cm)의 비율.
A : SAM 2 에 관절 위치로 자동 점을 주고 나온 옷 자리를 조금 넓힘
B : 사람 자리에서 머리·손을 빼고, 목부터 고정된 아래 선까지 모두 지움 (선은 관절로만 정함)
C : B + 긴 상의로 보이면 아래 선을 무릎 아래 한 단계로 내림"""
import os,time
import numpy as np
from PIL import Image,ImageDraw
from scipy import ndimage as nd
import torch
torch.jit.script=lambda f,*a,**k:f
torch.set_num_threads(int(os.environ.get('NT','6')))
from sam2.build_sam import build_sam2
from sam2.sam2_image_predictor import SAM2ImagePredictor
import mediapipe as mp
from mediapipe.tasks.python import vision,BaseOptions
MD=os.environ.get('LOC_MODELS','models')
OPT=dict(line1=.55,line2=1.15,longat=.34,same=11.,grow=.04,growA=.04)
mpi=lambda a:mp.Image(image_format=mp.ImageFormat.SRGB,data=np.ascontiguousarray(a))
def big(m,frac=.05):
    l,n=nd.label(m)
    if n<2: return m
    z=np.bincount(l.ravel()); z[0]=0; return np.isin(l,np.where(z>=frac*z.max())[0])
def disk(m,r): return nd.distance_transform_edt(~m)<=r if m.any() else m
class Eraser:
    def __init__(s):
        rd=lambda f:BaseOptions(model_asset_buffer=open(f'{MD}/{f}','rb').read())
        s.pose=vision.PoseLandmarker.create_from_options(vision.PoseLandmarkerOptions(base_options=rd('pose_full.task'),num_poses=1,output_segmentation_masks=True))
        s.cls=vision.ImageSegmenter.create_from_options(vision.ImageSegmenterOptions(base_options=rd('multiclass.tflite'),output_category_mask=True))
        s.hand=vision.HandLandmarker.create_from_options(vision.HandLandmarkerOptions(base_options=rd('hand.task'),num_hands=2,min_hand_detection_confidence=.3))
        m=build_sam2('configs/sam2.1/sam2.1_hiera_t.yaml',None,device='cpu'); m.load_state_dict(torch.load(f'{MD}/sam2.1_hiera_tiny.pt',map_location='cpu',weights_only=True)['model']); s.sam=SAM2ImagePredictor(m)
    def seg(s,a): return s.cls.segment(mpi(a)).category_mask.numpy_view().reshape(a.shape[:2]).copy()   # 0배경 1머리카락 2몸살 3얼굴살 4옷 5기타
    def segbox(s,a,x0,y0,x1,y1):
        h,w=a.shape[:2]; x0,y0,x1,y1=int(max(0,x0)),int(max(0,y0)),int(min(w,x1)),int(min(h,y1)); C=np.zeros((h,w),'uint8')
        if x1-x0>8 and y1-y0>8: C[y0:y1,x0:x1]=s.seg(a[y0:y1,x0:x1].copy())
        return C
    def q(s,pos,neg=(),multi=False):
        p=np.array(list(pos)+list(neg),float); l=np.array([1]*len(pos)+[0]*len(neg))
        with torch.inference_mode(): m,sc,_=s.sam.predict(point_coords=p,point_labels=l,multimask_output=multi)
        return m>0 if multi else m[0]>0
    def __call__(s,im,opt={}):
        o=OPT|opt; t0=time.time(); W0,H0=im.size; k=min(1,1024/max(im.size)); c=im.resize((round(W0*k),round(H0*k)),Image.LANCZOS); a=np.asarray(c).copy(); h,w=a.shape[:2]
        r=s.pose.detect(mpi(a))
        if not r.pose_landmarks: return None
        J=np.array([[l.x*w,l.y*h] for l in r.pose_landmarks[0]]); sm,hm=(J[11]+J[12])/2,(J[23]+J[24])/2; tl=max(np.linalg.norm(hm-sm),1.1*np.linalg.norm(J[11]-J[12]))
        ps=np.squeeze(r.segmentation_masks[0].numpy_view())>.5
        with torch.inference_mode(): s.sam.set_image(a)
        Y,X=np.mgrid[0:h,0:w]; inb=lambda p:0<=p[0]<w and 0<=p[1]<h
        C=s.seg(a); near=disk(ps,.12*tl)
        # 1) 손: 손 관절 모델 + 피부 분류로 자리를 확인하고 SAM 으로 테두리를 딴다
        hands=np.zeros((h,w),bool); torso=[sm+(hm-sm)*f for f in (.3,.6)]; info=[]
        for E,Wr,I,P,Th in ((13,15,19,17,21),(14,16,20,18,22)):
            fa=J[Wr]-J[E]; fl=max(np.linalg.norm(fa),.3*tl); d=fa/max(1e-6,np.linalg.norm(fa)); ctr=J[Wr]+d*.12*tl; R=.42*tl
            if not(-.1*tl<J[Wr][0]<w+.1*tl and -.1*tl<J[Wr][1]<h+.1*tl): info.append('밖'); continue
            x0,y0=np.maximum(0,ctr-R).astype(int); x1,y1=np.minimum([w,h],ctr+R).astype(int)
            if x1-x0<12 or y1-y0<12: info.append('밖'); continue
            cr=a[y0:y1,x0:x1].copy(); z=max(1,384/max(cr.shape[:2])); cz=np.asarray(Image.fromarray(cr).resize((round(cr.shape[1]*z),round(cr.shape[0]*z)),Image.BICUBIC))
            hr=s.hand.detect(mpi(cz)); Ck=s.segbox(a,x0,y0,x1,y1); skin=(Ck==2)|(Ck==3)|(C==2); best=None
            for L in hr.hand_landmarks:
                Q=np.array([[x0+l.x*(x1-x0),y0+l.y*(y1-y0)] for l in L]); e=np.linalg.norm(Q[0]-J[Wr])+.5*np.linalg.norm(Q[9]-J[I])
                if e<.35*tl and (best is None or e<best[0]): best=(e,Q)
            if best is not None:
                Q=best[1]; hull=Image.new('L',(w,h)); dr=ImageDraw.Draw(hull)
                for ch in ((0,1,2,3,4),(0,5,6,7,8),(0,9,10,11,12),(0,13,14,15,16),(0,17,18,19,20),(1,5,9,13,17,0)): dr.line([tuple(Q[i]) for i in ch],fill=1,width=max(2,int(.035*tl)))
                zone=disk(np.asarray(hull)>0,.045*tl); ax=Q[9]-Q[0]; ax=ax/max(1e-6,np.linalg.norm(ax)); zone&=((X-Q[0][0])*ax[0]+(Y-Q[0][1])*ax[1])>-.05*tl
                pos=[Q[i] for i in (5,9,13,17,6,10,14,18,2) if inb(Q[i])]; pos=[p for p in pos if skin[int(p[1]),int(p[0])]] or pos; src='관절'
            else:
                pos=[J[Wr]+(J[I]-J[Wr])*f for f in (.4,.8,1.2)]; pos=[p for p in pos if inb(p) and skin[int(p[1]),int(p[0])]]; zone=disk(np.where((X-J[Wr][0])*d[0]+(Y-J[Wr][1])*d[1]>-.04*tl,True,False)&(np.hypot(X-ctr[0],Y-ctr[1])<.24*tl),0); src='피부'
            if not pos:            # 거의 안 보이는 손(주머니): 손목 너머에 피부로 나온 자리만 지킨다
                m=zone&(Ck==2); hands|=nd.binary_opening(m,iterations=1); info.append('안 보임' if m.sum()<.0004*tl*tl else '피부 조각'); continue
            neg=[p for p in [J[Wr]-d*.2*tl]+torso if inb(p) and np.min(np.linalg.norm(np.array(pos)-p,axis=1))>.12*tl and not skin[int(p[1]),int(p[0])]]
            m=s.q(pos,neg); m&=zone
            if best is not None:   # 손가락이 빠지지 않게: 손뼈 바로 둘레에서 피부로 나온 자리와, 손가락 사이 작은 틈을 더한다
                m|=disk(np.asarray(hull)>0,.012*tl)&zone&((Ck==2)|(Ck==3))
                if m.sum()<.35*zone.sum(): m|=zone&skin
                m=nd.binary_closing(m,iterations=max(1,int(.008*tl)))&zone
            hands|=big(nd.binary_fill_holes(m),.15); info.append(src)
        # 2) 머리: 얼굴·머리카락 분류를 머리만 잘라 다시 돌리고, 턱 아래는 뺀다
        ew=max(np.linalg.norm(J[7]-J[8]),.22*tl); fc=(J[7]+J[8]+J[0])/3; mouth=(J[9]+J[10])/2; eyes=(J[2]+J[5])/2; up=(mouth-eyes); chin=mouth+up*.95
        Hc=s.segbox(a,fc[0]-1.8*ew,fc[1]-1.9*ew,fc[0]+1.8*ew,fc[1]+1.9*ew); face=(Hc==3)|((C==3)&(Hc!=4)); face&=np.hypot(X-fc[0],Y-fc[1])<1.6*ew
        un=up/max(1e-6,np.linalg.norm(up)); below=((X-chin[0])*un[0]+(Y-chin[1])*un[1]); hair=((Hc==1)|(C==1))&(np.hypot(X-fc[0],Y-fc[1])<2.2*ew)
        el=Image.new('L',(w,h)); fcx=(eyes+mouth)/2; ImageDraw.Draw(el).ellipse([fcx[0]-.3*ew,fcx[1]-.3*ew,fcx[0]+.3*ew,fcx[1]+.3*ew],fill=1)
        shy=min(J[11][1],J[12][1]); head=((face|(np.asarray(el)>0))&(below<.12*ew))|(hair&(Y<max(chin[1]+.1*ew,shy-.12*tl)))|((Hc==5)&(below<-.3*ew)&(np.hypot(X-fc[0],Y-fc[1])<1.6*ew))
        head=nd.binary_fill_holes(nd.binary_opening(head,iterations=1)); head&=~((Y>mouth[1])&((Hc==4)|((Hc==2)&(np.hypot(X-fcx[0],Y-fcx[1])>.75*ew)))); keep=head|hands
        rf=np.hypot(X-fcx[0],Y-fcx[1]); neck=((((Hc==4)|(Hc==2)|(C==4))&(Y>mouth[1]))|((Hc==4)&(C==4)&(Y>eyes[1])))&~head;
        im_=Image.new('L',(w,h)); d_=ImageDraw.Draw(im_)
        for S_,E_,W_ in ((11,13,15),(12,14,16)): d_.line([tuple(J[S_]),tuple(J[E_]),tuple(J[W_])],fill=1,width=max(1,int(.36*tl)))
        armz=np.asarray(im_)>0; free=((rf>1.05*ew)&(Y>chin[1]))|(armz&(rf>1.05*ew))|neck
        # 3) 사람 자리
        th=[J[a_]+(J[b_]-J[a_])*f for a_,b_ in ((23,25),(24,26)) for f in (.3,.7)]; arms=[J[a_]+(J[b_]-J[a_])*.5 for a_,b_ in ((11,13),(12,14),(13,15),(14,16))]
        pp=[p for p in torso+arms+th if inb(p) and C[int(p[1]),int(p[0])]>0]; sp=s.q(pp) if pp else ps
        if sp.sum()<.5*ps.sum(): sp=ps
        person=big((sp&disk(ps,.25*tl))|(ps&(C>0))|((C>=2)&near),.02)
        # 4) A: 상의에만 점 (허벅지는 가정하지 않는다)
        tp=[]
        for f in (.15,.35,.55,.75):
            mm=sm+(hm-sm)*f
            for g in (0,.5,-.5):
                p=mm+g*((J[11]-J[12])*(1-f)+(J[23]-J[24])*f)/2
                if inb(p) and C[int(p[1]),int(p[0])]==4 and not keep[int(p[1]),int(p[0])]: tp.append(p)
        ap=[J[a_]+(J[b_]-J[a_])*f for a_,b_,fs in ((11,13,(.3,.7)),(12,14,(.3,.7)),(13,15,(.3,.7)),(14,16,(.3,.7))) for f in fs]; ap=[p for p in ap if inb(p) and C[int(p[1]),int(p[0])]==4 and not keep[int(p[1]),int(p[0])]]
        core=tp or [sm+(hm-sm)*.35]; neg=[p for p in [J[0]]+[J[i] for i in (25,26)] if inb(p)]
        top=s.q(core+ap,neg)&~keep; topm=s.q(core[:9],[J[0]],multi=True)&~keep
        A=disk(big(top,.02),o['growA']*tl)&~keep
        # 5) 아래 선: 관절로만. 긴 상의인지는 몸통 점으로 찾은 옷이 허벅지까지 이어지는지로 본다
        ycol=lambda f:hm[1]+f*tl
        def low(m):   # 골반 너비 안에서 옷이 이어지는 가장 아래 높이(tl 비율)
            xa,xb=sorted((J[23][0],J[24][0])); xa-=.12*tl; xb+=.12*tl; xa,xb=int(max(0,xa)),int(min(w,xb)); q=m[:,xa:xb].mean(1)>.35 if xb>xa else np.zeros(h,bool); y=int(min(h-1,max(0,sm[1]+.4*tl)))
            while y<h and (q[y] or q[y:y+int(.06*tl)+1].any()): y+=1
            return (y-hm[1])/tl
        lows=[low(top)]+[low(m) for m in topm]; 
        # 몸통 아래쪽과 허벅지의 색이 거의 같으면 긴 상의일 수 있으므로 길게 지운다(바지가 같은 색이어도 길게 지워질 뿐이다)
        from skimage.color import rgb2lab
        def col(y0,y1):
            yy0,yy1=int(max(0,y0)),int(min(h,y1)); xc=int(np.clip(hm[0],0,w-1)); hw=max(2,int(.16*tl)); bx=np.s_[yy0:yy1,max(0,xc-hw):xc+hw]
            if yy1-yy0<4: return None
            g=(C[bx]==4)&~keep[bx]; return np.median(rgb2lab(a[bx])[g],0) if g.sum()>30 else None
        c1,c2=col(sm[1]+.55*tl,sm[1]+.85*tl),col(ycol(.28),ycol(.5)); dc=float(np.linalg.norm(c1-c2)) if c1 is not None and c2 is not None else 99.
        long_=sorted(lows)[-2]>o['longat'] or dc<o['same']
        def region(f):
            yb=min(h,ycol(f)); body=person&free&(Y<yb)
            # 옆선 모양으로 밑단을 알 수 없게, 가슴부터 아래 선까지는 가장 넓은 폭의 네모로 채운다
            ct=person&~keep; xs=[]
            for y in range(int(max(0,sm[1]+.3*tl)),int(max(0,min(h,yb)))):
                cx=sm[0]+(hm[0]-sm[0])*(y-sm[1])/max(1,hm[1]-sm[1]); cx=int(np.clip(cx,0,w-1)); lim=int(.62*tl); row=ct[y,max(0,cx-lim):cx+lim]; nz=np.flatnonzero(row)
                if len(nz): xs.append((max(0,cx-lim)+nz[0],max(0,cx-lim)+nz[-1]))
            M=disk(body,o['grow']*tl)&(free|disk(neck,.02*tl))
            if xs:
                l=np.percentile([x[0] for x in xs],3); rr=np.percentile([x[1] for x in xs],97); M|=(X>=l-o['grow']*tl)&(X<=rr+o['grow']*tl)&(Y>=sm[1]+.3*tl)&(Y<yb)
            return nd.binary_fill_holes(M|keep)&~keep&(Y<yb)
        B=region(o['line1']); Cc=region(o['line2']) if long_ else B
        up_=lambda m:np.asarray(Image.fromarray((m*255).astype('uint8')).resize((W0,H0),Image.BILINEAR))>127
        out={n:up_(m) for n,m in dict(A=A,B=B,C=Cc,top=top,person=person,hands=hands,head=head).items()}
        out|=dict(sec=time.time()-t0,J=(J/k).tolist(),tl=tl/k,hip=hm[1]/k,line=min(H0,ycol(o['line2'] if long_ else o['line1'])/k),long=bool(long_),lows=[round(float(x),2) for x in lows]+[round(dc,1)],hand_src=info)
        return out
