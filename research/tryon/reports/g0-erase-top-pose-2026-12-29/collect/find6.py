"""python find6.py <Open Images 표 폴더> <출력.json> <이미 본 목록.json>  train 묶음을 validation·test 때와 같은 거르기(find3)로. 사람이 그린 상자 표시만으로 추린다. 도구와 관절 모델은 쓰지 않는다."""
import csv,json,sys,os,hashlib
from collections import defaultdict
D,out=sys.argv[1:3]; SEEN={x['id'] for x in json.load(open(sys.argv[3],encoding='utf8'))}; PER={'/m/04yx4','/m/03bt1vf','/m/01g317'}; KID={'/m/01bl7v','/m/05r655'}; HAND='/m/0k65p'
def lines():
    with open(f'{D}/train-ann.csv',encoding='utf8') as f:
        yield from csv.DictReader(f)
HI={r['ImageID'] for r in lines() if r['LabelName']==HAND}
B=defaultdict(list)
for r in lines():
    if r['ImageID'] in HI: B[r['ImageID']].append((r['LabelName'],float(r['XMin']),float(r['XMax']),float(r['YMin']),float(r['YMax']),r['IsOccluded'],r['IsTruncated'],r['IsGroupOf'],r['IsDepiction'],r['IsInside']))
print('손 표시가 있는 사진',len(HI)); S=[]
for i,b in B.items():
    if i in SEEN or any(x[0] in KID for x in b): continue
    P=[x for x in b if x[0] in PER and x[7]!='1' and x[8]!='1']
    if not P: continue
    m=max(P,key=lambda x:(x[2]-x[1])*(x[4]-x[3])); w,h=m[2]-m[1],m[4]-m[3]
    if h<.55: continue
    H=[x for x in b if x[0]==HAND and m[1]-.02<=(x[1]+x[2])/2<=m[2]+.02 and m[3]<=(x[3]+x[4])/2<=m[4]+.02]
    if len(H)<2: continue
    if min(max(p[1],q[1])-min(p[2],q[2]) for p in H for q in H if p is not q)<0: continue
    S.append(i)
S.sort(key=lambda i:hashlib.sha1(i.encode()).hexdigest()); print('상자 조건을 지난 사진',len(S))
json.dump(S,open(out+'.ids','w'))
F=f'{D}/train-meta.csv'
if os.path.exists(F):
    M={r['ImageID']:r for r in csv.DictReader(open(F,encoding='utf8'))}
    S=[i for i in S if i in M and M[i]['License']=='https://creativecommons.org/licenses/by/2.0/']
    J=[dict(id=i,set='train',t=M[i]['Title'],page=M[i]['OriginalLandingURL'],art=M[i]['Author'],lic='CC BY 2.0',licurl=M[i]['License'],rot=M[i]['Rotation'],url=f"https://s3.amazonaws.com/open-images-dataset/train/{i}.jpg") for i in S]
    json.dump(J,open(out,'w',encoding='utf8'),ensure_ascii=False,indent=0); print('후보',len(J))
