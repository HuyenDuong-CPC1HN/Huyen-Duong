import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import FlowV2Tab from '../FlowV2Tab'
import { makeBatch, newCase, newItem, newPsEntry } from '../../utils/flowV2'

const store = vi.hoisted(() => {
  const values = new Map()
  return { values, opsStore: { getItem: k => values.get(k) ?? null, setItem: (k, v) => values.set(k, String(v)), removeItem: k => values.delete(k) } }
})
vi.mock('../../data/workspace', () => ({ opsStore: store.opsStore }))
vi.mock('../../data/flowV2Files', () => ({
  uploadFlowFiles: vi.fn(async files => files.map((f, i) => ({ name: f.name, storagePath: `flowv2/test/${i}-${f.name}`, type: f.type }))),
  getFlowFileUrl: vi.fn(async () => 'blob:test'),
}))
const exportMock = vi.hoisted(() => vi.fn(async () => {}))
vi.mock('../../utils/exportDamagedGoods', async orig => ({ ...(await orig()), exportHangHuyPhieu: exportMock }))

const read = k => JSON.parse(store.values.get(k) || '[]')
beforeEach(() => store.values.clear())
afterEach(() => cleanup())

function createCase(kind, sub) {
  fireEvent.click(screen.getByRole('button', { name: /Tạo hồ sơ khách trả/ }))
  const dlg = screen.getByRole('dialog', { name: 'Tạo hồ sơ khách trả' })
  fireEvent.click(within(dlg).getByRole('button', { name: kind === 'tra' ? /hàng nguyên vẹn/ : /hàng lỗi/ }))
  if (sub) fireEvent.click(within(dlg).getByRole('button', { name: sub }))
  fireEvent.click(within(dlg).getByRole('button', { name: 'Tạo hồ sơ' }))
}

describe('Hàng trả & huỷ (Demo)', () => {
  it('hồ sơ trả nguyên vẹn: vào thẳng Lập BB xác minh (có xem trước) → ký → kế toán xong → Hoàn thành', async () => {
    render(<FlowV2Tab />)
    createCase('tra', /Khách đã nhận rồi trả/)
    await screen.findByText('Lập BB xác minh (+ BB trả hàng)', { selector: 'div' })
    expect(screen.queryByText(/Tiếp nhận/)).not.toBeInTheDocument()
    expect(screen.getByText(/BB trả hàng có chữ ký khách — không bắt buộc/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /In xong → Chờ ký/ })).toBeDisabled() // chưa có dòng hàng
    fireEvent.change(screen.getByLabelText('Khách hàng'), { target: { value: 'Nhà thuốc Phước Thiện' } })
    const ma = screen.getByLabelText('Mã hàng dòng 1')
    fireEvent.change(ma, { target: { value: 'Z' } })
    expect(screen.getByLabelText('Mã hàng dòng 1')).toBe(ma) // gõ từng ký tự không mất ô
    fireEvent.change(ma, { target: { value: 'Z00330' } })
    fireEvent.change(screen.getByLabelText('Tên hàng dòng 1'), { target: { value: 'Zensalbu nebules 2.5' } })
    fireEvent.change(screen.getByLabelText('Hạn dùng dòng 1'), { target: { value: '05/07/2029' } })
    fireEvent.change(screen.getByLabelText('SL dòng 1'), { target: { value: '13' } })

    expect(screen.getAllByText('BIÊN BẢN XÁC MINH TÌNH TRẠNG HÀNG HOÁ').length).toBeGreaterThan(0)
    expect(screen.getAllByText(/Nhà thuốc Phước Thiện/).length).toBeGreaterThan(0)
    // chọn nhầm kho lúc tạo: đổi sang DTP thì BB xác minh sang mẫu UPHARMA, đổi lại C thì về mẫu CPC1HN
    fireEvent.change(screen.getByLabelText('Kho của hồ sơ'), { target: { value: 'DTP' } })
    expect(read('flowv2_cases')[0].kho).toBe('DTP')
    expect(screen.getAllByText('CÔNG TY CỔ PHẦN UPHARMA').length).toBeGreaterThan(0)
    fireEvent.change(screen.getByLabelText('Kho của hồ sơ'), { target: { value: 'C' } })
    expect(screen.queryByText('CÔNG TY CỔ PHẦN UPHARMA')).not.toBeInTheDocument()
    // Ý kiến trong khung ký duyệt: mặc định "Nhập lại vào kho", sửa từng ô thì biên bản đổi theo, ô khác giữ nguyên
    expect(screen.getAllByText('Ý kiến: Nhập lại vào kho').length).toBeGreaterThanOrEqual(3)
    fireEvent.change(screen.getByLabelText('Ý kiến Kế toán'), { target: { value: 'Nhập lại kho, chờ hoá đơn điều chỉnh' } })
    expect(read('flowv2_cases')[0].form.yKien).toEqual(['Nhập lại vào kho', 'Nhập lại kho, chờ hoá đơn điều chỉnh', 'Nhập lại vào kho'])
    expect(screen.getAllByText('Ý kiến: Nhập lại kho, chờ hoá đơn điều chỉnh').length).toBeGreaterThan(0)
    expect(screen.getByLabelText('Ý kiến Kho vận')).toHaveValue('Nhập lại vào kho')
    // Bước BB xác minh vẫn sửa được tên hàng (vd bỏ chữ "(Afghanistan)")
    fireEvent.change(screen.getByLabelText('Tên hàng dòng 1'), { target: { value: 'Zensalbu nebules 2.5 - Hộp 2 vỉ' } })
    expect(screen.getAllByText('Zensalbu nebules 2.5 - Hộp 2 vỉ').length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('button', { name: /In xong → Chờ ký/ }))
    fireEvent.click(screen.getByRole('button', { name: /Đã ký đủ → chuyển kế toán/ }))
    fireEvent.change(screen.getByLabelText('Kế toán phụ trách'), { target: { value: 'Võ Thị Ly' } })
    fireEvent.click(screen.getByRole('button', { name: /Kế toán đã xong/ }))
    const c = read('flowv2_cases')[0]
    expect(c).toMatchObject({ kind: 'tra', sub: 'daNhan', kho: 'C', khachHang: 'Nhà thuốc Phước Thiện', keToan: 'Võ Thị Ly', step: 3 })
    expect(c.items[0]).toMatchObject({ tenHang: 'Zensalbu nebules 2.5 - Hộp 2 vỉ', maHang: 'Z00330', hanDung: '2029-07-05', soLuong: 13, tinhTrang: 'Hàng nguyên vẹn' })
    expect(c.ktDone.by).toBe('Kho xác nhận (Võ Thị Ly báo)')
    expect(screen.getAllByText(/Đã nhập kho — bán tiếp/).length).toBeGreaterThan(0)
  })

  it('hàng lỗi → Chờ huỷ; thêm hàng phát sinh; gom 1 đợt huỷ; đợt xong thì hồ sơ Huỷ xong', async () => {
    render(<FlowV2Tab />)
    createCase('loi')
    await screen.findByLabelText('Lý do lỗi')
    fireEvent.change(screen.getByLabelText('Khách hàng'), { target: { value: 'PK An Bình' } })
    fireEvent.change(screen.getByLabelText('Lý do lỗi'), { target: { value: 'Có cặn' } })
    fireEvent.change(screen.getByLabelText('Mã hàng dòng 1'), { target: { value: 'A01264' } })
    fireEvent.change(screen.getByLabelText('Tên hàng dòng 1'), { target: { value: 'Ambroxen' } })
    fireEvent.change(screen.getByLabelText('Quy cách dòng 1'), { target: { value: 'Hộp 20 ống' } })
    fireEvent.click(screen.getByRole('button', { name: /In xong → Chờ ký/ }))
    fireEvent.click(screen.getByRole('button', { name: /Đã ký đủ → nhập lại kho/ }))
    fireEvent.change(screen.getByLabelText('Số phiếu nhập lại'), { target: { value: 'NL2621/00038' } })
    fireEvent.click(screen.getByRole('button', { name: /Đã nhập lại/ }))
    fireEvent.click(screen.getByRole('button', { name: /Đưa hàng lỗi vào Chờ huỷ/ }))
    expect(read('flowv2_pool')).toHaveLength(1)
    expect(read('flowv2_pool')[0].items[0].tinhTrang).toBe('Có cặn')
    fireEvent.click(screen.getByRole('button', { name: 'Mở khu Huỷ hàng' }))

    const khoC = screen.getByRole('region', { name: 'Huỷ hàng Kho C' })
    fireEvent.click(within(khoC).getByRole('button', { name: /Thêm hàng phát sinh/ }))
    const dlg = screen.getByRole('dialog')
    fireEvent.change(within(dlg).getByLabelText('Mã hàng dòng 1'), { target: { value: 'B01767' } })
    fireEvent.change(within(dlg).getByLabelText('Tên hàng dòng 1'), { target: { value: 'Bupi-BFS heavy' } })
    fireEvent.change(within(dlg).getByLabelText('SL dòng 1'), { target: { value: '670' } })
    // cột Kho (mã kho xuất, điền sẵn theo kho) và Quy cách; bấm ra ngoài hộp thoại không đóng, không mất phần đang gõ
    expect(within(dlg).getByLabelText('Kho dòng 1')).toHaveValue('020102')
    fireEvent.change(within(dlg).getByLabelText('Quy cách dòng 1'), { target: { value: 'Hộp 10 ống' } })
    fireEvent.click(dlg.parentElement)
    expect(screen.getByRole('dialog')).toBe(dlg)
    expect(within(dlg).getByLabelText('SL dòng 1')).toHaveValue(670)
    fireEvent.click(within(dlg).getByRole('button', { name: 'Thêm vào Chờ huỷ' }))
    expect(read('flowv2_pool')).toHaveLength(2)
    expect(read('flowv2_pool').find(e => e.src === 'ps').items[0]).toMatchObject({ kho: '020102', quyCach: 'Hộp 10 ống' })
    // Sửa mục Chờ huỷ: đổi số lượng
    fireEvent.click(within(screen.getByRole('region', { name: 'Huỷ hàng Kho C' })).getByRole('button', { name: 'Sửa Hàng cận date' }))
    const edit = screen.getByRole('dialog')
    fireEvent.change(within(edit).getByLabelText('SL dòng 1'), { target: { value: '600' } })
    fireEvent.click(within(edit).getByRole('button', { name: 'Lưu thay đổi' }))
    expect(read('flowv2_pool').find(e => e.src === 'ps').items[0].soLuong).toBe(600)
    expect(read('flowv2_pool')).toHaveLength(2)

    const pane = screen.getByRole('region', { name: 'Huỷ hàng Kho C' })
    fireEvent.click(within(pane).getByRole('button', { name: 'Chọn hết' }))
    fireEvent.click(within(pane).getByRole('button', { name: /Tạo đợt huỷ \(2 mục\)/ }))
    await screen.findByText(/Gồm 2 mục/)
    expect(read('flowv2_pool')).toHaveLength(0)
    expect(read('flowv2_batches')[0].items.map(it => it.maHang)).toEqual(['B01767', 'A01264'])
    // Cột Kho từng dòng: mặc định theo Kho xuất, sửa riêng 1 dòng thì in đúng vào biên bản
    expect(screen.getByLabelText('Kho dòng 1')).toHaveValue('020102')
    fireEvent.change(screen.getByLabelText('Kho dòng 1'), { target: { value: '020104' } })
    expect(read('flowv2_batches')[0].items.map(it => it.kho)).toEqual(['020104', '020102'])
    expect(screen.getAllByText('020104').length).toBeGreaterThan(0)
    // Kế toán tham gia: chọn "Khác (điền tay)" rồi gõ tên ngoài danh sách → in lên biên bản
    fireEvent.change(screen.getByLabelText('Kế toán tham gia'), { target: { value: '__khac__' } })
    fireEvent.change(screen.getByLabelText('Kế toán tham gia (điền tay)'), { target: { value: 'Nguyễn Văn Kế' } })
    expect(read('flowv2_batches')[0].form.keToan).toBe('Nguyễn Văn Kế')
    expect(screen.getAllByText(/Nguyễn Văn Kế/).length).toBeGreaterThan(0)
    expect(screen.getAllByText('BIÊN BẢN XÁC MINH TÌNH TRẠNG HÀNG HOÁ').length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('button', { name: /Xuất Excel \+ Word/ }))
    await waitFor(() => expect(exportMock).toHaveBeenCalledTimes(1))
    fireEvent.click(screen.getByRole('button', { name: /In xong → Chờ ký/ }))
    fireEvent.click(screen.getByRole('button', { name: /Đã ký đủ → kế toán xuất huỷ/ }))
    fireEvent.click(screen.getByRole('button', { name: /Kế toán đã xong → Huỷ xong/ }))
    expect(read('flowv2_batches')[0].step).toBe(3)
    expect(read('flowv2_cases')[0].step).toBe(6) // Huỷ xong
  })
})

describe('Hàng trả & huỷ (Demo) — khách từ chối nhận có Biên bản trả hàng nội bộ', () => {
  it('bước BB xác minh có thêm Biên bản trả lại hàng (nội bộ) xem trước, điền số hoá đơn / bên C, xuất Word được', async () => {
    render(<FlowV2Tab />)
    createCase('tra', /Khách từ chối nhận/)
    await screen.findByLabelText('Khách hàng')
    fireEvent.change(screen.getByLabelText('Khách hàng'), { target: { value: 'Công ty CP Bệnh viện Vạn Phúc City' } })
    fireEvent.change(screen.getByLabelText('Tên hàng dòng 1'), { target: { value: 'Zencombi - Hộp 10 lọ 2.5ml' } })
    fireEvent.change(screen.getByLabelText('SL dòng 1'), { target: { value: '100' } })
    fireEvent.change(screen.getByLabelText('Đơn giá (gồm VAT) dòng 1'), { target: { value: '12000' } })

    fireEvent.change(screen.getByLabelText('Số hoá đơn'), { target: { value: '00038621' } })
    fireEvent.change(screen.getByLabelText('Bên C'), { target: { value: 'Nguyễn Văn A' } })
    fireEvent.click(screen.getByRole('button', { name: 'BB trả hàng nội bộ' }))
    expect(screen.getAllByText('BIÊN BẢN TRẢ LẠI HÀNG (NỘI BỘ)').length).toBeGreaterThan(0)
    expect(screen.getAllByText('00038621').length).toBeGreaterThan(0)
    expect(screen.getAllByText('1,200,000 đ').length).toBeGreaterThan(0)
    const c = read('flowv2_cases')[0]
    expect(c.traHang.form.soHD).toBe('00038621')
    expect(c.traHang.pdf.benC.daiDien).toBe('Nguyễn Văn A')
  })
  it('khách 2 hoá đơn: thêm HĐ 2, gán dòng hàng → 2 BB trả hàng (mỗi bản đúng dòng của hoá đơn), BB xác minh chung', async () => {
    render(<FlowV2Tab />)
    createCase('tra', /Khách từ chối nhận/)
    await screen.findByLabelText('Khách hàng')
    fireEvent.change(screen.getByLabelText('Tên hàng dòng 1'), { target: { value: 'Hàng hoá đơn một' } })
    fireEvent.change(screen.getByLabelText('SL dòng 1'), { target: { value: '2' } })
    fireEvent.click(screen.getByRole('button', { name: '+ Thêm dòng' }))
    fireEvent.change(screen.getByLabelText('Tên hàng dòng 2'), { target: { value: 'Hàng hoá đơn hai' } })
    fireEvent.change(screen.getByLabelText('SL dòng 2'), { target: { value: '3' } })
    fireEvent.change(screen.getByLabelText('Số hoá đơn'), { target: { value: '185695' } })
    fireEvent.click(screen.getByRole('button', { name: '+ Thêm hoá đơn' }))
    fireEvent.change(screen.getByLabelText('Số hoá đơn HĐ 2'), { target: { value: '185700' } })
    fireEvent.change(screen.getByLabelText('Hoá đơn dòng 2'), { target: { value: '1' } })
    const c = read('flowv2_cases')[0]
    expect(c.traHang.extraHD).toEqual([{ soHD: '185700', kyHieu: '', ngayHD: '' }])
    expect(c.items.map(it => it.hdIdx || 0)).toEqual([0, 1])
    fireEvent.click(screen.getByRole('button', { name: 'BB trả hàng nội bộ · HĐ 185700' }))
    expect(screen.getAllByText('185700').length).toBeGreaterThan(1) // số HĐ 2 in trên BB trả hàng thứ 2
    expect(screen.getByRole('button', { name: 'BB trả hàng nội bộ · HĐ 185695' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'BB xác minh (nhập lại)' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ HĐ 2' }))
    expect(read('flowv2_cases')[0].items.map(it => it.hdIdx || 0)).toEqual([0, 0])
    expect(screen.getByRole('button', { name: 'BB trả hàng nội bộ' })).toBeInTheDocument()
  })
})

describe('Hàng trả & huỷ (Demo) — hồ sơ cũ chưa có phần biên bản trả hàng', () => {
  it('mở hồ sơ khách từ chối nhận tạo trước đó vẫn thấy BB trả hàng nội bộ', async () => {
    const { newCase: mk, newItem: it, advanceCase } = await import('../../utils/flowV2')
    const c = mk({ kind: 'tra', sub: 'tuChoi', kho: 'C', khachHang: 'Công ty CP Bệnh viện Vạn Phúc City', items: [it({ tenHang: 'Zencombi', soLuong: 100, dvt: 'ONG' })] })
    delete c.traHang
    const s = advanceCase({ cases: [c], pool: [] }, c.id)
    store.values.set('flowv2_cases', JSON.stringify(s.cases))
    render(<FlowV2Tab />)
    fireEvent.click(screen.getByText('Công ty CP Bệnh viện Vạn Phúc City'))
    fireEvent.click(await screen.findByRole('button', { name: 'BB trả hàng nội bộ' }))
    expect(screen.getAllByText('BIÊN BẢN TRẢ LẠI HÀNG (NỘI BỘ)').length).toBeGreaterThan(0)
  })
})

describe('Hàng trả & huỷ (Demo) — lấy dữ liệu từ tab cũ', () => {
  it('bấm nút thì phiếu tab cũ vào cột Hoàn thành đúng tháng, tab cũ giữ nguyên', async () => {
    const oldSlips = JSON.stringify([{ id: 'slip_1', khachHang: 'Nhà thuốc Cũ', stage: 'done', createdAt: '2026-08-02T03:00:00.000Z', doneAt: '2026-08-10T03:00:00.000Z', pdf: { mau: 'CPC1HN', items: [{ ten: 'Zensalbu', dvt: 'ONG', soLuong: 5 }] }, form: { items: [{}] } }])
    store.values.set('return_slips', oldSlips)
    store.values.set('huy_slips', JSON.stringify([{ id: 'huy_1', kho: 'C', soPhieu: 'XH01', importedAt: '2026-08-01T03:00:00.000Z', doneAt: '2026-08-03T03:00:00.000Z', items: [{ maHang: 'B1', tenHang: 'Bupi', soLuong: 2 }], form: {} }]))
    render(<FlowV2Tab />)
    fireEvent.click(screen.getByRole('button', { name: 'Lấy dữ liệu từ tab cũ' }))
    expect(screen.getByText(/Đã lấy 1 hồ sơ khách trả và 1 đợt huỷ/)).toBeInTheDocument()
    expect(store.values.get('return_slips')).toBe(oldSlips)
    fireEvent.click(screen.getByRole('tab', { name: /Hoàn thành/ }))
    expect(screen.queryByText('Nhà thuốc Cũ')).not.toBeInTheDocument() // tháng 8, tab Hoàn thành đang xem tháng này
    fireEvent.change(screen.getByLabelText('Tháng hoàn thành'), { target: { value: '2026-08' } })
    expect(screen.getByText('Nhà thuốc Cũ')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Lấy dữ liệu từ tab cũ' }))
    expect(screen.getByText(/Không có phiếu mới ở tab cũ/)).toBeInTheDocument()
    expect(read('flowv2_cases')).toHaveLength(1)
    expect(read('flowv2_batches')).toHaveLength(1)
  })
})

describe('Hàng trả & huỷ (Demo) — cột Chờ ký chọn hàng loạt', () => {
  const atSign = (kind, khachHang) => ({ ...newCase({ kind, sub: 'daNhan', kho: 'DTP', khachHang, items: [newItem({ maHang: 'A1', tenHang: 'Hàng A', soLuong: 1 })] }), step: 1 })

  it('tick chọn tất cả → "Đã ký đủ → chuyển tiếp": mỗi hồ sơ sang bước kế của loại mình; bỏ tick 1 thẻ thì chỉ chuyển thẻ còn lại', () => {
    const tra = atSign('tra', 'Thanh Dũng'), loi = atSign('loi', 'Nhà thuốc Nhiplus'), tra2 = atSign('tra', 'Nhà thuốc Minh An')
    store.values.set('flowv2_cases', JSON.stringify([tra, loi, tra2]))
    render(<FlowV2Tab />)
    expect(screen.queryByRole('button', { name: /Đã ký đủ → chuyển tiếp/ })).not.toBeInTheDocument()

    fireEvent.click(screen.getByLabelText('Chọn tất cả hồ sơ chờ ký'))
    fireEvent.click(screen.getByLabelText('Chọn Nhà thuốc Minh An')) // bỏ 1 thẻ
    expect(screen.getByLabelText('Chọn tất cả hồ sơ chờ ký').indeterminate).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Đã ký đủ → chuyển tiếp (2)' }))

    const byName = Object.fromEntries(read('flowv2_cases').map(c => [c.khachHang, c.step]))
    expect(byName).toEqual({ 'Thanh Dũng': 2, 'Nhà thuốc Nhiplus': 2, 'Nhà thuốc Minh An': 1 })
    expect(screen.getByText(/Đã chuyển 2 hồ sơ đã ký đủ: 1 sang "Kế toán nhập trả lại \(phiếu \+ hoá đơn\)", 1 sang "Nhập lại kho \(phiếu nhập lại\)"/)).toBeInTheDocument()
    expect(screen.getByLabelText('Chọn Nhà thuốc Minh An')).not.toBeChecked()
  })

  it('bảng việc: tab bước có số đếm, › xem nhanh hàng trong hồ sơ', () => {
    store.values.set('flowv2_cases', JSON.stringify([atSign('tra', 'Nhà thuốc Minh An'), { ...atSign('loi', 'Nhà thuốc Lỗi'), step: 2 }]))
    render(<FlowV2Tab />)
    expect(screen.getByRole('tab', { name: /Chờ ký\s*1/ })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: /Nhập \/ đổi \/ chờ\s*1/ })).toBeInTheDocument()
    expect(screen.queryByText('Nhà thuốc Lỗi')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Xem hàng trong hồ sơ Nhà thuốc Minh An' }))
    expect(screen.getByRole('columnheader', { name: 'Tình trạng' })).toBeInTheDocument()
    expect(screen.getByText('Hàng A')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: /Nhập \/ đổi \/ chờ/ }))
    expect(screen.getByText('Nhà thuốc Lỗi')).toBeInTheDocument()
  })

  it('lọc từ ngày đến ngày theo ngày hoá đơn (chưa có ngày hoá đơn thì theo ngày tạo)', () => {
    const a = { ...atSign('tra', 'Nhà thuốc Có HĐ'), traHang: { form: { soHD: '00038621', ngayHD: '2026-08-24' }, pdf: {} } }
    const b = { ...atSign('tra', 'Nhà thuốc Chưa HĐ'), createdAt: '2026-11-10T03:00:00.000Z' }
    store.values.set('flowv2_cases', JSON.stringify([a, b]))
    render(<FlowV2Tab />)
    expect(screen.getByText('HĐ 00038621 · 24/08/2026')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Từ ngày'), { target: { value: '2026-08-01' } })
    fireEvent.change(screen.getByLabelText('Đến ngày'), { target: { value: '2026-08-31' } })
    expect(screen.getByText('Nhà thuốc Có HĐ')).toBeInTheDocument()
    expect(screen.queryByText('Nhà thuốc Chưa HĐ')).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Từ ngày'), { target: { value: '2026-11-01' } })
    fireEvent.change(screen.getByLabelText('Đến ngày'), { target: { value: '2026-11-30' } })
    expect(screen.getByText('Nhà thuốc Chưa HĐ')).toBeInTheDocument()
    expect(screen.queryByText('Nhà thuốc Có HĐ')).not.toBeInTheDocument()
    fireEvent.click(screen.getByLabelText('Bỏ lọc ngày'))
    expect(screen.getByText('Nhà thuốc Có HĐ')).toBeInTheDocument()
  })

  it('tên khách (khác): lưu theo hồ sơ, hiện trên thẻ + đầu hồ sơ, tìm được; không in vào biên bản', () => {
    const a = atSign('tra', 'Bán cho người tiêu dùng - Khách lẻ')
    store.values.set('flowv2_cases', JSON.stringify([a]))
    render(<FlowV2Tab />)
    fireEvent.click(screen.getByText('Bán cho người tiêu dùng - Khách lẻ'))
    const box = screen.getByLabelText('Tên khách (khác)')
    fireEvent.change(box, { target: { value: 'Chị Lan Hoa' } })
    fireEvent.blur(box)
    expect(read('flowv2_cases')[0].tenKhac).toBe('Chị Lan Hoa')
    expect(screen.getAllByText('Chị Lan Hoa')).toHaveLength(1) // chỉ ở đầu hồ sơ, không có trong biên bản xem trước
    fireEvent.click(screen.getByRole('button', { name: /Bảng việc/ }))
    expect(screen.getByText('Chị Lan Hoa')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Tìm hồ sơ'), { target: { value: 'lan hoa' } })
    expect(screen.getByText('Bán cho người tiêu dùng - Khách lẻ')).toBeInTheDocument()
  })

  it('ghi chú lý do trả lại: lưu theo hồ sơ, hiện trên thẻ, tìm được; không in vào biên bản', () => {
    const a = atSign('tra', 'Nhà thuốc Minh An')
    store.values.set('flowv2_cases', JSON.stringify([a]))
    render(<FlowV2Tab />)
    fireEvent.click(screen.getByText('Nhà thuốc Minh An'))
    const note = screen.getByLabelText('Ghi chú lý do trả lại')
    fireEvent.change(note, { target: { value: 'Khách đặt nhầm quy cách' } })
    fireEvent.blur(note)
    expect(read('flowv2_cases')[0].ghiChu).toBe('Khách đặt nhầm quy cách')
    expect(screen.getAllByText(/Khách đặt nhầm quy cách/)).toHaveLength(1) // chỉ ở ô ghi chú, không có trong biên bản xem trước
    fireEvent.click(screen.getByRole('button', { name: /Bảng việc/ }))
    expect(screen.getByText('Lý do: Khách đặt nhầm quy cách')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Tìm hồ sơ'), { target: { value: 'nham quy cach' } })
    expect(screen.getByText('Nhà thuốc Minh An')).toBeInTheDocument()
  })

  it('khung Đợt huỷ: tách Đang làm (bước có tên, hàng trong đợt, việc tiếp theo) và Đã huỷ xong (lọc theo tháng)', async () => {
    const { makeBatch, advanceBatch, newPsEntry } = await import('../../utils/flowV2')
    const now = new Date()
    let s = { cases: [], pool: [newPsEntry({ kho: 'C', items: [{ maHang: 'A1', tenHang: 'Siro K', soLo: 'L1', soLuong: 5, dvt: 'LO' }] }, now), newPsEntry({ kho: 'C', items: [{ maHang: 'B1', tenHang: 'Viên M', soLo: 'L2', soLuong: 9, dvt: 'VIEN' }] }, now)], batches: [] }
    const r1 = makeBatch(s, 'C', [s.pool[0].id], now); s = { ...s, ...r1 }
    const r2 = makeBatch(s, 'C', [s.pool[0].id], now); s = { ...s, ...r2 }
    for (let i = 0; i < 3; i++) s = { ...s, ...advanceBatch(s, r2.batchId, {}, now) } // đợt 2 huỷ xong
    store.values.set('flowv2_batches', JSON.stringify(s.batches))
    store.values.set('flowv2_pool', JSON.stringify(s.pool))
    render(<FlowV2Tab />)
    fireEvent.click(screen.getByRole('tab', { name: /Huỷ hàng/ }))
    const kho = screen.getByRole('region', { name: 'Huỷ hàng Kho C' })
    const doing = within(kho).getByRole('button', { name: `Mở đợt ${s.batches.find(b => b.id === r1.batchId).no}` })
    expect(doing).toHaveTextContent('Siro K · lô L1 · 5 LO')
    expect(doing).toHaveTextContent('Lập BBKý đủ BBKế toán xuất huỷHuỷ xong')
    expect(doing).toHaveTextContent('Việc tiếp theo: Lập / in biên bản huỷ')
    const done = within(kho).getByRole('button', { name: `Mở đợt ${s.batches.find(b => b.id === r2.batchId).no}` })
    expect(done).toHaveTextContent('✓ Huỷ xong')
    expect(within(kho).getByLabelText('Tháng huỷ xong')).toHaveDisplayValue(/tháng này\) · 1 đợt/)
  })

  it('khu Huỷ hàng: mục Chờ huỷ chuyển sang Thay vỏ bán lại (tách dòng), chuyển bước đến Xong', () => {
    const it2 = (soLo, sl) => ({ ...newItem(), maHang: 'TH09210', tenHang: 'Bột pha uống H10', dvt: 'GOI', soLo, soLuong: sl, tinhTrang: 'Hàng rách, móp vỏ' })
    store.values.set('flowv2_pool', JSON.stringify([{ id: 'p1', kho: 'DTP', src: 'ps', caseId: null, who: 'Hàng lỗi trong kho', items: [it2('330826', 40), it2('070826', 10)], addedAt: '2026-12-06T03:00:00.000Z', pxk: null }]))
    render(<FlowV2Tab />)
    fireEvent.click(screen.getByRole('tab', { name: /Huỷ hàng/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Thay vỏ, nhập lại bán Hàng lỗi trong kho' }))
    const dlg = screen.getByRole('dialog', { name: /Thay vỏ, nhập lại bán/ })
    fireEvent.click(within(dlg).getByLabelText('Chọn dòng TH09210 lô 070826'))
    fireEvent.click(within(dlg).getByRole('button', { name: 'Chuyển 1 dòng sang Thay vỏ, nhập lại bán' }))
    expect(read('flowv2_pool')[0].items.map(it => it.soLo)).toEqual(['070826']) // dòng không tick ở lại Chờ huỷ
    expect(read('flowv2_xuly')[0]).toMatchObject({ route: 'ban', kho: 'DTP', step: 0 })
    const lane = screen.getByRole('group', { name: 'Thay vỏ, nhập lại bán' })
    expect(within(lane).getByText(/lô 330826 · 40 GOI/)).toBeInTheDocument()
    fireEvent.change(within(lane).getByLabelText('Số phiếu chuyển kho Hàng lỗi trong kho'), { target: { value: 'CK1226/0005' } })
    fireEvent.click(within(lane).getByRole('button', { name: 'Đã thay vỏ →' }))
    fireEvent.click(within(lane).getByRole('button', { name: 'Kế toán chuyển về kho bán →' }))
    fireEvent.click(within(lane).getByRole('button', { name: 'Xong →' }))
    expect(read('flowv2_xuly')[0]).toMatchObject({ step: 3, so: 'CK1226/0005' })
    expect(within(lane).getByText('Đã xong (1)')).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: /Huỷ hàng · 1 chờ huỷ/ })).toBeInTheDocument()
  })

  it('hồ sơ nhập trả lại — xuất hoá đơn mới (Kho DTP): BB trả hàng nội bộ, kế toán nhập trả lại, kho ghi số hoá đơn mới → Hoàn thành', async () => {
    render(<FlowV2Tab />)
    fireEvent.click(screen.getByRole('button', { name: /Tạo hồ sơ khách trả/ }))
    const dlg = screen.getByRole('dialog', { name: 'Tạo hồ sơ khách trả' })
    fireEvent.click(within(dlg).getByRole('button', { name: 'Kho DTP' }))
    fireEvent.click(within(dlg).getByRole('button', { name: /Nhập trả lại — xuất hoá đơn mới/ }))
    expect(within(dlg).queryByText(/Khách đã nhận hàng chưa/)).toBeNull() // chỉ làm trên giấy, không hỏi
    fireEvent.click(within(dlg).getByRole('button', { name: 'Tạo hồ sơ' }))
    await screen.findByText('Lập BB xác minh (+ BB trả hàng)', { selector: 'div' })
    expect(screen.getByText(/chỉ làm trên giấy, hàng vẫn ở khách/)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Khách hàng'), { target: { value: 'Nhà thuốc Thử Nghiệm' } })
    fireEvent.change(screen.getByLabelText('Mã hàng dòng 1'), { target: { value: 'Z00330' } })
    fireEvent.change(screen.getByLabelText('Tên hàng dòng 1'), { target: { value: 'Zensalbu nebules 2.5' } })
    fireEvent.change(screen.getByLabelText('SL dòng 1'), { target: { value: '10' } })
    expect(read('flowv2_cases')[0]).toMatchObject({ kind: 'hd', kho: 'DTP', sub: null })
    expect(read('flowv2_cases')[0].traHang).toBeTruthy() // dùng chung BB trả hàng như hồ sơ trả nguyên vẹn
    fireEvent.click(screen.getByRole('button', { name: /In xong → Chờ ký/ }))
    fireEvent.click(screen.getByRole('button', { name: /Đã ký đủ → chuyển kế toán/ }))
    fireEvent.click(screen.getByRole('button', { name: /Kế toán đã nhập trả lại → xuất hoá đơn mới/ }))
    fireEvent.change(screen.getByLabelText('Số hoá đơn mới'), { target: { value: '00012345' } })
    fireEvent.click(screen.getByRole('button', { name: /Đã xuất hoá đơn mới → Hoàn thành/ }))
    const c = read('flowv2_cases')[0]
    expect(c).toMatchObject({ kind: 'hd', step: 4, hdMoi: { so: '00012345' } })
    expect(c.items[0].tinhTrang).toBe('Hàng nguyên vẹn')
    expect(screen.getByText('00012345')).toBeInTheDocument()
  })

  it('hồ sơ trả nguyên vẹn chọn nhầm "khách đã nhận": đổi sang "khách từ chối nhận" ngay trong hồ sơ để có BB trả hàng nội bộ', async () => {
    render(<FlowV2Tab />)
    createCase('tra', /Khách đã nhận rồi trả/)
    await screen.findByText('Lập BB xác minh (+ BB trả hàng)', { selector: 'div' })
    expect(screen.queryByText(/Biên bản trả lại hàng/)).toBeNull()
    fireEvent.change(screen.getByLabelText('Khách đã nhận hàng chưa'), { target: { value: 'tuChoi' } })
    expect(read('flowv2_cases')[0].sub).toBe('tuChoi')
    expect(read('flowv2_cases')[0].traHang).toBeTruthy()
    expect(screen.getAllByText(/Biên bản trả lại hàng/).length).toBeGreaterThan(0)
    // đổi lại "khách đã nhận" (xác nhận bỏ BB nội bộ)
    const ok = vi.spyOn(window, 'confirm').mockReturnValue(true)
    fireEvent.change(screen.getByLabelText('Khách đã nhận hàng chưa'), { target: { value: 'daNhan' } })
    expect(read('flowv2_cases')[0].sub).toBe('daNhan')
    expect(read('flowv2_cases')[0].traHang).toBeUndefined()
    ok.mockRestore()
  })

  it('đợt huỷ đang lập biên bản: nút xoá dòng hàng, dòng xoá trả về Chờ huỷ', () => {
    const ps = newPsEntry({ kho: 'C', items: [{ maHang: 'L00837', tenHang: 'Line-BFS 600mg', soLuong: 10 }, { maHang: 'B01767', tenHang: 'Bupi', soLuong: 2 }] })
    const r = makeBatch({ cases: [], pool: [ps], batches: [] }, 'C', [ps.id])
    store.values.set('flowv2_batches', JSON.stringify(r.batches))
    store.values.set('flowv2_pool', JSON.stringify(r.pool))
    render(<FlowV2Tab initialOpen={{ v2: 'batch', id: r.batchId }} />)
    // số lượng sửa được ngay trong đợt (mã hàng vẫn khoá)
    fireEvent.change(screen.getByLabelText('SL dòng 2'), { target: { value: '5' } })
    expect(read('flowv2_batches')[0].items[1].soLuong).toBe(5)
    expect(screen.queryByLabelText('Mã hàng dòng 1')).toBeNull()
    const ok = vi.spyOn(window, 'confirm').mockReturnValue(true)
    fireEvent.click(screen.getByRole('button', { name: 'Xoá dòng 1' }))
    expect(read('flowv2_batches')[0].items.map(it => it.maHang)).toEqual(['B01767'])
    expect(read('flowv2_pool')[0].items.map(it => it.maHang)).toEqual(['L00837'])
    ok.mockRestore()
  })

  it('khu Huỷ hàng: xoá hẳn mục phát sinh không cần nữa (hỏi lại trước); mục hàng lỗi khách trả không có nút xoá', () => {
    const ps = newPsEntry({ kho: 'C', loai: 'Hàng lỗi trong kho', items: [{ maHang: 'L00837', tenHang: 'Line-BFS 600mg', soLuong: 2 }] })
    store.values.set('flowv2_pool', JSON.stringify([ps, { id: 'p2', kho: 'C', src: 'loi', caseId: 'c1', who: 'PK An Bình', items: [{ ...newItem(), maHang: 'A01264' }], addedAt: '2026-12-01T00:00:00.000Z', pxk: null }]))
    render(<FlowV2Tab />)
    fireEvent.click(screen.getByRole('tab', { name: /Huỷ hàng/ }))
    expect(screen.queryByRole('button', { name: 'Xoá PK An Bình' })).toBeNull()
    const no = vi.spyOn(window, 'confirm').mockReturnValue(false)
    fireEvent.click(screen.getByRole('button', { name: 'Xoá Hàng lỗi trong kho' }))
    expect(read('flowv2_pool')).toHaveLength(2) // bấm Huỷ ở hộp hỏi lại: giữ nguyên
    no.mockReturnValue(true)
    fireEvent.click(screen.getByRole('button', { name: 'Xoá Hàng lỗi trong kho' }))
    expect(read('flowv2_pool').map(e => e.id)).toEqual(['p2'])
    no.mockRestore()
  })
})
