import { describe, expect, it } from 'vitest'
import { applyShipCod, emptyLedger, mergeUpload, shipCodKind, stAt, vdOn } from '../shipCod'
import { VAN_DE } from '../baoCaoTuanHcm'

// dữ liệu giả lập
const spx = (rows, info) => ({ slot: 'spx', hint: 'spx', info, rows })
const vtp = rows => ({ slot: 'vtpD', rows })
const r = (mvd, tt, lyDo = '', extra = {}) => ({ mvd, tt, lyDo, tinh: 'Tỉnh A', nn: 'Khách A', ngay: '2026-12-12', ...extra })

describe('shipCod — sổ theo dõi đơn giao không thành công', () => {
  it('nhận đúng file: VTP-U (vtpD) và cod_SPX; SPX-U, VTP Kho C thì không', () => {
    expect(shipCodKind(vtp([]))).toBe('vtp')
    expect(shipCodKind(spx([]))).toBe('spx')
    expect(shipCodKind({ slot: 'spx', hint: 'spxD', rows: [] })).toBeNull()
    expect(shipCodKind({ slot: 'vtpC', rows: [] })).toBeNull()
  })

  it('thất bại hôm nay, hôm sau giao lại thành công: 1 đơn, giữ lịch sử, trạng thái cuối là Đã giao', () => {
    let L = mergeUpload(emptyLedger(), spx([r('SPX1', 'Chờ giao lại', 'Khách hẹn lại ngày giao'), r('SPX2', 'Đang giao')], '2026-12-13 09:00:00'), { dv: 'spx', at: '2026-12-13 09:00:00' })
    L = mergeUpload(L, spx([r('SPX1', 'Chờ giao lại', 'Khách hẹn lại ngày giao')], '2026-12-13 16:00:00'), { dv: 'spx', at: '2026-12-13 16:00:00' })
    expect(L.orders.SPX1.ev).toHaveLength(1) // cùng lý do, chưa có lần giao mới → không đếm thêm lượt
    L = mergeUpload(L, spx([r('SPX1', 'Đã giao hàng', '', { giao: '2026-12-14 10:20:00' })], '2026-12-14 18:00:00'), { dv: 'spx', at: '2026-12-14 18:00:00' })
    const o = L.orders.SPX1
    expect(o.giao).toBe('2026-12-14 10:20:00')
    expect(stAt(o, '2026-12-13 23:59:59')).toBe('fail')
    expect(stAt(o, '2026-12-14 23:59:59')).toBe('giao')
    expect(o.ev[0].ly).toBe('Khách hẹn lại ngày giao')
    expect(vdOn(o)).toBe(false) // chưa gắn cờ → không vào Vấn đề
    expect(L.ups).toHaveLength(3)
  })

  it('VTP-U: chỉ vận đơn người gửi HCM; hoàn ghi riêng và tự vào Vấn đề', () => {
    const L = mergeUpload(emptyLedger(), vtp([
      r('V1', 'Chờ phát lại', 'Không liên lạc được', { gui: 'Upharma - HCM', maDon: 'DH001' }),
      r('V2', 'Duyệt hoàn', 'Khách từ chối', { gui: 'Upharma - HCM' }),
      r('V3', 'Chờ phát lại', 'x', { gui: 'Upharma - Hà Nội' }),
    ]), { dv: 'vtp', at: '2026-12-15 08:00:00' })
    expect(Object.keys(L.orders).sort()).toEqual(['V1', 'V2'])
    expect(L.orders.V1.maDon).toBe('DH001')
    expect(stAt(L.orders.V2, '2026-12-15 08:00:00')).toBe('hoan')
    expect(vdOn(L.orders.V1)).toBe(false) // không chọn sẵn: chỉ đơn gắn cờ mới tính
    expect(vdOn({ ...L.orders.V1, vd: true })).toBe(true)
  })

  it('đơn hoàn gắn cờ của đơn tạo tuần trước, báo cáo chưa có dòng → vẫn thêm vào Vấn đề phát sinh', () => {
    let L = mergeUpload(emptyLedger(), spx([r('SPXH', 'Chờ giao lại', 'Khách từ chối nhận hàng', { ngay: '2026-12-08' })], '2026-12-10 09:00:00'), { dv: 'spx', at: '2026-12-10 09:00:00' })
    L = mergeUpload(L, spx([r('SPXH', 'Trả hàng', 'Khách từ chối nhận hàng', { ngay: '2026-12-08' })], '2026-12-14 09:00:00'), { dv: 'spx', at: '2026-12-14 09:00:00' })
    expect(applyShipCod([], L, { dv: 'spx', from: '2026-12-12', to: '2026-12-18' })).toHaveLength(0) // chưa gắn cờ → không tính
    L = { ...L, orders: { SPXH: { ...L.orders.SPXH, vd: true } } }
    const out = applyShipCod([], L, { dv: 'spx', from: '2026-12-12', to: '2026-12-18' })
    expect(out).toHaveLength(1)
    expect(out[0]).toMatchObject({ nhom: VAN_DE[1] }) // Hàng hoá — Thất lạc / Hoàn
    expect(out[0].web[0]).toMatchObject({ mvd: 'SPXH', vanDe: 'Khách từ chối nhận hàng' })
    expect(applyShipCod([], L, { dv: 'spx', from: '2026-12-19', to: '2026-12-25' })).toHaveLength(0) // tuần sau không lặp lại
  })

  it('sổ tự bỏ đơn tạo quá 30 ngày', () => {
    let L = mergeUpload(emptyLedger(), spx([r('SPXOLD', 'Chờ giao lại', 'x', { ngay: '2026-11-14' }), r('SPXNEW', 'Chờ giao lại', 'x', { ngay: '2026-11-16' })], '2026-12-15 08:00:00'), { dv: 'spx', at: '2026-12-15 08:00:00' })
    expect(Object.keys(L.orders)).toEqual(['SPXNEW'])
    L = mergeUpload(L, spx([], '2026-12-17 08:00:00'), { dv: 'spx', at: '2026-12-17 08:00:00' })
    expect(Object.keys(L.orders)).toEqual([])
  })

  it('phủ lên Vấn đề phát sinh: đổi lý do theo kết quả gọi khách, ẩn đơn chưa gắn cờ, thêm đơn gắn cờ', () => {
    let L = mergeUpload(emptyLedger(), spx([r('SPX1', 'Chờ giao lại', 'Không liên lạc được người nhận'), r('SPX2', 'Chờ giao lại', 'Sai địa chỉ'), r('SPX3', 'Đã giao hàng', '', { giao: '2026-12-13 08:00:00' })], '2026-12-13 09:00:00'), { dv: 'spx', at: '2026-12-13 09:00:00' })
    L = { ...L, orders: { ...L.orders, SPX1: { ...L.orders.SPX1, kq: { 1: 'Khách hẹn giao lại' }, vd: true }, SPX2: { ...L.orders.SPX2 }, SPX3: { ...L.orders.SPX3, vd: true } } }
    const vanDe = [{ nhom: VAN_DE[3], rows: [], web: [
      { kien: 'K1', mvd: 'SPX1', vanDe: 'Không liên lạc được người nhận', src: 'spx' },
      { kien: 'K2', mvd: 'SPX2', vanDe: 'Sai địa chỉ', src: 'spx' },
      { kien: 'K9', mvd: 'SPX9', vanDe: 'Khác', src: 'spx' },
    ] }]
    const out = applyShipCod(vanDe, L, { dv: 'spx', from: '2026-12-12', to: '2026-12-18' })
    const flat = out.flatMap(g => g.web.map(x => ({ ...x, nhom: g.nhom })))
    expect(flat.find(x => x.mvd === 'SPX1')).toMatchObject({ vanDe: 'Khách hẹn giao lại', nhom: VAN_DE[2] }) // chuyển nhóm Thời gian nhận hàng
    expect(flat.find(x => x.mvd === 'SPX2').codAn).toBe(true) // chưa gắn cờ → ẩn
    expect(flat.find(x => x.mvd === 'SPX9').vanDe).toBe('Khác') // đơn ngoài sổ giữ nguyên
    expect(flat.find(x => x.mvd === 'SPX3')).toMatchObject({ kien: 'COD-SPX3', cod: true })
    expect(applyShipCod(vanDe, L, { dv: 'vtp', from: '2026-12-12', to: '2026-12-18' })[0].web).toHaveLength(3) // luồng khác không đụng
  })
})
