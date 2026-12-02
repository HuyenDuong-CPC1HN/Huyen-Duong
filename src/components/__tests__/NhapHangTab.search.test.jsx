import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const store = vi.hoisted(() => {
  const values = new Map()
  return { values, opsStore: { getItem: k => values.get(k) ?? null, setItem: (k, v) => values.set(k, String(v)), removeItem: k => values.delete(k) } }
})
vi.mock('../../data/workspace', () => ({ opsStore: store.opsStore }))

const { default: NhapHangTab } = await import('../NhapHangTab')

afterEach(() => { cleanup(); store.values.clear() })

const row = (rowId, maHang, tenHang, soLo) => ({ rowId, maHang, tenHang, dvt: 'ONG', soLo, hanDung: '2029-08-22', kienNguyen: 1, kienLe: 0, slHoaDon: 10, slThucTe: null, ghiChu: '' })

describe('Nhập hàng — ô tìm nhanh trong bảng Kho C / Kho LGT', () => {
  it('lọc theo mã, tên (không dấu) hoặc số lô ở cả 2 bảng; xoá từ khoá thì hiện lại đủ', () => {
    store.opsStore.setItem('goods_receipt_batches', JSON.stringify([{
      id: 'b1', processedAt: '2026-10-10T05:28:00.000Z',
      khoC: [row('c1', 'A01338', 'Afenemi - Hộp 4 vỉ', '28826H01'), row('c2', 'A01264', 'Ambroxen - Hộp 4 vỉ', '010326')],
      khoLgt: [row('l1', 'G00898', 'Guacanyl - Hộp 4 vỉ', '22626G01'), row('l2', 'A01338', 'Afenemi - Hộp 4 vỉ', '99999')],
    }]))
    render(<NhapHangTab />)
    const box = screen.getByLabelText('Tìm trong bảng Kho C / Kho LGT')

    fireEvent.change(box, { target: { value: 'afenemi' } })
    expect(screen.getAllByText('1 / 2 dòng khớp')).toHaveLength(2)
    expect(screen.queryByText('Ambroxen - Hộp 4 vỉ')).toBeNull()
    expect(screen.queryByText('Guacanyl - Hộp 4 vỉ')).toBeNull()
    expect(screen.getAllByText('Afenemi - Hộp 4 vỉ')).toHaveLength(2)

    fireEvent.change(box, { target: { value: '010326' } })
    expect(screen.getByText('Ambroxen - Hộp 4 vỉ')).toBeInTheDocument()
    expect(screen.getByText(/Không có dòng nào khớp/)).toBeInTheDocument()

    fireEvent.click(screen.getByLabelText('Xoá tìm kiếm'))
    expect(screen.getByText('Guacanyl - Hộp 4 vỉ')).toBeInTheDocument()
    expect(screen.getAllByText('2 dòng')).toHaveLength(2)
  })
})

describe('Nhập hàng — chọn chuyến theo Năm > Tháng > Chuyến trong tháng', () => {
  it('năm, tháng chỉ hiện tháng của năm đó; chuyến đánh số trong tháng', () => {
    const b = (id, processedAt, ngayNhap) => ({ id, processedAt, pdfMetadata: { ngayNhap }, khoC: [row(`${id}c`, 'A01338', 'Afenemi', 'L1')], khoLgt: [] })
    store.opsStore.setItem('goods_receipt_batches', JSON.stringify([
      b('n1', '2026-11-14T06:44:00.000Z', '13/11/2026'), b('n2', '2026-11-06T15:53:00.000Z', '06/11/2026'),
      b('o1', '2026-10-31T15:40:00.000Z', '29/10/2026'), b('y1', '2025-12-20T03:00:00.000Z', '19/12/2025'),
    ]))
    render(<NhapHangTab />)
    const months = () => [...screen.getByRole('combobox', { name: 'Tháng' }).options].map(o => o.textContent)
    expect([...screen.getByRole('combobox', { name: 'Năm' }).options].map(o => o.value)).toEqual(['2026', '2025'])
    expect(months()).toEqual(['Tháng 11 (2 chuyến)', 'Tháng 10 (1 chuyến)'])
    const chuyen = screen.getByRole('group', { name: 'Chuyến trong tháng' })
    expect(chuyen.textContent).toMatch(/Chuyến 2 · nhập 13\/11\/2026/)
    expect(chuyen.textContent).toMatch(/Chuyến 1 · nhập 06\/11\/2026/)
    fireEvent.change(screen.getByRole('combobox', { name: 'Năm' }), { target: { value: '2025' } })
    expect(months()).toEqual(['Tháng 12 (1 chuyến)'])
    expect(screen.getByRole('group', { name: 'Chuyến trong tháng' }).textContent).toMatch(/Chuyến 1 · nhập 19\/12\/2025/)
  })
})

describe('Nhập hàng — đổi tên chuyến (dùng chung tab Đối chiếu sổ sách)', () => {
  it('đặt tên thì nút chuyến hiện đúng tên đó; tên cũ đặt ở tab Đối chiếu vẫn đọc được', () => {
    const b = (id, processedAt) => ({ id, processedAt, pdfMetadata: { ngayNhap: '19/11/2026' }, khoC: [row(`${id}c`, 'A01338', 'Afenemi', 'L1')], khoLgt: [] })
    store.opsStore.setItem('goods_receipt_batches', JSON.stringify([b('n1', '2026-11-21T02:39:00.000Z'), b('n2', '2026-11-14T06:44:00.000Z')]))
    store.opsStore.setItem('pxk_doi_chieu', JSON.stringify({ n2: { ten: 'Tên đặt bên Đối chiếu' } }))
    render(<NhapHangTab />)
    const group = () => screen.getByRole('group', { name: 'Chuyến trong tháng' })
    expect(group().textContent).toMatch(/Tên đặt bên Đối chiếu/)
    fireEvent.click(screen.getByRole('button', { name: /Đổi tên chuyến/ }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Tên chuyến nhập hàng' }), { target: { value: 'BBGN20112026 - Nhận 22,23/11 - Kiểm 23,25/11' } })
    fireEvent.click(screen.getByRole('button', { name: 'Lưu tên' }))
    expect(group().textContent).toMatch(/^BBGN20112026 - Nhận 22,23\/11 - Kiểm 23,25\/11/)
    expect(JSON.parse(store.values.get('goods_receipt_batches'))[0].ten).toBe('BBGN20112026 - Nhận 22,23/11 - Kiểm 23,25/11')
  })
})

describe('Nhập hàng — cột Kiện TT (số kiện thực tế)', () => {
  it('lệch kiện = Kiện TT − (Kiện nguyên + Kiện lẻ); SL TT vẫn so với SL HĐ', () => {
    store.opsStore.setItem('goods_receipt_batches', JSON.stringify([{
      id: 'b1', processedAt: '2026-11-21T02:39:00.000Z',
      khoC: [{ ...row('c1', 'K00547', 'Kama-BFS - Hộp 10 lọ 10ml', '18626I01'), kienNguyen: 28, kienLe: 1, slHoaDon: 10100, kienThucTe: 26 }],
      khoLgt: [],
    }]))
    render(<NhapHangTab />)
    expect(screen.getAllByRole('columnheader', { name: 'Kiện TT' }).length).toBeGreaterThan(0)
    const tr = screen.getByText('Kama-BFS - Hộp 10 lọ 10ml').closest('tr')
    const cells = [...tr.querySelectorAll('td')].map(td => td.textContent.trim())
    expect(cells.slice(6, 13)).toEqual(['28', '1', '26', '-3', '10100', '—', '—'])
  })
})

describe('Nhập hàng — số kiện chuyến', () => {
  it('khung tổng kiện Kho C / Kho LGT / cả chuyến, số kiện cạnh tên bảng, dòng cộng cuối bảng', () => {
    store.opsStore.setItem('goods_receipt_batches', JSON.stringify([{
      id: 'b1', processedAt: '2026-11-21T02:39:00.000Z',
      khoC: [{ ...row('c1', 'K00547', 'Kama-BFS', 'L1'), kienNguyen: 28, kienLe: 1, kienThucTe: 26 }, { ...row('c2', 'K00548', 'Kama 2', 'L2'), kienNguyen: 2, kienLe: 0 }],
      khoLgt: [{ ...row('l1', 'G00898', 'Guacanyl', 'G1'), kienNguyen: 5, kienLe: 1 }],
    }]))
    render(<NhapHangTab />)
    const sum = screen.getByRole('region', { name: 'Số kiện chuyến này' })
    expect(sum.textContent).toMatch(/Kho C31 kiện30 nguyên \+ 1 lẻĐếm thực tế \(1 dòng\): 26\(-3\)/)
    expect(sum.textContent).toMatch(/Kho LGT6 kiện5 nguyên \+ 1 lẻ/)
    expect(sum.textContent).toMatch(/Tổng cả chuyến37 kiện35 nguyên \+ 2 lẻ/)
    expect(screen.getByText('31 kiện')).toBeInTheDocument() // số kiện cạnh tên bảng Kho C
    expect(screen.getAllByText('Cộng cả bảng')).toHaveLength(2)
  })
})
