import { describe, expect, it } from 'vitest'
import { buildBaoCaoSo, buildBaoCaoTuanHcm, countOldStyle, donDat, parseBctSheet, vtpWeight, weekMismatch, parseStaffPaste, periodOf, stamp, statusDirect, statusSpx, statusVtp, vanDeNhom } from '../baoCaoTuanHcm'
import { parseStaffRoster } from '../warehouseStaffFilter'

// Toàn bộ số liệu dưới đây là giả lập.
const DSGH_H = ['STT', 'Trạng thái', 'Mã vận đơn', 'Mã kiện hàng', 'ID giao hàng', 'Người giao hàng', 'Phương tiện', 'SĐT người giao', 'Ghi chú giao hàng',
  'Thời gian nhận check', 'Hạn chuyển', 'Khách hàng', 'Người nhận hàng', 'Tỉnh/Thành phố', 'Thu hộ', 'Hình thức thanh toán', 'Trạng thái thanh toán', 'Feedback']
const ds = (o) => DSGH_H.map(h => o[h] ?? '')
const DTT_H = ['Mã kiện hàng', 'Đối tác vận chuyển', 'Bốc hàng', 'TG Bốc hàng', 'Đóng hàng', 'Người tạo kiện']
const KHO = 'Kho Một (0900000001)'
const KHO2 = 'Kho Hai (0900000002)'
const VP = 'Văn Phòng (0911111111)'
const dt = (kien, doiTac, boc = KHO, dong = KHO2, tao = 'admin') => [kien, doiTac, boc, '', dong, tao]

const tt = (kien, o = {}) => ds({ 'Mã kiện hàng': kien, 'Trạng thái': 'Hoàn thành', 'Người giao hàng': 'Tài Xế A', 'ID giao hàng': '0900000101', 'SĐT người giao': '0900000101',
  'Phương tiện': 'Ô tô', 'Hạn chuyển': '01/12/2026', 'Khách hàng': `Nhà thuốc ${kien}`, 'Tỉnh/Thành phố': 'Thành phố Hồ Chí Minh', 'Thu hộ': 1000000,
  'Thời gian nhận check': '08:00:00 01/12/2026', ...o })

const dsghAoa = [DSGH_H,
  tt('K1'),
  tt('K1', { 'Trạng thái': 'Đang thực hiện', 'Thời gian nhận check': '07:00:00 01/12/2026' }), // lần check cũ hơn → bỏ
  tt('K2', { 'Trạng thái': 'Không gặp', 'Người giao hàng': 'Shipper B', 'ID giao hàng': '0900000102', 'SĐT người giao': '0900000102', 'Phương tiện': 'Xe máy', 'Ghi chú giao hàng': 'khách hẹn giao lại' }),
  tt('K3', { 'Trạng thái': 'Hoàn thành', 'Người giao hàng': 'Shipper B', 'ID giao hàng': '0900000102', 'SĐT người giao': '0900000102', 'Phương tiện': '', 'Hình thức thanh toán': 'Khách từ chối nhận hàng' }),
  tt('K4', { 'Trạng thái': 'Mới tạo', 'Người giao hàng': 'CHÀNH XE: Nhà Xe X', 'ID giao hàng': '', 'SĐT người giao': '', 'Phương tiện': '', 'Tỉnh/Thành phố': 'Tỉnh Cà Mau' }),
  tt('K5', { 'Trạng thái': 'Mới tạo', 'Người giao hàng': 'VIETTELPOST', 'ID giao hàng': 'VIETTELPOST', 'Phương tiện': '', 'Mã vận đơn': '111' }),
  tt('K6', { 'Trạng thái': 'Mới tạo', 'Người giao hàng': 'VIETTELPOST', 'ID giao hàng': 'VIETTELPOST', 'Phương tiện': '', 'Mã vận đơn': '222', 'Tỉnh/Thành phố': 'Tỉnh An Giang' }),
  tt('K7', { 'Trạng thái': 'Mới tạo', 'Người giao hàng': 'SPX', 'ID giao hàng': 'SPX', 'Phương tiện': '', 'Mã vận đơn': 'SPXVN001', 'Khách hàng': 'Khách hàng website', 'Người nhận hàng': 'Khách Web 1' }),
  tt('K8', { 'Trạng thái': 'Mới tạo', 'Người giao hàng': 'SPX', 'ID giao hàng': 'SPX', 'Phương tiện': '', 'Mã vận đơn': 'SPXVN002', 'Khách hàng': 'Khách hàng website' }),
  tt('K9', { 'Người giao hàng': 'VIETTELPOST', 'ID giao hàng': 'VIETTELPOST', 'Phương tiện': '', 'Mã vận đơn': '999' }), // đơn văn phòng
  tt('K10', { 'Người giao hàng': 'VIETTELPOST', 'ID giao hàng': 'VIETTELPOST', 'Phương tiện': '', 'Mã vận đơn': '888' }), // bốc / đóng lệch kho
  tt('K11', { 'Người giao hàng': 'Kho Một', 'ID giao hàng': '0900000001', 'SĐT người giao': '0900000001', 'Phương tiện': 'Xe máy' }), // nhân viên kho giao hộ
]
const dttAoa = [DTT_H, dt('K1', 'Giao hàng Trực Tiếp'), dt('K2', 'GIAO HÀNG TRỰC TIẾP HCM'), dt('K3', 'Giao hàng Trực Tiếp'), dt('K4', 'CHÀNH XE: Nhà Xe X'),
  dt('K5', 'VIETTELPOST'), dt('K6', 'VIETTELPOST', KHO, KHO2, 'adminIT'), dt('K7', 'Đơn Website CPC1HN Shop'), dt('K8', 'Đơn Website CPC1HN Shop'),
  dt('K9', 'VIETTELPOST', VP, VP), dt('K10', 'VIETTELPOST', KHO, VP), dt('K11', 'Giao hàng Trực Tiếp')]
const VTP_H = ['STT', 'Mã Vận Đơn', 'Mã đơn hàng', 'Ngày tạo', 'Người gửi', 'Người nhận', 'Tỉnh/Thành phố nhận', 'Trạng Thái', 'Lý do', 'Tài khoản tạo đơn']
const vtpC = [['TỔNG CÔNG TY BƯU CHÍNH'], ['Từ ngày 28/11/2026 đến ngày 04/12/2026', 'Ngày xuất: 03/12/2026'], [], VTP_H,
  [1, '111', 'X1', '01/12/2026 09:00:00', 'CÔNG TY CPC1 - CN HCM', 'Nhà thuốc K5', 'Thành phố Hồ Chí Minh', 'Chờ phát lại', 'Không liên hệ được người nhận', 'cn'],
  [2, '999', 'X2', '01/12/2026 09:00:00', 'CÔNG TY CPC1 - VP.KHÁC', 'Nhà thuốc K9', 'Tỉnh Đắk Lắk', 'Giao thành công', '', 'vp']]
const vtpD = [VTP_H, [1, '333', 'D1', '01/12/2026 10:00:00', 'CÔNG TY CỔ PHẦN UPHARMA - HCM', 'Nhà thuốc K6', 'Tỉnh An Giang', 'Đang vận chuyển', '', 'up']]
const spx = [['Report Download Time'], ['Thời gian tải xuống'], ['Tracking No.', 'Create Time', 'Tracking Status', 'Receiver Name', 'Receiver Province', 'COD Amount', 'Delivery failed Reason'],
  ['Mã vận đơn', 'Thời gian tạo đơn', 'Trạng thái hiện tại', 'Tên người nhận', 'Tỉnh, thành', 'Số tiền COD', 'Giao hàng không thành công Lý do'],
  ['SPXVN001', '2026-12-01 09:00', 'Chờ giao lại', 'Khách Web 1', 'Tỉnh Đồng Nai', 100, 'Người nhận hẹn lại ngày giao'], ['SPXVN002', '2026-12-01 10:00', 'Đã hủy', 'Khách Web 2', 'Thành phố Hồ Chí Minh', 0, '-']]

const parse = aoa => parseBctSheet(aoa)

describe('baoCaoTuanHcm — đọc file', () => {
  it('nhận dạng 5 loại file theo tiêu đề cột, tách VTP Kho C / Kho DTP theo người gửi', () => {
    expect(parse(dsghAoa).slot).toBe('dsgh')
    expect(parse(dttAoa)).toMatchObject({ slot: 'dtt' })
    const c = parse(vtpC)
    expect(c).toMatchObject({ slot: 'vtpC', info: 'Từ ngày 28/11/2026 đến ngày 04/12/2026' })
    expect(c.rows[0]).toMatchObject({ mvd: '111', tt: 'Chờ phát lại', lyDo: 'Không liên hệ được người nhận' })
    expect(parse(vtpD).slot).toBe('vtpD')
    const s = parse(spx)
    expect(s.slot).toBe('spx')
    expect(s.rows).toMatchObject([{ mvd: 'SPXVN001', tt: 'Chờ giao lại', lyDo: 'Người nhận hẹn lại ngày giao', tinh: 'Tỉnh Đồng Nai', nn: 'Khách Web 1' }, { mvd: 'SPXVN002', tt: 'Đã hủy', lyDo: '' }])
    expect(parse([['abc']])).toBeNull()
  })

  it('ngày giờ và kỳ báo cáo', () => {
    expect(stamp('14:49:00 03/12/2026')).toBe('2026-12-03 14:49:00')
    expect(stamp('04/12/2026')).toBe('2026-12-04 00:00:00')
    expect(periodOf('Từ ngày 28/11/2026 đến ngày 04/12/2026')).toEqual({ from: '2026-11-28', to: '2026-12-04' })
  })

  it('trạng thái: trực tiếp, VTP, SPX ("Đang vận chuyển" không phải huỷ)', () => {
    expect(statusDirect({ tt: 'Đã báo cáo' })).toBe('da')
    expect(statusDirect({ tt: 'Hoàn thành', ht: 'Khách từ chối nhận hàng' })).toBe('tb')
    expect(statusDirect({ tt: 'Hoàn thành', ht: 'Không gặp khách', ttt: 'Không thu được tiền' })).toBe('tb')
    expect(statusDirect({ tt: 'Mới tạo' })).toBe('chua')
    expect(statusDirect({ tt: 'Đang thực hiện' })).toBe('dang')
    expect(statusVtp('Đang vận chuyển')).toBe('dang')
    expect(statusVtp('Giao thành công')).toBe('da')
    expect(statusVtp('Chờ phát lại')).toBe('tb')
    expect(statusVtp('Shop hủy lấy')).toBe('huy')
    expect(statusSpx('Đã giao hàng')).toBe('da')
    expect(statusSpx('Đang giao hàng')).toBe('dang')
    expect(statusSpx('Đang trả hàng')).toBe('tb')
    expect(statusSpx('Đã hủy')).toBe('huy')
  })

  it('gom vấn đề theo từ khoá', () => {
    expect(vanDeNhom('Khách từ chối nhận hàng')).toMatch(/Từ chối/)
    expect(vanDeNhom('khách hẹn giao lại')).toBe('Thời gian nhận hàng')
    expect(vanDeNhom('Không liên hệ được người nhận')).toBe('Liên hệ KH / Định vị')
    expect(vanDeNhom('Chuyển khoản sau')).toBe('Thanh toán')
    expect(vanDeNhom('Hàng thất lạc')).toMatch(/Thất lạc/)
    expect(vanDeNhom('')).toMatch(/Chưa rõ/)
    expect(vanDeNhom('Lấy hàng không thành công — SPX không ghi lý do')).toBe('Lấy hàng không thành công')
  })

  it('dán danh sách nhân viên giao hàng', () => {
    expect(parseStaffPaste('Tài Xế A · 0900000101 · Ô tô\nShipper B\t0900000102\tXe máy\nShipper C (0900000103)')).toEqual([
      { ten: 'Tài Xế A', sdt: '0900000101', pt: 'oto' }, { ten: 'Shipper B', sdt: '0900000102', pt: 'xemay' }, { ten: 'Shipper C', sdt: '0900000103', pt: 'xemay' },
    ])
  })
})

describe('baoCaoTuanHcm — dựng báo cáo', () => {
  const files = { dsgh: parse(dsghAoa), dtt: parse(dttAoa), vtpC: parse(vtpC), vtpD: parse(vtpD), spx: parse(spx) }
  const rosterSet = parseStaffRoster(`${KHO}\n${KHO2}`)
  const staff = [{ ten: 'Shipper B', sdt: '0900000102', pt: 'oto' }, { ten: 'Shipper Nghỉ', sdt: '0900000199', pt: 'xemay' }, { ten: 'Tài Xế A', sdt: '0900000101', pt: 'oto' }]
  const hoTro = [{ ten: 'Kho Một', sdt: '0900000001', pt: 'xemay' }]
  const r = buildBaoCaoTuanHcm({ files, rosterSet, staff, hoTro })
  const g = Object.fromEntries(r.groups.map(x => [x.key, x]))

  it('Vấn đề phát sinh: vận đơn VTP mang Mã đơn hàng (cột Mã đơn), đơn khác để trống', () => {
    const rows = r.vanDe.flatMap(v => v.rows)
    expect(rows.find(x => x.mvd === '111').maDon).toBe('X1')
    expect(rows.filter(x => x.src !== 'vtp').every(x => x.maDon === '')).toBe(true)
  })

  it('lọc đơn xuất kho HCM theo người đóng hàng (bốc không xét): loại đơn văn phòng / kho khác, đơn huỷ không tính', () => {
    expect(r.notes.other).toBe(2) // K9 (bốc + đóng văn phòng), K10 (bốc kho HCM nhưng đóng văn phòng)
    expect(r.notes.mismatch).toEqual([])
    expect(r.notes.huy).toBe(1) // SPXVN002 đã huỷ
    expect(r.all.tong).toBe(8) // K1–K7 + K11
  })

  it('chia nhóm giao và trạng thái', () => {
    expect([g.oto.tong, g.xemay.tong, g.chanh.tong, g.vtpC.tong, g.vtpD.tong, g.spx.tong]).toEqual([2, 2, 1, 1, 1, 1])
    // K3 trống phương tiện → lấy phương tiện mặc định của Shipper B trong danh sách (Ô tô)
    expect(r.notes.ptStaff).toBe(1)
    expect(g.oto).toMatchObject({ da: 1, tb: 1 })
    expect(g.xemay).toMatchObject({ da: 1, tb: 1 })
    // chành xe: không theo dõi trạng thái, chỉ đếm đã gửi / chưa gửi chành; không tính vào tỉ lệ
    expect(g.chanh).toMatchObject({ tong: 1, kct: 1, gui: 0, chua: 0, tiLe: 0 })
    expect(g.vtpC).toMatchObject({ tb: 1, miss: 0 })
    // có file VTP: đơn VTP đếm thẳng từ file (Kho DTP → vận đơn 333 đang vận chuyển), dòng VTP trong Danh sách giao hàng bỏ qua;
    // vận đơn 999 người gửi văn phòng khác bị loại
    expect(g.vtpD).toMatchObject({ dang: 1, miss: 0 })
    expect(r.notes).toMatchObject({ vtpDsgh: 2, vtpOther: 1 })
    expect(g.spx).toMatchObject({ tb: 1, web: 1 })
    expect(r.all).toMatchObject({ tong: 8, da: 2, tb: 4, chua: 0, kct: 1, tbTT: 2, tbDT: 2, thuHo: 2000000 })
    expect(r.all.tiLe).toBeCloseTo(2 / 7)
    expect(r.all.dang).toBe(r.all.dangTT + r.all.dangDT)
    expect(r.all.dangDT).toBe(1) // K6: vận đơn VTP chưa có trong file, tạm tính đang giao (đối tác)
  })

  it('tuyến, ngày, chi tiết nhân viên (kho hỗ trợ giao, người 0 đơn)', () => {
    expect(r.from).toBe('2026-11-28')
    expect(r.to).toBe('2026-12-04')
    expect(r.byDay).toHaveLength(7)
    expect(r.byDay.find(d => d.ngay === '2026-12-01')).toMatchObject({ oto: 2, xemay: 2, dt: 4 })
    // tuyến chỉ gồm đơn giao trực tiếp; file không có cột Xã/Phường, địa chỉ: chưa rõ quận
    expect(r.tuyen.map(t => [t.tuyen, t.tong])).toEqual([['Khác', 4]])
    expect(r.tuyen[0]).toMatchObject({ ngoai: true, khac: ['Chưa rõ quận'] })
    // dòng Khác kèm danh sách từng kiện (để kiểm tra địa chỉ), mỗi kiện 1 dòng
    expect(r.tuyen[0].ds).toHaveLength(4)
    expect(r.tuyen[0].ds.find(x => x.kien === 'K3')).toMatchObject({ loai: 'Chưa rõ quận', tinh: 'Thành phố Hồ Chí Minh' })
    expect(r.tuyen.every(t => t.ngoai)).toBe(true)
    // người trong danh sách Nhân viên hỗ trợ kho HCM (Kho Một, xe máy) gộp dòng NV hỗ trợ giao
    expect(r.nv.xemay.map(x => x.ten)).toEqual(['Shipper B', 'Shipper Nghỉ', 'NV hỗ trợ giao (1 người)'])
    expect(r.nv.xemay[1]).toMatchObject({ tong: 0, tiLe: null })
    expect(r.nv.xemay[2]).toMatchObject({ kho: true, tong: 1, people: ['Kho Một'] })
    expect(r.nv.oto.map(x => x.ten)).toEqual(['Tài Xế A', 'Shipper B'])
    expect(r.suggestStaff).toEqual([]) // không ai bị loại
  })

  it('vấn đề phát sinh: gom nhóm, khách website gộp riêng, giao bởi', () => {
    const by = Object.fromEntries(r.vanDe.map(v => [v.nhom, v]))
    expect(by['Thời gian nhận hàng'].rows[0]).toMatchObject({ kien: 'K2', src: 'tt', by: 'Xe máy · Shipper B' })
    expect(by['Thời gian nhận hàng'].web).toHaveLength(1)
    expect(by['Thời gian nhận hàng'].webSrc).toEqual(['spx'])
    expect(by['Nhận hàng — Từ chối / Sai thông tin'].rows[0]).toMatchObject({ kien: 'K3', tinh: 'Hồ Chí Minh' })
    expect(by['Liên hệ KH / Định vị'].rows[0]).toMatchObject({ kien: 'VTP-111', mvd: '111', kh: 'Nhà thuốc K5', tinh: 'Hồ Chí Minh', src: 'vtp', by: 'ViettelPost · Kho C', ttGoc: 'Chờ phát lại' })
  })

  it('chưa có danh sách nhân viên giao hàng: mỗi người 1 dòng, chỉ nhân sự kho HCM gộp dòng hỗ trợ', () => {
    const r3 = buildBaoCaoTuanHcm({ files, rosterSet, staff: [] })
    expect(r3.nv.xemay.map(x => x.ten)).toEqual(['Shipper B', 'NV hỗ trợ giao (1 người)'])
    expect(r3.nv.oto.map(x => x.ten)).toEqual(['Tài Xế A']) // K3 trống phương tiện → lấy xe máy Shipper B hay dùng
  })

  it('luồng Đơn truyền thống: bỏ đơn website giao SPX, lọc Đơn C / Đơn DTP (Người tạo kiện adminIT)', () => {
    const all = buildBaoCaoTuanHcm({ files, rosterSet, staff, hoTro, boWebSpx: true })
    expect(all.notes.webSpx).toBe(2) // K7, K8
    expect(all.all.tong).toBe(7)
    expect(all.notes.kenh).toEqual({ c: 6, dtp: 1 })
    const dtp = buildBaoCaoTuanHcm({ files, rosterSet, staff, hoTro, boWebSpx: true, kenh: 'dtp' })
    expect(dtp.all.tong).toBe(1)
    expect(dtp.groups.find(g => g.key === 'vtpD').tong).toBe(1)
  })

  it('người giao ngoài 2 danh sách (văn phòng khác) bị loại hẳn, gợi ý thêm vào danh sách', () => {
    const r4 = buildBaoCaoTuanHcm({ files, rosterSet, staff: staff.filter(x => x.ten !== 'Tài Xế A') })
    expect(r4.notes.ngoaiDs.map(x => [x.ten, x.n])).toEqual([['Tài Xế A', 1], ['Kho Một', 1]])
    expect(r4.all.tong).toBe(6)
    expect(r4.nv.oto.map(x => x.ten)).toEqual(['Shipper B'])
    expect(r4.nv.xemay.map(x => x.ten)).toEqual(['Shipper B', 'Shipper Nghỉ'])
    expect(r4.suggestStaff.map(x => x.ten)).toEqual(['Kho Một', 'Tài Xế A'])
  })

  it('luồng Đơn truyền thống bỏ toàn bộ đơn Người tạo kiện online (đơn website), kể cả giao qua VTP', () => {
    const dtt2 = parse([DTT_H, ...dttAoa.slice(1).map(r => (r[0] === 'K5' ? dt('K5', 'VIETTELPOST', KHO, KHO2, 'online') : r))])
    // vận đơn VTP có Mã đơn hàng ORD… là đơn website
    const vtpC2 = parse([VTP_H, [1, '111', 'ORD20261201-000001', '01/12/2026 09:00:00', 'CÔNG TY CPC1 - CN HCM', 'Khách web', 'Tỉnh An Giang', 'Giao thành công', '', 'cn']])
    const r5 = buildBaoCaoTuanHcm({ files: { ...files, dtt: dtt2, vtpC: vtpC2 }, rosterSet, staff, hoTro, boWebSpx: true })
    expect(r5.notes.online).toBe(2) // K5 (Người tạo kiện online) + vận đơn ORD…
    expect(r5.groups.find(g => g.key === 'vtpC').tong).toBe(0)
  })

  it('kiện không có trong Bảng check kiện hàng nhưng mã đơn hàng ORD… (đơn website) cũng chuyển sang Đơn SO', () => {
    const H = [...DSGH_H, 'Mã đơn hàng Logistics']
    const extra = parse([H, ...dsghAoa.slice(1).map(r => [...r, '']), [...tt('K99', { 'Người giao hàng': 'SPX', 'ID giao hàng': 'SPX', 'Phương tiện': '', 'Mã vận đơn': 'SPXVN099', 'Khách hàng': 'Chị Lan' }), 'ORD20261127-000001']])
    const r7 = buildBaoCaoTuanHcm({ files: { ...files, dsgh: extra }, rosterSet, staff, hoTro, boWebSpx: true })
    expect(r7.notes.online).toBe(1)
    expect(r7.groups.find(g => g.key === 'spx').tong).toBe(0)
  })

  it('chưa nhập Nhân sự kho HCM → không lọc', () => {
    const r2 = buildBaoCaoTuanHcm({ files, rosterSet: new Set(), staff: [] })
    expect(r2.notes.rosterEmpty).toBe(true)
    expect(r2.all.tong).toBe(8) // K1–K4, K7, K11 + 2 vận đơn VTP (vận đơn văn phòng khác vẫn loại theo người gửi)
  })

  it('đếm đơn VTP như bản cũ: số kiện khớp Bảng check kiện hàng theo mã vận đơn, không khớp thì theo Mã đơn hàng (CB = 2)', () => {
    expect(vtpWeight('FB1, FB2')).toEqual({ n: 2, cbMiss: 0 })
    expect(vtpWeight('001CB,FB3')).toEqual({ n: 3, cbMiss: 1 }) // chưa có file CB: mã CB tạm tính 2
    expect(vtpWeight('001CB,FB3', new Map([['001CB', 4]]))).toEqual({ n: 5, cbMiss: 0 }) // có file CB: số đơn thực tế
    expect(vtpWeight('')).toEqual({ n: 1, cbMiss: 0 })
    // file Đơn hàng gộp cùng khách hàng
    const cbFile = parse([['STT', 'Trạng thái', 'Mã phiếu', 'Mã đơn hàng', 'VĐ Viettel/SPX'], [1, 'Mới tạo', '001CB', 'DU1;DU2;DU3', '111']])
    expect(cbFile).toMatchObject({ slot: 'cb', rows: [{ phieu: '001CB', mvd: '111', n: 3 }] })
    const r9 = buildBaoCaoTuanHcm({ files: { ...files, cb: cbFile }, rosterSet, staff, hoTro })
    expect(r9.groups.find(g => g.key === 'vtpC').tong).toBe(3) // vận đơn 111 gộp 3 đơn
    const H2 = [...DTT_H, 'Mã vận đơn']
    const dtt3 = parse([H2, ...dttAoa.slice(1).map(r => [...r, '']), [...dt('KX1', 'VIETTELPOST', KHO, KHO2, 'adminIT'), '333'], [...dt('KX2', 'VIETTELPOST', KHO, KHO2, 'adminIT'), '333']])
    const r8 = buildBaoCaoTuanHcm({ files: { ...files, dtt: dtt3 }, rosterSet, staff, hoTro })
    expect(r8.groups.find(g => g.key === 'vtpD').tong).toBe(2) // vận đơn 333 gồm 2 kiện (2 dòng / hoá đơn)
    expect(r8.vanDe.flatMap(v => v.rows).filter(x => x.kien.startsWith('VTP-333')).length).toBe(0) // không thất bại, không trùng dòng
  })
})

describe('baoCaoTuanHcm — đối tác Tân Thịnh (như bản cũ)', () => {
  it('Đơn C đối tác Tân Thịnh là giao trực tiếp, không vào chành; Đơn DTP vẫn là chành', () => {
    const H = [...DTT_H, 'Ngày tạo kiện']
    const dttT = parse([H, ['T1', 'Tân Thịnh', KHO, '', KHO2, '0201.kho', '01/12/2026'], ['T2', 'Tân Thịnh', KHO, '', KHO2, 'adminIT', '01/12/2026']])
    const dsT = parse([DSGH_H, tt('T1'), tt('T2', { 'Người giao hàng': 'Tài xế nhà xe', 'ID giao hàng': '', 'SĐT người giao': '', 'Phương tiện': '' })])
    const r = buildBaoCaoTuanHcm({ files: { dsgh: dsT, dtt: dttT }, rosterSet: parseStaffRoster(`${KHO}\n${KHO2}`) })
    const g = Object.fromEntries(r.groups.map(x => [x.key, x]))
    expect(g.oto.tong).toBe(1) // T1
    expect(g.chanh.tong).toBe(1) // T2
  })
})

describe('baoCaoTuanHcm — thống kê theo đơn (hoá đơn), không theo kiện', () => {
  it('kiện có nhiều hoá đơn trong Bảng check tính đủ số đơn; kiện không tra được tạm tính 1', () => {
    const H = [...DTT_H, 'Mã hóa đơn']
    const dtt3 = parse([H, ['M1', 'Giao hàng Trực Tiếp', KHO, '', KHO2, '0201.kho', 'HD1'], ['M1', 'Giao hàng Trực Tiếp', KHO, '', KHO2, '0201.kho', 'HD2'],
      ['M1', 'Giao hàng Trực Tiếp', KHO, '', KHO2, '0201.kho', 'HD3'], ['M2', 'Giao hàng Trực Tiếp', KHO, '', KHO2, '0201.kho', 'HD4']])
    const ds3 = parse([DSGH_H, tt('M1', { 'Trạng thái': 'Không gặp' }), tt('M2'), tt('M3')])
    const r = buildBaoCaoTuanHcm({ files: { dsgh: ds3, dtt: dtt3 }, rosterSet: parseStaffRoster(`${KHO}\n${KHO2}`) })
    const g = Object.fromEntries(r.groups.map(x => [x.key, x]))
    expect(g.oto).toMatchObject({ tong: 5, tb: 3, da: 2 }) // M1 = 3 đơn, M2 = 1, M3 không có trong Bảng check = 1
    expect(r.all.thuHo).toBe(2000000) // thu hộ theo kiện, không nhân theo số đơn
    expect(r.notes.notInDtt).toBe(1)
    expect(r.vanDe.flatMap(v => v.rows)).toHaveLength(1) // vấn đề: mỗi kiện 1 dòng
    expect(r.vanDe[0].tong).toBe(3) // nhưng đếm 3 đơn
  })
})

describe('baoCaoTuanHcm — nhiều người giao cùng 1 kiện', () => {
  it('Người giao hàng ghi nhiều tên: tính cho người đầu tiên có trong danh sách, không loại nhầm', () => {
    const dtt4 = parse([DTT_H, dt('N1', 'Giao hàng Trực Tiếp'), dt('N2', 'Giao hàng Trực Tiếp')])
    const ds4 = parse([DSGH_H,
      tt('N1', { 'Người giao hàng': 'Lái Xe Chính, Phụ Xe Hỗ Trợ', 'ID giao hàng': '', 'SĐT người giao': '' }),
      tt('N2', { 'Người giao hàng': 'Người Lạ, Phụ Xe Hỗ Trợ', 'ID giao hàng': '', 'SĐT người giao': '' })])
    const r = buildBaoCaoTuanHcm({ files: { dsgh: ds4, dtt: dtt4 }, staff: [{ ten: 'Lái Xe Chính', sdt: '', pt: 'oto' }], hoTro: [{ ten: 'Phụ Xe Hỗ Trợ', sdt: '', pt: 'oto' }] })
    expect(r.notes.ngoaiDs).toEqual([])
    // N2: người trong danh sách là NV hỗ trợ đi ô tô → không tính (ô tô chỉ tính NV giao chính)
    expect(r.nv.oto.map(x => x.ten)).toEqual(['Lái Xe Chính'])
    expect(r.notes.otoHoTro).toEqual({ n: 1, people: ['Phụ Xe Hỗ Trợ'] })
  })
})

describe('baoCaoTuanHcm — tuyến giao trực tiếp theo quận TP.HCM cũ', () => {
  it('đổi phường mới → quận cũ, Thủ Đức 1 tuyến, Bình Dương cũ 1 tuyến; chành / đối tác không vào bảng tuyến', () => {
    const H = [...DSGH_H, 'Xã/Phường', 'Địa điểm nhận hàng']
    const rowX = (kien, px, dc = '', o = {}) => [...tt(kien, o), px, dc]
    const kiens = []
    const rows = []
    const add = (n, px, dc, o) => { for (let i = 0; i < n; i++) { const k = `${px || dc}-${i}`.replace(/\s/g, ''); kiens.push(k); rows.push(rowX(k, px, dc, o)) } }
    add(10, 'Phường Hòa Hưng') // Quận 10
    add(6, 'Quận 2') // Thủ Đức
    add(5, 'Phường Linh Xuân', '', { 'Trạng thái': 'Không gặp' }) // Thủ Đức
    add(2, 'Phường Dĩ An') // Bình Dương cũ
    add(1, '', '12 Nguyễn Trãi, Quận 5, TP HCM') // địa chỉ ghi quận cũ
    add(3, 'Phường Long Bình', '', { 'Tỉnh/Thành phố': 'Tỉnh Đồng Nai' }) // trùng tên phường Thủ Đức nhưng tỉnh khác
    add(4, 'Phường Bến Thành', '', { 'Người giao hàng': 'CHÀNH XE: Nhà Xe X', 'Phương tiện': '' }) // chành: không vào tuyến
    const r = buildBaoCaoTuanHcm({ files: { dsgh: parse([H, ...rows]) } })
    // Quận gộp theo khu vực để hàng của kho: Quận 10 + Quận 5 → "Quận 11, 5, 10"; Thủ Đức → "Bình Thạnh, Thủ Đức, Quận 2, 9"
    expect(r.tuyen.map(t => [t.tuyen, t.tong])).toEqual([['Quận 11, 5, 10', 11], ['Bình Thạnh, Thủ Đức, Quận 2, 9', 11], ['Tuyến khác (1 tuyến)', 2]])
    expect(r.tuyen.find(t => t.khac).khac).toEqual(['Bình Dương (cũ)'])
    // 3 đơn Đồng Nai (ngoài HCM) + 4 đơn chành: cùng tính vào Chành xe, không vào bảng tuyến giao trực tiếp
    expect(r.groups.find(g => g.key === 'chanh').tong).toBe(7)
    expect(r.notes.tinhChanh).toBe(3)
    expect(r.tuyen[1]).toMatchObject({ oto: 11, da: 6, tb: 5 })
    expect(r.best.tuyen).toBe('Quận 11, 5, 10')
    expect(r.worst.tuyen).toBe('Bình Thạnh, Thủ Đức, Quận 2, 9')
  })
})

describe('baoCaoTuanHcm — ô tô chỉ tính NV giao ô tô chính', () => {
  it('đơn ô tô của NV hỗ trợ (đi cùng xe, quên báo hoàn thành) không tính; xe máy của NV hỗ trợ vẫn tính', () => {
    const dtt5 = parse([DTT_H, dt('A1', 'Giao hàng Trực Tiếp'), dt('A2', 'Giao hàng Trực Tiếp'), dt('A3', 'Giao hàng Trực Tiếp'), dt('A4', 'Giao hàng Trực Tiếp')])
    const who = (ten, pt, tt = 'Hoàn thành') => ({ 'Người giao hàng': ten, 'ID giao hàng': '', 'SĐT người giao': '', 'Phương tiện': pt, 'Trạng thái': tt })
    const ds5 = parse([DSGH_H, tt('A1', who('Lái Xe Chính', 'Ô tô')), tt('A2', who('Phụ Xe', 'Ô tô', 'Đang thực hiện')), tt('A3', who('Phụ Xe', '', 'Đang thực hiện')), tt('A4', who('Kho Giao Hộ', 'Xe máy'))])
    const staff = [{ ten: 'Lái Xe Chính', sdt: '', pt: 'oto' }]
    const hoTro = [{ ten: 'Phụ Xe', sdt: '', pt: 'oto' }, { ten: 'Kho Giao Hộ', sdt: '', pt: 'xemay' }]
    const r = buildBaoCaoTuanHcm({ files: { dsgh: ds5, dtt: dtt5 }, staff, hoTro })
    const g = Object.fromEntries(r.groups.map(x => [x.key, x]))
    expect(g.oto).toMatchObject({ tong: 1, da: 1, dang: 0 }) // tỉ lệ ô tô không bị kéo xuống
    expect(g.xemay).toMatchObject({ tong: 1, da: 1 })
    expect(r.nv.oto.map(x => x.ten)).toEqual(['Lái Xe Chính'])
    expect(r.notes.otoHoTro).toEqual({ n: 2, people: ['Phụ Xe'] }) // A3 trống phương tiện → lấy ô tô theo danh sách
    // danh sách Nhân viên giao hàng để phương tiện mặc định (xe máy) vẫn bỏ đơn ô tô của NV hỗ trợ
    const r3 = buildBaoCaoTuanHcm({ files: { dsgh: ds5, dtt: dtt5 }, staff: [{ ten: 'Lái Xe Chính', sdt: '', pt: 'xemay' }], hoTro })
    expect(r3.notes.otoHoTro.n).toBe(2)
    expect(Object.fromEntries(r3.groups.map(x => [x.key, x])).oto).toMatchObject({ tong: 1, da: 1 })
    // chưa nhập danh sách Nhân viên giao hàng thì không bỏ
    const r2 = buildBaoCaoTuanHcm({ files: { dsgh: ds5, dtt: dtt5 }, staff: [], hoTro })
    expect(r2.notes.otoHoTro.n).toBe(0)
  })
})

describe('baoCaoTuanHcm — Đơn DTP giao SPX-U', () => {
  it('file SPX-U (ô 6) cho trạng thái / lý do đơn DTP giao SPX; không tải thì tạm tính đang giao', () => {
    const dtt6 = parse([DTT_H, dt('U1', 'SPX', KHO, KHO2, 'adminIT')])
    const ds6 = parse([DSGH_H, tt('U1', { 'Người giao hàng': 'SPX', 'ID giao hàng': 'SPX', 'SĐT người giao': '', 'Phương tiện': '', 'Trạng thái': 'Mới tạo', 'Mã vận đơn': 'SPXVN9001' })])
    const spxU = parse([['Report Download Time'], ['Thời gian tải xuống'], ['Tracking No.', 'Create Time', 'Tracking Status', 'Receiver Name', 'Receiver Province', 'COD Amount', 'Delivery failed Reason'],
      ['Mã vận đơn', 'Thời gian tạo đơn', 'Trạng thái hiện tại', 'Tên người nhận', 'Tỉnh, thành', 'Số tiền COD', 'Giao hàng không thành công Lý do'],
      ['SPXVN9001', '2026-12-01 09:00', 'Chờ giao lại', 'Nhà thuốc U', 'Tỉnh Long An', 0, 'Người nhận hẹn lại ngày giao']])
    expect(spxU.slot).toBe('spx')
    const g = r => Object.fromEntries(r.groups.map(x => [x.key, x]))
    const no = buildBaoCaoTuanHcm({ files: { dsgh: ds6, dtt: dtt6 } })
    expect(g(no).spx).toMatchObject({ tong: 1, dang: 1, miss: 1 })
    const yes = buildBaoCaoTuanHcm({ files: { dsgh: ds6, dtt: dtt6, spxD: spxU } })
    expect(g(yes).spx).toMatchObject({ tong: 1, tb: 1, miss: 0 })
    expect(yes.vanDe[0]).toMatchObject({ nhom: 'Thời gian nhận hàng' })
    expect(yes.all.tong).toBe(1)
  })
})

describe('baoCaoTuanHcm — kết quả giao theo ngày giao trong tuần', () => {
  it('Danh sách giao hàng xuất rộng: kiện hạn chuyển ngoài tuần không tính; kiện tạo tuần trước giao trong tuần vẫn tính', () => {
    const dttW = parse([DTT_H, dt('W1', 'Giao hàng Trực Tiếp'), dt('W2', 'Giao hàng Trực Tiếp'), dt('W3', 'Giao hàng Trực Tiếp')])
    const dsW = parse([DSGH_H, tt('W1', { 'Hạn chuyển': '06/12/2026' }), tt('W2', { 'Hạn chuyển': '28/11/2026' }), tt('W3', { 'Hạn chuyển': '13/12/2026' }), tt('W4', { 'Hạn chuyển': '08/12/2026' })])
    const r = buildBaoCaoTuanHcm({ files: { dsgh: dsW, dtt: dttW }, range: { from: '2026-12-05', to: '2026-12-11' } })
    expect(r.notes.ngoaiTuanGiao).toBe(2) // W2 (28/11), W3 (13/12)
    expect(r.all.tong).toBe(2) // W1 + W4 (W4 không có trong Bảng check: kiện tạo trước tuần, vẫn tính)
    // chưa chọn tuần, không có file VTP: chưa lọc
    expect(buildBaoCaoTuanHcm({ files: { dsgh: dsW, dtt: dttW } }).all.tong).toBe(4)
  })
})

describe('baoCaoTuanHcm — cảnh báo file cần xuất đúng tuần', () => {
  it('VTP: kỳ ghi trên file khác tuần báo cáo; Báo cáo đóng gói: có kiện ngày tạo ngoài tuần', () => {
    const wk = { from: '2026-12-05', to: '2026-12-11' }
    const vtp = parse(vtpC) // kỳ 28/11–04/12
    expect(weekMismatch(vtp, wk)).toMatchObject({ ky: { from: '2026-11-28', to: '2026-12-04' } })
    expect(weekMismatch(vtp, { from: '2026-11-28', to: '2026-12-04' })).toBeNull()
    const so = { rows: [{ ngay: '2026-12-05' }, { ngay: '2026-12-11' }, { ngay: '2026-12-02' }], info: '' }
    expect(weekMismatch(so, wk)).toEqual({ ky: null, out: 1 })
    expect(weekMismatch({ rows: so.rows.slice(0, 2), info: '' }, wk)).toBeNull()
    expect(weekMismatch(so, { from: '', to: '' })).toBeNull() // chưa có tuần báo cáo
  })
})

describe('baoCaoTuanHcm — kiện không có trong Bảng check', () => {
  it('chỉ đếm kiện còn được tính (bỏ đơn website ORD…, người ngoài danh sách), kèm danh sách từng kiện', () => {
    const dttM = parse([DTT_H, dt('X1', 'Giao hàng Trực Tiếp')])
    const who = ten => ({ 'Người giao hàng': ten, 'ID giao hàng': '', 'SĐT người giao': '' })
    const dsM = parse([[...DSGH_H, 'Mã đơn hàng Logistics'],
      [...tt('X1', who('Lái Xe Chính')), ''], // có trong Bảng check
      [...tt('X2', who('Lái Xe Chính')), 'DU262/000001'], // kiện tạo trước tuần: không có trong Bảng check, vẫn tính
      [...tt('X3', who('SPX')), 'ORD20261201-000009'], // đơn website: luồng Đơn SO, không tính
      [...tt('X4', who('Người Văn Phòng Khác')), 'DU262/000002']]) // văn phòng khác: loại
    const r = buildBaoCaoTuanHcm({ files: { dsgh: dsM, dtt: dttM }, staff: [{ ten: 'Lái Xe Chính', sdt: '', pt: 'oto' }], boWebSpx: true })
    expect(r.notes.notInDtt).toBe(1)
    expect(r.notes.notInDttList).toMatchObject([{ kien: 'X2', maDon: 'DU262/000001', by: 'Ô tô · Lái Xe Chính' }])
  })
})

describe('baoCaoTuanHcm — luồng Đơn SO', () => {
  const SO_H = ['Mã kiện hàng', 'Mã vận đơn', 'Đơn vị vận chuyển', 'Mã khách hàng', 'Tên khách hàng', 'Ngày tạo', 'Bốc hàng', 'Đóng hàng']
  const so = (kien, mvd, dv, maKh, boc = KHO, dong = KHO2) => [kien, mvd, dv, maKh, 'Khách hàng website', '01/12/2026', boc, dong]
  const soAoa = [SO_H,
    so('S1', '', 'Đơn TMĐT', 'L00702'), so('S2', '', 'Đơn TMĐT', 'L00671'), so('S3', '', 'Đơn TMĐT', 'L09999'),
    so('S4', 'SPXVN001', 'Đơn Website CPC1HN Shop', 'L00670'), so('S5', 'SPXVN003', 'Đơn Website CPC1HN Shop', 'L00670'),
    so('S6', 'SPXVN002', 'Đơn Website CPC1HN Shop', 'L00670'), so('S7', '', 'Đơn TMĐT', 'L00702', VP, VP), so('S8', '', 'Chuyển kho', 'X1'),
  ]
  const files = { so: parse(soAoa), spx: parse(spx) }
  const r = buildBaoCaoSo({ files, rosterSet: parseStaffRoster(`${KHO}\n${KHO2}`) })

  it('file Báo cáo đóng gói cùng dạng Bảng check kiện hàng', () => {
    expect(files.so.slot).toBe('dtt')
    expect(files.so.rows[3]).toMatchObject({ kien: 'S4', mvd: 'SPXVN001', dt: 'Đơn Website CPC1HN Shop', ngay: '2026-12-01' })
  })

  it('sàn TMĐT đếm theo shop, website lấy trạng thái SPX, lọc kho HCM', () => {
    expect(r.tmdt).toBe(3)
    expect(r.shops.map(s => [s.label, s.tong])).toEqual([['Zentokid Vietnam Shopee', 1], ['Zentokid Vietnam', 1], ['Dược Phẩm CPC1HN', 0], ['DTP Sức Khỏe', 0], ['Shop khác', 1]])
    expect(r.shops[4].ma).toEqual([{ ma: 'L09999', kh: 'Khách hàng website', n: 1 }]) // Shop khác ghi rõ mã + tên khách
    expect(r.shops[4].ds).toMatchObject([{ kien: 'S3', maKh: 'L09999', ngay: '2026-12-01' }]) // danh sách từng đơn
    // anh chọn shop cho đơn không rõ mã: tính vào shop đó, Shop khác hết đơn
    const r2 = buildBaoCaoSo({ files, rosterSet: parseStaffRoster(`${KHO}\n${KHO2}`), ganShop: { S3: 'L00703' } })
    expect(r2.shops.map(s => [s.label, s.tong])).toEqual([['Zentokid Vietnam Shopee', 1], ['Zentokid Vietnam', 1], ['Dược Phẩm CPC1HN', 1], ['DTP Sức Khỏe', 0]])
    expect(r2.shopKhacDs).toMatchObject([{ kien: 'S3', gan: 'L00703' }])
    expect(r2.tmdt).toBe(r.tmdt)
    expect(r.web).toMatchObject({ tong: 2, tb: 1, dang: 1 })
    expect(r.tong).toBe(5)
    expect(r.notes).toMatchObject({ other: 1, khac: 1, huy: 1, spxMiss: 1 })
  })

  it('tuyến theo tỉnh người nhận SPX, vấn đề gom nhóm', () => {
    expect(r.tuyen.map(t => t.tuyen)).toEqual(['Tỉnh khác (2 tỉnh)'])
    expect(r.byDay.find(d => d.ngay === '2026-12-01')).toMatchObject({ web: 2 })
    expect(r.vanDe).toHaveLength(1)
    expect(r.vanDe[0]).toMatchObject({ nhom: 'Thời gian nhận hàng', tong: 1 })
    expect(r.vanDe[0].web[0]).toMatchObject({ nn: 'Khách Web 1', tinh: 'Đồng Nai', src: 'spx' })
  })

  it('SPX "Lấy hàng không thành công" không ghi lý do: vào nhóm Lấy hàng không thành công, không vào Chưa rõ lý do', () => {
    const spx2 = spx.map(r => (r[0] === 'SPXVN001' ? ['SPXVN001', '2026-12-01 09:00', 'Lấy hàng không thành công', 'Khách Web 1', 'Tỉnh Đồng Nai', 100, '-'] : r))
    const r = buildBaoCaoSo({ files: { ...files, spx: parse(spx2) }, rosterSet: parseStaffRoster(`${KHO}\n${KHO2}`) })
    expect(r.vanDe.map(v => v.nhom)).toEqual(['Lấy hàng không thành công'])
    expect(r.vanDe[0].web[0]).toMatchObject({ nn: 'Khách Web 1', ttGoc: 'Lấy hàng không thành công' })
  })

  it('đơn website giao qua VTP lấy trạng thái file VTP; giao trực tiếp lấy Danh sách giao hàng, người ngoài danh sách bị loại', () => {
    const extra = [SO_H, ...soAoa.slice(1), so('S9', '111', 'Đơn Website CPC1HN Shop', 'L00670'), so('K2', '', 'Đơn Website CPC1HN Shop', 'L00670'), so('K1', '', 'Đơn Website CPC1HN Shop', 'L00670')]
    const f2 = { so: parse(extra), spx: parse(spx), vtpC: parse(vtpC), dsgh: parse(dsghAoa) }
    const r6 = buildBaoCaoSo({ files: f2, rosterSet: parseStaffRoster(`${KHO}\n${KHO2}`), staff: [{ ten: 'Shipper B', sdt: '0900000102', pt: 'xemay' }] })
    expect(r6.qua).toEqual({ spx: 2, vtp: 1, tt: 1 })
    expect(r6.notes.ngoaiDs).toEqual([{ ten: 'Tài Xế A', n: 1 }]) // K1 do người ngoài danh sách giao
    const all6 = r6.vanDe.flatMap(v => v.web)
    expect(all6.find(x => x.kien === 'S9')).toMatchObject({ src: 'vtp', ttGoc: 'Chờ phát lại' })
    expect(all6.find(x => x.kien === 'K2')).toMatchObject({ src: 'tt', by: 'Xe máy · Shipper B' })
  })
})

describe('baoCaoTuanHcm — Đơn đạt (đơn website SPX, như bản cũ)', () => {
  const now = new Date('2026-12-05T08:00:00')
  const o = (id, m1, m2, m3, m4, tinhNhan, extra = {}) => ({ kien: id, mvd: `SPX${id}`, tinh: tinhNhan, m1, m2, m3, m4, tinhGui: 'Thành phố Hồ Chí Minh', tinhNhan, hoan: false, ...extra })
  const d = donDat([
    o('1', '2026-12-01 08:00:00', '2026-12-01 10:00:00', '2026-12-01 12:00:00', '2026-12-02 08:00:00', 'Thành phố Hồ Chí Minh'), // nội tỉnh 24h → đạt
    o('2', '2026-12-01 08:00:00', '2026-12-02 12:00:00', '2026-12-02 14:00:00', '2026-12-03 20:00:00', 'Thành phố Hồ Chí Minh'), // nội tỉnh 60h → trễ, đóng kiện 28h
    o('3', '2026-12-01 08:00:00', '2026-12-01 09:00:00', '2026-12-01 20:00:00', '2026-12-04 00:00:00', 'Tỉnh Cần Thơ'), // nội miền 64h ≤ 72h → đạt
    o('4', '2026-12-01 08:00:00', '2026-12-01 09:00:00', '2026-12-01 21:00:00', '2026-12-05 06:00:00', 'Tỉnh Cần Thơ'), // nội miền 94h → trễ, SPX lấy trễ 12h
    o('5', '2026-12-01 08:00:00', '2026-12-01 09:00:00', '2026-12-01 12:00:00', '2026-12-04 20:00:00', 'Thành phố Hà Nội'), // liên miền 84h ≤ 96h → đạt
    o('6', '2026-12-04 08:00:00', '2026-12-04 09:00:00', '', '', 'Thành phố Hà Nội'), // chưa giao, còn trong hạn → không tính
    o('7', '2026-12-01 08:00:00', '2026-12-01 09:00:00', '2026-12-01 10:00:00', '', 'Thành phố Hồ Chí Minh'), // chưa giao quá 48h → trễ (SPX)
    o('8', '2026-12-01 08:00:00', '2026-12-01 09:00:00', '2026-12-01 10:00:00', '', 'Thành phố Hồ Chí Minh', { hoan: true }), // hoàn hàng
  ], now)

  it('đạt theo hạn vùng: nội tỉnh 48h, nội miền 72h, liên miền 96h; tỉ lệ trên đơn đã giao thành công', () => {
    expect(d.zones.noiTinh).toEqual({ dat: 1, tre: 1, quaHan: 1 })
    expect(d.zones.noiMien).toEqual({ dat: 1, tre: 1, quaHan: 0 })
    expect(d.zones.lienMien).toEqual({ dat: 1, tre: 0, quaHan: 0 })
    expect(d.C).toMatchObject({ dat: 3, tre: 2, quaHan: 1, dangHan: 1, hoan: 1 })
    expect(d.tiLe).toBeCloseTo(3 / 5) // như bản cũ: trên đơn đã giao thành công (3 đạt + 2 trễ); đơn 7 chưa giao quá hạn ghi riêng
  })

  it('đóng kiện ≤ 24h, SPX lấy hàng theo nhóm, trễ do khâu nào', () => {
    expect(d.A).toMatchObject({ dat: 7, tre: 1 })
    expect(d.B).toMatchObject({ h24: 7, chuaLay: 1 })
    expect(Object.fromEntries(d.list.map(x => [x.kien, x.stage]))).toEqual({ 2: 'kho', 4: 'bg', 7: 'spx' })
    expect(d.list[0].kien).toBe('7') // vượt hạn nhiều nhất lên đầu
    expect(d.list.find(x => x.kien === '4')).toMatchObject({ dong: '2026-12-01 09:00:00', lay: '2026-12-01 21:00:00' }) // giờ SPX lấy để đối chất với SPX
  })

  it('file Đơn SO có mốc 1 / mốc 2, file SPX có mốc 3 / mốc 4, tỉnh gửi và giờ tải file', () => {
    const SO_H = ['Mã kiện hàng', 'Mã vận đơn', 'Đơn vị vận chuyển', 'Mã khách hàng', 'Ngày tạo', 'TG Đóng hàng', 'Bốc hàng', 'Đóng hàng']
    const so = parseBctSheet([SO_H, ['W1', 'SPXW1', 'Đơn Website CPC1HN Shop', '', '01/12/2026 08:00', '01/12/2026 10:00', KHO, KHO2]])
    const spxF = parseBctSheet([['Report Download Time: 2026-12-05 08:00'], ['Thời gian tải xuống: 2026-12-05 08:00'],
      ['Tracking No.', 'Create Time', 'Tracking Status', 'Actual Pickup/Drop Off Time', 'Delivered Time', 'Receiver Name', 'Receiver Province', 'Sender Province', 'Delivery failed Reason'],
      ['Mã vận đơn', 'Thời gian tạo đơn', 'Trạng thái hiện tại', 'Thời gian lấy hàng/gửi hàng', 'Thời gian giao hàng', 'Tên người nhận', 'Tỉnh, thành', 'Tỉnh, thành', 'Lý do'],
      ['SPXW1', '2026-12-01 08:00', 'Đã giao hàng', '2026-12-01 12:00', '2026-12-02 08:00', 'Khách A', 'Thành phố Hồ Chí Minh', 'Thành phố Hồ Chí Minh', '-']])
    expect(spxF.info).toBe('2026-12-05 08:00:00')
    expect(spxF.rows[0]).toMatchObject({ lay: '2026-12-01 12:00:00', giao: '2026-12-02 08:00:00', tinhGui: 'Thành phố Hồ Chí Minh' })
    const r = buildBaoCaoSo({ files: { so, spx: spxF }, rosterSet: parseStaffRoster(`${KHO}\n${KHO2}`) })
    expect(r.dat).toMatchObject({ tiLe: 1, C: { dat: 1 } })
    expect(r.dat.zones.noiTinh).toEqual({ dat: 1, tre: 0, quaHan: 0 })
  })
})

describe('baoCaoTuanHcm — gộp tuyến theo khu vực để hàng của kho', () => {
  const H = [...DSGH_H, 'Xã/Phường', 'Địa điểm nhận hàng']
  const build = items => {
    const rows = []
    items.forEach(([n, px], g) => { for (let i = 0; i < n; i++) rows.push([...tt(`G${g}-${i}`), px, '']) })
    return buildBaoCaoTuanHcm({ files: { dsgh: parse([H, ...rows]) } })
  }

  it('các quận cùng 1 biển gộp thành 1 dòng; Quận 6 thuộc khu vực "Tân Phú, Bình Tân, Quận 6", không phải khu vực Quận 11, 5, 10', () => {
    const r = build([[6, 'Phường Bến Thành'], [5, 'Quận 3'], [6, 'Phường Bình Tây'], [3, 'Phường Tân Phú'], [3, 'Phường Bình Tân'], [6, 'Phường Hòa Hưng'], [5, 'Quận 5'], [5, 'Quận 7'], [6, 'Huyện Nhà Bè']])
    // Quận 1 + 3 = 11 | Quận 6 + Tân Phú + Bình Tân = 12 | Quận 10 + 5 = 11 | Quận 7 + Nhà Bè = 11
    expect(r.tuyen.map(t => [t.tuyen, t.tong]).sort((a, b) => a[0].localeCompare(b[0], 'vi'))).toEqual([
      ['Bình Chánh, Quận 4, 7, 8, Nhà Bè', 11], ['Quận 1, 3, Phú Nhuận', 11], ['Quận 11, 5, 10', 11], ['Tân Phú, Bình Tân, Quận 6', 12],
    ])
  })

  it('tuyến 6 gồm Gò Vấp, Tân Bình, Quận 12, Hóc Môn, Củ Chi; Cần Giờ / Bình Dương cũ không thuộc khu vực nào, giữ dòng riêng', () => {
    const r = build([[3, 'Phường Hạnh Thông'], [3, 'Phường Tân Bình'], [3, 'Phường Đông Hưng Thuận'], [3, 'Hóc Môn'], [3, 'Củ Chi'], [11, 'Phường Cần Giờ'], [10, 'Phường Dĩ An']])
    expect(r.tuyen.map(t => [t.tuyen, t.tong]).sort((a, b) => a[0].localeCompare(b[0], 'vi'))).toEqual([
      ['Bình Dương (cũ)', 10], ['Gò Vấp, Tân Bình, Quận 12, Hóc Môn, Củ Chi', 15], ['Huyện Cần Giờ', 11],
    ])
  })
})

// Đơn ở HCM (địa chỉ trước hoặc sau sáp nhập, quy đổi về quận cũ) là giao trực tiếp, phân tuyến theo địa chỉ nhận hàng; đơn tỉnh ngoài
// HCM chỉ chở ra chành xe → tính vào Chành xe, không vào bảng tuyến giao trực tiếp. Địa chỉ là căn cứ chính, cột Tỉnh / Xã-Phường hay ghi sai.
describe('baoCaoTuanHcm — phân tuyến theo địa chỉ nhận hàng', () => {
  const H = [...DSGH_H, 'Xã/Phường', 'Địa điểm nhận hàng']
  const mk = (kien, tinh, px, dc, o = {}) => [...tt(kien, { 'Tỉnh/Thành phố': tinh, ...o }), px, dc]
  const build = rows => buildBaoCaoTuanHcm({ files: { dsgh: parse([H, ...rows]) } })
  const many = (n, tinh, px, dc, o) => Array.from({ length: n }, (_, i) => mk(`${dc.slice(0, 12)}-${i}`.replace(/\s/g, ''), tinh, px, dc, o))

  it('cột Xã/Phường trống: lấy phường / quận trong địa chỉ; cột Tỉnh ghi sai nhưng địa chỉ HCM vẫn là đơn HCM', () => {
    const r = build([
      ...many(11, 'Thành phố Hồ Chí Minh', '', '49 Phạm Phú Thứ, P11, Tân Bình'), // Tân Bình → tuyến 6
      ...many(11, 'Thành phố Hồ Chí Minh', '', '411 Nguyễn Trọng Tuyển, Phường Tân Sơn Hòa, Hồ Chí Minh'), // Tân Bình → tuyến 6
      ...many(11, 'Tỉnh Vĩnh Long', '', '31 Hữu Nghị, Bình Thọ, Thủ Đức, Thành phố Hồ Chí Minh, Vietnam'), // tỉnh ghi sai → Thủ Đức
      ...many(11, 'Thành phố Hà Nội', 'Xã Thường Tín', 'Phường Tân Sơn Nhì, Thành phố Hồ Chí Minh'), // tỉnh + phường ghi sai → Tân Phú
    ])
    expect(r.tuyen.map(t => [t.tuyen, t.tong]).sort((a, b) => a[0].localeCompare(b[0], 'vi'))).toEqual([
      ['Bình Thạnh, Thủ Đức, Quận 2, 9', 11], ['Gò Vấp, Tân Bình, Quận 12, Hóc Môn, Củ Chi', 22], ['Tân Phú, Bình Tân, Quận 6', 11],
    ])
    expect(r.groups.find(g => g.key === 'chanh').tong).toBe(0)
  })

  it('địa chỉ ngoài HCM (kể cả cột Tỉnh trống) → Chành xe; địa chỉ HCM chỉ ghi "Thành phố Hồ Chí Minh" → Chưa rõ quận', () => {
    const r = build([
      ...many(3, 'Tỉnh Đồng Nai', 'Phường Long Bình', 'Số 12, Ấp 3, Xã Tam Phước, Biên Hòa, Đồng Nai'),
      ...many(2, '', '', 'Lô 4 đường số 93, Xã Vĩnh Thái, Thành phố Nha Trang, Tỉnh Khánh Hòa'),
      ...many(4, 'Thành phố Hồ Chí Minh', '', 'Thành phố Hồ Chí Minh'),
    ])
    expect(r.groups.find(g => g.key === 'chanh')).toMatchObject({ tong: 5, kct: 5 })
    expect(r.notes.tinhChanh).toBe(5)
    expect(r.tuyen.map(t => [t.tuyen, t.tong])).toEqual([['Khác', 4]])
    expect(r.tuyen[0].khac).toEqual(['Chưa rõ quận'])
  })
})

// Đơn ở dòng "Khác" (chưa xác định được quận): anh gán tay từng kiện vào 1 tuyến giao trực tiếp hoặc Chành xe.
describe('baoCaoTuanHcm — gán tay tuyến cho đơn ở dòng Khác', () => {
  const H = [...DSGH_H, 'Xã/Phường', 'Địa điểm nhận hàng']
  const rows = [
    [...tt('U1', { 'Trạng thái': 'Hoàn thành' }), '', 'Thành phố Hồ Chí Minh'], // chưa rõ quận
    [...tt('U2', { 'Trạng thái': 'Không gặp' }), '', '15 Nguyễn Lương Bằng'], // chưa rõ quận
    [...tt('U3'), 'Phường Bến Thành', ''], // Quận 1 (rõ quận)
  ]
  const build = tuyenGan => buildBaoCaoTuanHcm({ files: { dsgh: parse([H, ...rows]) }, tuyenGan })
  const khacOf = r => r.tuyen.find(t => t.ngoai)

  it('chưa gán: 2 kiện chưa rõ quận nằm ở dòng Khác', () => {
    const r = build({})
    expect(khacOf(r)).toMatchObject({ tuyen: 'Khác', tong: 2 })
    expect(khacOf(r).ds.map(x => [x.kien, x.gan])).toEqual([['U1', ''], ['U2', '']])
  })

  it('gán vào khu vực: đơn tính vào tuyến đó, rời dòng Khác nhưng vẫn trong danh sách để sửa lại', () => {
    const r = build({ U1: 'Quận 1, 3, Phú Nhuận' })
    expect(r.tuyen.find(t => t.tuyen === 'Tuyến khác (1 tuyến)' || t.tuyen === 'Quận 1, 3, Phú Nhuận')).toBeTruthy()
    expect(khacOf(r).tong).toBe(1)
    expect(khacOf(r).ds.map(x => [x.kien, x.gan])).toEqual([['U1', 'Quận 1, 3, Phú Nhuận'], ['U2', '']])
    const g = Object.fromEntries(r.groups.map(x => [x.key, x]))
    expect(g.oto.tong + g.xemay.tong).toBe(3) // vẫn là đơn giao trực tiếp
  })

  it('gán Chành xe: đơn rời giao trực tiếp sang Chành xe (không theo dõi trạng thái), dòng Khác còn 0 đơn nhưng giữ danh sách để sửa', () => {
    const r = build({ U1: 'chanh', U2: 'chanh' })
    const g = Object.fromEntries(r.groups.map(x => [x.key, x]))
    expect(g.chanh).toMatchObject({ tong: 2, kct: 2 })
    expect(g.oto.tong + g.xemay.tong).toBe(1)
    expect(khacOf(r)).toMatchObject({ tong: 0 })
    expect(khacOf(r).ds.map(x => [x.kien, x.gan, x.st])).toEqual([['U1', 'chanh', 'da'], ['U2', 'chanh', 'tb']]) // vẫn hiện trạng thái gốc
    expect(r.notes.tinhChanh).toBe(0) // gán tay không tính vào ghi chú "tỉnh ngoài HCM"
  })

  it('giá trị gán không hợp lệ bị bỏ qua', () => {
    const r = build({ U1: 'Tuyến không có thật' })
    expect(khacOf(r)).toMatchObject({ tong: 2 })
  })
})

// Thẻ Ô tô / Xe máy tính theo ngày GIAO (Hạn chuyển trong tuần), bảng Số đơn theo ngày TẠO KIỆN trong tuần → 2 số lệch nhau.
// Ghi chú dưới bảng nêu số đơn lệch do mốc ngày: tạo ngoài tuần giao trong tuần (chỉ ở thẻ) / tạo trong tuần chưa có trong DSGH (chỉ ở bảng).
describe('baoCaoTuanHcm — ghi chú lệch giữa thẻ (ngày giao) và bảng Số đơn (ngày tạo kiện)', () => {
  const range = { from: '2026-12-01', to: '2026-12-07' }
  const dtRow = (kien, tk) => ({ kien, boc: '', dong: '', dt: 'GIAO HÀNG TRỰC TIẾP', tao: '0201trangtt.kho', mvd: '', hd: `HD-${kien}`, maKh: '', kh: '', ngay: tk.slice(0, 10), tk, ng: '' })
  const dsghRows = parse([DSGH_H, tt('A1'), tt('A2')]) // Hạn chuyển 01/12 → trong tuần
  const dttRows = { slot: 'dtt', rows: [
    dtRow('A1', '2026-11-28 08:00:00'), // tạo trước tuần, giao trong tuần → chỉ có ở thẻ
    dtRow('A2', '2026-12-02 08:00:00'), // tạo + giao trong tuần → có ở cả hai
    dtRow('B1', '2026-12-03 09:00:00'), // tạo trong tuần nhưng không có trong DSGH → chỉ có ở bảng
  ] }
  const r = buildBaoCaoTuanHcm({ files: { dsgh: dsghRows, dtt: dttRows }, range, boWebSpx: true })

  it('đếm đúng 2 nhóm lệch do mốc ngày', () => {
    expect(r.notes.taoNgoaiTuan).toBe(1)
    expect(r.dem.notes.chuaCoDsgh).toBe(1)
    const g = Object.fromEntries(r.groups.map(x => [x.key, x]))
    expect(g.oto.tong + g.xemay.tong).toBe(2) // thẻ: A1 + A2
    expect(r.dem.c.tructiep).toBe(2) // bảng: A2 + B1 (A1 tạo ngoài tuần nên không đếm)
  })

  it('không có file Danh sách giao hàng: không có số "chưa có trong DSGH"', () => {
    const dem = countOldStyle({ files: { dtt: dttRows }, from: range.from, to: range.to })
    expect(dem.notes.chuaCoDsgh).toBeNull()
  })
})


describe('baoCaoTuanHcm — gợi ý ô khi thả nhiều file', () => {
  const KH = ['Mã kiện hàng', 'Đơn vị vận chuyển', 'Bốc hàng', 'Đóng hàng', 'Ngày tạo']
  it('Báo cáo đóng gói (Đơn TMĐT / Website) → ô Đơn SO, Bảng check → ô Bảng check', () => {
    expect(parseBctSheet([KH, ['A', 'Đơn TMĐT', '', '', ''], ['B', 'Đơn Website CPC1HN Shop', '', '', '']]).hint).toBe('so')
    expect(parseBctSheet([KH, ['A', 'Viettel Post', '', '', ''], ['B', 'Chành xe', '', '', '']]).hint).toBe('dtt')
  })
  it('file SPX người gửi Upharma → ô SPX-U, còn lại → cod_SPX', () => {
    const H = ['Tracking No.', 'Tracking Status', 'Sender Name']
    expect(parseBctSheet([H, ['SPXVN1', 'Đã giao', 'Công ty Upharma'], ['SPXVN2', 'Đã giao', 'UPHARMA HCM']]).hint).toBe('spxD')
    expect(parseBctSheet([H, ['SPXVN1', 'Đã giao', 'Công ty Dược A'], ['SPXVN2', 'Đã giao', 'Công ty Upharma']]).hint).toBe('spx')
  })
})
