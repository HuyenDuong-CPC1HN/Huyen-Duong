// Tra cứu hàng đã xuất khỏi kho: gộp các phiếu của Nhập trả lại, Đổi trả hàng (quy trình mới) và Hàng huỷ Kho C /
// Kho DTP thành từng dòng hàng, mỗi dòng có Nguồn (hàng từ đâu ra) và Hướng xử lý (Nhập trả lại / Xuất huỷ).
// Kho A (hồ sơ huỷ cho kế toán) và đợt đổi trả theo quy trình cũ không nằm trong tra cứu.
// Thêm dữ liệu tab Hàng trả & huỷ (Demo): hồ sơ khách trả, Chờ huỷ, đợt huỷ — dòng có v2 ('case' | 'batch' | 'pool')
// mở ở tab Demo. Hồ sơ / đợt lấy từ tab cũ sang (có legacyId) bỏ qua vì dòng của tab cũ đã có.
import { slipLoai } from './returnSlips'
import { isV2 } from './swapReturnBatch'
import { CASE_FLOWS, DEFAULT_KE_TOAN, defaultTinhTrang, invoicesOf, isTraLike, itemHdIdx } from './flowV2'

export const NGUON = {
  tra: { label: 'Khách trả', huong: 'nhap', tab: 'traHang' }, // hàng nguyên vẹn, nhập lại kho
  doitra: { label: 'Khách trả', huong: 'huy', tab: 'doiTra' }, // hàng lỗi, xuất huỷ — phân biệt ở cột Tình trạng
  kho: { label: 'Phát sinh', huong: 'huy', tab: 'hangHuyCD' },
}
// Nút lọc Nguồn: Khách trả (nhập trả lại + đổi trả) hoặc Phát sinh (hàng huỷ trong kho)
export const NGUON_FILTER = [['khach', 'Khách trả'], ['kho', 'Phát sinh']]
export const HUONG = { nhap: 'Nhập trả lại', huy: 'Xuất huỷ' }
// Nhãn loại gộp Nguồn + Hướng xử lý (mỗi nguồn chỉ có 1 hướng)
export const LOAI = { tra: 'Khách trả · nhập lại', doitra: 'Khách trả lỗi · huỷ', kho: 'Phát sinh · huỷ' }

// stage của dòng: doing = đang làm / chờ ký · nhap = chờ nhập · gom = chờ gom huỷ · xuat = chờ xuất · done = hoàn thành
export const STAGE_FILTER = {
  doing: ['Đang làm / chờ ký', ['doing']],
  wait: ['Chờ nhập / xuất', ['nhap', 'gom', 'xuat']],
  done: ['Hoàn thành', ['done']],
}
const STAGE_LABEL = { doing: 'Đang làm / chờ ký', nhap: 'Chờ nhập', gom: 'Chờ gom huỷ', xuat: 'Chờ xuất', done: 'Hoàn thành' }
export const stageLabel = row => STAGE_LABEL[row.stage] || ''

export function normText(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase()
}
// Biên bản hàng huỷ Kho C / Kho DTP in sẵn kế toán này (HangHuyPapers), phiếu chưa lưu tên riêng.
const HUY_KE_TOAN = 'Lưu Thị Thuỳ'
const lotKey = (ten, lo) => `${normText(ten)}|${normText(lo)}`
const isoDay = v => String(v || '').slice(0, 10)

function slipStage(stage) {
  if (stage === 'acct') return 'nhap' // đã ký, chờ kế toán nhập
  if (stage === 'done') return 'done'
  return 'doing'
}
function recordStage(r, batch) {
  if (!r.nhapLaiSignedAt) return 'doing'
  if (!r.nhapLaiDoneAt) return 'nhap'
  if (!batch) return 'gom'
  return batch.accountedAt ? 'done' : 'xuat'
}

// Bước hồ sơ tab Demo → stage tra cứu
const CASE_STAGE = { xmNhap: 'doing', kyNhap: 'doing', ktNhap: 'nhap', xuatHd: 'nhap', daXuatHd: 'done', banTiep: 'done', phieuNhap: 'nhap', doiHang: 'gom', choHuy: 'gom', dangHuy: 'xuat', xong: 'done' }
const BATCH_STAGE = ['doing', 'doing', 'xuat', 'done']
const hasRow = it => it && (it.maHang || it.tenHang)

function flowV2Rows({ cases = [], pool = [], batches = [] }) {
  const rows = []
  const batchOf = new Map(batches.map(b => [b.id, b]))
  for (const c of cases) {
    if (c.legacyId || !CASE_FLOWS[c.kind]) continue
    const step = CASE_FLOWS[c.kind].steps[c.step] || CASE_FLOWS[c.kind].steps[0]
    const b = c.batchId ? batchOf.get(c.batchId) : null
    const tra = isTraLike(c.kind)
    const inv = invoicesOf(c.traHang) // khách nhiều hoá đơn: mỗi dòng ghi số hoá đơn của dòng đó
    c.items.filter(hasRow).forEach((it, i) => rows.push({
      id: `v2case:${c.id}#${i}`, ref: c.id, v2: 'case', nguon: tra ? 'tra' : 'doitra', huong: tra ? 'nhap' : 'huy',
      so: tra ? (inv[itemHdIdx(it, inv.length)]?.soHD || c.traHang?.form?.soHD || c.phieuNhapLai || c.soDon || '') : (b?.no || ''), kho: c.kho === 'DTP' ? 'DTP' : 'C',
      who: c.khachHang || '', who2: c.tenKhac || '', date: isoDay(c.createdAt), stage: CASE_STAGE[step.k] || 'doing',
      ma: it.maHang || '', ten: it.tenHang || '', soLo: it.soLo || '', soLuong: Number(it.soLuong) || 0, dvt: it.dvt || '',
      extra: it.tinhTrang || defaultTinhTrang(c), huyPhieu: tra ? '' : (b?.no || ''), keToan: b?.keToan || c.keToan || c.form?.keToan || '',
    }))
  }
  // Hàng phát sinh trong kho: đang Chờ huỷ hoặc đã vào đợt (hàng lỗi khách trả đã có dòng theo hồ sơ ở trên)
  const ps = (e, it, i, b) => ({
    id: b ? `v2batch:${b.id}#${e.id}#${i}` : `v2pool:${e.id}#${i}`, ref: b ? b.id : e.id, v2: b ? 'batch' : 'pool', nguon: 'kho', huong: 'huy',
    so: b?.no || '', kho: (b || e).kho === 'DTP' ? 'DTP' : 'C', who: e.who || it.tinhTrang || '', date: isoDay(e.addedAt),
    stage: b ? (BATCH_STAGE[b.step] || 'doing') : 'gom',
    ma: it.maHang || '', ten: it.tenHang || '', soLo: it.soLo || '', soLuong: Number(it.soLuong) || 0, dvt: it.dvt || '',
    extra: it.tinhTrang || '', huyPhieu: '', keToan: b?.keToan || DEFAULT_KE_TOAN,
  })
  for (const e of pool) if (e && !e.caseId) (e.items || []).filter(hasRow).forEach((it, i) => rows.push(ps(e, it, i, null)))
  for (const b of batches) {
    if (b.legacyId) continue
    for (const e of b.entries || []) {
      if (e.caseId) continue
      ;(b.items || []).filter(it => it.entryId === e.id && hasRow(it)).forEach((it, i) => rows.push(ps(e, it, i, b)))
    }
  }
  return rows
}

export function lookupRows({ slips = [], phieus = [], swapRecords = [], swapBatches = [], flowV2 = null } = {}) {
  const rows = flowV2 ? flowV2Rows(flowV2) : []
  // Nhập trả lại: khách trả nguyên vẹn
  for (const s of slips) {
    if (!s?.pdf) continue
    ;(s.pdf.items || []).forEach((it, i) => rows.push({
      id: `tra:${s.id}#${i}`, ref: s.id, nguon: 'tra', huong: 'nhap', so: s.maPhieu || s.form?.soHD || '',
      kho: slipLoai(s) || 'C', who: s.khachHang || s.pdf.benMua?.ten || '', date: isoDay(s.createdAt), stage: slipStage(s.stage),
      ma: '', ten: it.ten || '', soLo: s.form?.items?.[i]?.soLo || it.soLo || '', soLuong: Number(it.soLuong) || 0, dvt: it.dvt || '',
      extra: s.form?.xmTinhTrang || 'Nguyên vẹn', huyPhieu: '', // tình trạng hàng ghi ở BB xác minh của phiếu
      keToan: s.form?.benA || '',
    }))
  }
  // Đổi trả (quy trình mới): khách trả lỗi, một dòng cho tới khi xuất huỷ xong
  const batchOf = id => swapBatches.find(b => b.id === id)
  const swapKeysByPhieu = new Map()
  for (const r of swapRecords) {
    if (!isV2(r)) continue
    const batch = r.huyBatchId ? batchOf(r.huyBatchId) : null
    const huyPhieu = batch?.soPhieuXuat || ''
    ;(r.items || []).forEach((it, i) => {
      rows.push({
        id: `doitra:${r.id}#${i}`, ref: r.id, nguon: 'doitra', huong: 'huy', so: huyPhieu, kho: r.entity === 'donC' ? 'C' : 'DTP',
        who: r.customerName || '', date: isoDay(r.date), stage: recordStage(r, batch),
        ma: it.maHang || '', ten: it.tenHang || '', soLo: it.loLoi || '', soLuong: Number(it.soLuong) || 0, dvt: it.dvt || '',
        extra: it.lyDo || '', huyPhieu, keToan: batch?.accountant || r.accountantNhapLai || '',
      })
      if (huyPhieu) {
        const keys = swapKeysByPhieu.get(huyPhieu) || new Set()
        keys.add(lotKey(it.tenHang, it.loLoi)); swapKeysByPhieu.set(huyPhieu, keys)
      }
    })
  }
  // Hàng huỷ Kho C / Kho DTP: phát sinh; dòng đã là hàng đổi trả (cùng phiếu xuất huỷ + hàng + lô) không hiện lần nữa
  for (const p of phieus) {
    const skip = swapKeysByPhieu.get(p.soPhieu)
    ;(p.items || []).forEach((it, i) => {
      if (skip?.has(lotKey(it.tenHang, it.soLo))) return
      rows.push({
        id: `kho:${p.id}#${i}`, ref: p.id, nguon: 'kho', huong: 'huy', so: p.soPhieu || '', kho: p.kho, who: p.lyDo || '',
        date: p.ngayPhieu || isoDay(p.importedAt), stage: p.stage === 'done' ? 'done' : 'doing',
        ma: it.maHang || '', ten: it.tenHang || '', soLo: it.soLo || '', soLuong: Number(it.thucHuy ?? it.soLuong) || 0, dvt: it.dvt || '',
        extra: it.tinhTrang || '', huyPhieu: '', keToan: p.keToan || HUY_KE_TOAN,
      })
    })
  }
  return rows
}

export function filterLookup(rows, { kho = 'all', nguon = 'all', huong = 'all', month = 'all', stage = 'all', q = '' } = {}) {
  const needle = normText(q.trim())
  const stages = stage === 'all' ? null : STAGE_FILTER[stage][1]
  return rows.filter(r => (kho === 'all' || r.kho === kho)
    && (nguon === 'all' || (nguon === 'khach' ? r.nguon !== 'kho' : r.nguon === nguon))
    && (huong === 'all' || r.huong === huong)
    && (month === 'all' || r.date.startsWith(month))
    && (!stages || stages.includes(r.stage))
    && (!needle || [r.ma, r.ten, r.soLo, r.so, r.who, r.who2, r.huyPhieu, r.keToan].some(v => normText(v).includes(needle))))
}

// Cộng số lượng theo hàng + lô (cùng tên và lô thì gộp), nhiều nhất trước.
export function summarizeLookup(rows) {
  const map = new Map()
  for (const r of rows) {
    const key = lotKey(r.ten, r.soLo)
    const e = map.get(key) || { ma: r.ma, ten: r.ten, soLo: r.soLo, dvt: r.dvt, soLuong: 0, phieu: new Set(), nguon: new Set(), kho: new Set(), rows: [] }
    e.soLuong += r.soLuong; e.rows.push(r); e.phieu.add(`${r.nguon}:${r.ref}`); e.nguon.add(r.nguon); e.kho.add(r.kho)
    map.set(key, e)
  }
  return [...map.values()].sort((a, b) => b.soLuong - a.soLuong)
}

// Gom dòng theo phiếu / hồ sơ / đợt (cùng nguồn + ref), phiếu mới nhất trước. { key, head: dòng đầu, rows }
export function groupLookup(rows) {
  const map = new Map()
  for (const r of rows) {
    const key = `${r.v2 || ''}:${r.nguon}:${r.ref}`
    const g = map.get(key) || { key, head: r, rows: [] }
    g.rows.push(r)
    map.set(key, g)
  }
  return [...map.values()].sort((a, b) => b.head.date.localeCompare(a.head.date) || String(b.head.so).localeCompare(String(a.head.so)))
}

// Các dòng cùng hàng + số lô (chưa có số lô thì không nối được) theo ngày — để biết lô đó đã đi những đâu.
export function sameLot(rows, row) {
  if (!row.soLo) return []
  const key = lotKey(row.ten, row.soLo)
  return rows.filter(r => lotKey(r.ten, r.soLo) === key).sort((a, b) => a.date.localeCompare(b.date))
}

// Tên kế toán gọn cho cột hẹp: viết tắt họ và tên đệm ("Phạm Thị Tuyết Trinh" → "P.T.T. Trinh"). Hai người khác nhau
// trùng tên (cùng chữ cuối) thì giữ họ tên đầy đủ để không nhầm. Trả về hàm đổi tên đầy đủ → tên hiển thị.
export function keToanShortener(names) {
  const tenKey = n => normText(String(n).trim().split(/\s+/).pop())
  const people = new Map()
  for (const n of new Set(names.map(x => String(x || '').trim()).filter(Boolean))) {
    const set = people.get(tenKey(n)) || new Set()
    set.add(normText(n)); people.set(tenKey(n), set)
  }
  return (name) => {
    const full = String(name || '').trim()
    if (!full) return ''
    const parts = full.split(/\s+/)
    if (parts.length < 2 || (people.get(tenKey(full))?.size || 0) > 1) return full
    return `${parts.slice(0, -1).map(w => `${w[0].toUpperCase()}.`).join('')} ${parts[parts.length - 1]}`
  }
}
