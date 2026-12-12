import { describe, expect, it, vi } from 'vitest'
import { countOldStyle, parseBctSheet } from '../baoCaoTuanHcm'
import { parseStaffRoster, splitByWarehouseStaff } from '../warehouseStaffFilter'
import { splitDonTruyenThong } from '../unifiedTrialSplit'
import { computeChannelSnapshot } from '../unifiedTrialChannelStats'
import { buildInternalOrderLookup, computeCarrierStats } from '../parseCarrierExport'

// File VTP của từng kênh, để mock getCarrierFileTotal đúng cách bản cũ đếm (computeCarrierStats với bảng đối chiếu nội bộ của kênh)
const vtpRawByKey = vi.hoisted(() => ({}))
vi.mock('../../components/carrierUtils', async () => {
  const { computeCarrierStats, buildInternalOrderLookup } = await import('../parseCarrierExport')
  return {
    getCarrierFileTotal: (key, type, internal) => {
      const rows = vtpRawByKey[key]
      return rows ? { total: computeCarrierStats(rows, type, buildInternalOrderLookup(internal)).total } : null
    },
    pickCarrierWeekIdByDate: () => null,
    snapshotCarrierLookup: () => ({}),
  }
})

// Toàn bộ số liệu là giả lập. Mục tiêu: số đơn của Demo (countOldStyle) PHẢI bằng đúng số bản cũ (computeChannelSnapshot) tính ra.
const KHO = 'Kho Một (0900000001)'
const KHO2 = 'Kho Hai (0900000002)'
const VP = 'Văn Phòng (0911111111)'
const ROSTER = `${KHO}\n${KHO2}`
const DTT_H = ['Mã kiện hàng', 'Đối tác vận chuyển', 'Bốc hàng', 'Đóng hàng', 'Người tạo kiện', 'Mã vận đơn', 'Người giao hàng', 'Ngày tạo kiện']
const row = (kien, tao, doiTac, o = {}) => ({
  'Mã kiện hàng': kien, 'Đối tác vận chuyển': doiTac, 'Bốc hàng': KHO, 'Đóng hàng': KHO2, 'Người tạo kiện': tao,
  'Mã vận đơn': '', 'Người giao hàng': '', 'Ngày tạo kiện': '10/11/2026', ...o,
})
const RAW = [
  row('K1', '0201.kho', 'GIAO HÀNG TRỰC TIẾP'),
  row('K2', '0201.kho', 'GIAO HÀNG TRỰC TIẾP'),
  row('K3', '0201.kho', 'Tân Thịnh'), // Đơn C: giao trực tiếp · Đơn DTP: chành xe
  row('K4', '0201.kho', 'Nhà xe Hùng'),
  row('K5', '0201.kho', 'Nhà xe Hùng'),
  row('K6', '0201.kho', 'Viettel Post', { 'Mã vận đơn': 'VT1' }),
  row('K7', '0201.kho', 'Viettel Post', { 'Mã vận đơn': 'VT1' }), // cùng vận đơn: 2 dòng = 2 đơn
  row('K8', '0201.kho', '', { 'Người giao hàng': 'VIETTELPOST', 'Mã vận đơn': 'VT2' }),
  row('K9', '0201.kho', 'SPX'), // Đơn C không tính SPX
  row('K10', '0201.kho', 'GIAO HÀNG TRỰC TIẾP', { 'Bốc hàng': VP, 'Đóng hàng': VP }), // ngoài kho HCM
  row('K11', '0201.kho', 'GIAO HÀNG TRỰC TIẾP', { 'Đóng hàng': VP }), // lệch kho
  row('K12', '0201.kho', 'GIAO HÀNG TRỰC TIẾP', { 'Người tạo kiện': '' }), // chưa có người tạo kiện
  row('D1', 'adminIT', 'GIAO HÀNG TRỰC TIẾP'),
  row('D2', 'adminIT', 'GIAO HÀNG TRỰC TIẾP'),
  row('D3', 'adminIT', 'GIAO HÀNG TRỰC TIẾP'),
  row('D4', 'adminIT', 'Tân Thịnh'), // Đơn DTP không áp quy tắc Tân Thịnh → chành xe, không tính
  row('D5', 'adminIT', 'Nhà xe Hùng'), // Đơn DTP không theo dõi chành
  row('D6', 'adminIT', 'Viettel Post', { 'Mã vận đơn': 'VT3' }),
  row('D7', 'adminIT', 'SPX', { 'Mã vận đơn': 'SPXVN1' }),
  row('D8', 'adminIT', 'SPX', { 'Mã vận đơn': 'SPXVN2' }),
]
const ONLINE = row('W1', 'online', 'SPX') // đơn website: thuộc luồng Đơn SO, Demo chủ động không tính (bản cũ không có dòng này)

const VTP_H = ['Mã Vận Đơn', 'Trạng Thái', 'Người gửi', 'Mã đơn hàng', 'Lý do', 'Tỉnh/Thành phố nhận', 'Người nhận', 'Ngày tạo']
const vrow = (mvd, tt, maDon = 'ORD1', gui = 'CPC1 - CN HCM') => [mvd, tt, gui, maDon, '', 'Hà Nội', 'A', '01/11/2026']
const VTP_C = [
  vrow('VT1', 'Giao thành công'), // khớp 2 dòng Bảng check → 2 đơn
  vrow('VT2', 'Đang vận chuyển'), // khớp 1 dòng
  vrow('VT9', 'Giao thành công', 'ORD5,ORD6,ORD7'), // không khớp → theo Mã đơn hàng = 3
  vrow('VT10', 'Giao thành công', 'CB01'), // không khớp, mã CB = 2
  vrow('VT11', 'Shop hủy lấy'), // loại
  vrow('VT12', 'Đang vận chuyển', 'ORD8', 'CPC1 - CN Hà Nội'), // người gửi khác chi nhánh HCM: bản cũ vẫn đếm, Demo loại (quy tắc chỉ tính kho HCM)
]
const VTP_D = [vrow('VT3', 'Giao thành công', 'ORD1', 'Upharma - HCM'), vrow('VT20', 'Shop huỷ lấy', 'ORD1', 'Upharma - HCM'), vrow('VT21', 'Đang vận chuyển', 'ORD1', 'Upharma - HCM')]

const toAoa = rows => [DTT_H, ...rows.map(r => DTT_H.map(h => r[h]))]
const parseVtp = rows => parseBctSheet([[], VTP_H, ...rows])
const rawVtp = rows => rows.map(r => Object.fromEntries(VTP_H.map((h, i) => [h, r[i]])))

describe('countOldStyle — số đơn Demo phải khớp đúng bản cũ (computeChannelSnapshot)', () => {
  const dtt = parseBctSheet(toAoa([...RAW, ONLINE]))
  const files = { dtt, vtpC: parseVtp(VTP_C), vtpD: parseVtp(VTP_D) }
  const rosterSet = parseStaffRoster(ROSTER)

  const oldTotals = (manual) => {
    vtpRawByKey.unifiedTrial_donC_viettel = rawVtp(VTP_C)
    vtpRawByKey.unifiedTrial_donDTP_viettel = rawVtp(VTP_D)
    const { hcmRows } = splitByWarehouseStaff(RAW, rosterSet)
    const { donC, donDTP } = splitDonTruyenThong(hcmRows)
    const c = computeChannelSnapshot({ data: donC, channelKey: 'donC', khValues: { a: manual.cChuaGiao || 0 }, chuaGuiChanh: String(manual.cChuaGui ?? ''), showChanhXe: true, showSpx: false, referenceDate: 'x' })
    const d = computeChannelSnapshot({ data: donDTP, channelKey: 'donDTP', khValues: { a: manual.dChuaGiao || 0 }, chuaGuiChanh: '', showChanhXe: false, showSpx: true, referenceDate: 'x' })
    return { c, d }
  }

  it('không số nhập tay: Đơn C, Đơn DTP và Tổng đúng bằng bản cũ', () => {
    const dem = countOldStyle({ files, rosterSet })
    const { c, d } = oldTotals({})
    // khác bản cũ đúng 1 đơn: VT12 do chi nhánh Hà Nội gửi không thuộc kho HCM
    expect(dem.notes.vtpOther).toBe(1)
    expect(dem.c.total).toBe(c.total - 1)
    expect(dem.dtp.total).toBe(d.total)
    expect(dem.total).toBe(c.total - 1 + d.total)
    // đối chiếu từng phần với bản cũ
    expect(dem.c).toMatchObject({ tructiep: c.trucTiepBadge, chanh: c.chanhXeBadge, viettel: c.viettelCount - 1 })
    expect(dem.dtp).toMatchObject({ tructiep: d.trucTiepBadge, viettel: d.viettelCount, spx: d.spxCount })
    // tự kiểm tra tay: C = 3 trực tiếp (K1, K2, K3 Tân Thịnh) + 2 chành + VTP (2+1+3+2) · DTP = 3 trực tiếp + VTP (1 + 1) + SPX 2
    expect(dem.c).toMatchObject({ tructiep: 3, chanh: 2, viettel: 8 })
    expect(dem.dtp).toMatchObject({ tructiep: 3, viettel: 2, spx: 2 })
  })

  it('có số nhập tay: tồn chưa giao và tồn chưa gửi chành ghi riêng, KHÔNG cộng vào tổng (tránh trùng tuần sau)', () => {
    const manual = { cChuaGiao: 5, dChuaGiao: 2, cChuaGui: 3 }
    const dem = countOldStyle({ files, rosterSet, manual })
    const { c, d } = oldTotals(manual)
    expect(dem.c.total).toBe(c.total - 1 - 5 - 3) // VT12 không thuộc kho HCM; bản cũ cộng 5 chưa giao + 3 chưa gửi chành
    expect(dem.dtp.total).toBe(d.total - 2)
    expect(dem.c.total).toBe(3 + 2 + 8)
    expect(dem.c.chuaGiao).toBe(5)
    expect(dem.c.chuaGui).toBe(3)
    expect(dem.dtp.chuaGiao).toBe(2)
  })

  it('tổng đơn tuần theo ngày tạo kiện: dòng Bảng check ngoài tuần chỉ dùng để tra, không cộng', () => {
    const dtt2 = parseBctSheet(toAoa([...RAW, row('K99', '0201.kho', 'GIAO HÀNG TRỰC TIẾP', { 'Ngày tạo kiện': '01/11/2026' })]))
    const inWeek = countOldStyle({ files: { dtt: dtt2 }, rosterSet, from: '2026-11-08', to: '2026-11-14' })
    expect(inWeek.c.tructiep).toBe(3)
    expect(inWeek.notes.ngoaiTuanTao).toBe(1)
    expect(countOldStyle({ files: { dtt: dtt2 }, rosterSet }).c.tructiep).toBe(4) // chưa có kỳ báo cáo: chưa lọc
  })

  it('không có file VTP: đếm theo số dòng Bảng check có đối tác Viettel, như bản cũ', () => {
    for (const k of Object.keys(vtpRawByKey)) delete vtpRawByKey[k]
    const dem = countOldStyle({ files: { dtt }, rosterSet })
    const { hcmRows } = splitByWarehouseStaff(RAW, rosterSet)
    const { donC } = splitDonTruyenThong(hcmRows)
    const c = computeChannelSnapshot({ data: donC, channelKey: 'donC', khValues: {}, chuaGuiChanh: '', showChanhXe: true, showSpx: false, referenceDate: 'x' })
    expect(dem.c.viettel).toBe(c.viettelCount)
    expect(dem.c.viettel).toBe(3) // K6, K7, K8
  })

  it('đơn website (Người tạo kiện online) và dòng ngoài kho HCM / lệch kho / không người tạo không vào tổng; chưa tải Bảng check thì trả null', () => {
    const dem = countOldStyle({ files, rosterSet })
    // lọc theo người đóng hàng: K10 (đóng văn phòng) và K11 (bốc kho HCM, đóng văn phòng) đều không phải đơn xuất kho HCM
    expect(dem.notes).toMatchObject({ online: 1, other: 2, mismatch: 0, khongNguoiTao: 1 })
    expect(countOldStyle({ files: {}, rosterSet })).toBeNull()
  })

  it('đối chứng: vẫn dùng hàm đếm của bản cũ (kiểm tra bảng đối chiếu nội bộ) để chắc fixture VTP đúng', () => {
    const { hcmRows } = splitByWarehouseStaff(RAW, rosterSet)
    const { donC } = splitDonTruyenThong(hcmRows)
    expect(computeCarrierStats(rawVtp(VTP_C), 'viettel', buildInternalOrderLookup(donC)).total).toBe(9)
  })
})

describe('countOldStyle — lọc người giao theo danh sách nhân viên kho HCM', () => {
  const rosterSet = parseStaffRoster(ROSTER)
  const dtt = parseBctSheet(toAoa([
    row('G1', '0201.kho', 'GIAO HÀNG TRỰC TIẾP', { 'Người giao hàng': 'Nguyễn Giao Một' }),
    row('G2', '0201.kho', 'GIAO HÀNG TRỰC TIẾP', { 'Người giao hàng': 'Trần Hỗ Trợ' }),
    row('G3', '0201.kho', 'GIAO HÀNG TRỰC TIẾP', { 'Người giao hàng': 'Người Văn Phòng Khác' }),
    row('G4', '0201.kho', 'GIAO HÀNG TRỰC TIẾP'), // chưa có người giao: vẫn tính
    row('G5', '0201.kho', 'Tân Thịnh', { 'Người giao hàng': 'Tài xế Tân Thịnh' }), // đối tác Tân Thịnh: không xét danh sách
    row('G6', 'adminIT', 'GIAO HÀNG TRỰC TIẾP', { 'Người giao hàng': 'Người Văn Phòng Khác' }),
    row('G7', 'adminIT', 'GIAO HÀNG TRỰC TIẾP', { 'Người giao hàng': 'Người Văn Phòng Khác, Trần Hỗ Trợ' }), // nhiều người giao: có 1 người trong danh sách là tính
  ]))
  const staff = [{ ten: 'Nguyễn Giao Một', xe: 'xemay' }]
  const hoTro = [{ ten: 'Trần Hỗ Trợ' }]

  it('đã nhập danh sách: loại đơn giao trực tiếp của người ngoài danh sách (cả Đơn C và DTP)', () => {
    const dem = countOldStyle({ files: { dtt }, rosterSet, staff, hoTro })
    expect(dem.c.tructiep).toBe(4) // G1, G2, G4, G5
    expect(dem.dtp.tructiep).toBe(1) // G7
    expect(dem.notes.ngoaiDs).toBe(2)
  })

  it('chưa nhập danh sách nào: chưa lọc người giao', () => {
    const dem = countOldStyle({ files: { dtt }, rosterSet })
    expect(dem.c.tructiep).toBe(5)
    expect(dem.dtp.tructiep).toBe(2)
    expect(dem.notes.ngoaiDs).toBe(0)
  })
})

describe('countOldStyle — đơn xuất kho HCM theo người đóng hàng', () => {
  it('bốc hàng người văn phòng nhưng đóng hàng người kho HCM vẫn là đơn xuất kho HCM', () => {
    const dtt = parseBctSheet(toAoa([row('B1', '0201.kho', 'GIAO HÀNG TRỰC TIẾP', { 'Bốc hàng': VP, 'Đóng hàng': KHO2 }), row('B2', '0201.kho', 'GIAO HÀNG TRỰC TIẾP', { 'Bốc hàng': KHO, 'Đóng hàng': VP })]))
    const dem = countOldStyle({ files: { dtt }, rosterSet: parseStaffRoster(ROSTER) })
    expect(dem.c.tructiep).toBe(1) // B1
    expect(dem.notes.other).toBe(1) // B2
  })
})
