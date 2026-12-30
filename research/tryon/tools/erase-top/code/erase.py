"""지금 입은 상의를 지울 자리(마스크). 사람이 점을 찍지 않는다. 값은 몸통 길이 tl(어깨 가운데~골반 가운데, 약 50cm)의 비율. 고른 방법은 L.
A : SAM 2 에 관절 위치로 자동 점을 주고 나온 옷 자리를 조금 넓힘
B : 사람 자리에서 머리·손을 빼고, 목부터 고정된 아래 선까지 모두 지움 (선은 관절로만 정함)
C : B + 긴 상의로 보이면 아래 선을 한 단계 내림
L : 모든 사진에서 긴 선(line2)까지 지움 (선은 관절로만 정함)"""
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
OPT=dict(line1=.55,line2=1.15,longat=.34,same=11.,grow=.04,growA=.04,skmin=.45,reach=.11,creach=.07,wrist=.10,cr=.8,gap=.006,sr=1.,fab=14.)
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
        s.hand=vision.HandLandmarker.create_from_options(vision.HandLandmarkerOptions(base_options=rd('hand.task'),num_hands=4,min_hand_detection_confidence=.3))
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
        # 1) 손: 여러 자리·크기로 손뼈를 찾고(뒤집어서도), 테두리를 SAM 으로 딴 뒤 둘레 피부를 더한다
        hands=np.zeros((h,w),bool); torso=[sm+(hm-sm)*f for f in (.3,.6)]; info=[]
        vis=[l.visibility for l in r.pose_landmarks[0]]; inR=lambda p,m=.0:-m*tl<=p[0]<w+m*tl and -m*tl<=p[1]<h+m*tl
        cand=[]
        def find(c,R,mn=384):
            x0,y0=np.maximum(0,np.array(c)-R).astype(int); x1,y1=np.minimum([w,h],np.array(c)+R).astype(int)
            if x1-x0<16 or y1-y0<16: return
            cr=a[y0:y1,x0:x1]; z=max(1,mn/max(cr.shape[:2])); cz=np.asarray(Image.fromarray(cr.copy()).resize((round(cr.shape[1]*z),round(cr.shape[0]*z)),Image.BICUBIC))
            for fl in (0,1):
                hr=s.hand.detect(mpi(cz[:,::-1].copy() if fl else cz))
                for L,sc in zip(hr.hand_landmarks,hr.handedness):
                    Q=np.array([[x0+((1-l.x) if fl else l.x)*(x1-x0),y0+l.y*(y1-y0)] for l in L]); size=np.linalg.norm(Q[9]-Q[0])
                    if .06*tl<size<.32*tl: cand.append(Q)
        sides=((13,15,19),(14,16,20))
        for E,Wr,I in sides:
            fa=J[Wr]-J[E]; d=fa/max(1e-6,np.linalg.norm(fa)); ctr=J[Wr]+d*.12*tl
            if inR(ctr,.1): [find(ctr,R*tl) for R in (.28,.42,.6)]
        for fy in (.15,.5,.85,1.15):          # 관절이 손목을 틀리게 짚었을 때: 몸 앞을 훑는다
            for fx in (-.35,.35): find(sm+(hm-sm)*fy+np.array([fx*tl,0]),.45*tl)
        # 피부 분류: 손 후보 둘레를 크게 잘라 다시 본다
        SK=(C==2)|(C==3); CL=np.zeros((h,w),bool); seen=[]
        def skin_at(c,R):
            for q,Rq in seen:
                if np.linalg.norm(q-c)<.06*tl and abs(Rq-R)<.02*tl: return
            seen.append((np.array(c),R)); x0,y0=np.maximum(0,np.array(c)-R).astype(int); x1,y1=np.minimum([w,h],np.array(c)+R).astype(int)
            if x1-x0<12 or y1-y0<12: return
            Ck=s.segbox(a,x0,y0,x1,y1); SK[y0:y1,x0:x1]|=((Ck==2)|(Ck==3))[y0:y1,x0:x1]; CL[y0:y1,x0:x1]|=(Ck==4)[y0:y1,x0:x1]
        for E,Wr,I in sides:
            if inR(J[I],.1): skin_at(J[I],.22*tl); skin_at(J[I],.42*tl)
        for Q in cand: skin_at(Q[9],.22*tl)
        from skimage.color import rgb2lab
        lab=rgb2lab(a)
        def bones(Q,wd):
            i_=Image.new('L',(w,h)); dr=ImageDraw.Draw(i_)
            for ch in ((0,1,2,3,4),(0,5,6,7,8),(0,9,10,11,12),(0,13,14,15,16),(0,17,18,19,20),(1,5,9,13,17,0)): dr.line([tuple(Q[i]) for i in ch],fill=1,width=max(2,int(wd*tl)))
            return np.asarray(i_)>0
        groups=[]
        for Q in cand:
            if not inR(Q[9]) or not ps[int(np.clip(Q[9][1],0,h-1)),int(np.clip(Q[9][0],0,w-1))] and not near[int(np.clip(Q[9][1],0,h-1)),int(np.clip(Q[9][0],0,w-1))]: continue
            H=bones(Q,.02); f=SK[H].mean() if H.any() else 0
            if f<o['skmin']: continue
            if np.linalg.norm(Q[9]-J[0])<.3*tl and np.linalg.norm(Q[9]-J[15])>.3*tl and np.linalg.norm(Q[9]-J[16])>.3*tl: continue   # 얼굴을 손으로 본 것
            for g in groups:
                if np.linalg.norm(g[0][9]-Q[9])<.13*tl: g.append(Q); break
            else: groups.append([Q])
        fa_=lab[(C==3)]; fab=np.median(fa_,0)[1:] if len(fa_)>50 else None
        # 옷 색 본보기: 사진 전체로 본 분류에서 옷인 자리(몸통과 팔)
        from scipy.cluster.vq import kmeans2
        W3=np.array([.6,1,1]); km=lambda M,k_:kmeans2(lab[M][::max(1,int(M.sum()//3000))]*W3,k_,minit='++',seed=0)[0]
        tz=(C==4)&(np.abs(X-(sm[0]+hm[0])/2)<.6*tl)&(Y>sm[1])&(Y<hm[1]+.3*tl); kt=km(tz,6) if tz.sum()>200 else None; kf=km(C==3,4) if (C==3).sum()>200 else None
        dist=lambda M,K:np.min(np.linalg.norm(lab[M][:,None]*W3-K[None],axis=2),1)
        def clean(m,ks,kn):      # 손 안쪽에 낀 옷: 옷 색에 뚜렷이 가깝고 피부로 분류되지 않은 1cm 이상 조각은 돌려준다
            if ks is None: return m
            P=lab[m]*[.6,1,1]; ds=np.min(np.linalg.norm(P[:,None]-ks[None],axis=2),1); dn=np.min(np.linalg.norm(P[:,None]-kn[None],axis=2),1)
            g=np.zeros_like(m); g[m]=(dn<.5*ds)&(ds>12); g=nd.binary_opening(g,iterations=max(1,int(o['gap']*tl)))
            return m&~g
        parts=[]
        for g in groups:
            g=sorted(g,key=lambda Q:-SK[bones(Q,.02)].mean())[:4]; Q=np.median(np.array(g),0) if len(g)>2 else g[0]
            H=np.zeros((h,w),bool)
            for q_ in g: H|=bones(q_,.035)
            ax=Q[9]-Q[0]; ax=ax/max(1e-6,np.linalg.norm(ax)); al=(X-Q[0][0])*ax[0]+(Y-Q[0][1])*ax[1]; dh=nd.distance_transform_edt(~H)
            zone=(dh<=.045*tl)&(al>-.05*tl)
            pos=[Q[i] for i in (5,9,13,17,6,10,14,18,2) if inb(Q[i])]; pos=[p for p in pos if SK[int(p[1]),int(p[0])]] or pos; pw=Q[0]-ax*.2*tl
            neg=[p for p in [pw]+torso if inb(p) and np.min(np.linalg.norm(np.array(pos)-p,axis=1))>.12*tl and not SK[int(p[1]),int(p[0])]]
            m=s.q(pos,neg)&zone; m|=(dh<=.012*tl)&zone&SK
            if m.sum()<.35*zone.sum(): m|=zone&SK
            # 둘레 피부: 이 손의 색과 이 옷의 색 중 어느 쪽에 가까운지 + 피부 분류
            ks=kn=None; seed=m&SK&(dh<=.02*tl); ring=(dh<=.16*tl)&~disk(m,.03*tl)&~SK
            col_=np.zeros((h,w),bool); reach=(dh<=o['reach']*tl)&(al>-o['wrist']*tl)
            if seed.sum()>40 and ring.sum()>40:
                f_=lambda M:kmeans2(lab[M][:: max(1,int(M.sum()//3000))]*[.6,1,1],4,minit='++',seed=0)[0]
                ks,kn=f_(seed),f_(ring); kn=kn if kt is None else np.vstack([kn,kt]); P=lab[reach]*[.6,1,1]; ds=np.min(np.linalg.norm(P[:,None]-ks[None],axis=2),1); dn=np.min(np.linalg.norm(P[:,None]-kn[None],axis=2),1); col_[reach]=(ds<o['cr']*dn)&(ds<14)
            SKs=SK.copy()
            if ks is not None: SKs[reach]&=dist(reach,ks)<o['sr']*dist(reach,kn)
            if ks is not None:      # 손목보다 팔 쪽: 옷 색에 더 가까우면 소매 끝으로 보고 지킬 자리에서 뺀다
                cuff=m&(al<0); cuff[cuff]=dist(cuff,ks)>=dist(cuff,kn); m&=~nd.binary_opening(cuff,iterations=1)
            ext=nd.binary_opening((SKs|(col_&(dh<=o['creach']*tl)))&reach,iterations=1); ext=nd.binary_propagation(m&ext,mask=ext|m)
            m=m|ext; m=nd.binary_closing(np.pad(m,20),iterations=max(1,int(.012*tl)))[20:-20,20:-20]&(reach|zone); m=big(nd.binary_fill_holes(m),.1)
            m=clean(m,ks,kn); hands|=m; parts.append((Q,m))
        # 손목마다: 손뼈를 못 찾았으면 손목 너머 피부를 지키고, 스스로 「모름」이라 알린다
        for E,Wr,I in sides:
            fa=J[Wr]-J[E]; d=fa/max(1e-6,np.linalg.norm(fa)); ctr=J[Wr]+d*.12*tl
            if not inR(J[Wr]) and not inR(ctr): info.append('밖'); continue
            if any(min(np.linalg.norm(Q[0]-J[Wr]),np.linalg.norm(Q[9]-J[I]))<.3*tl for Q,_ in parts): info.append('관절'); continue
            z=((X-J[Wr][0])*d[0]+(Y-J[Wr][1])*d[1]>-.06*tl)&(np.hypot(X-ctr[0],Y-ctr[1])<.28*tl)&SK; 
            if z.any() and kf is not None and kt is not None: z[z]=dist(z,kf)<dist(z,kt)
            z=nd.binary_opening(z,iterations=1); l_,n_=nd.label(z)
            for i_ in range(1,n_+1):
                q_=l_==i_
                if q_.sum()<.0004*tl*tl or (fab is not None and np.linalg.norm(np.median(lab[q_],0)[1:]-fab)>o['fab']): z&=~q_
            hands|=disk(z,.01*tl) if z.any() else z
            info.append('안 보임' if z.sum()<.0012*tl*tl and vis[Wr]<.6 else '모름')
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
        def col(y0,y1):
            yy0,yy1=int(max(0,y0)),int(min(h,y1)); xc=int(np.clip(hm[0],0,w-1)); hw=max(2,int(.16*tl)); bx=np.s_[yy0:yy1,max(0,xc-hw):xc+hw]
            if yy1-yy0<4: return None
            g=(C[bx]==4)&~keep[bx]; return np.median(lab[bx][g],0) if g.sum()>30 else None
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
        B=region(o['line1']); L=region(o['line2']); Cc=L if long_ else B
        up_=lambda m:np.asarray(Image.fromarray((m*255).astype('uint8')).resize((W0,H0),Image.BILINEAR))>127
        out={n:up_(m) for n,m in dict(A=A,B=B,C=Cc,L=L,top=top,person=person,hands=hands,head=head).items()}
        out|=dict(sec=time.time()-t0,J=(J/k).tolist(),tl=tl/k,hip=hm[1]/k,line=min(H0,ycol(o['line2'] if long_ else o['line1'])/k),long=bool(long_),lows=[round(float(x),2) for x in lows]+[round(dc,1)],hand_src=info)
        return out
