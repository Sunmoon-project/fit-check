"""python find3.py <Open Images 표 폴더> <출력.json>  사람이 그린 상자 표시만으로 후보를 추리고 차례를 정한다. 도구와 관절 모델은 쓰지 않는다."""
import csv,json,sys,hashlib
from collections import defaultdict
D,out=sys.argv[1:3]; PER={'/m/04yx4','/m/03bt1vf','/m/01g317'}; KID={'/m/01bl7v','/m/05r655'}; HAND='/m/0k65p'
B=defaultdict(list)
for s in ('validation','test'):
    for r in csv.DictReader(open(f'{D}/{s}-annotations-bbox.csv')):
        if r['LabelName'] in PER|KID|{HAND}: B[r['ImageID']].append((r['LabelName'],float(r['XMin']),float(r['XMax']),float(r['YMin']),float(r['YMax']),r['IsGroupOf'],r['IsDepiction']))
S=[]
for i,b in B.items():
    if any(x[0] in KID for x in b): continue
    P=[x for x in b if x[0] in PER and x[5]!='1' and x[6]!='1']
    if not P: continue
    m=max(P,key=lambda x:(x[2]-x[1])*(x[4]-x[3])); w,h=m[2]-m[1],m[4]-m[3]
    if h<.55: continue                                   # 주인공이 사진 높이의 55% 이상
    H=[x for x in b if x[0]==HAND and m[1]-.02<=(x[1]+x[2])/2<=m[2]+.02 and m[3]<=(x[3]+x[4])/2<=m[4]+.02]
    if len(H)<2: continue                                # 주인공 상자 안에 손 상자 둘 이상
    if min(max(p[1],q[1])-min(p[2],q[2]) for p in H for q in H if p is not q)<0: continue   # 두 손 상자가 옆으로 겹치지 않음
    S.append(i)
M={}
for s in ('validation','test'):
    for r in csv.DictReader(open(f'{D}/{s}-images-with-rotation.csv',encoding='utf8')):
        M[r['ImageID']]=r
S=[i for i in S if i in M and M[i]['License']=='https://creativecommons.org/licenses/by/2.0/']; S.sort(key=lambda i:hashlib.sha1(i.encode()).hexdigest())
J=[dict(id=i,set=M[i]['Subset'],t=M[i]['Title'],page=M[i]['OriginalLandingURL'],art=M[i]['Author'],lic='CC BY 2.0',licurl=M[i]['License'],rot=M[i]['Rotation'],url=f"https://s3.amazonaws.com/open-images-dataset/{M[i]['Subset']}/{i}.jpg") for i in S]
json.dump(J,open(out,'w',encoding='utf8'),ensure_ascii=False,indent=0); print('후보',len(J))
