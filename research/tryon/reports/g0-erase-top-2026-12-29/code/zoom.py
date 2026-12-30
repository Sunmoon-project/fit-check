"""python zoom.py <사진 폴더> <결과 폴더...>  원본 | 지운 자리(분홍) 확대"""
import json,numpy as np,glob,sys
from PIL import Image,ImageOps
for d in sys.argv[2:]:
    for n,r in json.load(open(d+'/run.json',encoding='utf8' if 0 else None)).items():
        if not r: continue
        im=ImageOps.exif_transpose(Image.open(glob.glob(f'{sys.argv[1]}/{n}.*')[0])).convert('RGB'); m=np.asarray(Image.open(f'{d}/{n}.png'))>127; a=np.asarray(im).copy(); a[m]=(255,0,255)
        J=np.array(r['J']); t=r['tl']; x=J[[0,11,12,13,14,15,16,23,24],0]; b=(int(max(0,x.min()-.35*t)),int(max(0,J[0][1]-.45*t)),int(min(im.width,x.max()+.35*t)),int(min(im.height,r['line']+.25*t)))
        o=Image.new('RGB',(1400,1000))
        for k,z in enumerate((im,Image.fromarray(a))): o.paste(ImageOps.contain(z.crop(b),(700,1000)),(k*700,0))
        o.save(f'{d}/{n}_z.jpg')
