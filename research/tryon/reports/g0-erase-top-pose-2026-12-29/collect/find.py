"""python find.py <시작 쪽> <출력.json> <일 폴더>  후보 목록을 정한 순서로 만든다. 도구(erase.py)와 관절 모델은 쓰지 않는다."""
import urllib.request,urllib.parse,urllib.error,json,re,time,sys,glob
from concurrent.futures import ThreadPoolExecutor
UA={'User-Agent':'research-image-check/1.0'}; page=int(sys.argv[1]); out=sys.argv[2]
OV='''full length portrait man standing|full length portrait woman standing|man standing arms at sides|woman standing arms at sides|outfit of the day|wardrobe remix|what I wore today|my outfit full length|standing man t-shirt jeans|standing woman t-shirt jeans|man long sleeve shirt standing|woman sweater jeans standing|man polo shirt standing|striped shirt standing|plaid shirt man standing|floral blouse standing|hawaiian shirt man standing|kurta man standing|salwar kameez woman standing|tunic leggings outfit|african man standing portrait|african woman standing portrait|asian man standing portrait|asian woman standing portrait|indian man standing portrait|plus size outfit|weight loss progress standing|new shirt standing|soccer player standing jersey|farmer standing field portrait|volunteer standing t-shirt|street portrait man standing|street portrait woman standing|street style full body'''.split('|')
CC='''Standing men|Standing women|Standing people|Men standing|Women standing|Full-length portraits of men|Full-length portraits of women|Full-length portrait photographs|Men wearing T-shirts|Women wearing T-shirts|Men wearing shirts|Women wearing blouses|Men wearing sweaters|Women wearing sweaters|Kurtas|Shalwar kameez|Men wearing jeans|Women wearing jeans|Arms akimbo|People with outstretched arms'''.split('|')
CS='''man standing full length t-shirt|woman standing full length t-shirt|man standing full body shirt|woman standing full body blouse|man standing sweater full length|woman standing sweater full length|man standing portrait village|woman standing portrait village|footballer standing jersey full length|fashion model casual standing front'''.split('|')
def get(u,n=5):
    for k in range(n):
        try: return json.load(urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=40))
        except urllib.error.HTTPError as e:
            w=min(65,int(e.headers.get('Retry-After') or 15)); print(e.code,w,u[-60:],flush=True)
            if e.code in (400,401,404): return {}
            time.sleep(w)
        except Exception as e: print(type(e).__name__,flush=True); time.sleep(5)
    return {}
def ov(q):
    d=get('https://api.openverse.org/v1/images/?'+urllib.parse.urlencode(dict(q=q,license='cc0,pdm,by',source='flickr,wikimedia',aspect_ratio='tall',mature='false',page_size=20,page=page))); L=[]
    for x in d.get('results',[]):
        L.append(dict(t=x['title'] or '',url=x['url'],id=x['id'],w=x.get('width'),h=x.get('height'),lic=(x['license']+' '+(x.get('license_version') or '')).upper(),licurl=x.get('license_url'),art=(x.get('creator') or '')[:80],page=x.get('foreign_landing_url'),src=x.get('source'),q='OV:'+q))
    print(q,len(L),flush=True); time.sleep(3.2); return L
def cm(kind,q):
    base=dict(action='query',format='json',maxlag=5,prop='imageinfo',iiprop='url|size|extmetadata|sha1',iiurlwidth=330,iiextmetadatafilter='LicenseShortName|LicenseUrl|Artist|DateTimeOriginal')
    a=dict(generator='categorymembers',gcmtitle='Category:'+q,gcmtype='file',gcmlimit=50) if kind=='cat' else dict(generator='search',gsrsearch=q+' filemime:jpeg fileh:>900 -painting -statue -nude -child -girl -boy',gsrnamespace=6,gsrlimit=50,gsroffset=50*(page-1))
    L=[]; cont={}
    for r in range(page if kind=='cat' else 1):
        d=get('https://commons.wikimedia.org/w/api.php?'+urllib.parse.urlencode(base|a|cont)); P=sorted(d.get('query',{}).get('pages',{}).values(),key=lambda p:p.get('index',0) if kind!='cat' else p['title']); L=[]
        cont=d.get('continue') or {}
        for p in P:
            i=p.get('imageinfo',[{}])[0]
            if not i: continue
            m=i.get('extmetadata',{}); g=lambda k:re.sub('<[^>]+>','',m.get(k,{}).get('value','')).strip(); dt=re.search(r'(1[5-9]|20)\d\d',g('DateTimeOriginal'))
            if i['height']<900 or i['height']<i['width']*1.1 or not re.match(r'(CC0|CC BY \d|Public domain)',g('LicenseShortName')) or not re.search(r'\.jpe?g$',p['title'],re.I) or (dt and int(dt.group())<1990): continue
            L.append(dict(t=p['title'],url=i['url'],th=i.get('thumburl'),w=i['width'],h=i['height'],sha1=i['sha1'],lic=g('LicenseShortName'),licurl=g('LicenseUrl'),art=g('Artist')[:80],page=i['descriptionurl'],src='wikimedia',q=kind+':'+q))
        time.sleep(1.2)
        if not cont: break
    print(kind,q,len(L),flush=True); return L
with ThreadPoolExecutor(2) as ex:
    a=ex.submit(lambda:[ov(q) for q in OV]); b=ex.submit(lambda:[cm('cat',q) for q in CC]+[cm('search',q) for q in CS]); G=a.result()+b.result()
old=json.load(open(f'{sys.argv[3]}/used.json',encoding='utf8')); seen=set(old); S=[]
for f in sorted(glob.glob(f'{sys.argv[3]}/n[0-9].json')):
    if f.replace('\\','/').split('/')[-1]!=out.replace('\\','/').split('/')[-1]: seen|={urllib.parse.unquote(x['page'] or x['url']) for x in json.load(open(f,encoding='utf8'))}
for r in range(max(map(len,G),default=0)):
    for L in G:
        if r<len(L):
            k=urllib.parse.unquote(L[r]['page'] or L[r]['url'])
            if k not in seen: seen.add(k); S.append(L[r])
json.dump(S,open(out,'w',encoding='utf8'),ensure_ascii=False,indent=0); print('후보',len(S))
