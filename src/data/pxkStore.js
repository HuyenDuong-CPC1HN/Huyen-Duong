import { opsStore } from './workspace'
import { PXK_STORE_KEY } from '../utils/pxkReconcile'

// Dữ liệu mục "Đối chiếu sổ sách" theo từng chuyến nhập hàng (id chuyến ở goods_receipt_batches):
// { [batchId]: { phieus: [...], scan: { C, DTP, SO }, checked: [...], reasons: { 'kho:dòng': lý do } } }. Lưu ở ops_settings, tách khỏi dữ liệu tab cũ.
export const emptyPxkSession = () => ({ phieus: [], scan: { C: null, DTP: null, SO: null }, checked: [], reasons: {} })

export function readPxkStore() {
  try {
    const v = JSON.parse(opsStore.getItem(PXK_STORE_KEY) || '{}')
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {}
  } catch { return {} }
}

export function writePxkSession(batchId, session) {
  const all = readPxkStore()
  all[batchId] = session
  opsStore.setItem(PXK_STORE_KEY, JSON.stringify(all))
  return all
}

// Tên chuyến anh tự đặt: lưu trên chuyến (goods_receipt_batches, trường ten) — dùng chung tab Nhập hàng và Đối chiếu
// sổ sách. Bản trước lưu ở dữ liệu Đối chiếu (session.ten) → vẫn đọc được, đổi tên lần sau thì chuyển sang chuyến.
export function batchTen(batch, store = readPxkStore()) {
  return (batch?.ten || store[batch?.id]?.ten || '').trim()
}
export function writeBatchTen(id, ten) {
  try {
    const list = JSON.parse(opsStore.getItem('goods_receipt_batches') || '[]')
    if (Array.isArray(list)) {
      opsStore.setItem('goods_receipt_batches', JSON.stringify(list.map(b => {
        if (!b || b.id !== id) return b
        const next = { ...b }
        if (ten) next.ten = ten; else delete next.ten
        return next
      })))
    }
  } catch { /* dữ liệu hỏng: bỏ qua */ }
  const all = readPxkStore()
  if (all[id]?.ten !== undefined) {
    const rest = { ...all[id] }
    delete rest.ten
    all[id] = rest
    opsStore.setItem(PXK_STORE_KEY, JSON.stringify(all))
  }
  return all
}

export function readGoodsBatches() {
  try {
    const list = JSON.parse(opsStore.getItem('goods_receipt_batches') || '[]')
    return Array.isArray(list) ? list.filter(b => b && b.id) : []
  } catch { return [] }
}
