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

afterEach(() => { cleanup(); store.values.clear() })

// số liệu giả lập
const base = { mvd: '', id: '0900000101', ng: 'Tài Xế A', pt: 'Ô tô', sdt: '0900000101', check: '2026-12-01 08:00:00', han: '2026-12-01', nn: '', tinh: 'Thành phố Hồ Chí Minh', thuHo: 500000, ht: '', ttt: '', gc: '', fb: '' }
const seed = () => {
  const rows = [
    { ...base, kien: 'K1', tt: 'Hoàn thành', kh: 'Nhà thuốc Một' },
    { ...base, kien: 'K2', tt: 'Không gặp', kh: 'Nhà thuốc Hai', gc: 'khách hẹn giao lại' },
    { ...base, kien: 'K3', tt: 'Mới tạo', kh: 'Khách hàng website', nn: 'Khách Web', ng: 'SPX', id: 'SPX', pt: '', mvd: 'SPXVN1' },
  ]
  store.opsStore.setItem('bctuan_hcm_f_dsgh', JSON.stringify({ name: 'dsgh.xlsx', at: '2026-12-03T00:00:00Z', rows, info: '' }))
  store.opsStore.setItem('bctuan_hcm_f_spx', JSON.stringify({ name: 'spx.xlsx', at: '2026-12-03T00:00:00Z', rows: [{ mvd: 'SPXVN1', tt: 'Chờ giao lại', lyDo: 'Người nhận hẹn lại ngày giao' }], info: '' }))
}

describe('BaoCaoTuanDemoTab', () => {
  it('chưa có file: hướng dẫn tải 5 file', () => {
    render(<BaoCaoTuanDemoTab />)
    expect(screen.getByText(/Tải các file trong tuần/)).toBeInTheDocument()
    expect(screen.getAllByText('Danh sách giao hàng', { selector: 'b' })).toHaveLength(2) // ô "Thiếu" + dòng hướng dẫn
  })

  it('dựng báo cáo từ file đã lưu: KPI, nhóm, vấn đề; điền NV kinh doanh được lưu lại', () => {
    seed()
    render(<BaoCaoTuanDemoTab />)
    expect(screen.getByText(/BÁO CÁO TUẦN/)).toBeInTheDocument()
    expect(screen.getByText(/Chưa có danh sách Nhân sự kho HCM/)).toBeInTheDocument()
    expect(within(screen.getByTestId('card-oto')).getByText('2')).toBeInTheDocument()
    expect(within(screen.getByTestId('card-spx')).getByText('đơn website')).toBeInTheDocument()
    expect(screen.getByText('Thời gian nhận hàng — 2 thất bại')).toBeInTheDocument()
    const input = screen.getByLabelText('NV kinh doanh Nhà thuốc Hai')
    fireEvent.change(input, { target: { value: 'NVKD 01' } })
    fireEvent.blur(input)
    expect(JSON.parse(store.values.get('bctuan_nvkd'))).toEqual({ K2: 'NVKD 01' })
  })

  it('Nhân sự kho HCM dùng chung khoá với bản cũ; Nhân viên giao hàng lưu riêng, gợi ý người có trong file', () => {
    seed()
    render(<BaoCaoTuanDemoTab />)
    fireEvent.click(screen.getByRole('button', { name: /Nhân sự kho HCM \(0\)/ }))
    fireEvent.change(screen.getByLabelText('Danh sách nhân sự kho HCM'), { target: { value: 'Kho Một (0900000001)' } })
    fireEvent.click(screen.getByRole('button', { name: 'Lưu danh sách' }))
    expect(JSON.parse(store.values.get('unified_trial_hcm_staff_roster'))).toBe('Kho Một (0900000001)')
    expect(screen.getByRole('button', { name: /Nhân sự kho HCM \(1\)/ })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Nhân viên giao hàng \(0\)/ }))
    expect(screen.getByText(/1 người có trong file nhưng chưa có trong danh sách: Tài Xế A/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Thêm' }))
    fireEvent.click(screen.getByRole('button', { name: 'Lưu danh sách' }))
    expect(JSON.parse(store.values.get('bctuan_giaohang_staff'))).toEqual([{ ten: 'Tài Xế A', sdt: '0900000101', pt: 'oto' }])
  })
})
