import { useMemo, useRef, useState } from 'react'
import * as XLSX from 'xlsx'
import { toPng } from 'html-to-image'
import { Download, Pencil, RefreshCw, Save, Plus, Trash2, Truck, Upload, UserPlus, Users, X } from 'lucide-react'
import { opsStore, refreshSetting } from '../data/workspace'
import { parseStaffRoster } from '../utils/warehouseStaffFilter'
import { KH_CHUA_GIAO, MIN_TUYEN, buildBaoCaoSo, buildBaoCaoTuanHcm, parseBctSheet, parseStaffPaste, weekMismatch, addDays } from '../utils/baoCaoTuanHcm'
import { DonDatTracker, ReportSO, ReportTT } from './BaoCaoTuanReports'
import { SHIPCOD_KEY, applyShipCod } from '../utils/shipCod'

// Báo cáo giao ban tuần — mẫu mới (Demo), kho HCM. Chạy song song, không đụng các tab báo cáo cũ.
// 2 luồng đơn tách riêng như bản cũ: Đơn truyền thống (4 file) và Đơn SO (2 file); mỗi file 1 ô đánh số.
// Mỗi tuần: tải file → xem báo cáo → Lưu tuần này; tuần sau bấm Bắt đầu tuần mới; xem lại tuần cũ theo Năm › Tháng › Tuần.
const FILE_KEY = slot => `bctuan_hcm_f_${slot}`
const ROSTER_KEY = 'unified_trial_hcm_staff_roster' // dùng chung với tab Chi tiết giao hàng theo kênh (bản cũ)
const STAFF_KEY = 'bctuan_giaohang_staff'
const HOTRO_KEY = 'bctuan_hotro_kho_hcm' // Nhân viên hỗ trợ kho HCM: được tính đơn, gộp dòng NV hỗ trợ giao
const NVKD_KEY = 'bctuan_nvkd'
const GAN_SHOP_KEY = 'bctuan_so_gan_shop' // { mã kiện: mã shop } — shop anh chọn cho đơn TMĐT không rõ mã khách
const EDIT_KEY = 'bctuan_vande_edit' // phần anh sửa ở mục Vấn đề phát sinh, theo mã kiện
const WEEKS_KEY = 'bctuan_hcm_weeks'
const TITLE_KEY = 'bctuan_hcm_title'
const RANGE_KEY = 'bctuan_hcm_range'
const GAN_KEY = 'bctuan_hcm_tuyen_gan' // tuyến anh gán tay cho đơn ở dòng "Khác" của bảng tuyến: { mã kiện: tên khu vực | 'chanh' }
const MANUAL_KEY = 'bctuan_hcm_manual' // số nhập tay như bản cũ: chưa giao theo khách hàng (Đơn C, Đơn DTP), chưa gửi chành (Đơn C)

const FLOWS = [{ key: 'tt', label: 'Đơn truyền thống' }, { key: 'so', label: 'Đơn SO' }]
const SLOT = {
  dsgh: { flow: 'tt', n: 1, req: true, label: 'Danh sách giao hàng', src: 'Hệ thống Logistics › Danh sách giao hàng', use: 'Trạng thái giao, người giao, phương tiện, tỉnh, thu hộ', empty: 'chưa dựng được báo cáo' },
  dtt: { flow: 'tt', n: 2, label: 'Bảng check kiện hàng', src: 'Đơn truyền thống › Bảng check kiện hàng', use: 'Người đóng hàng để lọc đơn xuất kho HCM · tách Đơn C / Đơn DTP · đối tác (chành xe)', empty: 'chưa lọc được kho HCM, chưa tách Đơn C / Đơn DTP' },
  vtpC: { flow: 'tt', n: 3, label: 'ViettelPost — Kho C', src: 'VTP › Danh sách vận đơn đầy đủ (CPC1 – CN HCM) — xuất đúng tuần báo cáo', use: 'Đếm đơn VTP của Đơn C (chỉ vận đơn người gửi CN HCM) + trạng thái, lý do giao không thành công', empty: 'chưa đếm được đơn VTP Kho C' },
  vtpD: { flow: 'tt', n: 4, label: 'ViettelPost — Kho DTP', src: 'VTP › Danh sách vận đơn đầy đủ (Upharma – HCM) — xuất đúng tuần báo cáo', use: 'Đếm đơn VTP của Đơn DTP (chỉ vận đơn người gửi Upharma – HCM) + trạng thái, lý do giao không thành công', empty: 'chưa đếm được đơn VTP Kho DTP' },
  cb: { flow: 'tt', n: 5, label: 'Đơn hàng gộp cùng khách hàng (CB)', src: 'Danh sách đơn hàng gộp cùng khách hàng — xuất đúng tuần báo cáo', use: 'Chỉ cần khi vận đơn VTP gộp phiếu CB không có trong Bảng check kiện hàng — app đã đếm số đơn theo Bảng check (số hoá đơn cùng Mã vận đơn)', empty: 'app đếm số đơn vận đơn gộp CB theo Bảng check kiện hàng (ô 2)', opt: true },
  // SPX-U: tài khoản SPX của Upharma (Đơn DTP). Tuần có gửi mới tải, không bắt buộc.
  spxD: { flow: 'tt', n: 6, label: 'SPX-U — Kho DTP', src: 'SPX (tài khoản Upharma) › Xuất danh sách vận đơn — tuần nào có gửi SPX-U mới cần', use: 'Trạng thái, lý do giao không thành công của Đơn DTP giao qua SPX-U', empty: 'tuần không gửi SPX-U thì để trống (đơn SPX-U tạm tính đang giao)', opt: true },
  so: { flow: 'so', n: 1, req: true, label: 'Báo cáo đóng gói (Đơn SO)', src: 'Báo cáo đóng gói các kiện hàng — Đơn TMĐT / Đơn Website — xuất đúng tuần báo cáo', use: 'Lọc kho HCM · đếm đơn sàn theo 4 shop · danh sách đơn website', empty: 'chưa dựng được báo cáo' },
  spx: { flow: 'so', n: 2, label: 'cod_SPX', src: 'SPX › Xuất danh sách vận đơn', use: 'Trạng thái, lý do giao không thành công, tỉnh nhận của đơn website giao qua SPX (đơn website giao VTP / trực tiếp lấy từ file của luồng Đơn truyền thống)', empty: 'đơn website SPX tạm tính đang giao' },
}
const SLOT_KEYS = Object.keys(SLOT)
// Khoảng ngày cần xuất của từng file (để khỏi phải nhớ): rong2 = từ 2 tuần trước → hết tuần · dung = đúng tuần (file đếm thẳng)
// tra = đúng tuần, rộng hơn cũng được (chỉ để tra) · spx = từ 1 tuần trước → ngày xuất (giờ tải là mốc tính Đơn đạt)
const XUAT = { dsgh: 'rong2', dtt: 'rong2', vtpC: 'dung', vtpD: 'dung', cb: 'tra', spxD: 'tra', so: 'dung', spx: 'spx' }
const xuatText = (k, wk) => {
  const t = XUAT[k]
  const has = wk?.from && wk?.to
  const d = iso => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
  if (t === 'rong2') return has ? `${d(addDays(wk.from, -14))} → ${d(wk.to)} (từ 2 tuần trước → hết tuần; app tự bỏ phần thừa)` : 'từ 2 tuần trước → hết tuần báo cáo (app tự bỏ phần thừa)'
  if (t === 'dung') return has ? `đúng ${d(wk.from)} → ${d(wk.to)} (file đếm thẳng — không xuất rộng hơn)` : 'đúng tuần báo cáo (file đếm thẳng — không xuất rộng hơn)'
  if (t === 'tra') return has ? `${d(wk.from)} → ${d(wk.to)}, rộng hơn cũng được (chỉ để tra)` : 'đúng tuần, rộng hơn cũng được (chỉ để tra)'
  return has ? `${d(addDays(wk.from, -7))} → ngày xuất file (xuất sau khi hết tuần)` : 'từ 1 tuần trước → ngày xuất file (xuất sau khi hết tuần)'
}
// Loại file app nhận ra (parseBctSheet) → ô nhận được. Bảng check kiện hàng và Báo cáo đóng gói cùng dạng cột.
const ACCEPT = { dsgh: 'dsgh', dtt: 'dtt', vtpC: 'vtpC', vtpD: 'vtpD', cb: 'cb', spxD: 'spx', so: 'dtt', spx: 'spx' }
const KIND_LABEL = { dsgh: 'Danh sách giao hàng', dtt: 'Bảng check kiện hàng / Báo cáo đóng gói', vtpC: 'VTP Kho C (người gửi CPC1)', vtpD: 'VTP Kho DTP (người gửi Upharma)', spx: 'file vận đơn SPX (cod_SPX / SPX-U)', cb: 'Đơn hàng gộp cùng khách hàng (CB)' }

const readJson = (k, f) => { try { const raw = opsStore.getItem(k); return raw ? JSON.parse(raw) ?? f : f } catch { return f } }
const fmt = n => Number(n || 0).toLocaleString('vi-VN')
const dm = iso => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '')
const hm = iso => (iso ? new Date(iso).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }) : '')
const chip = 'rounded-lg border border-gray-200 bg-white px-2 py-1'
const chipW = 'rounded-lg border border-amber-300 bg-amber-50 text-amber-800 px-2 py-1'
const selCls = 'border border-gray-200 rounded-md px-2 py-1 text-xs bg-white'

async function readFile(file) {
  const wb = XLSX.read(await file.arrayBuffer())
  for (const name of wb.SheetNames) {
    const parsed = parseBctSheet(XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: '', raw: true }))
    if (parsed) return parsed
  }
  return null
}

function FileSlot({ k, file, err, warn = '', xuat = '', onPick, onPickMany, onClear, onMove }) {
  const m = SLOT[k]
  const [drag, setDrag] = useState(false)
  const cls = err ? 'border-solid border-red-300 bg-white' : file ? 'border-solid border-green-300 bg-emerald-50/60' : m.req ? 'border-dashed border-amber-300 bg-amber-50' : 'border-dashed border-gray-300 bg-gray-50'
  const target = err?.target ? SLOT[err.target] : null
  return (
    <div data-testid={`slot-${k}`} className={`rounded-xl border-[1.5px] p-3 flex flex-col gap-1 min-w-0 ${cls} ${drag ? 'ring-2 ring-[#1e3a5f]' : ''}`}
      onDragOver={e => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)}
      onDrop={e => { e.preventDefault(); setDrag(false); const fs = [...(e.dataTransfer?.files || [])]; if (fs.length > 1 && onPickMany) onPickMany(fs); else if (fs[0]) onPick(fs[0]) }}>
      <div className="flex items-center gap-2 font-extrabold text-[13.5px]"><span className="w-[22px] h-[22px] rounded-full bg-[#1e3a5f] text-white text-xs flex items-center justify-center shrink-0">{m.n}</span><span className="leading-tight">{m.label}</span>{m.req && <span className="shrink-0 text-[10.5px] font-bold text-red-700 bg-red-100 rounded px-1 whitespace-nowrap">bắt buộc</span>}</div>
      <div className="text-[11.5px] text-gray-500">{m.src}</div>
      <div className="text-xs text-gray-700">{m.use}</div>
      {xuat && <div className="text-[11.5px] text-[#1e3a5f]" data-testid={`xuat-${k}`}>📅 <b>Xuất:</b> {xuat}</div>}
      {err ? <div className="text-xs font-semibold text-red-600">✕ {err.msg}</div>
        : file ? <div className="text-xs font-semibold text-emerald-700 break-all">✓ {file.name} · {fmt(file.rows.length)} dòng · {hm(file.at)}</div>
          : m.opt ? <div className="text-xs text-gray-500">Không bắt buộc — {m.empty}</div>
            : <div className="text-xs font-semibold text-amber-700">⚠ Chưa có file — {m.empty}</div>}
      {!err && file && warn && <div className={`text-xs font-semibold rounded-md px-2 py-1 border ${warn.startsWith('!') ? 'text-amber-800 bg-amber-50 border-amber-200' : 'text-red-700 bg-red-50 border-red-200'}`} data-testid={`warn-${k}`}>⚠ {warn.replace(/^!/, '')}</div>}
      <div className="flex flex-wrap gap-1.5 mt-0.5">
        {err ? (
          <>
            {target && <button type="button" className="sheet-tab-action is-primary" onClick={onMove}>Chuyển sang ô {target.n} ({FLOWS.find(f => f.key === target.flow).label})</button>}
            <button type="button" className="sheet-tab-action" onClick={() => onClear(true)}>Bỏ</button>
          </>
        ) : (
          <>
            <label className={`sheet-tab-action cursor-pointer ${file ? '' : 'is-primary'}`}><Upload size={12} /> {file ? 'Thay file' : 'Tải lên'}
              <input type="file" accept=".xlsx,.xls" hidden aria-label={`Tải file ${m.label}`} onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onPick(f) }} /></label>
            {file && <button type="button" className="sheet-tab-action" onClick={() => onClear(false)}>Xoá</button>}
          </>
        )}
      </div>
    </div>
  )
}

// Thả nhiều file 1 lần: app tự xếp vào ô. Bảng check / Báo cáo đóng gói và cod_SPX / SPX-U cùng dạng cột → dùng gợi ý của parseBctSheet.
const slotOfParsed = (parsed, flow) => (parsed.slot === 'dtt' ? parsed.hint || (flow === 'so' ? 'so' : 'dtt') : parsed.slot === 'spx' ? parsed.hint || (flow === 'so' ? 'spx' : 'spxD') : parsed.slot)

function BulkDrop({ busy, result, onFiles, onClose }) {
  const [drag, setDrag] = useState(false)
  return (
    <div data-testid="bulk-drop" className={`rounded-xl border-[1.5px] border-dashed px-3 py-2.5 flex flex-col gap-1.5 ${drag ? 'border-[#1e3a5f] bg-blue-50' : 'border-blue-300 bg-blue-50/50'}`}
      onDragOver={e => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)}
      onDrop={e => { e.preventDefault(); setDrag(false); const fs = [...(e.dataTransfer?.files || [])]; if (fs.length) onFiles(fs) }}>
      <div className="flex flex-wrap items-center gap-2">
        <Upload size={16} className="text-[#1e3a5f] shrink-0" />
        <span className="text-[13px] flex-1 min-w-[220px]"><b>Thả cùng lúc tất cả file của tuần vào đây</b> <span className="text-gray-500">— app tự nhận file nào vào ô nào, cả Đơn truyền thống và Đơn SO</span></span>
        <label className="sheet-tab-action is-primary cursor-pointer"><Upload size={12} /> Chọn nhiều file
          <input type="file" accept=".xlsx,.xls" multiple hidden aria-label="Chọn nhiều file cùng lúc" onChange={e => { const fs = [...(e.target.files || [])]; e.target.value = ''; if (fs.length) onFiles(fs) }} /></label>
      </div>
      {busy && <div className="text-xs text-gray-500">Đang đọc file…</div>}
      {result && (
        <div className="flex flex-col gap-0.5 text-xs" data-testid="bulk-result">
          {result.map((x, i) => (
            <div key={i} className={x.slot ? (x.boDe ? 'text-amber-700' : 'text-emerald-700') : 'text-red-600'}>
              {x.slot ? (x.boDe ? '⚠' : '✓') : '✕'} <span className="break-all">{x.name}</span>
              {x.slot ? <> → ô {SLOT[x.slot].n} <b>{SLOT[x.slot].label}</b> ({FLOWS.find(f => f.key === SLOT[x.slot].flow).label}){x.boDe ? ' — bị file sau cùng ô thay thế' : x.thay ? ' — thay file cũ' : ''}</> : <> — {x.msg}</>}
            </div>
          ))}
          <button type="button" className="self-start text-gray-500 hover:underline" onClick={onClose}>Ẩn kết quả</button>
        </div>
      )}
    </div>
  )
}

function RosterModal({ onClose, onSaved }) {
  const [text, setText] = useState(() => readJson(ROSTER_KEY, ''))
  const n = parseStaffRoster(text).size
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3 flex flex-col gap-2 shadow-lg" role="dialog" aria-label="Nhân sự kho HCM">
      <div className="flex items-center justify-between"><b className="text-sm">Nhân sự kho HCM ({n})</b><button type="button" onClick={onClose} aria-label="Đóng" className="p-1 text-slate-400 hover:text-slate-700"><X size={14} /></button></div>
      <p className="text-xs text-slate-500 m-0">Mỗi dòng 1 người, ghi đúng như cột Bốc hàng / Đóng hàng của file Đơn truyền thống, vd "Nguyễn Văn A (0900000000)". Dùng chung với tab Chi tiết giao hàng theo kênh (bản cũ) — sửa ở đâu cũng cập nhật cả 2.</p>
      <textarea value={text} onChange={e => setText(e.target.value)} rows={8} aria-label="Danh sách nhân sự kho HCM" className="w-full border border-slate-200 rounded-md px-2 py-1 text-xs font-mono" />
      <div><button type="button" className="sheet-tab-action is-primary" onClick={() => { opsStore.setItem(ROSTER_KEY, JSON.stringify(text)); onSaved(text) }}>Lưu danh sách</button></div>
    </div>
  )
}

function StaffModal({ staff, suggest, onClose, onSave, title = 'Nhân viên giao hàng — kho HCM', label = 'Nhân viên giao hàng', note = '' }) {
  const [list, setList] = useState(() => staff.map(s => ({ ...s })))
  const [paste, setPaste] = useState(null)
  const set = (i, k, v) => setList(l => l.map((s, j) => (j === i ? { ...s, [k]: v } : s)))
  const merge = add => setList(l => {
    const out = [...l]
    for (const s of add) if (!out.some(x => x.ten.trim().toLowerCase() === s.ten.trim().toLowerCase())) out.push(s)
    return out
  })
  const missing = suggest.filter(s => !list.some(x => x.ten.trim().toLowerCase() === s.ten.trim().toLowerCase()))
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3 flex flex-col gap-2 shadow-lg" role="dialog" aria-label={label}>
      <div className="flex items-center justify-between"><b className="text-sm">{title} ({list.length})</b><button type="button" onClick={onClose} aria-label="Đóng" className="p-1 text-slate-400 hover:text-slate-700"><X size={14} /></button></div>
      <p className="text-xs text-slate-500 m-0">{note || 'App khớp theo SĐT / ID giao hàng trong file (tên gõ khác vẫn nhận đúng). Mỗi người 1 dòng riêng ở bảng chi tiết nhân viên, kể cả người 0 đơn; đơn chưa ghi phương tiện lấy phương tiện mặc định. Đơn của người không có trong danh sách này và danh sách Nhân viên hỗ trợ kho HCM (văn phòng khác) bị loại hẳn.'}</p>
      <div className="overflow-x-auto"><table className="w-full text-xs border-collapse">
        <thead><tr className="text-slate-400 text-left"><th className="px-1.5 py-1 font-semibold">Tên</th><th className="px-1.5 py-1 font-semibold">SĐT / ID giao hàng</th><th className="px-1.5 py-1 font-semibold">Phương tiện mặc định</th><th /></tr></thead>
        <tbody>{list.map((s, i) => (
          <tr key={i}>
            <td className="px-1 py-0.5"><input value={s.ten} onChange={e => set(i, 'ten', e.target.value)} aria-label="Tên" className="w-full border border-slate-200 rounded px-1.5 py-0.5" /></td>
            <td className="px-1 py-0.5"><input value={s.sdt} onChange={e => set(i, 'sdt', e.target.value)} aria-label="SĐT" className="w-full border border-slate-200 rounded px-1.5 py-0.5" /></td>
            <td className="px-1 py-0.5"><select value={s.pt} onChange={e => set(i, 'pt', e.target.value)} aria-label="Phương tiện" className="w-full border border-slate-200 rounded px-1 py-0.5"><option value="xemay">Xe máy</option><option value="oto">Ô tô</option></select></td>
            <td className="px-1 py-0.5"><button type="button" aria-label={`Xoá ${s.ten}`} onClick={() => setList(l => l.filter((_, j) => j !== i))} className="text-slate-400 hover:text-red-600">×</button></td>
          </tr>
        ))}</tbody>
      </table></div>
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" className="sheet-tab-action" onClick={() => setList(l => [...l, { ten: '', sdt: '', pt: 'xemay' }])}>+ Thêm người</button>
        <button type="button" className="sheet-tab-action" onClick={() => setPaste(paste == null ? '' : null)}>Dán danh sách</button>
        {missing.length > 0 && <span className="text-[11px] font-bold rounded-md px-2 py-0.5 bg-amber-100 text-amber-800">{missing.length} người có trong file nhưng chưa có trong danh sách: {missing.slice(0, 5).map(s => s.ten).join(', ')}{missing.length > 5 ? '…' : ''}
          <button type="button" className="ml-1.5 underline" onClick={() => merge(missing)}>Thêm</button></span>}
      </div>
      {paste != null && (
        <div className="flex flex-col gap-1">
          <textarea value={paste} onChange={e => setPaste(e.target.value)} rows={4} placeholder={'Mỗi dòng: Tên · SĐT · Ô tô/Xe máy'} aria-label="Dán danh sách nhân viên giao hàng" className="w-full border border-slate-200 rounded-md px-2 py-1 text-xs" />
          <div><button type="button" className="sheet-tab-action" onClick={() => { merge(parseStaffPaste(paste)); setPaste(null) }}>Thêm vào danh sách</button></div>
        </div>
      )}
      <div><button type="button" className="sheet-tab-action is-primary" onClick={() => onSave(list.filter(s => s.ten.trim()).map(s => ({ ten: s.ten.trim(), sdt: s.sdt.trim(), pt: s.pt })))}>Lưu danh sách</button></div>
    </div>
  )
}


export default function BaoCaoTuanDemoTab() {
  const [files, setFiles] = useState(() => Object.fromEntries(SLOT_KEYS.map(k => [k, readJson(FILE_KEY(k), null)])))
  const [errs, setErrs] = useState({})
  const [rosterText, setRosterText] = useState(() => readJson(ROSTER_KEY, ''))
  const [staff, setStaff] = useState(() => readJson(STAFF_KEY, []))
  const [hoTro, setHoTro] = useState(() => readJson(HOTRO_KEY, []))
  const [showNgoai, setShowNgoai] = useState(false)
  const [showMiss, setShowMiss] = useState(false)
  const [nvkd, setNvkd] = useState(() => readJson(NVKD_KEY, {}))
  const [ganShop, setGanShop] = useState(() => readJson(GAN_SHOP_KEY, {}))
  const saveGanShop = changes => { const next = { ...readJson(GAN_SHOP_KEY, {}) }; for (const [k, v] of Object.entries(changes)) { if (v) next[k] = v; else delete next[k] } setGanShop(next); opsStore.setItem(GAN_SHOP_KEY, JSON.stringify(next)) }
  const [edits, setEdits] = useState(() => readJson(EDIT_KEY, {}))
  const [weeks, setWeeks] = useState(() => readJson(WEEKS_KEY, []))
  const [title, setTitle] = useState(() => opsStore.getItem(TITLE_KEY) || 'CPC1HN Logistics — Kho HCM')
  const [range, setRange] = useState(() => readJson(RANGE_KEY, { from: '', to: '' }))
  const [manual, setManual] = useState(() => readJson(MANUAL_KEY, {}))
  const [gan, setGan] = useState(() => readJson(GAN_KEY, {}))
  const [flow, setFlow] = useState('tt')
  const [view, setView] = useState('live')
  const [ym, setYm] = useState('')
  const [rename, setRename] = useState(null)
  const [editTitle, setEditTitle] = useState(false)
  const [panel, setPanel] = useState('')
  const [showMismatch, setShowMismatch] = useState(false)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const reportRef = useRef(null)
  const rosterSet = useMemo(() => parseStaffRoster(rosterText), [rosterText])

  // sổ Theo dõi ship COD (VTP-U, SPX ngoại sàn): kết quả gọi khách / chọn ⚑ phủ lên mục Vấn đề phát sinh
  const [codLedger, setCodLedger] = useState(() => readJson(SHIPCOD_KEY, null))
  const [codBusy, setCodBusy] = useState(false)
  // nút Refresh: lấy lại đơn cắm cờ mới nhất ở mục Theo dõi ship COD (mở ở tab khác) mà không tải lại trang
  const refreshCod = async () => {
    setCodBusy(true)
    try {
      const raw = await refreshSetting(SHIPCOD_KEY)
      setCodLedger(raw ? JSON.parse(raw) : null)
      setMsg('Đã cập nhật đơn cắm cờ từ mục Theo dõi ship COD.')
    } catch (err) { setMsg(`Không cập nhật được cờ ship COD: ${err.message}`) } finally { setCodBusy(false) }
  }
  const withCod = (r, dv) => (r && codLedger ? { ...r, vanDe: applyShipCod(r.vanDe, codLedger, { dv, from: r.from, to: r.to }) } : r)
  const rTT = useMemo(() => withCod(files.dsgh?.rows?.length ? buildBaoCaoTuanHcm({ files, rosterSet, staff, hoTro, range, boWebSpx: true, manual, tuyenGan: gan }) : null, 'vtp'), [files, rosterSet, staff, hoTro, range, manual, gan, codLedger]) // eslint-disable-line react-hooks/exhaustive-deps
  const rSO = useMemo(() => withCod(files.so?.rows?.length ? buildBaoCaoSo({ files, rosterSet, range, staff, hoTro, ganShop }) : null, 'spx'), [files, rosterSet, range, staff, hoTro, ganShop, codLedger]) // eslint-disable-line react-hooks/exhaustive-deps
  const liveFrom = rTT?.from || rSO?.from || ''
  const liveTo = rTT?.to || rSO?.to || ''
  // File đếm thẳng (VTP Kho C / Kho DTP, Báo cáo đóng gói) phải xuất đúng tuần báo cáo: lệch kỳ / có dòng ngoài tuần thì cảnh báo ngay ở ô
  const DUNG_TUAN = { vtpC: 'vận đơn', vtpD: 'vận đơn', so: 'kiện' }
  const wkOf = () => (range.from && range.to ? range : { from: liveFrom, to: liveTo })
  const slotWarn = k => {
    const wk = wkOf()
    // Bảng check chưa đủ rộng (bắt đầu từ đầu tuần): kiện tạo trước tuần mà giao trong tuần không tra được số đơn — nhắc vàng
    if (k === 'dtt' && files.dtt?.rows?.length && wk.from) {
      const first = files.dtt.rows.map(r => r.ngay).filter(Boolean).sort()[0]
      if (first && first >= wk.from) return `!Bảng check bắt đầu từ ${dm(first)} — nên xuất từ ${dm(addDays(wk.from, -14))} để tra đủ số đơn của kiện tạo trước tuần`
    }
    const w = DUNG_TUAN[k] && weekMismatch(files[k], wk)
    if (!w) return ''
    const parts = [w.ky ? `Kỳ file ${dm(w.ky.from)}–${dm(w.ky.to)} khác tuần báo cáo ${dm(wk.from)}–${dm(wk.to)}` : `Tuần báo cáo ${dm(wk.from)}–${dm(wk.to)}`, w.out ? `${fmt(w.out)} ${DUNG_TUAN[k]} ngày tạo ngoài tuần` : '']
    return `${parts.filter(Boolean).join(' · ')} — file này đếm thẳng, cần xuất lại đúng tuần`
  }
  const liveId = liveFrom && liveTo ? `${liveFrom}_${liveTo}` : ''
  const liveEntry = weeks.find(w => w.id === liveId)
  const lastAt = fl => SLOT_KEYS.filter(k => SLOT[k].flow === fl && files[k]).map(k => files[k].at).sort().pop() || ''
  const savedTT = Boolean(rTT && liveEntry?.tt && liveEntry.tt.at >= lastAt('tt'))
  const savedSO = Boolean(rSO && liveEntry?.so && liveEntry.so.at >= lastAt('so'))

  const entry = view === 'live' ? null : weeks.find(w => w.id === view) || null
  const shownTT = entry ? entry.tt?.r?.all || null : rTT
  const shownSO = entry ? entry.so?.r || null : rSO
  const from = entry ? entry.from : liveFrom
  const to = entry ? entry.to : liveTo
  const weekLabel = from && to ? `${dm(from)}–${dm(to)}` : ''
  const countTT = entry ? (entry.tt ? entry.tt.r.all.dem?.total ?? entry.tt.r.all.all.tong : null) : rTT ? rTT.dem?.total ?? rTT.notes.kenh.c + rTT.notes.kenh.dtp : null
  const countSO = entry ? (entry.so ? entry.so.r.tong : null) : rSO ? rSO.tong : null

  // ----- File -----
  const putFile = (slot, parsed, name) => {
    const e = { name, at: new Date().toISOString(), rows: parsed.rows, info: parsed.info }
    opsStore.setItem(FILE_KEY(slot), JSON.stringify(e))
    setFiles(f => ({ ...f, [slot]: e }))
    setErrs(x => ({ ...x, [slot]: null }))
    setView('live')
  }
  const pick = async (slot, file) => {
    setMsg('')
    try {
      const parsed = await readFile(file)
      if (!parsed) { setErrs(x => ({ ...x, [slot]: { msg: `${file.name}: không nhận ra loại file` } })); return }
      if (parsed.slot === ACCEPT[slot]) { putFile(slot, parsed, file.name); return }
      const target = SLOT_KEYS.find(k => ACCEPT[k] === parsed.slot && SLOT[k].flow === SLOT[slot].flow) || SLOT_KEYS.find(k => ACCEPT[k] === parsed.slot) || null
      setErrs(x => ({ ...x, [slot]: { msg: `File vừa tải là ${KIND_LABEL[parsed.slot]}, không phải ${SLOT[slot].label}`, parsed, name: file.name, target } }))
    } catch (err) { setErrs(x => ({ ...x, [slot]: { msg: `${file.name}: ${err.message}` } })) }
  }
  const [bulk, setBulk] = useState(null)
  const [bulkBusy, setBulkBusy] = useState(false)
  const pickMany = async list => {
    setMsg('')
    setBulkBusy(true)
    const out = []
    for (const file of list) {
      try {
        const parsed = await readFile(file)
        if (!parsed) { out.push({ name: file.name, msg: 'không nhận ra loại file — kiểm tra lại file xuất' }); continue }
        const slot = slotOfParsed(parsed, flow)
        out.forEach(x => { if (x.slot === slot) x.boDe = true })
        out.push({ name: file.name, slot, thay: Boolean(files[slot]) })
        putFile(slot, parsed, file.name)
      } catch (err) { out.push({ name: file.name, msg: err.message }) }
    }
    setBulkBusy(false)
    setBulk(out)
  }
  const clearSlot = (slot, onlyErr) => {
    setErrs(x => ({ ...x, [slot]: null }))
    if (onlyErr) return
    opsStore.removeItem(FILE_KEY(slot))
    setFiles(f => ({ ...f, [slot]: null }))
  }
  const moveErr = slot => {
    const e = errs[slot]
    if (!e?.target) return
    putFile(e.target, e.parsed, e.name)
    setErrs(x => ({ ...x, [slot]: null }))
    if (SLOT[e.target].flow !== flow) setFlow(SLOT[e.target].flow)
  }

  // ----- Tuần -----
  const persistWeeks = next => { const s = [...next].sort((a, b) => b.to.localeCompare(a.to)); setWeeks(s); opsStore.setItem(WEEKS_KEY, JSON.stringify(s)) }
  const filesOf = fl => SLOT_KEYS.filter(k => SLOT[k].flow === fl && files[k]).map(k => ({ label: SLOT[k].label, name: files[k].name, n: files[k].rows.length }))
  const saveWeek = () => {
    if (!liveId) return
    if (liveEntry && ((rTT && liveEntry.tt) || (rSO && liveEntry.so)) && !window.confirm(`Tuần ${dm(liveFrom)}–${dm(liveTo)} đã lưu trước đó. Ghi đè bằng số liệu hiện tại?`)) return
    const at = new Date().toISOString()
    const next = {
      id: liveId, from: liveFrom, to: liveTo, label: liveEntry?.label || `Tuần ${dm(liveFrom)}–${dm(liveTo)}`,
      tt: rTT ? { at, files: filesOf('tt'), r: { all: rTT } } : liveEntry?.tt || null,
      so: rSO ? { at, files: filesOf('so'), r: rSO } : liveEntry?.so || null,
    }
    persistWeeks([...weeks.filter(w => w.id !== liveId), next])
    setMsg(`Đã lưu ${next.label}${rTT ? ' · Đơn truyền thống' : ''}${rSO ? ' · Đơn SO' : ''}.`)
  }
  const newWeek = () => {
    const unsaved = (rTT && !savedTT) || (rSO && !savedSO)
    if (unsaved && !window.confirm('Tuần đang làm chưa lưu (hoặc có file mới sau lần lưu). Bỏ các file hiện tại để tải tuần mới? Không thể hoàn tác.')) return
    for (const k of SLOT_KEYS) opsStore.removeItem(FILE_KEY(k))
    opsStore.removeItem(RANGE_KEY)
    opsStore.removeItem(MANUAL_KEY)
    setManual({})
    opsStore.removeItem(GAN_KEY)
    setGan({})
    setFiles(Object.fromEntries(SLOT_KEYS.map(k => [k, null])))
    setErrs({})
    setRange({ from: '', to: '' })
    setView('live')
    setMsg('Đã bắt đầu tuần mới — tải file vào các ô.')
  }
  const removeWeek = id => {
    const w = weeks.find(x => x.id === id)
    if (!w || !window.confirm(`Xoá ${w.label} đã lưu? Không thể hoàn tác.`)) return
    persistWeeks(weeks.filter(x => x.id !== id))
    setView('live')
  }
  const years = [...new Set(weeks.map(w => w.to.slice(0, 4)))]
  const curYm = entry ? entry.to.slice(0, 7) : ym || weeks[0]?.to.slice(0, 7) || ''
  const months = [...new Set(weeks.filter(w => w.to.startsWith(curYm.slice(0, 4))).map(w => w.to.slice(0, 7)))]
  const inMonth = weeks.filter(w => w.to.startsWith(curYm))
  const pickYm = v => { setYm(v); const w = weeks.find(x => x.to.startsWith(v)); if (w) setView(w.id) }

  const saveNvkd = (kien, v) => {
    const next = { ...nvkd }
    if (v.trim()) next[kien] = v.trim()
    else delete next[kien]
    setNvkd(next)
    opsStore.setItem(NVKD_KEY, JSON.stringify(next))
  }
  const saveEdit = (kien, patch) => {
    const next = { ...readJson(EDIT_KEY, {}) } // đọc bản mới nhất: "Hiện lại" gọi nhiều lần liên tiếp
    if (patch) next[kien] = patch
    else delete next[kien]
    setEdits(next)
    opsStore.setItem(EDIT_KEY, JSON.stringify(next))
  }
  const saveRange = next => { setRange(next); opsStore.setItem(RANGE_KEY, JSON.stringify(next)) }
  // chưa giao theo loại khách hàng: ghi vào cKh / dKh (bỏ số cũ 1 ô của kênh đó)
  const saveKh = (mk, t, v) => {
    const next = { ...manual, [mk]: { ...(manual[mk] || {}), [t]: v === '' ? '' : Math.max(0, Math.floor(Number(v) || 0)) } }
    delete next[mk === 'cKh' ? 'cChuaGiao' : 'dChuaGiao']
    setManual(next)
    opsStore.setItem(MANUAL_KEY, JSON.stringify(next))
  }
  const saveGan = (kien, v) => {
    const next = { ...gan }
    if (v) next[kien] = v
    else delete next[kien]
    setGan(next)
    opsStore.setItem(GAN_KEY, JSON.stringify(next))
  }
  const saveManual = (k, v) => { const next = { ...manual, [k]: v === '' ? '' : Math.max(0, Math.floor(Number(v) || 0)) }; setManual(next); opsStore.setItem(MANUAL_KEY, JSON.stringify(next)) }
  const saveImage = async () => {
    if (!reportRef.current) return
    setBusy(true)
    try {
      // Ảnh xuất: khổ cố định 1200px (màn hình rộng hay hẹp đều như nhau), chữ to hơn, dòng bảng sát hơn (CSS .rpt-export)
      const el = reportRef.current
      el.classList.add('rpt-export')
      await new Promise(res => requestAnimationFrame(() => requestAnimationFrame(res)))
      let url
      try {
        url = await toPng(el, { backgroundColor: '#eef1f5', pixelRatio: 2, filter: node => !node.dataset?.noexport })
      } finally { el.classList.remove('rpt-export') }
      const a = document.createElement('a')
      a.href = url
      a.download = `BaoCaoTuan_HCM_${flow === 'tt' ? 'DonTruyenThong' : 'DonSO'}_${from}_${to}.png`
      a.click()
    } catch (err) { setMsg(`Không tạo được ảnh: ${err.message}`) } finally { setBusy(false) }
  }

  const n = flow === 'tt' ? rTT?.notes : rSO?.notes
  const shown = flow === 'tt' ? shownTT : shownSO
  const flowSaved = flow === 'tt' ? entry?.tt : entry?.so

  return (
    <div className="sheet-tab">
      <div className="sheet-tab-shell flex flex-col gap-3">
        <header className="sheet-tab-context flex-wrap gap-2">
          <span className="font-semibold">Báo cáo tuần (Demo) — kho HCM</span>
          <span className="text-xs text-gray-500">Mẫu giao ban mới — chạy song song, không ảnh hưởng các tab báo cáo cũ.</span>
          <button type="button" className="sheet-tab-action ml-auto" aria-expanded={panel === 'roster'} onClick={() => setPanel(panel === 'roster' ? '' : 'roster')}><Users size={13} /> Nhân sự kho HCM ({rosterSet.size})</button>
          <button type="button" className="sheet-tab-action" aria-expanded={panel === 'staff'} onClick={() => setPanel(panel === 'staff' ? '' : 'staff')}><Truck size={13} /> Nhân viên giao hàng ({staff.length})</button>
          <button type="button" className="sheet-tab-action" aria-expanded={panel === 'hotro'} onClick={() => setPanel(panel === 'hotro' ? '' : 'hotro')}><UserPlus size={13} /> NV hỗ trợ kho HCM ({hoTro.length})</button>
        </header>
        {panel === 'roster' && <RosterModal onClose={() => setPanel('')} onSaved={t => { setRosterText(t); setPanel(''); setMsg('Đã lưu danh sách Nhân sự kho HCM.') }} />}
        {panel === 'staff' && <StaffModal staff={staff} suggest={rTT?.suggestStaff || []} onClose={() => setPanel('')}
          onSave={l => { setStaff(l); opsStore.setItem(STAFF_KEY, JSON.stringify(l)); setPanel(''); setMsg(`Đã lưu ${l.length} nhân viên giao hàng.`) }} />}
        {panel === 'hotro' && <StaffModal staff={hoTro} suggest={rTT?.suggestStaff || []} onClose={() => setPanel('')} title="Nhân viên hỗ trợ kho HCM" label="Nhân viên hỗ trợ kho HCM"
          note={'Người hỗ trợ giao hàng của kho HCM (vd nhân viên kho giao hộ). Đơn của họ được tính, gộp vào 1 dòng "NV hỗ trợ giao" ở bảng chi tiết nhân viên. Người không có trong danh sách này và danh sách Nhân viên giao hàng (văn phòng khác) bị loại hẳn.'}
          onSave={l => { setHoTro(l); opsStore.setItem(HOTRO_KEY, JSON.stringify(l)); setPanel(''); setMsg(`Đã lưu ${l.length} nhân viên hỗ trợ kho HCM.`) }} />}

        {/* Tuần báo cáo — dùng chung 2 luồng */}
        <div className="rounded-xl border border-blue-200 bg-white p-3 flex flex-col gap-2" aria-label="Tuần báo cáo">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <b className="text-sm mr-1">Tuần báo cáo</b>
            {weeks.length > 0 && (
              <>
                <select value={curYm.slice(0, 4)} onChange={e => pickYm(weeks.find(w => w.to.startsWith(e.target.value))?.to.slice(0, 7) || '')} aria-label="Năm" className={selCls}>
                  {years.map(y => <option key={y} value={y}>Năm {y}</option>)}
                </select>
                <select value={curYm} onChange={e => pickYm(e.target.value)} aria-label="Tháng" className={selCls}>
                  {months.map(m => <option key={m} value={m}>Tháng {Number(m.slice(5, 7))}</option>)}
                </select>
              </>
            )}
            {rename ? (
              <form className="flex items-center gap-1" onSubmit={e => { e.preventDefault(); persistWeeks(weeks.map(w => (w.id === rename.id ? { ...w, label: rename.label.trim() || w.label } : w))); setRename(null) }}>
                <input value={rename.label} onChange={e => setRename({ ...rename, label: e.target.value })} aria-label="Tên tuần" className={`${selCls} w-56`} />
                <button type="submit" className="sheet-tab-action">Lưu tên</button><button type="button" className="sheet-tab-action" onClick={() => setRename(null)}>Huỷ</button>
              </form>
            ) : (
              <select value={view} onChange={e => setView(e.target.value)} aria-label="Tuần" className={`${selCls} max-w-full`}>
                <option value="live">{liveId ? `Tuần ${dm(liveFrom)}–${dm(liveTo)} · ` : ''}đang làm{liveId ? (savedTT || savedSO ? '' : ' (chưa lưu)') : ' (chưa có file)'}</option>
                {inMonth.map(w => <option key={w.id} value={w.id}>{w.label} · đã lưu</option>)}
                {entry && !inMonth.includes(entry) && <option value={entry.id}>{entry.label} · đã lưu</option>}
              </select>
            )}
            {entry && !rename && <>
              <button type="button" className="sheet-tab-action" title="Đổi tên tuần" aria-label="Đổi tên tuần" onClick={() => setRename({ id: entry.id, label: entry.label })}><Pencil size={12} /></button>
              <button type="button" className="sheet-tab-action" title="Xoá tuần đã lưu" aria-label="Xoá tuần đã lưu" onClick={() => removeWeek(entry.id)}><Trash2 size={12} /></button>
            </>}
            <span className="ml-auto" />
            {view === 'live' && (rTT || rSO) && <button type="button" className="sheet-tab-action is-primary" onClick={saveWeek}><Save size={13} /> Lưu tuần này</button>}
            <button type="button" className="sheet-tab-action" onClick={newWeek}><Plus size={13} /> Bắt đầu tuần mới</button>
          </div>
          <div className="flex flex-wrap gap-1.5 text-xs">
            {entry ? (
              <>
                {FLOWS.map(f => <span key={f.key} className={entry[f.key] ? chip : chipW}>{entry[f.key] ? `✓ ${f.label}: đã lưu ${hm(entry[f.key].at)}` : `${f.label}: chưa lưu`}</span>)}
                <span className={chip}>Đang xem tuần đã lưu — vẫn sửa được NV kinh doanh và tải ảnh báo cáo</span>
              </>
            ) : (
              <>
                <span className={rTT ? (savedTT ? chip : chipW) : chip}>Đơn truyền thống: {rTT ? (savedTT ? `đã lưu ${hm(liveEntry.tt.at)}` : 'chưa lưu') : 'chưa có file'}</span>
                <span className={rSO ? (savedSO ? chip : chipW) : chip}>Đơn SO: {rSO ? (savedSO ? `đã lưu ${hm(liveEntry.so.at)}` : 'chưa lưu') : 'chưa có file'}</span>
                {liveId && <span className="flex items-center gap-1">Từ
                  <input type="date" value={range.from || liveFrom} onChange={e => saveRange({ ...range, from: e.target.value })} aria-label="Từ ngày" className={selCls} />đến
                  <input type="date" value={range.to || liveTo} onChange={e => saveRange({ ...range, to: e.target.value })} aria-label="Đến ngày" className={selCls} />
                  {(range.from || range.to) && <button type="button" className="text-[#1d6fd1] hover:underline" onClick={() => saveRange({ from: '', to: '' })}>Tự động</button>}
                </span>}
              </>
            )}
          </div>
        </div>

        {/* Luồng đơn */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex gap-1 rounded-xl border border-gray-200 bg-white p-1" role="group" aria-label="Luồng đơn">
            {FLOWS.map(f => {
              const c = f.key === 'tt' ? countTT : countSO
              return <button key={f.key} type="button" aria-pressed={flow === f.key} onClick={() => setFlow(f.key)}
                className={`rounded-lg px-3.5 py-1.5 text-sm font-bold ${flow === f.key ? 'bg-[#1e3a5f] text-white' : 'text-gray-500 hover:bg-gray-50'}`}>{f.label}{c != null ? <span className="font-medium opacity-80"> · {fmt(c)}</span> : null}</button>
            })}
          </div>
          {editTitle ? (
            <form className="flex items-center gap-1 text-xs" onSubmit={e => { e.preventDefault(); opsStore.setItem(TITLE_KEY, title); setEditTitle(false) }}>
              <input value={title} onChange={e => setTitle(e.target.value)} aria-label="Dòng tiêu đề nhỏ" className={`${selCls} w-64`} />
              <button type="submit" className="sheet-tab-action">Lưu</button>
            </form>
          ) : <button type="button" onClick={() => setEditTitle(true)} className="flex items-center gap-1 text-xs text-[#1d6fd1] hover:underline"><Pencil size={12} /> Sửa dòng tiêu đề nhỏ</button>}
        </div>

        {!entry && (
          <div className="rounded-xl border border-gray-200 bg-white p-3 flex flex-col gap-2" aria-label={`Khu tải file ${flow === 'tt' ? 'Đơn truyền thống' : 'Đơn SO'}`}>
            <div className="flex flex-wrap items-baseline justify-between gap-1"><b className="text-sm">Khu tải file — {flow === 'tt' ? 'Đơn truyền thống (Đơn C + Đơn DTP)' : 'Đơn SO (sàn TMĐT + website)'}</b><span className="text-xs text-gray-500">Thả nhiều file 1 lần, hoặc tải từng ô · tải nhầm ô app báo ngay</span></div>
            <BulkDrop busy={bulkBusy} result={bulk} onFiles={fs => void pickMany(fs)} onClose={() => setBulk(null)} />
            <div className="grid gap-2.5 grid-cols-[repeat(auto-fit,minmax(210px,1fr))]">
              {SLOT_KEYS.filter(k => SLOT[k].flow === flow).map(k => <FileSlot key={k} k={k} file={files[k]} err={errs[k]} warn={slotWarn(k)} xuat={xuatText(k, wkOf())} onPick={f => void pick(k, f)} onPickMany={fs => void pickMany(fs)} onClear={o => clearSlot(k, o)} onMove={() => moveErr(k)} />)}
            </div>
            {n && (
              <div className="flex flex-wrap gap-1.5 text-xs">
                {n.rosterEmpty && <span className={chipW}>⚠ Chưa có danh sách Nhân sự kho HCM — chưa loại được đơn văn phòng / kho khác</span>}
                {n.other > 0 && <span className={chip}>Đã loại <b>{fmt(n.other)}</b> kiện không phải xuất kho từ HCM (văn phòng / kho khác) — người đóng hàng không thuộc Nhân sự kho HCM</span>}
                {n.mismatch.length > 0 && <button type="button" onClick={() => setShowMismatch(v => !v)} className={chipW}>⚠ {fmt(n.mismatch.length)} kiện bốc và đóng lệch kho — chưa tính, {showMismatch ? 'ẩn' : 'bấm xem'}</button>}
                {flow === 'tt' && n.otoHoTro?.n > 0 && <span className={chip}>Ô tô chỉ tính NV giao ô tô chính: đã bỏ <b>{fmt(n.otoHoTro.n)}</b> đơn ô tô do NV hỗ trợ đi cùng xe quét ({n.otoHoTro.people.join(', ')}) — không tính vào tỉ lệ giao</span>}
                {n.notInDtt > 0 && files.dtt && <button type="button" onClick={() => setShowMiss(v => !v)} className={chip}>{fmt(n.notInDtt)} kiện không có trong Bảng check kiện hàng — tạm tính 1 đơn / kiện — {showMiss ? 'ẩn' : 'bấm xem từng kiện'}</button>}
                {rTT?.dem && flow === 'tt' && rTT.dem.notes.ngoaiTuanTao > 0 && <span className={chip}>{fmt(rTT.dem.notes.ngoaiTuanTao)} dòng Bảng check tạo kiện ngoài tuần — chỉ dùng để tra số đơn, không cộng vào Tổng đơn</span>}
                {(n.webSpx || 0) + (n.online || 0) > 0 && <span className={chip}>{fmt((n.webSpx || 0) + (n.online || 0))} đơn website (người tạo kiện online) — tính ở luồng Đơn SO</span>}
                {n.khac > 0 && <span className={chip}>{fmt(n.khac)} kiện không phải Đơn TMĐT / Đơn Website — không tính</span>}
                {n.vtpOther > 0 && <span className={chip}>Đã loại <b>{fmt(n.vtpOther)}</b> vận đơn VTP của văn phòng khác (người gửi không phải chi nhánh HCM)</span>}
                {n.cbMiss > 0 && <span className={chipW}>⚠ {fmt(n.cbMiss)} mã gộp CB trong file VTP không có trong Bảng check kiện hàng (ô 2) — tạm tính 2 đơn / mã; xuất Bảng check rộng hơn hoặc tải file Đơn hàng gộp (ô 5) để đếm đúng</span>}
                {n.vtpDsgh > 0 && <span className={chip}>{fmt(n.vtpDsgh)} dòng VTP trong Danh sách giao hàng bỏ qua — đơn VTP đếm từ file VTP</span>}
                {rTT?.dem && flow === 'tt' && rTT.dem.notes.ngoaiDs > 0 && <span className={chip}>Bảng check kiện hàng: đã loại <b>{fmt(rTT.dem.notes.ngoaiDs)}</b> đơn giao trực tiếp của người ngoài danh sách nhân viên kho HCM</span>}
                {rTT?.dem && flow === 'tt' && rTT.dem.notes.vtpOther > 0 && <span className={chip}>Bảng số đơn: đã loại <b>{fmt(rTT.dem.notes.vtpOther)}</b> vận đơn VTP không phải kho HCM</span>}
                {n.huy > 0 && <span className={chip}>{fmt(n.huy)} đơn đối tác đã huỷ — không tính</span>}
                {n.ngoaiDs?.length > 0 && <button type="button" onClick={() => setShowNgoai(v => !v)} className={chip}>Đã loại <b>{fmt(n.ngoaiDs.reduce((t, x) => t + x.n, 0))}</b> đơn giao trực tiếp của {n.ngoaiDs.length} người ngoài danh sách (văn phòng khác) — {showNgoai ? 'ẩn' : 'bấm xem'}</button>}
                {n.ptGuess > 0 && <span className={chip}>{fmt(n.ptGuess)} đơn trống phương tiện, người giao chưa có trong danh sách — lấy phương tiện người đó hay dùng</span>}
                {flow === 'tt' && n.ngoaiTuanGiao > 0 && <span className={chip}>{fmt(n.ngoaiTuanGiao)} kiện trong Danh sách giao hàng có hạn chuyển ngoài tuần {dm(rTT.from)}–{dm(rTT.to)} — không tính vào kết quả giao tuần này</span>}
                {n.tinhChanh > 0 && <span className={chip}>{fmt(n.tinhChanh)} kiện giao đi tỉnh ngoài HCM (theo Địa điểm nhận hàng) — tính vào Chành xe, không vào giao trực tiếp</span>}
                {n.ngoaiTuan > 0 && <span className={chip}>{fmt(n.ngoaiTuan)} đơn ngoài tuần báo cáo — vẫn tính trong tổng, không vẽ trên biểu đồ</span>}
              </div>
            )}
            {showMiss && n?.notInDttList?.length > 0 && (
              <div className="flex flex-col gap-1.5 rounded-lg border border-gray-200 p-2 text-xs">
                <div className="flex flex-wrap items-center gap-2"><span className="text-gray-500">Kiện có trong Danh sách giao hàng (giao trong tuần) nhưng không tìm thấy mã kiện trong Bảng check kiện hàng đã tải — thường do tạo kiện sớm hơn ngày đầu của Bảng check, hoặc Bảng check xuất thiếu (lọc kho / loại đơn).</span>
                  <button type="button" className="sheet-tab-action ml-auto" onClick={() => {
                    const ws = XLSX.utils.json_to_sheet(n.notInDttList.map(x => ({ 'Mã kiện': x.kien, 'Mã đơn hàng': x.maDon, 'Ngày giao (hạn chuyển)': x.ngay ? `${x.ngay.slice(8, 10)}/${x.ngay.slice(5, 7)}/${x.ngay.slice(0, 4)}` : '', 'Khách hàng': x.kh, 'Giao bởi': x.by, 'Tỉnh': x.tinh })))
                    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Kien_khong_co_trong_BC'); XLSX.writeFile(wb, 'Kien_khong_co_trong_Bang_check.xlsx')
                  }}>Tải Excel</button></div>
                <div className="overflow-x-auto max-h-72 overflow-y-auto"><table className="w-full border-collapse">
                  <thead className="sticky top-0 bg-white"><tr className="text-left text-gray-500">{['Mã kiện', 'Mã đơn hàng', 'Ngày giao', 'Khách hàng', 'Giao bởi', 'Tỉnh'].map(h => <th key={h} className="px-2 py-1 font-semibold">{h}</th>)}</tr></thead>
                  <tbody>{n.notInDttList.map(x => <tr key={x.kien} className="border-t border-gray-100"><td className="px-2 py-1 font-mono">{x.kien}</td><td className="px-2 py-1 font-mono">{x.maDon}</td><td className="px-2 py-1">{dm(x.ngay)}</td><td className="px-2 py-1">{x.kh}</td><td className="px-2 py-1">{x.by}</td><td className="px-2 py-1">{x.tinh}</td></tr>)}</tbody>
                </table></div>
              </div>
            )}
            {showNgoai && n?.ngoaiDs?.length > 0 && (
              <div className="flex flex-wrap gap-1.5 text-xs rounded-lg border border-gray-200 p-2">
                <span className="text-gray-500">Người giao bị loại (thêm vào Nhân viên giao hàng hoặc NV hỗ trợ kho HCM nếu là người kho HCM):</span>
                {n.ngoaiDs.map(x => <span key={x.ten} className={chip}>{x.ten} · {fmt(x.n)} đơn</span>)}
              </div>
            )}
            {showMismatch && n?.mismatch.length > 0 && (
              <div className="overflow-x-auto rounded-lg border border-amber-200"><table className="w-full text-xs border-collapse">
                <thead><tr className="text-left text-gray-500 bg-amber-50">{['Mã kiện', 'Khách hàng', 'Bốc hàng', 'Đóng hàng'].map(h => <th key={h} className="px-2 py-1 font-semibold">{h}</th>)}</tr></thead>
                <tbody>{n.mismatch.map(x => <tr key={x.kien} className="border-t border-gray-100"><td className="px-2 py-1">{x.kien}</td><td className="px-2 py-1">{x.kh}</td><td className="px-2 py-1">{x.boc}</td><td className="px-2 py-1">{x.dong}</td></tr>)}</tbody>
              </table></div>
            )}
          </div>
        )}
        {entry && flowSaved && <div className="flex flex-wrap gap-1.5 text-xs"><span className="text-gray-500">File đã dùng:</span>{flowSaved.files.map(f => <span key={f.label} className={chip}><b>{f.label}</b> {f.name} · {fmt(f.n)} dòng</span>)}</div>}
        {msg && <div className="text-xs text-gray-700" role="status">{msg}</div>}

        {!shown ? (
          <div className="rounded-2xl border-2 border-dashed border-gray-300 bg-white p-8 text-center text-sm text-gray-500">
            {entry ? `${entry.label} chưa lưu ${flow === 'tt' ? 'Đơn truyền thống' : 'Đơn SO'}.` : `Tải file ① ${flow === 'tt' ? 'Danh sách giao hàng' : 'Báo cáo đóng gói (Đơn SO)'} để dựng báo cáo.`}
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2 text-xs text-gray-500">
              {flow === 'tt' && !entry && rTT?.dem && (
                <>
                  {[['c', 'cKh', 'Đơn C'], ['dtp', 'dKh', 'Đơn DTP']].map(([k, mk, label]) => (
                    <span key={k} className="flex flex-wrap items-center gap-1"><b className="text-gray-700">{label} tồn chưa giao cuối tuần:</b>
                      {KH_CHUA_GIAO[k].map(([t, , short]) => (
                        <label key={t} className="flex items-center gap-0.5">{short}
                          <input type="number" min="0" value={manual[mk]?.[t] ?? ''} onChange={e => saveKh(mk, t, e.target.value)} aria-label={`${label} chưa giao — ${short}`} className={`${selCls} w-14 text-right`} /></label>
                      ))}
                    </span>
                  ))}
                  <label className="flex items-center gap-1"><b className="text-gray-700">Đơn C tồn chưa gửi chành cuối tuần:</b>
                    <input type="number" min="0" value={manual.cChuaGui ?? ''} onChange={e => saveManual('cChuaGui', e.target.value)} aria-label="Đơn C chưa gửi chành" className={`${selCls} w-16 text-right`} /></label>
                </>
              )}
              {!entry && <button type="button" onClick={() => void refreshCod()} disabled={codBusy} className="sheet-tab-action ml-auto" title="Lấy lại đơn cắm cờ mới nhất ở mục Theo dõi ship COD — không cần tải lại trang"><RefreshCw size={13} className={codBusy ? 'animate-spin' : ''} /> {codBusy ? 'Đang cập nhật…' : 'Refresh cờ ship COD'}</button>}
              <button type="button" onClick={() => void saveImage()} disabled={busy} className={`sheet-tab-action ${entry ? 'ml-auto' : ''}`}><Download size={13} /> {busy ? 'Đang tạo ảnh…' : 'Tải ảnh báo cáo'}</button>
            </div>
            <div ref={reportRef}>
              {flow === 'tt'
                ? <ReportTT r={shown} title={title} weekLabel={weekLabel} nvkd={nvkd} onNvkd={saveNvkd} edits={edits} onEdit={saveEdit} onGan={entry ? undefined : saveGan} />
                : <ReportSO r={shown} title={title} weekLabel={weekLabel} nvkd={nvkd} onNvkd={saveNvkd} edits={edits} onEdit={saveEdit} onGanShop={entry ? null : saveGanShop} />}
            </div>
            {flow === 'so' && shown.dat && <DonDatTracker dat={shown.dat} fileName={`DonChuaDat_${from}_${to}`} />}
            <div className="rounded-xl border border-gray-200 bg-white px-3.5 py-3 text-xs text-gray-600">
              <b className="text-gray-800">Cách tính — {flow === 'tt' ? 'Đơn truyền thống' : 'Đơn SO'}</b>
              {flow === 'tt' ? (
                <ul className="m-0 mt-1 pl-4 list-disc flex flex-col gap-0.5">
                  <li><b>Chỉ tính đơn xuất kho từ HCM</b>: ghép mã kiện với Bảng check kiện hàng, xét <b>người Đóng hàng</b> — thuộc Nhân sự kho HCM → tính; không thuộc → loại (văn phòng / kho khác). Người bốc hàng không xét.</li>
                  <li><b>Thống kê theo đơn, không theo kiện</b>: mỗi hoá đơn = 1 đơn; số đơn của 1 kiện = số hoá đơn cùng mã kiện trong Bảng check kiện hàng (kiện không tra được tạm tính 1 đơn). Kiện lặp trong Danh sách giao hàng lấy lần check cuối. Thu hộ vẫn tính theo kiện.</li>
                  <li><b>Đơn khác ngày</b>: <b>Tổng đơn</b> (bảng Số đơn) tính theo <b>ngày tạo kiện</b> trong tuần báo cáo — mỗi đơn chỉ thuộc 1 tuần. <b>Kết quả giao</b> (Đã giao, Thất bại, Ô tô / Xe máy, nhân viên, tuyến) tính theo Danh sách giao hàng của tuần (ngày giao), nên đơn tạo tuần trước giao tuần này vẫn tính vào công giao tuần này. Danh sách giao hàng xuất rộng hơn tuần thì kiện có <b>hạn chuyển ngoài tuần</b> không tính. Nên xuất Bảng check từ sớm hơn 1–2 tuần: phần ngoài tuần chỉ dùng để tra, không cộng vào tổng.</li>
                  <li><b>Tồn chưa giao cuối tuần</b> (nhập tay theo loại khách hàng) và <b>tồn chưa gửi chành</b> hiện riêng, <b>không cộng vào Tổng đơn</b> để tuần sau không bị đếm trùng. Mỗi tuần nhập số tồn mới (thay số cũ, không cộng dồn).</li>
                  <li><b>Trạng thái giao trực tiếp</b>: Đã giao = Đã báo cáo + Hoàn thành · Đang giao = Đang thực hiện · Chưa giao = Mới tạo · Thất bại = Không gặp + khách từ chối nhận + không thu được tiền vì không gặp khách.</li>
                  <li><b>Nhóm giao</b>: Ô tô / Xe máy theo cột Phương tiện (trống thì lấy phương tiện mặc định trong danh sách nhân viên giao hàng); Chành xe theo Đối tác vận chuyển; <b>ViettelPost</b> đếm thẳng từ 2 file VTP như bản cũ: file Kho C → Đơn C, file Kho DTP → Đơn DTP; chỉ vận đơn người gửi là chi nhánh HCM; bỏ Shop hủy lấy; số đơn của mỗi vận đơn: theo file Đơn hàng gộp cùng khách hàng (CB, ô 5) nếu có, không thì số hoá đơn cùng mã vận đơn trong Bảng check kiện hàng, không thì đếm Mã đơn hàng của VTP (mã CB tra file ô 5, không có tạm tính 2). Chưa tải file VTP thì đếm theo dòng VTP trong Danh sách giao hàng. <b>Đơn DTP giao SPX-U</b>: tuần nào có gửi thì tải file vận đơn SPX-U ở ô 6 để lấy trạng thái, lý do giao không thành công (không bắt buộc; không tải thì đơn SPX-U tạm tính đang giao); số đơn SPX vẫn đếm theo Bảng check kiện hàng như bản cũ. Đơn website (Người tạo kiện online, giao qua SPX hay VTP) tính ở luồng Đơn SO. <b>Đơn DTP</b> = Người tạo kiện adminIT, <b>Đơn C</b> = Người tạo kiện 0201… (kiện không có trong Bảng check kiện hàng tạm tính Đơn C).</li>
                  <li><b>Người giao trực tiếp</b>: chỉ tính đơn của người có trong <b>Nhân viên giao hàng</b> (mỗi người 1 dòng) hoặc <b>NV hỗ trợ kho HCM</b> (gộp dòng NV hỗ trợ giao). <b>Ô tô chỉ tính NV giao ô tô chính</b>: đơn ô tô của NV hỗ trợ (đi cùng xe, quét kiện, hay quên báo hoàn thành) không tính vào thống kê giao trực tiếp; người ngoài 2 danh sách là văn phòng khác — loại hẳn. Áp dụng cho mọi bảng, kể cả số đơn đếm từ Bảng check kiện hàng (đơn chưa có người giao vẫn tính; đơn Tân Thịnh của Đơn C luôn tính là giao trực tiếp kho HCM, không bị loại). Chưa nhập 2 danh sách thì chưa lọc.</li>
                  <li><b>Vận đơn VTP</b>: chỉ tính vận đơn do chi nhánh HCM gửi; vận đơn của kiện ngoài nhân sự kho HCM cũng loại.</li>
                  <li><b>Chành xe</b> (như bản cũ): không theo dõi trạng thái giao, chỉ đếm tổng đơn = <b>Đã gửi chành</b> (Đã báo cáo / Hoàn thành) + <b>Chưa gửi chành</b> (còn lại); không tính vào tỉ lệ, đang giao, thất bại. Đơn DTP gửi chành (nếu có) tính chung vào chành của Đơn C.</li>
                  <li><b>Thu hộ</b> = cộng Thu hộ các đơn giao trực tiếp (ô tô, xe máy) đã giao. <b>Tuyến</b> = cột Tỉnh/Thành phố, dưới {MIN_TUYEN} đơn gộp "Tỉnh khác". <b>Đơn theo ngày</b> = cột Hạn chuyển, ngày cuối tuần làm mờ (○).</li>
                  <li><b>Vấn đề phát sinh</b>: tự gom đơn thất bại của giao trực tiếp + lý do giao không thành công của VTP, xếp nhóm theo từ khoá; mỗi đơn 1 dòng, nút ✎ Sửa để sửa khách hàng, vấn đề, nhóm, NV kinh doanh, tỉnh, trạng thái (app tự lưu theo mã kiện, ↺ Gốc trả về dữ liệu file; ảnh báo cáo không có nút Sửa).</li>
                </ul>
              ) : (
                <ul className="m-0 mt-1 pl-4 list-disc flex flex-col gap-0.5">
                  <li><b>Chỉ tính đơn xuất kho từ HCM</b>: người Đóng hàng trong file Báo cáo đóng gói thuộc Nhân sự kho HCM, như luồng Đơn truyền thống.</li>
                  <li><b>Sàn TMĐT</b> = Đơn vị vận chuyển "Đơn TMĐT", đếm theo 4 shop (Mã khách hàng, như bản cũ). <b>Website</b> = "Đơn Website CPC1HN Shop".</li>
                  <li><b>Đơn đạt</b> (đơn website SPX, như bản cũ): mốc 1 Ngày tạo, mốc 2 TG Đóng hàng (file Đơn SO), mốc 3 SPX lấy hàng, mốc 4 SPX giao thành công (cod_SPX). Đạt = giao trong hạn vùng tính từ lúc tạo đơn: Nội tỉnh (HCM) 48h · Nội miền 72h · Liên miền 96h (theo tỉnh gửi / tỉnh nhận). Tỉ lệ tính trên đơn đã giao thành công (đạt + trễ) như bản cũ; đơn chưa giao đã quá hạn và hoàn hàng ghi riêng; mốc &quot;hiện tại&quot; là giờ tải file SPX. Đơn sàn TMĐT không tính.</li>
                  <li><b>Đơn website</b> ghép Mã vận đơn: giao qua SPX lấy trạng thái file cod_SPX (Đã giao = Đã giao hàng · Thất bại = Chờ giao lại, lấy hàng không thành công, trả hàng); giao qua VTP lấy trạng thái file VTP Kho C / Kho DTP (ô 3, 4 luồng Đơn truyền thống); giao trực tiếp lấy trạng thái Danh sách giao hàng (ô 1) và chỉ tính khi người giao thuộc Nhân viên giao hàng / NV hỗ trợ kho HCM. Đơn đã huỷ không tính. Tỉnh theo tỉnh người nhận; ngày theo ngày tạo đơn.</li>
                </ul>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
