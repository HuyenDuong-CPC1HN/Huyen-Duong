import { Fragment, useEffect, useRef, useState } from 'react'
import { ArrowLeft, FileDown, RefreshCw, Undo2 } from 'lucide-react'
import { KE_TOAN_LIST } from '../utils/returnSlips'
import { CASE_FLOWS, BATCH_STEPS, hasNoiBo, isTraLike, caseAsReturnSlip, addInvoiceFromParsed, applyParsedReturn, caseReturnSlip, caseReturnSlips, invoicesOf, daysSince, fmtDateTimeVi, newItem, newTraHang, stepOfCase, toIsoDate, XU_LY } from '../utils/flowV2'
import { exportReturnSlipDocs } from '../utils/exportReturnSlip'
import { uploadFlowFiles, getFlowFileUrl, downloadFlowFile } from '../data/flowV2Files'
import { readReturnPdf } from '../utils/flowV2Pdf'
import { KhoTag } from './HangHuyBadges'
import { XacMinhPaper } from './ReturnSlipWorkspace'
import PreviewPrintPanel from './PreviewPrintPanel'
import FlowV2TraHangPaper from './FlowV2TraHangPaper'
import { Field } from './WorkspaceParts'
import { handCls, presetCls, grid } from './workspaceStyles'
import { DoneDateInput, ItemsEditor, KeToanPick, KindTag, PhotoBox, StepList } from './FlowV2Parts'

const subLabel = c => (c.kind === 'hd' ? 'Hoá đơn sai / đổi thông tin — chỉ làm trên giấy, hàng vẫn ở khách' : c.kind !== 'tra' ? '' : c.sub === 'tuChoi' ? 'Khách từ chối nhận — BB trả hàng nội bộ' : 'Khách đã nhận rồi trả — BB trả hàng có chữ ký khách')
// 3 ô "Ý kiến" trong khung ký duyệt của BB xác minh (đúng thứ tự cột), mặc định như file Word mẫu.
const Y_KIEN_COLS = ['Dược sĩ phụ trách chuyên môn', 'Kế toán', 'Kho vận']
const Y_KIEN_MAC_DINH = 'Nhập lại vào kho'

// Màn làm việc của 1 hồ sơ khách trả: trái là các bước, giữa là việc của bước hiện tại, biên bản xác minh xem trước + in.
// onSave(c) lưu hồ sơ · onAdvance(opts) sang bước kế · onBackStep() lùi 1 bước · onClose() về bảng việc.
// Ghi chú lý do khách trả (nội bộ, chỉ để theo dõi — không in vào biên bản nào). Lưu khi rời ô.
function NoteBox({ value, onSave }) {
  const [draft, setDraft] = useState(value)
  return (
    <label className="rounded-xl border border-amber-200 bg-amber-50/50 p-3 flex flex-col gap-1.5 text-xs text-gray-600">
      <span className="font-semibold text-gray-800">Ghi chú lý do trả lại</span>
      <textarea rows={4} value={draft} onChange={e => setDraft(e.target.value)} onBlur={() => { if (draft.trim() !== value.trim()) onSave(draft.trim()) }}
        placeholder="VD: khách đặt nhầm quy cách, hàng giao trễ, khách hết nhu cầu…" aria-label="Ghi chú lý do trả lại" className="w-full border border-gray-200 rounded-lg px-2 py-1.5 text-sm bg-white" />
      <span className="text-[11px] text-gray-400">Chỉ để anh theo dõi, không đưa vào biên bản.</span>
    </label>
  )
}

// Tên khách khác (khách lẻ hay có thêm tên riêng: tên người nhận, nhà thuốc…) — chỉ để theo dõi / tìm kiếm,
// không in vào biên bản. Lưu khi rời ô.
function TenKhacBox({ value, onSave }) {
  const [draft, setDraft] = useState(value)
  return (
    <label className="rounded-xl border border-sky-200 bg-sky-50/60 p-3 flex flex-col gap-1.5 text-xs text-gray-600">
      <span className="font-semibold text-gray-800">Tên khách (khác)</span>
      <input value={draft} onChange={e => setDraft(e.target.value)} onBlur={() => { if (draft.trim() !== value.trim()) onSave(draft.trim()) }}
        onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }}
        placeholder="VD: Chị Lan – Nhà thuốc Minh Châu" aria-label="Tên khách (khác)" className="w-full border border-gray-200 rounded-lg px-2 py-1.5 text-sm bg-white" />
      <span className="text-[11px] text-gray-400">Chỉ để anh theo dõi, tìm kiếm — không đưa vào biên bản.</span>
    </label>
  )
}

export default function FlowV2CaseWorkspace({ c, batch, onSave, onAdvance, onBackStep, onClose, onOpenBatch, onGoHuy, onDelete, onSetDoneDate }) {
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [doneDate, setDoneDate] = useState(() => toIsoDate())
  const flow = CASE_FLOWS[c.kind]
  const s = stepOfCase(c)
  const set = patch => onSave({ ...c, ...patch })
  const setForm = (k, v) => set({ form: { ...c.form, [k]: v } })
  const hasItems = c.items.some(it => it.maHang || it.tenHang)
  // Chỉ hồ sơ khách từ chối nhận: Biên bản trả lại hàng (nội bộ / mẫu website). Hồ sơ tạo trước khi có phần này thì
  // dựng mặc định mẫu nội bộ (lưu lại khi kho sửa ô đầu tiên).
  const th = c.traHang || (hasNoiBo(c) ? newTraHang({ khachHang: c.khachHang, keToan: c.form?.keToan }) : null)
  const setTh = (k, v) => set({ traHang: { ...th, form: { ...th.form, [k]: v } } })
  const setThPdf = patch => set({ traHang: { ...th, pdf: { ...th.pdf, ...patch } } })
  const fullSlip = th ? caseReturnSlip({ ...c, traHang: th }) : null
  // Khách nhiều hoá đơn: mỗi hoá đơn 1 BB trả hàng (dòng hàng chọn hoá đơn ở cột "Hoá đơn"), BB xác minh chung.
  const inv = invoicesOf(th)
  const multiHD = inv.length > 1
  const thSlips = th ? caseReturnSlips({ ...c, traHang: th }) : []
  const hdLabel = (x, i) => `HĐ ${i + 1}${x.soHD ? ` · ${x.soHD}` : ''}`
  const setExtraHD = (i, k, v) => set({ traHang: { ...th, extraHD: th.extraHD.map((x, j) => (j === i ? { ...x, [k]: v } : x)) } })
  const addHD = () => set({ traHang: { ...th, extraHD: [...(th.extraHD || []), { soHD: '', kyHieu: th.form.kyHieu || '', ngayHD: '' }] } })
  // Bỏ hoá đơn thêm thứ i (HĐ i+2): dòng của hoá đơn đó về HĐ 1, các hoá đơn sau lùi 1
  const removeHD = i => set({
    traHang: { ...th, extraHD: th.extraHD.filter((_, j) => j !== i) },
    items: c.items.map(it => { const k = Number(it.hdIdx) || 0; return k === i + 1 ? { ...it, hdIdx: 0 } : k > i + 1 ? { ...it, hdIdx: k - 1 } : it }),
  })
  // Đọc lại file biên bản / hoá đơn đã tải khi tạo hồ sơ → điền Bên A / B / C, lý do, đơn giá… (không bắt gõ tay).
  // fileList: chọn file mới thay vì file đã lưu. Hồ sơ cũ chưa có phần biên bản trả hàng thì tự đọc 1 lần khi mở.
  const storedPdf = (c.files || []).find(f => /\.pdf$/i.test(f.name) && f.storagePath)
  const [readMsg, setReadMsg] = useState('')
  const rereadFile = async (file = null) => {
    setError(''); setReadMsg(''); setBusy('reread')
    try {
      const buf = file ? await file.arrayBuffer() : await downloadFlowFile(storedPdf.storagePath)
      onSave(applyParsedReturn(c, await readReturnPdf(buf)))
      setReadMsg(`Đã đọc ${file ? file.name : storedPdf.name}: điền Bên A / B / C, lý do, đơn giá theo file.`)
    } catch (err) {
      setError(`Không đọc được file biên bản: ${err.message || 'lỗi không rõ'}. Anh điền tay giúp em các ô còn trống.`)
    } finally { setBusy('') }
  }
  // Thêm hoá đơn từ file PDF: thêm 1 hoá đơn + nối hàng của file vào hồ sơ (gán cho hoá đơn đó); lưu file kèm hồ sơ.
  const addInvoiceFile = async (file) => {
    setError(''); setReadMsg(''); setBusy('reread')
    try {
      const r = addInvoiceFromParsed(c, await readReturnPdf(await file.arrayBuffer()))
      const stored = await uploadFlowFiles([file]).catch(() => [])
      onSave({ ...r.c, files: [...(r.c.files || []), ...stored] })
      const so = invoicesOf(r.c.traHang)[r.hdIdx]?.soHD
      setReadMsg(`Đã thêm HĐ ${r.hdIdx + 1}${so ? ` (số ${so})` : ''} với ${r.n} mặt hàng từ ${file.name}.${so ? '' : ' File không có số hoá đơn — anh điền ở ô Số hoá đơn.'}`)
    } catch (err) {
      setError(`Không đọc được file: ${err.message || 'lỗi không rõ'}. Anh bấm "+ Thêm hoá đơn" và gõ tay giúp em.`)
    } finally { setBusy('') }
  }
  const autoRead = useRef(false)
  useEffect(() => {
    if (autoRead.current || c.traHang || !hasNoiBo(c) || !storedPdf) return
    autoRead.current = true
    void rereadFile()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c.id])
  const exportWord = async () => {
    setError(''); setBusy('export')
    try {
      if (multiHD) {
        for (const [i, sl] of thSlips.entries()) await exportReturnSlipDocs(sl, { xacMinh: false, suffix: `_HD${inv[i].soHD || i + 1}` })
        await exportReturnSlipDocs(fullSlip, { traHang: false })
      } else await exportReturnSlipDocs(fullSlip)
    } catch (err) { setError(err.message || 'Xuất file thất bại.') } finally { setBusy('') }
  }

  const upload = key => async (files) => {
    setError(''); setBusy(key)
    try { set({ [key]: [...(c[key] || []), ...await uploadFlowFiles(files)] }) } catch (err) { setError(err.message || 'Không tải được ảnh / file lên.') } finally { setBusy('') }
  }
  const removeFile = key => i => set({ [key]: (c[key] || []).filter((_, idx) => idx !== i) })
  const photoProps = key => ({ files: c[key] || [], onUpload: upload(key), onRemove: removeFile(key), getUrl: getFlowFileUrl, busy: busy === key })

  const next = (label, opts = {}, disabled = false) => (
    <div className="flex flex-wrap gap-2">
      <button type="button" onClick={() => onAdvance(opts)} disabled={disabled} className="sheet-tab-action is-primary">{label}</button>
      {c.step > 0 && <button type="button" onClick={onBackStep} className="sheet-tab-action"><Undo2 size={13} /> Lùi 1 bước</button>}
    </div>
  )
  const showPaper = ['xmNhap', 'kyNhap', 'ktNhap', 'phieuNhap', 'doiHang'].includes(s.k) || s.col === 4

  let work
  switch (s.k) {
    case 'xmNhap':
      work = (
        <>
          <div className="rounded-xl border border-gray-200 bg-white p-3 flex flex-col gap-3">
            <div className="font-semibold text-sm text-gray-800">BB xác minh tình trạng hàng hoá (nhập lại)</div>
            <div style={grid(200)}>
              <Field label="Khách hàng" kind="hand"><input value={c.khachHang} onChange={e => set({ khachHang: e.target.value })} className={handCls} aria-label="Khách hàng" /></Field>
              <Field label="Số đơn / số phiếu" kind="hand"><input value={c.soDon} onChange={e => set({ soDon: e.target.value })} className={handCls} aria-label="Số đơn" /></Field>
              {/* chọn nhầm kho lúc tạo hồ sơ thì đổi ở đây; BB xác minh tự đổi mẫu (Kho C: CPC1HN, Kho DTP: UPHARMA) */}
              <Field label="Kho" kind="hand"><select value={c.kho} onChange={e => set({ kho: e.target.value })} className={handCls} aria-label="Kho của hồ sơ"><option value="C">Kho C</option><option value="DTP">Kho DTP</option></select></Field>
              {c.kind === 'loi' && <Field label="Lý do lỗi" kind="hand"><input value={c.loiLyDo} onChange={e => set({ loiLyDo: e.target.value, items: c.items.map(it => (!it.tinhTrang || it.tinhTrang === c.loiLyDo || it.tinhTrang === 'Hàng lỗi' ? { ...it, tinhTrang: e.target.value } : it)) })} className={handCls} placeholder="VD: Gãy, vỡ ống" aria-label="Lý do lỗi" /></Field>}
            </div>
            {(c.files || []).length > 0 && <div className="text-xs text-gray-500">File đã tải: {c.files.map(f => f.name).join(', ')}</div>}
            <div style={grid(160)}>
              <Field label="Ngày xác minh" kind="hand"><input type="date" value={c.form.xmNgay} onChange={e => setForm('xmNgay', e.target.value)} className={handCls} /></Field>
              <Field label="Giờ" kind="hand"><input type="time" value={c.form.xmGio} onChange={e => setForm('xmGio', e.target.value)} className={handCls} /></Field>
              <Field label="Kế toán tham gia" kind="hand">
                {/* tên điền tay (ngoài danh sách) chỉ in lên biên bản, không đổi kế toán phụ trách (link kế toán) */}
                <KeToanPick value={c.form.keToan} label="Kế toán tham gia" onChange={v => set({ form: { ...c.form, keToan: v }, ...(KE_TOAN_LIST.includes(v) ? { keToan: v } : {}) })} />
              </Field>
            </div>
            <ItemsEditor items={c.items} onChange={items => set({ items })} selects={multiHD ? { hdIdx: inv.map((x, i) => [i, hdLabel(x, i)]) } : {}}
              cols={th ? [...(multiHD ? ['hdIdx'] : []), 'maHang', 'tenHang', 'soLo', 'hanDung', 'soLuong', 'dvt', 'donGia', 'quyCach', 'tinhTrang'] : ['maHang', 'tenHang', 'soLo', 'hanDung', 'soLuong', 'dvt', 'quyCach', 'tinhTrang']}
              onAdd={() => set({ items: [...c.items, newItem({ tinhTrang: isTraLike(c.kind) ? 'Hàng nguyên vẹn' : (c.loiLyDo || 'Hàng lỗi') })] })}
              onRemove={i => set({ items: c.items.length > 1 ? c.items.filter((_, idx) => idx !== i) : [newItem()] })} />
            {!hasItems && <div className="text-xs text-amber-700">Gõ ít nhất 1 dòng hàng (mã hoặc tên) để làm biên bản.</div>}
            <div className="text-xs font-semibold text-gray-600">Ý kiến trong khung ký duyệt</div>
            <div style={grid(180)}>
              {Y_KIEN_COLS.map((label, i) => (
                <Field key={label} label={label} kind="preset">
                  <input value={c.form.yKien?.[i] ?? Y_KIEN_MAC_DINH} className={presetCls} aria-label={`Ý kiến ${label}`}
                    onChange={e => setForm('yKien', Y_KIEN_COLS.map((_, j) => (j === i ? e.target.value : c.form.yKien?.[j] ?? Y_KIEN_MAC_DINH)))} />
                </Field>
              ))}
            </div>
          </div>
          {c.kind === 'tra' && c.sub === 'daNhan' && (
            <PhotoBox title="BB trả hàng có chữ ký khách — không bắt buộc" hint="Bản cứng gửi về công ty. Muốn lưu bản mềm thì chụp ảnh hoặc tải file lên, không có cũng làm tiếp được." {...photoProps('photos')} />
          )}
          {c.kind === 'loi' && <PhotoBox title="Ảnh hàng lỗi — không bắt buộc" hint="Chụp hàng lỗi để lưu kèm hồ sơ." {...photoProps('photos')} />}
          {th && (
            <div className="rounded-xl border border-gray-200 bg-white p-3 flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="font-semibold text-sm text-gray-800">Biên bản trả lại hàng{th.pdf.mau === 'NOIBO' ? ' (nội bộ)' : ''}</div>
                <div className="ml-auto flex flex-wrap gap-2">
                  {storedPdf && <button type="button" onClick={() => void rereadFile()} disabled={busy === 'reread'} className="sheet-tab-action"><RefreshCw size={13} className={busy === 'reread' ? 'animate-spin' : ''} /> Đọc lại từ file đã tải</button>}
                  <label className={`sheet-tab-action is-primary cursor-pointer ${busy === 'reread' ? 'opacity-60 pointer-events-none' : ''}`}>+ Thêm hoá đơn từ file (PDF)
                    <input type="file" accept=".pdf" hidden aria-label="Thêm hoá đơn từ file PDF" onChange={e => { const f = e.target.files[0]; e.target.value = ''; if (f) void addInvoiceFile(f) }} /></label>
                  <label className={`sheet-tab-action cursor-pointer ${busy === 'reread' ? 'opacity-60 pointer-events-none' : ''}`} title="Đọc lại Bên A / B / C, lý do, đơn giá theo file khác — không thêm hàng">Đọc lại BB từ file khác
                    <input type="file" accept=".pdf" hidden aria-label="Đọc biên bản từ file PDF" onChange={e => { const f = e.target.files[0]; e.target.value = ''; if (f) void rereadFile(f) }} /></label>
                </div>
              </div>
              {readMsg && <div className="text-xs text-green-700">{readMsg}</div>}
              <div style={grid(160)}>
                <Field label="Ngày lập" kind="hand"><input type="date" value={th.form.ngayLap} onChange={e => setTh('ngayLap', e.target.value)} className={handCls} aria-label="Ngày lập BB trả hàng" /></Field>
                <Field label={multiHD ? 'Số hoá đơn (HĐ 1)' : 'Số hoá đơn'} kind="hand"><input value={th.form.soHD} onChange={e => setTh('soHD', e.target.value)} className={handCls} aria-label="Số hoá đơn" /></Field>
                <Field label="Ký hiệu" kind="hand"><input value={th.form.kyHieu} onChange={e => setTh('kyHieu', e.target.value)} className={handCls} aria-label="Ký hiệu hoá đơn" /></Field>
                <Field label="Ngày hoá đơn" kind="hand"><input type="date" value={th.form.ngayHD} onChange={e => setTh('ngayHD', e.target.value)} className={handCls} aria-label="Ngày hoá đơn" /></Field>
                {(th.extraHD || []).map((x, i) => (
                  <Fragment key={i}>
                    <Field label={`Số hoá đơn (HĐ ${i + 2})`} kind="hand"><input value={x.soHD} onChange={e => setExtraHD(i, 'soHD', e.target.value)} className={handCls} aria-label={`Số hoá đơn HĐ ${i + 2}`} /></Field>
                    <Field label="Ký hiệu" kind="hand"><input value={x.kyHieu} onChange={e => setExtraHD(i, 'kyHieu', e.target.value)} className={handCls} aria-label={`Ký hiệu hoá đơn HĐ ${i + 2}`} /></Field>
                    <Field label={<span className="flex items-center gap-2">Ngày hoá đơn<button type="button" onClick={() => removeHD(i)} className="text-red-600 hover:underline" aria-label={`Bỏ HĐ ${i + 2}`}>Bỏ HĐ {i + 2}</button></span>} kind="hand">
                      <input type="date" value={x.ngayHD} onChange={e => setExtraHD(i, 'ngayHD', e.target.value)} className={handCls} aria-label={`Ngày hoá đơn HĐ ${i + 2}`} /></Field>
                  </Fragment>
                ))}
                <div className="flex items-end" style={{ gridColumn: '1 / -1' }}>
                  <button type="button" onClick={addHD} className="sheet-tab-action">+ Thêm hoá đơn</button>
                  {multiHD && <span className="ml-2 text-[11px] text-gray-500">Mỗi hoá đơn 1 BB trả hàng, BB xác minh chung. Chọn hoá đơn cho từng dòng ở cột "Hoá đơn" trong bảng hàng.</span>}
                </div>
                {th.pdf.mau === 'NOIBO' ? (
                  <>
                    <Field label="Bên A · Kế toán" kind="hand"><KeToanPick value={th.form.benA} onChange={v => setTh('benA', v)} label="Bên A" /></Field>
                    <Field label="Bên B · Kho vận" kind="preset"><input value={th.form.benB} onChange={e => setTh('benB', e.target.value)} className={presetCls} aria-label="Bên B" /></Field>
                    <Field label="Bên C · NV kinh doanh" kind={th.pdf.benC?.daiDien ? 'preset' : 'hand'}><input value={th.pdf.benC?.daiDien || ''} onChange={e => setThPdf({ benC: { ...(th.pdf.benC || {}), daiDien: e.target.value, chucVu: th.pdf.benC?.chucVu || 'Nhân viên kinh doanh' } })} className={handCls} aria-label="Bên C" /></Field>
                  </>
                ) : (
                  <Field label="Mã số thuế bên mua" kind="hand"><input value={th.form.mst} onChange={e => setTh('mst', e.target.value)} className={handCls} aria-label="Mã số thuế" /></Field>
                )}
                <Field label="Lý do xuất trả" kind="preset" full><textarea rows={2} value={th.pdf.lyDo || ''} onChange={e => setThPdf({ lyDo: e.target.value })} className={presetCls} aria-label="Lý do xuất trả" /></Field>
              </div>
              <div className="text-[11px] text-gray-400">Hàng hoá, số lô, đơn giá lấy chung với bảng hàng ở trên.</div>
            </div>
          )}
          {next('In xong → Chờ ký', {}, !hasItems)}
          {th && <button type="button" onClick={() => void exportWord()} disabled={busy === 'export'} className="sheet-tab-action self-start"><FileDown size={13} /> {busy === 'export' ? 'Đang tạo file…' : (multiHD ? `Xuất Word ${inv.length} BB trả hàng + BB xác minh (khi cần)` : 'Xuất Word BB trả hàng + BB xác minh (khi cần)')}</button>}
        </>
      )
      break
    case 'kyNhap':
      work = (
        <>
          <div className="text-sm text-gray-600">Chờ ký đủ biên bản xác minh. App nhắc nếu quá 3 ngày chưa ký.</div>
          <PhotoBox title="Biên bản đã ký — không bắt buộc" hint='Ký xong muốn lưu bản mềm thì chụp từng trang biên bản đã ký, hoặc tải file scan lên. Không có vẫn bấm "Đã ký đủ" được.' {...photoProps('signedNhap')} />
          {next(isTraLike(c.kind) ? 'Đã ký đủ → chuyển kế toán' : 'Đã ký đủ → nhập lại kho')}
        </>
      )
      break
    case 'ktNhap':
      work = (
        <>
          <div className="rounded-xl border border-gray-200 bg-white p-3 flex flex-col gap-2">
            <div className="text-sm text-gray-700">⏳ Đang chờ kế toán <b>{c.keToan}</b> nhập trả lại (phiếu nhập + hoá đơn){daysSince(c.stepAt) ? ` — ${daysSince(c.stepAt)} ngày` : ''}. Phần này là quy trình của kế toán, kho không làm giấy tờ.</div>
            <div style={grid(220)}>
              <Field label="Kế toán phụ trách" kind="preset">
                <select value={c.keToan} onChange={e => set({ keToan: e.target.value })} className={presetCls} aria-label="Kế toán phụ trách">{KE_TOAN_LIST.map(n => <option key={n}>{n}</option>)}</select>
              </Field>
            </div>
            <div className="text-[11px] text-gray-400">Kế toán bấm "Đã xong" trên link riêng (nút "Link kế toán" ở bảng việc) thì app tự chuyển bước khi kho mở tab. Kế toán báo miệng thì kho bấm xác nhận bên dưới.</div>
          </div>
          <DoneDateInput label="Ngày kế toán nhập xong" value={doneDate} onChange={setDoneDate} />
          {next(c.kind === 'hd' ? 'Kế toán đã nhập trả lại → xuất hoá đơn mới' : 'Kế toán đã xong → Hoàn thành', { ktBy: `Kho xác nhận (${c.keToan} báo)`, doneAt: doneDate })}
        </>
      )
      break
    case 'xuatHd':
      work = (
        <>
          <div className="rounded-xl border border-gray-200 bg-white p-3 flex flex-col gap-2">
            <div className="text-sm text-gray-700">Kế toán <b>{c.keToan}</b> xuất <b>hoá đơn mới</b> cho khách{daysSince(c.stepAt) ? ` — chờ ${daysSince(c.stepAt)} ngày` : ''}. Xuất xong thì ghi số hoá đơn mới rồi bấm xác nhận.</div>
            <div style={grid(200)}>
              <Field label="Số hoá đơn mới" kind="hand"><input value={c.hdMoi?.so || ''} onChange={e => set({ hdMoi: { ...(c.hdMoi || {}), so: e.target.value } })} className={handCls} placeholder="VD: 00012345" aria-label="Số hoá đơn mới" /></Field>
              <Field label="Ngày hoá đơn mới" kind="hand"><input type="date" value={c.hdMoi?.ngay || ''} onChange={e => set({ hdMoi: { ...(c.hdMoi || {}), ngay: e.target.value } })} className={handCls} aria-label="Ngày hoá đơn mới" /></Field>
            </div>
          </div>
          <DoneDateInput label="Ngày xuất xong" value={doneDate} onChange={setDoneDate} />
          <div className="flex flex-wrap gap-2">{next('Đã xuất hoá đơn mới → Hoàn thành', { doneAt: doneDate })}<button type="button" onClick={onBackStep} className="sheet-tab-action"><Undo2 size={13} /> Lùi 1 bước</button></div>
        </>
      )
      break
    case 'phieuNhap':
      work = (
        <>
          <div className="rounded-xl border border-gray-200 bg-white p-3 flex flex-col gap-2">
            <div className="text-sm text-gray-700">Hàng lỗi nhập lại kho bằng <b>phiếu nhập lại</b> (không có hoá đơn).</div>
            <div style={grid(220)}>
              <Field label="Số phiếu nhập lại" kind="hand"><input value={c.phieuNhapLai} onChange={e => set({ phieuNhapLai: e.target.value })} className={handCls} placeholder="VD: NL2621/00041" aria-label="Số phiếu nhập lại" /></Field>
            </div>
          </div>
          {next('Đã nhập lại → Xuất lô khác đổi khách')}
        </>
      )
      break
    case 'doiHang':
      work = (
        <>
          <div className="rounded-xl border border-gray-200 bg-white p-3 flex flex-col gap-2">
            <div className="font-semibold text-sm text-gray-800">Xuất lô khác đổi cho khách</div>
            <ItemsEditor items={c.items} onChange={items => set({ items })} cols={['maHang', 'tenHang', 'soLo', 'soLuong', 'loDoi']} readOnlyCols={['maHang', 'tenHang', 'soLo', 'soLuong']} />
            <div className="text-xs text-gray-500">Ghi lô mới đã xuất cho khách. Xong bước này, hàng lỗi tự vào <b>Huỷ hàng → Kho {c.kho} → Chờ huỷ</b>.</div>
          </div>
          {next('Đã đổi hàng → Đưa hàng lỗi vào Chờ huỷ')}
        </>
      )
      break
    case 'choHuy':
      work = (
        <>
          <div className="text-sm text-gray-700">Hàng lỗi của hồ sơ này đang ở <b>Huỷ hàng → Kho {c.kho} → Chờ huỷ</b>. Khi tạo đợt huỷ có chọn hồ sơ này, nó tự chuyển theo đợt.</div>
          <div className="flex flex-wrap gap-2"><button type="button" onClick={onGoHuy} className="sheet-tab-action is-primary">Mở khu Huỷ hàng</button><button type="button" onClick={onBackStep} className="sheet-tab-action"><Undo2 size={13} /> Lùi 1 bước</button></div>
        </>
      )
      break
    case 'dangHuy':
      work = !batch && XU_LY[c.xuLyRoute] ? (
        <>
          <div className="text-sm text-gray-700">Hàng lỗi của hồ sơ này đang ở <b>Huỷ hàng → Kho {c.kho} → {XU_LY[c.xuLyRoute].label}</b> ({XU_LY[c.xuLyRoute].note}). Xong bước cuối ở đó thì hồ sơ này tự sang Hoàn thành.</div>
          <button type="button" onClick={onGoHuy} className="sheet-tab-action is-primary self-start">Mở khu Huỷ hàng</button>
        </>
      ) : (
        <>
          <div className="text-sm text-gray-700">Đang huỷ trong đợt <b>{batch?.no}</b>{batch ? <> — đợt đang ở bước <b>{BATCH_STEPS[batch.step].t}</b></> : ''}. Đợt huỷ xong thì hồ sơ này tự sang Hoàn thành.</div>
          {batch && <button type="button" onClick={() => onOpenBatch(batch.id)} className="sheet-tab-action is-primary self-start">Mở đợt huỷ</button>}
        </>
      )
      break
    default:
      work = (
        <>
          <div className="rounded-lg bg-green-50 text-green-800 px-3 py-2 text-sm">✓ {s.t}</div>
          {c.ktDone && <div className="text-sm text-gray-600">Kế toán: {c.ktDone.by} lúc {fmtDateTimeVi(c.ktDone.at)}</div>}
          {isTraLike(c.kind) && onSetDoneDate && <DoneDateInput label="Ngày hoàn thành (sửa nếu bấm muộn)" value={toIsoDate(new Date(c.stepAt))} onChange={onSetDoneDate} />}
          {batch && <div className="text-sm text-gray-600">Đã huỷ trong đợt <button type="button" className="underline text-[#1e3a5f]" onClick={() => onOpenBatch(batch.id)}>{batch.no}</button>{batch.ktDone ? ` · ${batch.ktDone.by} xác nhận lúc ${fmtDateTimeVi(batch.ktDone.at)}` : ''}</div>}
          {c.kind === 'hd' && (c.hdMoi?.so || c.hdMoi?.ngay) && <div className="text-sm text-gray-600">Hoá đơn mới: <b>{c.hdMoi.so || '—'}</b>{c.hdMoi.ngay ? ` · ngày ${c.hdMoi.ngay.split('-').reverse().join('/')}` : ''}</div>}
          {isTraLike(c.kind) && <button type="button" onClick={onBackStep} className="sheet-tab-action self-start"><Undo2 size={13} /> Lùi 1 bước</button>}
        </>
      )
  }

  const readOnlyPhotos = [['photos', isTraLike(c.kind) ? 'BB trả hàng có chữ ký khách' : 'Ảnh hàng lỗi'], ['signedNhap', 'BB xác minh đã ký']]
    .filter(([k]) => (c[k] || []).length && !(s.k === 'xmNhap' && k === 'photos') && !(s.k === 'kyNhap' && k === 'signedNhap'))

  return (
    <div className="sheet-tab">
      <div className="sheet-tab-shell flex flex-col gap-3">
        <header className="sheet-tab-context flex-wrap gap-2">
          <button type="button" onClick={onClose} className="sheet-tab-action"><ArrowLeft size={13} /> Bảng việc</button>
          <KindTag kind={c.kind} /><KhoTag kho={c.kho} />
          <span className="font-semibold">{c.khachHang || 'Khách hàng chưa ghi'}</span>
          {c.tenKhac && <span className="px-2 py-0.5 rounded-md bg-sky-100 text-[#1e3a5f] text-xs font-semibold">{c.tenKhac}</span>}
          {c.soDon && <span className="font-mono text-xs text-gray-500">{c.soDon}</span>}
          {c.kind === 'tra' && c.step <= 1 ? (
            // Chọn nhầm lúc tạo: đổi được khi còn ở bước lập / ký biên bản. Sang "từ chối nhận" thì có thêm BB trả hàng nội bộ để in.
            <select value={c.sub} onChange={e => {
              const sub = e.target.value
              if (sub === 'tuChoi') set({ sub, traHang: c.traHang || newTraHang({ khachHang: c.khachHang, keToan: c.form?.keToan }) })
              else if (!c.traHang || window.confirm('Bỏ Biên bản trả hàng nội bộ đã điền của hồ sơ này?')) { const next = { ...c, sub }; delete next.traHang; onSave(next) }
            }} aria-label="Khách đã nhận hàng chưa" className="text-xs text-gray-600 border border-gray-200 rounded-lg px-2 py-1 bg-white">
              <option value="tuChoi">Khách từ chối nhận — BB trả hàng nội bộ</option>
              <option value="daNhan">Khách đã nhận rồi trả — BB trả hàng có chữ ký khách</option>
            </select>
          ) : isTraLike(c.kind) && <span className="text-xs text-gray-500">{subLabel(c)}</span>}
          {c.step === 0 && onDelete && <button type="button" onClick={onDelete} className="sheet-tab-action ml-auto">Xoá hồ sơ</button>}
        </header>
        {error && <p className="text-sm text-red-500">{error}</p>}
        <div className="grid gap-4 items-start" style={{ gridTemplateColumns: 'minmax(200px, 240px) minmax(0, 1fr)' }}>
          <div className="flex flex-col gap-3 min-w-0">
            <div className="rounded-xl border border-gray-200 bg-white p-3"><StepList steps={flow.steps} current={c.step} /></div>
            <TenKhacBox key={`tk-${c.id}`} value={c.tenKhac || ''} onSave={v => set({ tenKhac: v })} />
            <NoteBox key={c.id} value={c.ghiChu || ''} onSave={v => set({ ghiChu: v })} />
          </div>
          <div className="grid gap-4 items-start min-w-0" style={{ gridTemplateColumns: showPaper ? 'repeat(auto-fit, minmax(380px, 1fr))' : '1fr' }}>
            <div className="flex flex-col gap-3 min-w-0">
              <div className="font-semibold text-gray-800">{s.t}</div>
              {work}
              {readOnlyPhotos.map(([k, label]) => <PhotoBox key={k} title={label} files={c[k]} getUrl={getFlowFileUrl} readOnly />)}
            </div>
            {showPaper && <PreviewPrintPanel docs={[
              ...thSlips.map((sl, i) => ({ key: `th${i}`, landscape: false, node: <FlowV2TraHangPaper slip={sl} />,
                label: `${sl.pdf.mau === 'NOIBO' ? 'BB trả hàng nội bộ' : 'BB trả lại hàng'}${multiHD ? ` · HĐ ${inv[i].soHD || i + 1}` : ''}` })),
              { key: 'xm', label: 'BB xác minh (nhập lại)', landscape: true, node: <div className="flowv2-paper"><XacMinhPaper slip={caseAsReturnSlip(c)} /></div> },
            ]} />}
          </div>
        </div>
      </div>
    </div>
  )
}
