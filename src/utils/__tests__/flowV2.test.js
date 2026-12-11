import { describe, expect, it } from 'vitest'
import {
  newTraHang, addInvoiceFromParsed, addToBatch, caseReturnSlips, advanceBatch, advanceCase, applyKtDone, backBatch, backCase, batchAsHuyPhieu, caseAsReturnSlip, dissolveBatch, ktLinkUrl, ktPending,
  ktQueue, makeBatch, newCase, newItem, newKtToken, newPsEntry, nextBatchNo, parseDateText, stepIndex, stepOfCase,
  moveToXuLy, advanceXuLy, backXuLy, undoXuLy, removeBatchItem,
} from '../flowV2'

const now = new Date('2026-10-14T08:00:00')
const st = (over = {}) => ({ cases: [], pool: [], batches: [], ...over })
const goTo = (state, id, k) => {
  let s = state
  while (stepOfCase(s.cases.find(c => c.id === id)).k !== k) s = { ...s, ...advanceCase(s, id, {}, now) }
  return s
}

describe('Hàng trả & huỷ — hồ sơ khách trả', () => {
  it('hàng nguyên vẹn: tình trạng mặc định "Hàng nguyên vẹn"; bước kế toán ghi người xác nhận, xong sang Hoàn thành', () => {
    const c = newCase({ kind: 'tra', sub: 'daNhan', kho: 'DTP', items: [newItem({ maHang: 'Z00330', tenHang: 'Zensalbu', soLuong: 13 })] }, now)
    expect(c.items[0].tinhTrang).toBe('Hàng nguyên vẹn')
    let s = goTo(st({ cases: [c] }), c.id, 'ktNhap')
    s = { ...s, ...advanceCase(s, c.id, { ktBy: 'Lưu Thị Thuỳ' }, now) }
    const done = s.cases[0]
    expect(stepOfCase(done).k).toBe('banTiep')
    expect(done.ktDone.by).toBe('Lưu Thị Thuỳ')
    expect(s.pool).toHaveLength(0)
  })

  it('hàng lỗi: xong bước đổi hàng thì tự vào Chờ huỷ đúng kho; lùi lại thì rút khỏi Chờ huỷ', () => {
    const c = { ...newCase({ kind: 'loi', kho: 'C', khachHang: 'Nhà thuốc Linh Hà', items: [newItem({ maHang: 'A00977', tenHang: 'Actiso', soLuong: 2 })] }, now), loiLyDo: 'Gãy ống' }
    let s = goTo(st({ cases: [c] }), c.id, 'choHuy')
    expect(s.pool).toHaveLength(1)
    expect(s.pool[0]).toMatchObject({ kho: 'C', src: 'loi', caseId: c.id, who: 'Nhà thuốc Linh Hà' })
    s = { ...s, ...backCase(s, c.id, now) }
    expect(stepOfCase(s.cases[0]).k).toBe('doiHang')
    expect(s.pool).toHaveLength(0)
  })
})

describe('Hàng trả & huỷ — Chờ huỷ và đợt huỷ', () => {
  const loiCase = () => newCase({ kind: 'loi', kho: 'C', khachHang: 'PK An Bình', items: [newItem({ maHang: 'A01264', tenHang: 'Ambroxen', soLuong: 5, tinhTrang: 'Có cặn' })] }, now)

  it('gom hàng lỗi khách trả + hàng phát sinh cùng kho vào 1 đợt; hàng kho khác không lọt vào', () => {
    const c = loiCase()
    let s = goTo(st({ cases: [c] }), c.id, 'choHuy')
    const ps = newPsEntry({ kho: 'C', loai: 'Hàng cận date', items: [{ maHang: 'B01767', tenHang: 'Bupi', soLuong: 670 }, { maHang: '', tenHang: '' }] }, now)
    const psDtp = newPsEntry({ kho: 'DTP', items: [{ maHang: 'Z00330', tenHang: 'Zensalbu', soLuong: 20 }] }, now)
    expect(ps.items).toHaveLength(1) // dòng trống bị bỏ
    expect(ps.items[0].tinhTrang).toBe('Hàng cận date')
    s = { ...s, pool: [ps, psDtp, ...s.pool] }
    const r = makeBatch(s, 'C', s.pool.map(e => e.id), now)
    s = { ...s, ...r }
    expect(s.batches).toHaveLength(1)
    expect(s.batches[0].no).toBe('ĐH-C-1026-01')
    expect(s.batches[0].items.map(it => it.maHang)).toEqual(['B01767', 'A01264'])
    expect(s.pool.map(e => e.kho)).toEqual(['DTP'])
    expect(stepOfCase(s.cases[0]).k).toBe('dangHuy')
    expect(s.cases[0].batchId).toBe(r.batchId)
  })

  it('đợt xong thì mọi hồ sơ hàng lỗi trong đợt sang Huỷ xong; lùi đợt thì hồ sơ về Đang huỷ', () => {
    const c = loiCase()
    let s = goTo(st({ cases: [c] }), c.id, 'choHuy')
    s = { ...s, ...makeBatch(s, 'C', [s.pool[0].id], now) }
    const id = s.batches[0].id
    s = { ...s, ...advanceBatch(s, id, {}, now) } // → ký
    s = { ...s, ...advanceBatch(s, id, {}, now) } // → kế toán
    expect(ktPending(s, 'Lưu Thị Thuỳ').batches).toHaveLength(1)
    s = { ...s, ...advanceBatch(s, id, { ktBy: 'Lưu Thị Thuỳ' }, now) }
    expect(s.batches[0].ktDone.by).toBe('Lưu Thị Thuỳ')
    expect(stepOfCase(s.cases[0]).k).toBe('xong')
    s = { ...s, ...backBatch(s, id, now) }
    expect(stepOfCase(s.cases[0]).k).toBe('dangHuy')
    expect(s.batches[0].ktDone).toBeNull()
  })

  it('huỷ đợt khi còn lập biên bản: các mục về lại Chờ huỷ, hồ sơ về Chờ huỷ', () => {
    const c = loiCase()
    let s = goTo(st({ cases: [c] }), c.id, 'choHuy')
    s = { ...s, ...makeBatch(s, 'C', [s.pool[0].id], now) }
    s = { ...s, ...dissolveBatch(s, s.batches[0].id, now) }
    expect(s.batches).toHaveLength(0)
    expect(s.pool).toHaveLength(1)
    expect(s.cases[0].step).toBe(stepIndex('loi', 'choHuy'))
  })

  it('số đợt tăng dần trong tháng theo từng kho', () => {
    expect(nextBatchNo([{ no: 'ĐH-C-1026-01' }, { no: 'ĐH-C-1026-03' }, { no: 'ĐH-DTP-1026-07' }], 'C', now)).toBe('ĐH-C-1026-04')
    expect(nextBatchNo([], 'DTP', now)).toBe('ĐH-DTP-1026-01')
  })
})

describe('Hàng trả & huỷ — dựng dữ liệu cho mẫu biên bản cũ', () => {
  it('đợt huỷ → phiếu cho HangHuyPapers: thực huỷ = số lượng', () => {
    const p = batchAsHuyPhieu({ kho: 'DTP', no: 'ĐH-DTP-1026-01', khoXuat: '020105', form: { soBB: '3' }, items: [{ maHang: 'X', soLuong: 4 }] })
    expect(p).toMatchObject({ kho: 'DTP', soPhieu: 'ĐH-DTP-1026-01', khoXuat: '020105', items: [{ maHang: 'X', thucHuy: 4 }] })
  })
  it('hồ sơ → slip cho BB xác minh của tab Nhập trả lại: đúng mẫu theo kho', () => {
    const c = newCase({ kind: 'tra', kho: 'DTP', khachHang: 'NT A', items: [newItem({ tenHang: 'Zensalbu', soLo: 'L1', soLuong: 3, dvt: 'ONG' })] }, now)
    const slip = caseAsReturnSlip(c)
    expect(slip.pdf.mau).toBe('UPHARMA')
    expect(slip.pdf.items[0]).toEqual({ ten: 'Zensalbu', dvt: 'ONG', soLuong: 3 })
    expect(slip.form.items[0]).toMatchObject({ soLo: 'L1', tinhTrang: 'Hàng nguyên vẹn' })
  })
  it('đọc ngày dạng chữ', () => {
    expect(parseDateText('22/08/2029')).toBe('2029-08-22')
    expect(parseDateText('22.08.29')).toBe('2029-08-22')
    expect(parseDateText('31/02/2029')).toBeNull()
  })
})

describe('Hàng trả & huỷ — Biên bản trả lại hàng của hồ sơ khách từ chối nhận', () => {
  it('mặc định mẫu nội bộ, lý do mặc định, dòng hàng + thành tiền lấy từ hồ sơ; mẫu xác minh theo kho', async () => {
    const { caseReturnSlip } = await import('../flowV2')
    const c = newCase({ kind: 'tra', sub: 'tuChoi', kho: 'DTP', khachHang: 'BV A', items: [newItem({ tenHang: 'Zencombi', dvt: 'ONG', soLuong: 100, donGia: 12000, soLo: '010226' }), newItem()] }, now)
    const slip = caseReturnSlip(c)
    expect(slip.pdf.mau).toBe('NOIBO')
    expect(slip.pdf.lyDo).toMatch(/phát hiện sai sót/)
    expect(slip.pdf.items).toHaveLength(1) // dòng trống bị bỏ
    expect(slip.pdf.tongTien).toBe(1200000)
    expect(slip.form).toMatchObject({ benA: 'Lưu Thị Thuỳ', benB: 'Dương Thị Ngọc Huyền', xmMau: 'U' })
    expect(newCase({ kind: 'tra', sub: 'daNhan' }, now).traHang).toBeUndefined()
  })
})

describe('Hàng trả & huỷ — bỏ bước Tiếp nhận', () => {
  it('hồ sơ mới vào thẳng Lập BB xác minh; hồ sơ lưu từ bản cũ lùi chỉ số bước cho khớp', async () => {
    const { migrateCase } = await import('../flowV2')
    const c = newCase({ kind: 'loi', kho: 'C' })
    expect(stepOfCase(c).k).toBe('xmNhap')
    expect(migrateCase(c)).toBe(c)
    const old = { ...c, flowVer: undefined }
    expect(migrateCase({ ...old, step: 0 })).toMatchObject({ step: 0, flowVer: 2 }) // đang Tiếp nhận → Lập BB xác minh
    expect(stepOfCase(migrateCase({ ...old, step: 3 })).k).toBe('phieuNhap') // bản cũ: 3 = Nhập lại kho
  })
})

describe('Hàng trả & huỷ — cột Hoàn thành theo tháng', () => {
  it('lấy tháng hoàn thành từ lúc vào bước cuối, danh sách tháng luôn có tháng hiện tại', async () => {
    const { CASE_FLOWS, doneMonth, doneMonthOptions, fmtMonthVi } = await import('../flowV2')
    const c = newCase({ kind: 'tra', sub: 'daNhan', kho: 'C' })
    const done = { ...c, step: CASE_FLOWS.tra.steps.length - 1, stepAt: new Date(2026, 8, 20, 10).toISOString() }
    expect(doneMonth(c)).toBe('')
    expect(doneMonth(done)).toBe('2026-09')
    expect(doneMonthOptions([c, done], new Date(2026, 9, 15))).toEqual(['2026-10', '2026-09'])
    expect(fmtMonthVi('2026-09')).toBe('Tháng 9/2026')
  })
})

describe('Hàng trả & huỷ — chọn ngày hoàn thành khi kho bấm muộn', () => {
  it('bấm Hoàn thành kèm ngày kế toán làm xong: ghi đúng ngày đó (tháng cũ vẫn vào đúng tháng); chọn ngày tự do kể cả ngày sau; sửa lại được sau', async () => {
    const { dayAt, doneMonth, setDoneDate, toIsoDate } = await import('../flowV2')
    const c = newCase({ kind: 'tra', sub: 'daNhan', kho: 'C' }, now)
    let s = goTo(st({ cases: [c] }), c.id, 'ktNhap')
    s = { ...s, ...advanceCase(s, c.id, { ktBy: 'Kho xác nhận', doneAt: '2026-09-30' }, now) }
    const done = s.cases[0]
    expect(stepOfCase(done).col).toBe(4) // cột Hoàn thành
    expect(toIsoDate(new Date(done.stepAt))).toBe('2026-09-30')
    expect(toIsoDate(new Date(done.ktDone.at))).toBe('2026-09-30')
    expect(doneMonth(done)).toBe('2026-09')
    expect(toIsoDate(dayAt('2026-12-01', now))).toBe('2026-12-01') // ngày sau hôm nay: chọn tự do
    expect(dayAt('2026-13-45x', now)).toBe(now) // ngày sai: lấy lúc bấm
    expect(dayAt('2026-10-14', now)).toBe(now) // hôm nay: lấy giờ bấm
    s = { ...s, ...setDoneDate(s, 'case', c.id, '2026-10-02', now) }
    expect(toIsoDate(new Date(s.cases[0].stepAt))).toBe('2026-10-02')
    expect(toIsoDate(new Date(setDoneDate(s, 'case', c.id, '2027-01-01', now).cases[0].stepAt))).toBe('2027-01-01')
    expect(setDoneDate(s, 'case', c.id, 'sai', now)).toEqual({})
  })

  it('đợt huỷ: chọn ngày xuất huỷ xong thì đợt và các hồ sơ trong đợt cùng ngày đó', async () => {
    const { setDoneDate, toIsoDate } = await import('../flowV2')
    const c = newCase({ kind: 'loi', kho: 'C', khachHang: 'PK An Bình', items: [newItem({ maHang: 'A01264', tenHang: 'Ambroxen', soLuong: 5 })] }, now)
    let s = goTo(st({ cases: [c] }), c.id, 'choHuy')
    const r = makeBatch(s, 'C', s.pool.map(e => e.id), now)
    s = { ...s, ...r }
    s = { ...s, ...advanceBatch(s, r.batchId, {}, now) }
    s = { ...s, ...advanceBatch(s, r.batchId, {}, now) }
    s = { ...s, ...advanceBatch(s, r.batchId, { ktBy: 'Kho xác nhận', doneAt: '2026-10-05' }, now) }
    expect(toIsoDate(new Date(s.batches[0].stepAt))).toBe('2026-10-05')
    expect(toIsoDate(new Date(s.cases[0].stepAt))).toBe('2026-10-05')
    s = { ...s, ...setDoneDate(s, 'batch', r.batchId, '2026-10-07', now) }
    expect(toIsoDate(new Date(s.batches[0].stepAt))).toBe('2026-10-07')
    expect(toIsoDate(new Date(s.cases[0].stepAt))).toBe('2026-10-07')
  })
})

describe('Hàng trả & huỷ — link kế toán', () => {
  const traAtKt = (keToan = 'Trần Thị Ái Lâm') => {
    const c = { ...newCase({ kind: 'tra', sub: 'daNhan', kho: 'DTP', khachHang: 'Nhà thuốc Hải Phong', soDon: 'DU262/058586', items: [newItem({ maHang: 'TH0089', tenHang: 'Tobrameson', soLo: '021025', hanDung: '2027-10-19', soLuong: 20, dvt: 'LO' }), newItem()] }, now), keToan }
    return goTo(st({ cases: [c] }), c.id, 'ktNhap')
  }

  it('hàng đợi chỉ gồm việc đang ở bước kế toán, dòng hàng rút gọn, bỏ dòng trống', () => {
    const s = traAtKt()
    const other = newCase({ kind: 'tra', sub: 'daNhan', khachHang: 'Chưa tới kế toán' }, now)
    const q = ktQueue({ ...s, cases: [...s.cases, other] })
    expect(q).toHaveLength(1)
    expect(q[0]).toMatchObject({ kind: 'case', id: s.cases[0].id, keToan: 'Trần Thị Ái Lâm', kho: 'DTP', khachHang: 'Nhà thuốc Hải Phong', so: 'DU262/058586', viec: 'Nhập trả lại (phiếu nhập + hoá đơn)' })
    expect(q[0].items).toEqual([{ maHang: 'TH0089', tenHang: 'Tobrameson', soLo: '021025', hanDung: '2027-10-19', soLuong: 20, dvt: 'LO' }])
    // dữ liệu dựng lại biên bản kho đã lập (BB xác minh; khách đã nhận rồi trả thì không có BB trả hàng nội bộ)
    expect(q[0].papers.xm).toEqual(caseAsReturnSlip(s.cases[0]))
    expect(q[0].papers.th).toBeNull()
  })

  it('đợt huỷ ở bước kế toán cũng vào hàng đợi', () => {
    const c = newCase({ kind: 'loi', kho: 'C', khachHang: 'PK An Bình', items: [newItem({ maHang: 'A01264', tenHang: 'Ambroxen', soLuong: 5 })] }, now)
    let s = goTo(st({ cases: [c] }), c.id, 'choHuy')
    s = { ...s, ...makeBatch(s, 'C', [s.pool[0].id], now) }
    const id = s.batches[0].id
    s = { ...s, ...advanceBatch(s, id, {}, now) }
    s = { ...s, ...advanceBatch(s, id, {}, now) }
    expect(ktQueue(s)).toEqual([expect.objectContaining({ kind: 'batch', id, so: 'ĐH-C-1026-01', viec: 'Xuất huỷ khỏi phần mềm' })])
  })

  it('áp "Đã xong": hồ sơ sang bước kế, ghi tên kế toán + giờ bấm; việc đã xong / không còn ở bước kế toán thì bỏ qua', () => {
    const s = traAtKt()
    const id = s.cases[0].id
    const at = '2026-10-23T09:15:00.000Z'
    const r = applyKtDone(s, [{ kind: 'case', id, by: 'Trần Thị Ái Lâm', at }, { kind: 'case', id: 'khong_co', by: 'X', at }])
    expect(stepOfCase(r.cases[0]).k).toBe('banTiep')
    expect(r.cases[0].ktDone).toEqual({ by: 'Trần Thị Ái Lâm (bấm trên link kế toán)', at })
    expect(r.applied).toEqual([expect.objectContaining({ id, label: 'Nhà thuốc Hải Phong' })])
    const again = applyKtDone(r, [{ kind: 'case', id, by: 'Trần Thị Ái Lâm', at }])
    expect(again.applied).toEqual([])
    expect(again.cases).toBe(r.cases)
  })

  it('mã link ngẫu nhiên 32 ký tự base64url, mỗi lần khác nhau; link dạng #ketoan=', () => {
    const a = newKtToken(), b = newKtToken()
    expect(a).toMatch(/^[A-Za-z0-9_-]{32}$/)
    expect(a).not.toBe(b)
    expect(ktLinkUrl(a, 'https://app.vn')).toBe(`https://app.vn/#ketoan=${a}`)
  })
})

describe('Hàng trả & huỷ — hạn dùng lỡ lưu dd/mm/yyyy', () => {
  it('đọc lại thành yyyy-mm-dd (mục Chờ huỷ và đợt huỷ)', async () => {
    const { opsStore } = await import('../../data/workspace')
    const { readFlowV2 } = await import('../../data/flowV2Store')
    opsStore.setItem('flowv2_pool', JSON.stringify([{ id: 'p1', kho: 'C', items: [{ maHang: 'A1', hanDung: '13/11/2026' }, { maHang: 'A2', hanDung: '2027-01-02' }] }]))
    opsStore.setItem('flowv2_batches', JSON.stringify([{ id: 'b1', kho: 'C', items: [{ maHang: 'A1', hanDung: '22/11/2026', tinhTrang: 'Hết date', huyKey: 'donC|A1|L|020101' }], entries: [] }]))
    const { pool, batches } = readFlowV2()
    expect(pool[0].items.map(it => it.hanDung)).toEqual(['2026-11-13', '2027-01-02'])
    expect(batches[0].items[0].hanDung).toBe('2026-11-22')
    expect(batches[0].items[0].tinhTrang).toBe('Hàng cận date')
  })
})

describe('addToBatch — thêm mục Chờ huỷ vào đợt đang lập biên bản', () => {
  it('rút mục khỏi Chờ huỷ, thêm dòng hàng vào đợt, hồ sơ hàng lỗi sang Đang huỷ; đợt đã qua bước lập BB thì không đổi', () => {
    const c = newCase({ kind: 'loi', kho: 'C', khachHang: 'NT An', items: [newItem({ maHang: 'A1', tenHang: 'Hàng A', soLuong: 2 })] }, now)
    let s = goTo(st({ cases: [c] }), c.id, 'choHuy')
    const ps = newPsEntry({ kho: 'C', items: [newItem({ maHang: 'B1', tenHang: 'Hàng B', soLuong: 5 })] }, now)
    const other = newPsEntry({ kho: 'DTP', items: [newItem({ maHang: 'D1', tenHang: 'Hàng D', soLuong: 1 })] }, now)
    s = { ...s, pool: [ps, other, ...s.pool] }
    const r1 = makeBatch(s, 'C', [ps.id], now)
    s = { ...s, ...r1 }
    const loiEntry = s.pool.find(e => e.caseId === c.id)
    const r2 = addToBatch(s, r1.batchId, [loiEntry.id, other.id], now)
    expect(r2.pool.map(e => e.id)).toEqual([other.id]) // mục khác kho giữ nguyên ở Chờ huỷ
    expect(r2.batches[0].items.map(it => it.maHang)).toEqual(['B1', 'A1'])
    expect(r2.batches[0].entries).toHaveLength(2)
    expect(stepOfCase(r2.cases[0]).k).toBe('dangHuy')
    expect(r2.cases[0].batchId).toBe(r1.batchId)
    const signed = { ...s, batches: s.batches.map(b => ({ ...b, step: 1 })) }
    expect(addToBatch(signed, r1.batchId, [loiEntry.id], now)).toBe(signed)
  })
})

describe('caseReturnSlips — khách nhiều hoá đơn', () => {
  it('1 hoá đơn: 1 BB như cũ; 2 hoá đơn: mỗi hoá đơn 1 BB, đúng dòng hàng, số / ngày hoá đơn, thành tiền riêng', () => {
    const c = newCase({ kind: 'tra', sub: 'tuChoi', kho: 'DTP', khachHang: 'NT An', items: [
      newItem({ tenHang: 'Hàng 1', soLuong: 2, donGia: 1000, soLo: 'A' }), newItem({ tenHang: 'Hàng 2', soLuong: 3, donGia: 2000, soLo: 'B', hdIdx: 1 }),
    ] }, now)
    expect(caseReturnSlips(c)).toHaveLength(1)
    expect(caseReturnSlips(c)[0].pdf.items).toHaveLength(2)
    const two = { ...c, traHang: { ...c.traHang, form: { ...c.traHang.form, soHD: '185695', ngayHD: '2026-12-04' }, extraHD: [{ soHD: '185700', kyHieu: '1C26TNT', ngayHD: '2026-12-05' }] } }
    const [a, b] = caseReturnSlips(two)
    expect(a.pdf.items.map(it => it.ten)).toEqual(['Hàng 1'])
    expect(a.form).toMatchObject({ soHD: '185695', ngayHD: '2026-12-04' })
    expect(b.pdf.items.map(it => it.ten)).toEqual(['Hàng 2'])
    expect(b.form).toMatchObject({ soHD: '185700', kyHieu: '1C26TNT', ngayHD: '2026-12-05' })
    expect(b.form.items.map(it => it.soLo)).toEqual(['B']) // số lô khớp dòng hàng của bản đó
  })
})

describe('addInvoiceFromParsed — tải thêm file hoá đơn', () => {
  const parsedOf = (soHD, names) => ({ khachHang: 'NT An', traHang: newTraHang({ khachHang: 'NT An', form: { soHD, kyHieu: '1C26TNT', ngayHD: '2026-12-02' } }), items: names.map(n => newItem({ tenHang: n, soLuong: 1 })) })
  it('hồ sơ đã có hàng: thêm HĐ mới (số / ký hiệu / ngày từ file), nối hàng của file và gán cho HĐ đó', () => {
    const c = { ...newCase({ kind: 'tra', sub: 'tuChoi', kho: 'DTP', khachHang: 'NT An', items: [newItem({ tenHang: 'Pred-new', soLuong: 2 })] }, now) }
    c.traHang = { ...c.traHang, form: { ...c.traHang.form, soHD: '9077' } }
    const r = addInvoiceFromParsed(c, parsedOf('9100', ['Hàng mới A', 'Hàng mới B']))
    expect(r).toMatchObject({ hdIdx: 1, n: 2 })
    expect(r.c.traHang.extraHD).toEqual([{ soHD: '9100', kyHieu: '1C26TNT', ngayHD: '2026-12-02' }])
    expect(r.c.items.map(it => [it.tenHang, it.hdIdx || 0])).toEqual([['Pred-new', 0], ['Hàng mới A', 1], ['Hàng mới B', 1]])
    expect(caseReturnSlips(r.c).map(sl => sl.pdf.items.length)).toEqual([1, 2])
  })
  it('hồ sơ còn trống: file thành HĐ 1', () => {
    const c = newCase({ kind: 'tra', sub: 'tuChoi', kho: 'DTP' }, now)
    const r = addInvoiceFromParsed(c, parsedOf('9077', ['Pred-new']))
    expect(r.hdIdx).toBe(0)
    expect(r.c.traHang.form.soHD).toBe('9077')
    expect(r.c.traHang.extraHD || []).toEqual([])
    expect(r.c.items.map(it => it.tenHang)).toEqual(['Pred-new'])
  })

  it('Chờ huỷ → gửi thẳng nhà máy / thay vỏ bán lại: tách dòng, hồ sơ hàng lỗi theo bước, xong / lùi / trả về', () => {
    const loiCase = () => newCase({ kind: 'loi', kho: 'C', khachHang: 'PK An Bình', items: [newItem({ maHang: 'A01264', tenHang: 'Ambroxen', soLuong: 5, tinhTrang: 'Có cặn' })] }, now)
    const c = loiCase()
    let s = goTo(st({ cases: [c] }), c.id, 'choHuy')
    const e = s.pool[0]
    const two = { ...e, items: [...e.items, { ...e.items[0], rowId: 'r2', soLo: 'L2' }] }
    s = { ...s, pool: [two], xuLy: [] }
    // chuyển 1 dòng sang thay vỏ: dòng kia ở lại Chờ huỷ, hồ sơ vẫn chờ huỷ
    s = { ...s, ...moveToXuLy(s, two.id, ['r2'], 'ban', now) }
    expect(s.pool[0].items.map(it => it.rowId)).toEqual([e.items[0].rowId])
    expect(s.xuLy[0]).toMatchObject({ route: 'ban', kho: 'C', caseId: c.id, step: 0, items: [{ soLo: 'L2' }] })
    expect(stepOfCase(s.cases[0]).k).toBe('choHuy')
    // dòng còn lại gửi thẳng nhà máy: mục rời Chờ huỷ, hồ sơ sang "Đang gửi thẳng nhà máy"
    s = { ...s, ...moveToXuLy(s, two.id, [e.items[0].rowId], 'nm', now) }
    expect(s.pool).toEqual([])
    expect(stepOfCase(s.cases[0])).toMatchObject({ k: 'dangHuy', t: 'Đang XL, gửi về NM' })
    const [nm, ban] = s.xuLy
    // gửi nhà máy xong nhưng mục thay vỏ còn đang làm → hồ sơ chưa xong
    for (let i = 0; i < 3; i++) s = { ...s, ...advanceXuLy(s, nm.id, now) }
    expect(s.xuLy[0].step).toBe(3)
    expect(stepOfCase(s.cases[0]).k).toBe('dangHuy')
    for (let i = 0; i < 3; i++) s = { ...s, ...advanceXuLy(s, ban.id, now) }
    expect(stepOfCase(s.cases[0])).toMatchObject({ k: 'xong', t: 'Đã thay vỏ, bán lại' })
    // lùi mục vừa xong → hồ sơ về "Đang …"
    s = { ...s, ...backXuLy(s, ban.id, now) }
    expect(stepOfCase(s.cases[0]).k).toBe('dangHuy')
    // mục còn ở bước đầu trả về Chờ huỷ được; hồ sơ về Chờ huỷ
    const c2 = loiCase()
    let t = goTo(st({ cases: [c2] }), c2.id, 'choHuy')
    t = { ...t, xuLy: [] }
    t = { ...t, ...moveToXuLy(t, t.pool[0].id, t.pool[0].items.map(it => it.rowId), 'nm', now) }
    expect(t.pool).toEqual([])
    t = { ...t, ...undoXuLy(t, t.xuLy[0].id, now) }
    expect(t.xuLy).toEqual([])
    expect(t.pool).toHaveLength(1)
    expect(stepOfCase(t.cases[0]).k).toBe('choHuy')
    expect('xuLyRoute' in t.cases[0]).toBe(false)
  })

  it('bỏ 1 dòng khỏi đợt huỷ đang lập biên bản: dòng về Chờ huỷ; mục hết dòng thì rời đợt, hồ sơ về Chờ huỷ', () => {
    const c = newCase({ kind: 'loi', kho: 'C', khachHang: 'PK An Bình', items: [newItem({ maHang: 'A01264', tenHang: 'Ambroxen', soLuong: 5 })] }, now)
    let s = goTo(st({ cases: [c] }), c.id, 'choHuy')
    const ps = newPsEntry({ kho: 'C', items: [{ maHang: 'L00837', tenHang: 'Line-BFS', soLuong: 10 }, { maHang: 'B01767', tenHang: 'Bupi', soLuong: 2 }] }, now)
    s = { ...s, pool: [ps, ...s.pool] }
    s = { ...s, ...makeBatch(s, 'C', s.pool.map(e => e.id), now) }
    const b = s.batches[0]
    const line = b.items.find(it => it.maHang === 'L00837')
    s = { ...s, ...removeBatchItem(s, b.id, line.rowId, now) }
    expect(s.batches[0].items.map(it => it.maHang)).toEqual(['B01767', 'A01264'])
    expect(s.pool).toHaveLength(1)
    expect(s.pool[0]).toMatchObject({ id: ps.id, items: [{ maHang: 'L00837' }] })
    expect('entryId' in s.pool[0].items[0]).toBe(false)
    expect(s.batches[0].entries.find(e => e.id === ps.id).items.map(it => it.maHang)).toEqual(['B01767'])
    // bỏ dòng hàng lỗi khách trả (mục chỉ có 1 dòng): mục rời đợt, hồ sơ về Chờ huỷ
    const loi = s.batches[0].items.find(it => it.maHang === 'A01264')
    s = { ...s, ...removeBatchItem(s, b.id, loi.rowId, now) }
    expect(s.batches[0].entries.map(e => e.id)).toEqual([ps.id])
    expect(stepOfCase(s.cases[0]).k).toBe('choHuy')
    expect(s.cases[0].batchId).toBeNull()
    expect(s.pool.find(e => e.caseId === c.id).items[0].maHang).toBe('A01264')
    // đợt đã qua bước lập biên bản thì không bỏ được
    const locked = { ...s, batches: s.batches.map(x => ({ ...x, step: 1 })) }
    expect(removeBatchItem(locked, b.id, s.batches[0].items[0].rowId, now)).toBe(locked)
  })
})
