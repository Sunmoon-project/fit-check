// 상품명·카테고리 → 핏 그림에 그릴 옷 모양. 이름에 단서가 없으면 카테고리 기본 모양이에요.
const has = (s, re) => re.test(s)

export function garmentKind(name = '', category = 'top') {
  const n = String(name).toLowerCase()
  const short = has(n, /반팔|하프\s*슬리브|숏\s*슬리브|short[\s-]?sleeve|1\/2/)
  const sleeveless = has(n, /민소매|나시|슬리브리스|sleeveless|베스트|조끼|vest/)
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
