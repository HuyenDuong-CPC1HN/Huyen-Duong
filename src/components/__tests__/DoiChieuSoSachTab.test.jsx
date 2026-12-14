import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import DoiChieuSoSachTab from '../DoiChieuSoSachTab'
import { newPxkPhieu, newPxkRow } from '../../utils/pxkReconcile'

const store = vi.hoisted(() => {
  const values = new Map()
  return { values, opsStore: { getItem: k => values.get(k) ?? null, setItem: (k, v) => values.set(k, String(v)), removeItem: k => values.delete(k) } }
})
vi.mock('../../data/workspace', () => ({ opsStore: store.opsStore }))
vi.mock('../../data/pxkFiles', () => ({
  uploadPxkFile: vi.fn(async f => ({ name: f.name, storagePath: `pxk/test/${f.name}`, type: f.type, size: f.size })),
  getPxkFileUrl: vi.fn(async () => 'blob:test'),
  downloadPxkFile: vi.fn(async () => new ArrayBuffer(4)),
}))
vi.mock('../../utils/parseGoodsReceipt', async orig => ({
  ...(await orig()),
  extractPdfText: vi.fn(async () => 'PHIẾU XUẤT KHO Số: FX126/005804'),
  readActualScanRows: vi.fn(() => [{ maHang: 'C02918', tenHang: 'Conadin', soLo: '011026', soLuong: 154, maTem: 'T0001', stt: '1', kho: '' }]),
  parsePdfItems: vi.fn(() => (parseItemsMock.empty ? [] : [
    { maHang: 'C02918', tenHang: 'Conadin Roll-on Strong - Hộp 1 lọ 15ml', dvt: 'LO', soLuong: 154, soLo: '011026', hanDung: '2029-10-06', source: 'phieuXuatKho' },
  ])),
}))

const ocrMock = vi.hoisted(() => vi.fn(async () => ''))
const ocrPdfMock = vi.hoisted(() => vi.fn(async () => ['']))
const splitMock = vi.hoisted(() => vi.fn(async () => ({ numPages: 1, chunks: [] })))
vi.mock('../../utils/pxkOcr', () => ({ ocrImage: ocrMock, ocrPdfPages: ocrPdfMock, splitScanPdf: splitMock, makePdfChunks: images => images.map(x => ({ pages: [x.page], images: [x] })), warmUpOcr: vi.fn() }))
const parseItemsMock = vi.hoisted(() => ({ empty: false }))
const aiMock = vi.hoisted(() => vi.fn(async () => { throw new Error('chưa bật AI đọc phiếu (Edge Function pxk-ocr chưa cài)') }))
const chunksAiMock = vi.hoisted(() => vi.fn(async () => []))
vi.mock('../../data/pxkAi', () => ({ readPxkWithAi: aiMock, readPdfChunksWithAi: chunksAiMock }))

const batch = {
  id: 'b1', processedAt: '2026-10-10T03:00:00.000Z', pdfMetadata: { ngayNhap: '10/10/2026' },
  khoC: [{ maHang: 'F00629', tenHang: 'Falgankid 25 mg/ml', dvt: 'ONG', soLo: '13626G01', hanDung: '2029-07-12', slHoaDon: 3380, slThucTe: 3300 }],
  khoLgt: [{ maHang: 'C02918', tenHang: 'Conadin Roll-on Strong', dvt: 'LO', soLo: '011026', hanDung: '2029-10-06', slHoaDon: 154, slThucTe: null }],
}
beforeEach(() => { splitMock.mockReset(); splitMock.mockResolvedValue({ numPages: 1, chunks: [] }); chunksAiMock.mockReset(); aiMock.mockReset(); aiMock.mockRejectedValue(new Error('chưa bật AI đọc phiếu (Edge Function pxk-ocr chưa cài)')); parseItemsMock.empty = false; ocrPdfMock.mockReset(); ocrPdfMock.mockResolvedValue(['']); ocrMock.mockReset(); ocrMock.mockResolvedValue(''); store.values.clear(); store.values.set('goods_receipt_batches', JSON.stringify([batch])) })
afterEach(() => cleanup())

describe('Đối chiếu sổ sách (PXK)', () => {
  it('PDF DTP tự đọc, ảnh CPC1 nhập tay, ra kết luận và nội dung báo Zalo', async () => {
    render(<DoiChieuSoSachTab />)
    const pdf = new File(['%PDF'], 'FX126_005804.pdf', { type: 'application/pdf' })
    fireEvent.change(screen.getByLabelText('+ Thêm file Kho DTP'), { target: { files: [pdf] } })
    expect(await screen.findByText('FX126/005804')).toBeInTheDocument()
    expect(screen.getByText('PDF gốc · tự đọc 1 dòng')).toBeInTheDocument()

    const img = new File(['jpg'], 'phieu.jpg', { type: 'image/jpeg' })
    fireEvent.change(screen.getByLabelText('Chụp ảnh phiếu Kho C'), { target: { files: [img] } })
    expect(await screen.findByText('1 ảnh · chưa nhập dòng nào')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Nhập tay' }))
    const editor = await screen.findByRole('region', { name: 'Nhập tay phiếu' })
    fireEvent.change(within(editor).getByLabelText('Số phiếu'), { target: { value: 'XD2611/04592' } })
    fireEvent.change(within(editor).getByLabelText('Mã VT dòng 1'), { target: { value: 'F00629' } })
    fireEvent.change(within(editor).getByLabelText('Số lượng dòng 1'), { target: { value: '3.380,000' } })
    fireEvent.blur(within(editor).getByLabelText('Số lượng dòng 1'))
    fireEvent.change(within(editor).getByLabelText('Lô dòng 1'), { target: { value: '13626G01' } })
    fireEvent.change(within(editor).getByLabelText('Hạn dùng dòng 1'), { target: { value: '12/07/2029' } })
    fireEvent.blur(within(editor).getByLabelText('Hạn dùng dòng 1'))
    expect(within(editor).getByLabelText(/Chụp thêm trang/)).toBeInTheDocument() // phiếu nhiều trang chụp tiếp, không giới hạn
    fireEvent.click(within(editor).getByRole('button', { name: /Xong/ }))

    const saved = JSON.parse(store.values.get('pxk_doi_chieu')).b1
    expect(saved.phieus.find(p => p.kho === 'C')).toMatchObject({ kind: 'anh', soPhieu: 'XD2611/04592', images: [{ storagePath: 'pxk/test/phieu.jpg' }] })
    expect(saved.phieus.find(p => p.kho === 'C').rows[0]).toMatchObject({ soLuong: 3380, hanDung: '2029-07-12' })

    const result = screen.getByRole('region', { name: 'Kết quả đối chiếu' })
    expect(within(result).getByText('Sổ sách thừa')).toBeInTheDocument() // thực nhận 3.300 < phiếu 3.380
    const report = screen.getByLabelText('Nội dung báo đầu nguồn')
    expect(report.value).toContain('XD2611/04592')
    expect(report.value).toContain('phiếu 3.380, thực nhận 3.300 ONG (thừa phiếu 80)')
    fireEvent.click(within(result).getByRole('button', { name: /Kho DTP/ }))
    expect(within(result).getByText('Khớp', { selector: 'span.rounded' })).toBeInTheDocument()
  })

  it('tìm trong bảng đối chiếu: không dấu theo mã VT / tên / lô, số trên nút lọc tính theo kết quả tìm, xoá từ khoá thì hiện lại hết', () => {
    store.values.set('goods_receipt_batches', JSON.stringify([{ ...batch, khoC: [...batch.khoC,
      { maHang: 'A01264', tenHang: 'Ambroxen 15mg/5ml', dvt: 'ONG', soLo: '250826', hanDung: '2028-08-25', slHoaDon: 200, slThucTe: 200 }] }]))
    render(<DoiChieuSoSachTab />)
    const result = screen.getByRole('region', { name: 'Kết quả đối chiếu' })
    const rows = () => within(result).getAllByRole('row').slice(1)
    expect(rows()).toHaveLength(2)
    const search = within(result).getByLabelText('Tìm trong bảng đối chiếu')
    fireEvent.change(search, { target: { value: 'FALGAN' } })
    expect(rows()).toHaveLength(1)
    expect(within(rows()[0]).getByText('F00629')).toBeInTheDocument()
    expect(within(result).getByRole('button', { name: /Tất cả/ })).toHaveTextContent('Tất cả 1')
    fireEvent.change(search, { target: { value: '250826' } }) // tìm theo lô
    expect(within(rows()[0]).getByText('A01264')).toBeInTheDocument()
    fireEvent.change(search, { target: { value: 'khong co' } })
    expect(within(result).getByText('Không có dòng nào khớp “khong co”.')).toBeInTheDocument()
    fireEvent.click(within(result).getByRole('button', { name: 'Xoá từ khoá tìm' }))
    expect(rows()).toHaveLength(2)
  })

  it('dòng chưa khớp: nhập lý do → Xác nhận lý do thì thành Đã kiểm lại (không phải Khớp), tick Đã kiểm, ra khỏi Báo đầu nguồn; Bỏ xác nhận thì lệch lại', () => {
    const ph = newPxkPhieu({ kho: 'C', kind: 'anh', soPhieu: 'XD2611/04592', rows: [newPxkRow({ maHang: 'F00629', soLuong: 3380, soLo: '13626G01', hanDung: '2029-07-12' })] })
    store.values.set('pxk_doi_chieu', JSON.stringify({ b1: { phieus: [ph], scan: { C: null, DTP: null, SO: null }, checked: [] } }))
    render(<DoiChieuSoSachTab />)
    const result = screen.getByRole('region', { name: 'Kết quả đối chiếu' })
    expect(within(result).getByText('Sổ sách thừa')).toBeInTheDocument()
    expect(screen.getByLabelText('Nội dung báo đầu nguồn').value).toContain('XD2611/04592')
    fireEvent.click(within(result).getByRole('button', { name: 'Nhập lý do' }))
    const confirm = within(result).getByRole('button', { name: 'Xác nhận lý do' })
    expect(confirm).toBeDisabled()
    fireEvent.change(within(result).getByLabelText('Lý do F00629 lô 13626G01'), { target: { value: 'Nhà máy giao bù 80 ống chuyến sau' } })
    fireEvent.click(confirm)
    expect(within(result).queryByText('Sổ sách thừa', { selector: 'span.rounded' })).not.toBeInTheDocument()
    expect(within(result).getByText('Đã kiểm lại', { selector: 'span.rounded' })).toBeInTheDocument()
    expect(within(result).queryByText('Khớp', { selector: 'span.rounded' })).not.toBeInTheDocument()
    expect(within(result).getByText(/Nhà máy giao bù 80 ống chuyến sau/)).toBeInTheDocument()
    expect(within(result).getByLabelText('Đã kiểm F00629 lô 13626G01')).toBeChecked()
    expect(within(result).getByRole('button', { name: /^Khớp/ })).toHaveTextContent('Khớp 0')
    expect(within(result).getByRole('button', { name: /^Đã kiểm lại/ })).toHaveTextContent('Đã kiểm lại 1')
    expect(within(result).getByRole('button', { name: /Báo đầu nguồn/ })).toHaveTextContent('Báo đầu nguồn 0')
    expect(screen.getByLabelText('Nội dung báo đầu nguồn')?.value || '').not.toContain('XD2611/04592')
    const saved = JSON.parse(store.values.get('pxk_doi_chieu')).b1.reasons
    expect(Object.keys(saved)[0]).toMatch(/^C:/)
    expect(Object.values(saved)[0]).toMatchObject({ text: 'Nhà máy giao bù 80 ống chuyến sau', was: ['thua'] })
    fireEvent.click(within(result).getByRole('button', { name: 'Bỏ xác nhận' }))
    expect(within(result).getByText('Sổ sách thừa')).toBeInTheDocument()
    expect(within(result).getByLabelText('Đã kiểm F00629 lô 13626G01')).not.toBeChecked()
  })

  it('chưa có chuyến nhập hàng thì nhắc làm ở mục Nhập hàng trước', () => {
    store.values.clear()
    render(<DoiChieuSoSachTab />)
    expect(screen.getByText(/Chưa có chuyến nhập hàng nào đã lưu/)).toBeInTheDocument()
  })

  it('file quét lưu theo chuyến, cảnh báo mã tem quét trùng giữa 2 kho', async () => {
    render(<DoiChieuSoSachTab />)
    const xls = name => new File(['x'], name, { type: 'application/vnd.ms-excel' })
    fireEvent.change(screen.getByLabelText('File quét Kho DTP'), { target: { files: [xls('quet_dtp.xls')] } })
    expect(await screen.findByText('quet_dtp.xls')).toBeInTheDocument()
    expect(screen.queryByRole('alert', { name: 'Mã tem trùng' })).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('File quét Kho C'), { target: { files: [xls('quet_c.xls')] } })
    const alert = await screen.findByRole('alert', { name: 'Mã tem trùng' })
    expect(within(alert).getByText('T0001')).toBeInTheDocument()
    expect(within(alert).getByText(/quet_c\.xls/)).toBeInTheDocument()
    expect(JSON.parse(store.values.get('pxk_doi_chieu')).b1.scan.DTP.files[0]).toMatchObject({ name: 'quet_dtp.xls', rows: [{ maTem: 'T0001' }] })
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ file quet_c.xls' }))
    expect(screen.queryByRole('alert', { name: 'Mã tem trùng' })).not.toBeInTheDocument()
  })

  it('file quét: mã hàng không có trong biên bản nhập hàng bị bỏ, không tính đối chiếu', async () => {
    const { readActualScanRows } = await import('../../utils/parseGoodsReceipt')
    readActualScanRows.mockReturnValueOnce([
      { maHang: 'C02918', tenHang: 'Conadin', soLo: '011026', soLuong: 154, maTem: 'T0001', stt: '1', kho: '' },
      { maHang: 'X99999', tenHang: 'Hàng lạ', soLo: 'L1', soLuong: 5, maTem: 'T0002', stt: '2', kho: '' },
    ])
    render(<DoiChieuSoSachTab />)
    fireEvent.change(screen.getByLabelText('File quét Kho DTP'), { target: { files: [new File(['x'], 'quet_dtp.xls')] } })
    expect(await screen.findByText(/Bỏ qua 1 mã phát sinh trong file quét, không có trong danh sách Kho DTP của biên bản nhập hàng \(nhiễu, không tính đối chiếu\): X99999/)).toBeInTheDocument()
    const result = screen.getByRole('region', { name: 'Kết quả đối chiếu' })
    fireEvent.click(within(result).getByRole('button', { name: /Kho DTP/ }))
    expect(within(result).getByText('C02918')).toBeInTheDocument()
    expect(within(result).queryByText('X99999')).not.toBeInTheDocument()
  })

  it('mở trang: dòng AI đã lưu bị nhầm phần thập phân (số ×1000 so với thực nhận) tự sửa lại', async () => {
    store.values.set('pxk_doi_chieu', JSON.stringify({ b1: { phieus: [{
      id: 'p1', kho: 'C', kind: 'ai', name: 'quet.pdf', soPhieu: 'XD2611/04751', images: [], files: [],
      rows: [{ rowId: 'r1', maHang: 'F00629', soLo: '13626G01', soLuong: 3300000, ocr: true, ai: true }],
    }] } }))
    render(<DoiChieuSoSachTab />)
    await vi.waitFor(() => expect(JSON.parse(store.values.get('pxk_doi_chieu')).b1.phieus[0].rows[0]).toMatchObject({ soLuong: 3300, ocrFixed: { soLuong: '3300000' } }))
  })

  it('phiếu PDF tải lên từ trước (đang chờ nhập tay) tự đọc lại khi mở trang', async () => {
    store.values.set('pxk_doi_chieu', JSON.stringify({ b1: { phieus: [{
      id: 'p1', kho: 'DTP', kind: 'tay', name: 'PHIEU_BO_SUNG.pdf', soPhieu: 'XD2611/04824', images: [],
      files: [{ name: 'PHIEU_BO_SUNG.pdf', storagePath: 'pxk/test/a.pdf', type: 'application/pdf' }], rows: [{ rowId: 'r1', maHang: '' }],
    }], scan: { C: null, DTP: null, SO: null }, checked: [] } }))
    render(<DoiChieuSoSachTab />)
    expect(await screen.findByText('PDF gốc · tự đọc 1 dòng')).toBeInTheDocument()
    expect(screen.queryByText('chưa nhập dòng nào')).not.toBeInTheDocument()
    expect(JSON.parse(store.values.get('pxk_doi_chieu')).b1.phieus[0]).toMatchObject({ kind: 'pdf', autoRead: true, rows: [{ maHang: 'C02918' }] })
  })

  it('ảnh phiếu: app đọc chữ, dòng khớp thực nhận tự xác nhận, chỉ dòng lệch cần soát', async () => {
    ocrMock.mockResolvedValue('Ngày 09 tháng 10 năm 2026 Số: FX126/005804\n'
      + '1 C02918 | Conadin Roll-on Strong - Hộp 1 DTP-VNM |LO 154,000 V |011026 v | 06/10/2029\n'
      + '2 L01286 | Laforin - Hộp 1 lọ 500ml DITP-VNM  |LO 56000 vý |010826 | 17/08/2029')
    render(<DoiChieuSoSachTab />)
    fireEvent.change(screen.getByLabelText('Chụp ảnh phiếu Kho DTP'), { target: { files: [new File(['jpg'], 'IMG_1.jpg', { type: 'image/jpeg' })] } })
    // C02918 khớp thực nhận (154, lô 011026) → tự xác nhận; L01286 không có trong thực nhận → cần soát
    expect(await screen.findByText('1 ảnh · đọc từ ảnh 2 dòng — 1 dòng cần soát')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Nhập tay phiếu' })).not.toBeInTheDocument() // không bắt mở soát
    expect(screen.getByText('FX126/005804')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Nhập tay' }))
    const editor = screen.getByRole('region', { name: 'Nhập tay phiếu' })
    expect(within(editor).getByLabelText('Số lượng dòng 2')).toHaveValue('56')
    expect(within(editor).getByLabelText('Mã VT dòng 2').closest('tr')).toHaveClass('bg-amber-50')
    expect(within(editor).getByLabelText('Mã VT dòng 1').closest('tr')).not.toHaveClass('bg-amber-50')
    fireEvent.click(within(editor).getByRole('button', { name: 'Đã soát, lệch thật' }))
    expect(screen.getByText('1 ảnh · đọc từ ảnh 2 dòng · đã soát')).toBeInTheDocument()
    expect(within(editor).getByText(/Đã soát xong/)).toBeInTheDocument()
    expect(JSON.parse(store.values.get('pxk_doi_chieu')).b1.phieus[0].rows).toMatchObject([{ maHang: 'C02918', ocr: true }, { maHang: 'L01286', ocr: true, checked: true }])
  })

  it('ảnh phiếu khớp hết thực nhận thì không cần soát', async () => {
    ocrMock.mockResolvedValue('1 C02918 | Conadin Roll-on Strong - Hộp 1 DTP-VNM |LO 154,000 V |011026 v | 06/10/2029')
    render(<DoiChieuSoSachTab />)
    fireEvent.change(screen.getByLabelText('Chụp ảnh phiếu Kho DTP'), { target: { files: [new File(['jpg'], 'IMG_2.jpg', { type: 'image/jpeg' })] } })
    expect(await screen.findByText('1 ảnh · đọc từ ảnh 1 dòng · khớp thực nhận')).toBeInTheDocument()
  })

  it('không đọc được ảnh thì báo lý do ngay dưới thẻ phiếu', async () => {
    ocrMock.mockRejectedValue(new Error('Không tải được bộ đọc chữ (kiểm tra kết nối mạng).'))
    render(<DoiChieuSoSachTab />)
    fireEvent.change(screen.getByLabelText('Chụp ảnh phiếu Kho C'), { target: { files: [new File(['jpg'], 'IMG_3.jpg', { type: 'image/jpeg' })] } })
    expect(await screen.findByText(/⚠ AI chưa đọc được \(chưa bật AI đọc phiếu.*không đọc được chữ trong ảnh \(Không tải được bộ đọc chữ/)).toBeInTheDocument()
  })

  it('PDF scan (không có chữ): app vẽ trang ra ảnh rồi đọc chữ, dòng khớp thực nhận tự xác nhận', async () => {
    parseItemsMock.empty = true
    ocrPdfMock.mockResolvedValue(['Số: FX126/005804\n1 C02918 Conadin Roll-on Strong - Hộp 1 DTP.VNM LO 154,000 V J011026 06/10/2029'])
    render(<DoiChieuSoSachTab />)
    fireEvent.change(screen.getByLabelText('+ Thêm file Kho DTP'), { target: { files: [new File(['%PDF'], 'scan.pdf', { type: 'application/pdf' })] } })
    expect(await screen.findByText('PDF scan · đọc 1 dòng · khớp thực nhận')).toBeInTheDocument()
    expect(JSON.parse(store.values.get('pxk_doi_chieu')).b1.phieus[0]).toMatchObject({ kind: 'scan', soPhieu: 'FX126/005804', rows: [{ maHang: 'C02918', soLo: '011026', ocr: true }] })
  })

  it('PDF scan nhiều trang: tách mỗi phiếu 1 thẻ; trang trùng số phiếu không tự bỏ — so sánh để anh chọn bản giữ', async () => {
    parseItemsMock.empty = true
    ocrPdfMock.mockImplementation(async (_buf, _accept, onProgress) => {
      onProgress(3, 3)
      return [
        'Số phiếu: XD2611/04789\n1 C02918 Conadin DTP-VNM LO 154,000 011026 06/10/2029',
        'Số phiếu: XD2611/04759\n1 Z00330 Zensalbu CPC1HN-VNM ONG 63.000,000 30426G02 06/07/2029',
        'Số phiếu: XID2611/04759\n1 Z00330 Zensalbu CPC1HN-VNM ONG 48.300,000 30426G02 06/07/2029',
      ]
    })
    render(<DoiChieuSoSachTab />)
    fireEvent.change(screen.getByLabelText('+ Thêm file Kho DTP'), { target: { files: [new File(['%PDF'], 'quet.pdf', { type: 'application/pdf' })] } })
    const panel = await screen.findByRole('alert', { name: 'Phiếu trùng số' })
    expect(within(panel).getByText('63.000 · 06/07/2029')).toHaveClass('bg-red-100')
    expect(within(panel).getByText('48.300 · 06/07/2029')).toHaveClass('bg-red-100')
    expect(screen.getAllByText(/Trùng số phiếu — chờ anh chọn bản giữ/)).toHaveLength(2)
    // chưa chọn: Z00330 chưa tính vào đối chiếu
    const result = screen.getByRole('region', { name: 'Kết quả đối chiếu' })
    fireEvent.click(within(result).getByRole('button', { name: /Kho DTP/ }))
    expect(within(result).queryByText('Z00330')).not.toBeInTheDocument()

    fireEvent.click(within(panel).getByRole('button', { name: 'Giữ bản 2' }))
    expect(screen.queryByRole('alert', { name: 'Phiếu trùng số' })).not.toBeInTheDocument()
    const saved = JSON.parse(store.values.get('pxk_doi_chieu')).b1.phieus
    expect(saved.map(p => [p.soPhieu, Boolean(p.excluded)])).toEqual([['XD2611/04789', false], ['XD2611/04759', true], ['XID2611/04759', false]])
    expect(within(result).getByText('Z00330')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Khôi phục' }))
    expect(await screen.findByRole('alert', { name: 'Phiếu trùng số' })).toBeInTheDocument()

    // chọn ngay trên thẻ phiếu: bấm "Bỏ bản này" ở 1 thẻ thì thẻ còn lại được giữ
    expect(screen.getAllByText(/Trùng với .*Kho DTP, 1 dòng/)).toHaveLength(2)
    fireEvent.click(screen.getAllByRole('button', { name: /^Bỏ bản này/ })[0])
    expect(screen.queryByRole('alert', { name: 'Phiếu trùng số' })).not.toBeInTheDocument()
    expect(JSON.parse(store.values.get('pxk_doi_chieu')).b1.phieus.filter(p => p.excluded)).toHaveLength(1)
  })

  it('AI (Gemini) đọc PDF scan: tách phiếu, dòng khớp thực nhận tự xác nhận, không dùng bộ đọc chữ thường', async () => {
    parseItemsMock.empty = true
    splitMock.mockResolvedValue({ numPages: 1, chunks: [{ pages: [1], images: [] }] })
    chunksAiMock.mockResolvedValue([{ phieus: [
      { soPhieu: 'FX126/005804', trang: [1], rows: [{ maHang: 'C02918', tenHang: 'Conadin', dvt: 'LO', soLuong: '154,000', soLo: '011026', hanDung: '06/10/2029' }] },
    ] }])
    render(<DoiChieuSoSachTab />)
    fireEvent.change(screen.getByLabelText('+ Thêm file Kho DTP'), { target: { files: [new File(['%PDF'], 'quet.pdf', { type: 'application/pdf' })] } })
    expect(await screen.findByText('PDF scan · AI đọc 1 dòng · khớp thực nhận')).toBeInTheDocument()
    expect(ocrPdfMock).not.toHaveBeenCalled()
    expect(splitMock).toHaveBeenCalledWith(expect.anything(), 4)
    expect(JSON.parse(store.values.get('pxk_doi_chieu')).b1.phieus[0]).toMatchObject({ kind: 'ai', soPhieu: 'FX126/005804', rows: [{ maHang: 'C02918', soLuong: 154, hanDung: '2029-10-06', ai: true }] })
  })

  it('PDF scan nhiều trang: chia phần cho AI đọc, phần AI lỗi thì riêng các trang đó đọc bằng bộ đọc chữ thường', async () => {
    parseItemsMock.empty = true
    const chunks = [{ pages: [1, 2, 3, 4] }, { pages: [5, 6, 7, 8] }, { pages: [9] }]
    splitMock.mockResolvedValue({ numPages: 9, chunks })
    chunksAiMock.mockResolvedValue([
      { phieus: [{ soPhieu: 'XD2611/04789', trang: [1, 2], rows: [{ maHang: 'C02918', soLuong: 154, soLo: '011026' }] }] },
      { error: 'Gemini đang quá tải' },
      { phieus: [{ soPhieu: 'XD2611/04800', trang: [1], rows: [{ maHang: 'F00629', soLuong: 3300, soLo: '13626G01' }] }] },
    ])
    ocrPdfMock.mockImplementation(async () => ['', '', '', '', 'Số phiếu: XD2611/04795\n1 Z00330 Zensalbu CPC1HN-VNM ONG 48.300,000 30426G02 06/07/2029', '', '', '', ''])
    render(<DoiChieuSoSachTab />)
    fireEvent.change(screen.getByLabelText('+ Thêm file Kho C'), { target: { files: [new File(['%PDF'], 'quet.pdf', { type: 'application/pdf' })] } })
    expect(await screen.findByText(/AI chưa đọc được trang 5, 6, 7, 8 \(Gemini đang quá tải\)/)).toBeInTheDocument()
    expect(aiMock).not.toHaveBeenCalled()
    expect(ocrPdfMock.mock.calls[0][3]).toEqual([5, 6, 7, 8])
    const saved = JSON.parse(store.values.get('pxk_doi_chieu')).b1.phieus
    expect(saved.map(p => [p.soPhieu, p.kind])).toEqual([['XD2611/04789', 'ai'], ['XD2611/04795', 'scan'], ['XD2611/04800', 'ai']])
    expect(saved[1].pages).toEqual([5, 6, 7, 8])
  })

  it('phần AI bị Supabase ngắt (546) thì tự gửi lại từng trang; còn lỗi thì bấm "AI đọc lại" trên thẻ đọc thường', async () => {
    parseItemsMock.empty = true
    const img = page => ({ page, bytes: new Uint8Array(1), width: 1, height: 1 })
    splitMock.mockResolvedValue({ numPages: 3, chunks: [{ pages: [1], images: [img(1)] }, { pages: [2, 3], images: [img(2), img(3)] }] })
    const p1 = { soPhieu: 'XD2611/04789', trang: [1], rows: [{ maHang: 'C02918', soLuong: 154, soLo: '011026' }] }
    const zen = { soPhieu: 'XD2611/04795', trang: [1], rows: [{ maHang: 'Z00330', soLuong: 48300, soLo: '30426G02' }] }
    chunksAiMock
      .mockResolvedValueOnce([{ phieus: [p1] }, { error: 'hàm PXK-OCR báo lỗi 546: Edge Function returned a non-2xx status code' }])
      // gửi lại từng trang: trang 2 được, trang 3 vẫn lỗi
      .mockResolvedValueOnce([{ phieus: [zen] }, { error: 'hàm PXK-OCR báo lỗi 546: Edge Function returned a non-2xx status code' }])
    ocrPdfMock.mockImplementation(async () => ['', '', 'Số phiếu: XD2611/04800\n1 F00629 Falgankid CPC1HN-VNM ONG 3.300,000 13626G01 12/07/2029'])
    render(<DoiChieuSoSachTab />)
    fireEvent.change(screen.getByLabelText('+ Thêm file Kho C'), { target: { files: [new File(['%PDF'], 'quet.pdf', { type: 'application/pdf' })] } })
    expect(await screen.findByText(/AI chưa đọc được trang 3 \(hàm PXK-OCR báo lỗi 546/)).toBeInTheDocument()
    expect(chunksAiMock.mock.calls[1][0].map(c => c.pages)).toEqual([[2], [3]])
    expect(ocrPdfMock.mock.calls[0][3]).toEqual([3])
    let saved = JSON.parse(store.values.get('pxk_doi_chieu')).b1.phieus
    expect(saved.map(p => [p.soPhieu, p.kind, p.pages])).toEqual([['XD2611/04789', 'ai', [1]], ['XD2611/04795', 'ai', [2]], ['XD2611/04800', 'scan', [3]]])

    // bấm "AI đọc lại" trên thẻ đọc thường → AI đọc riêng trang 3
    splitMock.mockResolvedValue({ numPages: 3, chunks: [{ pages: [3], images: [img(3)] }] })
    chunksAiMock.mockResolvedValueOnce([{ phieus: [{ soPhieu: 'XD2611/04800', trang: [1], rows: [{ maHang: 'F00629', soLuong: 3300, soLo: '13626G01' }] }] }])
    fireEvent.click(screen.getByRole('button', { name: 'AI đọc lại' }))
    await vi.waitFor(() => expect(JSON.parse(store.values.get('pxk_doi_chieu')).b1.phieus[2].kind).toBe('ai'))
    expect(screen.queryByRole('button', { name: /AI đọc lại|AI đang đọc/ })).not.toBeInTheDocument()
    expect(splitMock).toHaveBeenLastCalledWith(expect.anything(), 4, [3])
    saved = JSON.parse(store.values.get('pxk_doi_chieu')).b1.phieus
    expect(saved.map(p => [p.soPhieu, p.kind, p.pages, p.name])).toEqual([
      ['XD2611/04789', 'ai', [1], 'quet.pdf · trang 1'], ['XD2611/04795', 'ai', [2], 'quet.pdf · trang 2'], ['XD2611/04800', 'ai', [3], 'quet.pdf · trang 3'],
    ])
  })

  it('"AI đọc lại tất cả": các thẻ đọc thường của 1 kho được AI đọc lại cùng lượt, mỗi thẻ báo trạng thái riêng', async () => {
    parseItemsMock.empty = true
    splitMock.mockImplementation(async (_buf, _size, pages) => ({ numPages: 2, chunks: (pages || [1, 2]).map(n => ({ pages: [n], images: [] })) }))
    chunksAiMock.mockResolvedValueOnce([{ error: 'Hết lượt miễn phí của Gemini (thử lại sau)' }, { error: 'Hết lượt miễn phí của Gemini (thử lại sau)' }])
    ocrPdfMock.mockImplementation(async () => [
      'Số phiếu: XD2611/04789\n1 C02918 Conadin DTP-VNM LO 154,000 011026 06/10/2029',
      'Số phiếu: XD2611/04800\n1 F00629 Falgankid CPC1HN-VNM ONG 3.300,000 13626G01 12/07/2029',
    ])
    render(<DoiChieuSoSachTab />)
    fireEvent.change(screen.getByLabelText('+ Thêm file Kho C'), { target: { files: [new File(['%PDF'], 'quet.pdf', { type: 'application/pdf' })] } })
    const all = await screen.findByRole('button', { name: 'AI đọc lại tất cả (2)' })
    const byPage = { 1: { soPhieu: 'XD2611/04789', trang: [1], rows: [{ maHang: 'C02918', soLuong: 154, soLo: '011026' }] }, 2: { soPhieu: 'XD2611/04800', trang: [1], rows: [{ maHang: 'F00629', soLuong: 3300, soLo: '13626G01' }] } }
    chunksAiMock.mockImplementation(async chunks => chunks.map(c => ({ phieus: [byPage[c.pages[0]]] })))
    fireEvent.click(all)
    await vi.waitFor(() => expect(JSON.parse(store.values.get('pxk_doi_chieu')).b1.phieus.map(p => p.kind)).toEqual(['ai', 'ai']))
    expect(splitMock.mock.calls.slice(1).map(c => c[2]).sort()).toEqual([[1], [2]])
    await vi.waitFor(() => expect(screen.queryByRole('button', { name: /AI đọc lại tất cả|AI đang đọc/ })).not.toBeInTheDocument())
  })
})

describe('Đối chiếu sổ sách (PXK) — chọn chuyến theo Năm > Tháng > Chuyến, đổi tên chuyến', () => {
  const mk = (id, ngayNhap, processedAt) => ({ ...batch, id, processedAt, pdfMetadata: { ngayNhap } })
  beforeEach(() => {
    store.values.set('goods_receipt_batches', JSON.stringify([
      mk('n1', '13/11/2026', '2026-11-14T06:44:00Z'), mk('n2', '06/11/2026', '2026-11-06T15:53:00Z'),
      mk('o1', '29/10/2026', '2026-10-31T15:40:00Z'), mk('s1', '26/9/2026', '2026-09-26T07:09:00Z'),
    ]))
  })

  it('lọc tháng chỉ hiện chuyến trong tháng; đổi tháng chọn chuyến mới nhất của tháng đó', () => {
    render(<DoiChieuSoSachTab />)
    const chuyen = screen.getByRole('combobox', { name: 'Chuyến nhập hàng' })
    expect(within(chuyen).getAllByRole('option')).toHaveLength(2)
    expect(within(chuyen).getAllByRole('option')[0].textContent).toMatch(/^Chuyến 2 · Ngày nhập 13\/11\/2026/)
    fireEvent.change(screen.getByRole('combobox', { name: 'Tháng' }), { target: { value: '09' } })
    expect(screen.getByRole('combobox', { name: 'Chuyến nhập hàng' })).toHaveValue('s1')
    expect(within(screen.getByRole('combobox', { name: 'Tháng' })).getAllByRole('option').map(o => o.value)).toEqual(['11', '10', '09'])
  })

  it('đổi tên chuyến, lưu lại; để trống thì về tên mặc định', () => {
    render(<DoiChieuSoSachTab />)
    fireEvent.click(screen.getByRole('button', { name: 'Đổi tên' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Tên chuyến nhập hàng' }), { target: { value: 'Hàng Hà Nội tuần 46' } })
    fireEvent.click(screen.getByRole('button', { name: 'Lưu tên' }))
    expect(within(screen.getByRole('combobox', { name: 'Chuyến nhập hàng' })).getAllByRole('option')[0].textContent).toBe('Hàng Hà Nội tuần 46') // đúng tên đã đặt
    expect(JSON.parse(store.values.get('goods_receipt_batches')).find(b => b.id === 'n1').ten).toBe('Hàng Hà Nội tuần 46') // lưu trên chuyến, dùng chung tab Nhập hàng
    fireEvent.click(screen.getByRole('button', { name: 'Đổi tên' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Tên chuyến nhập hàng' }), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Lưu tên' }))
    expect(within(screen.getByRole('combobox', { name: 'Chuyến nhập hàng' })).getAllByRole('option')[0].textContent).toMatch(/^Chuyến 2 · /)
  })
})

describe('Đối chiếu sổ sách (PXK) — cảnh báo hàng SO thiếu "(SO)" trong tên', () => {
  it('mã có trên phiếu Kho SO nhưng tên ở biên bản nhập hàng không có "(SO)" → báo lý do và cách sửa', () => {
    const ph = newPxkPhieu({ kho: 'SO', soPhieu: 'XD2611/05444', rows: [newPxkRow({ maHang: 'F00629', tenHang: 'Falgankid', soLo: '13626G01', soLuong: '3300' })] })
    store.values.set('pxk_doi_chieu', JSON.stringify({ b1: { phieus: [ph] } }))
    render(<DoiChieuSoSachTab />)
    const alert = screen.getByRole('alert')
    expect(alert.textContent).toMatch(/F00629 · Falgankid 25 mg\/ml/)
    expect(alert.textContent).toMatch(/thêm "\(SO\)" vào tên hàng/)
  })

  it('phiếu Kho SO có hàng Kho C: nút chuyển dòng phiếu sang Kho C, Kho C khớp, Kho SO hết lệch, trả về được', () => {
    const z = { maHang: 'Z00400', tenHang: 'Zentokid C&F - Hộp 1 lọ 20ml', dvt: 'LO', soLo: '020126', hanDung: '2029-01-16', slHoaDon: 240, slThucTe: null }
    store.values.set('goods_receipt_batches', JSON.stringify([{ ...batch, khoC: [...batch.khoC, z] }]))
    const ph = { ...newPxkPhieu({ kho: 'SO', kind: 'pdf', soPhieu: 'FX126/007248' }), rows: [newPxkRow({ maHang: 'Z00400', tenHang: z.tenHang, dvt: 'LO', soLuong: 240, soLo: '020126', hanDung: '2029-01-16' })] }
    store.values.set('pxk_doi_chieu', JSON.stringify({ b1: { phieus: [ph], scan: { C: null, DTP: null, SO: null }, checked: [] } }))
    render(<DoiChieuSoSachTab />)
    const result = screen.getByRole('region', { name: 'Kết quả đối chiếu' })
    fireEvent.click(within(result).getByRole('button', { name: /^Kho SO/ }))
    expect(within(result).getByText('Có trên PXK, không nhận')).toBeInTheDocument()
    fireEvent.click(within(result).getByRole('button', { name: 'Hàng nhận ở Kho C → chuyển dòng phiếu sang Kho C' }))
    expect(within(result).queryByText('Có trên PXK, không nhận')).toBeNull()
    expect(JSON.parse(store.values.get('pxk_doi_chieu')).b1.phieus[0].rows[0].kho).toBe('C')
    expect(screen.getByText('1 dòng tính vào Kho C')).toBeInTheDocument() // ghi trên thẻ phiếu
    fireEvent.click(within(result).getByRole('button', { name: /^Kho C/ }))
    const row = within(result).getByText('Z00400').closest('tr')
    expect(within(row).getByText('Khớp')).toBeInTheDocument()
    expect(within(row).getByText('FX126/007248', { selector: 'td' })).toBeInTheDocument()
    expect(row.textContent).toMatch(/Dòng phiếu FX126\/007248 chuyển từ Kho SO/)
    fireEvent.click(within(row).getByRole('button', { name: 'Trả về' }))
    expect('kho' in JSON.parse(store.values.get('pxk_doi_chieu')).b1.phieus[0].rows[0]).toBe(false)
  })

  it('"Hàng thuộc Kho SO": biên bản nhập hàng ghi Kho DTP nhưng hàng là Kho SO — dòng phiếu và thực nhận cùng về Kho SO, trả về được', () => {
    const p = { maHang: 'P01597', tenHang: 'Premical D3,K2 - Hộp 4 vỉ x 5 ống 10 ml', dvt: 'ONG', soLo: '09826L01', hanDung: '2028-11-22', slHoaDon: 1920, slThucTe: null }
    store.values.set('goods_receipt_batches', JSON.stringify([{ ...batch, khoLgt: [...batch.khoLgt, p] }]))
    const ph = { ...newPxkPhieu({ kho: 'C', kind: 'anh', soPhieu: 'XD2611/05914' }), rows: [newPxkRow({ maHang: 'P01597', tenHang: p.tenHang, dvt: 'ONG', soLuong: 1920, soLo: '09826L01', hanDung: '2028-11-22' })] }
    store.values.set('pxk_doi_chieu', JSON.stringify({ b1: { phieus: [ph], scan: { C: null, DTP: null, SO: null }, checked: [] } }))
    render(<DoiChieuSoSachTab />)
    const result = screen.getByRole('region', { name: 'Kết quả đối chiếu' })
    fireEvent.click(within(result).getByRole('button', { name: /^Kho C/ }))
    fireEvent.click(within(result).getByRole('button', { name: 'Hàng P01597 lô 09826L01 thuộc kho SO' }))
    const saved = JSON.parse(store.values.get('pxk_doi_chieu')).b1
    expect(saved.phieus[0].rows[0].kho).toBe('SO')
    expect(Object.values(saved.recKho)).toEqual(['SO'])
    expect(within(result).queryByText('P01597')).toBeNull() // Kho C hết lệch
    fireEvent.click(within(result).getByRole('button', { name: /^Kho SO/ }))
    const row = within(result).getByText('P01597').closest('tr')
    expect(within(row).getByText('Khớp')).toBeInTheDocument()
    expect(row.textContent).toMatch(/Thực nhận chuyển từ Kho DTP/)
    fireEvent.click(within(result).getByRole('button', { name: /^Kho DTP/ }))
    expect(within(result).queryByText('P01597')).toBeNull() // Kho DTP không còn "Không có trên PXK"
    fireEvent.click(within(result).getByRole('button', { name: /^Kho SO/ }))
    const row2 = within(result).getByText('P01597').closest('tr')
    fireEvent.click(within(within(row2).getByText(/Thực nhận chuyển từ Kho DTP/)).getByRole('button', { name: 'Trả về' }))
    expect(JSON.parse(store.values.get('pxk_doi_chieu')).b1.recKho).toEqual({})
  })
})
