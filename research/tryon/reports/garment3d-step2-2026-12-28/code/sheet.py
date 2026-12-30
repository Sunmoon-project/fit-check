"""python sheet.py out.jpg cols scale img.png ... : labelled contact sheet"""
import sys, os
from PIL import Image, ImageDraw, ImageFont
out, cols, sc = sys.argv[1], int(sys.argv[2]), float(sys.argv[3]); fs = sys.argv[4:]; I = [Image.open(f).convert('RGB') for f in fs]; w, h = int(I[0].width*sc), int(I[0].height*sc)
S = Image.new('RGB', (w*cols, (h+22)*((len(I)+cols-1)//cols)), 'white'); d = ImageDraw.Draw(S)
for k, i in enumerate(I): x, y = k % cols*w, k//cols*(h+22); S.paste(i.resize((w, h), Image.LANCZOS), (x, y+22)); d.text((x+6, y+4), os.path.basename(fs[k]).replace('_front.png', ''), fill='black', font=ImageFont.load_default(14))
S.save(out, quality=90)
