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
vi.mock('../../data/workspace', () => ({ opsStore: store.opsStore, refreshSetting: async k => store.values.get(k) ?? null }))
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
    for (const k of ['dsgh', 'dtt', 'vtpC', 'vtpD', 'cb', 'spxD']) expect(screen.getByTestId(`slot-${k}`)).toBeInTheDocument()
    expect(within(screen.getByTestId('slot-spxD')).getByText('SPX-U — Kho DTP')).toBeInTheDocument() // ô 6, không bắt buộc
    expect(within(screen.getByTestId('slot-spxD')).queryByText('bắt buộc')).toBeNull()
    expect(within(screen.getByTestId('slot-cb')).getByText(/Không bắt buộc — app đếm số đơn vận đơn gộp CB theo Bảng check/)).toBeInTheDocument() // ô 5 không bắt buộc
    expect(within(screen.getByTestId('slot-cb')).queryByText(/Chưa có file/)).toBeNull()
    expect(screen.queryByTestId('slot-so')).toBeNull()
    expect(screen.getByText(/Tải file ① Danh sách giao hàng/)).toBeInTheDocument()
    // mỗi ô ghi sẵn cần xuất khoảng ngày nào (chưa chọn tuần thì ghi quy tắc)
    expect(screen.getByTestId('xuat-dtt')).toHaveTextContent('từ 2 tuần trước → hết tuần')
    expect(screen.getByTestId('xuat-vtpC')).toHaveTextContent('đúng tuần báo cáo')
    fireEvent.click(screen.getByRole('button', { name: /^Đơn SO/ }))
    expect(screen.getByTestId('slot-so')).toBeInTheDocument()
    expect(screen.getByTestId('slot-spx')).toBeInTheDocument()
    expect(screen.queryByTestId('slot-dsgh')).toBeNull()
  })

  it('sổ Theo dõi ship COD phủ lên Vấn đề phát sinh: kết quả gọi khách thay lý do, đơn chưa gắn cờ thì ẩn', async () => {
    seed()
    const ev = [{ t: '2026-12-02 09:00:00', ly: 'Người nhận hẹn lại ngày giao' }]
    store.opsStore.setItem('shipcod_ledger', JSON.stringify({ notes: {}, ups: [{ at: '2026-12-03 09:00:00', dv: 'spx', n: 1 }], orders: {
      SPXVN1: { mvd: 'SPXVN1', dv: 'spx', nn: 'Khách Web', tinh: 'Tỉnh Đồng Nai', ngay: '2026-12-01', ev, giao: '', hoan: '', kq: { 1: 'Khách hẹn giao lại' }, vd: true },
    } }))
    render(<BaoCaoTuanDemoTab />)
    fireEvent.click(screen.getByRole('button', { name: /^Đơn SO/ }))
    expect(screen.getByText('Khách hẹn giao lại')).toBeInTheDocument()
    cleanup()
    const L = JSON.parse(store.values.get('shipcod_ledger'))
    delete L.orders.SPXVN1.vd
    store.opsStore.setItem('shipcod_ledger', JSON.stringify(L))
    render(<BaoCaoTuanDemoTab />)
    fireEvent.click(screen.getByRole('button', { name: /^Đơn SO/ }))
    expect(screen.queryByText('Mã vận đơn SPXVN1')).toBeNull()
    expect(screen.getByTestId('cod-an')).toHaveTextContent('1 đơn ship COD chưa gắn cờ ở mục Theo dõi ship COD — không tính vào mục này.')
    fireEvent.click(within(screen.getByTestId('cod-an')).getByRole('button', { name: 'Xem danh sách' }))
    expect(screen.getByTestId('cod-an-list')).toHaveTextContent('SPXVN1 · Khách Web · trạng thái hãng: Chờ giao lại')
    // cắm cờ ở tab Theo dõi ship COD (tab khác) → bấm Refresh, không cần tải lại trang
    L.orders.SPXVN1.vd = true
    store.opsStore.setItem('shipcod_ledger', JSON.stringify(L))
    fireEvent.click(screen.getByRole('button', { name: /Refresh cờ ship COD/ }))
    expect(await screen.findByText('Mã vận đơn SPXVN1')).toBeInTheDocument()
    expect(screen.getByText('Đã cập nhật đơn cắm cờ từ mục Theo dõi ship COD.')).toBeInTheDocument()
  })

  it('thả nhiều file 1 lần: app tự xếp vào đúng ô của cả 2 luồng', async () => {
    const XLSX = await import('xlsx')
    const mk = (name, aoa) => {
      const wb = XLSX.utils.book_new()
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'S')
      const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })
      const f = new File([buf], name)
      f.arrayBuffer = async () => buf
      return f
    }
    const KH = ['Mã kiện hàng', 'Đơn vị vận chuyển', 'Bốc hàng', 'Đóng hàng', 'Ngày tạo']
    const files = [
      mk('bang-check.xlsx', [KH, ['A1', 'Viettel Post', '', '', '']]),
      mk('dong-goi.xlsx', [KH, ['S1', 'Đơn TMĐT', '', '', '']]),
      mk('cod.xlsx', [['Tracking No.', 'Tracking Status', 'Sender Name'], ['SPXVN1', 'Đã giao', 'Công ty Dược A']]),
      mk('la.xlsx', [['abc'], ['1']]),
    ]
    render(<BaoCaoTuanDemoTab />)
    fireEvent.change(screen.getByLabelText('Chọn nhiều file cùng lúc'), { target: { files } })
    const res = await screen.findByTestId('bulk-result')
    expect(res).toHaveTextContent('bang-check.xlsx → ô 2 Bảng check kiện hàng (Đơn truyền thống)')
    expect(res).toHaveTextContent('dong-goi.xlsx → ô 1 Báo cáo đóng gói (Đơn SO) (Đơn SO)')
    expect(res).toHaveTextContent('cod.xlsx → ô 2 cod_SPX (Đơn SO)')
    expect(res).toHaveTextContent('la.xlsx — không nhận ra loại file')
    expect(JSON.parse(store.values.get('bctuan_hcm_f_so')).name).toBe('dong-goi.xlsx')
    expect(JSON.parse(store.values.get('bctuan_hcm_f_dtt')).name).toBe('bang-check.xlsx')
    expect(JSON.parse(store.values.get('bctuan_hcm_f_spx')).name).toBe('cod.xlsx')
  })

  it('luồng Đơn truyền thống: báo cáo, đơn website SPX chuyển sang Đơn SO, NV kinh doanh được lưu', () => {
    seed()
    render(<BaoCaoTuanDemoTab />)
    expect(screen.getByText(/BÁO CÁO TUẦN/)).toBeInTheDocument()
    expect(within(screen.getByTestId('card-oto')).getByText('2')).toBeInTheDocument()
    // khung đen: Đã giao / Thất bại chỉ tính giao trực tiếp (ô tô + xe máy)
    expect(screen.getByText('Đã giao trực tiếp')).toBeInTheDocument()
    expect(screen.queryByText('Thu hộ')).toBeNull() // bỏ theo dõi Thu hộ
    expect(screen.getAllByRole('columnheader', { name: 'Mã đơn' }).length).toBeGreaterThan(0) // Vấn đề phát sinh Đơn truyền thống có cột Mã đơn
    expect(screen.getByText('tỉ lệ 50,0% · ô tô 1 · xe máy 0')).toBeInTheDocument()
    expect(screen.getByText('giao trực tiếp · ô tô 1 · xe máy 0')).toBeInTheDocument()
    // chỉ ghi tổng số Đơn C / Đơn DTP; thiếu Bảng check kiện hàng thì báo chưa tách được
    expect(screen.getByText('chưa tách Đơn C / DTP (thiếu Bảng check kiện hàng)')).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Lọc kênh' })).toBeNull()
    expect(screen.getByText(/1 đơn website \(người tạo kiện online\) — tính ở luồng Đơn SO/)).toBeInTheDocument()
    expect(screen.queryByTestId('card-spx')).toBeNull()
    // Chi tiết nhân viên: không còn ô chọn Xe máy / Ô tô, hiện cả 2 bảng cùng lúc
    expect(screen.queryByLabelText('Nhóm xem chi tiết nhân viên')).toBeNull()
    expect(screen.getByText(/Chi tiết nhân viên — giao trực tiếp Xe máy/)).toBeInTheDocument()
    expect(screen.getByText(/Chi tiết nhân viên — giao trực tiếp Ô tô/)).toBeInTheDocument()
    // mục Vấn đề: mỗi đơn 1 dòng, nút Sửa (NV kinh doanh, vấn đề, nhóm…), ↺ Gốc trả về dữ liệu file
    fireEvent.click(screen.getByRole('button', { name: 'Sửa Nhà thuốc Hai' }))
    fireEvent.change(screen.getByLabelText('Sửa NV kinh doanh'), { target: { value: 'NVKD 01' } })
    fireEvent.change(screen.getByLabelText('Sửa vấn đề'), { target: { value: 'Khách đóng cửa' } })
    fireEvent.change(screen.getByLabelText('Nhóm vấn đề'), { target: { value: 'Liên hệ KH / Định vị' } })
    fireEvent.click(screen.getByRole('button', { name: 'Lưu' }))
    expect(JSON.parse(store.values.get('bctuan_nvkd'))).toEqual({ K2: 'NVKD 01' })
    expect(JSON.parse(store.values.get('bctuan_vande_edit')).K2).toMatchObject({ vanDe: 'Khách đóng cửa', nhom: 'Liên hệ KH / Định vị' })
    expect(screen.getByText('Liên hệ KH / Định vị — 1 thất bại')).toBeInTheDocument()
    expect(screen.getByText('Khách đóng cửa')).toBeInTheDocument()
    expect(screen.queryByText(/đã sửa/)).toBeNull()
    // sửa Trạng thái thành "Giao lại thành công": ô xanh, không tính vào khung Thất bại, dòng vẫn ở mục Vấn đề
    fireEvent.click(screen.getByRole('button', { name: 'Sửa Nhà thuốc Hai' }))
    fireEvent.change(screen.getByLabelText('Sửa trạng thái'), { target: { value: 'Giao lại thành công' } })
    fireEvent.change(screen.getByLabelText('Sửa giao bởi'), { target: { value: 'Xe máy · Shipper B' } }) // sửa luôn ô Giao bởi
    fireEvent.click(screen.getByRole('button', { name: 'Lưu' }))
    expect(screen.getByText('Giao lại thành công')).toHaveStyle({ background: '#0a9a4d' }) // xanh lá như app Viettel Post
    expect(screen.getByText('Xe máy · Shipper B')).toBeInTheDocument()
    expect(JSON.parse(store.values.get('bctuan_vande_edit')).K2.by).toBe('Xe máy · Shipper B')
    fireEvent.click(screen.getByRole('button', { name: 'Sửa Nhà thuốc Hai' }))
    fireEvent.change(screen.getByLabelText('Sửa trạng thái'), { target: { value: 'Hoàn thành' } })
    fireEvent.click(screen.getByRole('button', { name: 'Lưu' }))
    expect(screen.getByText('Hoàn thành')).toHaveStyle({ background: '#0a9a4d' }) // Hoàn thành cũng nhãn xanh
    expect(screen.getByText('Liên hệ KH / Định vị — 0 thất bại · 1 giao lại thành công')).toBeInTheDocument()
    expect(screen.getByText('giao trực tiếp · ô tô 0 · xe máy 0')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Sửa Nhà thuốc Hai' }))
    fireEvent.click(screen.getByRole('button', { name: '↺ Gốc' }))
    expect(JSON.parse(store.values.get('bctuan_vande_edit'))).toEqual({})
    // Xoá dòng khỏi mục Vấn đề (có hỏi lại), Hiện lại được
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    fireEvent.click(screen.getByRole('button', { name: 'Xoá Nhà thuốc Hai' }))
    expect(screen.queryByText('Nhà thuốc Hai')).toBeNull()
    expect(JSON.parse(store.values.get('bctuan_vande_edit')).K2).toEqual({ an: true })
    // khung đen Thất bại đếm theo mục Vấn đề đã sửa: dòng đã xoá không tính
    expect(screen.getByText('giao trực tiếp · ô tô 0 · xe máy 0')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '↺ Hiện lại' }))
    expect(screen.getByText('Nhà thuốc Hai')).toBeInTheDocument()
    expect(screen.getByText('giao trực tiếp · ô tô 1 · xe máy 0')).toBeInTheDocument()
    expect(JSON.parse(store.values.get('bctuan_vande_edit'))).toEqual({})
    expect(screen.getByText('Thời gian nhận hàng — 1 thất bại')).toBeInTheDocument()
  })

  // Số đơn chính thức đếm theo bản cũ (từng dòng Bảng check kiện hàng + VTP + số nhập tay), không theo Danh sách giao hàng.
  it('Tổng đơn / Đơn C / Đơn DTP đếm theo Bảng check kiện hàng như bản cũ; tồn chưa giao và tồn chưa gửi chành ghi riêng', () => {
    seed()
    const r = (kien, tao, dt, o = {}) => ({ kien, boc: '', dong: '', dt, tao, mvd: '', hd: '', maKh: '', kh: '', ngay: '2026-12-01', ng: '', tk: '', ...o })
    put('dtt', [r('K1', '0201.kho', 'GIAO HÀNG TRỰC TIẾP'), r('K2', '0201.kho', 'GIAO HÀNG TRỰC TIẾP'), r('K9', '0201.kho', 'Nhà xe Hùng'), r('D1', 'adminIT', 'GIAO HÀNG TRỰC TIẾP')])
    render(<BaoCaoTuanDemoTab />)
    // C = 2 trực tiếp + 1 chành; DTP = 1 trực tiếp → tổng 4 (dù Danh sách giao hàng chỉ có 3 kiện)
    expect(screen.getByText('Đơn C 3 · Đơn DTP 1')).toBeInTheDocument()
    const table = within(screen.getByTestId('dem-table'))
    expect(table.getByText('Tổng đơn').closest('tr')).toHaveTextContent('4')
    // tồn chưa giao / chưa gửi chành không cộng vào tổng (tránh trùng tuần sau)
    fireEvent.change(screen.getByLabelText('Đơn C chưa giao — BV'), { target: { value: '5' } })
    fireEvent.change(screen.getByLabelText('Đơn DTP chưa giao — NT'), { target: { value: '2' } })
    fireEvent.change(screen.getByLabelText('Đơn C chưa gửi chành'), { target: { value: '3' } })
    expect(screen.getByText('Đơn C 3 · Đơn DTP 1')).toBeInTheDocument()
    // thẻ Chành xe khớp bảng Số đơn: 1 dòng chành (Bảng check); tồn chưa gửi chành 3 ghi riêng
    const chanh = within(screen.getByTestId('card-chanh'))
    expect(chanh.getByText('1')).toBeInTheDocument()
    expect(chanh.getByText('Tồn chưa gửi chành cuối tuần (nhập tay) · không cộng vào tổng').nextSibling).toHaveTextContent('3')
    expect(JSON.parse(store.values.get('bctuan_hcm_manual'))).toEqual({ cKh: { bv: 5 }, dKh: { nt: 2 }, cChuaGui: 3 })
    // ô Chưa giao trực tiếp trên khung đen: chỉ số chưa giao nhập tay theo loại khách hàng, không tính đối tác
    expect(screen.getByText('Tồn chưa giao trực tiếp')).toBeInTheDocument()
    expect(screen.getAllByText('Đơn C: 5 BV · Đơn DTP: 2 NT').length).toBeGreaterThan(0)
    expect(within(screen.getByTestId('dem-table')).getByText(/Tồn chưa giao trực tiếp cuối tuần/)).toBeInTheDocument()
    expect(within(screen.getByTestId('dem-table')).getByText(/Tồn chưa gửi chành cuối tuần/)).toBeInTheDocument()
    // ghi chú đơn chưa cộng chỉ hiện trên app, không vào ảnh báo cáo
    for (const re of [/Tồn chưa giao trực tiếp cuối tuần/, /Tồn chưa gửi chành cuối tuần/]) expect(within(screen.getByTestId('dem-table')).getByText(re).closest('[data-noexport]')).not.toBeNull()
    expect(chanh.getByText('Tồn chưa gửi chành cuối tuần (nhập tay) · không cộng vào tổng').closest('[data-noexport]')).not.toBeNull()
    // thanh trạng thái cùng màu chữ chú thích: phần đã giao luôn xanh lá
    const seg = ['card-oto-bar', 'card-xemay-bar'].flatMap(id => [...screen.getByTestId(id).children])
    expect(seg.length).toBeGreaterThan(0)
    expect(seg.every(x => ['rgb(5, 150, 105)', 'rgb(249, 115, 22)', 'rgb(148, 163, 184)', 'rgb(239, 68, 68)'].includes(x.style.background))).toBe(true)
  })

  // Đơn ở dòng "Khác" (chưa rõ quận): cột "Tính vào tuyến" để anh gán 1 tuyến giao trực tiếp hoặc Chành xe, lưu theo mã kiện.
  it('dòng Khác: gán tuyến cho từng đơn, lưu lại, đơn đã gán vẫn nằm trong danh sách', () => {
    seed() // K1, K2 giao trực tiếp, không có địa chỉ → chưa rõ quận
    render(<BaoCaoTuanDemoTab />)
    fireEvent.click(screen.getByRole('button', { name: 'Khác' }))
    const list = within(screen.getByTestId('ds-khac'))
    const sel = list.getByLabelText('Tính vào tuyến — K1')
    expect(sel.value).toBe('')
    fireEvent.change(sel, { target: { value: 'Quận 1, 3, Phú Nhuận' } })
    fireEvent.change(list.getByLabelText('Tính vào tuyến — K2'), { target: { value: 'chanh' } })
    expect(JSON.parse(store.values.get('bctuan_hcm_tuyen_gan'))).toEqual({ K1: 'Quận 1, 3, Phú Nhuận', K2: 'chanh' })
    // sau khi gán, 2 đơn rời dòng Khác nhưng vẫn còn trong danh sách với lựa chọn đã chọn
    expect(within(screen.getByTestId('ds-khac')).getByLabelText('Tính vào tuyến — K1').value).toBe('Quận 1, 3, Phú Nhuận')
    expect(within(screen.getByTestId('ds-khac')).getByLabelText('Tính vào tuyến — K2').value).toBe('chanh')
    // gán lại "Chưa gán" thì xoá khỏi bản lưu
    fireEvent.change(within(screen.getByTestId('ds-khac')).getByLabelText('Tính vào tuyến — K1'), { target: { value: '' } })
    expect(JSON.parse(store.values.get('bctuan_hcm_tuyen_gan'))).toEqual({ K2: 'chanh' })
  })

  it('ghi chú dưới bảng Số đơn nêu số đơn lệch giữa thẻ (ngày giao) và bảng (ngày tạo kiện), chỉ trên app', () => {
    seed()
    const r = (kien, tao, tk) => ({ kien, boc: '', dong: '', dt: 'GIAO HÀNG TRỰC TIẾP', tao, mvd: '', hd: `HD-${kien}`, maKh: '', kh: '', ngay: tk.slice(0, 10), tk, ng: '' })
    // K1, K2 (Danh sách giao hàng, hạn chuyển 01/12): K1 tạo trước tuần, K2 trong tuần; X9 tạo trong tuần nhưng không có trong Danh sách giao hàng
    put('dtt', [r('K1', '0201.kho', '2026-11-20 08:00:00'), r('K2', '0201.kho', '2026-12-01 08:00:00'), r('X9', '0201.kho', '2026-12-01 10:00:00')])
    render(<BaoCaoTuanDemoTab />)
    const note = screen.getByTestId('note-hai-moc')
    expect(note).toHaveTextContent('ngày giao')
    expect(note).toHaveTextContent('1 đơn tạo kiện ngoài tuần nhưng giao trong tuần')
    expect(note).toHaveTextContent('1 đơn tạo kiện trong tuần nhưng chưa có trong Danh sách giao hàng')
    expect(note.dataset.noexport).toBe('1')
  })

  it('luồng Đơn SO: đơn sàn theo shop, đơn website theo trạng thái SPX', () => {
    seed()
    render(<BaoCaoTuanDemoTab />)
    fireEvent.click(screen.getByRole('button', { name: /^Đơn SO/ }))
    expect(screen.getAllByText('Zentokid Vietnam Shopee').length).toBeGreaterThan(0) // chú thích thanh cơ cấu + bảng xếp hạng shop
    expect(screen.getByTestId('so-mix')).toBeInTheDocument()
    expect(within(screen.getByTestId('card-web')).getByText('Thất bại')).toBeInTheDocument()
    expect(screen.getByText('Thời gian nhận hàng — 1 thất bại')).toBeInTheDocument()
    expect(screen.getByText('Khách Web')).toBeInTheDocument() // đơn website liệt kê riêng, không gộp
    expect(screen.getByText('Mã vận đơn SPXVN1')).toBeInTheDocument() // Đơn SO ghi mã vận đơn SPX, không ghi mã kiện
    expect(screen.getByTestId('don-dat')).toBeInTheDocument() // mục Đơn đạt trong báo cáo
    expect(within(screen.getByTestId('don-dat')).getByText(/Chưa tính được đơn đạt/)).toBeInTheDocument() // file cũ chưa có mốc thời gian → nhắc tải lại
    expect(screen.getByTestId('don-dat-tracker')).toBeInTheDocument() // khung theo dõi riêng, ngoài báo cáo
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

    // khung Nhân viên hỗ trợ kho HCM lưu riêng
    fireEvent.click(screen.getByRole('button', { name: /NV hỗ trợ kho HCM \(0\)/ }))
    const dlg = screen.getByRole('dialog', { name: 'Nhân viên hỗ trợ kho HCM' })
    fireEvent.click(within(dlg).getByRole('button', { name: '+ Thêm người' }))
    fireEvent.change(within(dlg).getByLabelText('Tên'), { target: { value: 'Kho Một' } })
    fireEvent.click(within(dlg).getByRole('button', { name: 'Lưu danh sách' }))
    expect(JSON.parse(store.values.get('bctuan_hotro_kho_hcm'))).toEqual([{ ten: 'Kho Một', sdt: '', pt: 'xemay' }])
  })

  it('ô tải file ghi khoảng ngày cần xuất theo tuần đã chọn; file đếm thẳng lệch tuần thì cảnh báo đỏ, Bảng check chưa đủ rộng thì nhắc vàng', () => {
    seed()
    store.opsStore.setItem('bctuan_hcm_range', JSON.stringify({ from: '2026-12-05', to: '2026-12-11' }))
    put('vtpC', [{ mvd: 'V1', tt: 'Giao thành công', gui: 'CN HCM', ngay: '2026-12-02' }])
    put('dtt', [{ kien: 'K1', boc: '', dong: '', dt: 'GIAO HÀNG TRỰC TIẾP', tao: '0201.kho', mvd: '', hd: '', maKh: '', kh: '', ngay: '2026-12-06', ng: '', tk: '' }])
    render(<BaoCaoTuanDemoTab />)
    expect(screen.getByTestId('xuat-dtt')).toHaveTextContent('21/11 → 11/12')
    expect(screen.getByTestId('xuat-vtpC')).toHaveTextContent('đúng 05/12 → 11/12')
    expect(screen.getByTestId('warn-vtpC')).toHaveTextContent('1 vận đơn ngày tạo ngoài tuần')
    expect(screen.getByTestId('warn-dtt')).toHaveTextContent('nên xuất từ 21/11')
  })

  it('Đơn SO: đơn TMĐT không rõ mã khách chọn được shop (từng đơn / tick nhiều đơn), tính vào shop đã chọn, lưu lại', () => {
    seed()
    put('so', [
      { kien: 'S1', boc: '', dong: '', dt: 'Đơn TMĐT', tao: '', mvd: '', maKh: 'L00702', kh: '', ngay: '2026-12-01' },
      { kien: 'X1', boc: '', dong: '', dt: 'Đơn TMĐT', tao: '', mvd: 'TTVN1', maKh: '', kh: '', ngay: '2026-12-01' },
      { kien: 'X2', boc: '', dong: '', dt: 'Đơn TMĐT', tao: '', mvd: 'SPXVN9', maKh: '', kh: '', ngay: '2026-12-01' },
    ])
    render(<BaoCaoTuanDemoTab />)
    fireEvent.click(screen.getByRole('button', { name: /^Đơn SO/ }))
    fireEvent.click(screen.getAllByRole('button', { name: 'Shop khác' })[0])
    const ds = screen.getByTestId('ds-shop-khac')
    fireEvent.change(within(ds).getByLabelText('Shop của đơn X1'), { target: { value: 'L00671' } })
    expect(JSON.parse(store.values.get('bctuan_so_gan_shop'))).toEqual({ X1: 'L00671' })
    fireEvent.click(within(screen.getByTestId('ds-shop-khac')).getByLabelText('Tick đơn X2'))
    fireEvent.change(within(screen.getByTestId('ds-shop-khac')).getByLabelText('Shop để gán các đơn đã tick'), { target: { value: 'L00702' } })
    fireEvent.click(within(screen.getByTestId('ds-shop-khac')).getByRole('button', { name: 'Áp dụng' }))
    expect(JSON.parse(store.values.get('bctuan_so_gan_shop'))).toEqual({ X1: 'L00671', X2: 'L00702' })
    expect(within(screen.getByTestId('ds-shop-khac')).getByText(/đã chọn shop 2/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Shop khác' })).toBeNull() // Shop khác hết đơn
  })
})
