import { describe, expect, it } from 'vitest'
import { buildLuanChuyen } from '../luanChuyen'

// số liệu giả lập
const row = (maVatTu, maKho, maLo, hanDung, slXuat, tonCuoi, extra = {}) => ({ maVatTu, tenVatTu: `Hàng ${maVatTu}`, dvt: 'Ống', maKho, maLo, hanDung, slNhap: 0, slXuat, tonCuoi, ...extra })
const map = [
  { c: 'A00001', u: 'TH00001', k: 1, ten: 'Thuốc A', dvtU: 'Ống' },
  { c: 'B00002', u: 'TH00002', k: 10, ten: 'Thuốc B', dvtU: 'Ống' }, // 1 hộp C = 10 ống U
  { c: 'S00003', u: 'TH00003', k: 1, ten: 'Thuốc S', dvtU: 'Lọ' },
  { c: 'O00004', u: 'TH00004', k: 1, ten: 'Thuốc O', dvtU: 'Lọ' },
]
const now = new Date('2026-11-01T00:00:00')

describe('buildLuanChuyen — so sánh Kho C ↔ Kho DTP', () => {
  const rowsC = [
    row('A00001', '020101', 'L1', '2027-03-22', 0, 4800), // Kho C không bán, thừa
    row('A00001', '020102', 'L2', '2028-08-22', 0, 1200),
    row('B00002', '020101', 'B1', '2028-01-01', 30, 10), // 30 hộp = 300 ống / 30 ngày
    row('S00003', '020101', 'S1', '2027-06-30', 0, 380),
    row('O00004', '020101', 'O1', '2028-06-30', 100, 200),
    row('A00001', '020199', 'LX', '2028-01-01', 0, 9999), // kho không theo dõi: bỏ
    row('Z99999', '020101', 'Z1', '2028-01-01', 5, 5), // không có trong bảng quy đổi: bỏ
  ]
  const rowsD = [
    row('TH00001', '020105', 'D1', '2028-11-02', 5400, 3100), // DTP bán 5.400/30 ngày, tồn 3.100 (~0,6 tháng)
    row('TH00002', '020105', 'E1', '2027-05-14', 0, 1600),
    row('TH00003', '020105', 'S2', '2027-08-01', 0, 210),
    row('TH00004', '020105', 'O2', '2028-06-30', 100, 250),
  ]
  const res = buildLuanChuyen({ rowsC, rowsD, map, days: 30, now, hi: 6, lo: 2, tg: 3 })
  const by = u => res.find(r => r.u === u)

  it('kho thừa chuyển sang kho bán chạy: lô date gần nhất trước, đủ cho kho nhận bán 3 tháng', () => {
    const a = by('TH00001')
    expect(a).toMatchObject({ kind: 'go', dir: 'C→DTP', codesC: ['A00001'] })
    expect(a.c).toMatchObject({ xuat: 0, ton: 6000, du: Infinity, first: '2027-03-22' })
    // DTP cần 5.400 × 30,44/30 × 3 − 3.100 ≈ 13.338 nhưng Kho C chỉ có 6.000 (không bán, giữ 0) → chuyển hết, L1 trước
    expect(a.picks.map(p => [p.lo, p.sl])).toEqual([['L1', 4800], ['L2', 1200]])
    expect(a.sl).toBe(6000)
  })

  it('đổi đơn vị Kho C sang đơn vị U theo hệ số; chiều DTP → C', () => {
    const b = by('TH00002')
    expect(b.c).toMatchObject({ xuat: 300, ton: 100 })
    expect(b).toMatchObject({ kind: 'go', dir: 'DTP→C' })
    expect(b.picks[0].lo).toBe('E1')
  })

  it('cả 2 kho không bán → Cả 2 kho chậm; bán đều → Ổn; bỏ kho không theo dõi và mã chưa quy đổi', () => {
    expect(by('TH00003').kind).toBe('slow')
    expect(by('TH00004').kind).toBe('ok')
    expect(res.map(r => r.u).sort()).toEqual(['TH00001', 'TH00002', 'TH00003', 'TH00004'])
    expect(res[0].kind).toBe('go') // đề xuất chuyển lên đầu
  })

  it('bỏ lô kho nhận không bán kịp trước hạn', () => {
    const r = buildLuanChuyen({
      rowsC: [row('A00001', '020101', 'GAN', '2026-12-15', 0, 5000), row('A00001', '020101', 'XA', '2028-01-01', 0, 2000)],
      rowsD: [row('TH00001', '020105', 'D1', '2028-11-02', 1000, 100)], map, days: 30, now,
    })[0]
    expect(r.picks.map(p => p.lo)).toEqual(['XA']) // lô GAN còn 1,5 tháng, DTP bán 1.000/tháng không kịp 5.000
  })
})
