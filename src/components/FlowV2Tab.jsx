import { useEffect, useMemo, useState } from 'react'
import { Link2, Plus, Search, X } from 'lucide-react'
import {
  BATCH_STEPS, BOARD_COLS, CASE_FLOWS, FLOWV2_EVENT, PS_LOAI, advanceBatch, advanceCase, applyKtDone, backBatch, backCase, daysSince, setDoneDate,
  addToBatch, dissolveBatch, doneMonth, doneMonthOptions, fmtDateVi, fmtMonthVi, KIND_BORDER, ktLinkUrl, ktPending, monthKey, makeBatch, newKtToken,
  toIsoDate, newCase, newItem, newPsEntry, stepOfCase, fmtDateTimeVi, invoicesOf, XU_LY, moveToXuLy, advanceXuLy, backXuLy, undoXuLy, removeBatchItem,
} from '../utils/flowV2'
import { fetchKtDone, readFlowV2, readKtLinks, readLegacySources, removeKtDone, syncKtQueue, writeFlowV2, writeKtLinks } from '../data/flowV2Store'
import { KE_TOAN_LIST } from '../utils/returnSlips'
import { importLegacy } from '../utils/flowV2Legacy'
import { uploadFlowFiles } from '../data/flowV2Files'
import { readReturnPdf } from '../utils/flowV2Pdf'
import { parsePhieuXuatKhoHuyPdf } from '../utils/parsePhieuXuatKhoHangHuy'
import { extractPdfText } from '../utils/parseGoodsReceipt'
import { KhoTag } from './HangHuyBadges'
import FlowV2CaseWorkspace from './FlowV2CaseWorkspace'
import FlowV2BatchWorkspace from './FlowV2BatchWorkspace'
import { Dots, ItemsEditor, KindTag } from './FlowV2Parts'

const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase()
// Tìm theo từng từ, không cần đúng thứ tự ("omega zentokid" vẫn ra "Zentokid omega3")
const words = q => norm(q).split(/\s+/).filter(Boolean)
const hitAll = (text, ws) => { const t = norm(text); return ws.every(w => t.includes(w)) }
// Bấm ra ngoài hộp thoại KHÔNG đóng (tránh mất phần đang gõ) — chỉ đóng bằng nút X / Huỷ. wide: hộp thoại rộng gần hết màn hình.
function Modal({ title, onClose, children, wide = false }) {
  return (
    <div className="fixed inset-0 z-30 bg-slate-900/35 flex items-center justify-center p-4">
      <div className={`bg-white rounded-2xl p-5 w-full ${wide ? 'max-w-[min(1400px,96vw)]' : 'max-w-3xl'} max-h-[92vh] overflow-auto flex flex-col gap-3`} role="dialog" aria-label={title}>
        <div className="flex items-center gap-2"><h2 className="text-base font-semibold m-0">{title}</h2>
          <button type="button" onClick={onClose} className="ml-auto p-1.5 rounded hover:bg-gray-100" aria-label="Đóng"><X size={15} /></button></div>
        {children}
      </div>
    </div>
  )
}
const Choice = ({ on, onClick, title, desc }) => (
  <button type="button" onClick={onClick} aria-pressed={on}
    className={`text-left rounded-xl border-2 p-3 ${on ? 'border-[#1e3a5f] bg-slate-50' : 'border-gray-200 hover:border-gray-300'}`}>
    <b className="block text-sm">{title}</b><span className="text-xs text-gray-500">{desc}</span>
  </button>
)
const Seg = ({ value, options, onChange, label }) => (
  <div className="flex gap-1 bg-gray-50 border border-gray-200 rounded-lg p-1" role="group" aria-label={label}>
    {options.map(([k, l]) => (
      <button key={k} type="button" onClick={() => onChange(k)} aria-pressed={value === k}
        className={`px-2.5 py-1 rounded text-xs font-medium ${value === k ? 'bg-white shadow-sm text-gray-800' : 'text-gray-500 hover:text-gray-700'}`}>{l}</button>
    ))}
  </div>
)

function NewCaseModal({ onClose, onCreate }) {
  const [kho, setKho] = useState('C')
  const [kind, setKind] = useState(null)
  const [sub, setSub] = useState('tuChoi')
  const [files, setFiles] = useState([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [dragging, setDragging] = useState(false)
  const create = async () => {
    setBusy(true); setError('')
    try {
      let parsed = null
      const pdf = files.find(f => /\.pdf$/i.test(f.name))
      if (pdf && !(kind === 'tra' && sub === 'daNhan')) { try { parsed = await readReturnPdf(await pdf.arrayBuffer()) } catch { parsed = null } }
      let stored = []
      if (files.length) { try { stored = await uploadFlowFiles(files) } catch { stored = files.map(f => ({ name: f.name, storagePath: '', type: f.type })) } }
      const daNhanPhotos = kind === 'tra' && sub === 'daNhan'
      const created = newCase({ kind, sub, kho, khachHang: parsed?.khachHang || '', items: parsed?.items?.length ? parsed.items : [], files: daNhanPhotos ? [] : stored, traHang: (kind === 'tra' && sub === 'tuChoi') || kind === 'hd' ? parsed?.traHang : null })
      onCreate(created, daNhanPhotos ? stored : [])
    } catch (err) {
      setError(err.message || 'Không tạo được hồ sơ.')
    } finally { setBusy(false) }
  }
  return (
    <Modal title="Tạo hồ sơ khách trả" onClose={onClose}>
      <div className="text-xs text-gray-500">Hàng phát sinh trong kho (cận date / lỗi nhà máy) thêm ở <b>Huỷ hàng</b> → "+ Thêm hàng phát sinh".</div>
      <div className="text-xs font-bold uppercase tracking-wide text-gray-400">1. Kho</div>
      <Seg value={kho} onChange={setKho} label="Kho" options={[['C', 'Kho C'], ['DTP', 'Kho DTP']]} />
      <div className="text-xs font-bold uppercase tracking-wide text-gray-400">2. Hàng gì?</div>
      <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
        <Choice on={kind === 'tra'} onClick={() => setKind('tra')} title="Khách trả — hàng nguyên vẹn" desc="Nhập lại kho, bán tiếp." />
        <Choice on={kind === 'loi'} onClick={() => setKind('loi')} title="Khách trả — hàng lỗi" desc="Nhập lại → đổi lô khác cho khách → hàng lỗi vào Chờ huỷ." />
        <Choice on={kind === 'hd'} onClick={() => setKind('hd')} title="Nhập trả lại — xuất hoá đơn mới" desc="Hoá đơn sai / đổi thông tin: chỉ làm trên giấy (hàng vẫn ở khách), kế toán nhập trả lại theo hoá đơn cũ rồi xuất hoá đơn mới." />
      </div>
      {kind === 'tra' && (
        <>
          <div className="text-xs font-bold uppercase tracking-wide text-gray-400">3. Khách đã nhận hàng chưa?</div>
          <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
            <Choice on={sub === 'tuChoi'} onClick={() => setSub('tuChoi')} title="Khách từ chối nhận" desc="Tải BB trả hàng nội bộ (app đọc file, điền sẵn hàng)." />
            <Choice on={sub === 'daNhan'} onClick={() => setSub('daNhan')} title="Khách đã nhận rồi trả" desc="BB có chữ ký khách gửi bản cứng — chụp ảnh lưu nếu muốn." />
          </div>
        </>
      )}
      <div className="text-xs font-bold uppercase tracking-wide text-gray-400">{kind === 'tra' ? 4 : 3}. File (không bắt buộc)</div>
      <label
        onDragOver={e => { e.preventDefault(); setDragging(true) }} onDragLeave={() => setDragging(false)}
        onDrop={e => { e.preventDefault(); setDragging(false); setFiles(f => [...f, ...e.dataTransfer.files]) }}
        className={`block text-center text-sm text-gray-500 rounded-xl border-2 border-dashed p-4 cursor-pointer ${dragging ? 'border-[#1e3a5f] bg-slate-50' : 'border-gray-300'}`}>
        {kind === 'tra' && sub === 'daNhan' ? 'Kéo thả ảnh / PDF biên bản vào đây hoặc bấm để chọn' : `Kéo thả biên bản trả hàng / hoá đơn${kind === 'hd' ? ' cũ' : ''} (PDF) vào đây hoặc bấm để chọn — app tự đọc khách hàng và dòng hàng`}
        <input type="file" multiple accept=".pdf,image/*" hidden aria-label="Chọn file" onChange={e => { const l = [...e.target.files]; e.target.value = ''; setFiles(f => [...f, ...l]) }} />
      </label>
      {files.length > 0 && (
        <div className="flex flex-wrap gap-1.5">{files.map((f, i) => (
          <span key={i} className="px-2 py-1 rounded-lg border border-green-200 bg-green-50 text-xs text-green-800 flex items-center gap-1">✓ {f.name}
            <button type="button" onClick={() => setFiles(l => l.filter((_, idx) => idx !== i))} aria-label={`Bỏ ${f.name}`}><X size={11} /></button></span>
        ))}</div>
      )}
      {error && <p className="text-sm text-red-500">{error}</p>}
      <div className="flex gap-2"><button type="button" disabled={!kind || busy} onClick={() => void create()} className="sheet-tab-action is-primary">{busy ? 'Đang tạo…' : 'Tạo hồ sơ'}</button>
        <button type="button" onClick={onClose} className="sheet-tab-action">Huỷ</button></div>
    </Modal>
  )
}

// entry: mục Chờ huỷ đang có → mở để sửa (loại, dòng hàng, PXK); không có thì thêm mục phát sinh mới.
function PsModal({ kho, entry = null, onClose, onAdd }) {
  const isPs = !entry || entry.src !== 'loi' // mục hàng lỗi khách trả: không đổi loại (tên là khách hàng)
  const [loai, setLoai] = useState(() => (entry && PS_LOAI.includes(entry.who) ? entry.who : PS_LOAI[0]))
  // Cột Kho = mã kho xuất trên biên bản huỷ (Kho C 020102, Kho DTP 020105), điền sẵn, sửa được từng dòng
  const khoMa = kho === 'C' ? '020102' : '020105'
  const [items, setItems] = useState(() => (entry?.items?.length ? entry.items : [newItem({ tinhTrang: PS_LOAI[0], kho: khoMa })]).map(it => (it.kho ? it : { ...it, kho: khoMa })))
  const [pxk, setPxk] = useState(entry?.pxk || null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const pickLoai = l => { setItems(list => list.map(it => (!it.tinhTrang || it.tinhTrang === loai ? { ...it, tinhTrang: l } : it))); setLoai(l) }
  const readPxk = async (file) => {
    if (!file) return
    setBusy(true); setError('')
    try {
      const [stored] = await uploadFlowFiles([file]).catch(() => [{ name: file.name, storagePath: '', type: file.type }])
      setPxk(stored)
      const parsed = parsePhieuXuatKhoHuyPdf(await extractPdfText(await file.arrayBuffer()))
      if (parsed.items?.length) setItems(parsed.items.map(it => newItem({ maHang: it.maHang || '', tenHang: it.tenHang || '', soLo: it.soLo || '', hanDung: it.hanDung || '', dvt: it.dvt || '', soLuong: it.soLuong ?? null, quyCach: it.quyCach || '', kho: khoMa, tinhTrang: loai })))
      else setError('Đã lưu file PXK nhưng không đọc được dòng hàng — anh gõ tay bên dưới.')
    } catch { setError('Không đọc được PDF phiếu xuất kho — anh gõ tay bên dưới.') } finally { setBusy(false) }
  }
  const ok = items.some(it => it.maHang || it.tenHang)
  return (
    <Modal wide title={entry ? `Sửa mục Chờ huỷ — ${entry.who} (Kho ${kho})` : `Thêm hàng phát sinh vào Chờ huỷ — Kho ${kho}`} onClose={onClose}>
      <div className="text-xs text-gray-500">{entry ? 'Sửa lại dòng hàng của mục này trước khi đưa vào đợt huỷ.' : 'Hàng cận date / lỗi chưa ra khỏi kho. Gõ tay từng dòng; có PXK thì tải lên (không bắt buộc) — app đọc và điền sẵn.'}</div>
      {isPs && <Seg value={loai} onChange={pickLoai} label="Loại" options={PS_LOAI.map(l => [l, l])} />}
      <ItemsEditor items={items} onChange={setItems} cols={['maHang', 'tenHang', 'soLo', 'hanDung', 'kho', 'soLuong', 'dvt', 'quyCach', 'tinhTrang']}
        onAdd={() => setItems(l => [...l, newItem({ tinhTrang: loai, kho: khoMa })])} onRemove={i => setItems(l => (l.length > 1 ? l.filter((_, idx) => idx !== i) : [newItem({ tinhTrang: loai, kho: khoMa })]))} />
      <div className="flex flex-wrap items-center gap-2">
        <label className={`sheet-tab-action cursor-pointer ${busy ? 'opacity-60 pointer-events-none' : ''}`}>{busy ? 'Đang đọc…' : 'Tải PDF phiếu xuất kho (nếu có)'}
          <input type="file" accept=".pdf" hidden aria-label="Tải PDF phiếu xuất kho" onChange={e => { const f = e.target.files[0]; e.target.value = ''; void readPxk(f) }} /></label>
        {pxk && <span className="px-2 py-1 rounded-lg border border-green-200 bg-green-50 text-xs text-green-800">✓ {pxk.name}</span>}
      </div>
      {error && <p className="text-sm text-amber-700">{error}</p>}
      <div className="flex gap-2"><button type="button" disabled={!ok} onClick={() => onAdd(entry
        ? { ...entry, ...(isPs ? { who: loai } : {}), pxk, items: items.filter(it => it.maHang || it.tenHang) }
        : newPsEntry({ kho, loai, items, pxk }))} className="sheet-tab-action is-primary">{entry ? 'Lưu thay đổi' : 'Thêm vào Chờ huỷ'}</button>
        <button type="button" onClick={onClose} className="sheet-tab-action">Huỷ</button></div>
      {!ok && <div className="text-xs text-gray-400">Gõ ít nhất 1 dòng hàng (mã hoặc tên).</div>}
    </Modal>
  )
}

// Bảng việc: mỗi hồ sơ 1 dòng (loại · kho, khách, số đơn, bước hiện tại, tạo lúc, đứng bước, kế toán); › mở xem nhanh
// các mặt hàng ngay dưới dòng. onSelect (tab Chờ ký): ô tick chọn nhiều hồ sơ chuyển bước 1 lần.
function CaseRow({ c, stt, batch, onOpen, open, onToggle, selected = false, onSelect = null, q = '' }) {
  const flow = CASE_FLOWS[c.kind], s = stepOfCase(c), nxt = flow.steps[c.step + 1]
  const days = daysSince(c.stepAt)
  const items = c.items.filter(it => it.maHang || it.tenHang)
  const name = c.khachHang || 'Khách hàng chưa ghi'
  const td = 'px-2.5 py-2.5 align-top border-t border-gray-100'
  return (
    <>
      <tr className={selected ? 'bg-blue-50/70' : 'hover:bg-slate-50'}>
        {onSelect && <td className={`${td} text-center`}><input type="checkbox" checked={selected} onChange={e => onSelect(e.target.checked)} aria-label={`Chọn ${c.khachHang || c.soDon || 'hồ sơ'}`} className="w-4 h-4 accent-[#1e3a5f]" /></td>}
        <td className={td}><button type="button" onClick={onToggle} aria-expanded={open} aria-label={`Xem hàng trong hồ sơ ${name}`} className={`px-1 text-gray-400 hover:text-gray-700 transition-transform ${open ? 'rotate-90' : ''}`}>›</button></td>
        <td className={`${td} text-center text-gray-400 tabular-nums`}>{stt}</td>
        <td className={td}><div className="flex flex-col items-start gap-1"><KindTag kind={c.kind} /><KhoTag kho={c.kho} /></div></td>
        <td className={`${td} max-w-80`}>
          <button type="button" onClick={onOpen} className="text-left font-semibold text-[#1d6fd1] hover:underline">{name}</button>
          {c.tenKhac && <div><span className="inline-block mt-1 text-xs font-semibold text-violet-800 bg-violet-100 rounded px-1.5 py-0.5" title="Tên khách (khác)">{c.tenKhac}</span></div>}
          {c.ghiChu && <div className="text-xs text-amber-800 mt-1">Lý do: {c.ghiChu}</div>}
          {words(q).length > 0 && items.filter(it => hitAll([it.maHang, it.tenHang, it.soLo].join(' '), words(q))).slice(0, 3).map(it => (
            <div key={it.rowId} className="text-xs text-[#1e3a5f] bg-blue-50 rounded px-1.5 py-0.5 mt-1">{[it.maHang, it.tenHang].filter(Boolean).join(' · ')}{it.soLo ? ` · lô ${it.soLo}` : ''}</div>
          ))}
        </td>
        <td className={td}><div className="font-mono text-xs font-bold">{c.soDon || <span className="font-sans font-normal text-gray-400">chưa có số đơn</span>}</div>{(c.traHang?.form?.soHD || c.traHang?.form?.ngayHD) && <div className="text-xs text-gray-600 mt-0.5 whitespace-nowrap" title={invoicesOf(c.traHang).map(x => `HĐ ${x.soHD || '—'}${x.ngayHD ? ` · ${fmtDateVi(x.ngayHD)}` : ''}`).join('\n')}>HĐ {c.traHang.form.soHD || '—'}{c.traHang.form.ngayHD ? ` · ${fmtDateVi(c.traHang.form.ngayHD)}` : ''}{c.traHang.extraHD?.length ? <b className="ml-1 text-[#1d6fd1]">+{c.traHang.extraHD.length} HĐ</b> : null}</div>}<div className="text-xs text-gray-500 mt-0.5">{items.length} mặt hàng</div></td>
        <td className={`${td} min-w-52`}>
          <div className="text-[13px] font-semibold text-gray-800">{s.col === 4 ? `✓ ${s.t}` : s.t}{s.k === 'dangHuy' && batch ? ` ${batch.no}` : ''}</div>
          <Dots total={flow.steps.length} current={c.step} color={KIND_BORDER[c.kind]} />
          {s.k === 'choHuy' ? <div className="text-xs text-gray-500 mt-1">Đang ở khu Huỷ hàng, chờ gom đợt</div> : nxt && s.col < 4 && s.k !== 'dangHuy' && <div className="text-xs text-gray-500 mt-1">Tiếp theo: {nxt.t}</div>}
        </td>
        <td className={`${td} text-xs text-gray-600 whitespace-nowrap tabular-nums`}>{fmtDateTimeVi(c.createdAt)}</td>
        <td className={`${td} text-xs whitespace-nowrap tabular-nums`}>{s.col === 4
          ? <span className="text-gray-500">xong {c.stepAt ? fmtDateVi(toIsoDate(new Date(c.stepAt))) : ''}</span>
          : <span className={days >= 3 ? 'font-bold text-red-600' : 'text-gray-500'}>{days} ngày</span>}</td>
        <td className={`${td} text-xs text-gray-600 whitespace-nowrap`}>{c.keToan || c.form?.keToan || '—'}</td>
        <td className={td}><button type="button" onClick={onOpen} className="sheet-tab-action whitespace-nowrap">Mở hồ sơ</button></td>
      </tr>
      {open && (
        <tr><td colSpan={onSelect ? 11 : 10} className="bg-slate-50 px-3 pb-3 pt-0 sm:pl-20">
          {items.length === 0 ? <div className="text-xs text-gray-400 py-2">Hồ sơ chưa có dòng hàng.</div> : (
            <table className="w-full text-xs bg-white border border-gray-200 rounded-lg overflow-hidden">
              <thead className="text-gray-500"><tr>{['Mã hàng', 'Tên hàng', 'Số lô', 'Hạn dùng', 'Số lượng', 'Tình trạng'].map(h => <th key={h} className={`px-2.5 py-1.5 font-semibold ${h === 'Số lượng' ? 'text-right' : 'text-left'}`}>{h}</th>)}</tr></thead>
              <tbody>{items.map(it => (
                <tr key={it.rowId} className="border-t border-gray-100">
                  <td className="px-2.5 py-1.5 font-mono text-gray-500">{it.maHang}</td><td className="px-2.5 py-1.5">{it.tenHang}</td>
                  <td className="px-2.5 py-1.5 font-mono">{it.soLo || '—'}</td><td className="px-2.5 py-1.5 tabular-nums">{fmtDateVi(it.hanDung) || '—'}</td>
                  <td className="px-2.5 py-1.5 text-right font-bold tabular-nums whitespace-nowrap">{it.soLuong ?? ''} <span className="font-normal text-gray-500">{it.dvt}</span></td>
                  <td className="px-2.5 py-1.5 text-gray-600">{it.tinhTrang}</td>
                </tr>
              ))}</tbody>
            </table>
          )}
        </td></tr>
      )}
    </>
  )
}

// Danh sách đợt huỷ của 1 kho: "Đang làm" (thẻ có thanh bước có tên, 2 dòng hàng đầu, việc tiếp theo) và "Đã huỷ xong"
// (mỗi đợt 1 dòng gọn, lọc theo tháng huỷ xong — luôn có tháng hiện tại).
const BATCH_SHORT = ['Lập BB', 'Ký đủ BB', 'Kế toán xuất huỷ', 'Huỷ xong']
const batchNext = b => [`Lập / in biên bản huỷ`, 'Ký đủ biên bản huỷ', `Chờ kế toán ${b.keToan || ''} xuất huỷ`.replace('  ', ' ')][b.step] || ''
function BatchList({ bs, mon, onMon, onOpen }) {
  const last = BATCH_STEPS.length - 1
  const doing = bs.filter(b => b.step < last)
  const done = bs.filter(b => b.step === last)
  const months = [...new Set([monthKey(), ...done.map(b => monthKey(b.stepAt))])].sort().reverse()
  const shown = done.filter(b => monthKey(b.stepAt) === mon)
  const head = (t, n) => <span className="text-xs font-bold uppercase tracking-wide text-gray-400 flex items-center gap-1.5">{t}<span className="px-1.5 rounded-full border border-gray-200 bg-gray-50 normal-case tracking-normal font-semibold">{n}</span></span>
  return (
    <>
      <div className="mt-1">{head('Đợt huỷ đang làm', doing.length)}</div>
      {doing.length === 0 ? <div className="text-sm text-gray-400">Không có đợt nào đang làm.</div> : doing.map(b => {
        const days = daysSince(b.stepAt)
        const items = b.items || []
        return (
          <button key={b.id} type="button" onClick={() => onOpen(b.id)} aria-label={`Mở đợt ${b.no}`} className="text-left rounded-xl border border-gray-200 p-3 hover:shadow-sm flex flex-col gap-2.5" style={{ borderLeft: `4px solid ${KIND_BORDER.batch}` }}>
            <div className="flex flex-wrap items-center gap-2"><b className="font-mono text-sm">{b.no}</b><span className="text-xs text-gray-400">tạo {fmtDateVi(b.createdAt)} · {b.entries.length} mục · {items.length} dòng hàng</span>
              {days >= 3 && <span className="ml-auto text-[11px] font-bold text-red-600 bg-red-50 rounded-full px-2 py-0.5">{days} ngày</span>}</div>
            {items.length > 0 && (
              <div className="text-xs bg-slate-50 rounded-lg px-2 py-1.5 flex flex-col gap-0.5">
                {items.slice(0, 2).map((it, i) => <div key={i} className="truncate">{it.tenHang || it.maHang}{it.soLo ? ` · lô ${it.soLo}` : ''} · <b>{it.soLuong ?? ''} {it.dvt}</b>{it.tinhTrang ? <span className="text-gray-500"> · {it.tinhTrang}</span> : null}</div>)}
                {items.length > 2 && <div className="text-gray-500">+ {items.length - 2} dòng hàng khác</div>}
              </div>
            )}
            <div className="grid grid-cols-4 gap-1" aria-label="Tiến độ đợt huỷ">
              {BATCH_SHORT.map((t, i) => (
                <div key={t} className={`flex flex-col gap-1 text-[11px] min-w-0 ${i === b.step ? 'font-bold' : i < b.step ? 'text-gray-700' : 'text-gray-400'}`} style={i === b.step ? { color: KIND_BORDER.batch } : undefined}>
                  <i className="block h-1.5 rounded" style={{ background: i <= b.step ? KIND_BORDER.batch : '#e5e7eb', opacity: i === b.step ? 0.5 : 1 }} />
                  <span className="truncate">{t}</span>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-sm">Việc tiếp theo: <b className="text-[#1e3a5f]">{batchNext(b)}</b><span className="ml-auto text-xs font-semibold text-white bg-[#1e3a5f] rounded-lg px-3 py-1">Mở đợt</span></div>
          </button>
        )
      })}
      <div className="mt-1 flex flex-wrap items-center gap-2">{head('Đã huỷ xong', shown.length)}
        <select value={mon} onChange={e => onMon(e.target.value)} aria-label="Tháng huỷ xong" className="ml-auto border border-gray-200 rounded-lg px-2 py-1 text-xs">
          {months.map(m => <option key={m} value={m}>{fmtMonthVi(m)}{m === monthKey() ? ' (tháng này)' : ''} · {done.filter(b => monthKey(b.stepAt) === m).length} đợt</option>)}
        </select>
      </div>
      <div className="rounded-xl border border-gray-200 overflow-hidden">
        {shown.length === 0 ? <div className="px-3 py-2 text-sm text-gray-400">Tháng này chưa có đợt nào huỷ xong.</div> : shown.map(b => (
          <button key={b.id} type="button" onClick={() => onOpen(b.id)} aria-label={`Mở đợt ${b.no}`} className="w-full text-left grid items-center gap-2 px-3 py-2 border-t border-gray-100 first:border-t-0 hover:bg-slate-50 text-sm" style={{ gridTemplateColumns: 'minmax(0,1.2fr) minmax(0,1fr) auto' }}>
            <b className="font-mono truncate">{b.no}</b>
            <span className="text-xs text-gray-500 truncate">xong {fmtDateVi(b.stepAt)} · {(b.items || []).length} dòng hàng</span>
            <span className="text-[11px] font-bold text-green-700 bg-green-50 rounded-full px-2 py-0.5 whitespace-nowrap">✓ Huỷ xong</span>
          </button>
        ))}
      </div>
    </>
  )
}

// Link riêng cho từng kế toán (trang #ketoan=<mã>, không đăng nhập — supabase/functions/ke-toan): tạo, chép, đổi link.
// Chọn dòng hàng của 1 mục Chờ huỷ để gửi thẳng nhà máy / thay vỏ bán lại (mặc định chọn hết; bỏ tick dòng nào thì dòng đó ở lại Chờ huỷ).
const itemText = it => `${it.maHang} ${it.tenHang} · lô ${it.soLo || '—'} · ${it.soLuong ?? ''} ${it.dvt} · ${it.tinhTrang}`
function XuLyModal({ entry, route, onClose, onOk }) {
  const x = XU_LY[route]
  const [ids, setIds] = useState(() => entry.items.map(it => it.rowId))
  return (
    <Modal title={`${x.label} — ${entry.who}`} onClose={onClose}>
      <div className="text-xs text-gray-500">{route === 'nm' ? 'Hàng gửi thẳng về nhà máy, không làm biên bản huỷ.' : 'Hàng chỉ rách / móp vỏ: thay vỏ rồi nhập lại kho bán.'} Tick dòng hàng đi theo cách này; dòng không tick ở lại Chờ huỷ.</div>
      <div className="flex flex-col gap-1.5">
        {entry.items.map(it => (
          <label key={it.rowId} className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={ids.includes(it.rowId)} onChange={() => setIds(v => (v.includes(it.rowId) ? v.filter(k => k !== it.rowId) : [...v, it.rowId]))} aria-label={`Chọn dòng ${it.maHang} lô ${it.soLo}`} />
            <span>{itemText(it)}</span>
          </label>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={!ids.length} onClick={() => onOk(ids)} className="sheet-tab-action is-primary">Chuyển {ids.length} dòng sang {x.label}</button>
        <button type="button" onClick={onClose} className="sheet-tab-action">Huỷ</button>
      </div>
    </Modal>
  )
}

const XL_COLOR = { nm: '#6b46c1', ban: '#2f855a' }
function XuLyList({ route, list, onPatch, onAdvance, onBack, onUndo }) {
  const x = XU_LY[route]
  const last = x.steps.length - 1
  const open = list.filter(r => r.step < last)
  const done = list.filter(r => r.step >= last).sort((a, b) => String(b.stepAt).localeCompare(String(a.stepAt)))
  const card = r => (
    <div key={r.id} className="rounded-xl border border-gray-200 p-2.5 flex flex-col gap-1.5" style={{ borderLeft: `4px solid ${XL_COLOR[route]}` }}>
      <div className="flex flex-wrap items-center gap-1.5"><KindTag kind={r.src === 'loi' ? 'loi' : 'ps'} /><b className="text-sm">{r.who}</b><span className="text-xs text-gray-400">từ {fmtDateVi(r.createdAt)}</span></div>
      <div className="text-xs text-gray-500">{r.items.map((it, i) => <div key={i}>{itemText(it)}</div>)}</div>
      <Dots total={x.steps.length} current={r.step} color={XL_COLOR[route]} />
      <div className="text-xs font-semibold" style={{ color: XL_COLOR[route] }}>{r.step >= last ? '✓ ' : ''}{x.steps[r.step]}{r.step > 0 ? ` · ${fmtDateVi(r.stepAt)}` : ''}</div>
      <div className="grid gap-1.5" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
        <label className="flex flex-col text-[11px] text-gray-500">{x.ngay}<input type="date" value={r.ngay || ''} onChange={e => onPatch(r.id, { ngay: e.target.value })} aria-label={`${x.ngay} ${r.who}`} className="border border-gray-200 rounded-lg px-2 py-1 text-sm text-gray-800" /></label>
        <label className="flex flex-col text-[11px] text-gray-500">{x.so}<input value={r.so || ''} onChange={e => onPatch(r.id, { so: e.target.value })} aria-label={`${x.so} ${r.who}`} className="border border-gray-200 rounded-lg px-2 py-1 text-sm text-gray-800" /></label>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {r.step < last && <button type="button" onClick={() => onAdvance(r.id)} className="sheet-tab-action is-primary">{x.steps[r.step + 1]} →</button>}
        {r.step > 0 && <button type="button" onClick={() => onBack(r.id)} className="sheet-tab-action">← Lùi 1 bước</button>}
        {r.step === 0 && <button type="button" onClick={() => onUndo(r.id)} className="sheet-tab-action">Trả về Chờ huỷ</button>}
      </div>
    </div>
  )
  if (!list.length) return null
  return (
    <div className="flex flex-col gap-2" aria-label={x.label} role="group">
      <span className="text-xs font-bold uppercase tracking-wide" style={{ color: XL_COLOR[route] }}>{x.label} ({open.length}) <span className="normal-case font-normal text-gray-400">· {x.note}</span></span>
      {open.map(card)}
      {done.length > 0 && <details className="text-xs"><summary className="cursor-pointer text-gray-500">Đã xong ({done.length})</summary><div className="flex flex-col gap-2 mt-2">{done.map(card)}</div></details>}
    </div>
  )
}

function KtLinksModal({ data, onClose }) {
  const [links, setLinks] = useState(readKtLinks)
  const [msg, setMsg] = useState('')
  const copy = (name, token, done = 'Đã chép link') => {
    const url = ktLinkUrl(token)
    const ok = () => setMsg(`${done} của ${name}. Gửi riêng cho ${name} qua Zalo.`)
    if (!navigator.clipboard?.writeText) { setMsg('Trình duyệt không cho chép tự động — anh bôi đen link trong ô để chép.'); return }
    navigator.clipboard.writeText(url).then(ok, () => setMsg('Trình duyệt chặn chép — anh bôi đen link trong ô để chép.'))
  }
  const make = name => {
    const next = { ...links, [name]: newKtToken() }
    writeKtLinks(next)
    setLinks(next)
    syncKtQueue()
    copy(name, next[name], links[name] ? 'Đã đổi link (link cũ hết dùng được) và chép link mới' : 'Đã tạo và chép link')
  }
  return (
    <Modal title="Link kế toán" onClose={onClose}>
      <p className="m-0 text-xs text-gray-500">Mỗi kế toán 1 link riêng, mở không cần đăng nhập: thấy hồ sơ khách trả / đợt huỷ đang chờ mình và bấm
        <b> "Đã xong"</b>. Hồ sơ tự chuyển bước khi kho mở tab này. Lộ link thì bấm <b>Đổi link</b>, link cũ hết dùng được ngay.
        Trang kế toán cần hàm <b>ke-toan</b> trên Supabase (xem supabase/README.md).</p>
      {msg && <div className="text-xs text-green-700" role="status">{msg}</div>}
      <div className="flex flex-col divide-y divide-gray-100">
        {KE_TOAN_LIST.map(name => {
          const p = ktPending(data, name)
          const n = p.cases.length + p.batches.length
          const token = links[name]
          return (
            <div key={name} className="py-2 flex flex-wrap items-center gap-2">
              <div className="min-w-44"><div className="text-sm font-semibold">{name}</div><div className="text-[11px] text-gray-500">{n ? `${n} việc đang chờ` : 'không có việc chờ'}</div></div>
              {token ? (
                <>
                  <input readOnly value={ktLinkUrl(token)} onFocus={e => e.target.select()} aria-label={`Link của ${name}`} className="flex-1 min-w-48 px-2 py-1 border border-gray-200 rounded-lg text-xs font-mono text-gray-600" />
                  <button type="button" onClick={() => copy(name, token)} className="sheet-tab-action">Chép link</button>
                  <button type="button" onClick={() => make(name)} className="sheet-tab-action">Đổi link</button>
                </>
              ) : <button type="button" onClick={() => make(name)} className="sheet-tab-action is-primary ml-auto"><Link2 size={13} /> Tạo link</button>}
            </div>
          )
        })}
      </div>
    </Modal>
  )
}

// Tab "Hàng trả & huỷ": bảng việc hồ sơ khách trả + khu Huỷ hàng (Chờ huỷ, đợt huỷ) cho Kho C / Kho DTP.
// initialOpen: { v2: 'case' | 'batch' | 'pool', id } — mở sẵn hồ sơ / đợt khi bấm từ Tra cứu hàng (mục Chờ huỷ: mở khu Huỷ hàng).
export default function FlowV2Tab({ initialOpen = null } = {}) {
  const [data, setData] = useState(() => readFlowV2())
  const [view, setView] = useState(initialOpen?.v2 === 'pool' ? 'huy' : 'board')
  const [khoFilter, setKhoFilter] = useState('all')
  const [kindFilter, setKindFilter] = useState('all')
  const [q, setQ] = useState('')
  const [doneMon, setDoneMon] = useState(() => monthKey())
  const [legacyMsg, setLegacyMsg] = useState('')
  const [openCase, setOpenCase] = useState(initialOpen?.v2 === 'case' ? initialOpen.id : null)
  const [openBatch, setOpenBatch] = useState(initialOpen?.v2 === 'batch' ? initialOpen.id : null)
  const [modal, setModal] = useState(null) // 'new' | 'kt' | { ps: 'C' | 'DTP' }
  const [sel, setSel] = useState({ C: [], DTP: [] })
  const [batchMon, setBatchMon] = useState(() => ({ C: monthKey(), DTP: monthKey() }))
  const [ktMsg, setKtMsg] = useState('')
  const [signSel, setSignSel] = useState([]) // hồ sơ đang tick ở cột Chờ ký
  const [bulkMsg, setBulkMsg] = useState('')
  const [addTo, setAddTo] = useState({}) // kho → đợt đang chọn để thêm mục Chờ huỷ vào
  const [tabSel, setTab] = useState(null) // tab bước đang xem (1–4); chưa chọn thì tab đầu còn hồ sơ
  const [lateOnly, setLateOnly] = useState(false)
  const [range, setRange] = useState({ from: '', to: '' }) // lọc theo ngày hoá đơn (yyyy-mm-dd)
  const [openRows, setOpenRows] = useState([]) // hồ sơ đang mở › xem hàng

  useEffect(() => {
    const reload = () => setData(readFlowV2())
    window.addEventListener(FLOWV2_EVENT, reload)
    return () => window.removeEventListener(FLOWV2_EVENT, reload)
  }, [])
  // Kế toán bấm "Đã xong" trên link riêng: khi mở tab / quay lại cửa sổ app thì đọc các xác nhận, chuyển bước, xoá khoá.
  useEffect(() => {
    let alive = true
    const pull = async () => {
      try {
        const rows = await fetchKtDone()
        if (!alive || !rows.length) return
        const cur = readFlowV2()
        const r = applyKtDone(cur, rows.map(x => x.value))
        if (r.applied.length) {
          writeFlowV2({ cases: r.cases, batches: r.batches, ...(r.pool !== cur.pool ? { pool: r.pool } : {}) })
          setKtMsg(`Kế toán đã bấm "Đã xong" trên link: ${r.applied.map(a => `${a.by} — ${a.label}`).join('; ')}.`)
        }
        removeKtDone(rows.map(x => x.key))
      } catch { /* mất mạng / chưa có quyền: lần mở tab sau đọc lại */ }
    }
    syncKtQueue()
    void pull()
    const onFocus = () => { void pull() }
    window.addEventListener('focus', onFocus)
    return () => { alive = false; window.removeEventListener('focus', onFocus) }
  }, [])
  const save = patch => { writeFlowV2(patch); setData(d => ({ ...d, ...patch })) }
  const saveCase = c => save({ cases: data.cases.map(x => (x.id === c.id ? c : x)) })
  const saveBatch = b => save({ batches: data.batches.map(x => (x.id === b.id ? b : x)) })

  const visible = useMemo(() => data.cases.filter(c => (khoFilter === 'all' || c.kho === khoFilter) && (kindFilter === 'all' || c.kind === kindFilter)
    && (!q.trim() || hitAll([c.khachHang, c.tenKhac, c.soDon, c.ghiChu, ...invoicesOf(c.traHang).map(x => x.soHD), ...c.items.flatMap(it => [it.maHang, it.tenHang, it.soLo])].join(' '), words(q)))), [data.cases, khoFilter, kindFilter, q])
  const batchById = id => data.batches.find(b => b.id === id)

  const caseObj = openCase && data.cases.find(c => c.id === openCase)
  if (caseObj) {
    return (
      <FlowV2CaseWorkspace c={caseObj} batch={caseObj.batchId ? batchById(caseObj.batchId) : null}
        onSave={saveCase}
        onAdvance={opts => save(advanceCase(data, caseObj.id, opts))}
        onSetDoneDate={ymd => save(setDoneDate(data, 'case', caseObj.id, ymd))}
        onBackStep={() => save(backCase(data, caseObj.id))}
        onClose={() => setOpenCase(null)}
        onOpenBatch={id => { setOpenCase(null); setOpenBatch(id) }}
        onGoHuy={() => { setOpenCase(null); setView('huy') }}
        onDelete={() => { save({ cases: data.cases.filter(c => c.id !== caseObj.id) }); setOpenCase(null) }} />
    )
  }
  const batchObj = openBatch && batchById(openBatch)
  if (batchObj) {
    return (
      <FlowV2BatchWorkspace b={batchObj}
        onSave={saveBatch}
        onAdvance={opts => save(advanceBatch(data, batchObj.id, opts))}
        onSetDoneDate={ymd => save(setDoneDate(data, 'batch', batchObj.id, ymd))}
        onBackStep={() => save(backBatch(data, batchObj.id))}
        onDissolve={() => { save(dissolveBatch(data, batchObj.id)); setOpenBatch(null); setView('huy') }}
        onRemoveItem={rowId => { const r = removeBatchItem(data, batchObj.id, rowId); save({ pool: r.pool, batches: r.batches, cases: r.cases }) }}
        onClose={() => { setOpenBatch(null); setView('huy') }}
        onOpenCase={id => { setOpenBatch(null); setOpenCase(id) }} />
    )
  }

  const createCase = (c, photos) => { const full = photos.length ? { ...c, photos } : c; save({ cases: [full, ...data.cases] }); setModal(null); setOpenCase(full.id) }
  const createBatch = kho => {
    const r = makeBatch(data, kho, sel[kho])
    if (!r.batchId) return
    save({ cases: r.cases, pool: r.pool, batches: r.batches })
    setSel(s => ({ ...s, [kho]: [] }))
    setOpenBatch(r.batchId)
  }
  // Thêm mục Chờ huỷ đã tick vào đợt đang lập biên bản rồi mở đợt để chỉnh sửa
  const addIntoBatch = (kho, batchId) => {
    const r = addToBatch(data, batchId, sel[kho])
    if (r === data) return
    save({ cases: r.cases, pool: r.pool, batches: r.batches })
    setSel(s => ({ ...s, [kho]: [] }))
    setOpenBatch(batchId)
  }
  const pullLegacy = () => {
    const r = importLegacy(data, readLegacySources())
    if (r.added.cases || r.added.batches) save({ cases: r.cases, batches: r.batches })
    setLegacyMsg(r.added.cases || r.added.batches
      ? `Đã lấy ${r.added.cases} hồ sơ khách trả và ${r.added.batches} đợt huỷ từ tab cũ, xếp vào Hoàn thành / Huỷ xong.`
      : 'Không có phiếu mới ở tab cũ — đã lấy hết từ trước.')
  }
  // Cột Chờ ký: các hồ sơ đã tick đã ký đủ → mỗi hồ sơ sang bước kế của loại mình (trả nguyên vẹn: kế toán nhập trả lại,
  // trả lỗi: nhập lại kho), giống bấm "Đã ký đủ" trong từng hồ sơ.
  const signAll = ids => {
    let s = data
    const moved = []
    for (const id of ids) {
      const c = s.cases.find(x => x.id === id)
      if (!c || stepOfCase(c).k !== 'kyNhap') continue
      s = { ...s, ...advanceCase(s, id) }
      moved.push(CASE_FLOWS[c.kind].steps[c.step + 1].t)
    }
    if (moved.length) save({ cases: s.cases, ...(s.pool !== data.pool ? { pool: s.pool } : {}) })
    setSignSel([])
    const byStep = [...new Set(moved)].map(t => `${moved.filter(x => x === t).length} sang "${t}"`).join(', ')
    setBulkMsg(moved.length ? `Đã chuyển ${moved.length} hồ sơ đã ký đủ: ${byStep}.` : '')
  }
  const late = visible.filter(c => daysSince(c.stepAt) >= 3 && stepOfCase(c).col < 4).length
  const atKt = visible.filter(c => stepOfCase(c).kt).length
  const openBatches = data.batches.filter(b => b.step < BATCH_STEPS.length - 1).length
  const xuLy = data.xuLy || []
  const openXl = xuLy.filter(r => r.step < XU_LY[r.route].steps.length - 1).length
  const saveXl = r => save({ ...(r.pool && r.pool !== data.pool ? { pool: r.pool } : {}), xuLy: r.xuLy, ...(r.cases !== data.cases ? { cases: r.cases } : {}) })
  // Tab bước + danh sách của tab: Hoàn thành chỉ tháng đang chọn (đang tìm thì mọi tháng); "quá 3 ngày" lọc hồ sơ đứng lâu.
  // Ngày hoá đơn: hồ sơ khách từ chối nhận có ngày hoá đơn ở Biên bản trả hàng; hồ sơ chưa có thì tính theo ngày tạo.
  // Nhiều hoá đơn: hồ sơ vào khoảng lọc khi có ít nhất 1 hoá đơn trong khoảng.
  const hdDays = c => { const d = invoicesOf(c.traHang).map(x => x.ngayHD).filter(Boolean); return d.length ? d : [c.createdAt ? toIsoDate(new Date(c.createdAt)) : ''] }
  const hasRange = !!(range.from || range.to)
  const inRange = c => !hasRange || hdDays(c).some(d => (!range.from || d >= range.from) && (!range.to || d <= range.to))
  const shownCases = visible.filter(c => inRange(c) && (!lateOnly || (daysSince(c.stepAt) >= 3 && stepOfCase(c).col < 4)))
  // Hoàn thành: đang tìm hoặc đang lọc khoảng ngày thì bỏ lọc tháng
  const inTab = ci => shownCases.filter(c => stepOfCase(c).col === ci && (ci !== 4 || q.trim() || hasRange || doneMonth(c) === doneMon))
  const countOf = ci => inTab(ci).length
  const tab = tabSel ?? ([1, 2, 3].find(ci => countOf(ci) > 0) || 1)
  const isSign = tab === 2, isDone = tab === 4
  const list = isDone ? [...inTab(4)].sort((x, y) => String(y.stepAt).localeCompare(String(x.stepAt))) : inTab(tab)
  const picked = isSign ? list.map(c => c.id).filter(id => signSel.includes(id)) : [] // chỉ tính hồ sơ đang hiện (theo bộ lọc)

  return (
    <div className="sheet-tab">
      <div className="sheet-tab-shell flex flex-col gap-3">
        <header className="sheet-tab-context flex-wrap gap-2">
          <span className="font-semibold">Hàng trả &amp; huỷ</span>
          <span className="text-xs text-gray-500">Bản dùng thử song song — dữ liệu riêng, không ảnh hưởng các tab cũ.</span>
          <button type="button" onClick={pullLegacy} className="sheet-tab-action ml-auto">Lấy dữ liệu từ tab cũ</button>
          <button type="button" onClick={() => setModal('kt')} className="sheet-tab-action"><Link2 size={13} /> Link kế toán</button>
          {view === 'board' && <button type="button" onClick={() => setModal('new')} className="sheet-tab-action is-primary"><Plus size={13} /> Tạo hồ sơ khách trả</button>}
        </header>
        {legacyMsg && <div className="text-xs text-green-700">{legacyMsg}</div>}
        {ktMsg && <div className="text-xs text-green-700" role="status">{ktMsg}</div>}
        {bulkMsg && <div className="text-xs text-green-700" role="status">{bulkMsg}</div>}

        <div className="flex flex-wrap gap-2" role="tablist">
          {[['board', 'Bảng việc khách trả'], ['huy', `Huỷ hàng · ${data.pool.length} chờ huỷ · ${openBatches} đợt đang làm${openXl ? ` · ${openXl} gửi nhà máy / thay vỏ` : ''}`]].map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={view === k} onClick={() => setView(k)}
              className={`px-3.5 py-2 rounded-xl text-sm font-semibold border ${view === k ? 'bg-[#1e3a5f] text-white border-[#1e3a5f]' : 'bg-white text-gray-500 border-gray-200'}`}>{l}</button>
          ))}
        </div>

        {view === 'board' ? (
          <section className="bg-white rounded-2xl border border-gray-200 flex flex-col min-w-0" aria-label="Bảng việc hồ sơ khách trả">
            <div className="flex flex-wrap items-center gap-2 p-3">
              <div className="relative flex-1 min-w-56">
                <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
                <input value={q} onChange={e => setQ(e.target.value)} placeholder="Tìm khách hàng, tên khác, sản phẩm, mã hàng, số lô, số đơn…" aria-label="Tìm hồ sơ" className="w-full pl-8 pr-2 py-2 border border-gray-200 rounded-lg text-sm" />
              </div>
              <select value={khoFilter} onChange={e => setKhoFilter(e.target.value)} aria-label="Kho" className="border border-gray-200 rounded-lg px-2 py-2 text-sm bg-white">
                <option value="all">Tất cả kho</option><option value="C">Kho C</option><option value="DTP">Kho DTP</option>
              </select>
              <select value={kindFilter} onChange={e => setKindFilter(e.target.value)} aria-label="Loại" className="border border-gray-200 rounded-lg px-2 py-2 text-sm bg-white">
                <option value="all">Mọi loại</option><option value="tra">Trả nguyên vẹn</option><option value="loi">Trả lỗi · đổi hàng</option><option value="hd">Xuất lại hoá đơn</option>
              </select>
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-gray-500" title="Hồ sơ chưa ghi ngày hoá đơn thì lọc theo ngày tạo hồ sơ">Ngày hoá đơn từ
                <input type="date" value={range.from} max={range.to || undefined} onChange={e => setRange(v => ({ ...v, from: e.target.value }))} aria-label="Từ ngày" className="border border-gray-200 rounded-lg px-2 py-1.5 text-sm text-gray-800" />
                đến
                <input type="date" value={range.to} min={range.from || undefined} onChange={e => setRange(v => ({ ...v, to: e.target.value }))} aria-label="Đến ngày" className="border border-gray-200 rounded-lg px-2 py-1.5 text-sm text-gray-800" />
                {hasRange && <button type="button" onClick={() => setRange({ from: '', to: '' })} className="px-1.5 text-gray-400 hover:text-gray-700" aria-label="Bỏ lọc ngày"><X size={14} /></button>}
              </div>
              {late > 0 && <button type="button" onClick={() => setLateOnly(v => !v)} aria-pressed={lateOnly}
                className={`px-2.5 py-1.5 rounded-full border text-xs font-semibold ${lateOnly ? 'bg-red-600 border-red-600 text-white' : 'border-red-300 text-red-700 bg-red-50'}`}>⚠ {late} hồ sơ đứng 1 bước quá 3 ngày</button>}
              {atKt > 0 && <span className="px-2.5 py-1.5 rounded-full border border-gray-200 text-gray-500 text-xs">{atKt} hồ sơ đang chờ kế toán</span>}
            </div>
            <div className="flex overflow-x-auto border-y border-gray-200 bg-slate-50" role="tablist" aria-label="Bước">
              {BOARD_COLS.map(([ci, title]) => (
                <button key={ci} type="button" role="tab" aria-selected={tab === ci} onClick={() => { setTab(ci); setSignSel([]) }}
                  className={`flex items-center gap-1.5 px-4 py-3 text-sm font-semibold whitespace-nowrap border-b-2 ${tab === ci ? 'border-[#1d6fd1] text-[#1d6fd1] bg-white' : 'border-transparent text-gray-700 hover:text-gray-900'}`}>
                  {title}<span className="px-1.5 rounded-md bg-blue-50 text-[#1d6fd1] text-xs tabular-nums">{countOf(ci)}</span>
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-gray-200 text-xs text-gray-500">
              <span>{BOARD_COLS.find(([ci]) => ci === tab)?.[2]} · {list.length} hồ sơ</span>
              {isSign && picked.length > 0 && <button type="button" onClick={() => signAll(picked)} className="sheet-tab-action is-primary">Đã ký đủ → chuyển tiếp ({picked.length})</button>}
              {isSign && picked.length > 0 && <span>Trả nguyên vẹn sang kế toán nhập trả lại, trả lỗi sang nhập lại kho.</span>}
              {isDone && (q.trim() || hasRange ? <span>{hasRange ? 'đang lọc theo ngày hoá đơn, mọi tháng' : 'đang tìm trên mọi tháng'}</span> : (
                <select value={doneMon} onChange={e => setDoneMon(e.target.value)} aria-label="Tháng hoàn thành" className="ml-auto rounded-lg border border-gray-200 bg-white px-2 py-1 text-xs">
                  {doneMonthOptions(data.cases).map(m => <option key={m} value={m}>{fmtMonthVi(m)}{m === monthKey() ? ' (tháng này)' : ''} · {data.cases.filter(c => doneMonth(c) === m).length} hồ sơ</option>)}
                </select>
              ))}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-[13px] border-collapse" style={{ minWidth: 1040 }}>
                <thead className="bg-slate-50 text-xs text-gray-500"><tr>
                  {isSign && <th className="px-2.5 py-2 w-9 text-center"><input type="checkbox" checked={list.length > 0 && picked.length === list.length} aria-label="Chọn tất cả hồ sơ chờ ký" className="w-4 h-4 accent-[#1e3a5f]"
                    ref={el => { if (el) el.indeterminate = picked.length > 0 && picked.length < list.length }}
                    onChange={e => setSignSel(e.target.checked ? list.map(c => c.id) : [])} /></th>}
                  <th className="w-7" /><th className="px-2.5 py-2 w-10 text-center font-semibold">STT</th>
                  {['Loại · Kho', 'Khách hàng', 'Số đơn · HĐ', 'Bước hiện tại', 'Tạo lúc', isDone ? 'Hoàn thành' : 'Đứng bước', 'Kế toán', ''].map((h, k) => <th key={k} className="px-2.5 py-2 text-left font-semibold whitespace-nowrap">{h}</th>)}
                </tr></thead>
                <tbody>
                  {list.length === 0 ? <tr><td colSpan={isSign ? 11 : 10} className="px-3 py-8 text-center text-gray-400">{data.cases.length === 0 ? 'Chưa có hồ sơ nào. Bấm "Tạo hồ sơ khách trả" để bắt đầu.' : 'Không có hồ sơ nào ở bước này.'}</td></tr>
                    : list.map((c, k) => <CaseRow key={c.id} c={c} stt={k + 1} q={q} batch={c.batchId ? batchById(c.batchId) : null} onOpen={() => setOpenCase(c.id)}
                      open={openRows.includes(c.id)} onToggle={() => setOpenRows(r => (r.includes(c.id) ? r.filter(x => x !== c.id) : [...r, c.id]))}
                      {...(isSign ? { selected: signSel.includes(c.id), onSelect: on => setSignSel(sel0 => (on ? [...sel0, c.id] : sel0.filter(x => x !== c.id))) } : {})} />)}
                </tbody>
              </table>
            </div>
          </section>
        ) : (
          <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))' }}>
            {['C', 'DTP'].map(kho => {
              const items = data.pool.filter(e => e.kho === kho)
              const picked = sel[kho]
              const bs = data.batches.filter(b => b.kho === kho)
              const drafts = bs.filter(b => b.step === 0) // đợt còn ở bước lập biên bản: thêm mục được
              const toggle = id => setSel(s => ({ ...s, [kho]: s[kho].includes(id) ? s[kho].filter(x => x !== id) : [...s[kho], id] }))
              return (
                <section key={kho} className="bg-white rounded-2xl border border-gray-200 p-4 flex flex-col gap-3 min-w-0" aria-label={`Huỷ hàng Kho ${kho}`}>
                  <h2 className="m-0 text-base font-semibold flex items-center gap-2"><KhoTag kho={kho} /> Huỷ hàng</h2>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase tracking-wide text-gray-400">Chờ huỷ ({items.length})</span>
                    <button type="button" onClick={() => setModal({ ps: kho })} className="sheet-tab-action"><Plus size={13} /> Thêm hàng phát sinh (cận date / lỗi)</button>
                  </div>
                  {items.length === 0 ? <div className="text-sm text-gray-400">Không có hàng chờ huỷ.</div> : items.map(e => (
                    <label key={e.id} className={`grid gap-2 rounded-xl border p-2.5 cursor-pointer ${picked.includes(e.id) ? 'border-[#1e3a5f] bg-slate-50' : 'border-gray-200'}`} style={{ gridTemplateColumns: '20px minmax(0,1fr)' }}>
                      <input type="checkbox" checked={picked.includes(e.id)} onChange={() => toggle(e.id)} aria-label={`Chọn ${e.who}`} className="mt-1" />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5"><KindTag kind={e.src === 'loi' ? 'loi' : 'ps'} /><b className="text-sm">{e.who}</b><span className="text-xs text-gray-400">vào {fmtDateVi(e.addedAt)}{e.pxk ? ` · PXK ${e.pxk.name}` : ''}</span>
                          <button type="button" onClick={ev => { ev.preventDefault(); ev.stopPropagation(); setModal({ ps: kho, entry: e }) }} aria-label={`Sửa ${e.who}`} className="ml-auto text-xs font-semibold text-[#1d6fd1] hover:underline">Sửa</button>
                          {/* Mục phát sinh không cần nữa thì xoá hẳn; mục hàng lỗi khách trả gắn với hồ sơ — lùi ở hồ sơ, không xoá ở đây */}
                          {e.src !== 'loi' && <button type="button" onClick={ev => {
                            ev.preventDefault(); ev.stopPropagation()
                            if (!window.confirm(`Xoá mục "${e.who}" (${e.items.length} dòng hàng) khỏi Chờ huỷ? Không thể hoàn tác.`)) return
                            save({ pool: data.pool.filter(x => x.id !== e.id) })
                            setSel(s0 => ({ ...s0, [kho]: s0[kho].filter(x => x !== e.id) }))
                          }} aria-label={`Xoá ${e.who}`} className="text-xs font-semibold text-red-600 hover:underline">Xoá</button>}</div>
                        <div className="text-xs text-gray-500">{e.items.map(it => itemText(it)).map((t, i) => <div key={i}>{t}</div>)}</div>
                        <div className="flex flex-wrap gap-1.5 mt-1.5">
                          {Object.entries(XU_LY).map(([rk, x]) => (
                            <button key={rk} type="button" onClick={ev => { ev.preventDefault(); ev.stopPropagation(); setModal({ xl: rk, entry: e }) }} aria-label={`${x.label} ${e.who}`}
                              className="px-2 py-0.5 rounded-full border text-[11.5px] font-semibold bg-white hover:bg-gray-50" style={{ borderColor: XL_COLOR[rk], color: XL_COLOR[rk] }}>→ {x.btn}</button>
                          ))}
                        </div>
                      </div>
                    </label>
                  ))}
                  <div className="flex flex-wrap gap-2">
                    <button type="button" disabled={!picked.length} onClick={() => createBatch(kho)} className="sheet-tab-action is-primary">Tạo đợt huỷ{picked.length ? ` (${picked.length} mục)` : ''}</button>
                    {picked.length > 0 && drafts.length > 0 && (
                      <span className="inline-flex flex-wrap items-center gap-1.5">
                        <select value={addTo[kho] || drafts[0].id} onChange={ev => setAddTo(x => ({ ...x, [kho]: ev.target.value }))} aria-label={`Đợt huỷ để thêm vào (Kho ${kho})`} className="border border-gray-200 rounded-lg px-2 py-1.5 text-xs bg-white">
                          {drafts.map(b => <option key={b.id} value={b.id}>{b.no} · {(b.items || []).length} dòng hàng</option>)}
                        </select>
                        <button type="button" onClick={() => addIntoBatch(kho, addTo[kho] || drafts[0].id)} className="sheet-tab-action">Thêm vào đợt ({picked.length} mục)</button>
                      </span>
                    )}
                    {items.length > 0 && <button type="button" onClick={() => setSel(s => ({ ...s, [kho]: picked.length === items.length ? [] : items.map(e => e.id) }))} className="sheet-tab-action">{picked.length === items.length ? 'Bỏ chọn hết' : 'Chọn hết'}</button>}
                  </div>
                  <div className="text-xs text-gray-400">Tick các mục muốn huỷ chung 1 bộ biên bản. Cần huỷ gấp thì tick 1 mục là đủ. Không làm BB huỷ, gửi thẳng nhà máy thì bấm <b>→ XL, gửi về NM</b>; hàng chỉ rách / móp vỏ thì <b>→ Thay vỏ, nhập lại bán</b>.{drafts.length > 0 ? ' Đợt chưa in / ký (còn ở bước lập biên bản) thì thêm mục vào được.' : ''}</div>
                  {Object.keys(XU_LY).map(rk => (
                    <XuLyList key={rk} route={rk} list={xuLy.filter(r => r.kho === kho && r.route === rk)}
                      onPatch={(id, p) => save({ xuLy: xuLy.map(r => (r.id === id ? { ...r, ...p } : r)) })}
                      onAdvance={id => saveXl(advanceXuLy(data, id))} onBack={id => saveXl(backXuLy(data, id))} onUndo={id => saveXl(undoXuLy(data, id))} />
                  ))}
                  <BatchList bs={bs} mon={batchMon[kho]} onMon={m => setBatchMon(x => ({ ...x, [kho]: m }))} onOpen={setOpenBatch} />
                </section>
              )
            })}
          </div>
        )}
      </div>
      {modal === 'kt' && <KtLinksModal data={data} onClose={() => setModal(null)} />}
      {modal === 'new' && <NewCaseModal onClose={() => setModal(null)} onCreate={createCase} />}
      {modal?.xl && <XuLyModal key={modal.entry.id} entry={modal.entry} route={modal.xl} onClose={() => setModal(null)}
        onOk={ids => { saveXl(moveToXuLy(data, modal.entry.id, ids, modal.xl)); setSel(s => ({ ...s, [modal.entry.kho]: s[modal.entry.kho].filter(x => x !== modal.entry.id) })); setModal(null) }} />}
      {modal?.ps && <PsModal key={modal.entry?.id || 'new'} kho={modal.ps} entry={modal.entry || null} onClose={() => setModal(null)}
        onAdd={entry => { save({ pool: modal.entry ? data.pool.map(e => (e.id === entry.id ? entry : e)) : [entry, ...data.pool] }); setModal(null) }} />}
    </div>
  )
}
