"""python find4.py <Open Images 표 폴더> <출력.json>  train 묶음. 사람이 그린 상자 표시만으로 추린다. 도구와 관절 모델은 쓰지 않는다."""
import csv,json,sys,os,hashlib
from collections import defaultdict
D,out=sys.argv[1:3]; PER={'/m/04yx4','/m/03bt1vf','/m/01g317'}; KID={'/m/01bl7v','/m/05r655'}; HAND='/m/0k65p'
def lines():
    with open(f'{D}/train-ann.csv',encoding='utf8') as f:
        yield from csv.DictReader(f)
HI={r['ImageID'] for r in lines() if r['LabelName']==HAND}
B=defaultdict(list)
for r in lines():
    if r['ImageID'] in HI: B[r['ImageID']].append((r['LabelName'],float(r['XMin']),float(r['XMax']),float(r['YMin']),float(r['YMax']),r['IsOccluded'],r['IsTruncated'],r['IsGroupOf'],r['IsDepiction'],r['IsInside']))
print('손 표시가 있는 사진',len(HI)); S=[]
for i,b in B.items():
    if any(x[0] in KID or x[7]=='1' or x[8]=='1' for x in b): continue
    P=[x for x in b if x[0] in PER]
    if not P: continue
    m=max(P,key=lambda x:(x[2]-x[1])*(x[4]-x[3])); w,h=m[2]-m[1],m[4]-m[3]
    if h<.6: continue
    def same(p): # 같은 사람에 겹쳐 그린 상자
        a=max(0,min(p[2],m[2])-max(p[1],m[1]))*max(0,min(p[4],m[4])-max(p[3],m[3])); return a/((p[2]-p[1])*(p[4]-p[3])+w*h-a)>.6
    if any(p[4]-p[3]>.3 and not same(p) for p in P): continue             # 큰 사람이 한 명뿐
    H=[x for x in b if x[0]==HAND and m[1]-.02<=(x[1]+x[2])/2<=m[2]+.02 and m[3]<=(x[3]+x[4])/2<=m[4]+.02]
    if len(H)!=2 or any(x[6]=='1' for x in H): continue                     # 손 둘, 잘림 표시 없음
    p,q=sorted(H,key=lambda x:x[1])
    if q[1]-p[2]<.2*w: continue                                          # 두 손 사이가 사람 너비의 20% 이상
    S.append(i)
S.sort(key=lambda i:hashlib.sha1(i.encode()).hexdigest()); print('상자 조건을 지난 사진',len(S))
json.dump(S,open(out+'.ids','w'))
F=f'{D}/train-meta.csv'
if os.path.exists(F):
    M={r['ImageID']:r for r in csv.DictReader(open(F,encoding='utf8'))}
    S=[i for i in S if i in M and M[i]['License']=='https://creativecommons.org/licenses/by/2.0/']
    J=[dict(id=i,set='train',t=M[i]['Title'],page=M[i]['OriginalLandingURL'],art=M[i]['Author'],lic='CC BY 2.0',licurl=M[i]['License'],rot=M[i]['Rotation'],url=f"https://s3.amazonaws.com/open-images-dataset/train/{i}.jpg") for i in S]
    json.dump(J,open(out,'w',encoding='utf8'),ensure_ascii=False,indent=0); print('후보',len(J))
