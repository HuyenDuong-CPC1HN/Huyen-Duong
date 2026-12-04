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
