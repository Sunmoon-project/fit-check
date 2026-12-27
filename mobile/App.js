// 핏체크 모바일: 쇼핑몰을 앱 안 브라우저로 열고, 화면 옆 동그란 '핏' 버튼(확장의 content.js)으로 그 페이지를 분석해요.
// 체형 정보와 학습값은 이 기기(AsyncStorage)에만 저장하고 어디로도 보내지 않아요.
import { useEffect, useRef, useState } from 'react'
import { AccessibilityInfo, BackHandler, Keyboard, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { StatusBar } from 'expo-status-bar'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'
import { WebView } from 'react-native-webview'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { SymbolView } from 'expo-symbols'
import { CONTENT_JS, PROFILE_HTML, TRYON_HTML } from './injected'
import { toUrl } from './toUrl'

const STORE_KEY = 'fitcheck.store.v1'
// 저장소 통로를 쓸 수 있는 쇼핑몰 (확장 manifest의 content_scripts matches와 같아요).
// 앱 안 브라우저로 다른 사이트에 가도, 그 페이지는 체형 정보를 읽거나 쓸 수 없어요.
const BRIDGE_HOSTS = ['musinsa.com', '29cm.co.kr', 'wconcept.co.kr', 'bunjang.co.kr', 'fruitsfamily.com', 'arcteryx.co.kr', 'arcteryx.com', 'kream.co.kr']
function isBridgeHost(url) {
  try {
    const { protocol, hostname } = new URL(url)
    return protocol === 'https:' && BRIDGE_HOSTS.some((h) => hostname === h || hostname.endsWith(`.${h}`))
  } catch {
    return false
  }
}
const BAD_KEY = new Set(['__proto__', 'constructor', 'prototype'])
const PROFILE_KEY = 'fitcheckProfile' // src/lib/extProfile.js의 EXT_PROFILE_KEY와 같아야 해요
// 내 전신 사진(입어 보기용). 쇼핑몰 페이지 스크립트도 이 저장 통로를 흉내 낼 수 있어서, 앱이 만든 화면(trusted)만 읽고 써요.
const PHOTO_KEY = 'fitcheckPhoto'
const privateKey = (k, trusted) => BAD_KEY.has(k) || (!trusted && k === PHOTO_KEY)
const MALLS = [
  ['무신사', 'musinsa.com', 'https://www.musinsa.com'],
  ['29CM', '29cm.co.kr', 'https://www.29cm.co.kr'],
  ['W컨셉', 'wconcept.co.kr', 'https://www.wconcept.co.kr'],
  ['KREAM', 'kream.co.kr', 'https://kream.co.kr'],
  ['번개장터', 'bunjang.co.kr', 'https://m.bunjang.co.kr'],
  ['후루츠패밀리', 'fruitsfamily.com', 'https://fruitsfamily.com'],
]
// 페이지가 열렸다는 신호. onLoad는 느린 사진까지 다 받아야 와서, 문서가 시작될 때 실행되는 스크립트로 알려요(저장소는 이 메시지를 무시해요).
const OPENED_JS = `window.ReactNativeWebView.postMessage('opened');`
const HIDDEN_MALLS_KEY = 'fitcheck.malls.hidden.v1' // 홈에서 숨긴 쇼핑몰 이름 (앱만 읽어요, 쇼핑몰 페이지와 나누지 않아요)

// 홈에 보일 쇼핑몰: 사용자가 '편집'에서 끈 것만 숨겨요. 하나도 안 남기지는 못하게 해요.
function useHiddenMalls() {
  const [hidden, setHidden] = useState([])
  useEffect(() => {
    AsyncStorage.getItem(HIDDEN_MALLS_KEY)
      .then((raw) => {
        const v = JSON.parse(raw || '[]')
        if (Array.isArray(v)) setHidden(v.filter((n) => MALLS.some((m) => m[0] === n)))
      })
      .catch(() => {})
  }, [])
  function toggle(name) {
    setHidden((h) => {
      const next = h.includes(name) ? h.filter((n) => n !== name) : [...h, name]
      if (next.length >= MALLS.length) return h
      AsyncStorage.setItem(HIDDEN_MALLS_KEY, JSON.stringify(next)).catch(() => {})
      return next
    })
  }
  return [hidden, toggle]
}
// 저장값은 쇼핑몰 페이지도 쓸 수 있어서 믿지 않아요: 숫자가 아니면 '?'로 보여요(객체를 그리면 앱이 멈춰요).
const num = (v) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? String(Number(v)) : '?')
const FIT_LABEL = { slim: '슬림', regular: '레귤러', relaxed: '오버핏' }

// 입어 보기 시트로 넘기는 치수: 알려진 키의 0~300 숫자만, 사이즈는 최대 20개 (쇼핑몰 페이지가 보낸 값을 믿지 않아요)
const FIT_MEASURE_KEYS = ['shoulder', 'chest', 'arm', 'topLength', 'outerLength', 'sleeveLength', 'sleeveWidth', 'sleeveHem', 'hem']
const FIT_BODY_KEYS = ['shoulder', 'chest', 'arm', 'topLength', 'outerLength']
function cleanNumbers(o, keys, withLayer = false) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return null
  const out = {}
  for (const k of keys) if (typeof o[k] === 'number' && o[k] > 0 && o[k] < 300) out[k] = o[k]
  if (withLayer && o.layer && typeof o.layer === 'object') {
    const layer = cleanNumbers(o.layer, ['chest', 'shoulder'])
    if (layer) out.layer = layer
  }
  return Object.keys(out).length ? out : null
}
function cleanSizes(m) {
  if (!m || typeof m !== 'object' || Array.isArray(m)) return null
  const out = {}
  for (const [size, row] of Object.entries(m).slice(0, 20)) {
    if (size.length > 20 || BAD_KEY.has(size)) continue
    const r = cleanNumbers(row, FIT_MEASURE_KEYS)
    if (r) out[size] = r
  }
  return Object.keys(out).length ? out : null
}

// 확장의 chrome.storage.local 대용. 값 전체를 한 덩어리로 저장해요.
// ponytail: 저장할 때마다 전체를 다시 써요. 학습 샘플이 수 MB로 커지면 키별 저장으로 바꾸세요.
function useStore(onSaved, onTryOn) {
  const ref = useRef(null) // null이면 아직 읽는 중
  const [profile, setProfile] = useState(null)
  const ready = useRef(null)
  // 처음 한 번만 읽어요. 그릴 때마다 읽으면 읽은 값이 매번 새 객체라 끝없이 다시 그리고, 방금 저장한 값을 예전 값으로 덮을 수 있어요.
  if (!ready.current) {
    ready.current = AsyncStorage.getItem(STORE_KEY)
      .then((raw) => JSON.parse(raw || '{}'))
      .catch(() => ({}))
      .then((data) => {
        ref.current = data
        setProfile(data[PROFILE_KEY] || null)
      })
  }

  // WebView가 보낸 저장 요청을 처리하고 같은 WebView에 답을 돌려줘요.
  // trusted: 앱이 직접 만든 화면(내 체형 입력)만 true. 쇼핑몰 WebView는 주소가 허용 목록일 때만 받아요.
  async function onMessage(webview, event, trusted = false) {
    if (!trusted && !isBridgeHost(event.nativeEvent.url)) return
    let msg
    try {
      msg = JSON.parse(event.nativeEvent.data)
    } catch {
      return
    }
    if (!msg || msg.fc !== 1 || !Number.isInteger(msg.id)) return
    await ready.current
    const data = ref.current
    let result = null
    if (msg.op === 'get') {
      const keys = msg.payload == null ? Object.keys(data) : [].concat(typeof msg.payload === 'object' && !Array.isArray(msg.payload) ? Object.keys(msg.payload) : msg.payload)
      result = {}
      for (const k of keys) if (typeof k === 'string' && !privateKey(k, trusted) && Object.hasOwn(data, k)) result[k] = data[k]
    } else if (msg.op === 'set' || msg.op === 'remove') {
      if (msg.op === 'set') {
        if (!msg.payload || typeof msg.payload !== 'object' || Array.isArray(msg.payload)) return
        for (const [k, v] of Object.entries(msg.payload)) if (!privateKey(k, trusted)) data[k] = v
      } else for (const k of [].concat(msg.payload)) if (typeof k === 'string' && !privateKey(k, trusted)) delete data[k]
      setProfile(data[PROFILE_KEY] || null)
      await AsyncStorage.setItem(STORE_KEY, JSON.stringify(data)).catch(() => {})
    } else if (msg.op === 'tryon') {
      // 쇼핑몰 카드의 '입어 보기': 옷 사진 주소(https)·종류·이름만 받아 앱의 입어 보기 시트를 열어요.
      const p = msg.payload
      if (!p || typeof p.garment !== 'string' || !/^https:\/\//i.test(p.garment) || !['top', 'outer'].includes(p.category)) return
      onTryOn?.({
        garment: p.garment.slice(0, 2000),
        category: p.category,
        name: typeof p.name === 'string' ? p.name.slice(0, 100) : '',
        // 핏 윤곽 미리보기: 사이즈표 실측·추천 사이즈·몸 값. 쇼핑몰 페이지가 보낸 값이라 숫자만 골라 남겨요.
        sizes: cleanSizes(p.sizes),
        size: typeof p.size === 'string' || typeof p.size === 'number' ? String(p.size).slice(0, 20) : null,
        body: cleanNumbers(p.body, FIT_BODY_KEYS, true),
      })
    } else return
    webview?.injectJavaScript(`window.__fcReply&&window.__fcReply(${msg.id},${JSON.stringify(result)});true;`)
    // 내 체형 시트에서 저장하면 잠깐 '저장했어요'를 보여 준 뒤 시트를 닫아요.
    // 사진·카메라로 잰 값을 바로 저장할 때(stay)는 결과 표를 보도록 시트를 닫지 않아요.
    if (trusted && msg.op === 'set' && msg.payload[PROFILE_KEY] && !msg.stay) setTimeout(() => onSaved?.(), 450)
  }
  return { profile, onMessage }
}

// WebView 프로세스가 죽었을 때 스스로 다시 열어도 되는지: 1분에 두 번까지만요. 열 때마다 죽는 페이지에서 끝없이 되풀이하지 않게 해요.
function useCrashLimit() {
  const times = useRef([])
  return () => {
    const now = Date.now()
    times.current = [...times.current.filter((t) => now - t < 60000), now]
    return times.current.length <= 2
  }
}

// SF Symbols 아이콘 (iOS 전용 앱이에요)
const Icon = ({ name, size = 20, color = C.sub }) => <SymbolView name={name} size={size} tintColor={color} weight="semibold" />

function Btn({ onPress, style, children, label, disabled }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} hitSlop={8} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [style, pressed && s.pressed, disabled && s.off]}>
      {children}
    </Pressable>
  )
}

// 페이지를 못 열었을 때 WebView 자리에 보여 주는 안내
const TROUBLE = {
  load: ['페이지를 열지 못했어요', '인터넷 연결과 주소를 확인하고 다시 시도해 주세요.'],
  crash: ['화면이 자꾸 멈춰요', '잠시 뒤에 다시 시도해 주세요.'],
}
function Trouble({ kind, onRetry, style }) {
  const [title, body] = TROUBLE[kind]
  return (
    <View style={[s.trouble, style]}>
      <Text lineBreakStrategyIOS="hangul-word" style={s.startTitle}>{title}</Text>
      <Text lineBreakStrategyIOS="hangul-word" style={[s.body, s.center]}>{body}</Text>
      <Btn style={[s.primary, s.retry]} onPress={onRetry} label="다시 시도">
        <Text lineBreakStrategyIOS="hangul-word" style={s.primaryText}>다시 시도</Text>
      </Btn>
    </View>
  )
}

// 사진 메뉴가 열리면 iOS가 페이지에서 포커스를 거두고, react-native-webview의 WebView가 그 포커스를 대신 받아 글자 키보드를 띄워요
// (라이브러리가 canBecomeFirstResponder를 늘 YES로 답해요. 순수 WKWebView에서는 안 떠요).
// 그래서 파일 입력을 누른 바로 뒤의 blur에만 키보드를 띄우지 않는 숨은 칸으로 포커스를 옮겨요. 라이브러리가 고쳐지면 지워도 돼요.
const FILE_BLUR = 'fc-file-blur'
const FILE_BLUR_JS = `(() => {
  let file = false
  document.addEventListener('click', (e) => { file = e.target.type === 'file' }, true)
  addEventListener('blur', () => {
    if (file) ReactNativeWebView.postMessage('${FILE_BLUR}')
    file = false
  })
})();true;`

// 시트(내 체형·입어 보기)의 WebView. 프로세스가 죽으면 입력하던 내용도 이미 사라진 뒤라 그대로 두면 빈 화면만 남아요.
// 그래서 새로 열고(저장한 값은 다시 채워져요), 저장하지 않은 내용은 사라졌다고 알려요.
// reload()는 baseUrl(가상의 주소)로 접속하려 해서 쓰지 않고, key를 바꿔 처음부터 다시 만들어요.
function SheetWeb({ onMessage, ...props }) {
  const ref = useRef(null)
  const sink = useRef(null) // 포커스만 받는 숨은 칸 (FILE_BLUR_JS)
  const [round, setRound] = useState(0)
  const [stopped, setStopped] = useState(false)
  const canReopen = useCrashLimit()
  function reopen() {
    setStopped(false)
    setRound((n) => n + 1)
  }
  if (stopped) return <Trouble kind="crash" onRetry={reopen} style={s.flex} />
  return (
    <>
      {round > 0 && <Text lineBreakStrategyIOS="hangul-word" style={s.sheetNote}>화면이 멈춰서 다시 열었어요. 저장하지 않은 내용은 다시 넣어 주세요.</Text>}
      <TextInput ref={sink} style={s.sink} showSoftInputOnFocus={false} caretHidden accessible={false} accessibilityElementsHidden />
      <WebView
        {...props}
        key={round}
        ref={ref}
        style={s.flex}
        originWhitelist={['*']}
        injectedJavaScript={FILE_BLUR_JS}
        onMessage={(e) => (e.nativeEvent.data === FILE_BLUR ? sink.current?.focus() : onMessage(ref.current, e, true))}
        onContentProcessDidTerminate={() => (canReopen() ? reopen() : setStopped(true))}
      />
    </>
  )
}

const NO_ADDRESS = '상품 주소를 찾지 못했어요. https://로 시작하는 주소를 붙여넣어 주세요.'

function Home({ profile, onProfile, onOpen }) {
  const [address, setAddress] = useState('')
  const [noAddress, setNoAddress] = useState(false)
  const [hidden, toggleMall] = useHiddenMalls()
  const [editing, setEditing] = useState(false)
  const malls = editing ? MALLS : MALLS.filter((m) => !hidden.includes(m[0]))
  function submit() {
    if (!address.trim() || onOpen(address)) return
    setNoAddress(true)
    AccessibilityInfo.announceForAccessibility(NO_ADDRESS)
  }
  return (
    // 작은 화면·큰 글자에서는 스크롤돼요. 큰 화면에서는 flexGrow 덕에 아래쪽 안내가 바닥에 붙어요.
    <ScrollView
      style={s.flex}
      contentContainerStyle={s.home}
      alwaysBounceVertical={false}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
    >
      <Text lineBreakStrategyIOS="hangul-word" style={s.title}>사기 전에{'\n'}내 사이즈부터</Text>

      {profile ? (
        <Btn style={[s.card, s.me]} onPress={onProfile} label="내 체형 수정">
          <View style={s.meIcon}><Icon name="figure.stand" size={22} color={C.accent} /></View>
          <View style={s.flex}>
            <Text lineBreakStrategyIOS="hangul-word" style={s.caption}>내 체형</Text>
            <Text lineBreakStrategyIOS="hangul-word" style={s.meValue}>{num(profile.height)}cm · {num(profile.weight)}kg · {Object.hasOwn(FIT_LABEL, profile.preferredFit) ? FIT_LABEL[profile.preferredFit] : '레귤러'}</Text>
          </View>
          <Text lineBreakStrategyIOS="hangul-word" style={s.link}>수정</Text>
        </Btn>
      ) : (
        <View style={[s.card, s.start]}>
          <Text lineBreakStrategyIOS="hangul-word" style={s.startTitle}>먼저 키와 몸무게를 알려주세요</Text>
          <Text lineBreakStrategyIOS="hangul-word" style={s.body}>이 기기에만 저장되고, 어디로도 보내지 않아요.</Text>
          <Btn style={s.primary} onPress={onProfile} label="내 체형 입력하기">
            <Text lineBreakStrategyIOS="hangul-word" style={s.primaryText}>내 체형 입력하기</Text>
          </Btn>
        </View>
      )}

      <View style={s.searchBox}>
        <View style={s.search}>
          <Icon name="link" size={17} color={C.mute} />
          <TextInput
            style={s.searchInput}
            value={address}
            onChangeText={(t) => {
              setAddress(t)
              setNoAddress(false)
            }}
            onSubmitEditing={submit}
            placeholder="상품 주소 붙여넣기"
            placeholderTextColor={C.mute}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            returnKeyType="go"
            accessibilityLabel="상품 주소"
          />
        </View>
        {noAddress && <Text lineBreakStrategyIOS="hangul-word" style={s.searchNote}>{NO_ADDRESS}</Text>}
      </View>

      <View style={s.group}>
        <View style={s.groupHead}>
          <Text lineBreakStrategyIOS="hangul-word" style={s.groupTitle}>{editing ? '홈에 보일 쇼핑몰을 골라 주세요' : '쇼핑몰에서 고르기'}</Text>
          <Btn onPress={() => setEditing((v) => !v)} label={editing ? '편집 끝내기' : '쇼핑몰 목록 편집'}>
            <Text style={s.link}>{editing ? '완료' : '편집'}</Text>
          </Btn>
        </View>
        <View style={s.grid}>
          {malls.map(([name, host, link]) => {
            const on = !hidden.includes(name)
            return (
              <Btn
                key={name}
                style={[s.tile, editing && !on && s.tileOff]}
                onPress={() => (editing ? toggleMall(name) : onOpen(link))}
                label={editing ? `${name} ${on ? '숨기기' : '보이기'}` : `${name} 열기`}
              >
                <View style={s.flex}>
                  <Text lineBreakStrategyIOS="hangul-word" style={s.mallName} numberOfLines={1}>{name}</Text>
                  <Text style={s.caption} numberOfLines={1}>{host}</Text>
                </View>
                {editing ? <Icon name={on ? 'checkmark.circle.fill' : 'circle'} size={22} color={on ? C.accent : C.line} /> : <Icon name="chevron.right" size={13} color={C.mute} />}
              </Btn>
            )
          })}
        </View>
      </View>

      <View style={s.tip}>
        <View style={s.fabDot}><Text lineBreakStrategyIOS="hangul-word" style={s.fabDotText}>핏</Text></View>
        <Text lineBreakStrategyIOS="hangul-word" style={[s.body, s.flex]}>상품 페이지에서 화면 옆 <Text lineBreakStrategyIOS="hangul-word" style={s.strong}>핏</Text> 버튼을 누르면 내 사이즈를 알려드려요.</Text>
      </View>
    </ScrollView>
  )
}

export default function App() {
  const [showProfile, setShowProfile] = useState(false)
  const [tryOn, setTryOn] = useState(null) // 입어 보기 시트: { garment, category, name, sizes, size, body }
  const store = useStore(() => setShowProfile(false), setTryOn)
  const [url, setUrl] = useState(null) // null이면 홈 화면
  const [address, setAddress] = useState('')
  const [canGoBack, setCanGoBack] = useState(false)
  const [trouble, setTrouble] = useState(null) // 페이지를 못 열었으면 'load' 또는 'crash'
  const web = useRef(null)
  const opened = useRef(false) // 지금 WebView에서 페이지가 한 번이라도 열렸는지
  const canReload = useCrashLimit()

  // 주소를 찾아 열었으면 true
  function open(next) {
    const u = toUrl(next)
    if (!u) return false
    Keyboard.dismiss()
    setTrouble(null)
    opened.current = false
    setAddress(u)
    setUrl(u)
    return true
  }

  // 프로세스가 죽은 뒤 보던 주소(address)를 다시 열어요. 이때 reload()는 보던 페이지가 아니라 처음 연 주소(url)를 불러와요.
  function recover() {
    if (address !== url) setUrl(address)
    else web.current?.reload()
  }

  // 못 연 페이지면 WebView 안에서 그 주소로 옮겨 가요. reload()는 마지막으로 열렸던 페이지를 불러오고, 이미 그 주소면 source를 바꿔도 무시돼요.
  // 한 번도 열린 페이지가 없으면 스크립트를 실행할 페이지가 없으니 recover()로 주소를 새로 요청해요(이때 reload()는 처음 주소를 다시 불러와요).
  function retry() {
    setTrouble(null)
    if (trouble === 'load' && opened.current) web.current?.injectJavaScript(`location.href=${JSON.stringify(address)};true;`)
    else recover()
  }

  // 안드로이드 뒤로 버튼: 페이지 뒤로 → 홈 순서
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!url) return false
      if (canGoBack) web.current?.goBack()
      else setUrl(null)
      return true
    })
    return () => sub.remove()
  }, [url, canGoBack])

  let host = ''
  try {
    host = new URL(address).hostname.replace(/^www\./, '')
  } catch {}

  return (
    <SafeAreaProvider>
      <SafeAreaView style={[s.screen, url && s.white]} edges={['top', 'left', 'right', 'bottom']}>
        <StatusBar style="dark" />

        {url ? (
          <>
            <View style={s.bar}>
              <Btn style={s.iconBtn} onPress={() => setUrl(null)} label="홈으로">
                <Icon name="xmark" size={17} color={C.ink} />
              </Btn>
              <View style={s.addr}>
                <Icon name="lock.fill" size={11} color={C.mute} />
                <Text lineBreakStrategyIOS="hangul-word" style={s.addrText} numberOfLines={1}>{host || address}</Text>
              </View>
              <Btn style={s.iconBtn} onPress={() => (trouble ? retry() : web.current?.reload())} label="새로고침">
                <Icon name="arrow.clockwise" size={17} color={C.ink} />
              </Btn>
            </View>
            <View style={s.flex}>
              <WebView
                ref={web}
                style={s.flex}
                source={{ uri: url }}
                injectedJavaScriptBeforeContentLoaded={OPENED_JS}
                injectedJavaScript={CONTENT_JS}
                onMessage={(e) => {
                  if (/^https?:/i.test(e.nativeEvent.url)) opened.current = true // 빈 페이지(about:blank)는 열린 게 아니에요
                  store.onMessage(web.current, e)
                }}
                onNavigationStateChange={(nav) => {
                  setCanGoBack(nav.canGoBack)
                  if (nav.url) setAddress(nav.url)
                }}
                onLoadStart={() => setTrouble(null)}
                onError={(e) => {
                  e.preventDefault() // 라이브러리의 영어 오류 화면 대신 아래 안내를 보여 줘요
                  setTrouble('load')
                }}
                onContentProcessDidTerminate={() => {
                  opened.current = false // 멈춘 뒤에는 스크립트를 실행할 페이지가 없어요
                  if (canReload()) recover()
                  else setTrouble('crash')
                }}
                allowsBackForwardNavigationGestures
                setSupportMultipleWindows={false}
              />
              {trouble && <Trouble kind={trouble} onRetry={retry} style={StyleSheet.absoluteFill} />}
            </View>
            <View style={s.tools}>
              <Btn style={s.tool} disabled={!canGoBack} onPress={() => web.current?.goBack()} label="뒤로">
                <Icon name="chevron.left" size={20} color={C.ink} />
              </Btn>
              <Btn style={s.tool} onPress={() => setUrl(null)} label="홈">
                <Icon name="house" size={20} color={C.ink} />
              </Btn>
              <Btn style={s.tool} onPress={() => setShowProfile(true)} label="내 체형">
                <Icon name="person.crop.circle" size={21} color={store.profile ? C.ink : C.accent} />
              </Btn>
            </View>
          </>
        ) : (
          <Home profile={store.profile} onProfile={() => setShowProfile(true)} onOpen={open} />
        )}

        <Modal visible={showProfile} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setShowProfile(false)}>
          <View style={s.sheet}>
            <View style={s.sheetHead}>
              <Text lineBreakStrategyIOS="hangul-word" style={s.sheetTitle}>내 체형</Text>
              <Btn style={s.close} onPress={() => setShowProfile(false)} label="닫기">
                <Icon name="xmark" size={14} color={C.sub} />
              </Btn>
            </View>
            <SheetWeb
              // 카메라(getUserMedia)는 https 출처에서만 열려서 가상의 https 주소를 기준으로 둬요(실제로 접속하지 않아요).
              source={{ html: PROFILE_HTML, baseUrl: 'https://fitcheck.local/' }}
              allowsInlineMediaPlayback
              mediaPlaybackRequiresUserAction={false}
              mediaCapturePermissionGrantType="grantIfSameHostElseDeny"
              onMessage={store.onMessage}
              keyboardDisplayRequiresUserAction={false}
            />
          </View>
        </Modal>

        <Modal visible={!!tryOn} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setTryOn(null)}>
          <View style={s.sheet}>
            <View style={s.sheetHead}>
              <Text lineBreakStrategyIOS="hangul-word" style={s.sheetTitle}>입어 보기</Text>
              <Btn style={s.close} onPress={() => setTryOn(null)} label="닫기">
                <Icon name="xmark" size={14} color={C.sub} />
              </Btn>
            </View>
            {tryOn && (
              <SheetWeb
                source={{ html: TRYON_HTML, baseUrl: 'https://fitcheck.local/' }}
                injectedJavaScriptBeforeContentLoaded={`window.__fcTryOn=${JSON.stringify(tryOn)};true;`}
                onMessage={store.onMessage}
              />
            )}
          </View>
        </Modal>
      </SafeAreaView>
    </SafeAreaProvider>
  )
}

// 색: 밝은 회색 바탕 + 흰 카드 + 파란 포인트 하나. popup·결과 카드(content.js .wrap.m)와 같은 값을 써요.
const C = { bg: '#f2f4f6', card: '#fff', ink: '#191f28', sub: '#4e5968', mute: '#8b95a1', line: '#e5e8eb', accent: '#3182f6', accentSoft: '#e8f3ff' }
const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  white: { backgroundColor: C.card },
  flex: { flex: 1 },
  pressed: { opacity: 0.6 },
  off: { opacity: 0.3 },
  home: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 24, paddingBottom: 12, gap: 20 },
  title: { fontSize: 30, lineHeight: 39, fontWeight: '700', color: C.ink, letterSpacing: -0.8, paddingHorizontal: 4 },
  card: { backgroundColor: C.card, borderRadius: 20 },
  me: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 20 },
  meIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.accentSoft, alignItems: 'center', justifyContent: 'center' },
  meValue: { fontSize: 18, fontWeight: '700', color: C.ink, marginTop: 2, letterSpacing: -0.3 },
  link: { fontSize: 15, fontWeight: '600', color: C.accent },
  start: { padding: 22, gap: 6 },
  startTitle: { fontSize: 19, fontWeight: '700', color: C.ink, letterSpacing: -0.4 },
  primary: { height: 54, borderRadius: 16, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center', marginTop: 14 },
  primaryText: { fontSize: 17, fontWeight: '700', color: '#fff' },
  searchBox: { gap: 8 },
  searchNote: { fontSize: 14, lineHeight: 20, color: C.sub, paddingHorizontal: 4 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 54, paddingHorizontal: 18, borderRadius: 16, backgroundColor: C.card },
  searchInput: { flex: 1, height: '100%', fontSize: 17, color: C.ink },
  group: { gap: 10 },
  groupHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 4 },
  groupTitle: { fontSize: 15, fontWeight: '600', color: C.sub },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { width: '48.5%', flexGrow: 1, flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 66, paddingHorizontal: 16, borderRadius: 18, backgroundColor: C.card },
  tileOff: { opacity: 0.55 },
  mallName: { fontSize: 17, fontWeight: '600', color: C.ink },
  caption: { fontSize: 13, color: C.mute, marginTop: 1 },
  body: { fontSize: 15, lineHeight: 22, color: C.sub },
  strong: { fontWeight: '700', color: C.ink },
  tip: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 4, marginTop: 'auto' },
  fabDot: { width: 36, height: 36, borderRadius: 18, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center' },
  fabDotText: { color: '#fff', fontSize: 15, fontWeight: '800' },
  trouble: { alignItems: 'center', justifyContent: 'center', gap: 6, padding: 32, backgroundColor: C.card },
  center: { textAlign: 'center' },
  retry: { paddingHorizontal: 32 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 6, height: 52, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  addr: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 38, borderRadius: 12, backgroundColor: C.bg, paddingHorizontal: 12 },
  addrText: { fontSize: 15, fontWeight: '500', color: C.ink, flexShrink: 1 },
  tools: { flexDirection: 'row', height: 50, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line, backgroundColor: C.card },
  tool: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  sheet: { flex: 1, backgroundColor: C.card },
  sink: { position: 'absolute', width: 1, height: 1, opacity: 0 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 24, paddingTop: 24, paddingBottom: 4 },
  sheetTitle: { fontSize: 26, fontWeight: '700', color: C.ink, letterSpacing: -0.6 },
  sheetNote: { fontSize: 14, lineHeight: 20, color: C.sub, paddingHorizontal: 24, paddingVertical: 8 },
  close: { width: 32, height: 32, borderRadius: 16, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' },
})
