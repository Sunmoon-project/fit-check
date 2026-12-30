"""그림 한 장에서 밑단 후보를 모두 뽑는다. 입력은 그림뿐이다(정답, 목표 길이, 파일 이름은 쓰지 않는다).
자세 점(MediaPipe) → 옷 상자(Grounding DINO tiny, 글자 "shirt"·"pants") → SAM 2.1 로 상의·하의 자리."""
import os, warnings; warnings.filterwarnings('ignore')
import numpy as np
from PIL import Image
import torch
torch.jit.script=lambda f,*a,**k:f
torch.set_num_threads(int(os.environ.get('HEM_THREADS','4')))
from sam2.build_sam import build_sam2
from sam2.sam2_image_predictor import SAM2ImagePredictor
import mediapipe as mp
from mediapipe.tasks.python import vision, BaseOptions
MD=os.environ['HEM_MODELS']
class Cands:
    def __init__(s,sam='tiny'):
        rd=lambda f:BaseOptions(model_asset_buffer=open(f'{MD}/{f}','rb').read())
        s.pose=vision.PoseLandmarker.create_from_options(vision.PoseLandmarkerOptions(base_options=rd('pose_full.task'),num_poses=1))
        s.cls=vision.ImageSegmenter.create_from_options(vision.ImageSegmenterOptions(base_options=rd('multiclass.tflite'),output_category_mask=True))
        m=build_sam2(f'configs/sam2.1/sam2.1_hiera_{sam[0]}.yaml',None,device='cpu'); m.load_state_dict(torch.load(f'{MD}/sam2.1_hiera_{sam}.pt',map_location='cpu',weights_only=True)['model']); s.sam=SAM2ImagePredictor(m)
        from transformers import AutoProcessor, AutoModelForZeroShotObjectDetection
        s.dp=AutoProcessor.from_pretrained(f'{MD}/gdino',local_files_only=True); s.dm=AutoModelForZeroShotObjectDetection.from_pretrained(f'{MD}/gdino',local_files_only=True).eval(); s.dp.image_processor.size={'shortest_edge':480,'longest_edge':800}
    def boxes(s,im,text):
        i=s.dp(images=im,text=text,return_tensors='pt')
        with torch.inference_mode(): o=s.dm(**i)
        r=s.dp.post_process_grounded_object_detection(o,i.input_ids,threshold=.2,text_threshold=.2,target_sizes=[im.size[::-1]])[0]
        lab=r.get('text_labels',r['labels']); return [(float(a),b.tolist(),str(l)) for a,b,l in zip(r['scores'],r['boxes'],lab)]
    def __call__(s,im):
        im=im.convert('RGB'); W,H=im.size
        r=s.pose.detect(mp.Image(image_format=mp.ImageFormat.SRGB,data=np.asarray(im).copy()))
        if not r.pose_landmarks: return None
        J={i:np.array([l.x*W,l.y*H]) for i,l in enumerate(r.pose_landmarks[0])}
        sm,hm=(J[11]+J[12])/2,(J[23]+J[24])/2; u=max(np.linalg.norm(hm-sm),np.linalg.norm(J[11]-J[12]))
        P=np.array([J[i] for i in (0,11,12,13,14,15,16,23,24)]); x0,y0=P.min(0)-.35*u; x1,_=P.max(0)+.35*u; y0=min(y0,J[0][1]-.5*u); y1=hm[1]+1.2*u
        b=[int(max(0,x0)),int(max(0,y0)),int(min(W,x1)),int(min(H,y1))]; c=im.crop(b); k=min(1.,1024/max(c.size)); c=c.resize((round(c.width*k),round(c.height*k)),Image.LANCZOS); a=np.asarray(c).copy(); h,w=a.shape[:2]
        o=np.array(b[:2],float); J={i:(p-o)*k for i,p in J.items()}; u*=k; sm,hm=(J[11]+J[12])/2,(J[23]+J[24])/2
        C=s.cls.segment(mp.Image(image_format=mp.ImageFormat.SRGB,data=a)).category_mask.numpy_view().reshape(h,w).copy()
        B=s.boxes(c,'shirt. pants.')
        with torch.inference_mode(): s.sam.set_image(a)
        def sam(pos=(),neg=(),box=None,multi=False,low=None):
            pt=np.array(list(pos)+list(neg)) if len(pos)+len(neg) else None; lb=None if pt is None else np.array([1]*len(pos)+[0]*len(neg))
            with torch.inference_mode(): m,q,l=s.sam.predict(point_coords=pt,point_labels=lb,box=None if box is None else np.array(box),mask_input=low,multimask_output=multi)
            return m>0,q,l
        rad=max(2,int(.03*u))
        def at(p):
            x,y=int(round(p[0])),int(round(p[1]))
            if not(0<=x<w and 0<=y<h): return -1
            return int(np.bincount(C[max(0,y-rad):y+rad+1,max(0,x-rad):x+rad+1].ravel(),minlength=6).argmax())
        L=lambda p,q,t:p+(q-p)*t
        chest=[]
        for f in (.2,.4):
            m=L(sm,hm,f)
            for g in (0,.45,-.45):
                q=m+g*((J[11]-J[12])*(1-f)+(J[23]-J[24])*f)/2
                if at(q)==4: chest.append(q)
        if not chest: chest=[L(sm,hm,.3)]
        neg=[J[0]]+[q for S,E,Wr in ((11,13,15),(12,14,16)) for q in (L(J[S],J[E],.8),L(J[E],J[Wr],.6),J[Wr]) if at(q) in (2,3)]
        inside=lambda bx:np.mean([bx[0]<=q[0]<=bx[2] and bx[1]<=q[1]<=bx[3] for q in chest])
        sh=[t for t in B if 'shirt' in t[2] and inside(t[1])>=.5]; sh=max(sh,key=lambda t:t[0]) if sh else None
        pn=[t for t in B if 'pants' in t[2] and t[1][3]>hm[1] and t[1][0]<hm[0]<t[1][2]]; pn=max(pn,key=lambda t:t[0]) if pn else None
        M={}; Q={}
        def put(n,r,i=0): M[n]=r[0][i]; Q[n]=float(r[1][i])
        r3=sam(chest,neg,multi=True)
        for i in range(3): put(f'P{i}',r3,i)                      # 가슴 점만: 세 답
        put('P',sam(chest,neg))
        if sh: put('S',sam(box=sh[1])); put('SP',sam(chest,neg,box=sh[1]))   # 상의 상자, 상자+가슴 점
        if pn:
            put('T',sam(box=pn[1]))                               # 하의 상자
            if sh: put('SN',sam(chest,neg+[q for q in [np.array([(pn[1][0]+pn[1][2])/2,pn[1][3]-.05*(pn[1][3]-pn[1][1])])] if q[1]>sh[1][3]],box=sh[1]))
        return dict(M=M,Q=Q,J=J,u=u,C=C,a=a,k=k,o=o,sh=sh,pn=pn,B=B,chest=chest,neg=neg,size=(W,H))
