// So sánh cùng 1 sản phẩm ở Kho C và Kho DTP (tab Hàng chậm luân chuyển) để đề xuất luân chuyển hàng giữa 2 kho.
// - Dữ liệu: file NXT tháng của 2 kho (parseExpiryStockWorkbook) + Bảng quy đổi mã C ↔ U (readMapCU, tab Dự trù hàng).
// - Ghép theo mã U (mã Kho DTP); số lượng Kho C đổi sang đơn vị U theo hệ số k (1 đơn vị C = k đơn vị U).
// - Đủ bán (tháng) = tồn ÷ lượng xuất 1 tháng của kho đó.
// - Đề xuất: kho gửi đang thừa (đủ bán > hi tháng hoặc không bán) và kho nhận bán được nhưng sắp thiếu (đủ bán < lo tháng)
//   → chuyển đủ để kho nhận có hàng bán tg tháng, kho gửi vẫn giữ lại tg tháng của chính nó; lấy lô date gần nhất trước,
//   bỏ lô mà kho nhận không bán kịp trước hạn. Cả 2 kho đều thừa → "Cả 2 kho chậm".
import { filterByExpiryEntity } from './parseExpiryStock'

const DAY = 86400000
const MONTH = 30.44
const up = v => String(v ?? '').trim().toUpperCase()
const isoOf = v => {
  if (!v) return ''
  const d = v instanceof Date ? v : new Date(v)
  if (Number.isNaN(d.getTime())) return ''
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function sideOf(rows, days) {
  const lots = new Map()
  let xuat = 0
  let ton = 0
  for (const r of rows) {
    xuat += r.slXuat
    ton += r.tonCuoi
    if (!(r.tonCuoi > 0)) continue
    const k = up(r.maLo)
    const l = lots.get(k) || { lo: r.maLo || '', hd: '', ton: 0 }
    if (!l.hd) l.hd = isoOf(r.hanDung)
    l.ton += r.tonCuoi
    lots.set(k, l)
  }
  const rate = days > 0 ? (xuat * MONTH) / days : 0
  const list = [...lots.values()].sort((a, b) => (a.hd || '9').localeCompare(b.hd || '9'))
  return { xuat, ton, rate, du: rate > 0 ? ton / rate : (ton > 0 ? Infinity : 0), lots: list, first: list.find(l => l.hd)?.hd || '' }
}

function moveOf(from, to, { hi, lo, tg, now }) {
  if (!(from.du > hi) || !(to.rate > 0) || !(to.du < lo)) return null
  const qty = Math.min(to.rate * tg - to.ton, from.ton - from.rate * tg)
  if (!(qty > 0)) return null
  const picks = []
  let left = qty
  let stock = to.ton
  for (const l of from.lots) {
    if (left <= 0) break
    const take = Math.min(l.ton, left)
    const monthsLeft = l.hd ? (new Date(l.hd) - now) / (DAY * MONTH) : Infinity
    if ((stock + take) / to.rate > monthsLeft) continue // kho nhận bán không kịp trước hạn
    picks.push({ lo: l.lo, hd: l.hd, sl: Math.round(take) })
    left -= take
    stock += take
  }
  const sl = picks.reduce((s, p) => s + p.sl, 0)
  return sl > 0 ? { sl, picks } : null
}

// rowsC / rowsD: dòng file NXT Kho C / Kho DTP · map: [{ c, u, k, ten, dvtU }] · days: số ngày kỳ báo cáo.
// Trả về [{ u, codesC, ten, dvt, c: side, d: side, kind: 'go' | 'slow' | 'ok', dir: 'C→DTP' | 'DTP→C', sl, picks }].
export function buildLuanChuyen({ rowsC = [], rowsD = [], map = [], days = 30, now = new Date(), hi = 6, lo = 2, tg = 3 }) {
  const cToU = new Map(map.map(m => [up(m.c), m]))
  const byU = new Map()
  const get = u => {
    let g = byU.get(u)
    if (!g) byU.set(u, g = { u, codesC: new Set(), ten: '', dvt: '', rc: [], rd: [] })
    return g
  }
  for (const r of filterByExpiryEntity(rowsD, 'donDTP')) {
    const g = get(up(r.maVatTu))
    if (!g.ten) g.ten = r.tenVatTu
    if (!g.dvt) g.dvt = r.dvt
    g.rd.push(r)
  }
  for (const r of filterByExpiryEntity(rowsC, 'donC')) {
    const m = cToU.get(up(r.maVatTu))
    if (!m) continue
    const g = get(up(m.u))
    g.codesC.add(up(r.maVatTu))
    if (!g.ten) g.ten = m.ten || r.tenVatTu
    if (!g.dvt) g.dvt = m.dvtU || r.dvt
    const k = Number(m.k) || 1
    g.rc.push({ ...r, slXuat: r.slXuat * k, tonCuoi: r.tonCuoi * k })
  }
  const opt = { hi, lo, tg, now }
  const out = []
  for (const g of byU.values()) {
    if (!g.rc.length || !g.rd.length) continue // chỉ so sản phẩm có ở cả 2 kho
    const c = sideOf(g.rc, days)
    const d = sideOf(g.rd, days)
    if (!(c.ton > 0 || d.ton > 0 || c.xuat > 0 || d.xuat > 0)) continue
    const toD = moveOf(c, d, opt)
    const toC = toD ? null : moveOf(d, c, opt)
    const base = { u: g.u, codesC: [...g.codesC].sort(), ten: g.ten, dvt: g.dvt, c, d }
    if (toD || toC) out.push({ ...base, kind: 'go', dir: toD ? 'C→DTP' : 'DTP→C', ...(toD || toC) })
    else out.push({ ...base, kind: c.du > hi && d.du > hi ? 'slow' : 'ok' })
  }
  const order = { go: 0, slow: 1, ok: 2 }
  const collator = new Intl.Collator('vi', { sensitivity: 'base', numeric: true })
  return out.sort((a, b) => order[a.kind] - order[b.kind] || collator.compare(a.ten, b.ten))
}
