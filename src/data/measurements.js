// 신체 치수 항목 정의 (온보딩 상세 입력 + 핏 판정 라벨에 공통 사용)
// 국내 사이즈표처럼 가슴·허리·엉덩이·허벅지는 화면에서 단면(둘레의 절반)으로 보여주고 입력받아요.
// 계산·저장은 그대로 둘레(cm)로 해요 — 화면에 보여줄 때 toSection, 입력을 저장할 때 fromSection으로 바꿔요.
// 소매통·밑단·무릎도 사이즈표에 단면으로 적혀 있어 같이 단면으로 보여줘요(신체 비교는 없어요).
export const SECTION_PARTS = ['chest', 'waist', 'hip', 'thigh', 'sleeveWidth', 'sleeveHem', 'hem', 'knee']
const r1 = (v) => Math.round(v * 10) / 10
export const isSectionPart = (part) => SECTION_PARTS.includes(part)
/** 둘레 → 화면에 보여줄 단면. 숫자가 아니거나 단면 부위가 아니면 그대로. */
const numOf = (v) => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN)
export const toSection = (part, v) => (isSectionPart(part) && Number.isFinite(numOf(v)) ? r1(numOf(v) / 2) : v)
/** 화면에 입력한 단면 → 계산용 둘레 */
export const fromSection = (part, v) => (isSectionPart(part) && Number.isFinite(numOf(v)) ? r1(numOf(v) * 2) : v)

// min·max·step은 화면(단면) 기준이에요.
export const BODY_FIELDS = [
  { key: 'shoulder', label: '어깨너비', unit: 'cm', min: 30, max: 60, step: 0.5 },
  { key: 'chest', label: '가슴단면', unit: 'cm', min: 35, max: 70, step: 0.5 },
  { key: 'waist', label: '허리단면', unit: 'cm', min: 27.5, max: 60, step: 0.5 },
  { key: 'hip', label: '엉덩이단면', unit: 'cm', min: 37.5, max: 65, step: 0.5 },
  { key: 'thigh', label: '허벅지단면', unit: 'cm', min: 20, max: 40, step: 0.5 },
  { key: 'arm', label: '팔길이', unit: 'cm', min: 45, max: 75, step: 0.5 },
  { key: 'leg', label: '다리길이', unit: 'cm', min: 55, max: 100, step: 0.5 },
  { key: 'footLength', label: '발길이', unit: 'mm', min: 210, max: 310, step: 5 },
]

export const PART_LABEL = Object.fromEntries(BODY_FIELDS.map((f) => [f.key, f.label.replace(/단면|둘레|너비|길이$/, '')]))
PART_LABEL.footLength = '발길이'
PART_LABEL.arm = '팔길이'
PART_LABEL.leg = '다리길이'

// 사이즈표에는 있지만 신체 비교 기준(BODY_FIELDS, EASE_RULES)이 없는 부위: 실측만 보여줘요.
export const EXTRA_PART_LABEL = {
  sleeveLength: '소매길이', // 40cm 미만(반팔). 긴팔 소매는 팔길이(arm)로 비교해요
  sleeveWidth: '소매통',
  sleeveHem: '소매단',
  rise: '밑위',
  hem: '밑단',
  knee: '무릎',
  footWidth: '발볼',
  heelHeight: '굽높이',
}
export const LENGTH_PART_LABEL = '총장'

export const CATEGORY_LABEL = { top: '상의', outer: '아우터', bottom: '하의', dress: '원피스', shoes: '신발' }

// 카테고리마다 핏을 판정할 신체 부위
export const CATEGORY_PARTS = {
  top: ['shoulder', 'chest', 'arm'],
  outer: ['shoulder', 'chest', 'arm'],
  bottom: ['waist', 'hip', 'thigh'],
  dress: ['shoulder', 'chest', 'waist', 'hip'],
  shoes: ['footLength'],
}

export const TOP_SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL']
export const BOTTOM_SIZES = [24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 36, 38, 40]
export const SHOE_SIZES = Array.from({ length: 17 }, (_, i) => 220 + i * 5)

/** 신체 치수 값이 BODY_FIELDS 범위 안인지 (발길이는 210~310mm, 신발 사이즈는 230부터 시작해도 포함됨) */
export function inFieldRange(key, value) {
  const f = BODY_FIELDS.find((x) => x.key === key)
  return !!f && Number.isFinite(value) && value >= f.min && value <= f.max
}
