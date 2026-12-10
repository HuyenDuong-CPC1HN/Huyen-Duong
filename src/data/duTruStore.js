import { opsStore } from './workspace'
import { KHO_DEFAULT_C, KHO_NAME_DEFAULT_C } from '../utils/duTru'

// Tab "Dự trù hàng" — chỉ lưu lựa chọn và số chốt (ops_settings, khoá dutru_*), không lưu file nhập – xuất – tồn:
// file đọc ngay trên trình duyệt, mỗi lần dự trù tải file mới. Mỗi kho (C / DTP / SO) một khoá riêng.
const SETTINGS_KEY = branch => `dutru_settings_${branch}`
const ORDERS_KEY = branch => `dutru_orders_${branch}`
const KEEP_WEEKS = 8

function readJson(key, fallback) {
  try {
    const v = JSON.parse(opsStore.getItem(key) || 'null')
    return v && typeof v === 'object' ? v : fallback
  } catch { return fallback }
}

export function readDuTruSettings(branch = 'C') {
  const v = readJson(SETTINGS_KEY(branch), {})
  return {
    kho: Array.isArray(v.kho) ? v.kho : KHO_DEFAULT_C,
    khoName: { ...KHO_NAME_DEFAULT_C, ...(v.khoName || {}) },
    merge: v.merge || {},
    manual: Array.isArray(v.manual) ? v.manual : [],
    jwAlone: Array.isArray(v.jwAlone) ? v.jwAlone : [], // mã J / W anh xác nhận không phải hàng 2 mã: thôi gợi ý mã nhận điều
    Ld: Number.isFinite(v.Ld) ? v.Ld : 5,
    ss: Number.isFinite(v.ss) ? v.ss : 3,
    useSea: v.useSea !== false,
  }
}
export function writeDuTruSettings(settings, branch = 'C') { opsStore.setItem(SETTINGS_KEY(branch), JSON.stringify(settings)) }

// Số chốt theo tuần: { [weekKey]: { chot: { id: số }, add: { id: số }, done: { id: true } } } — giữ 8 tuần gần nhất.
export function readDuTruOrder(week, branch = 'C') {
  const all = readJson(ORDERS_KEY(branch), {})
  const o = all[week] || {}
  return { chot: o.chot || {}, add: o.add || {}, done: o.done || {} }
}
export function writeDuTruOrder(week, order, branch = 'C') {
  const all = readJson(ORDERS_KEY(branch), {})
  all[week] = order
  const keep = Object.keys(all).sort().slice(-KEEP_WEEKS)
  opsStore.setItem(ORDERS_KEY(branch), JSON.stringify(Object.fromEntries(keep.map(k => [k, all[k]]))))
}

// Bảng quy đổi mã C ↔ U của Kho DTP (tải file 1 lần, lưu lại; có mã mới thì tải bản mới thay).
// { name, at, rows: [[mã C, tên, ĐVT C, hệ số, mã U, ĐVT U]] } — dạng mảng cho gọn.
const MAP_KEY = 'dutru_map_cu'
export function readMapCU() {
  const v = readJson(MAP_KEY, null)
  if (!v || !Array.isArray(v.rows)) return null
  return { name: v.name || '', at: v.at || '', rows: v.rows.map(([c, ten, dvt, k, u, dvtU]) => ({ c, ten, dvt, k: Number(k) || 1, u, dvtU })) }
}
export function writeMapCU(name, rows, at = new Date().toISOString()) {
  opsStore.setItem(MAP_KEY, JSON.stringify({ name, at, rows: rows.map(m => [m.c, m.ten, m.dvt, m.k, m.u, m.dvtU]) }))
  return { name, at, rows }
}

// Bảng mã quy đổi Kho C: 1 mặt hàng nhiều mã → { [mã phụ]: mã gốc } (mã gốc thường là mã A–Z, không bắt đầu J / W).
// Dùng chung cho Kho C (gộp mã khi dự trù) và Kho SO (gom mã trước khi so tồn sổ sách / thực tế).
const MA_GOC_KEY = 'dutru_ma_goc'
export function readMaGoc() {
  const v = readJson(MA_GOC_KEY, {})
  return v.map && typeof v.map === 'object' ? v.map : {}
}
export function writeMaGoc(map) { opsStore.setItem(MA_GOC_KEY, JSON.stringify({ map, names: readMaGocNames(), at: new Date().toISOString() })); return map }
// Tên hàng của các mã trong bảng (lấy từ file đã tải lúc ghép / mở tab) — mã Kho SO / Web không có ở tab Quy cách hàng hoá.
export function readMaGocNames() {
  const v = readJson(MA_GOC_KEY, {})
  return v.names && typeof v.names === 'object' ? v.names : {}
}
// Thêm tên cho các mã đang có trong bảng mà chưa có tên. byCode: (mã) → tên hoặc ''. Không có gì mới thì không ghi.
export function fillMaGocNames(byCode) {
  const v = readJson(MA_GOC_KEY, {})
  const map = v.map || {}
  const names = { ...(v.names || {}) }
  let n = 0
  for (const c of new Set([...Object.keys(map), ...Object.values(map)])) {
    if (names[c]) continue
    const t = byCode(c)
    if (t) { names[c] = t; n++ }
  }
  if (n) opsStore.setItem(MA_GOC_KEY, JSON.stringify({ ...v, map, names }))
  return n
}
// Anh tự sửa / nhập tên hàng của 1 mã trong bảng (tên trống thì bỏ tên đã lưu). Trả về bảng tên mới.
export function setMaGocName(code, ten) {
  const v = readJson(MA_GOC_KEY, {})
  const names = { ...(v.names || {}) }
  const t = String(ten ?? '').trim()
  if (t) names[code] = t
  else delete names[code]
  opsStore.setItem(MA_GOC_KEY, JSON.stringify({ ...v, map: v.map || {}, names }))
  return names
}
// Thêm 1 cặp: mã gốc đang là mã phụ của mã khác thì quy tiếp về mã gốc đó; các mã đang trỏ về mã phụ này cũng trỏ theo.
export function linkMaGoc(map, phu, goc) {
  const root = map[goc] || goc
  if (!phu || !root || phu === root) return map
  const next = { ...map, [phu]: root }
  for (const [k, v] of Object.entries(next)) if (v === phu) next[k] = root
  delete next[root]
  return next
}
// Các nhóm [mã gốc, …mã phụ] để đưa vào gộp mã (dạng settings.manual)
export function maGocGroups(map) {
  const g = {}
  for (const [phu, goc] of Object.entries(map || {})) (g[goc] ||= []).push(phu)
  return Object.entries(g).map(([goc, phus]) => [goc, ...phus.sort()])
}
