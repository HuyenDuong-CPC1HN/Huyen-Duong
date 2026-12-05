import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { DayChart } from '../BaoCaoTuanReports'

afterEach(cleanup)

const byDay = [
  { ngay: '2026-11-28', web: 53, da: 47 },
  { ngay: '2026-11-29', web: 0, da: 0 },
  { ngay: '2026-11-30', web: 148, da: 132 },
  { ngay: '2026-12-04', web: 94, da: 0 },
]
const series = [{ key: 'web', label: 'WEBSITE', color: '#9b59f0' }, { key: 'da', label: 'ĐÃ GIAO', color: '#3f9a6c' }]
const rate = { num: 'da', den: 'web', label: 'TỈ LỆ = ĐÃ GIAO / WEBSITE' }

// Biểu đồ "Đơn theo ngày" của Đơn SO chỉ có số tuyệt đối, khó nhìn sát tỉ lệ giao từng ngày.
describe('DayChart — hàng tỉ lệ đã giao / website mỗi ngày', () => {
  it('có rate: mỗi ngày hiện đúng tỉ lệ; ngày không có đơn và ngày cuối (chưa chốt) ghi "—", không ghi 0%', () => {
    render(<DayChart byDay={byDay} lastDay="2026-12-04" series={series} rate={rate} />)
    expect(screen.getByText('TỈ LỆ = ĐÃ GIAO / WEBSITE')).toBeInTheDocument()
    expect(screen.getAllByTestId('day-rate').map(n => n.textContent)).toEqual(['88,7%', '—', '89,2%', '—'])
  })

  it('không truyền rate (biểu đồ Đơn truyền thống): không có hàng tỉ lệ', () => {
    render(<DayChart byDay={byDay} lastDay="2026-12-04" series={series} />)
    expect(screen.queryByTestId('day-rate')).not.toBeInTheDocument()
  })
})

// Ngày cuối kỳ: giao trực tiếp (ô tô, xe máy) đã xong, chỉ đơn đối tác (VTP/SPX) chưa chốt → chỉ làm mờ cột Đối tác.
describe('DayChart — làm mờ ngày cuối', () => {
  const day = [{ ngay: '2026-12-03', oto: 40, xemay: 90, dt: 60 }, { ngay: '2026-12-04', oto: 42, xemay: 97, dt: 63 }]
  const three = [{ key: 'oto', label: 'Ô TÔ', color: '#4f6bed' }, { key: 'xemay', label: 'XE MÁY', color: '#3f9a6c' }, { key: 'dt', label: 'ĐỐI TÁC', color: '#9b59f0' }]
  const opacities = () => [...document.querySelectorAll('rect')].map(r => r.getAttribute('opacity'))

  it('có fadeKeys=["dt"]: ngày cuối chỉ cột Đối tác mờ, ô tô / xe máy giữ đậm; ngày trước không mờ', () => {
    render(<DayChart byDay={day} lastDay="2026-12-04" series={three} fadeKeys={['dt']} />)
    expect(opacities()).toEqual(['1', '1', '1', '1', '1', '0.5'])
    expect(screen.getByText(/04\/12 ○/)).toBeInTheDocument() // vẫn có dấu ○ nhắc ngày chưa chốt
  })

  it('không truyền fadeKeys (biểu đồ Đơn SO): mờ cả ngày cuối như cũ', () => {
    cleanup()
    render(<DayChart byDay={day} lastDay="2026-12-04" series={three} />)
    expect(document.querySelectorAll('g[opacity="0.5"]')).toHaveLength(1)
    expect(opacities().every(o => o === '1')).toBe(true) // mờ ở cấp cả ngày, không ở từng cột
  })
})
