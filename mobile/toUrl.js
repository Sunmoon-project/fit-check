// 상품 주소 칸에 넣은 글에서 열 주소를 골라요. 주소로 볼 수 없으면 null이에요.
const HTTP_RE = /https?:\/\/[^\s<>"'“”‘’]+/i
// http 없이 넣은 주소: 점이 든 도메인(끝은 영문 두 글자 이상) + 경로
const HOST_RE = /^(?:[a-z0-9가-힣-]+\.)+[a-z]{2,}(?::\d+)?(?:[/?#]\S*)?$/i
// 주소에 붙어 온 조사('…/123을', '…/123)에서'). 다른 한글('/일본-빈티지', '/abc셔츠')은 주소의 일부로 봐요.
const JOSA_RE = /([a-z0-9)\]}」』】])(?:을|를|은|는|이|가|의|도|만|에|에서|로|으로|와|과|랑|이랑|하고|예요|이에요|입니다)$/i

export function toUrl(text) {
  const t = text.trim()
  // 주소만 넣었으면 그대로 써요.
  if (/^https?:\/\/[^\s/?#]\S*$/i.test(t)) return t
  // 쇼핑 앱의 공유 글('상품명 https://…')이면 첫 주소만 골라요.
  const found = HTTP_RE.exec(t)
  if (found) {
    let u = found[0].replace(/[.,!?;:…。、]+$/, '').replace(JOSA_RE, '$1')
    // 글의 닫는 괄호가 따라온 경우만 떼요. 주소에 여는 괄호가 있으면 주소의 일부예요.
    while (/[)\]}」』】]$/.test(u) && !/[([{「『【]/.test(u)) u = u.slice(0, -1).replace(/[.,!?;:…。、]+$/, '')
    return /^https?:\/\/[^/?#]/i.test(u) ? u : null
  }
  return HOST_RE.test(t) ? `https://${t}` : null
}
