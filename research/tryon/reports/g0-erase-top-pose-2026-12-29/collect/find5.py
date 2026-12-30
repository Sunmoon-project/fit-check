"""python find5.py <COCO annotations 폴더> <출력.json>  사람이 찍은 관절 표시와 라이선스 표시만 쓴다. 우리 도구와 관절 모델은 쓰지 않는다."""
import json,sys,hashlib
from collections import defaultdict
D,out=sys.argv[1:3]; J=[]
for s in ('train2017','val2017'):
    d=json.load(open(f'{D}/person_keypoints_{s}.json')); L={x['id']:x for x in d['licenses']}; A=defaultdict(list)
    for a in d['annotations']: A[a['image_id']].append(a)
    for im in d['images']:
        if L[im['license']]['name']!='Attribution License' or im['height']<600: continue
        P=[a for a in A[im['id']]]
        if any(a['iscrowd'] for a in P): continue
        P.sort(key=lambda a:-a['bbox'][3])
        if not P or P[0]['bbox'][3]<.5*im['height'] or any(a['bbox'][3]>.3*im['height'] for a in P[1:]): continue   # 큰 사람 한 명, 높이 50% 이상
        k=P[0]['keypoints']; K=[k[i:i+3] for i in range(0,51,3)]
        if any(K[i][2]!=2 for i in (0,5,6,7,8,9,10,11,12)): continue                       # 코·어깨·팔꿈치·손목·골반이 모두 보인다고 표시됨
        sw=K[5][0]-K[6][0]; tl=(K[11][1]+K[12][1]-K[5][1]-K[6][1])/2
        if tl<=0 or sw/tl<.4: continue                                                   # 정면: 왼어깨가 화면 오른쪽, 어깨 너비가 몸통 길이의 40% 이상
        if any(K[i][2]>0 and K[i][1]<K[i-2][1]+.5*tl for i in (13,14)): continue          # 무릎이 골반보다 충분히 아래(앉지 않음)
        if not (K[10][0]<K[12][0] and K[9][0]>K[11][0]): continue                        # 두 손목이 양쪽 골반보다 바깥
        i=im['id']; J.append(dict(id=str(i),set=s,page=im['flickr_url'],lic='CC BY 2.0',licurl=L[im['license']]['url'],w=im['width'],h=im['height'],url=im['coco_url']))
J.sort(key=lambda x:hashlib.sha1(x['id'].encode()).hexdigest()); json.dump(J,open(out,'w'),indent=0); print('후보',len(J))
