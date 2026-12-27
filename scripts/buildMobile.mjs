// `npm run build:mobile`: 확장 빌드(dist-extension/)를 모바일 앱(mobile/)이 WebView에 넣을 문자열로 묶어요 → mobile/injected.js
// 모바일 앱은 쇼핑몰을 앱 안 브라우저로 열고 확장의 content.js를 그대로 실행해요. 분석 코드는 한 벌만 유지해요.
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { build } from 'vite'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const ext = (f) => readFileSync(resolve(root, 'dist-extension', f), 'utf8')

// chrome.* 대용: 저장은 앱(AsyncStorage)에 맡기고 메시지로 주고받아요. 확장이 쓰는 storage.local과 runtime 일부만 흉내 내요.
// 앱(App.js)은 허용 목록의 쇼핑몰 주소에서 온 메시지만 받아요. 남은 한계(ponytail): 허용된 쇼핑몰 페이지 자체는 같은 세계에서 돌아서
// 이 통로를 흉내 낼 수 있어요. 스토어에 올릴 때는 네이티브 격리 세계(content world)나 세션 토큰으로 옮기세요.
const SHIM = `function __fcChrome(){
  var seq=0,cbs={};
  window.__fcReply=function(id,data){var f=cbs[id];delete cbs[id];if(f)f(data)};
  function call(op,payload,cb){var id=++seq;cbs[id]=cb;window.ReactNativeWebView.postMessage(JSON.stringify({fc:1,id:id,op:op,payload:payload,stay:!!window.__fcStay}))}
  return {fitcheckMobile:true,fitcheckTryOn:function(p){call('tryon',p,function(){})},
    storage:{local:{get:function(k,cb){call('get',k,cb)},set:function(o,cb){call('set',o,cb)},remove:function(k,cb){call('remove',k,cb)}}},
    runtime:{lastError:null,getManifest:function(){return {version:'mobile'}},onMessage:{addListener:function(){}}}}
}`

// 쇼핑몰 페이지에 넣는 코드: content.js가 쓰는 chrome을 바깥(window)에 두지 않고 인자로만 넘겨요.
const contentJs = `(function(){if(window.__fitcheckInjected)return;window.__fitcheckInjected=true;${SHIM}
(function(chrome){${ext('content.js').replaceAll('이 브라우저에만', '이 기기에만')}
})(__fcChrome())})();true;`

// 아이폰용 체형 입력 화면: 앱 홈과 같은 색·글씨 크기(17pt 본문, 54pt 칸)로 덮어써요. 제목·닫기는 앱 시트가 그려요.
const MOBILE_POPUP_CSS = `:root{--ink:#191f28;--sub:#4e5968;--mute:#8b95a1;--line:#e5e8eb;--soft:#f2f4f6;--accent:#3182f6}
html{-webkit-text-size-adjust:100%;word-break:keep-all;overflow-wrap:anywhere}
p,.gt p,.hint{text-wrap:pretty}
body{width:auto;padding:8px 24px calc(120px + max(env(safe-area-inset-bottom), var(--kb, 0px)));font-size:16px;-webkit-tap-highlight-color:transparent}
#run,h1{display:none}
.hint{font-size:15px;line-height:1.5;margin:0 0 28px;color:var(--sub)}
.hint.sub{font-size:14px;margin:4px 0 16px;color:var(--mute)}
form{gap:24px}
label{font-size:14px;font-weight:600;gap:8px;color:var(--sub)}
fieldset{padding:4px;border-radius:14px;grid-template-columns:1fr 1fr}
legend{display:none}
fieldset label{padding:12px 0;font-size:16px;border-radius:11px;color:var(--sub)}
fieldset label:has(input:checked){color:var(--ink);box-shadow:0 1px 4px rgba(0,0,0,.08)}
.two{gap:12px}
input[type=number],select{height:54px;padding:0 16px;border:0;border-radius:14px;background:var(--soft);font-size:17px!important;font-weight:600;-webkit-appearance:none;appearance:none}
input[type=number]:focus,select:focus{box-shadow:0 0 0 2px var(--accent);border:0}
select{background-image:linear-gradient(45deg,transparent 50%,var(--mute) 50%),linear-gradient(135deg,var(--mute) 50%,transparent 50%);background-position:calc(100% - 22px) 24px,calc(100% - 17px) 24px;background-size:5px 5px;background-repeat:no-repeat}
details{border:0;border-radius:16px;background:var(--soft);padding:0 18px}
details[open]{padding-bottom:18px}
details input[type=number],details select{background-color:#fff}
summary{padding:18px 0;font-size:16px}
.opt{font-size:14px}
.guide{background:#fff;border-radius:14px;padding:12px}
.gb .ga{stroke:#e5e8eb}
.gchips button{padding:6px 11px;font-size:13px}
.gt b{font-size:15px}.gt p{font-size:14px;line-height:1.5}
button.secondary{position:fixed;left:24px;right:24px;bottom:calc(16px + max(env(safe-area-inset-bottom), var(--kb, 0px)));width:auto;height:56px;margin:0;border:0;border-radius:16px;background:var(--accent);color:#fff;font-size:17px;box-shadow:0 -12px 24px 12px #fff}
button.secondary:hover{background:var(--accent)}
button.secondary:active{transform:scale(.98);background:#1b64da}
#status{position:fixed;left:24px;right:24px;bottom:calc(84px + max(env(safe-area-inset-bottom), var(--kb, 0px)));padding:12px 16px;border-radius:14px;background:#fff;box-shadow:0 4px 16px rgba(0,0,0,.12);text-align:center;font-size:14px;font-weight:600;line-height:1.45;color:var(--accent);margin:0}
#status:empty{display:none}
#status.err{color:#e5484d}
.scan{margin:0;padding:18px;border-radius:16px;background:var(--soft)}
.scan-btn{margin:0;height:52px;border:0;border-radius:14px;background:#fff;color:var(--accent);font-size:16px}
.scan-btn:disabled{opacity:.5}
.scan-tip{margin:12px 2px 0;font-size:14px;line-height:1.5;color:var(--sub);text-wrap:pretty}
.scan-msg{margin:10px 2px 0;font-size:14px;font-weight:600;line-height:1.5;color:var(--accent)}
.scan-msg:empty{display:none}
.scan-msg.err{color:#e5484d}
.scan-result{margin-top:14px;padding:14px;border-radius:14px;background:#fff}
.scan-fig{position:relative;display:flex;justify-content:center;background:#191f28;border-radius:12px;overflow:hidden}
.scan-fig img{display:block;max-width:100%;max-height:340px}
.scan-fig svg{position:absolute;inset:0;width:100%;height:100%}
.scan-table{width:100%;margin-top:14px;border-collapse:collapse;font-size:15px;font-variant-numeric:tabular-nums}
.scan-table th,.scan-table td{padding:10px 4px;text-align:right;border-bottom:1px solid var(--line)}
.scan-table tr:last-child th,.scan-table tr:last-child td{border-bottom:0}
.scan-table tr:first-child th{padding-top:0;font-size:12px;font-weight:600;color:var(--mute)}
.scan-table th:first-child{text-align:left;color:var(--ink);font-weight:700}
.scan-table th i{display:inline-block;width:10px;height:10px;margin-right:8px;border-radius:50%;vertical-align:0}
.scan-table td{color:var(--sub)}
.scan-table td.v{color:var(--ink);font-weight:800;font-size:17px}
.scan-unit{margin:10px 0 0;font-size:13px;color:var(--mute)}
.scan-pick{margin:8px 0 0;height:44px;border:0;background:none;color:var(--sub);font-size:15px;font-weight:600;text-decoration:underline;text-underline-offset:3px}
.cam{position:fixed;inset:0;z-index:10;background:#000;display:flex;flex-direction:column;justify-content:flex-end}
.cam video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.cam video.mirror{transform:scaleX(-1)}
.cam-count{position:absolute;top:38%;left:0;right:0;text-align:center;font-size:120px;font-weight:800;color:#fff;text-shadow:0 4px 24px rgba(0,0,0,.4)}
.cam-say{position:relative;margin:0 20px 16px;padding:16px 18px;border-radius:16px;background:rgba(25,31,40,.78);color:#fff;font-size:20px;font-weight:700;line-height:1.4;text-align:center;word-break:keep-all}
.cam-bar{position:relative;display:flex;gap:10px;padding:0 20px calc(20px + env(safe-area-inset-bottom))}
.cam-bar button{flex:1;margin:0;height:52px;border:0;border-radius:14px;background:rgba(25,31,40,.78);color:#fff;font-size:16px;font-weight:700}`

// 키보드가 올라오면 화면 아래 고정한 '저장하기' 버튼이 키보드 뒤에 가려져요. WebView 크기는 그대로라
// 보이는 영역(visualViewport)이 줄어든 만큼을 --kb로 넘겨 버튼과 안내를 키보드 위로 올려요.
const KEYBOARD_JS = `(function(){var v=window.visualViewport;if(!v)return;var r=document.documentElement;
function f(){var k=Math.max(0,Math.round(innerHeight-v.height-v.offsetTop));r.style.setProperty('--kb',k+'px')}
v.addEventListener('resize',f);v.addEventListener('scroll',f);f()})()`

// 사진으로 치수 재기(mobile/scan.js), 입어 보기(mobile/tryon.js): 앱에만 넣어요. 확장은 외부 코드를 받지 않지만, 앱은 웹과 같이 MediaPipe·Hugging Face를 써요.
async function bundle(name) {
const tmp = mkdtempSync(resolve(tmpdir(), 'fitcheck-scan-'))
await build({
  configFile: false,
  root,
  logLevel: 'warn',
  publicDir: false,
  build: { outDir: tmp, emptyOutDir: true, minify: true, target: 'es2020', lib: { entry: resolve(root, `mobile/${name}.js`), formats: ['iife'], name: `fitcheck_${name}`, fileName: () => `${name}.js` } },
})
const js = readFileSync(resolve(tmp, `${name}.js`), 'utf8')
rmSync(tmp, { recursive: true, force: true })
return js.replace(/<\/script/g, '<\\/script')
}
const scanJs = await bundle('scan')
const tryonJs = await bundle('tryon')

// 입어 보기 시트: 옷 사진과 내 사진, 입혀 보기 버튼, 결과. 앱 홈과 같은 색·글씨 크기예요.
const tryonHtml = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<style>:root{--ink:#191f28;--sub:#4e5968;--mute:#8b95a1;--soft:#f2f4f6;--accent:#3182f6;--v-tooTight:#d23b3b;--v-tight:#c67a1a;--v-regular:#1a7f46;--v-relaxed:#3a6ea5;--v-oversize:#6a52a3}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%;word-break:keep-all;overflow-wrap:anywhere}
body{margin:0;padding:8px 24px calc(150px + env(safe-area-inset-bottom));font:16px/1.5 -apple-system,system-ui,sans-serif;color:var(--ink);background:#fff;-webkit-tap-highlight-color:transparent}
.name{margin:0 0 16px;font-size:15px;color:var(--sub);text-wrap:pretty}
.pair{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.pair figure{margin:0;border-radius:16px;background:var(--soft);aspect-ratio:3/4;overflow:hidden;display:flex;align-items:center;justify-content:center;position:relative}
.pair img{width:100%;height:100%;object-fit:cover}.cloth img{object-fit:contain;background:#fff}
.pair figcaption{position:absolute;left:10px;top:10px;padding:3px 9px;border-radius:99px;background:rgba(255,255,255,.9);font-size:13px;font-weight:700}
.empty{padding:0 14px;text-align:center;font-size:14px;color:var(--mute)}
.pick{display:block;margin:12px auto 0;height:44px;padding:0 6px;border:0;background:none;color:var(--accent);font-size:16px;font-weight:700}
.photomsg{margin:12px 0 0;font-size:15px;font-weight:600;line-height:1.5;text-align:center;color:var(--sub);text-wrap:pretty}.photomsg:empty{display:none}.photomsg.err{color:#e5484d}
.msg{margin:12px 0 0;font-size:15px;font-weight:600;text-align:center;color:var(--accent)}.msg:empty{display:none}.msg.err{color:#e5484d}
.out{margin-top:20px}.out img{width:100%;border-radius:16px;display:block}
.out p{margin:8px 0 0;font-size:13px;color:var(--mute);text-align:center}
.out .fitnote{color:var(--sub);font-weight:600}.out .fitnote:empty{display:none}
.go{position:fixed;left:24px;right:24px;bottom:calc(16px + env(safe-area-inset-bottom));height:56px;border:0;border-radius:16px;background:var(--accent);color:#fff;font-size:17px;font-weight:700;z-index:1}
.go:disabled{background:#c9d6e8}.go:active{transform:scale(.98)}
.fit{margin-top:20px}.fit h2{margin:0 0 10px;font-size:17px}
.sizes{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px}
.sizes button{min-width:48px;height:40px;padding:0 14px;border:1px solid #d1d6db;border-radius:99px;background:#fff;color:var(--ink);font-size:15px;font-weight:700}
.sizes button[aria-checked=true]{background:var(--ink);border-color:var(--ink);color:#fff}
.fitfig{position:relative;margin:0;border-radius:16px;overflow:hidden;background:var(--soft)}
.fitfig img{display:block;width:100%;height:auto}.fitfig svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.fitmsg{margin:8px 0 0;font-size:13px;line-height:1.5;color:var(--mute)}.fitmsg:empty{display:none}
.sizenote{margin:12px 0 0;font-size:13px;line-height:1.5;color:var(--mute)}
.note{position:fixed;left:0;right:0;bottom:0;margin:0;padding:10px 24px calc(84px + env(safe-area-inset-bottom));font-size:12px;color:var(--mute);text-align:center;background:#fff}
</style></head><body>
<p class="name"></p>
<div class="pair"><figure class="cloth"><img alt="옷 사진"><figcaption>옷</figcaption></figure>
<figure class="me"><img alt="내 사진" hidden><span class="empty">머리부터 허리까지 정면으로 나온 사진이 필요해요</span><figcaption>나</figcaption></figure></div>
<button type="button" class="pick">전신 사진 고르기</button><input type="file" accept="image/*" hidden>
<p class="photomsg" role="status" aria-live="polite"></p><p class="msg" role="status" aria-live="polite"></p>
<section class="fit" hidden><h2>핏 윤곽 미리보기</h2><div class="sizes" role="radiogroup" aria-label="윤곽을 볼 사이즈"></div>
<figure class="fitfig"><img alt="내 사진 위 옷 윤곽"><svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="옷 윤곽"></svg></figure>
<p class="fitmsg" role="status"></p></section><p class="sizenote" hidden></p>
<div class="out" hidden><img alt="입어 본 모습"><p class="fitnote"></p><p>AI가 만든 예상 모습이라 실제와 다를 수 있어요.</p></div>
<p class="note">누르면 내 사진과 옷 사진이 Hugging Face AI로 보내져요.</p>
<button type="button" class="go" disabled>입혀 보기</button>
<script>${SHIM};window.chrome=__fcChrome()</script><script>${tryonJs}</script></body></html>`

// 내 체형 입력 화면: 확장 팝업(popup.html)을 그대로 써요. '이 페이지에서 찾기' 버튼은 앱에 탭이 없으니 숨겨요.
const profileHtml = ext('popup.html')
  .replace('<link rel="stylesheet" href="popup.css" />', `<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1" /><style>${ext('popup.css')}
${MOBILE_POPUP_CSS}</style>`)
  .replace('이 브라우저에만 저장돼요.', '이\u00a0기기에만 저장돼요.')
  .replace('체형 정보 저장</button>', '저장하기</button>')
  .replace('<script src="popup.js"></script>', () => `<script>${SHIM};window.chrome=__fcChrome();${KEYBOARD_JS}</script><script>${ext('popup.js').replace('이 브라우저에만 보관돼요.', '이 기기에만 보관돼요.').replace(/<\/script/g, '<\\/script')}</script><script>${scanJs}</script>`)
if (!profileHtml.includes('__fcChrome') || !profileHtml.includes('width=device-width')) throw new Error('popup.html 모양이 바뀌어 모바일용으로 묶지 못했어요.')

writeFileSync(
  resolve(root, 'mobile', 'injected.js'),
  `// 자동 생성 파일이에요 (npm run build:mobile). 직접 고치지 마세요.\nexport const CONTENT_JS = ${JSON.stringify(contentJs)}\nexport const PROFILE_HTML = ${JSON.stringify(profileHtml)}\nexport const TRYON_HTML = ${JSON.stringify(tryonHtml)}\n`,
)
console.log('mobile/injected.js 생성 완료')
