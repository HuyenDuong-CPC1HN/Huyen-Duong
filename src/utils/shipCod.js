// Theo dõi đơn ship COD giao không thành công — VTP-U (ViettelPost tài khoản Upharma, Đơn truyền thống Kho DTP)
// và SPX ngoại sàn (file cod_SPX, đơn website — Đơn SO). Chị xuất / tải file lúc nào cũng được: mỗi lần tải là 1 "ảnh chụp"
// tại giờ xuất file (SPX: dòng Report Download Time; VTP: giờ tải lên). App gộp vào sổ theo mã vận đơn, chỉ ghi lại diễn biến:
// các lượt thất bại (giờ ghi nhận, lý do hãng ghi), giờ giao thành công, giờ hoàn — nên bỏ ngày không tải vẫn đủ kết quả cuối.
// Mỗi đơn tính 1 lần theo trạng thái cuối; đơn cuối tuần còn thất bại / hoàn tự vào mục Vấn đề phát sinh (chị bấm ⚑ để bỏ / thêm).
import { fold, statusSpx, statusVtp, vanDeNhom, VAN_DE, VAN_DE_SHOW } from './baoCaoTuanHcm'

export const SHIPCOD_KEY = 'shipcod_ledger'
export const HANG = { vtp: 'VTP-U', spx: 'SPX ngoại sàn' }
export const HANG_NGAN = { vtp: 'VTP', spx: 'SPX' }
export const KET_QUA = ['Khách hẹn giao lại', 'Đã sửa địa chỉ / SĐT', 'Khách từ chối nhận', 'Không liên lạc được']
const GIU_NGAY = 30 // sổ chỉ giữ đơn tạo trong 30 ngày gần nhất

const pad = n => String(n).padStart(2, '0')
export const nowStamp = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
const dayOf = s => String(s || '').slice(0, 10)
const addDaysIso = (iso, n) => { const d = new Date(`${iso}T00:00:00`); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` }

export const emptyLedger = () => ({ orders: {}, ups: [], notes: {} })

// File nào: VTP-U (người gửi Upharma) hoặc cod_SPX (không phải SPX-U). Còn lại không nhận.
export function shipCodKind(parsed) {
  if (!parsed) return null
  if (parsed.slot === 'vtpD') return 'vtp'
  if (parsed.slot === 'spx' && parsed.hint !== 'spxD') return 'spx'
  return null
}

// Trạng thái đơn tại thời điểm T (chuỗi 'YYYY-MM-DD HH:MM:SS')
export function stAt(o, T) {
  if (o.hoan && o.hoan <= T) return 'hoan'
  if (o.giao && o.giao <= T) return 'giao'
  if (o.ev.some(e => e.t <= T)) return 'fail'
  return 'dang'
}
export function lastFail(o, T) {
  const f = o.ev.filter(e => e.t <= T)
  return f.length ? { ...f[f.length - 1], lan: f.length } : null
}

// Gộp 1 file vào sổ. at = giờ xuất file (SPX) hoặc giờ tải lên (VTP).
export function mergeUpload(ledger, parsed, { dv, at, name = '' }) {
  const orders = { ...ledger.orders }
  let n = 0
  let nFail = 0
  const seen = new Set()
  for (const r of parsed.rows || []) {
    const mvd = String(r.mvd || '').trim().toUpperCase()
    if (!mvd || seen.has(mvd)) continue
    seen.add(mvd)
    if (dv === 'vtp' && r.gui && !/hcm|ho chi minh/.test(fold(r.gui))) continue // VTP-U: chỉ vận đơn người gửi kho HCM
    const t = fold(r.tt)
    const st = dv === 'vtp' ? statusVtp(r.tt) : statusSpx(r.tt)
    if (st === 'huy') continue
    n++
    const hoan = dv === 'vtp' ? /\bhoan\b/.test(t) : /tra hang/.test(t)
    const old = orders[mvd]
    const o = old ? { ...old, ev: [...old.ev] } : { mvd, dv, ev: [], giao: '', hoan: '' }
    o.tinh = r.tinh || o.tinh || ''
    o.nn = r.nn || o.nn || ''
    o.ngay = r.ngay || o.ngay || ''
    o.maDon = r.maDon || o.maDon || '' // VTP: Mã đơn hàng (phiếu / hoá đơn nội bộ)
    if (!o.seen || at >= o.seen) { // file cũ hơn lần đã ghi thì không đổi diễn biến
      o.tt = r.tt || ''
      o.seen = at
      const ly = r.lyDo || r.tt || 'Không ghi lý do'
      if (hoan) {
        if (!o.ev.length) o.ev.push({ t: at, ly })
        if (!o.hoan) o.hoan = at
      } else if (st === 'tb') {
        nFail++
        const prev = stAt(o, at)
        const last = o.ev[o.ev.length - 1]
        if (prev !== 'fail' || (last && r.lyDo && last.ly !== r.lyDo)) o.ev.push({ t: at, ly }) // lượt thất bại mới (hoặc hãng ghi lý do khác)
        if (o.giao && o.giao <= at) o.giao = ''
      } else if (st === 'da') {
        if (!o.giao) o.giao = (dv === 'spx' && r.giao) || at
      }
    }
    orders[mvd] = o
  }
  // bỏ đơn quá cũ (giữ đơn chị đã ghi kết quả / chọn ⚑ thêm 1 thời gian nữa cũng được bỏ theo ngày tạo)
  const minDay = addDaysIso(dayOf(at), -GIU_NGAY)
  for (const [k, o] of Object.entries(orders)) if (o.ngay && o.ngay < minDay) delete orders[k]
  const ups = [...ledger.ups, { at, dv, name, n, nFail, luc: nowStamp() }].sort((a, b) => a.at.localeCompare(b.at)).slice(-200)
  return { ...ledger, orders, ups }
}

// Lần tải gần nhất tới thời điểm T (không có thì null)
export const lastUpTo = (ledger, T) => ledger.ups.filter(u => u.at <= T).map(u => u.at).pop() || null
export const upsOfDay = (ledger, day) => ledger.ups.filter(u => dayOf(u.at) === day)

// Mục Vấn đề phát sinh
export const vdAuto = (o, T) => { const s = stAt(o, T); return s === 'fail' || s === 'hoan' }
export const vdOn = (o, T) => (o.vd === true || o.vd === false ? o.vd : vdAuto(o, T))
export function vdText(o, T) {
  if (o.vdText != null && o.vdText !== '') return o.vdText
  const f = lastFail(o, T) || (o.ev.length ? { ...o.ev[o.ev.length - 1], lan: o.ev.length } : null)
  if (!f) return ''
  return o.kq?.[f.lan] || f.ly
}
export function vdNhom(o, T) {
  if (o.vdNhom) return o.vdNhom
  if (o.hoan && o.hoan <= T) return VAN_DE[1]
  return vanDeNhom(vdText(o, T))
}
export const inRange = (o, from, to) => o.ev.some(e => dayOf(e.t) >= from && dayOf(e.t) <= to)
// Đơn thuộc tuần ở mục Vấn đề: có lượt thất bại hoặc hoàn trong tuần, hoặc chị chọn ⚑ đơn tạo trong tuần
export const vdInWeek = (o, from, to) => inRange(o, from, to) || (o.hoan && dayOf(o.hoan) >= from && dayOf(o.hoan) <= to) || (o.vd === true && o.ngay >= from && o.ngay <= to)

// Phủ lên mục Vấn đề phát sinh của Báo cáo tuần: chỉ đụng các đơn có trong sổ.
// Đơn bỏ chọn ⚑ → ẩn khỏi mục (codAn, số liệu tổng không đổi); có kết quả gọi khách / chị sửa → thay lý do + nhóm;
// đơn đang chọn ⚑ (tự động / chị chọn) thuộc tuần mà báo cáo chưa có → thêm dòng. dv: 'vtp' (báo cáo Đơn truyền thống) | 'spx' (báo cáo Đơn SO).
export function applyShipCod(vanDe, ledger, { dv, from, to }) {
  if (!ledger || !Object.keys(ledger.orders || {}).length || !from || !to) return vanDe
  const T = lastUpTo(ledger, '9999') || `${to} 23:59:59`
  const key = dv === 'vtp' ? 'rows' : 'web'
  const groups = new Map(vanDe.map(g => [g.nhom, { ...g, rows: [...(g.rows || [])], web: [...(g.web || [])] }]))
  const has = new Set()
  for (const g of groups.values()) {
    for (const lst of ['rows', 'web']) {
      g[lst] = g[lst].flatMap(x => {
        const o = ledger.orders[String(x.mvd || '').toUpperCase()]
        if (!o || o.dv !== dv) return [x]
        has.add(o.mvd)
        if (!vdOn(o, T)) return [{ ...x, codAn: true }]
        const text = vdText(o, T)
        const nhom = vdNhom(o, T)
        const nx = { ...x, vanDe: text || x.vanDe, cod: true }
        if (nhom === g.nhom) return [nx]
        const tg = groups.get(nhom) || { nhom, rows: [], web: [], tong: 0, kh: 0 }
        groups.set(nhom, tg)
        tg[lst].push(nx)
        return []
      })
    }
  }
  for (const o of Object.values(ledger.orders)) {
    // đơn đang chọn ⚑ (tự động hoặc chị chọn) mà báo cáo chưa có dòng — vd đơn hoàn của đơn tạo tuần trước
    if (o.dv !== dv || has.has(o.mvd) || !vdOn(o, T) || !vdInWeek(o, from, to)) continue
    const nhom = vdNhom(o, T)
    const g = groups.get(nhom) || { nhom, rows: [], web: [], tong: 0, kh: 0 }
    groups.set(nhom, g)
    g[key].push({ kien: `COD-${o.mvd}`, mvd: o.mvd, ngay: o.ngay, kh: o.nn, nn: o.nn, vanDe: vdText(o, T) || o.tt, src: dv === 'vtp' ? 'vtp' : 'spx', by: dv === 'vtp' ? 'ViettelPost · Kho DTP' : 'SPX', tinh: o.tinh, ttGoc: o.tt, kenh: 'dtp', n: 1, cod: true })
  }
  return VAN_DE_SHOW.filter(n => groups.has(n)).map(n => groups.get(n)).filter(g => g.rows.length || g.web.length)
}
