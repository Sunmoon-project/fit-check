import sys,glob
from PIL import Image,ImageDraw
out,cols,cw=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]); fs=sys.argv[4:]; T=[]
for f in fs:
    i=Image.open(f).convert('RGB'); i=i.resize((cw,round(i.height*cw/i.width))); ImageDraw.Draw(i).text((4,4),f.replace('\\','/').split('/')[-1][:20],fill=(255,0,0),font_size=18); T.append(i)
rows=[T[i:i+cols] for i in range(0,len(T),cols)]; H=sum(max(t.height for t in r) for r in rows); S=Image.new('RGB',(cols*cw,H)); y=0
for r in rows:
    for j,t in enumerate(r): S.paste(t,(j*cw,y))
    y+=max(t.height for t in r)
S.save(out,quality=85)
