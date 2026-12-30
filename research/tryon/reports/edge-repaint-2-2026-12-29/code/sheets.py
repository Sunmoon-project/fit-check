"""비교 그림. python sheets.py all|hands|sides"""
import sys
from region import *
from sheet import view
SETS=('orig','before','R1_S100','GRAY','BLUR'); R1=os.path.join(os.path.dirname(N),'edge-repaint-2026-12-29')   # R1 = 1차 결과(강도 1.0), 읽기만
def get(k,cm,s): return Image.open(path(k) if s=='orig' else f'{N}/before/{k}_{cm:+d}.png' if s=='before' else f'{R1}/after/S100/{k}_{cm:+d}.png' if s=='R1_S100' else f'{N}/after/{s}/{k}_{cm:+d}.png').convert('RGB')
def row(ims,label,h):
    v=[i.resize((max(1,int(i.width*h/i.height)),h),Image.LANCZOS) for i in ims]; r=Image.new('RGB',(sum(i.width+5 for i in v),h+18)); x=0
    for i,s in zip(v,SETS): r.paste(i,(x,18)); ImageDraw.Draw(r).text((x+3,3),f'{label} {s}',fill=(255,255,0)); x+=i.width+5
    return r
def stack(rs,f,cols=1):
    n=-(-len(rs)//cols); C=[rs[i*n:(i+1)*n] for i in range(cols)]; ws=[max(r.width for r in c) for c in C if c]; o=Image.new('RGB',(sum(ws)+10*len(ws),max(sum(r.height for r in c) for c in C if c))); x=0
    for c,w in zip(C,ws):
        y=0
        for r in c: o.paste(r,(x,y)); y+=r.height
        x+=w+10
    o.save(f,quality=90); print(f,o.size)
if __name__=='__main__':
    m=sys.argv[1]
    if m=='all': stack([row([view(k,get(k,cm,s),520) for s in SETS],f'{k}_{cm:+d}',520) for k in FRONT for cm in CMS],f'{N}/all.jpg',2)
    if m=='hands':
        os.makedirs(f'{N}/zoom',exist_ok=True)
        for k in FRONT:
            pc=A[k]['pc']; top=load(k); rs=[]; g=geom(k,3)[2]; y0=g['oy']+g['y0']; ps=[p for p in HANDS[k]['h'] if max(y for _,y in p)>y0]
            for cm in CMS:
                for i,p in enumerate(ps):
                    xs=[q[0] for q in p]; ys=[q[1] for q in p]; e=2.2*pc; W_,H_=Image.open(path(k)).size; b=(max(0,int(min(xs)-e)),max(0,int(min(ys)-e)),min(W_,int(max(xs)+e)),min(H_,int(max(ys)+e))); rs.append(row([get(k,cm,s).crop(b) for s in SETS],f'{k}_{cm:+d} h{i+1}',480))
            stack(rs,f'{N}/zoom/hands_{k}.jpg')
    if m=='sides':
        os.makedirs(f'{N}/zoom',exist_ok=True)
        for k in FRONT:
            rs=[]
            for cm in CMS:
                R,d,g,_=region(k,cm); b,_s=crop(R,g['pc']); rs.append(row([get(k,cm,s).crop(b) for s in SETS],f'{k}_{cm:+d}',620))
            stack(rs,f'{N}/zoom/sides_{k}.jpg')
