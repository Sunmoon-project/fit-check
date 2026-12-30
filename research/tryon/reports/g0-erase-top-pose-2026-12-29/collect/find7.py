"""python find7.py <Open Images 표 폴더> <출력.json> <이미 본 목록.json...>  train 전체에서 온몸이 잘리지도 가려지지도 않았다고 사람이 표시한 한 사람. 도구와 관절 모델은 쓰지 않는다."""
import csv,json,sys,hashlib
from collections import defaultdict
D,out=sys.argv[1:3]; SEEN={x['id'] for f in sys.argv[3:] for x in json.load(open(f,encoding='utf8'))}
PER={'/m/04yx4','/m/03bt1vf','/m/01g317'}; KID={'/m/01bl7v','/m/05r655'}; B=defaultdict(list)
for r in csv.reader(open(f'{D}/train-ann.csv',encoding='utf8')):
    if r[2] in PER or r[2] in KID: B[r[0]].append(r)
S=[]
for i,b in B.items():
    if i in SEEN or any(r[2] in KID or r[10]=='1' or r[11]=='1' or r[12]=='1' for r in b): continue
    Q=[(float(r[4]),float(r[5]),float(r[6]),float(r[7]),r[8],r[9]) for r in b]; m=max(Q,key=lambda q:(q[1]-q[0])*(q[3]-q[2])); w,h=m[1]-m[0],m[3]-m[2]
    if h<.65 or not .45<=w/h<=1.3 or m[4]!='0' or m[5]!='0': continue
    def same(p):
        a=max(0,min(p[1],m[1])-max(p[0],m[0]))*max(0,min(p[3],m[3])-max(p[2],m[2])); return a/((p[1]-p[0])*(p[3]-p[2])+w*h-a)>.6
    if any(p[3]-p[2]>.25 and not same(p) for p in Q): continue
    S.append(i)
print('상자 조건',len(S)); W=set(S); M={}
for r in csv.DictReader(open(f'{D}/train-meta.csv',encoding='utf8')):
    if r['ImageID'] in W and r['License']=='https://creativecommons.org/licenses/by/2.0/': M[r['ImageID']]=r
J=[dict(id=i,set='train',t=M[i]['Title'],page=M[i]['OriginalLandingURL'],art=M[i]['Author'],lic='CC BY 2.0',licurl=M[i]['License'],rot=M[i]['Rotation'],url=f"https://s3.amazonaws.com/open-images-dataset/train/{i}.jpg") for i in sorted(M,key=lambda i:hashlib.sha1(i.encode()).hexdigest())]
json.dump(J,open(out,'w',encoding='utf8'),ensure_ascii=False,indent=0); print('후보',len(J))
