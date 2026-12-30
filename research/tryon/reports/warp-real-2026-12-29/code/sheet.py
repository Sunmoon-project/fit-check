"""원본·-3·+3·+6 을 나란히. python sheet.py 결과폴더 out.jpg 세로픽셀 사진..."""
import sys
from annot import *
def view(k,im,h,full=True):
    a=A[k]; y=[p[1] for p in a['hem']]; pc=a['pc']; xs=[p[0] for q in('L','R','hem') for p in a[q]]; y0=a['top']-6*pc if full else a['top']+.45*(min(y)-a['top'])
    b=(max(0,int(min(xs)-(16 if full else 7)*pc)),max(0,int(y0)),min(im.width,int(max(xs)+(16 if full else 7)*pc)),min(im.height,int(max(y)+(20 if full else 11)*pc))); im=im.crop(b); z=h/im.height; return im.resize((int(im.width*z),h),Image.LANCZOS)
if __name__=='__main__':
    d,out,h=sys.argv[1],sys.argv[2],int(sys.argv[3]); full=sys.argv[4]=='full'; rows=[]
    for k in sys.argv[5:]:
        v=[view(k,Image.open(p).convert('RGB'),h,full) for p in (path(k),*(f'{d}/{k}_{c}.png' for c in('-3','+3','+6')))]; W=Image.new('RGB',(sum(i.width+4 for i in v),h+16)); x=0
        for i,n in zip(v,('orig','-3','+3','+6')): W.paste(i,(x,16)); ImageDraw.Draw(W).text((x+3,2),f'{k} {n}',fill=(255,255,0)); x+=i.width+4
        rows.append(W)
    o=Image.new('RGB',(max(r.width for r in rows),sum(r.height for r in rows))); y=0
    for r in rows: o.paste(r,(0,y)); y+=r.height
    o.save(out,quality=92); print(o.size)
