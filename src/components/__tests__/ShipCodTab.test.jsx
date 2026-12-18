import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ShipCodTab from '../ShipCodTab'

const store = vi.hoisted(() => {
  const values = new Map()
  return { values, opsStore: { getItem: k => values.get(k) ?? null, setItem: (k, v) => { values.set(k, String(v)) }, removeItem: k => values.delete(k) } }
})
vi.mock('../../data/workspace', () => ({ opsStore: store.opsStore }))
afterEach(() => { cleanup(); store.values.clear(); vi.restoreAllMocks() })

// dữ liệu giả lập
const ev = (t, ly) => ({ t, ly })
const seed = () => {
  store.opsStore.setItem('shipcod_range', JSON.stringify({ from: '2026-12-12', to: '2026-12-18' }))
  store.opsStore.setItem('shipcod_ledger', JSON.stringify({
    notes: {},
    ups: [{ at: '2026-12-13 09:00:00', dv: 'spx', n: 3 }, { at: '2026-12-14 18:00:00', dv: 'spx', n: 3 }],
    orders: {
      SPXA: { mvd: 'SPXA', dv: 'spx', nn: 'Khách A', tinh: 'Tỉnh A', ngay: '2026-12-12', ev: [ev('2026-12-13 09:00:00', 'Khách hẹn lại ngày giao')], giao: '2026-12-14 10:00:00', hoan: '' },
      SPXB: { mvd: 'SPXB', dv: 'spx', nn: 'Khách B', tinh: 'Tỉnh B', ngay: '2026-12-12', ev: [ev('2026-12-13 09:00:00', 'Không liên lạc được người nhận')], giao: '', hoan: '' },
      V1: { mvd: 'V1', dv: 'vtp', maDon: 'DH0099', nn: 'Khách C', tinh: 'Tỉnh C', ngay: '2026-12-12', ev: [ev('2026-12-14 18:00:00', 'Sai địa chỉ')], giao: '', hoan: '' },
    },
  }))
}

describe('ShipCodTab', () => {
  it('xem theo ngày: đơn chờ giao lại, ghi kết quả gọi khách; đơn sau đó giao lại có nhãn', () => {
    seed()
    render(<ShipCodTab />)
    fireEvent.click(screen.getByRole('button', { name: /CN 13\/12/ }))
    const fail = screen.getByTestId('cod-fail')
    expect(within(fail).getByText('SPXA')).toBeInTheDocument()
    expect(within(fail).getByText(/Sau đó: đã giao lại thành công 14\/12 10:00/)).toBeInTheDocument()
    fireEvent.change(within(fail).getByLabelText('Kết quả gọi khách — SPXB'), { target: { value: 'Không liên lạc được' } })
    expect(JSON.parse(store.values.get('shipcod_ledger')).orders.SPXB.kq).toEqual({ 1: 'Không liên lạc được' })
    fireEvent.click(screen.getByRole('button', { name: /T2 14\/12/ }))
    expect(within(screen.getByTestId('cod-ok')).getByText('SPXA')).toBeInTheDocument() // đã giao lại thành công từ lần tải trước
  })

  it('cả tuần + Vấn đề phát sinh: chỉ đơn gắn cờ mới vào, cờ đỏ khi đã gắn; lọc theo luồng', () => {
    seed()
    render(<ShipCodTab />)
    const tuan = screen.getByTestId('cod-tuan')
    expect(within(tuan).getByText('Giao lại thành công → tính Đã giao').previousSibling).toHaveTextContent('1')
    const vd = screen.getByTestId('cod-vande')
    expect(within(vd).getByText(/0 đơn gắn cờ sẽ vào Báo cáo tuần/)).toBeInTheDocument() // không chọn sẵn
    // danh sách như cũ: đơn còn thất bại (SPXB, V1) hiện trong bảng, cờ xám
    expect(within(vd).getByLabelText('Gắn cờ Vấn đề phát sinh — SPXB')).toHaveAttribute('aria-pressed', 'false')
    expect(within(vd).queryByLabelText('Gắn cờ Vấn đề phát sinh — SPXA')).toBeNull() // đã giao lại thành công: không trong danh sách
    fireEvent.click(within(vd).getByLabelText('Gắn cờ Vấn đề phát sinh — V1'))
    expect(JSON.parse(store.values.get('shipcod_ledger')).orders.V1.vd).toBe(true)
    const vd2 = screen.getByTestId('cod-vande')
    expect(within(vd2).getByText(/1 đơn gắn cờ sẽ vào Báo cáo tuần/)).toBeInTheDocument()
    expect(within(vd2).getByText('DH0099')).toBeInTheDocument() // VTP-U: cột Mã đơn
    expect(within(vd2).getAllByRole('columnheader').map(h => h.textContent)).toContain('Mã đơn')
    const flag = within(vd2).getAllByLabelText('Gắn cờ Vấn đề phát sinh — V1')[0]
    expect(flag).toHaveAttribute('aria-pressed', 'true') // cờ đỏ
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    fireEvent.click(flag)
    expect(JSON.parse(store.values.get('shipcod_ledger')).orders.V1.vd).toBeUndefined()
    fireEvent.click(screen.getByRole('button', { name: /^VTP-U/ }))
    expect(within(screen.getByTestId('cod-tuan')).getByText(/· VTP-U/)).toBeInTheDocument()
  })

  it('tải file cod_SPX: gộp vào sổ theo giờ xuất file', async () => {
    const XLSX = await import('xlsx')
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Report Download Time: 2026-12-15 08:30'], ['Tracking No.', 'Tracking Status', 'Delivery failed Reason', 'Sender Name'], ['SPXVN9', 'Chờ giao lại', 'Sai địa chỉ', 'Công ty Dược A']]), 'S')
    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })
    const f = new File([buf], 'cod.xlsx')
    f.arrayBuffer = async () => buf
    render(<ShipCodTab />)
    fireEvent.change(screen.getByLabelText('Chọn file VTP-U / cod_SPX'), { target: { files: [f] } })
    expect(await screen.findByTestId('cod-result')).toHaveTextContent('cod.xlsx → SPX ngoại sàn · giờ ghi nhận 15/12 08:30 · 1 đơn, 1 đang thất bại')
    expect(JSON.parse(store.values.get('shipcod_ledger')).orders.SPXVN9.ev[0]).toEqual({ t: '2026-12-15 08:30:00', ly: 'Sai địa chỉ' })
  })
})
