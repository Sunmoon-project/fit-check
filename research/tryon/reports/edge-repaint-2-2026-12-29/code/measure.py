"""저장된 PNG 를 다시 읽어 잰다. python measure.py 결과.csv   (before, after/GRAY, after/BLUR)
밑단: 원본 밑단 띠(-2.0~+0.6cm)를 세로줄마다 그림에서 다시 찾는다(정규화 상관). 목표 cm 은 오차를 셀 때만 쓴다."""
import csv, sys
from concurrent.futures import ProcessPoolExecutor
from region import *
def de00(a,b):
    L1,a1,b1=a; L2,a2,b2=b; C1,C2=np.hypot(a1,b1),np.hypot(a2,b2); Cm=(C1+C2)/2; G=.5*(1-np.sqrt(Cm**7/(Cm**7+25.**7))); a1p,a2p=(1+G)*a1,(1+G)*a2; c1,c2=np.hypot(a1p,b1),np.hypot(a2p,b2); h1,h2=np.degrees(np.arctan2(b1,a1p))%360,np.degrees(np.arctan2(b2,a2p))%360
    dL,dC=L2-L1,c2-c1; dh=0 if c1*c2==0 else (h2-h1+180)%360-180; dH=2*np.sqrt(c1*c2)*np.sin(np.radians(dh/2)); Lm,cm=(L1+L2)/2,(c1+c2)/2; hm=h1+h2 if c1*c2==0 else ((h1+h2)/2 if abs(h1-h2)<=180 else ((h1+h2+360)/2 if h1+h2<360 else (h1+h2-360)/2))
    T=1-.17*np.cos(np.radians(hm-30))+.24*np.cos(np.radians(2*hm))+.32*np.cos(np.radians(3*hm+6))-.2*np.cos(np.radians(4*hm-63)); SL=1+.015*(Lm-50)**2/np.sqrt(20+(Lm-50)**2); SC=1+.045*cm; SH=1+.015*cm*T; RT=-2*np.sqrt(cm**7/(cm**7+25.**7))*np.sin(np.radians(60*np.exp(-((hm-275)/25)**2)))
    return float(np.sqrt((dL/SL)**2+(dC/SC)**2+(dH/SH)**2+RT*dC/SC*dH/SH))
def lab(rgb): return cv2.cvtColor((np.asarray(rgb,np.float32)/255).reshape(1,-1,3),cv2.COLOR_RGB2LAB)[0]
def hem(orig,im,x,y,pc):
    s=max(1,int(.15*pc)); n0,n1=int(round(2*pc)),int(round(.6*pc)); y=int(round(y)); t=orig[y-n0:y+n1,x-s:x+s+1].mean(1); best=(-9,0)
    t=t-t.mean(0); tn=np.sqrt((t**2).sum())+1e-6
    for q in range(-int(6*pc),int(6*pc)+1):
        a=y-n0+q; v=im[a:a+n0+n1,x-s:x+s+1].mean(1) if a>=0 else np.zeros((0,3))
        if len(v)<len(t): continue
        v=v-v.mean(0); c=(t*v).sum()/(tn*np.sqrt((v**2).sum())+1e-6); 
        if c>best[0]: best=(c,q)
    return best[1]/pc
def one(a):
    k,cm=a; n=f'{k}_{cm:+d}'; R,d,g,q=region(k,cm); pc=g['pc']; orig=d['img'].astype(float); H=np.array(A[k]['hem'],float); w=H[-1,0]-H[0,0]; hand,face,fr=d['hands'],d['face'],d['front']; Hh=orig.shape[0]
    xs=np.arange(int(H[0,0]+.3*pc),int(H[-1,0]-.3*pc),max(1,int(.25*pc))); hy=np.interp(xs,H[:,0],H[:,1]); ok=[not fr[int(y-5.5*pc):int(min(Hh,y+4*pc)),max(0,x-int(.4*pc)):x+int(.4*pc)+1].any() for x,y in zip(xs,hy)]; xs,hy=xs[ok],hy[ok]
    edge=(xs<H[0,0]+1.5*pc)|(xs>H[-1,0]-1.5*pc); sh=garment(g,fr.shape,fr); er=lambda m,c:cv2.erode(m.astype(np.uint8),cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(2*max(1,int(c*pc))+1,)*2))>0
    G=er(sh,.2)&R; X=np.arange(fr.shape[1])[None]; mid=(H[0,0]+H[-1,0])/2; ring=(cv2.distanceTransform((~hand).astype(np.uint8),cv2.DIST_L2,5)<=.7*pc)&~hand&R; before=np.asarray(Image.open(f'{N}/before/{n}.png').convert('RGB'),float); rows=[]
    inn=cv2.distanceTransform((R|hand|face).astype(np.uint8),cv2.DIST_L2,5)/pc; lip=R&(inn>.25)&(inn<.5); YY,XX=np.mgrid[0:fr.shape[0],0:fr.shape[1]]; hx=np.interp(XX[0],H[:,0],H[:,1])+cm*pc; low=(YY>hx+.4*pc)&(YY<hx+1.5*pc)&(XX>H[0,0]+1.5*pc)&(XX<H[-1,0]-1.5*pc)&~fr
    for s in('before','GRAY','BLUR'):
        f=f'{N}/before/{n}.png' if s=='before' else f'{N}/after/{s}/{n}.png'
        if not os.path.exists(f): continue
        im=np.asarray(Image.open(f).convert('RGB'),float); v=np.array([hem(orig,im,x,y,pc) for x,y in zip(xs,hy)]); c=float(np.median(v[~edge])) if (~edge).any() else float('nan'); e=float(np.median(v[edge])) if edge.any() else float('nan')
        t=[];wt=[]   # 3cm 높이 × 왼/오른쪽 칸마다 평균색의 차이
        for side in(0,1):
            m=G&((X<mid) if side==0 else (X>=mid)); ys=np.where(m.any(1))[0]
            for y0 in range(ys.min(),ys.max()+1,int(3*pc)) if len(ys) else []:
                mm=np.zeros_like(m); mm[y0:y0+int(3*pc)]=m[y0:y0+int(3*pc)]
                if mm.sum()<.5*pc*pc: continue
                t.append(de00(lab(before[mm]).mean(0),lab(im[mm]).mean(0))); wt.append(int(mm.sum()))
        df=np.abs(im-orig).max(-1)
        rows.append(dict(set=s,photo=k,cm=cm,hem_center_cm=round(c,3),hem_err_cm=round(abs(c-cm),3),hem_within_0p5=round(float((np.abs(v[~edge]-cm)<=.5).mean()),2),hem_edge_cm=round(e,3),hem_edge_err_cm=round(abs(e-cm),3),n_center=int((~edge).sum()),n_edge=int(edge.sum()),
            cloth_dE00=round(float(np.average(t,weights=wt)),2),cloth_dE00_max_tile=round(max(t),2),hand_inner_changed_px=int(((df>0)&hand).sum()),face_changed_px=int(((df>0)&face).sum()),hand_ring_mean_diff=round(float(df[ring].mean()),1) if ring.any() else 0,outside_changed_px=int(((np.abs(im-before).max(-1)>0)&~R&~cv2.dilate(hand.astype(np.uint8),np.ones((3,3),np.uint8)).astype(bool)).sum()),seam_step=round(float(np.abs((im-before)[lip].reshape(-1,3)).mean()),2),under_hem_dE00=round(de00(lab(before[low]).mean(0),lab(im[low]).mean(0)),2) if low.any() else 0,repaint_mean_diff=round(float(np.abs(im-before)[R].mean()),2)))
    return rows
if __name__=='__main__':
    with ProcessPoolExecutor(3) as e: Rr=[r for q in e.map(one,[(k,c) for k in FRONT for c in CMS]) for r in q]
    with open(sys.argv[1],'w',newline='',encoding='utf-8-sig') as f: w=csv.DictWriter(f,Rr[0].keys()); w.writeheader(); w.writerows(Rr)
    for r in Rr: print(*r.values())
    for s in('before','GRAY','BLUR'):
        q=[r for r in Rr if r['set']==s]
        if q: print(s,len(q),'밑단 평균',round(np.mean([r['hem_err_cm'] for r in q]),3),'최대',max(r['hem_err_cm'] for r in q),'가장자리 최대',np.nanmax([r['hem_edge_err_cm'] for r in q]),'색 최대',max(r['cloth_dE00'] for r in q),'칸 최대',max(r['cloth_dE00_max_tile'] for r in q),'손안',sum(r['hand_inner_changed_px']>0 for r in q),'얼굴',sum(r['face_changed_px']>0 for r in q),'밖',sum(r['outside_changed_px'] for r in q))
