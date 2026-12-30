"""python find2.py <일 폴더>  Commons 분류만으로 후보 차례를 정한다. 도구(erase.py)와 관절 모델은 쓰지 않는다."""
import urllib.request,urllib.parse,urllib.error,json,re,time,sys,hashlib
UA={'User-Agent':'research-image-check/1.0'}; W=sys.argv[1]
# (분류, 아래 분류를 몇 단계까지)
C=[('People standing with both arms hanging',2),('Standing men looking at viewer',1),('Standing women looking at viewer',1),('People standing with both arms hanging',2),('Portrait photographs of standing men',1),('Portrait photographs of standing women',1),('Photographs of standing men',0),('Photographs of standing women',0),('Men smiling while standing',0),('Women smiling while standing',0),('Men standing outdoors',0),('Women standing outdoors',0),('Men standing indoors',0),('Women standing indoors',0),('Standing men by country',1),('Standing women by country',1),('Men standing',0),('Women standing',0),('Men standing with raised arms',0),('Women standing with raised arms',0),('Clothed women standing',0),('People standing in front of walls',1),('Sportspeople standing',1),('People standing',0)]
BAD=re.compile(r'nude|naked|barefoot|topless|bikini|lingerie|body painting| in art|painting|drawing|statue|sculpture|children|boys|girls|teenage|behind|crossed|clasped|urinat|swimwear|underwear|\b1[5-9]\d\d|19th|18th|by name',re.I)
def api(**q):
    for k in range(6):
        try:
            d=json.load(urllib.request.urlopen(urllib.request.Request('https://commons.wikimedia.org/w/api.php?'+urllib.parse.urlencode(dict(action='query',format='json',maxlag=5)|q),headers=UA),timeout=40))
            if 'error' not in d: return d
            print(d['error'].get('code'),flush=True); time.sleep(10)
        except urllib.error.HTTPError as e: w=int(e.headers.get('Retry-After') or 15); print(e.code,w,flush=True); time.sleep(w)
        except Exception as e: print(type(e).__name__,flush=True); time.sleep(5)
    return {}
def subs(c,dep):
    r=[c]
    if dep:
        d=api(list='categorymembers',cmtitle='Category:'+c,cmtype='subcat',cmlimit=200); time.sleep(.6)
        for x in d.get('query',{}).get('categorymembers',[]):
            t=x['title'][9:]
            if not BAD.search(t): r+=subs(t,dep-1)
    return r
def files(c):
    L=[]; cont={}
    while True:
        d=api(generator='categorymembers',gcmtitle='Category:'+c,gcmtype='file',gcmlimit=50,prop='imageinfo',iiprop='url|size|extmetadata|sha1',iiurlwidth=330,iiextmetadatafilter='LicenseShortName|LicenseUrl|Artist|DateTimeOriginal',**cont)
        for p in d.get('query',{}).get('pages',{}).values():
            i=p.get('imageinfo',[{}])[0]
            if not i: continue
            m=i.get('extmetadata',{}); g=lambda k:re.sub('<[^>]+>','',m.get(k,{}).get('value','')).strip(); dt=re.search(r'(1[5-9]|20)\d\d',g('DateTimeOriginal'))
            if i['height']<600 or i['height']<i['width']*1.1 or not re.match(r'(CC0|CC BY \d|Public domain)',g('LicenseShortName')) or not re.search(r'\.jpe?g$',p['title'],re.I) or (dt and int(dt.group())<1990) or not i.get('thumburl'): continue
            L.append(dict(t=p['title'],url=i['url'],th=i['thumburl'],w=i['width'],h=i['height'],sha1=i['sha1'],lic=g('LicenseShortName'),licurl=g('LicenseUrl'),art=g('Artist')[:80],page=i['descriptionurl'],q=c))
        cont=d.get('continue') or {}; time.sleep(.8)
        if not cont: return L
F={}; G=[]; key=lambda x:hashlib.sha1(x['t'].encode()).hexdigest()
for c,dep in C:
    if any(g[0]==c for g in G): G.append(next(g for g in G if g[0]==c)); continue
    L=[]
    for s in dict.fromkeys(subs(c,dep)):
        if s not in F: F[s]=files(s)
        L+=F[s]
    L=sorted({x['t']:x for x in L}.values(),key=key); G.append((c,L)); print(c,len(L),flush=True)
seen=set(json.load(open(f'{W}/used.json',encoding='utf8'))); S=[]; pos=[0]*len(G)
its=[iter(L) for _,L in G]; done=set()
while len(done)<len(its):          # 분류마다 한 장씩 돌아가며
    for k,it in enumerate(its):
        for x in it:
            u=urllib.parse.unquote(x['page'])
            if u not in seen: seen.add(u); S.append(x); break
        else: done.add(k)
json.dump(S,open(f'{W}/n.json','w',encoding='utf8'),ensure_ascii=False,indent=0); print('후보',len(S))
