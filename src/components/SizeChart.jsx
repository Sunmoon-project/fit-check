import { EXTRA_PART_LABEL } from '../data/measurements.js'
import { useState } from 'react'
import { MEASURE_ONLY_LABEL } from '../lib/sizeCompare.js'
import { manualChartRows } from '../lib/extAnalyze.js'
import { buildSizeChart } from '../lib/productCore.js'

// 서버가 못 읽은 사이즈표를 직접 적어 넣는 칸(이번 분석에만 쓰고 저장하지 않아요). 열 이름과 줄은 상품 페이지의 사이즈표를 보고 옮겨 적어요.
function ManualChart({ category, optionLabels, onManualChart }) {
  const [cols, setCols] = useState('어깨 가슴 총장')
  const [lines, setLines] = useState('')
  const [msg, setMsg] = useState('')
  function apply(e) {
    e.preventDefault()
    const chart = buildSizeChart(manualChartRows(cols, lines), category, optionLabels)
    if (!chart) return setMsg('줄을 읽지 못했어요. 열 이름 개수와 한 줄의 숫자 개수가 맞는지 확인해 주세요. 예) M 50 57 68')
    setMsg('')
    onManualChart(chart)
  }
  return (
    <details className="manual-chart">
      <summary>사이즈표를 직접 붙여넣기</summary>
      <form onSubmit={apply} className="used-form">
        <input type="text" aria-label="열 이름" value={cols} onChange={(e) => setCols(e.target.value)} placeholder="열 이름 (예: 어깨 가슴 총장 소매)" />
        <textarea aria-label="사이즈별 줄" rows={4} value={lines} onChange={(e) => setLines(e.target.value)} placeholder={'사이즈별로 한 줄씩\n예) M 50 57 68\n    L 52 59 70'} />
        <button type="submit" className="btn">이 사이즈표로 판정하기</button>
        {msg && <p className="small error" role="alert">{msg}</p>}
      </form>
    </details>
  )
}

// 상품 사이즈표 (핏 판정이 대조하는 원본 데이터). 줄을 누르면 그 사이즈로 부위별 비교가 바뀌어요.
export default function SizeChart({ chart, recommendedSize, selectedSize, compare, onSelect, category, optionLabels, onManualChart }) {
  if (!chart) {
    return (
      <div className="card tone-chart">
        <div className="section-head">
          <h3>사이즈표</h3>
        </div>
        <p className="muted small">이 페이지에서 사이즈표를 찾지 못했어요.</p>
        <p className="muted small">무신사처럼 화면에서 따로 불러오는 쇼핑몰은 서버가 사이즈표와 후기를 못 읽을 수 있어요. 크롬 확장으로 그 페이지에서 분석한 뒤 ‘내 옷장으로 보내기’를 누르거나, 아래에 사이즈표를 직접 붙여넣어 주세요.</p>
        {onManualChart && <ManualChart category={category} optionLabels={optionLabels} onManualChart={onManualChart} />}
      </div>
    )
  }
  const onlyLabels = (compare?.measureOnlyParts || []).map((p) => EXTRA_PART_LABEL[p] || p)
  return (
    <div className="card tone-chart">
      <div className="section-head">
        <h3>사이즈표</h3>
        <span className="muted small">단위 {chart.unit}</span>
      </div>
      <div className="table-scroll">
        <table className="size-table">
          <thead>
            <tr>
              {chart.headers.map((h, i) => (
                <th key={i}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {chart.rows.map((row) => {
              const label = String(row[0]).toUpperCase()
              const isReco = label === recommendedSize
              return (
                <tr
                  key={row[0]}
                  className={`${isReco ? 'reco-row' : ''} ${label === selectedSize ? 'selected-row' : ''}`}
                  onClick={onSelect ? () => onSelect(label) : undefined}
                >
                  {row.map((cell, i) => (
                    <td key={i}>
                      {i === 0 && onSelect ? (
                        <button type="button" className="row-select" aria-pressed={label === selectedSize} onClick={(e) => { e.stopPropagation(); onSelect(label) }}>
                          {cell}
                        </button>
                      ) : (
                        cell
                      )}
                      {i === 0 && isReco && <span className="reco-dot">추천</span>}
                    </td>
                  ))}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {onlyLabels.length > 0 && (
        <p className="muted small">
          {onlyLabels.join(', ')}: {MEASURE_ONLY_LABEL}
        </p>
      )}
    </div>
  )
}
