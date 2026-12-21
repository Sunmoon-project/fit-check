// 상품명·카테고리 → 핏 그림에 그릴 옷 모양. 이름에 단서가 없으면 카테고리 기본 모양이에요.
const has = (s, re) => re.test(s)
const SHORT_SLEEVE_RE = /반팔|하프\s*슬리브|숏\s*슬리브|short[\s-]?sleeve|1\/2/
const SLEEVELESS_RE = /민소매|나시|슬리브리스|sleeveless|베스트|조끼|vest/

// 팔길이 비교를 건너뛸지 정하는 말은 그림보다 좁게 봐요. '1/2 집업'(긴팔 반집업), '[베스트]'·'베스트셀러'(best),
// 'harvest' 같은 말에 걸려 긴팔의 소매 판정이 빠지면 안 돼요.
const NO_SLEEVE_VERDICT_RE = /반팔|반소매|하프\s*슬리브|숏\s*슬리브|short[\s-]?sleeve|민소매|나시|슬리브리스|sleeveless|조끼|(?<![a-z])vest(?![a-z])|(?<=[가-힣a-z0-9)]\s?)베스트(?![가-힣\]a-z])/
const LONG_SLEEVE_RE = /긴팔|긴소매|롱\s*슬리브|long[\s-]?sleeve/

/** 상품명에 반팔·민소매라고 적혀 있으면 true. 이름에 적힌 말만 봐요(티셔츠라서 반팔로 치지 않아요). 긴팔이라고도 적혀 있으면 false. */
export function noLongSleeve(name = '', category = 'top') {
  if (category === 'bottom' || category === 'shoes') return false
  const n = String(name).toLowerCase()
  return has(n, NO_SLEEVE_VERDICT_RE) && !has(n, LONG_SLEEVE_RE)
}

export function garmentKind(name = '', category = 'top') {
  const n = String(name).toLowerCase()
  const short = has(n, SHORT_SLEEVE_RE)
  const sleeveless = has(n, SLEEVELESS_RE)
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
