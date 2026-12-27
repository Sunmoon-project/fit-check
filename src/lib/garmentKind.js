// 상품명·카테고리 → 핏 그림에 그릴 옷 모양. 이름에 단서가 없으면 카테고리 기본 모양이에요.
const has = (s, re) => re.test(s)
const SHORT_SLEEVE_RE = /반팔|하프\s*슬리브|숏\s*슬리브|short[\s-]?sleeve|1\/2/
const SLEEVELESS_RE = /민소매|나시|슬리브리스|sleeveless|조끼|(?<![a-z])vests?(?![a-z])/

// '베스트'는 조끼(vest)일 수도, 홍보 문구(best)일 수도 있어요. 한국어 상품명은 옷 종류가 뒤에 와서 앞뒤 말로 갈라요.
// 헷갈리면 긴팔로 봐요: 조끼 사이즈표에는 소매가 없어 잘못 봐도 비교할 값이 없지만, 긴팔을 조끼로 보면 소매 판정이 사라져요.
const VEST_MATERIAL_RE = /(?:니트|스웨터|패딩|다운|푸퍼|구스|퀼팅|플리스|양털|무스탕|데님|(?<![가-힣])울|트위드|레더|가죽|스웨이드|코듀로이|나일론|경량|후드|집업)\s*$/
const PROMO_BEFORE_RE = /(?:인기|주간|월간|일간|판매|추천|신상|시즌|스테디|누적|역대|전체|올해의?|이달의?|이번\s*주|랭킹|후기|리뷰|\d위)\s*$/
const PROMO_AFTER_RE = /^\s*(?:셀러|셀링|상품|아이템|템|픽|추천|\d+위)/
const TOP_NOUN_RE = /셔츠|(?<!유틸리)티(?![가-힣])|맨투맨|스웨트|블라우스|남방|shirt|\btee\b|sweat/
// 소재 말이 앞에 있으면 '패딩 베스트 후드'처럼 조끼에 붙는 말이기도 해요
const OUTER_NOUN_RE = /후드|후디|니트|스웨터|hoodie|knit|가디건|집업|자켓|재킷|점퍼|코트|패딩|파카|블루종|블레이저|아노락|바람막이|플리스|cardigan|jacket|coat|parka/

// n: 소문자로 바꾼 상품명. 괄호 밖의 '니트 베스트', '[니트 베스트]'는 조끼, '인기 베스트 셔츠', '[베스트] 셔츠', '베스트셀러'는 아니에요.
function namesVest(n) {
  return [...n.matchAll(/베스트/g)].some((m) => {
    const before = n.slice(0, m.index).replace(/\[[^\]]*\]|\([^)]*\)/g, ' ').split(/[[(]/).pop()
    const rest = n.slice(m.index + m[0].length)
    const after = rest.replace(/\[[^\]]*\]|\([^)]*\)/g, ' ')
    if (PROMO_AFTER_RE.test(rest) || PROMO_BEFORE_RE.test(before)) return false
    if (TOP_NOUN_RE.test(after)) return false
    if (VEST_MATERIAL_RE.test(before)) return true // '패딩 베스트 점퍼'도 조끼예요
    return /[가-힣a-z0-9]/.test(before) && !/^[가-힣a-z]/.test(rest) && !OUTER_NOUN_RE.test(after)
  })
}
const namesSleeveless = (n) => has(n, SLEEVELESS_RE) || namesVest(n)

// 팔길이 비교를 건너뛸지 정하는 반팔은 그림보다 좁게 봐요. '1/2 집업'(긴팔 반집업)에 걸려 긴팔의 소매 판정이 빠지면 안 돼요.
const SHORT_SLEEVE_VERDICT_RE = /반팔|반소매|하프\s*슬리브|숏\s*슬리브|short[\s-]?sleeve/
const LONG_SLEEVE_RE = /긴팔|긴소매|롱\s*슬리브|long[\s-]?sleeve/

/** 상품명에 반팔·민소매라고 적혀 있으면 true. 이름에 적힌 말만 봐요(티셔츠라서 반팔로 치지 않아요). 긴팔이라고도 적혀 있으면 false. */
export function noLongSleeve(name = '', category = 'top') {
  if (category === 'bottom' || category === 'shoes') return false
  const n = String(name).toLowerCase()
  return (has(n, SHORT_SLEEVE_VERDICT_RE) || namesSleeveless(n)) && !has(n, LONG_SLEEVE_RE)
}

export function garmentKind(name = '', category = 'top') {
  const n = String(name).toLowerCase()
  const short = has(n, SHORT_SLEEVE_RE)
  const sleeveless = namesSleeveless(n)
  if (category === 'bottom') {
    if (has(n, /스커트|치마|skirt/)) return { type: 'skirt' }
    return { type: 'pants', short: has(n, /반바지|쇼츠|숏\s*팬츠|하프\s*팬츠|shorts|버뮤다/) }
  }
  if (category === 'dress') return { type: 'dress', short, sleeveless }
  const hood = has(n, /후드|후디|hood|아노락|파카|parka/)
  const zip = has(n, /집업|zip/)
  const puffer = has(n, /패딩|다운|puffer|down\b/)
  if (category === 'outer') {
    if (has(n, /코트|coat/)) return { type: 'coat', sleeveless }
    return { type: 'jacket', hood, puffer, sleeveless }
  }
  if (hood) return zip ? { type: 'jacket', hood, sleeveless } : { type: 'hoodie', hood, short, sleeveless }
  if (has(n, /셔츠|shirt|블라우스|남방/) && !has(n, /티\s*셔츠|t[\s-]?shirt|스웨트\s*셔츠|sweat/)) return { type: 'shirt', short, sleeveless }
  if (has(n, /맨투맨|스웨트|sweat|니트|스웨터|knit|sweater|가디건|cardigan/)) return { type: 'sweat', short, sleeveless }
  return { type: 'tee', short: short || !has(n, /긴팔|롱\s*슬리브|long[\s-]?sleeve/), sleeveless }
}
