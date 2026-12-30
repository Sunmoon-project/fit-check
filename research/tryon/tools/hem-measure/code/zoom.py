"""python zoom.py 자리폴더 id... : 틀린 장을 확대해 원본과 겹친 그림을 나란히 (분홍 = 기준값, 노랑 = 도구 값) -> ../zoom/"""
import sys,os,csv,json,pickle
from PIL import Image,ImageDraw
O=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); R=os.path.dirname(O); L={a['id']:a for a in json.load(open(f'{O}/lists.json',encoding='utf-8'))}; Q={q['id']:q for q in csv.DictReader(open(f'{O}/result.csv',encoding='utf-8-sig'))}
for k in sys.argv[2:]:
    a,q=L[k],Q[k]; cm=a['cm_per_px']; im=Image.open(f"{R}/{a['file']}").convert('RGB'); o=im.copy(); r=pickle.load(open(f'{sys.argv[1]}/{k}.pkl','rb')); m=Image.fromarray(r['m'].astype('uint8')*110); m=m.resize((round(m.width/r['k']),round(m.height/r['k']))); im.paste((0,255,0),(int(r['o'][0]),int(r['o'][1])),m)
    y=(float(q['ref_cm'])+float(q['tool_cm']))/2/cm; x=r['o'][0]+m.width/2; h=11/cm; w=24/cm; b=tuple(int(v) for v in (max(0,x-w),max(0,y-h),min(im.width,x+w),min(im.height,y+h))); z=900/(b[2]-b[0]); C=[i.crop(b).resize((900,round((b[3]-b[1])*z)),Image.LANCZOS) for i in (o,im)]; d=ImageDraw.Draw(C[1])
    for v,c in ((q['ref_cm'],(255,0,200)),(q['tool_cm'],(255,230,0))): t=(float(v)/cm-b[1])*z; d.line([(0,t),(900,t)],fill=c,width=2)
    T=Image.new('RGB',(1810,C[0].height),'white'); T.paste(C[0],(0,0)); T.paste(C[1],(910,0)); T.save(f'{O}/zoom/{k}.jpg',quality=90)
