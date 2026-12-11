// Tab "Hàng trả & huỷ (Demo)": 1 luồng việc chung cho hàng sau khi đã xuất kho (Kho C + Kho DTP, chung nguyên tắc).
// - Hồ sơ khách trả (case): "tra" = hàng nguyên vẹn (nhập lại, bán tiếp) · "loi" = hàng lỗi (nhập lại, đổi lô khác cho
//   khách, rồi hàng lỗi vào Chờ huỷ).
// - Khu Huỷ hàng: Chờ huỷ (pool) gồm hàng lỗi khách trả + hàng phát sinh trong kho (cận date / lỗi, kho thêm thủ công)
//   → tick chọn → Tạo đợt huỷ (batch, 1 kho / đợt) → 1 bộ BB xác minh huỷ + BB xử lý → ký → kế toán xuất huỷ → xong.
// Dữ liệu riêng của tab này (khoá flowv2_*), không đụng dữ liệu các tab cũ.
import { NOIBO_LY_DO, THU_KHO, newManualPdf, recalcManualPdf } from './returnSlips'

export const FLOWV2_CASES_KEY = 'flowv2_cases'
export const FLOWV2_POOL_KEY = 'flowv2_pool'
export const FLOWV2_BATCHES_KEY = 'flowv2_batches'
export const FLOWV2_XULY_KEY = 'flowv2_xuly' // mục Chờ huỷ xử lý khác: gửi thẳng nhà máy / thay vỏ bán lại
export const FLOWV2_EVENT = 'flowv2-changed'

// col: cột trên bảng việc (1 Lập biên bản · 2 Chờ ký · 3 Nhập / đổi / chờ · 4 Hoàn thành)
export const CASE_FLOWS = {
  tra: {
    label: 'Khách trả — hàng nguyên vẹn', short: 'Trả nguyên vẹn',
    steps: [
      { k: 'xmNhap', t: 'Lập BB xác minh (+ BB trả hàng)', col: 1, who: 'Kho', phase: 'Nhập lại kho' },
      { k: 'kyNhap', t: 'Ký đủ biên bản', col: 2, who: 'Kho · GĐ chi nhánh' },
      { k: 'ktNhap', t: 'Kế toán nhập trả lại (phiếu + hoá đơn)', col: 3, who: 'Kế toán', kt: true },
      { k: 'banTiep', t: 'Đã nhập kho — bán tiếp', col: 4, who: 'Kho' },
    ],
  },
  // Nhập trả lại theo hoá đơn cũ để xuất hoá đơn mới (hoá đơn sai / đổi thông tin) — chỉ làm trên giấy, hàng vẫn ở khách.
  // Biên bản dùng chung mẫu BB xác minh + BB trả hàng như hồ sơ trả nguyên vẹn; bước xuất hoá đơn mới kho tự bấm.
  hd: {
    label: 'Nhập trả lại — xuất hoá đơn mới', short: 'Xuất lại hoá đơn',
    steps: [
      { k: 'xmNhap', t: 'Lập BB xác minh (+ BB trả hàng)', col: 1, who: 'Kho', phase: 'Nhập trả lại theo hoá đơn cũ' },
      { k: 'kyNhap', t: 'Ký đủ biên bản', col: 2, who: 'Kho · GĐ chi nhánh' },
      { k: 'ktNhap', t: 'Kế toán nhập trả lại (phiếu + hoá đơn cũ)', col: 3, who: 'Kế toán', kt: true },
      { k: 'xuatHd', t: 'Kế toán xuất hoá đơn mới', col: 3, who: 'Kế toán (kho bấm khi xong)', phase: 'Xuất hoá đơn mới' },
      { k: 'daXuatHd', t: 'Đã xuất hoá đơn mới', col: 4, who: '' },
    ],
  },
  loi: {
    label: 'Khách trả — hàng lỗi (đổi hàng)', short: 'Trả lỗi · đổi hàng',
    steps: [
      { k: 'xmNhap', t: 'Lập BB xác minh (nhập lại)', col: 1, who: 'Kho', phase: 'Nhập lại + đổi hàng' },
      { k: 'kyNhap', t: 'Ký đủ biên bản', col: 2, who: 'Kho · GĐ chi nhánh' },
      { k: 'phieuNhap', t: 'Nhập lại kho (phiếu nhập lại)', col: 3, who: 'Kho · Kế toán' },
      { k: 'doiHang', t: 'Xuất lô khác đổi cho khách', col: 3, who: 'Kho' },
      { k: 'choHuy', t: 'Chờ huỷ (khu Huỷ hàng)', col: 3, who: 'Kho — gom vào đợt huỷ', phase: 'Xuất huỷ hàng lỗi' },
      { k: 'dangHuy', t: 'Đang huỷ trong đợt', col: 3, who: 'Theo đợt huỷ' },
      { k: 'xong', t: 'Huỷ xong', col: 4, who: '' },
    ],
  },
}

export const BATCH_STEPS = [
  { k: 'bb', t: 'BB xác minh huỷ + BB xử lý', who: 'Kho' },
  { k: 'ky', t: 'Ký đủ biên bản huỷ', who: 'Kho · GĐ chi nhánh' },
  { k: 'kt', t: 'Kế toán xuất huỷ khỏi phần mềm', who: 'Kế toán', kt: true },
  { k: 'xong', t: 'Huỷ xong', who: '' },
]

// [col, tiêu đề, gợi ý] — col khớp field col của từng bước.
export const BOARD_COLS = [
  [1, 'Lập biên bản', 'điền, xem trước, in'],
  [2, 'Chờ ký', 'đã in, chờ ký đủ'],
  [3, 'Nhập / đổi / chờ', 'nhập lại, đổi hàng, chờ kế toán, chờ huỷ'],
  [4, 'Hoàn thành', 'đã xong'],
]

// Màu viền thẻ theo loại trên bảng việc / khu Huỷ hàng.
export const KIND_BORDER = { tra: '#2f855a', hd: '#1d4ed8', loi: '#c05621', ps: '#6b46c1', batch: '#c05621' }
// Hồ sơ dùng giấy tờ trả hàng (BB xác minh + BB trả hàng, kế toán nhập trả lại có hoá đơn): trả nguyên vẹn và xuất lại hoá đơn.
export const isTraLike = kind => kind === 'tra' || kind === 'hd'
// Hồ sơ có BB trả hàng nội bộ (app dựng mẫu, đọc file điền sẵn): khách từ chối nhận, và mọi hồ sơ xuất lại hoá đơn.
export const hasNoiBo = c => (c.kind === 'tra' && c.sub === 'tuChoi') || c.kind === 'hd'

export const PS_LOAI = ['Hàng cận date', 'Hàng lỗi từ nhà máy', 'Hàng lỗi trong kho']
export const DEFAULT_KE_TOAN = 'Lưu Thị Thuỳ'
const DAY = 86400000

const pad2 = n => String(n).padStart(2, '0')
export const toIsoDate = (d = new Date()) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
const rid = (p) => `${p}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`

// Mục Chờ huỷ không huỷ theo đợt: gửi thẳng về nhà máy (không làm BB huỷ) hoặc hàng chỉ rách / móp vỏ thì thay vỏ, nhập lại
// bán. Mỗi cách có các bước riêng (kho bấm chuyển bước, kể cả bước kế toán).
export const XU_LY = {
  nm: { label: 'XL, gửi về NM', btn: 'XL, gửi về NM', note: 'gửi thẳng nhà máy, không làm BB huỷ', steps: ['Chờ gửi', 'Đã gửi nhà máy', 'Kế toán xuất trả nhà máy', 'Xong'],
    doing: 'Đang XL, gửi về NM', done: 'Gửi nhà máy xong', ngay: 'Ngày gửi', so: 'Số phiếu xuất trả / nhà xe' },
  ban: { label: 'Thay vỏ, nhập lại bán', btn: 'Thay vỏ, nhập lại bán', note: 'hàng chỉ rách / móp vỏ', steps: ['Chờ thay vỏ', 'Đã thay vỏ', 'Kế toán chuyển về kho bán', 'Xong'],
    doing: 'Đang thay vỏ để bán lại', done: 'Đã thay vỏ, bán lại', ngay: 'Ngày thay vỏ', so: 'Số phiếu chuyển kho' },
}
const rawStep = c => CASE_FLOWS[c.kind].steps[c.step] || CASE_FLOWS[c.kind].steps[0]
// Hồ sơ hàng lỗi đi đường gửi nhà máy / thay vỏ (không vào đợt huỷ): bước "Đang huỷ" / "Huỷ xong" đổi tên theo cách xử lý.
export const stepOfCase = c => {
  const s = rawStep(c)
  const x = !c.batchId && XU_LY[c.xuLyRoute]
  return x && (s.k === 'dangHuy' || s.k === 'xong') ? { ...s, t: s.k === 'xong' ? x.done : x.doing, who: s.k === 'dangHuy' ? `Huỷ hàng › ${x.label}` : s.who } : s
}
export const stepIndex = (kind, k) => CASE_FLOWS[kind].steps.findIndex(s => s.k === k)
export const daysSince = (iso, now = new Date()) => (iso ? Math.max(0, Math.floor((now - new Date(iso)) / DAY)) : 0)
export const isCaseDone = c => stepOfCase(c).col === 4

// Tháng (giờ máy, dạng "2026-10") hồ sơ vào cột Hoàn thành — stepAt là lúc chuyển sang bước hiện tại.
export function monthKey(iso) {
  const d = iso ? new Date(iso) : new Date()
  return Number.isNaN(d.getTime()) ? '' : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}
export const doneMonth = c => (isCaseDone(c) ? monthKey(c.stepAt) : '')
// Các tháng có hồ sơ hoàn thành (mới nhất trước), luôn có tháng hiện tại.
export function doneMonthOptions(cases, now = new Date()) {
  const set = new Set([monthKey(now.toISOString()), ...cases.map(doneMonth).filter(Boolean)])
  return [...set].sort().reverse()
}
export const fmtMonthVi = key => { const [y, m] = key.split('-'); return `Tháng ${Number(m)}/${y}` }

export function newItem(extra = {}) {
  return { rowId: rid('r'), maHang: '', tenHang: '', soLo: '', hanDung: '', dvt: '', soLuong: null, quyCach: '', tinhTrang: '', ...extra }
}

export function defaultTinhTrang(c) {
  return isTraLike(c.kind) ? 'Hàng nguyên vẹn' : (c.loiLyDo || 'Hàng lỗi')
}

// Phần "Biên bản trả lại hàng" của hồ sơ khách từ chối nhận: pdf = thông tin mẫu (NOIBO mặc định, hoặc mẫu đọc từ
// biên bản website), form = chỗ kho điền (ngày lập, số / ký hiệu / ngày hoá đơn, bên A / B). Dòng hàng lấy từ hồ sơ.
export function newTraHang({ khachHang = '', keToan = DEFAULT_KE_TOAN, pdf = null, form = {} } = {}, now = new Date()) {
  const base = pdf || newManualPdf('NOIBO', { khachHang })
  const meta = { ...base }
  delete meta.items
  return {
    pdf: { ...meta, lyDo: meta.lyDo || (meta.mau === 'NOIBO' ? NOIBO_LY_DO : '') },
    form: {
      ngayLap: toIsoDate(now), mst: '', soHD: '', kyHieu: '', ngayHD: '',
      benA: keToan, benAChucVu: 'Kế toán đơn hàng', benB: THU_KHO, benBChucVu: 'Thủ kho', ...form,
    },
  }
}

// kind: tra | loi · sub (chỉ tra): tuChoi = khách từ chối nhận (BB trả hàng nội bộ) · daNhan = khách đã nhận rồi trả
export function newCase({ kind, sub = 'tuChoi', kho = 'C', khachHang = '', soDon = '', items = [], files = [], traHang = null }, now = new Date()) {
  const iso = now.toISOString()
  const day = toIsoDate(now)
  const c = {
    id: rid('case'), kind, sub: kind === 'tra' ? sub : null, kho, khachHang, soDon, loiLyDo: '',
    items: items.length ? items : [newItem()], files, photos: [], signedNhap: [],
    form: { xmNgay: day, xmGio: '08:30', keToan: DEFAULT_KE_TOAN },
    phieuNhapLai: '', keToan: DEFAULT_KE_TOAN, ktDone: null, batchId: null, flowVer: 2, ...(kind === 'hd' ? { hdMoi: { so: '', ngay: '' } } : {}),
    step: 0, stepAt: iso, createdAt: iso, history: [{ step: 0, at: iso }],
  }
  c.items = c.items.map(it => ({ ...it, tinhTrang: it.tinhTrang || defaultTinhTrang(c) }))
  if (hasNoiBo(c)) c.traHang = traHang || newTraHang({ khachHang }, now)
  return c
}

// Bản đầu của tab có bước "Tiếp nhận" đứng trước BB xác minh; đã bỏ (vào thẳng Lập BB xác minh). Hồ sơ lưu từ bản
// đầu (chưa có flowVer) lùi chỉ số bước đi 1 cho khớp danh sách bước mới — hồ sơ đang ở Tiếp nhận về Lập BB xác minh.
export function migrateCase(c) {
  if (!c || c.flowVer >= 2) return c
  return { ...c, step: Math.max(0, (c.step || 0) - 1), flowVer: 2 }
}

// Hồ sơ hàng lỗi vừa xong bước "đổi hàng" → tạo mục Chờ huỷ từ dòng hàng của hồ sơ.
export function poolEntryFromCase(c, now = new Date()) {
  return {
    id: rid('pool'), kho: c.kho, src: 'loi', caseId: c.id, who: c.khachHang || 'Khách hàng',
    items: c.items.filter(it => it.maHang || it.tenHang).map(it => ({ ...it, rowId: rid('r'), tinhTrang: it.tinhTrang || defaultTinhTrang(c) })),
    addedAt: now.toISOString(), pxk: null,
  }
}

// Hàng phát sinh trong kho (cận date / lỗi) kho thêm thủ công thẳng vào Chờ huỷ; PXK nếu có chỉ lưu kèm.
export function newPsEntry({ kho, loai = PS_LOAI[0], items = [], pxk = null }, now = new Date()) {
  return {
    id: rid('pool'), kho, src: 'ps', caseId: null, who: loai,
    items: items.filter(it => it.maHang || it.tenHang).map(it => ({ ...newItem(), ...it, tinhTrang: it.tinhTrang || loai })),
    addedAt: now.toISOString(), pxk,
  }
}

// Ngày thực tế việc xong (kho chọn tự do, dạng "2026-10-30") → mốc giờ: hôm nay thì lấy giờ bấm, ngày khác (trước hoặc
// sau hôm nay) lấy 12:00. Ngày sai: trả về now.
export function dayAt(ymd, now = new Date()) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd || '')
  if (!m) return now
  const d = new Date(+m[1], m[2] - 1, +m[3], 12)
  if (Number.isNaN(d.getTime())) return now
  return toIsoDate(d) === toIsoDate(now) ? now : d
}

// Chuyển hồ sơ sang bước kế. Trả về { cases, pool } mới (không sửa mảng cũ). opts.ktBy: tên người xác nhận bước kế toán;
// opts.doneAt: ngày kế toán làm xong thực tế (kho bấm muộn) — ghi làm ngày hoàn thành thay cho lúc bấm.
export function advanceCase(state, caseId, { ktBy = null, doneAt = null } = {}, now = new Date()) {
  const iso = dayAt(doneAt, now).toISOString()
  let pool = state.pool
  const cases = state.cases.map(c => {
    if (c.id !== caseId) return c
    const steps = CASE_FLOWS[c.kind].steps
    if (c.step >= steps.length - 1) return c
    const next = { ...c, step: c.step + 1, stepAt: iso, history: [...(c.history || []), { step: c.step + 1, at: iso }] }
    if (stepOfCase(c).kt && ktBy) next.ktDone = { by: ktBy, at: iso }
    if (stepOfCase(next).k === 'choHuy' && !pool.some(e => e.caseId === c.id)) pool = [poolEntryFromCase(next, now), ...pool]
    return next
  })
  return { cases, pool }
}

// Lùi 1 bước (sửa nhầm). Hồ sơ hàng lỗi lùi khỏi Chờ huỷ thì rút mục khỏi Chờ huỷ (nếu chưa vào đợt).
export function backCase(state, caseId, now = new Date()) {
  const iso = now.toISOString()
  let pool = state.pool
  const cases = state.cases.map(c => {
    if (c.id !== caseId || c.step === 0) return c
    const k = stepOfCase(c).k
    if (k === 'dangHuy' || k === 'xong') return c // đã vào đợt: lùi ở đợt huỷ
    if (k === 'choHuy') pool = pool.filter(e => e.caseId !== c.id)
    const prev = { ...c, step: c.step - 1, stepAt: iso }
    if (stepOfCase(prev).kt) prev.ktDone = null
    return prev
  })
  return { cases, pool }
}

export function nextBatchNo(batches, kho, now = new Date()) {
  const ym = `${pad2(now.getMonth() + 1)}${String(now.getFullYear()).slice(2)}`
  const prefix = `ĐH-${kho}-${ym}-`
  const used = batches.filter(b => b.no?.startsWith(prefix)).map(b => Number(b.no.slice(prefix.length)) || 0)
  return `${prefix}${pad2((used.length ? Math.max(...used) : 0) + 1)}`
}

// Gom các mục Chờ huỷ (cùng 1 kho) thành 1 đợt huỷ: rút khỏi Chờ huỷ, hồ sơ hàng lỗi liên quan sang "Đang huỷ trong đợt".
export function makeBatch(state, kho, entryIds, now = new Date()) {
  const entries = state.pool.filter(e => entryIds.includes(e.id) && e.kho === kho)
  if (entries.length === 0) return state
  const ids = new Set(entries.map(e => e.id))
  const iso = now.toISOString()
  const day = toIsoDate(now)
  const batch = {
    id: rid('batch'), no: nextBatchNo(state.batches, kho, now), kho, entries,
    items: entries.flatMap(e => e.items.map(it => ({ ...it, rowId: rid('r'), entryId: e.id }))),
    form: { soBB: '', ngayLap: day, xlNgay: day, xlGio: '09:00', xmNgay: day, xmGio: '08:30', diaDiem: 'Kho CN Hồ Chí Minh', phuongPhap: 'Xuất gửi nhà máy xử lý', keToan: DEFAULT_KE_TOAN },
    khoXuat: kho === 'C' ? '020102' : '020105', signedHuy: [], keToan: DEFAULT_KE_TOAN, ktDone: null,
    step: 0, stepAt: iso, createdAt: iso,
  }
  const caseIds = new Set(entries.map(e => e.caseId).filter(Boolean))
  const dangHuy = stepIndex('loi', 'dangHuy')
  return {
    pool: state.pool.filter(e => !ids.has(e.id)),
    batches: [batch, ...state.batches],
    cases: state.cases.map(c => (caseIds.has(c.id) ? { ...c, step: dangHuy, stepAt: iso, batchId: batch.id } : c)),
    batchId: batch.id,
  }
}

// Thêm các mục Chờ huỷ (cùng kho) vào 1 đợt huỷ đã tạo, còn ở bước lập biên bản (chưa in / ký): rút khỏi Chờ huỷ,
// thêm dòng hàng vào đợt, hồ sơ hàng lỗi liên quan sang "Đang huỷ trong đợt". Đợt đã qua bước lập biên bản thì không đổi.
export function addToBatch(state, batchId, entryIds, now = new Date()) {
  const b = state.batches.find(x => x.id === batchId)
  if (!b || b.step !== 0) return state
  const entries = state.pool.filter(e => entryIds.includes(e.id) && e.kho === b.kho)
  if (!entries.length) return state
  const ids = new Set(entries.map(e => e.id))
  const caseIds = new Set(entries.map(e => e.caseId).filter(Boolean))
  const dangHuy = stepIndex('loi', 'dangHuy')
  const iso = now.toISOString()
  const next = { ...b, entries: [...b.entries, ...entries], items: [...b.items, ...entries.flatMap(e => e.items.map(it => ({ ...it, rowId: rid('r'), entryId: e.id })))] }
  return {
    pool: state.pool.filter(e => !ids.has(e.id)),
    batches: state.batches.map(x => (x.id === batchId ? next : x)),
    cases: state.cases.map(c => (caseIds.has(c.id) ? { ...c, step: dangHuy, stepAt: iso, batchId } : c)),
    batchId,
  }
}

// Đợt sang bước kế; xong đợt (bước cuối) thì mọi hồ sơ hàng lỗi trong đợt sang "Huỷ xong". opts.doneAt như advanceCase.
export function advanceBatch(state, batchId, { ktBy = null, doneAt = null } = {}, now = new Date()) {
  const iso = dayAt(doneAt, now).toISOString()
  let doneIds = null
  const batches = state.batches.map(b => {
    if (b.id !== batchId || b.step >= BATCH_STEPS.length - 1) return b
    const next = { ...b, step: b.step + 1, stepAt: iso }
    if (BATCH_STEPS[b.step].kt && ktBy) next.ktDone = { by: ktBy, at: iso }
    if (next.step === BATCH_STEPS.length - 1) doneIds = new Set(b.entries.map(e => e.caseId).filter(Boolean))
    return next
  })
  const xong = stepIndex('loi', 'xong')
  const cases = doneIds ? state.cases.map(c => (doneIds.has(c.id) ? { ...c, step: xong, stepAt: iso } : c)) : state.cases
  return { batches, cases }
}

// Sửa ngày hoàn thành của hồ sơ / đợt huỷ đã xong (kho bấm Hoàn thành muộn hơn ngày kế toán làm xong).
// Đợt huỷ: đổi luôn ngày "Huỷ xong" của các hồ sơ trong đợt. Cột Hoàn thành xếp tháng theo ngày này.
export function setDoneDate(state, kind, id, ymd, now = new Date()) {
  const when = dayAt(ymd, now)
  if (when === now && !(ymd && toIsoDate(now) === ymd)) return {}
  const iso = when.toISOString()
  const fix = x => ({ ...x, stepAt: iso, ...(x.ktDone ? { ktDone: { ...x.ktDone, at: iso } } : {}),
    ...(x.history?.length ? { history: [...x.history.slice(0, -1), { ...x.history[x.history.length - 1], at: iso }] } : {}) })
  if (kind === 'case') return { cases: state.cases.map(c => (c.id === id && isCaseDone(c) ? fix(c) : c)) }
  const b = state.batches.find(x => x.id === id)
  if (!b || b.step !== BATCH_STEPS.length - 1) return {}
  const ids = new Set(b.entries.map(e => e.caseId).filter(Boolean))
  return { batches: state.batches.map(x => (x.id === id ? fix(x) : x)), cases: state.cases.map(c => (ids.has(c.id) && isCaseDone(c) ? { ...c, stepAt: iso } : c)) }
}

export function backBatch(state, batchId, now = new Date()) {
  const iso = now.toISOString()
  let undoIds = null
  const batches = state.batches.map(b => {
    if (b.id !== batchId || b.step === 0) return b
    if (b.step === BATCH_STEPS.length - 1) undoIds = new Set(b.entries.map(e => e.caseId).filter(Boolean))
    const prev = { ...b, step: b.step - 1, stepAt: iso }
    if (BATCH_STEPS[prev.step].kt) prev.ktDone = null
    return prev
  })
  const dangHuy = stepIndex('loi', 'dangHuy')
  const cases = undoIds ? state.cases.map(c => (undoIds.has(c.id) ? { ...c, step: dangHuy, stepAt: iso } : c)) : state.cases
  return { batches, cases }
}

// Huỷ đợt khi còn ở bước lập biên bản: trả các mục về Chờ huỷ, hồ sơ hàng lỗi về "Chờ huỷ".
export function dissolveBatch(state, batchId, now = new Date()) {
  const b = state.batches.find(x => x.id === batchId)
  if (!b || b.step !== 0) return state
  const iso = now.toISOString()
  const caseIds = new Set(b.entries.map(e => e.caseId).filter(Boolean))
  const choHuy = stepIndex('loi', 'choHuy')
  return {
    batches: state.batches.filter(x => x.id !== batchId),
    pool: [...b.entries, ...state.pool],
    cases: state.cases.map(c => (caseIds.has(c.id) ? { ...c, step: choHuy, stepAt: iso, batchId: null } : c)),
  }
}

// Bỏ 1 dòng hàng khỏi đợt huỷ còn ở bước lập biên bản: dòng trả về Chờ huỷ (gộp lại mục cũ nếu còn ở đó). Mục không
// còn dòng nào trong đợt thì rời đợt, hồ sơ hàng lỗi của mục đó về "Chờ huỷ".
export function removeBatchItem(state, batchId, rowId, now = new Date()) {
  const b = state.batches.find(x => x.id === batchId)
  const it = b?.items.find(x => x.rowId === rowId)
  if (!b || b.step !== 0 || !it) return state
  const items = b.items.filter(x => x.rowId !== rowId)
  const e = b.entries.find(x => x.id === it.entryId) || null
  const back = { ...it }
  delete back.entryId
  const inPool = e && state.pool.find(x => x.id === e.id)
  const pool = inPool
    ? state.pool.map(x => (x.id === e.id ? { ...x, items: [...x.items, back] } : x))
    : [{ ...(e || { id: rid('pool'), kho: b.kho, src: 'ps', caseId: null, who: PS_LOAI[0], addedAt: now.toISOString(), pxk: null }), items: [back] }, ...state.pool]
  const left = e ? items.filter(x => x.entryId === e.id) : []
  const entries = e ? (left.length ? b.entries.map(x => (x.id === e.id ? { ...x, items: left.map(r => { const y = { ...r }; delete y.entryId; return y }) } : x)) : b.entries.filter(x => x.id !== e.id)) : b.entries
  const choHuy = stepIndex('loi', 'choHuy')
  return {
    pool,
    batches: state.batches.map(x => (x.id === batchId ? { ...x, items, entries } : x)),
    cases: e?.caseId && !left.length ? state.cases.map(c => (c.id === e.caseId && c.batchId === batchId ? { ...c, step: choHuy, stepAt: now.toISOString(), batchId: null } : c)) : state.cases,
  }
}

// Đối tượng "phiếu" đúng dạng HangHuyPapers / exportHangHuyPhieu cần, dựng từ 1 đợt huỷ.
export function batchAsHuyPhieu(b) {
  return {
    kho: b.kho, soPhieu: b.no, khoXuat: b.khoXuat, form: b.form,
    items: b.items.map(it => ({ ...it, thucHuy: it.soLuong })),
  }
}

// Đối tượng "slip" đúng dạng XacMinhPaper của tab Nhập trả lại cần, dựng từ 1 hồ sơ khách trả.
export function caseAsReturnSlip(c) {
  const f = c.form || {}
  const rows = c.items.filter(it => it.maHang || it.tenHang)
  return {
    khachHang: c.khachHang,
    pdf: { mau: c.kho === 'DTP' ? 'UPHARMA' : 'CPC1HN', benMua: { ten: c.khachHang }, items: rows.map(it => ({ ten: it.tenHang, dvt: it.dvt, soLuong: it.soLuong ?? '' })) },
    form: {
      xmNgay: f.xmNgay, xmGio: f.xmGio, xmKeToan: f.keToan, xmDiaDiem: 'CN.Hồ Chí Minh', xmYKien: f.yKien,
      xmTinhTrang: defaultTinhTrang(c), xmKetQua: 'Kiểm tra hàng đúng lô, đúng hạn dùng, đúng số lượng.',
      items: rows.map(it => ({ soLo: it.soLo, hanDung: it.hanDung, quyCach: it.quyCach, tinhTrang: it.tinhTrang })),
    },
  }
}

// Gắn kết quả đọc file biên bản / hoá đơn (readReturnPdf) vào hồ sơ đã có: Biên bản trả lại hàng lấy theo file (Bên
// A / B / C, lý do, mẫu…), nhưng giữ các ô kho đã tự điền (số / ký hiệu / ngày hoá đơn); khách hàng chỉ điền khi đang
// trống; đơn giá điền vào dòng hàng cùng vị trí khi dòng đó chưa có đơn giá.
export function applyParsedReturn(c, parsed) {
  const old = c.traHang?.form || {}
  const keep = Object.fromEntries(['soHD', 'kyHieu', 'ngayHD', 'mst'].filter(k => old[k]).map(k => [k, old[k]]))
  const traHang = { ...parsed.traHang, form: { ...parsed.traHang.form, ...keep }, ...(c.traHang?.extraHD?.length ? { extraHD: c.traHang.extraHD } : {}) }
  const items = c.items.map((it, i) => {
    const p = parsed.items?.[i]
    return p && (it.donGia === null || it.donGia === undefined || it.donGia === '') && p.donGia != null ? { ...it, donGia: p.donGia } : it
  })
  return { ...c, khachHang: c.khachHang || parsed.khachHang || '', traHang, items }
}

// Hoá đơn của Biên bản trả lại hàng: HĐ 1 ở traHang.form (soHD, kyHieu, ngayHD), hoá đơn thêm ở traHang.extraHD.
// Khách có nhiều hoá đơn: mỗi hoá đơn 1 BB trả hàng (dòng hàng gán hoá đơn qua item.hdIdx, mặc định HĐ 1), BB xác minh chung.
export const invoicesOf = th => (th ? [{ soHD: th.form?.soHD || '', kyHieu: th.form?.kyHieu || '', ngayHD: th.form?.ngayHD || '' }, ...(th.extraHD || [])] : [])
export const itemHdIdx = (it, n) => { const i = Number(it?.hdIdx) || 0; return i > 0 && i < n ? i : 0 }

// Phiếu đầy đủ (Biên bản trả lại hàng + BB xác minh) đúng dạng tab Nhập trả lại — dùng cho bản xem trước biên bản
// trả hàng và nút xuất Word (exportReturnSlipDocs). Chỉ hồ sơ khách từ chối nhận (có traHang).
// hdIdx: chỉ lấy dòng hàng của hoá đơn đó (số / ký hiệu / ngày theo hoá đơn đó); bỏ trống: mọi dòng, hoá đơn 1.
export function caseReturnSlip(c, hdIdx = null) {
  if (!c.traHang) return null
  const inv = invoicesOf(c.traHang)
  const cc = hdIdx === null ? c : { ...c, items: c.items.filter(it => itemHdIdx(it, inv.length) === hdIdx) }
  const xm = caseAsReturnSlip(cc)
  const src = { ...c.traHang.pdf, benMua: { ...(c.traHang.pdf.benMua || {}), ten: c.khachHang || c.traHang.pdf.benMua?.ten || '' } }
  const priced = recalcManualPdf({ ...src, items: cc.items.filter(it => it.maHang || it.tenHang).map(it => ({ ten: it.tenHang, dvt: it.dvt, soLuong: it.soLuong ?? 0, soLo: it.soLo, donGia: it.donGia ?? 0 })) })
  return {
    maPhieu: c.soDon, khachHang: c.khachHang,
    pdf: { ...priced, bangChu: src.manual || hdIdx !== null ? priced.bangChu : (src.bangChu || priced.bangChu) },
    form: { ...c.traHang.form, ...(hdIdx !== null ? inv[hdIdx] : {}), ...xm.form, xmMau: c.kho === 'DTP' ? 'U' : 'C' },
  }
}
// Tải thêm 1 file hoá đơn / biên bản cho hồ sơ đã có hàng: thêm 1 hoá đơn mới (số / ký hiệu / ngày đọc được từ file)
// và nối các dòng hàng của file vào hồ sơ, gán cho hoá đơn mới. Hồ sơ còn trống (chưa có hàng, chưa có số hoá đơn)
// thì file đó thành hoá đơn 1. Trả về { c, hdIdx, n } — hdIdx: hoá đơn vừa thêm, n: số dòng hàng thêm.
export function addInvoiceFromParsed(c, parsed) {
  const has = it => it.maHang || it.tenHang
  const items = (parsed.items || []).filter(has)
  const th = c.traHang || newTraHang({ khachHang: c.khachHang })
  const pf = parsed.traHang?.form || {}
  if (!c.items.some(has) && !th.form?.soHD) {
    const next = applyParsedReturn({ ...c, traHang: th }, parsed)
    return { c: { ...next, items: items.length ? items : c.items }, hdIdx: 0, n: items.length }
  }
  const hdIdx = invoicesOf(th).length
  const extraHD = [...(th.extraHD || []), { soHD: pf.soHD || '', kyHieu: pf.kyHieu || th.form?.kyHieu || '', ngayHD: pf.ngayHD || '' }]
  return {
    c: { ...c, traHang: { ...th, extraHD }, items: [...c.items.filter(has), ...items.map(it => ({ ...it, hdIdx, tinhTrang: it.tinhTrang || defaultTinhTrang(c) }))] },
    hdIdx, n: items.length,
  }
}

// Các BB trả hàng của hồ sơ: 1 hoá đơn → 1 bản như cũ; nhiều hoá đơn → mỗi hoá đơn 1 bản.
export function caseReturnSlips(c) {
  if (!c.traHang) return []
  const n = invoicesOf(c.traHang).length
  return n < 2 ? [caseReturnSlip(c)] : Array.from({ length: n }, (_, i) => caseReturnSlip(c, i))
}

// Việc đang chờ 1 kế toán: hồ sơ ở bước kế toán + đợt huỷ ở bước kế toán.
export function ktPending({ cases, batches }, name) {
  return {
    cases: cases.filter(c => stepOfCase(c).kt && (c.keToan || DEFAULT_KE_TOAN) === name),
    batches: batches.filter(b => BATCH_STEPS[b.step].kt && (b.keToan || DEFAULT_KE_TOAN) === name),
  }
}

// ===== Link kế toán: trang riêng không đăng nhập (#ketoan=<mã>), qua Edge Function supabase/functions/ke-toan =====
// Kho giữ mã link của từng kế toán; app kho ghi sẵn bản rút gọn các việc đang chờ kế toán (hàng đợi) để hàm chỉ việc
// lọc theo tên. Kế toán bấm "Đã xong" thì hàm ghi 1 khoá riêng cho việc đó; app kho đọc, chuyển bước, rồi xoá khoá.
export const FLOWV2_KT_LINKS_KEY = 'flowv2_kt_links' // { "Tên kế toán": "mã link" }
export const FLOWV2_KT_QUEUE_KEY = 'flowv2_kt_queue'
export const KT_DONE_PREFIX = 'flowv2_ktdone:'

const ktRows = items => items.filter(it => it.maHang || it.tenHang)
  .map(it => ({ maHang: it.maHang || '', tenHang: it.tenHang || '', soLo: it.soLo || '', hanDung: it.hanDung || '', soLuong: it.soLuong ?? null, dvt: it.dvt || '' }))

// Việc đang chờ kế toán (mọi kế toán), chỉ gồm thông tin kế toán cần để làm phiếu. papers: dữ liệu dựng lại đúng các
// biên bản kho đã lập trong app (cùng mẫu với màn xem trước / in của kho) để trang kế toán hiện biên bản.
export function ktQueue({ cases, batches }) {
  return [
    ...cases.filter(c => stepOfCase(c).kt).map(c => {
      const hd = c.traHang?.form
      // giống màn hồ sơ: khách từ chối nhận mà hồ sơ cũ chưa có phần biên bản trả hàng thì dựng mẫu nội bộ mặc định
      const traHang = c.traHang || (hasNoiBo(c) ? newTraHang({ khachHang: c.khachHang, keToan: c.form?.keToan }, new Date(c.createdAt || c.stepAt || Date.now())) : null)
      return {
        kind: 'case', id: c.id, keToan: c.keToan || DEFAULT_KE_TOAN, kho: c.kho, viec: 'Nhập trả lại (phiếu nhập + hoá đơn)',
        loai: CASE_FLOWS[c.kind].short, khachHang: c.khachHang || '', so: c.soDon || '',
        hoaDon: hd?.soHD ? { so: hd.soHD, kyHieu: hd.kyHieu || '', ngay: hd.ngayHD || '' } : null,
        hoaDons: invoicesOf(c.traHang).filter(x => x.soHD).map(x => ({ so: x.soHD, kyHieu: x.kyHieu || '', ngay: x.ngayHD || '' })),
        since: c.stepAt, items: ktRows(c.items),
        papers: { xm: caseAsReturnSlip(c), th: traHang ? caseReturnSlip({ ...c, traHang }) : null, ths: traHang ? caseReturnSlips({ ...c, traHang }) : [] },
      }
    }),
    ...batches.filter(b => BATCH_STEPS[b.step]?.kt).map(b => ({
      kind: 'batch', id: b.id, keToan: b.keToan || DEFAULT_KE_TOAN, kho: b.kho, viec: 'Xuất huỷ khỏi phần mềm',
      loai: 'Đợt huỷ', khachHang: '', so: b.no, hoaDon: null, since: b.stepAt, items: ktRows(b.items),
      papers: { huy: batchAsHuyPhieu(b), keToan: b.form?.keToan || b.keToan || DEFAULT_KE_TOAN },
    })),
  ]
}

// Áp các lần kế toán bấm "Đã xong" trên link ({ kind, id, by, at }): việc còn ở bước kế toán thì sang bước kế, ghi tên
// kế toán + giờ bấm; việc kho đã tự xác nhận / đã lùi bước thì bỏ qua. applied: các việc đã chuyển (kèm nhãn để báo).
export function applyKtDone(state, done) {
  let s = state
  const applied = []
  for (const d of done) {
    const at = d?.at && !Number.isNaN(new Date(d.at).getTime()) ? new Date(d.at) : new Date()
    const opts = { ktBy: `${d?.by || 'Kế toán'} (bấm trên link kế toán)` }
    if (d?.kind === 'case') {
      const c = s.cases.find(x => x.id === d.id)
      if (!c || !stepOfCase(c).kt) continue
      s = { ...s, ...advanceCase(s, d.id, opts, at) }
      applied.push({ ...d, label: c.khachHang || c.soDon || 'Hồ sơ khách trả' })
    } else if (d?.kind === 'batch') {
      const b = s.batches.find(x => x.id === d.id)
      if (!b || !BATCH_STEPS[b.step].kt) continue
      s = { ...s, ...advanceBatch(s, d.id, opts, at) }
      applied.push({ ...d, label: `đợt huỷ ${b.no}` })
    }
  }
  return { ...s, applied }
}

// Mã link ngẫu nhiên 32 ký tự (base64url), đủ dài để không đoán được.
export function newKtToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(24))
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
// Theo đường gốc của app (Vercel "/", GitHub Pages "/Huyen-Duong/").
export const ktLinkUrl = (token, origin = window.location.origin, base = import.meta.env.BASE_URL || '/') => `${origin}${base}#ketoan=${token}`

// "22/08/2029", "22-08-29", "2029-08-22" → "2029-08-22"; không đọc được → null.
export function parseDateText(text) {
  const t = String(text || '').trim()
  let y, m, d
  let mm = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(t)
  if (mm) [, y, m, d] = mm
  else {
    mm = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/.exec(t)
    if (!mm) return null
    ;[, d, m, y] = mm
    if (y.length === 2) y = `20${y}`
  }
  const dt = new Date(Number(y), Number(m) - 1, Number(d))
  if (dt.getMonth() !== Number(m) - 1 || dt.getDate() !== Number(d)) return null
  return `${y}-${pad2(m)}-${pad2(d)}`
}
export const fmtDateVi = iso => { const [y, m, d] = String(iso || '').slice(0, 10).split('-'); return d ? `${d}/${m}/${y}` : '' }
export const fmtDateTimeVi = iso => { if (!iso) return ''; const d = new Date(iso); return `${pad2(d.getHours())}:${pad2(d.getMinutes())} ${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}` }

// ===== Xử lý khác cho mục Chờ huỷ (gửi thẳng nhà máy / thay vỏ bán lại) =====
// Chuyển các dòng hàng (rowIds) của 1 mục Chờ huỷ sang cách xử lý route. Chuyển hết dòng thì mục rời Chờ huỷ và hồ sơ
// hàng lỗi liên quan sang "Đang …"; còn dòng ở lại thì hồ sơ vẫn chờ (dòng còn lại huỷ theo đợt hoặc xử lý sau).
export function moveToXuLy(state, entryId, rowIds, route, now = new Date()) {
  const e = state.pool.find(x => x.id === entryId)
  if (!e || !XU_LY[route]) return state
  const go = e.items.filter(it => rowIds.includes(it.rowId))
  if (!go.length) return state
  const stay = e.items.filter(it => !rowIds.includes(it.rowId))
  const iso = now.toISOString()
  const rec = { id: rid('xl'), kho: e.kho, route, src: e.src, caseId: e.caseId || null, entryId: e.id, who: e.who, items: go, pxk: e.pxk || null,
    ngay: '', so: '', step: 0, stepAt: iso, createdAt: iso }
  const dangHuy = stepIndex('loi', 'dangHuy')
  return {
    pool: stay.length ? state.pool.map(x => (x.id === e.id ? { ...x, items: stay } : x)) : state.pool.filter(x => x.id !== e.id),
    xuLy: [rec, ...(state.xuLy || [])],
    cases: !stay.length && e.caseId ? state.cases.map(c => (c.id === e.caseId && rawStep(c).k === 'choHuy' ? { ...c, step: dangHuy, stepAt: iso, xuLyRoute: route } : c)) : state.cases,
  }
}
const openXuLy = (list, caseId, exceptId) => list.some(x => x.caseId === caseId && x.id !== exceptId && x.step < XU_LY[x.route].steps.length - 1)
// Sang bước kế. Xong bước cuối: hồ sơ hàng lỗi liên quan sang Hoàn thành khi không còn dòng ở Chờ huỷ / mục khác đang xử lý.
export function advanceXuLy(state, id, now = new Date()) {
  const iso = now.toISOString()
  let doneRec = null
  const xuLy = (state.xuLy || []).map(x => {
    if (x.id !== id || x.step >= XU_LY[x.route].steps.length - 1) return x
    const next = { ...x, step: x.step + 1, stepAt: iso }
    if (next.step === XU_LY[x.route].steps.length - 1) doneRec = next
    return next
  })
  const xong = stepIndex('loi', 'xong')
  const cases = doneRec?.caseId && !state.pool.some(e => e.caseId === doneRec.caseId) && !openXuLy(xuLy, doneRec.caseId, doneRec.id)
    ? state.cases.map(c => (c.id === doneRec.caseId && rawStep(c).k === 'dangHuy' && !c.batchId ? { ...c, step: xong, stepAt: iso, xuLyRoute: doneRec.route } : c))
    : state.cases
  return { xuLy, cases }
}
// Lùi 1 bước (sửa nhầm); lùi khỏi bước cuối thì hồ sơ hàng lỗi đã hoàn thành vì mục này trở lại "Đang …".
export function backXuLy(state, id, now = new Date()) {
  const iso = now.toISOString()
  const rec = (state.xuLy || []).find(x => x.id === id)
  if (!rec || rec.step === 0) return { xuLy: state.xuLy || [], cases: state.cases }
  const wasDone = rec.step === XU_LY[rec.route].steps.length - 1
  const dangHuy = stepIndex('loi', 'dangHuy')
  return {
    xuLy: state.xuLy.map(x => (x.id === id ? { ...x, step: x.step - 1, stepAt: iso } : x)),
    cases: wasDone && rec.caseId ? state.cases.map(c => (c.id === rec.caseId && rawStep(c).k === 'xong' && !c.batchId ? { ...c, step: dangHuy, stepAt: iso } : c)) : state.cases,
  }
}
// Chọn nhầm cách xử lý (còn ở bước đầu): trả dòng hàng về Chờ huỷ (gộp lại mục cũ nếu còn), hồ sơ hàng lỗi về "Chờ huỷ".
export function undoXuLy(state, id, now = new Date()) {
  const rec = (state.xuLy || []).find(x => x.id === id)
  if (!rec || rec.step !== 0) return state
  const old = state.pool.find(e => e.id === rec.entryId)
  const pool = old
    ? state.pool.map(e => (e.id === old.id ? { ...e, items: [...e.items, ...rec.items] } : e))
    : [{ id: rec.entryId || rid('pool'), kho: rec.kho, src: rec.src, caseId: rec.caseId, who: rec.who, items: rec.items, addedAt: now.toISOString(), pxk: rec.pxk || null }, ...state.pool]
  const choHuy = stepIndex('loi', 'choHuy')
  return {
    pool,
    xuLy: state.xuLy.filter(x => x.id !== id),
    cases: rec.caseId ? state.cases.map(c => {
      if (c.id !== rec.caseId || c.batchId || rawStep(c).k !== 'dangHuy') return c
      const back = { ...c, step: choHuy, stepAt: now.toISOString() }
      delete back.xuLyRoute
      return back
    }) : state.cases,
  }
}
