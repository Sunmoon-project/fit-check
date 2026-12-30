"""완성 그림에서 밑단을 다시 잰다. 목표 cm 와 변형 코드는 읽지 않는다. python measure.py T|P 결과폴더 out.csv
A: 옷 색/아래 색(원본에서 배움)이 가장 잘 나뉘는 줄. B: 위아래 색이 가장 크게 바뀌는 줄. 세로줄마다 원본과의 차이를 구해 가운데값."""
import csv, sys
from concurrent.futures import ProcessPoolExecutor
from annot import *
from scipy import ndimage as nd
CM=(-3,0,3,6)
def feat(im): a=np.asarray(im.convert('RGB'),float); return np.stack([a.mean(-1),a[...,0]-a[...,1],a[...,2]-a[...,1]],-1)
def hist(v): 
    q=np.clip([(v[:,0]//12),(v[:,1]+128)//12,(v[:,2]+128)//12],0,21).astype(int); h=np.zeros((22,22,22)); np.add.at(h,tuple(q),1); return nd.gaussian_filter(h/len(v),1)+1e-5
def one(a):
    k,d=a; g=load(k); pc=g['pc']; hem=np.array(A[k]['hem'],float); im=[Image.open(path(k)) if c==0 else Image.open(f'{d}/{k}_{c:+d}.png') for c in CM]; W,H=im[0].size
    w=hem[-1,0]-hem[0,0]; xs=np.arange(int(hem[0,0]+.1*w),int(hem[-1,0]-.1*w),max(1,int(.25*pc))); hy=np.interp(xs,hem[:,0],hem[:,1]); fr=g['front']
    ok=[not fr[int(y-6.5*pc):int(min(H,y+9.5*pc)),max(0,x-int(.4*pc)):x+int(.4*pc)+1].any() for x,y in zip(xs,hy)]
    if sum(ok)<8: ok=[not fr[int(y-4*pc):int(min(H,y+7*pc)),x].any() for x,y in zip(xs,hy)]
    xs,hy=xs[ok],hy[ok]; f0=feat(im[0]); s=max(1,int(.12*pc)); up=np.concatenate([f0[int(y-6*pc):int(y-.4*pc),x-s:x+s+1].reshape(-1,3) for x,y in zip(xs,hy)]); dn=np.concatenate([f0[int(y+.4*pc):int(min(H,y+9*pc)),x-s:x+s+1].reshape(-1,3) for x,y in zip(xs,hy)])
    llr=np.log(hist(up)/hist(dn)); RA=[];RB=[]
    for m in im:
        f=feat(m); a=np.asarray(m.convert('RGB'),float); ra=[];rb=[]
        for x,y in zip(xs,hy):
            y0,y1=int(y-6*pc),int(min(H,y+9*pc)); v=f[y0:y1,x-s:x+s+1]; q=np.clip([(v[...,0]//12),(v[...,1]+128)//12,(v[...,2]+128)//12],0,21).astype(int); L=np.clip(llr[tuple(q)],-3,3).mean(1); ra.append(np.argmax(np.r_[0,np.cumsum(L)])-(y-y0))
            p=a[y0:y1,x-s:x+s+1].mean(1); n=max(3,int(.6*pc)); c=np.cumsum(np.r_[np.zeros((1,3)),p],0); t=np.arange(n,len(p)-n); rb.append(t[np.argmax(np.linalg.norm((c[t]-c[t-n]-c[t+n]+c[t])/n,axis=1))]-(y-y0))
        RA.append(ra);RB.append(rb)
    RA,RB=np.array(RA)/pc,np.array(RB)/pc; e0=float(np.abs(RA[1]).mean()); rows=[]
    for i,c in enumerate(CM):
        sa,sb=float(np.median(RA[i]-RA[1])),float(np.median(RB[i]-RB[1])); a0=np.asarray(im[1].convert('RGB'),int); a1=np.asarray(im[i].convert('RGB'),int); df=np.abs(a1-a0).max(-1)>0; r=max(1,int(round(.3*pc)))
        er=lambda m:nd.binary_erosion(m,iterations=r); hin=int((df&er(g['hands'])).sum()); fa=int((df&er(g['face'])).sum()); edge=int((df&g['hands']).sum())
        rows.append(dict(photo=k,group=A[k]['grp'],cm=c,A=round(sa,2),B=round(sb,2),orig_tool_err=round(e0,2),columns=len(xs),face_changed_px=fa,hand_inner_changed_px=hin,hand_all_changed_px=edge,hand_px=int(g['hands'].sum())))
    return rows
if __name__=='__main__':
    ks=TEST if sys.argv[1]=='T' else PRAC
    with ProcessPoolExecutor(4) as e: R=[r for q in e.map(one,[(k,sys.argv[2]) for k in ks]) for r in q]
    with open(sys.argv[3],'w',newline='',encoding='utf-8-sig') as f: w=csv.DictWriter(f,R[0].keys()); w.writeheader(); w.writerows(R)
    for k in ks:
        v=[r for r in R if r['photo']==k]; print(k,'원본 오차',v[0]['orig_tool_err'],'줄',v[0]['columns'],'A',[r['A'] for r in v],'B',[r['B'] for r in v],'손안',[r['hand_inner_changed_px'] for r in v],'얼굴',[r['face_changed_px'] for r in v])
