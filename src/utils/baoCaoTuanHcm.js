// Báo cáo giao ban tuần — mẫu mới (Demo), kho HCM.
// Đầu vào: 5 file tải từ hệ thống (tự nhận dạng theo tiêu đề cột):
//   - dsgh  "Danh sách giao hàng" (file chính: mỗi mã kiện = 1 đơn, kiện lặp lấy lần check cuối)
//   - dtt   "Đơn truyền thống" (Bảng check kiện hàng) — lấy Bốc hàng / Đóng hàng để lọc đơn kho HCM, Đối tác vận chuyển
//   - vtpC / vtpD  danh sách vận đơn ViettelPost đầy đủ của Kho C / Kho DTP (tách riêng, không gộp)
//   - spx   cod_SPX
// Lọc kho HCM giống bản cũ (warehouseStaffFilter): cả Bốc hàng + Đóng hàng thuộc Nhân sự kho HCM → tính;
// cả 2 không thuộc → loại hẳn (văn phòng / kho khác); lệch 1 trong 2 → cảnh báo, không tính.
import { classifyRowWarehouse } from './warehouseStaffFilter'
// Đơn xuất kho từ HCM = người ĐÓNG HÀNG thuộc Nhân sự kho HCM (người bốc không xét): 'hcm' | 'other' (không còn 'lệch kho')
const khoOf = (row, rosterSet) => classifyRowWarehouse({ 'Bốc hàng': row.dong, 'Đóng hàng': row.dong }, rosterSet)
import { partnerType } from './partnerType'
import { isTanThinhDoiTac } from './deliveryDays'
import { TMDT_SHOPS } from './unifiedTrialSplit'
import { ZONES, deliveryZone } from './lateDeliveryAnalysis'
import { KHU_VUC_HCM, khuVucCuaQuan, quanCuHcm } from './hcmQuanCu'

export const GROUPS = [
  { key: 'oto', label: 'Ô tô', kind: 'tt' },
  { key: 'xemay', label: 'Xe máy', kind: 'tt' },
  { key: 'chanh', label: 'Chành xe', kind: 'tt' },
  { key: 'vtpC', label: 'ViettelPost · Kho C', kind: 'dt' },
  { key: 'vtpD', label: 'ViettelPost · Kho DTP', kind: 'dt' },
  { key: 'spx', label: 'SPX', kind: 'dt' },
]
export const VAN_DE = [
  'Nhận hàng — Từ chối / Sai thông tin',
  'Hàng hoá — Thất lạc / Hoàn',
  'Thời gian nhận hàng',
  'Liên hệ KH / Định vị',
  'Thanh toán',
  'Chưa rõ lý do (đối tác để trống)',
  'Lấy hàng không thành công', // đối tác (SPX / VTP) chưa lấy được hàng ở kho — kể cả khi đối tác không ghi lý do
]
// Thứ tự hiển thị trên báo cáo (khác thứ tự dò từ khoá ở trên)
export const VAN_DE_SHOW = [3, 2, 0, 4, 1, 6, 5].map(i => VAN_DE[i])
// Trạng thái đối tác "Lấy hàng không thành công": xếp nhóm này dù đối tác để trống lý do
const layHangLoi = t => /lay (hang )?khong thanh cong/.test(fold(t))
export const MIN_TUYEN = 10

const str = v => String(v ?? '').replace(/\s+/g, ' ').trim()
export const fold = v => str(v).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase()
const digits = v => String(v ?? '').replace(/\D/g, '')
const phoneKey = v => { const d = digits(v); return d.length >= 9 ? d.slice(-9) : '' }
// Người giao hàng có thể ghi nhiều người ("Nguyễn Văn A, Trần B"): tách từng tên, giữ thứ tự (người đầu tiên là người chính)
const ngParts = v => String(v || '').split(/\s*[,;&]\s*/).map(fold).filter(Boolean)
const num = v => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0
  const n = Number(String(v ?? '').replace(/[^\d.-]/g, ''))
  return Number.isFinite(n) ? n : 0
}
const pad = n => String(n).padStart(2, '0')

// Ngày / giờ: chuỗi "dd/mm/yyyy", "hh:mm:ss dd/mm/yyyy", "yyyy-mm-dd hh:mm", số serial Excel hoặc Date → "yyyy-mm-dd hh:mm:ss"
export function stamp(v) {
  if (v == null || v === '') return ''
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? '' : `${v.getFullYear()}-${pad(v.getMonth() + 1)}-${pad(v.getDate())} ${pad(v.getHours())}:${pad(v.getMinutes())}:${pad(v.getSeconds())}`
  if (typeof v === 'number') {
    if (!(v > 20000 && v < 80000)) return ''
    const ms = Math.round((v - 25569) * 86400000)
    const d = new Date(ms)
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`
  }
  const s = String(v)
  const t = s.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/)
  const hms = t ? `${pad(t[1])}:${t[2]}:${t[3] || '00'}` : '00:00:00'
  let m = s.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/)
  if (m) return `${m[3]}-${pad(m[2])}-${pad(m[1])} ${hms}`
  m = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/)
  if (m) return `${m[1]}-${pad(m[2])}-${pad(m[3])} ${hms}`
  return ''
}
const day = v => stamp(v).slice(0, 10)

// ---------- Đọc file ----------
const findRow = (aoa, test, max = 20) => {
  for (let i = 0; i < Math.min(max, aoa.length); i++) {
    const cells = (aoa[i] || []).map(str)
    if (test(cells)) return i
  }
  return -1
}
const colMap = header => {
  const m = new Map()
  header.forEach((h, i) => { const k = str(h); if (k && !m.has(k)) m.set(k, i) })
  return m
}
const getter = (row, cols) => name => {
  const i = cols.get(name)
  return i == null ? '' : row[i]
}

// aoa: mảng các dòng (sheet_to_json header:1) → { slot, rows, info } hoặc null nếu không nhận ra.
export function parseBctSheet(aoa) {
  if (!Array.isArray(aoa)) return null
  // Danh sách đơn hàng gộp cùng khách hàng (phiếu CB): Mã phiếu …CB, Mã đơn hàng (các đơn cách nhau ";"), VĐ Viettel/SPX
  let hc = findRow(aoa, c => c.includes('Mã phiếu') && c.includes('Mã đơn hàng') && c.includes('VĐ Viettel/SPX'))
  if (hc >= 0) {
    const cols = colMap(aoa[hc])
    const rows = []
    for (const r of aoa.slice(hc + 1)) {
      const g = getter(r, cols)
      const phieu = str(g('Mã phiếu'))
      const dons = str(g('Mã đơn hàng')).split(/[;,]/).map(str).filter(Boolean)
      if (phieu || dons.length) rows.push({ phieu, mvd: str(g('VĐ Viettel/SPX')), n: Math.max(1, dons.length) })
    }
    return { slot: 'cb', rows, info: '' }
  }
  // Danh sách giao hàng
  let h = findRow(aoa, c => c.includes('Mã kiện hàng') && c.includes('Phương tiện') && c.includes('Hạn chuyển'))
  if (h >= 0) {
    const cols = colMap(aoa[h])
    const rows = []
    for (const r of aoa.slice(h + 1)) {
      const g = getter(r, cols)
      const kien = str(g('Mã kiện hàng'))
      if (!kien) continue
      rows.push({
        kien, tt: str(g('Trạng thái')), mvd: str(g('Mã vận đơn')), maDon: str(g('Mã đơn hàng Logistics')), id: str(g('ID giao hàng')), ng: str(g('Người giao hàng')),
        pt: str(g('Phương tiện')), sdt: str(g('SĐT người giao')), check: stamp(g('Thời gian nhận check')), han: day(g('Hạn chuyển')),
        kh: str(g('Khách hàng')), nn: str(g('Người nhận hàng')), tinh: str(g('Tỉnh/Thành phố')), thuHo: num(g('Thu hộ')),
        px: str(g('Xã/Phường')), dc: str(g('Địa điểm nhận hàng')), // tuyến giao trực tiếp theo quận TP.HCM cũ
        ht: str(g('Hình thức thanh toán')), ttt: str(g('Trạng thái thanh toán')), gc: str(g('Ghi chú giao hàng')), fb: str(g('Feedback')),
      })
    }
    return { slot: 'dsgh', rows, info: '' }
  }
  // Danh sách kiện có Bốc hàng / Đóng hàng: "Bảng check kiện hàng" (Đơn truyền thống) hoặc "Báo cáo đóng gói" (Đơn SO).
  // Hai file cùng dạng cột nên trả slot 'dtt' cho cả 2; ô tải lên (Đơn truyền thống hay Đơn SO) quyết định dùng vào đâu.
  h = findRow(aoa, c => c.includes('Mã kiện hàng') && ((c.includes('Bốc hàng') && c.includes('Đóng hàng')) || c.includes('Đơn vị vận chuyển')))
  if (h >= 0) {
    const cols = colMap(aoa[h])
    const rows = []
    for (const r of aoa.slice(h + 1)) {
      const g = getter(r, cols)
      const kien = str(g('Mã kiện hàng'))
      if (!kien) continue
      rows.push({
        kien, boc: str(g('Bốc hàng')), dong: str(g('Đóng hàng')), dt: str(g('Đơn vị vận chuyển')) || str(g('Đối tác vận chuyển')), tao: str(g('Người tạo kiện')),
        mvd: str(g('Mã vận đơn')), hd: str(g('Mã hóa đơn')), maKh: str(g('Mã khách hàng')), kh: str(g('Tên khách hàng')) || str(g('Khách hàng')),
        ngay: day(g('Ngày tạo')) || day(g('Ngày tạo kiện')),
        taoLuc: stamp(g('Ngày tạo')), tgDong: stamp(g('TG Đóng hàng')), // mốc 1 / mốc 2 của Đơn đạt (file Đơn SO)
        ng: str(g('Người giao hàng')), tk: stamp(g('Ngày tạo kiện')), // phân loại đối tác + quy tắc Tân Thịnh như bản cũ (countOldStyle)
      })
    }
    // gợi ý ô khi thả nhiều file 1 lần: Báo cáo đóng gói (Đơn SO) có Đơn vị vận chuyển "Đơn TMĐT" / "Đơn Website …"
    const soRows = rows.filter(r => /tmdt|website/.test(fold(r.dt))).length
    return { slot: 'dtt', rows, info: '', hint: rows.length && soRows * 2 > rows.length ? 'so' : 'dtt' }
  }
  // ViettelPost — danh sách vận đơn đầy đủ (header ở khoảng dòng 9)
  h = findRow(aoa, c => c.includes('Mã Vận Đơn') && c.includes('Người gửi'))
  if (h >= 0) {
    const cols = colMap(aoa[h])
    const rows = []
    let dtp = 0
    for (const r of aoa.slice(h + 1)) {
      const g = getter(r, cols)
      const mvd = str(g('Mã Vận Đơn'))
      if (!mvd) continue
      const gui = str(g('Người gửi'))
      const tk = str(g('Tài khoản tạo đơn'))
      if (/UPHARMA/i.test(`${gui} ${tk}`)) dtp++
      rows.push({ mvd, tt: str(g('Trạng Thái')), lyDo: str(g('Lý do')), gui, tinh: str(g('Tỉnh/Thành phố nhận')), nn: str(g('Người nhận')), maDon: str(g('Mã đơn hàng')), ngay: day(g('Ngày tạo')) })
    }
    const period = aoa.slice(0, h).flat().map(str).find(s => /^Từ ngày/i.test(s)) || ''
    return { slot: dtp * 2 > rows.length ? 'vtpD' : 'vtpC', rows, info: period }
  }
  // cod_SPX — 2 dòng tiêu đề (tiếng Anh + tiếng Việt)
  h = findRow(aoa, c => c.includes('Tracking No.') || (c.includes('Mã vận đơn') && c.includes('Trạng thái hiện tại')))
  if (h >= 0) {
    const cols = colMap(aoa[h])
    const en = cols.has('Tracking No.')
    const ci = {
      mvd: cols.get(en ? 'Tracking No.' : 'Mã vận đơn'),
      tt: cols.get(en ? 'Tracking Status' : 'Trạng thái hiện tại'),
      lyDo: cols.get(en ? 'Delivery failed Reason' : 'Giao hàng không thành công Lý do'),
      tinh: cols.get(en ? 'Receiver Province' : 'Tỉnh, thành'),
      // tỉnh người gửi: tiếng Việt trùng tên cột với tỉnh người nhận → lấy cột "Tỉnh, thành" thứ 2
      tinhGui: en ? cols.get('Sender Province') : aoa[h].map(str).indexOf('Tỉnh, thành', (cols.get('Tỉnh, thành') ?? -1) + 1),
      lay: cols.get(en ? 'Actual Pickup/Drop Off Time' : 'Thời gian lấy hàng/gửi hàng'),
      giao: cols.get(en ? 'Delivered Time' : 'Thời gian giao hàng'),
      nn: cols.get(en ? 'Receiver Name' : 'Tên người nhận'),
      tao: cols.get(en ? 'Create Time' : 'Thời gian tạo đơn'),
      gui: cols.get(en ? 'Sender Name' : 'Tên người gửi'), acc: cols.get(en ? 'Account ID' : 'ID tài khoản'),
    }
    let up = 0 // vận đơn người gửi Upharma → file SPX-U (Kho DTP)
    const at = (r, k) => (ci[k] == null ? '' : str(r[ci[k]]))
    const rows = []
    for (const r of aoa.slice(h + 1)) {
      const mvd = str(r[ci.mvd])
      if (!mvd || !/^SPX/i.test(mvd)) continue // bỏ dòng tiêu đề tiếng Việt
      const lyDo = ci.lyDo == null ? '' : str(r[ci.lyDo])
      rows.push({ mvd, tt: str(r[ci.tt]), lyDo: lyDo === '-' ? '' : lyDo, tinh: at(r, 'tinh'), nn: at(r, 'nn'), ngay: day(at(r, 'tao')), tinhGui: ci.tinhGui >= 0 ? at(r, 'tinhGui') : '', lay: stamp(at(r, 'lay')), giao: stamp(at(r, 'giao')) })
      if (/UPHARMA/i.test(`${ci.gui == null ? '' : str(r[ci.gui])} ${ci.acc == null ? '' : str(r[ci.acc])}`)) up++
    }
    // giờ tải file SPX ("Report Download Time: 2026-12-03 16:17") = thời điểm trạng thái được chốt, dùng làm mốc "hiện tại" cho Đơn đạt
    const dl = aoa.slice(0, h).flat().map(str).find(x => /download time|thời gian tải xuống/i.test(x)) || ''
    return { slot: 'spx', rows, info: stamp(dl.replace(/^[^:]*:\s*/, '')), hint: rows.length && up * 2 > rows.length ? 'spxD' : 'spx' }
  }
  return null
}

// ---------- Trạng thái ----------
// Giao trực tiếp / chành xe (cột Trạng thái của Danh sách giao hàng)
export function statusDirect(r) {
  const ht = fold(r.ht)
  const ttt = fold(r.ttt)
  const tt = fold(r.tt)
  if (ht.includes('tu choi')) return 'tb'
  if (ttt.includes('khong thu duoc') && ht.includes('khong gap')) return 'tb'
  if (tt.includes('khong gap')) return 'tb'
  if (tt === 'da bao cao' || tt === 'hoan thanh') return 'da'
  if (tt.includes('moi tao')) return 'chua'
  return 'dang'
}
export function statusVtp(s) {
  const t = fold(s)
  if (!t) return ''
  if (/\bhuy\b/.test(t)) return 'huy' // chú ý: "chuyen" cũng chứa "huy"
  if (t.includes('giao thanh cong') || t.includes('phat thanh cong')) return 'da'
  if (t.includes('lay khong thanh cong') || t.startsWith('ton')) return 'dang' // chưa lấy được hàng (bản cũ: Chờ lấy)
  if (/cho phat lai|phat tiep|cho xu ly|that bai|khong thanh cong|\bhoan\b/.test(t)) return 'tb'
  return 'dang'
}
export function statusSpx(s) {
  const t = fold(s)
  if (!t) return ''
  if (/\bhuy\b/.test(t)) return 'huy'
  if (t.startsWith('da giao')) return 'da'
  if (/cho giao lai|khong thanh cong|tra hang/.test(t)) return 'tb'
  return 'dang'
}

// Nhóm vấn đề theo từ khoá của lý do
export function vanDeNhom(reason) {
  const t = fold(reason)
  if (!t) return VAN_DE[5]
  if (layHangLoi(t)) return VAN_DE[6]
  if (/tu choi|khong nhan|sai thong tin|sai pxk|sai hang|sai don|huy don|khong dat/.test(t)) return VAN_DE[0]
  if (/that lac|hu hong|\bvo\b|mop|\bhoan\b|tra hang/.test(t)) return VAN_DE[1]
  if (/hen|giao lai|phat lai|giao sau|doi ngay|chieu giao|mai giao|thoi gian/.test(t)) return VAN_DE[2]
  if (/lien he|lien lac|khong gap|thue bao|khong nghe|sai so|dia chi|dinh vi|khong tim|dong cua|vang nha/.test(t)) return VAN_DE[3]
  if (/tien|thanh toan|cod|chuyen khoan/.test(t)) return VAN_DE[4]
  return VAN_DE[5]
}

const NOISE_NOTE = /^\d+$|da chuyen logistics|in transit|tao qua phan tuyen|don logistics gop|tao bang qr/
function reasonDirect(r) {
  const ht = fold(r.ht)
  if (ht.includes('tu choi') || ht.includes('khong gap')) return r.ht
  if (r.gc && !NOISE_NOTE.test(fold(r.gc))) return r.gc
  if (r.fb) return r.fb
  if (fold(r.ttt).includes('khong thu duoc')) return r.ttt
  return r.tt || 'Không gặp'
}

// ---------- Nhân viên giao hàng ----------
// Danh sách dán (mỗi dòng: Tên · SĐT · Phương tiện, hoặc cách nhau bằng tab / dấu phẩy / "|")
export function parseStaffPaste(text) {
  const out = []
  for (const line of String(text || '').split('\n')) {
    const parts = line.split(/\t|·|\||;|,/).map(str).filter(Boolean)
    if (!parts.length) continue
    let ten = ''
    let sdt = ''
    let pt = 'xemay'
    for (const p of parts) {
      const f = fold(p)
      const withPhone = p.match(/^(.*?\D)\s*\(([\d\s.+]+)\)$/) // "Tên (SĐT)"
      if (/^o ?to$/.test(f)) pt = 'oto'
      else if (/^xe ?may$/.test(f)) pt = 'xemay'
      else if (withPhone && !ten) { ten = withPhone[1].trim(); sdt = sdt || withPhone[2].trim() }
      else if (digits(p).length >= 9 && digits(p).length === p.replace(/[\s.+]/g, '').length) sdt = p
      else if (!ten) ten = p
    }
    if (ten) out.push({ ten, sdt, pt })
  }
  return out
}
const ptOf = v => (fold(v).replace(/\s/g, '') === 'oto' ? 'oto' : fold(v).replace(/\s/g, '') === 'xemay' ? 'xemay' : '')

function rosterIndex(rosterSet) {
  const names = new Set()
  const phones = new Set()
  for (const line of rosterSet || []) {
    const m = String(line).match(/^(.*?)\s*\(([^)]*)\)\s*$/)
    names.add(fold(m ? m[1] : line))
    const p = phoneKey(m ? m[2] : '')
    if (p) phones.add(p)
  }
  return { names, phones }
}

// ---------- Dựng báo cáo ----------
// Số đơn trong 1 vận đơn VTP theo Mã đơn hàng: mỗi mã (cách nhau dấu phẩy / chấm phẩy) là 1 đơn; mã phiếu gộp "…CB"
// tra file Đơn hàng gộp cùng khách hàng (cbByPhieu: mã phiếu → số đơn thực tế), không có thì tạm tính 2 như bản cũ.
// Trả về { n, cbMiss } (cbMiss: số mã CB không tra được).
export function vtpWeight(maDon, cbByPhieu = null) {
  const parts = String(maDon || '').split(/[;,]/).map(x => x.trim()).filter(Boolean)
  if (!parts.length) return { n: 1, cbMiss: 0 }
  let n = 0
  let cbMiss = 0
  for (const x of parts) {
    if (!x.toUpperCase().includes('CB')) { n++; continue }
    const hit = cbByPhieu?.get(x.toUpperCase())
    if (hit) n += hit
    else { n += 2; cbMiss++ }
  }
  return { n, cbMiss }
}
// Đếm SỐ ĐƠN đúng cách bản cũ (tab "Gộp kênh": computeChannelSnapshot) — Danh sách giao hàng chỉ dùng để phân tích
// chi tiết giao trực tiếp (khu vực, nhân viên, hiệu suất), không quyết định số đơn:
//   Tổng kênh = giao trực tiếp + chành xe + VTP + SPX (tồn chưa giao theo KH, tồn chưa gửi chành nhập tay ghi riêng, không cộng)
// - Nguồn: từng dòng Bảng check kiện hàng (1 dòng = 1 đơn, KHÔNG gộp theo mã kiện), lọc kho HCM, tách theo Người tạo kiện
//   (adminIT = Đơn DTP, còn lại = Đơn C; 'online' = đơn website thuộc luồng Đơn SO nên không tính ở đây).
// - Phân loại bằng partnerType như bản cũ (Tân Thịnh = giao trực tiếp, chỉ Đơn C). Chành xe chỉ tính ở Đơn C, SPX chỉ ở Đơn DTP.
// - VTP: có file VTP của kho thì cộng mọi vận đơn trừ "Shop hủy lấy" (không lọc chi nhánh gửi, không bỏ trùng), mỗi vận đơn =
//   số dòng cùng mã vận đơn trong Bảng check của kênh, không khớp thì đếm theo Mã đơn hàng (CB = 2); không có file thì đếm dòng.
const VTP_CANCEL = ['Shop hủy lấy', 'Shop huỷ lấy']
// Loại khách hàng của ô nhập tay "chưa giao" (như bản cũ: UnifiedTrialChannelDetail KH_TYPES)
export const KH_CHUA_GIAO = { c: [['bv', 'Bệnh viện', 'BV'], ['nt', 'Nhà thuốc', 'NT'], ['onl', 'KH ONL / Khách lẻ', 'KH ONL']], dtp: [['nt', 'Nhà thuốc', 'NT'], ['pk', 'Phòng khám', 'PK'], ['onl', 'KH ONL / Khách lẻ', 'KH ONL']] }
const toDmy = iso => { const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}/${m[2]}/${m[1]}` : '' }
// Quy tắc chung: mọi bảng chỉ tính nhân sự kho HCM — Bốc / Đóng hàng thuộc Nhân sự kho HCM; đơn giao trực tiếp thì người giao
// phải thuộc Nhân viên giao hàng / NV hỗ trợ kho HCM (đã nhập ít nhất 1 danh sách; đơn chưa có người giao vẫn tính; đơn Tân Thịnh
// của Đơn C luôn là giao trực tiếp kho HCM nên luôn tính, không bị loại vì tên người giao); vận đơn VTP chỉ tính người gửi là chi nhánh HCM, vận đơn của kiện bị loại ở trên cũng loại.
// Đơn khác ngày: Tổng đơn của tuần tính theo NGÀY TẠO KIỆN (from–to) để mỗi đơn chỉ thuộc 1 tuần; Bảng check xuất rộng hơn
// (về trước 1–2 tuần) thì phần ngoài tuần chỉ dùng để tra (số hoá đơn của kiện / vận đơn), không cộng vào tổng.
// Tồn chưa giao cuối tuần (nhập tay theo loại khách hàng) và tồn chưa gửi chành ghi riêng, KHÔNG cộng vào tổng để tuần sau không bị đếm trùng.
export function countOldStyle({ files = {}, rosterSet = new Set(), manual = {}, staff = [], hoTro = [], from = '', to = '', dsKien = null }) {
  const rows = files.dtt?.rows || []
  if (!rows.length) return null
  const useRoster = rosterSet && rosterSet.size > 0
  const notes = { online: 0, other: 0, mismatch: 0, khongNguoiTao: 0, ngoaiDs: 0, vtpOther: 0, ngoaiTuanTao: 0 }
  const inWeek = r => { const d = String(r.tk || '').slice(0, 10); return !d || !from || !to || (d >= from && d <= to) }
  const nvNames = new Set([...staff, ...hoTro].map(x => fold(x.ten)).filter(Boolean))
  const boMvd = new Set() // mã vận đơn của kiện bị loại vì không phải kho HCM
  const ch = { c: [], dtp: [] }
  const chAll = { c: [], dtp: [] } // kể cả ngoài tuần: chỉ để tra số đơn của vận đơn VTP
  for (const r of rows) {
    if (useRoster) {
      const cls = khoOf(r, rosterSet)
      if (cls !== 'hcm' && r.mvd) boMvd.add(r.mvd.toUpperCase())
      if (cls === 'other') { notes.other++; continue }
      if (cls === 'mismatch') { notes.mismatch++; continue }
    }
    const tao = fold(r.tao)
    if (!tao) { notes.khongNguoiTao++; continue }
    if (tao === 'online') { notes.online++; continue }
    chAll[tao === 'adminit' ? 'dtp' : 'c'].push(r)
    if (!inWeek(r)) { notes.ngoaiTuanTao++; continue }
    ch[tao === 'adminit' ? 'dtp' : 'c'].push(r)
  }
  const cbByPhieu = new Map((files.cb?.rows || []).filter(c => c.phieu).map(c => [c.phieu.toUpperCase(), c.n]))
  const vtpFile = { c: files.vtpC, dtp: files.vtpD }
  const out = {}
  const chuaCoDsAll = { c: 0, dtp: 0 }
  for (const k of ['c', 'dtp']) {
    let tructiep = 0
    let chanhRows = 0
    let vtpRows = 0
    let spxRows = 0
    let chuaCoDs = 0 // dòng giao trực tiếp (tạo kiện trong tuần) mà kiện chưa có trong Danh sách giao hàng của tuần
    for (const r of ch[k]) {
      const t = partnerType({ 'Đối tác vận chuyển': r.dt, 'Người giao hàng': r.ng || '', 'Ngày tạo kiện': toDmy(r.tk) }, { tanThinh: k === 'c' })
      if (t === 'tructiep') {
        if (nvNames.size && r.ng && !ngParts(r.ng).some(n => nvNames.has(n)) && !isTanThinhDoiTac({ 'Đối tác vận chuyển': r.dt, 'Ngày tạo kiện': toDmy(r.tk) })) { notes.ngoaiDs++; continue }
        tructiep++
        if (dsKien && !dsKien.has(r.kien)) chuaCoDs++
      } else if (t === 'viettel') vtpRows++
      else if (t === 'spx') spxRows++
      else chanhRows++
    }
    let viettel = vtpRows
    if (vtpFile[k]?.rows?.length) {
      const lookup = new Map()
      for (const r of chAll[k]) { const code = String(r.mvd || '').toUpperCase(); if (code) lookup.set(code, (lookup.get(code) || 0) + 1) }
      viettel = 0
      for (const v of vtpFile[k].rows) {
        if (VTP_CANCEL.includes(v.tt)) continue
        if ((v.gui && !/hcm|ho chi minh/.test(fold(v.gui))) || boMvd.has(String(v.mvd || '').toUpperCase())) { notes.vtpOther++; continue }
        viettel += lookup.get(String(v.mvd || '').toUpperCase()) || vtpWeight(v.maDon, cbByPhieu).n
      }
    }
    // chưa giao theo loại khách hàng (nhập tay như bản cũ): Đơn C BV / NT / KH ONL, Đơn DTP NT / PK / KH ONL; số cũ 1 ô vẫn đọc được
    const khObj = manual[k === 'c' ? 'cKh' : 'dKh']
    const kh = Object.fromEntries((KH_CHUA_GIAO[k] || []).map(([t]) => [t, Math.max(0, Number(khObj?.[t]) || 0)]))
    const khSum = Object.values(kh).reduce((a, b) => a + b, 0)
    const chuaGiao = khObj ? khSum : Math.max(0, Number(manual[k === 'c' ? 'cChuaGiao' : 'dChuaGiao']) || 0)
    const chuaGui = k === 'c' ? Math.max(0, Number(manual.cChuaGui) || 0) : 0
    const chanh = k === 'c' ? chanhRows : 0
    const spx = k === 'dtp' ? spxRows : 0
    chuaCoDsAll[k] = chuaCoDs
    out[k] = { tructiep, chuaGiao, kh: khObj ? kh : null, chanh, chuaGui, viettel, spx, rows: ch[k].length, total: tructiep + chanh + viettel + spx }
  }
  notes.chuaCoDsgh = dsKien ? chuaCoDsAll.c + chuaCoDsAll.dtp : null
  return { ...out, total: out.c.total + out.dtp.total, notes, thieuThongTin: rows.some(r => !('ng' in r)) }
}
export function addDays(iso, n) {
  const d = new Date(`${iso}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
// File đếm thẳng (VTP Kho C / Kho DTP, Báo cáo đóng gói Đơn SO) phải xuất ĐÚNG tuần báo cáo. Trả về null khi khớp, hoặc
// { ky: kỳ ghi trên file VTP (nếu có), out: số dòng có ngày tạo ngoài tuần } để cảnh báo.
export function weekMismatch(file, wk) {
  const rows = file?.rows || []
  if (!rows.length || !wk?.from || !wk?.to) return null
  const out = rows.filter(r => r.ngay && (r.ngay < wk.from || r.ngay > wk.to)).length
  const ky = periodOf(file.info)
  if (ky && (ky.from !== wk.from || ky.to !== wk.to)) return { ky, out }
  return out ? { ky: null, out } : null
}
// "Từ ngày 28/11/2026 đến ngày 04/12/2026" → { from, to }
export function periodOf(info) {
  const m = String(info || '').match(/(\d{1,2}\/\d{1,2}\/\d{4}).*?(\d{1,2}\/\d{1,2}\/\d{4})/)
  return m ? { from: day(m[1]), to: day(m[2]) } : null
}
// kct = đơn không theo dõi trạng thái giao (chành xe): có trong tổng đơn, không tính vào tỉ lệ / đang / thất bại
const blank = () => ({ tong: 0, da: 0, dang: 0, chua: 0, tb: 0, kct: 0 })
const add = (o, st) => { o.tong++; o[st]++ }
export const cleanTinh = v => str(v).replace(/^(thành phố|tỉnh|tp\.?)\s+/i, '') || 'Không rõ'

// files: { dsgh, dtt, vtpC, vtpD, spx } (mỗi file: { rows }) · rosterSet: Set "Tên (SĐT)" Nhân sự kho HCM ·
// staff: [{ ten, sdt, pt: 'oto' | 'xemay' }] Nhân viên giao hàng.
// boWebSpx: bỏ đơn khách website giao qua SPX (đã tính ở luồng Đơn SO) · kenh: 'all' | 'c' | 'dtp' (Người tạo kiện adminIT = Đơn DTP, như bản cũ)
// staff: Nhân viên giao hàng · hoTro: Nhân viên hỗ trợ kho HCM. Có ít nhất 1 danh sách thì đơn giao trực tiếp chỉ tính khi người giao
// thuộc 1 trong 2 danh sách (hỗ trợ gộp dòng "NV hỗ trợ giao"); người ngoài cả 2 danh sách (văn phòng khác) loại hẳn.
export function buildBaoCaoTuanHcm({ files = {}, rosterSet = new Set(), staff = [], hoTro = [], range = null, boWebSpx = false, kenh = 'all', manual = {}, tuyenGan = {} }) {
  const ds = files.dsgh?.rows || []
  // mỗi mã kiện lấy dòng có thời gian nhận check muộn nhất (số đơn của kiện tính theo Bảng check, xem donCua)
  const byKien = new Map()
  for (const r of ds) {
    const cur = byKien.get(r.kien)
    if (!cur || (r.check || '') > (cur.check || '')) byKien.set(r.kien, r)
  }
  const dtt = new Map()
  // Thống kê theo ĐƠN: mỗi dòng Bảng check = 1 hoá đơn → số đơn của 1 kiện = số hoá đơn khác nhau cùng mã kiện
  const donCua = new Map()
  for (const r of files.dtt?.rows || []) {
    if (!dtt.has(r.kien)) dtt.set(r.kien, r)
    if (!donCua.has(r.kien)) donCua.set(r.kien, new Set())
    donCua.get(r.kien).add(r.hd || `#${donCua.get(r.kien).size}`)
  }
  const vtpC = new Map((files.vtpC?.rows || []).map(r => [r.mvd, r]))
  const vtpD = new Map((files.vtpD?.rows || []).map(r => [r.mvd, r]))
  // SPX: file cod_SPX (đơn website) + file SPX-U của Kho DTP (tuần nào có gửi mới tải) — tra trạng thái / lý do theo mã vận đơn
  const spx = new Map([...(files.spx?.rows || []), ...(files.spxD?.rows || [])].map(r => [r.mvd, r]))
  const useRoster = rosterSet && rosterSet.size > 0
  const roster = rosterIndex(rosterSet)

  const staffList = staff.map(s => ({ ...s, key: phoneKey(s.sdt), name: fold(s.ten) }))
  const hoTroList = hoTro.map(s => ({ ...s, key: phoneKey(s.sdt), name: fold(s.ten) }))
  const useLists = staffList.length > 0 || hoTroList.length > 0
  // khớp SĐT / ID trước, rồi đến tên; nhiều người giao thì lấy người đầu tiên có trong danh sách
  const findIn = (list, r) => {
    const keys = [phoneKey(r.sdt), phoneKey(String(r.id).replace(/_.*$/, ''))].filter(Boolean)
    const byKey = list.find(s => s.key && keys.includes(s.key))
    if (byKey) return byKey
    for (const n of ngParts(r.ng)) { const s = list.find(x => x.name && x.name === n); if (s) return s }
    return null
  }
  const ngoaiDs = new Map()
  const otoHoTro = { n: 0, people: new Set() } // đơn ô tô do NV hỗ trợ quét (đi cùng xe NV chính) — không tính
  const isKho = (r, st) => {
    const n = fold(st?.ten || r.ng)
    return roster.names.has(n) || [phoneKey(r.sdt), phoneKey(String(r.id).replace(/_.*$/, '')), phoneKey(st?.sdt)].some(p => p && roster.phones.has(p))
  }
  // Phương tiện hay dùng nhất của từng người giao trong file (dùng khi đơn trống phương tiện và người này chưa có trong danh sách)
  const ptCount = new Map()
  for (const r of byKien.values()) {
    const pt = ptOf(r.pt)
    if (!pt) continue
    const k = fold(r.ng)
    const c = ptCount.get(k) || { oto: 0, xemay: 0 }
    c[pt]++
    ptCount.set(k, c)
  }

  const notes = { tinhChanh: 0, other: 0, mismatch: [], notInDtt: 0, vtpMiss: 0, spxMiss: 0, huy: 0, ptStaff: 0, ptGuess: 0, rosterEmpty: !useRoster, dsghRows: ds.length, webSpx: 0, online: 0, kenh: { c: 0, dtp: 0 }, noDtt: !(files.dtt?.rows?.length), vtpOther: 0, vtpDsgh: 0, cbMiss: 0 }
  // Có file VTP: đơn VTP đếm thẳng từ 2 file (Kho C → Đơn C, Kho DTP → Đơn DTP), không đếm dòng VTP trong Danh sách giao hàng
  const vtpFromFiles = vtpC.size > 0 || vtpD.size > 0
  const orders = []
  // Kết quả giao tính theo NGÀY GIAO trong tuần báo cáo: Danh sách giao hàng xuất rộng (vd 22/11–13/12) thì kiện có Hạn chuyển
  // ngoài tuần (đã chọn tay, hoặc theo kỳ file VTP) không tính. Đơn tạo kiện tuần trước mà giao trong tuần này vẫn tính.
  const wk = range?.from && range?.to ? range : periodOf(files.vtpC?.info) || periodOf(files.vtpD?.info) || null
  notes.ngoaiTuanGiao = 0
  for (const r of byKien.values()) {
    if (wk && r.han && (r.han < wk.from || r.han > wk.to)) { notes.ngoaiTuanGiao++; continue }
    const d = dtt.get(r.kien)
    if (useRoster && d) {
      const cls = khoOf(d, rosterSet)
      if (cls === 'other') { notes.other++; continue }
      if (cls === 'mismatch') { notes.mismatch.push({ kien: r.kien, kh: r.kh, boc: d.boc, dong: d.dong }); continue }
    }
    // Người tạo kiện "online" = đơn website (Đơn SO): luồng Đơn truyền thống không tính, chỉ còn adminIT (Đơn DTP) và 0201… (Đơn C)
    // (kiện không có trong Bảng check kiện hàng thì nhận đơn website qua mã đơn hàng "ORD…")
    if (boWebSpx && (fold(d?.tao) === 'online' || (!d && /^ORD/i.test(r.maDon || '')))) { notes.online++; continue }
    const ng = fold(r.ng)
    if (vtpFromFiles && ng.includes('viettel')) { notes.vtpDsgh++; continue }
    // Tuyến anh gán tay cho đơn "Khác" (theo mã kiện): tên khu vực để hàng → tính vào tuyến đó; 'chanh' → tính vào Chành xe
    const ganRaw = tuyenGan[r.kien]
    const gan = ganRaw === 'chanh' || KHU_VUC_HCM.some(k => k.ten === ganRaw) ? ganRaw : ''
    const quanAuto = quanCuHcm(r)
    const quan = gan && gan !== 'chanh' ? { tuyen: gan, loai: 'hcm' } : quanAuto
    const o = { kien: r.kien, ngay: r.han, kh: r.kh, nn: r.nn, tinh: cleanTinh(r.tinh), thuHo: r.thuHo, by: '', ten: '', kho: false, quan, quanAuto, gan, noDtt: !d, tkNgay: d?.tk?.slice(0, 10) || '', ngGoc: r.ng, maDon: r.maDon || '', px: r.px || '', dc: r.dc || '', tinhGoc: r.tinh || '' }
    if (ng.includes('viettel')) {
      const hitC = vtpC.get(r.mvd)
      const hitD = hitC ? null : vtpD.get(r.mvd)
      const hit = hitC || hitD
      // không khớp file VTP: Người tạo kiện adminIT → Kho DTP (giống bản cũ), hoặc tên/ID có UPHARMA
      o.group = hitC ? 'vtpC' : hitD ? 'vtpD' : (/upharma/.test(fold(`${r.ng} ${r.id}`)) || fold(d?.tao) === 'adminit' ? 'vtpD' : 'vtpC')
      o.st = hit ? statusVtp(hit.tt) || 'dang' : 'dang'
      if (!hit) { notes.vtpMiss++; o.miss = true }
      o.ttGoc = hit?.tt || ''
      o.reason = hit ? (hit.lyDo || `${hit.tt} — VTP không ghi lý do`) : ''
      o.lyDoTrong = hit ? !hit.lyDo : false
      o.src = 'vtp'
    } else if (ng.includes('spx')) {
      const hit = spx.get(r.mvd)
      o.group = 'spx'
      o.st = hit ? statusSpx(hit.tt) || 'dang' : 'dang'
      if (!hit) { notes.spxMiss++; o.miss = true }
      o.ttGoc = hit?.tt || ''
      o.reason = hit ? (hit.lyDo || `${hit.tt} — SPX không ghi lý do`) : ''
      o.lyDoTrong = hit ? !hit.lyDo : false
      o.src = 'spx'
    } else {
      o.st = statusDirect(r)
      o.reason = reasonDirect(r)
      o.src = 'tt'
      const dtRaw = d?.dt || ''
      const isChanh = (!ptOf(r.pt) && /chanh|nha xe/.test(ng)) || (d && !/website/.test(fold(dtRaw)) && partnerType({ 'Đối tác vận chuyển': dtRaw, 'Người giao hàng': r.ng, 'Ngày tạo kiện': toDmy(d.tk) }, { tanThinh: fold(d.tao) !== 'adminit' }) === 'chanhxe' && dtRaw)
      if (isChanh) {
        o.group = 'chanh'
        o.src = 'chanh'
        o.chanh = /chanh|nha xe/.test(ng) || !dtRaw ? r.ng : dtRaw
        o.by = o.chanh
        // Chành xe (như bản cũ): không theo dõi trạng thái giao, chỉ đếm Đã gửi chành (Đã báo cáo / Hoàn thành) + Chưa gửi chành
        o.gui = o.st === 'da'
        o.st = 'kct'
      } else {
        const st = findIn(staffList, r)
        const ht = st ? null : findIn(hoTroList, r)
        if (useLists && !st && !ht) {
          // người giao không thuộc kho HCM (văn phòng khác): loại hẳn đơn
          const k = fold(r.ng)
          const x = ngoaiDs.get(k) || { ten: r.ng, sdt: r.sdt || '', n: 0, oto: 0, xemay: 0 }
          const w = donCua.get(r.kien)?.size || 1
          x.n += w
          if (ptOf(r.pt)) x[ptOf(r.pt)] += w
          ngoaiDs.set(k, x)
          continue
        }
        const ref = st || ht
        let pt = ptOf(r.pt)
        if (!pt && ref?.pt) { pt = ref.pt; notes.ptStaff++ }
        if (!pt) {
          const c = ptCount.get(ng)
          pt = c && c.oto > c.xemay ? 'oto' : 'xemay'
          notes.ptGuess++
        }
        // Ô tô chỉ tính cho NV giao hàng ô tô chính (danh sách Nhân viên giao hàng). NV hỗ trợ đi cùng xe quét kiện, hay quên
        // báo hoàn thành → để "đang giao" làm sai tỉ lệ, nên đơn ô tô của NV hỗ trợ không tính vào thống kê giao trực tiếp.
        // (không dựa vào phương tiện ghi trong danh sách — danh sách có thể để mặc định xe máy; xét theo phương tiện trên file)
        if (ht && pt === 'oto' && staffList.length > 0) {
          otoHoTro.n += d ? donCua.get(r.kien)?.size || 1 : 1
          otoHoTro.people.add(ht.ten)
          continue
        }
        // giữ trạng thái / người giao gốc để dòng "Khác" vẫn hiện đúng khi đơn đã được gán sang tuyến khác hoặc Chành xe
        o.dtOrigin = true
        o.stGoc = o.st
        o.byGoc = `${pt === 'oto' ? 'Ô tô' : 'Xe máy'} · ${ref?.ten || r.ng}`
        if (gan === 'chanh' || (!gan && o.quan.loai === 'khac')) {
          // Anh gán Chành xe, hoặc địa chỉ nhận hàng ngoài TP.HCM: ô tô / xe máy chỉ chở ra chành xe, không phải giao trực tiếp → tính vào Chành xe
          o.group = 'chanh'
          o.src = 'chanh'
          o.chanh = gan ? 'Gửi chành (anh gán)' : 'Gửi chành (tỉnh ngoài HCM)'
          o.by = o.chanh
          o.gui = o.st === 'da'
          o.st = 'kct'
          if (!gan) notes.tinhChanh++
        } else {
          o.group = pt
          o.ten = ref?.ten || r.ng
          o.sdt = ref?.sdt || r.sdt
          // Có danh sách: người trong danh sách hỗ trợ gộp dòng "NV hỗ trợ giao"; chưa có danh sách nào: gộp nhân sự kho HCM như trước
          o.khoHcm = isKho(r, ref)
          o.kho = useLists ? Boolean(ht) : o.khoHcm
          o.by = `${pt === 'oto' ? 'Ô tô' : 'Xe máy'} · ${o.ten}`
        }
      }
    }
    o.web = fold(r.kh).includes('khach hang website')
    if (boWebSpx && o.web && o.group === 'spx') { notes.webSpx++; continue }
    if (o.st === 'huy') { notes.huy++; continue }
    // chành xe luôn tính vào Đơn C (Đơn DTP gần như không gửi chành)
    o.kenh = o.group === 'chanh' ? 'c' : fold(d?.tao) === 'adminit' || (!d?.tao && o.group === 'vtpD') ? 'dtp' : 'c'
    // số đơn của kiện = số hoá đơn trong Bảng check; kiện không tra được tạm tính 1 đơn (notInDtt)
    o.n = d ? donCua.get(r.kien)?.size || 1 : 1
    notes.kenh[o.kenh] += o.n
    if (kenh !== 'all' && o.kenh !== kenh) continue
    for (let i = 0; i < o.n; i++) orders.push(i ? { ...o, kien: `${o.kien}#${i}`, dup: true, thuHo: 0 } : o)
  }
  // Kiện được tính mà không tra được trong Bảng check (chỉ đếm kiện còn lại sau mọi bước lọc: đơn website ORD…, văn phòng
  // khác, NV hỗ trợ ô tô… đã bỏ thì không tính) — kèm danh sách để anh kiểm tra từng kiện.
  const missDtt = orders.filter(o => o.noDtt && !o.dup)
  notes.notInDtt = missDtt.length
  notes.notInDttList = missDtt.map(o => ({ kien: o.kien, ngay: o.ngay, kh: o.kh, by: o.by || o.ngGoc || '', tinh: o.tinh, maDon: o.maDon }))

  // Đơn ViettelPost từ 2 file VTP (logic đếm như bản cũ): bỏ "Shop hủy lấy"; mỗi vận đơn = số kiện khớp trong Bảng check
  // kiện hàng (cột Mã vận đơn), không khớp thì đếm theo Mã đơn hàng (mỗi mã 1 đơn, mã CB = 2), mặc định 1.
  // Chỉ lấy vận đơn người gửi là chi nhánh HCM (loại văn phòng khác); khớp Bảng check thì lọc thêm Bốc / Đóng hàng.
  if (vtpFromFiles) {
    const dttMvd = new Map()
    for (const r of files.dtt?.rows || []) {
      if (!r.mvd) continue
      const k = r.mvd.toUpperCase()
      if (!dttMvd.has(k)) dttMvd.set(k, { don: new Set(), row: r })
      dttMvd.get(k).don.add(r.hd || `${r.kien}#${dttMvd.get(k).don.size}`) // mỗi hoá đơn = 1 đơn (như bản cũ: mỗi dòng nội bộ = 1 đơn)
    }
    // File Đơn hàng gộp cùng khách hàng (CB): số đơn thực tế theo mã vận đơn / mã phiếu
    const cbByMvd = new Map()
    const cbByPhieu = new Map()
    for (const c of files.cb?.rows || []) {
      if (c.mvd) cbByMvd.set(c.mvd.toUpperCase(), c.n)
      if (c.phieu) cbByPhieu.set(c.phieu.toUpperCase(), c.n)
    }
    for (const [file, group] of [[files.vtpC, 'vtpC'], [files.vtpD, 'vtpD']]) {
      const seen = new Set()
      for (const v of file?.rows || []) {
        const code = v.mvd.toUpperCase()
        if (seen.has(code)) continue
        seen.add(code)
        if (!/hcm|ho chi minh/.test(fold(v.gui))) { notes.vtpOther++; continue }
        const m = dttMvd.get(code)
        if (useRoster && m) {
          const cls = khoOf(m.row, rosterSet)
          if (cls === 'other') { notes.other++; continue }
          if (cls === 'mismatch') { notes.mismatch.push({ kien: m.row.kien, kh: m.row.kh || v.nn, boc: m.row.boc, dong: m.row.dong }); continue }
        }
        if (boWebSpx && (/^ORD/i.test(v.maDon || '') || fold(m?.row.tao) === 'online')) { notes.online++; continue }
        const st = statusVtp(v.tt) || 'dang'
        if (st === 'huy') { notes.huy++; continue }
        const o = {
          kien: `VTP-${v.mvd}`, mvd: v.mvd, ngay: v.ngay || '', kh: m?.row.kh || v.nn || '', nn: v.nn || '', tinh: cleanTinh(v.tinh), thuHo: 0, by: '', ten: '', kho: false,
          group, st, ttGoc: v.tt, reason: v.lyDo || `${v.tt} — VTP không ghi lý do`, lyDoTrong: !v.lyDo, src: 'vtp', web: false, kenh: group === 'vtpD' ? 'dtp' : 'c', maDon: v.maDon || '',
        }
        // số đơn: file CB theo mã vận đơn → Bảng check kiện hàng (số hoá đơn cùng mã vận đơn) → Mã đơn hàng của VTP
        let w = cbByMvd.get(code) || (m ? m.don.size : 0)
        if (!w) {
          const vw = vtpWeight(v.maDon, cbByPhieu)
          w = vw.n
          notes.cbMiss += vw.cbMiss
        }
        o.n = w
        for (let i = 0; i < w; i++) {
          const x = i ? { ...o, kien: `${o.kien}#${i}`, dup: true } : o
          notes.kenh[x.kenh]++
          if (kenh === 'all' || x.kenh === kenh) orders.push(x)
        }
      }
    }
  }

  // Tổng quan
  const all = { ...blank(), thuHo: 0, tbTT: 0, tbDT: 0, dangTT: 0, dangDT: 0 }
  const groups = Object.fromEntries(GROUPS.map(g => [g.key, { ...g, ...blank(), ten: new Set(), tinh: new Map(), chanh: new Set(), web: 0, miss: 0, gui: 0 }]))
  const dayMap = new Map()
  for (const o of orders) {
    add(all, o.st)
    const g = groups[o.group]
    add(g, o.st)
    g.tinh.set(o.tinh, (g.tinh.get(o.tinh) || 0) + 1)
    if (o.miss) g.miss++
    if (o.ten) g.ten.add(fold(o.ten))
    if (o.chanh) g.chanh.add(fold(o.chanh))
    if (o.gui) g.gui++
    if (o.web) g.web++
    if (o.st === 'tb') (g.kind === 'tt' ? all.tbTT++ : all.tbDT++)
    if (o.st === 'dang') (g.kind === 'tt' ? all.dangTT++ : all.dangDT++)
    if (o.st === 'da' && (o.group === 'oto' || o.group === 'xemay')) all.thuHo += o.thuHo
    if (o.ngay) {
      const dd = dayMap.get(o.ngay) || { ngay: o.ngay, oto: 0, xemay: 0, dt: 0, dang: 0 }
      if (o.group === 'oto' || o.group === 'xemay') dd[o.group]++
      else dd.dt++
      if (o.st === 'dang') dd.dang++
      dayMap.set(o.ngay, dd)
    }
  }
  all.tiLe = all.tong - all.kct ? all.da / (all.tong - all.kct) : 0
  const groupList = GROUPS.map(x => {
    const g = groups[x.key]
    return { ...g, tiLe: g.tong - g.kct ? g.da / (g.tong - g.kct) : 0, ten: g.ten.size, tinh: [...g.tinh.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t), chanh: g.chanh.size }
  })

  // Tuyến giao trực tiếp (Ô tô / Xe máy): khu vực để hàng của kho (gộp nhiều quận) hoặc quận / huyện TP.HCM cũ chưa có khu vực (TP Thủ Đức 1 tuyến, Bình Dương cũ 1 tuyến);
  // không thống kê chành, đối tác, tỉnh. Tuyến dưới MIN_TUYEN đơn gộp 1 dòng; Tỉnh khác / Chưa rõ quận gộp 1 dòng "Khác" cuối bảng, không xếp hạng.
  const qMap = new Map()
  for (const o of orders) {
    if (o.group !== 'oto' && o.group !== 'xemay') continue
    const q = o.quan || { tuyen: 'Chưa rõ quận', loai: 'chuaRo' }
    const ten = khuVucCuaQuan(q.tuyen) || q.tuyen // quận nằm trong khu vực để hàng thì gộp theo khu vực
    const t = qMap.get(ten) || { tuyen: ten, loai: q.loai, tong: 0, oto: 0, xemay: 0, da: 0, dang: 0, tb: 0 }
    t.tong++
    t[o.group]++
    if (o.st === 'da') t.da++
    else if (o.st === 'tb') t.tb++
    else t.dang++
    qMap.set(ten, t)
  }
  const QF = ['tong', 'oto', 'xemay', 'da', 'dang', 'tb']
  const withRate = t => ({ ...t, tiLe: t.tong ? t.da / t.tong : null })
  const qAll = [...qMap.values()].sort((a, b) => b.tong - a.tong)
  const inTuyen = qAll.filter(t => t.loai === 'hcm' || t.loai === 'bd')
  const big = inTuyen.filter(t => t.tong >= MIN_TUYEN)
  const small = inTuyen.filter(t => t.tong < MIN_TUYEN)
  const tuyen = big.map(withRate)
  if (small.length) {
    const k = { tuyen: `Tuyến khác (${small.length} tuyến)`, khac: small.map(t => t.tuyen), loai: 'gop', ...Object.fromEntries(QF.map(f => [f, 0])) }
    for (const t of small) for (const f of QF) k[f] += t[f]
    tuyen.push(withRate(k))
  }
  // Đơn ô tô / xe máy chưa xác định được quận → liệt kê từng kiện để anh kiểm tra địa chỉ và gán tuyến (gán xong đơn vẫn nằm trong danh sách để sửa lại)
  const dsKhac = orders.filter(o => o.dtOrigin && !o.dup && o.quanAuto.loai === 'chuaRo')
    .map(o => ({ kien: o.kien, n: o.n || 1, ngay: o.ngay, kh: o.kh, by: o.byGoc, st: o.stGoc, loai: o.quanAuto.tuyen, tinh: o.tinhGoc, px: o.px, dc: o.dc, gan: o.gan || '' }))
  // Chưa rõ quận + Tỉnh khác gộp 1 dòng "Khác" (xám, cuối bảng, không xếp hạng); dòng phụ ghi nguồn gộp. Còn dòng này (kể cả 0 đơn) khi có đơn để gán.
  const ngoaiTuyen = qAll.filter(x => x.loai === 'khac' || x.loai === 'chuaRo')
  if (ngoaiTuyen.length || dsKhac.length) {
    const k = { tuyen: 'Khác', khac: ngoaiTuyen.map(t => t.tuyen), loai: 'khac', ...Object.fromEntries(QF.map(f => [f, 0])) }
    for (const t of ngoaiTuyen) for (const f of QF) k[f] += t[f]
    tuyen.push({ ...withRate(k), ngoai: true, ds: dsKhac.sort((a, b) => a.loai.localeCompare(b.loai) || (a.ngay || '').localeCompare(b.ngay || '')) })
  }
  const ranked = tuyen.filter(t => !t.khac && !t.ngoai && t.tiLe != null)
  const best = ranked.length > 1 ? ranked.reduce((a, b) => (b.tiLe > a.tiLe || (b.tiLe === a.tiLe && b.tong > a.tong) ? b : a)) : null
  const worst = ranked.length > 1 ? ranked.reduce((a, b) => (b.tiLe < a.tiLe || (b.tiLe === a.tiLe && b.tong > a.tong) ? b : a)) : null
  notes.taiLaiDsgh = ds.length > 0 && !('px' in ds[0]) // file lưu trước khi có cột Xã/Phường → chưa chia được tuyến theo quận

  // Tuần báo cáo: anh chọn tay, không chọn thì lấy theo kỳ của file VTP ("Từ ngày … đến ngày …"), không có thì 7 ngày tới hạn chuyển cuối
  const allDays = [...dayMap.values()].sort((a, b) => a.ngay.localeCompare(b.ngay))
  const auto = periodOf(files.vtpC?.info) || periodOf(files.vtpD?.info) || (allDays.length ? { from: addDays(allDays[allDays.length - 1].ngay, -6), to: allDays[allDays.length - 1].ngay } : { from: '', to: '' })
  const from = range?.from || auto.from
  const to = range?.to || auto.to
  const byDay = []
  for (let dd = from; dd && to && dd <= to && byDay.length < 31; dd = addDays(dd, 1)) byDay.push(dayMap.get(dd) || { ngay: dd, oto: 0, xemay: 0, dt: 0, dang: 0 })
  notes.ngoaiTuan = allDays.filter(x => x.ngay < from || x.ngay > to).reduce((n, x) => n + x.oto + x.xemay + x.dt, 0)
  // Thẻ Ô tô / Xe máy tính theo ngày GIAO (Hạn chuyển trong tuần), bảng Số đơn theo ngày TẠO KIỆN: đơn tạo kiện ngoài tuần mà giao trong tuần chỉ có ở thẻ
  notes.taoNgoaiTuan = from && to ? orders.filter(o => (o.group === 'oto' || o.group === 'xemay') && o.tkNgay && (o.tkNgay < from || o.tkNgay > to)).length : 0
  const days = byDay.map(d => d.ngay)
  const lastDay = days[days.length - 1] || ''
  const checks = ds.map(r => r.check).filter(Boolean).sort()
  const capNhat = (checks[checks.length - 1] || '').slice(0, 10) || lastDay

  // Chi tiết nhân viên giao trực tiếp (Ô tô / Xe máy)
  const nv = {}
  for (const key of ['oto', 'xemay']) {
    const m = new Map()
    const kho = { ten: '', kho: true, people: new Map(), ...blank() }
    for (const o of orders.filter(x => x.group === key)) {
      if (o.kho) { add(kho, o.st); kho.people.set(fold(o.ten), o.ten); continue }
      const k = fold(o.ten)
      const x = m.get(k) || { ten: o.ten, ...blank() }
      add(x, o.st)
      m.set(k, x)
    }
    for (const s of staffList) {
      if (s.pt !== key || !s.name || m.has(s.name)) continue
      if ([...m.values()].some(x => fold(x.ten) === s.name)) continue
      m.set(s.name, { ten: s.ten, ...blank() })
    }
    const rows = [...m.values()].map(x => ({ ...x, tiLe: x.tong ? x.da / x.tong : null })).sort((a, b) => b.tong - a.tong)
    if (kho.tong) rows.push({ ...kho, ten: `NV hỗ trợ giao (${kho.people.size} người)`, n: kho.people.size, people: [...kho.people.values()].sort((a, b) => a.localeCompare(b, 'vi')), tiLe: kho.da / kho.tong })
    // ★ 1 người tỉ lệ cao nhất, ↓ 1 người thấp nhất (xét người có từ 5 đơn; bằng tỉ lệ thì nhiều đơn hơn xếp trên)
    let rated = rows.filter(x => !x.kho && x.tong >= 5)
    if (rated.length < 2) rated = rows.filter(x => !x.kho && x.tong > 0)
    const order = [...rated].sort((a, b) => b.tiLe - a.tiLe || b.tong - a.tong)
    const best = order.length > 1 && order[0].tiLe > order[order.length - 1].tiLe ? order[0] : null
    const worst = best ? [...rated].sort((a, b) => a.tiLe - b.tiLe || b.tong - a.tong)[0] : null
    nv[key] = rows.map(x => ({ ...x, best: x === best, worst: x === worst }))
  }

  // Vấn đề phát sinh: mọi đơn thất bại (trực tiếp + VTP + SPX), gom nhóm theo từ khoá; khách website gộp 1 dòng / nhóm
  const vdMap = new Map()
  for (const o of orders.filter(x => x.st === 'tb' && !x.dup)) {
    const nhom = layHangLoi(o.ttGoc) ? VAN_DE[6] : o.lyDoTrong ? VAN_DE[5] : vanDeNhom(o.reason)
    const g = vdMap.get(nhom) || { nhom, rows: [], web: [] }
    const by = o.src === 'vtp' ? groups[o.group].label : o.src === 'spx' ? 'SPX' : o.by
    const row = { kien: o.kien, mvd: o.mvd, ngay: o.ngay, kh: o.kh, nn: o.nn, vanDe: o.reason, src: o.src, by, tinh: o.tinh, ttGoc: o.ttGoc || '', kenh: o.kenh, n: o.n || 1, maDon: o.src === 'vtp' ? o.maDon || '' : '' } // Mã đơn hàng: chỉ vận đơn VTP
    ;(o.web ? g.web : g.rows).push(row)
    vdMap.set(nhom, g)
  }
  const vanDe = VAN_DE_SHOW.filter(n => vdMap.has(n)).map(n => {
    const g = vdMap.get(n)
    g.rows.sort((a, b) => (a.ngay || '').localeCompare(b.ngay || '') || a.kh.localeCompare(b.kh, 'vi'))
    const cnt = new Map()
    for (const w of g.web) cnt.set(w.vanDe, (cnt.get(w.vanDe) || 0) + 1)
    const webVanDe = [...cnt.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k).slice(0, 2).join(' · ')
    const webSrc = [...new Set(g.web.map(w => w.src))]
    return { ...g, tong: [...g.rows, ...g.web].reduce((t, x) => t + (x.n || 1), 0), kh: new Set(g.rows.map(r => fold(r.kh))).size, webVanDe, webSrc }
  })

  // Người giao trực tiếp có trong file nhưng chưa có trong danh sách nhân viên giao hàng (không tính nhân sự kho)
  const known = new Set(staffList.map(s => s.name))
  const sug = new Map()
  for (const o of orders) {
    if (!(o.group === 'oto' || o.group === 'xemay') || o.khoHcm) continue
    const k = fold(o.ten)
    if (!k || known.has(k) || staffList.some(s => s.key && s.key === phoneKey(o.sdt))) continue
    const c = ptCount.get(k)
    sug.set(k, { ten: o.ten, sdt: o.sdt || '', pt: c && c.oto > c.xemay ? 'oto' : 'xemay' })
  }

  return {
    all, groups: groupList, tuyen, best, worst, byDay, days, from, to, lastDay, capNhat,
    dem: countOldStyle({ files, rosterSet, manual, staff, hoTro, from, to, dsKien: ds.length ? new Set([...byKien.values()].filter(r => !(wk && r.han && (r.han < wk.from || r.han > wk.to))).map(r => r.kien)) : null }), // số đơn theo cách bản cũ (Tổng đơn, Đơn C / Đơn DTP, theo nhóm giao)
    dangLast: byDay.find(d => d.ngay === lastDay)?.dang || 0,
    nv, vanDe, notes: { ...notes, ngoaiDs: [...ngoaiDs.values()].sort((a, b) => b.n - a.n), otoHoTro: { n: otoHoTro.n, people: [...otoHoTro.people].sort((a, b) => a.localeCompare(b, 'vi')) } },
    // gợi ý thêm vào danh sách: có danh sách thì là người bị loại (ngoài danh sách), chưa có thì là người giao trong file
    suggestStaff: useLists ? [...ngoaiDs.values()].map(x => ({ ten: x.ten, sdt: x.sdt, pt: x.oto > x.xemay ? 'oto' : 'xemay' })).sort((a, b) => a.ten.localeCompare(b.ten, 'vi'))
      : [...sug.values()].sort((a, b) => a.ten.localeCompare(b.ten, 'vi')),
  }
}

// ---------- Luồng Đơn SO ----------
// Đơn đạt — đơn website giao qua SPX, theo đúng quy tắc đối soát 4 mốc của bản cũ (reconcileNgoaiSan + lateDeliveryAnalysis):
//   Mốc 1 Ngày tạo · Mốc 2 TG Đóng hàng (file Đơn SO) · Mốc 3 SPX lấy hàng · Mốc 4 SPX giao thành công (file cod_SPX)
//   A) Đóng kiện mốc 1→2 đạt ≤ 24h · B) SPX lấy hàng mốc 2→3 nhóm ≤24/48/72h · C) Giao mốc 1→4 trong hạn vùng = Đơn đạt
//   (Nội tỉnh 48h, Nội miền 72h, Liên miền 96h theo tỉnh gửi / tỉnh nhận; chưa xác định được vùng thì hạn 48h).
//   Tỉ lệ đơn đạt tính trên đơn đã giao thành công (đạt + trễ) như bản cũ; chưa giao quá hạn và hoàn hàng ghi riêng.
//   Trễ do: đóng kiện > 24h → kho đóng kiện; đóng kiện → SPX lấy > 8h → SPX lấy hàng trễ; còn lại → SPX vận chuyển.
const toTime = v => (v ? new Date(v.replace(' ', 'T')).getTime() : NaN)
const hoursBetween = (a, b) => { const x = toTime(a); const y = typeof b === 'number' ? b : toTime(b); return Number.isFinite(x) && Number.isFinite(y) ? (y - x) / 3600000 : null }
export function donDat(orders, now = new Date()) {
  const nowMs = now.getTime()
  const A = { dat: 0, tre: 0, cho: 0, quaHan: 0 }
  const B = { h24: 0, h48: 0, h72: 0, qua72: 0, chuaLay: 0, khongDong: 0 }
  const zones = Object.fromEntries([...Object.keys(ZONES), 'khac'].map(k => [k, { dat: 0, tre: 0, quaHan: 0 }]))
  const C = { dat: 0, tre: 0, quaHan: 0, dangHan: 0, hoan: 0, thieuMoc: 0 }
  const list = []
  for (const o of orders) {
    if (!Number.isFinite(toTime(o.m1))) { C.thieuMoc++; continue }
    const a = o.m2 ? hoursBetween(o.m1, o.m2) : null
    if (a != null) a <= 24 ? A.dat++ : A.tre++
    else hoursBetween(o.m1, nowMs) <= 24 ? A.cho++ : A.quaHan++
    const b = o.m2 && o.m3 ? hoursBetween(o.m2, o.m3) : null
    if (!o.m2) B.khongDong++
    else if (b == null) B.chuaLay++
    else if (b <= 24) B.h24++
    else if (b <= 48) B.h48++
    else if (b <= 72) B.h72++
    else B.qua72++
    if (o.hoan) { C.hoan++; continue }
    const zone = deliveryZone(o.tinhGui, o.tinhNhan) || 'khac'
    const sla = ZONES[zone]?.sla || 48
    const c = o.m4 ? hoursBetween(o.m1, o.m4) : hoursBetween(o.m1, nowMs)
    let tre = false
    if (o.m4) {
      if (c <= sla) { C.dat++; zones[zone].dat++ } else { C.tre++; zones[zone].tre++; tre = true }
    } else if (c <= sla) C.dangHan++
    else { C.quaHan++; zones[zone].quaHan++; tre = true }
    if (tre) {
      const stage = a != null && a > 24 ? 'kho' : b != null && b > 8 ? 'bg' : 'spx'
      list.push({ kien: o.kien, mvd: o.mvd, tao: o.m1, dong: o.m2 || '', lay: o.m3 || '', tinh: o.tinh, zone, sla, a, b, c, over: c - sla, stage, giao: Boolean(o.m4) })
    }
  }
  list.sort((x, y) => y.over - x.over)
  // như bản cũ: tỉ lệ đúng hạn tính trên đơn đã giao thành công (đúng hạn + trễ); chưa giao quá hạn ghi riêng
  const den = C.dat + C.tre
  return { A, B, C, zones, tiLe: den ? C.dat / den : null, denHan: den, list, stages: { kho: list.filter(x => x.stage === 'kho').length, bg: list.filter(x => x.stage === 'bg').length, spx: list.filter(x => x.stage === 'spx').length } }
}

// files.so: "Báo cáo đóng gói" (Đơn vị vận chuyển: Đơn TMĐT / Đơn Website CPC1HN Shop, giống tab cũ) · files.spx: cod_SPX.
// Sàn TMĐT chỉ đếm theo shop (Mã khách hàng); đơn website lấy trạng thái, lý do, tỉnh từ cod_SPX (ghép Mã vận đơn).
// Đơn website giao qua SPX (file cod_SPX), VTP (file VTP Kho C / Kho DTP) hoặc giao trực tiếp (Danh sách giao hàng, áp danh sách
// Nhân viên giao hàng / NV hỗ trợ kho HCM như luồng Đơn truyền thống: người ngoài 2 danh sách loại hẳn).
// ganShop: { [mã kiện]: mã shop } — anh tự chọn shop cho đơn TMĐT không rõ mã khách (Shop khác); đơn đã chọn tính vào shop đó.
export function buildBaoCaoSo({ files = {}, rosterSet = new Set(), range = null, staff = [], hoTro = [], now = new Date(), ganShop = {} }) {
  const useRoster = rosterSet && rosterSet.size > 0
  const spx = new Map((files.spx?.rows || []).map(r => [r.mvd, r]))
  const vtp = new Map([...(files.vtpC?.rows || []), ...(files.vtpD?.rows || [])].map(r => [r.mvd, r]))
  const dsKien = new Map()
  const dsMvd = new Map()
  for (const r of files.dsgh?.rows || []) {
    const cur = dsKien.get(r.kien)
    if (!cur || (r.check || '') > (cur.check || '')) dsKien.set(r.kien, r)
  }
  for (const r of dsKien.values()) if (r.mvd) dsMvd.set(r.mvd, r)
  const lists = [...staff.map(x => ({ ...x, ht: false })), ...hoTro.map(x => ({ ...x, ht: true }))].map(x => ({ ...x, key: phoneKey(x.sdt), name: fold(x.ten) }))
  const findNv = r => {
    const keys = [phoneKey(r.sdt), phoneKey(String(r.id).replace(/_.*$/, ''))].filter(Boolean)
    const byKey = lists.find(x => x.key && keys.includes(x.key))
    if (byKey) return byKey
    for (const n of ngParts(r.ng)) { const x = lists.find(y => y.name && y.name === n); if (x) return x }
    return null
  }
  const ngoaiDs = new Map()
  const byKien = new Map()
  for (const r of files.so?.rows || []) if (!byKien.has(r.kien)) byKien.set(r.kien, r)
  const notes = { other: 0, mismatch: [], khac: 0, spxMiss: 0, huy: 0, rosterEmpty: !useRoster, ngoaiTuan: 0 }
  const qua = { spx: 0, vtp: 0, tt: 0 }
  const shopMap = new Map(TMDT_SHOPS.map(x => [x.code, { ...x, tong: 0 }]))
  const shopKhac = { code: '', label: 'Shop khác', tong: 0, ma: {}, ds: [] }
  const shopKhacDs = [] // mọi đơn TMĐT không thuộc mã 4 shop (kể cả đã chọn shop) — để chọn / đổi shop // ma: mã khách hàng ngoài 4 shop → { n, kh } để anh biết là shop nào
  const web = []
  let tmdt = 0
  for (const r of byKien.values()) {
    if (useRoster) {
      const cls = khoOf(r, rosterSet)
      if (cls === 'other') { notes.other++; continue }
      if (cls === 'mismatch') { notes.mismatch.push({ kien: r.kien, kh: r.kh, boc: r.boc, dong: r.dong }); continue }
    }
    const dv = fold(r.dt)
    if (dv.includes('tmdt')) {
      tmdt++
      const sh = shopMap.get(str(r.maKh))
      const gan = !sh && ganShop[r.kien] && shopMap.get(ganShop[r.kien])
      if (!sh) shopKhacDs.push({ kien: r.kien, mvd: r.mvd || '', maKh: str(r.maKh), kh: str(r.kh), ngay: r.ngay || '', gan: gan ? gan.code : '' })
      if (sh) sh.tong++
      else if (gan) gan.tong++
      else {
        shopKhac.tong++
        const m = shopKhac.ma[str(r.maKh) || '(trống)'] ||= { n: 0, kh: str(r.kh) }
        m.n++
        shopKhac.ds.push({ kien: r.kien, mvd: r.mvd || '', maKh: str(r.maKh), kh: str(r.kh), ngay: r.ngay || '' })
      }
      continue
    }
    if (!dv.includes('website')) { notes.khac++; continue }
    const ds = dsKien.get(r.kien) || dsMvd.get(r.mvd) || null
    const ng = fold(ds?.ng)
    const hS = spx.get(r.mvd)
    const hV = hS ? null : vtp.get(r.mvd)
    const o = { kien: r.kien, mvd: r.mvd || ds?.mvd || '', ngay: r.ngay || ds?.han || hS?.ngay || '', kh: 'Khách hàng website', nn: hS?.nn || ds?.nn || hV?.nn || r.kh, tinh: cleanTinh(hS?.tinh || ds?.tinh || hV?.tinh) }
    if (hS || ng.includes('spx') || (!ds && !hV && /^spx/i.test(r.mvd))) {
      Object.assign(o, { src: 'spx', by: 'SPX', st: hS ? statusSpx(hS.tt) || 'dang' : 'dang', ttGoc: hS?.tt || '', reason: hS ? (hS.lyDo || `${hS.tt} — SPX không ghi lý do`) : '', lyDoTrong: hS ? !hS.lyDo : false, miss: !hS,
        m1: r.taoLuc, m2: r.tgDong, m3: hS?.lay || '', m4: hS && fold(hS.tt).startsWith('da giao') ? hS.giao : '', hoan: hS ? /tra hang/.test(fold(hS.tt)) : false, tinhGui: hS?.tinhGui || '', tinhNhan: hS?.tinh || '' })
    } else if (hV || ng.includes('viettel') || !ds) {
      Object.assign(o, { src: 'vtp', by: 'ViettelPost', st: hV ? statusVtp(hV.tt) || 'dang' : 'dang', ttGoc: hV?.tt || '', reason: hV ? (hV.lyDo || `${hV.tt} — VTP không ghi lý do`) : '', lyDoTrong: hV ? !hV.lyDo : false, miss: !hV })
    } else {
      // giao trực tiếp: chỉ tính khi người giao thuộc danh sách kho HCM (nếu đã nhập danh sách)
      const nv = findNv(ds)
      if (lists.length && !nv) {
        const x = ngoaiDs.get(ng) || { ten: ds.ng, n: 0 }
        x.n++
        ngoaiDs.set(ng, x)
        continue
      }
      const pt = ptOf(ds.pt) || nv?.pt || 'xemay'
      Object.assign(o, { src: 'tt', by: `${pt === 'oto' ? 'Ô tô' : 'Xe máy'} · ${nv?.ten || ds.ng}`, st: statusDirect(ds), ttGoc: '', reason: reasonDirect(ds), lyDoTrong: false, miss: false })
    }
    if (o.st === 'huy') { notes.huy++; continue }
    if (o.miss) notes.spxMiss++
    qua[o.src]++
    web.push(o)
  }
  const w = blank()
  for (const o of web) add(w, o.st)
  w.tiLe = w.tong ? w.da / w.tong : 0
  const shops = [...shopMap.values(), ...(shopKhac.tong ? [{ ...shopKhac, ma: Object.entries(shopKhac.ma).map(([ma, v]) => ({ ma, ...v })).sort((a, b) => b.n - a.n) }] : [])]
  const tong = tmdt + web.length
  // Tuyến (đơn website)
  const tm = new Map()
  for (const o of web) {
    const t = tm.get(o.tinh) || { tuyen: o.tinh, ...blank() }
    add(t, o.st)
    tm.set(o.tinh, t)
  }
  const tAll = [...tm.values()].sort((a, b) => b.tong - a.tong)
  const big = tAll.filter(t => t.tong >= MIN_TUYEN && t.tuyen !== 'Không rõ')
  const small = tAll.filter(t => !big.includes(t))
  const tuyen = big.map(t => ({ ...t, tiLe: t.da / t.tong }))
  if (small.length) {
    const k = { tuyen: `Tỉnh khác (${small.length} tỉnh)`, khac: small.map(t => t.tuyen), ...blank() }
    for (const t of small) for (const f of ['tong', 'da', 'dang', 'chua', 'tb']) k[f] += t[f]
    tuyen.push({ ...k, tiLe: k.tong ? k.da / k.tong : 0 })
  }
  const ranked = tuyen.filter(t => !t.khac)
  const best = ranked.length > 1 ? ranked.reduce((a, b) => (b.tiLe > a.tiLe ? b : a)).tuyen : ''
  const worst = ranked.length > 1 ? ranked.reduce((a, b) => (b.tiLe < a.tiLe ? b : a)).tuyen : ''
  // Ngày (ngày tạo đơn website)
  const dayMap = new Map()
  for (const o of web) {
    if (!o.ngay) continue
    const d = dayMap.get(o.ngay) || { ngay: o.ngay, web: 0, da: 0 }
    d.web++
    if (o.st === 'da') d.da++
    dayMap.set(o.ngay, d)
  }
  const allDays = [...dayMap.values()].sort((a, b) => a.ngay.localeCompare(b.ngay))
  const lastAll = allDays[allDays.length - 1]?.ngay || ''
  const from = range?.from || (lastAll ? addDays(lastAll, -6) : '')
  const to = range?.to || lastAll
  const byDay = []
  for (let dd = from; dd && to && dd <= to && byDay.length < 31; dd = addDays(dd, 1)) byDay.push(dayMap.get(dd) || { ngay: dd, web: 0, da: 0 })
  notes.ngoaiTuan = allDays.filter(x => x.ngay < from || x.ngay > to).reduce((n, x) => n + x.web, 0)
  // Vấn đề: đơn website thất bại, gom nhóm theo lý do SPX (website gộp 1 dòng / nhóm như luồng Đơn truyền thống)
  const vdMap = new Map()
  for (const o of web.filter(x => x.st === 'tb')) {
    const nhom = layHangLoi(o.ttGoc) ? VAN_DE[6] : o.lyDoTrong ? VAN_DE[5] : vanDeNhom(o.reason)
    const g = vdMap.get(nhom) || { nhom, rows: [], web: [] }
    g.web.push({ kien: o.kien, mvd: o.mvd, ngay: o.ngay, kh: o.kh, nn: o.nn, vanDe: o.reason, src: o.src, by: o.by, tinh: o.tinh, ttGoc: o.ttGoc })
    vdMap.set(nhom, g)
  }
  const vanDe = VAN_DE_SHOW.filter(n => vdMap.has(n)).map(n => {
    const g = vdMap.get(n)
    const cnt = new Map()
    for (const x of g.web) cnt.set(x.vanDe, (cnt.get(x.vanDe) || 0) + 1)
    const webVanDe = [...cnt.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k).slice(0, 2).join(' · ')
    return { ...g, tong: g.web.length, kh: 0, webVanDe, webSrc: [...new Set(g.web.map(x => x.src))] }
  })
  return {
    dat: {
      ...donDat(web.filter(o => o.src === 'spx'), files.spx?.info ? new Date(files.spx.info.replace(' ', 'T')) : now),
      // file tải trước khi có Đơn đạt chưa lưu các mốc thời gian → cần tải lại
      taiLai: [...(files.so?.rows?.length && !('taoLuc' in files.so.rows[0]) ? ['so'] : []), ...(files.spx?.rows?.length && !('giao' in files.spx.rows[0]) ? ['spx'] : [])],
    },
    tong, tmdt, shops, shopKhacDs, web: w, qua, webTinh: new Set(web.map(o => o.tinh)).size, tuyen, best, worst, byDay, from, to,
    lastDay: byDay[byDay.length - 1]?.ngay || '', vanDe, notes: { ...notes, ngoaiDs: [...ngoaiDs.values()].sort((a, b) => b.n - a.n) },
  }
}
