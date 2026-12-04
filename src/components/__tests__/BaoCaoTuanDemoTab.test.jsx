import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import BaoCaoTuanDemoTab from '../BaoCaoTuanDemoTab'

const store = vi.hoisted(() => {
  const values = new Map()
  return {
    values,
    opsStore: {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => { values.set(key, String(value)) },
      removeItem: (key) => values.delete(key),
    },
  }
})
vi.mock('../../data/workspace', () => ({ opsStore: store.opsStore }))
vi.mock('html-to-image', () => ({ toPng: vi.fn() }))

afterEach(() => { cleanup(); store.values.clear(); vi.restoreAllMocks() })

// số liệu giả lập
const base = { mvd: '', id: '0900000101', ng: 'Tài Xế A', pt: 'Ô tô', sdt: '0900000101', check: '2026-12-01 08:00:00', han: '2026-12-01', nn: '', tinh: 'Thành phố Hồ Chí Minh', thuHo: 500000, ht: '', ttt: '', gc: '', fb: '' }
const put = (slot, rows) => store.opsStore.setItem(`bctuan_hcm_f_${slot}`, JSON.stringify({ name: `${slot}.xlsx`, at: '2026-12-03T00:00:00.000Z', rows, info: '' }))
const seed = () => {
  put('dsgh', [
    { ...base, kien: 'K1', tt: 'Hoàn thành', kh: 'Nhà thuốc Một' },
    { ...base, kien: 'K2', tt: 'Không gặp', kh: 'Nhà thuốc Hai', gc: 'khách hẹn giao lại' },
    { ...base, kien: 'K3', tt: 'Mới tạo', kh: 'Khách hàng website', nn: 'Khách Web', ng: 'SPX', id: 'SPX', pt: '', mvd: 'SPXVN1' },
  ])
  put('spx', [{ mvd: 'SPXVN1', tt: 'Chờ giao lại', lyDo: 'Người nhận hẹn lại ngày giao', tinh: 'Tỉnh Đồng Nai', nn: 'Khách Web', ngay: '2026-12-01' }])
  put('so', [
    { kien: 'S1', boc: '', dong: '', dt: 'Đơn TMĐT', tao: '', mvd: '', maKh: 'L00702', kh: '', ngay: '2026-12-01' },
    { kien: 'K3', boc: '', dong: '', dt: 'Đơn Website CPC1HN Shop', tao: '', mvd: 'SPXVN1', maKh: 'L00670', kh: 'Khách hàng website', ngay: '2026-12-01' },
  ])
}

describe('BaoCaoTuanDemoTab', () => {
  it('chưa có file: mỗi luồng có khu tải file riêng, mỗi file 1 ô đánh số', () => {
    render(<BaoCaoTuanDemoTab />)
    for (const k of ['dsgh', 'dtt', 'vtpC', 'vtpD']) expect(screen.getByTestId(`slot-${k}`)).toBeInTheDocument()
    expect(screen.queryByTestId('slot-so')).toBeNull()
    expect(screen.getByText(/Tải file ① Danh sách giao hàng/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^Đơn SO/ }))
    expect(screen.getByTestId('slot-so')).toBeInTheDocument()
    expect(screen.getByTestId('slot-spx')).toBeInTheDocument()
    expect(screen.queryByTestId('slot-dsgh')).toBeNull()
  })

  it('luồng Đơn truyền thống: báo cáo, đơn website SPX chuyển sang Đơn SO, NV kinh doanh được lưu', () => {
    seed()
    render(<BaoCaoTuanDemoTab />)
    expect(screen.getByText(/BÁO CÁO TUẦN/)).toBeInTheDocument()
    expect(within(screen.getByTestId('card-oto')).getByText('2')).toBeInTheDocument()
    expect(screen.getByText(/1 đơn website giao qua SPX — tính ở luồng Đơn SO/)).toBeInTheDocument()
    expect(screen.queryByTestId('card-spx')).toBeNull()
    const input = screen.getByLabelText('NV kinh doanh Nhà thuốc Hai')
    fireEvent.change(input, { target: { value: 'NVKD 01' } })
    fireEvent.blur(input)
    expect(JSON.parse(store.values.get('bctuan_nvkd'))).toEqual({ K2: 'NVKD 01' })
  })

  it('luồng Đơn SO: đơn sàn theo shop, đơn website theo trạng thái SPX', () => {
    seed()
    render(<BaoCaoTuanDemoTab />)
    fireEvent.click(screen.getByRole('button', { name: /^Đơn SO/ }))
    expect(screen.getByText('Zentokid Vietnam Shopee')).toBeInTheDocument()
    expect(within(screen.getByTestId('card-web')).getByText('1 thất bại')).toBeInTheDocument()
    expect(screen.getByText('Thời gian nhận hàng — 1 thất bại')).toBeInTheDocument()
  })

  it('lưu tuần, bắt đầu tuần mới, xem lại tuần đã lưu', () => {
    seed()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    render(<BaoCaoTuanDemoTab />)
    fireEvent.click(screen.getByRole('button', { name: /Lưu tuần này/ }))
    const weeks = JSON.parse(store.values.get('bctuan_hcm_weeks'))
    expect(weeks).toHaveLength(1)
    expect(weeks[0].tt.r.all.all.tong).toBe(2)
    expect(weeks[0].so.r.tong).toBe(2)
    fireEvent.click(screen.getByRole('button', { name: /Bắt đầu tuần mới/ }))
    expect(store.values.has('bctuan_hcm_f_dsgh')).toBe(false)
    expect(screen.getByText(/Tải file ① Danh sách giao hàng/)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Tuần'), { target: { value: weeks[0].id } })
    expect(screen.queryByTestId('slot-dsgh')).toBeNull()
    expect(within(screen.getByTestId('card-oto')).getByText('2')).toBeInTheDocument()
    expect(screen.getByText(/File đã dùng/)).toBeInTheDocument()
  })

  it('Nhân sự kho HCM dùng chung khoá với bản cũ; Nhân viên giao hàng lưu riêng, gợi ý người có trong file', () => {
    seed()
    render(<BaoCaoTuanDemoTab />)
    fireEvent.click(screen.getByRole('button', { name: /Nhân sự kho HCM \(0\)/ }))
    fireEvent.change(screen.getByLabelText('Danh sách nhân sự kho HCM'), { target: { value: 'Kho Một (0900000001)' } })
    fireEvent.click(screen.getByRole('button', { name: 'Lưu danh sách' }))
    expect(JSON.parse(store.values.get('unified_trial_hcm_staff_roster'))).toBe('Kho Một (0900000001)')

    fireEvent.click(screen.getByRole('button', { name: /Nhân viên giao hàng \(0\)/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Thêm' }))
    fireEvent.click(screen.getByRole('button', { name: 'Lưu danh sách' }))
    expect(JSON.parse(store.values.get('bctuan_giaohang_staff'))).toEqual([{ ten: 'Tài Xế A', sdt: '0900000101', pt: 'oto' }])
  })
})
