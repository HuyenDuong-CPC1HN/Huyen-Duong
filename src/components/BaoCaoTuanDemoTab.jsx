import { useMemo, useRef, useState } from 'react'
import * as XLSX from 'xlsx'
import { toPng } from 'html-to-image'
import { Download, FileUp, Pencil, Truck, Users, X } from 'lucide-react'
import { opsStore } from '../data/workspace'
import { parseStaffRoster } from '../utils/warehouseStaffFilter'
import { GROUPS, MIN_TUYEN, SLOTS, buildBaoCaoTuanHcm, parseBctSheet, parseStaffPaste } from '../utils/baoCaoTuanHcm'

// Báo cáo giao ban tuần — mẫu mới (Demo), kho HCM. Chạy song song, không đụng các tab báo cáo cũ.
// Tải 5 file (Danh sách giao hàng, Đơn truyền thống, VTP Kho C, VTP Kho DTP, cod_SPX) → dựng báo cáo đúng bố cục mẫu
// (tổng quan, đơn theo nhóm giao hàng, theo tuyến + theo ngày + chi tiết nhân viên, các vấn đề phát sinh) → tải ảnh để gửi.
const FILE_KEY = slot => `bctuan_hcm_f_${slot}`
const ROSTER_KEY = 'unified_trial_hcm_staff_roster' // dùng chung với tab Chi tiết giao hàng theo kênh (bản cũ)
const STAFF_KEY = 'bctuan_giaohang_staff'
const NVKD_KEY = 'bctuan_nvkd'
const TITLE_KEY = 'bctuan_hcm_title'
const RANGE_KEY = 'bctuan_hcm_range'

const readJson = (k, f) => { try { const raw = opsStore.getItem(k); return raw ? JSON.parse(raw) ?? f : f } catch { return f } }
const fmt = n => Number(n || 0).toLocaleString('vi-VN')
const pct = v => (v == null ? '—' : `${(v * 100).toLocaleString('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`)
const dm = iso => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '')
const dmy = iso => (iso ? `${dm(iso)}/${iso.slice(0, 4)}` : '')
const ty = n => (n >= 1e9 ? `${(n / 1e9).toLocaleString('vi-VN', { maximumFractionDigits: 2 })} tỷ` : n >= 1e6 ? `${(n / 1e6).toLocaleString('vi-VN', { maximumFractionDigits: 0 })} tr` : fmt(n))
const COLOR = { oto: '#1d4ed8', xemay: '#16a34a', chanh: '#64748b', vtpC: '#dc2626', vtpD: '#2563eb', spx: '#f97316', dt: '#a855f7' }
const VD_CLS = {
  'Liên hệ KH / Định vị': 'bg-amber-100 text-amber-900',
  'Thời gian nhận hàng': 'bg-green-100 text-green-900',
  'Nhận hàng — Từ chối / Sai thông tin': 'bg-violet-100 text-violet-900',
  'Thanh toán': 'bg-pink-100 text-pink-900',
  'Hàng hoá — Thất lạc / Hoàn': 'bg-sky-100 text-sky-900',
}
const SRC = { tt: ['bg-blue-100 text-blue-700', 'Trực tiếp'], chanh: ['bg-slate-200 text-slate-700', 'Chành xe'], vtp: ['bg-red-100 text-red-700', 'VTP'], spx: ['bg-orange-100 text-orange-700', 'SPX'] }
const tinhText = list => (list.length === 1 ? list[0] : `${list.length} tỉnh`)

function SectionHead({ n, title }) {
  return <h2 className="m-0 flex items-center gap-2.5 text-[15px] font-extrabold uppercase tracking-wide text-slate-800"><span className="w-6 h-6 rounded-full bg-[#111827] text-white text-xs flex items-center justify-center">{n}</span>{title}</h2>
}

function GroupCard({ g }) {
  const sub = g.key === 'oto' || g.key === 'xemay' ? `${g.ten} NV · ${tinhText(g.tinh)}`
    : g.key === 'chanh' ? `${g.chanh} chành · ${tinhText(g.tinh)}`
      : g.key === 'spx' && g.tong && g.web === g.tong ? 'đơn website' : tinhText(g.tinh)
  return (
    <div className="rounded-xl border border-slate-200 p-3.5 flex flex-col gap-1.5 min-w-0" data-testid={`card-${g.key}`}>
      <div className="flex items-center justify-between gap-2"><b className="text-sm">{g.label}</b><span className="text-[11px] text-slate-400 truncate">{g.tong ? sub : ''}</span></div>
      <div className="text-[32px] font-extrabold leading-none tabular-nums">{fmt(g.tong)}</div>
      <div className="text-xs"><span className="text-emerald-600">{fmt(g.da)} đã giao</span> · <span className="text-orange-500">{fmt(g.dang)} đang</span>{g.chua ? <> · <span className="text-slate-500">{fmt(g.chua)} chưa giao</span></> : null} · <span className="text-red-500">{fmt(g.tb)} thất bại</span></div>
      <div className="h-2 rounded-full bg-slate-100 overflow-hidden"><div className="h-full rounded-full" style={{ width: `${g.tiLe * 100}%`, background: COLOR[g.key] }} /></div>
      <b className="text-sm">Tỉ lệ: {pct(g.tiLe)}</b>
      {g.miss > 0 && <div className="text-[11.5px] text-amber-800 bg-amber-50 rounded-md px-2 py-0.5">{fmt(g.miss)} vận đơn chưa có trong file {g.key === 'spx' ? 'cod_SPX' : 'VTP'} — tạm tính đang giao</div>}
    </div>
  )
}

function DayChart({ byDay, lastDay }) {
  const max = Math.max(1, ...byDay.flatMap(d => [d.oto, d.xemay, d.dt]))
  const W = 62, H = 115
  return (
    <div className="flex flex-col gap-2 min-w-0">
      <div className="flex flex-wrap items-center gap-3 text-xs font-extrabold text-slate-800">ĐƠN THEO NGÀY
        {[['oto', 'Ô TÔ'], ['xemay', 'XE MÁY'], ['dt', 'ĐỐI TÁC']].map(([k, l]) => <span key={k} className="flex items-center gap-1 text-[11px]" style={{ color: COLOR[k] }}><i className="w-2.5 h-2.5 rounded-sm inline-block" style={{ background: COLOR[k] }} />{l}</span>)}
      </div>
      <svg viewBox={`0 0 ${Math.max(1, byDay.length) * W} ${H + 34}`} className="w-full" role="img" aria-label="Đơn theo ngày">
        {byDay.map((d, i) => {
          const x = i * W
          const last = d.ngay === lastDay
          return (
            <g key={d.ngay} opacity={last ? 0.5 : 1}>
              <text x={x + W / 2} y={10} textAnchor="middle" fontSize="8.5" fontWeight="700"><tspan fill={COLOR.oto}>{d.oto}</tspan><tspan fill={COLOR.xemay} dx="3">{d.xemay}</tspan><tspan fill={COLOR.dt} dx="3">{d.dt}</tspan></text>
              {['oto', 'xemay', 'dt'].map((k, j) => { const h = (d[k] / max) * H; return <rect key={k} x={x + 7 + j * 16} y={16 + H - h} width={14} height={h} rx="2" fill={COLOR[k]} /> })}
              <line x1={x + 3} x2={x + W - 3} y1={16 + H} y2={16 + H} stroke="#e5e7eb" />
              <text x={x + W / 2} y={H + 30} textAnchor="middle" fontSize="9" fill="#6b7280">{dm(d.ngay)}{last ? ' ○' : ''}</text>
            </g>
          )
        })}
      </svg>
    </div>
  )
}

function NvkdInput({ kien, value, onSave, label }) {
  const [v, setV] = useState(value || '')
  return <input value={v} onChange={e => setV(e.target.value)} onBlur={() => { if (v !== (value || '')) onSave(kien, v) }} placeholder="điền tay…" aria-label={`NV kinh doanh ${label}`}
    className="w-full min-w-[110px] text-[12.5px] border border-dashed border-amber-400 bg-amber-50 rounded-md px-1.5 py-0.5" />
}

function Report({ r, title, weekLabel, nvNhom, nvkd, onNvkd }) {
  const { all, groups } = r
  const td = 'px-2 py-2 border-b border-slate-100'
  const th = 'px-2 py-2 text-[11px] uppercase tracking-wide text-slate-400 font-semibold border-b border-slate-200 whitespace-nowrap'
  const g = Object.fromEntries(groups.map(x => [x.key, x]))
  const nvG = g[nvNhom]
  const nvRows = r.nv[nvNhom] || []
  return (
    <div className="flex flex-col gap-3 bg-[#eef1f5] p-3 rounded-2xl text-slate-900" style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
      <header className="rounded-2xl bg-[#111827] text-white overflow-hidden">
        <div className="px-5 pt-4 pb-3">
          <div className="text-[11px] tracking-[0.15em] uppercase text-slate-400">{title}</div>
          <div className="text-[28px] font-extrabold tracking-tight leading-tight">BÁO CÁO TUẦN {weekLabel}</div>
          <div className="text-xs text-slate-400">Tháng {r.to.slice(5, 7)}/{r.to.slice(0, 4)} · Cập nhật: {dmy(r.capNhat)}</div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 border-t border-white/10">
          {[['Tổng đơn', fmt(all.tong), 'kiện hàng (không tính văn phòng)', 'text-white'], ['Đã giao', fmt(all.da), `${pct(all.tiLe)} tỉ lệ`, 'text-emerald-400'],
            ['Đang giao', fmt(all.dang), all.chua ? `+ ${fmt(all.chua)} chưa giao` : 'đơn đang trên đường', 'text-orange-400'], ['Thất bại', fmt(all.tb), `trực tiếp ${fmt(all.tbTT)} · đối tác ${fmt(all.tbDT)}`, 'text-red-400'],
            ['Thu hộ', ty(all.thuHo), 'giao trực tiếp đã thu', 'text-teal-300']].map(([l, v, s, c]) => (
            <div key={l} className="px-4 py-3 bg-white/5 border-r border-white/10 last:border-r-0">
              <div className="text-[11px] uppercase tracking-wider text-slate-400">{l}</div>
              <div className={`text-2xl font-extrabold tabular-nums ${c}`}>{v}</div>
              <div className="text-[11px] text-slate-400">{s}</div>
            </div>
          ))}
        </div>
      </header>

      <section className="rounded-2xl bg-white p-4 flex flex-col gap-3">
        <SectionHead n={1} title="Đơn theo nhóm giao hàng" />
        <div className="text-[11px] font-extrabold tracking-widest uppercase text-slate-500">Giao hàng trực tiếp</div>
        <div className="grid gap-3 sm:grid-cols-3">{['oto', 'xemay', 'chanh'].map(k => <GroupCard key={k} g={g[k]} />)}</div>
        <div className="text-[11px] font-extrabold tracking-widest uppercase text-slate-500">Giao qua đối tác vận chuyển</div>
        <div className="grid gap-3 sm:grid-cols-3">{['vtpC', 'vtpD', 'spx'].map(k => <GroupCard key={k} g={g[k]} />)}</div>
      </section>

      <section className="rounded-2xl bg-white p-4 flex flex-col gap-3">
        <SectionHead n={2} title="Đơn theo tuyến giao" />
        <div className="flex flex-col gap-4">
          <div className="min-w-0 overflow-x-auto">
            <table className="w-full text-[13px] border-collapse">
              <thead><tr>{['Tuyến', 'Tổng', 'Ô tô', 'Xe máy', 'Chành', 'VTP C', 'VTP DTP', 'SPX', 'Đã giao', 'Tỉ lệ'].map((h, i) => <th key={h} className={`${th} ${i ? 'text-right' : 'text-left'}`}>{h}</th>)}</tr></thead>
              <tbody>
                {r.tuyen.map(t => (
                  <tr key={t.tuyen}>
                    <td className={`${td} font-bold whitespace-nowrap`} title={t.khac ? t.khac.join(', ') : undefined}>{t.tuyen}</td><td className={`${td} text-right tabular-nums`}>{fmt(t.tong)}</td>
                    {GROUPS.map(x => <td key={x.key} className={`${td} text-right tabular-nums`}>{t[x.key] ? fmt(t[x.key]) : '—'}</td>)}
                    <td className={`${td} text-right tabular-nums`}>{fmt(t.da)}</td>
                    <td className={`${td} text-right tabular-nums font-bold whitespace-nowrap`}>{pct(t.tiLe)}{t === r.best ? <span className="text-amber-500"> ★</span> : null}</td>
                  </tr>
                ))}
                <tr className="bg-slate-50 font-extrabold"><td className={td}>Tổng cộng</td><td className={`${td} text-right tabular-nums`}>{fmt(all.tong)}</td>
                  {GROUPS.map(x => <td key={x.key} className={`${td} text-right tabular-nums`}>{fmt(g[x.key].tong)}</td>)}
                  <td className={`${td} text-right tabular-nums`}>{fmt(all.da)}</td><td className={`${td} text-right tabular-nums`}>{pct(all.tiLe)}</td></tr>
              </tbody>
            </table>
            {r.best && <div className="text-[11px] italic text-slate-400 mt-1.5">★ {r.best.tuyen} tốt nhất: {pct(r.best.tiLe)}{r.worst && r.worst !== r.best ? ` · ${r.worst.tuyen} thấp nhất ${pct(r.worst.tiLe)}` : ''}{r.lastDay ? ` — còn ${fmt(r.dangLast)} đơn đang giao ${dm(r.lastDay)}` : ''}</div>}
          </div>
          <div className="w-full max-w-2xl"><DayChart byDay={r.byDay} lastDay={r.lastDay} /></div>
        </div>
        <div className="flex flex-col gap-1.5 border-t border-slate-100 pt-3">
          <div className="text-xs font-extrabold uppercase text-slate-800">Chi tiết nhân viên — giao trực tiếp {nvG.label} ({fmt(nvG.tong)} đơn{nvG.tinh.length ? ` · tuyến ${nvG.tinh.length <= 3 ? nvG.tinh.join(', ') : `${nvG.tinh.slice(0, 3).join(', ')} +${nvG.tinh.length - 3} tỉnh`}` : ''})</div>
          {nvRows.length ? (
            <div className="overflow-x-auto"><table className="w-full text-[13px] border-collapse">
              <thead><tr className="bg-slate-50">{['Nhân viên', 'Tổng', 'Đã giao', 'Đang giao', 'Thất bại', 'Tỉ lệ'].map((h, i) => <th key={h} className={`${th} ${i ? 'text-center' : 'text-left'}`}>{h}</th>)}</tr></thead>
              <tbody>{nvRows.map(x => (
                <tr key={x.ten} className={x.kho ? 'text-slate-500' : ''}>
                  <td className={td}>{x.ten}{x.kho && x.people?.length ? <div className="text-[11px] text-slate-400">{x.people.join(', ')}</div> : null}</td><td className={`${td} text-center tabular-nums`}>{fmt(x.tong)}</td>
                  <td className={`${td} text-center tabular-nums text-emerald-600 font-bold`}>{fmt(x.da)}</td>
                  <td className={`${td} text-center tabular-nums text-orange-500 font-bold`}>{fmt(x.dang + x.chua)}</td>
                  <td className={`${td} text-center tabular-nums text-red-500 font-bold`}>{fmt(x.tb)}</td>
                  <td className={`${td} text-center`}>{x.tiLe == null ? <span className="text-slate-400">0 đơn</span> : <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-extrabold ${x.best ? 'bg-emerald-100 text-emerald-700' : x.worst ? 'bg-red-100 text-red-600' : 'bg-amber-100 text-amber-700'}`}>{pct(x.tiLe)}{x.best ? ' ★' : x.worst ? ' ↓' : ''}</span>}</td>
                </tr>
              ))}</tbody>
            </table></div>
          ) : <div className="text-xs text-slate-400">Chưa có đơn giao trực tiếp {nvG.label.toLowerCase()}.</div>}
        </div>
      </section>

      <section className="rounded-2xl bg-white p-4 flex flex-col gap-3">
        <SectionHead n={3} title="Các vấn đề phát sinh" />
        {!r.vanDe.length && <div className="text-sm text-slate-500">Tuần này không có đơn giao thất bại.</div>}
        {r.vanDe.map(v => (
          <div key={v.nhom} className="flex flex-col min-w-0">
            <div className={`flex items-center justify-between rounded-lg px-3 py-2 ${VD_CLS[v.nhom] || 'bg-slate-100 text-slate-800'}`}>
              <b className="text-sm">{v.nhom} — {fmt(v.tong)} thất bại</b><span className="text-xs">{v.kh} KH · {v.web.length} website</span>
            </div>
            <div className="overflow-x-auto"><table className="w-full text-[13px] border-collapse">
              <thead><tr>{['Ngày', 'Khách hàng', 'Vấn đề', 'Giao bởi', 'NV kinh doanh', 'Tỉnh', 'Trạng thái'].map(h => <th key={h} className={`${th} text-left`}>{h}</th>)}</tr></thead>
              <tbody>
                {v.rows.map(x => (
                  <tr key={x.kien} className="align-top">
                    <td className={`${td} text-slate-500 whitespace-nowrap`}>{dm(x.ngay)}</td><td className={`${td} font-bold`}>{x.kh}</td>
                    <td className={`${td} text-slate-600`}>{x.vanDe}</td>
                    <td className={td}><span className={`text-[11px] font-bold rounded-md px-1.5 py-px whitespace-nowrap ${SRC[x.src][0]}`}>{SRC[x.src][1]}</span> <span className="text-xs text-slate-500">{x.src === 'tt' || x.src === 'chanh' ? x.by : x.src === 'vtp' ? x.by.replace('ViettelPost · ', '') : ''}</span></td>
                    <td className={td}><NvkdInput kien={x.kien} value={nvkd[x.kien]} onSave={onNvkd} label={x.kh} /></td>
                    <td className={`${td} font-bold`}>{x.tinh}</td>
                    <td className={td}><span className="rounded-full bg-red-100 text-red-600 text-[11px] font-extrabold px-2 py-0.5 whitespace-nowrap">{x.src === 'tt' || x.src === 'chanh' ? 'Thất bại' : x.ttGoc || 'Thất bại'}</span></td>
                  </tr>
                ))}
                {v.web.length > 0 && (
                  <tr className="align-top">
                    <td className={`${td} text-slate-400`}>—</td>
                    <td className={td}><b className="text-[#1d6fd1]">website</b><div className="text-[11px] text-slate-400">{v.web.length} khách — {v.web.slice(0, 6).map(w => w.nn || w.kh).join(', ')}{v.web.length > 6 ? '…' : ''}</div></td>
                    <td className={`${td} text-slate-600`}>{v.webVanDe}</td>
                    <td className={td}>{v.webSrc.map(s => <span key={s} className={`text-[11px] font-bold rounded-md px-1.5 py-px mr-1 ${SRC[s][0]}`}>{SRC[s][1]}</span>)}<span className="rounded-full bg-blue-100 text-blue-700 text-[11px] font-extrabold px-2 py-0.5">{v.web.length} đơn</span></td>
                    <td className={`${td} text-slate-400`}>website</td><td className={`${td} text-slate-400`}>—</td><td className={td} />
                  </tr>
                )}
              </tbody>
            </table></div>
          </div>
        ))}
      </section>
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

function StaffModal({ staff, suggest, onClose, onSave }) {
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
    <div className="rounded-xl border border-slate-200 bg-white p-3 flex flex-col gap-2 shadow-lg" role="dialog" aria-label="Nhân viên giao hàng">
      <div className="flex items-center justify-between"><b className="text-sm">Nhân viên giao hàng — kho HCM ({list.length})</b><button type="button" onClick={onClose} aria-label="Đóng" className="p-1 text-slate-400 hover:text-slate-700"><X size={14} /></button></div>
      <p className="text-xs text-slate-500 m-0">App khớp theo SĐT / ID giao hàng trong file (tên gõ khác vẫn nhận đúng). Dùng để: đơn chưa ghi phương tiện lấy phương tiện mặc định; bảng chi tiết nhân viên hiện đủ người kể cả người 0 đơn; người giao không có trong danh sách này (kể cả nhân viên kho giao hộ) gộp vào dòng "NV hỗ trợ giao".</p>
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
  const [files, setFiles] = useState(() => Object.fromEntries(SLOTS.map(s => [s.key, readJson(FILE_KEY(s.key), null)])))
  const [rosterText, setRosterText] = useState(() => readJson(ROSTER_KEY, ''))
  const [staff, setStaff] = useState(() => readJson(STAFF_KEY, []))
  const [nvkd, setNvkd] = useState(() => readJson(NVKD_KEY, {}))
  const [title, setTitle] = useState(() => opsStore.getItem(TITLE_KEY) || 'CPC1HN Logistics — Kho HCM')
  const [range, setRange] = useState(() => readJson(RANGE_KEY, { from: '', to: '' }))
  const [editTitle, setEditTitle] = useState(false)
  const [panel, setPanel] = useState('')
  const [showMismatch, setShowMismatch] = useState(false)
  const [nvNhom, setNvNhom] = useState('xemay')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState('')
  const reportRef = useRef(null)
  const rosterSet = useMemo(() => parseStaffRoster(rosterText), [rosterText])
  const r = useMemo(() => (files.dsgh?.rows?.length ? buildBaoCaoTuanHcm({ files, rosterSet, staff, range }) : null), [files, rosterSet, staff, range])
  const weekLabel = r ? `${dm(r.from)}–${dm(r.to)}` : ''

  const pick = async list => {
    setMsg(''); setBusy('read')
    const done = []
    const fail = []
    const next = { ...files }
    for (const file of list) {
      try {
        const wb = XLSX.read(await file.arrayBuffer())
        let parsed = null
        for (const name of wb.SheetNames) {
          parsed = parseBctSheet(XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: '', raw: true }))
          if (parsed) break
        }
        if (!parsed) { fail.push(`${file.name} (không nhận ra loại file)`); continue }
        const entry = { name: file.name, at: new Date().toISOString(), rows: parsed.rows, info: parsed.info }
        next[parsed.slot] = entry
        opsStore.setItem(FILE_KEY(parsed.slot), JSON.stringify(entry))
        done.push(`${SLOTS.find(s => s.key === parsed.slot).label}: ${file.name} (${fmt(parsed.rows.length)} dòng)`)
      } catch (err) { fail.push(`${file.name} (${err.message})`) }
    }
    setFiles(next)
    setBusy('')
    setMsg([done.length ? `Đã đọc ${done.join(' · ')}.` : '', fail.length ? `Không đọc được: ${fail.join(' · ')}.` : ''].filter(Boolean).join(' '))
  }
  const saveNvkd = (kien, v) => {
    const next = { ...nvkd }
    if (v.trim()) next[kien] = v.trim()
    else delete next[kien]
    setNvkd(next)
    opsStore.setItem(NVKD_KEY, JSON.stringify(next))
  }
  const saveRange = next => { setRange(next); opsStore.setItem(RANGE_KEY, JSON.stringify(next)) }
  const saveImage = async () => {
    if (!reportRef.current) return
    setBusy('png')
    try {
      const url = await toPng(reportRef.current, { backgroundColor: '#eef1f5', pixelRatio: 2 })
      const a = document.createElement('a')
      a.href = url
      a.download = `BaoCaoTuan_HCM_${r?.from || ''}_${r?.to || ''}.png`
      a.click()
    } catch (err) { setMsg(`Không tạo được ảnh: ${err.message}`) } finally { setBusy('') }
  }
  const n = r?.notes

  return (
    <div className="sheet-tab">
      <div className="sheet-tab-shell flex flex-col gap-3">
        <header className="sheet-tab-context flex-wrap gap-2">
          <span className="font-semibold">Báo cáo tuần (Demo) — kho HCM</span>
          <span className="text-xs text-gray-500">Mẫu giao ban mới — chạy song song, không ảnh hưởng các tab báo cáo cũ.</span>
          <label className={`sheet-tab-action is-primary cursor-pointer ml-auto ${busy === 'read' ? 'opacity-60 pointer-events-none' : ''}`}><FileUp size={13} /> {busy === 'read' ? 'Đang đọc…' : 'Tải / thay file'}
            <input type="file" accept=".xlsx,.xls" multiple hidden aria-label="Tải file báo cáo tuần" onChange={e => { const l = [...(e.target.files || [])]; e.target.value = ''; if (l.length) void pick(l) }} /></label>
          <button type="button" className="sheet-tab-action" aria-expanded={panel === 'roster'} onClick={() => setPanel(panel === 'roster' ? '' : 'roster')}><Users size={13} /> Nhân sự kho HCM ({rosterSet.size})</button>
          <button type="button" className="sheet-tab-action" aria-expanded={panel === 'staff'} onClick={() => setPanel(panel === 'staff' ? '' : 'staff')}><Truck size={13} /> Nhân viên giao hàng ({staff.length})</button>
          {r && <button type="button" onClick={() => void saveImage()} disabled={busy === 'png'} className="sheet-tab-action"><Download size={13} /> {busy === 'png' ? 'Đang tạo ảnh…' : 'Tải ảnh báo cáo'}</button>}
        </header>

        <div className="flex flex-wrap gap-1.5 text-xs" aria-label="File đã tải">
          {SLOTS.map(s => {
            const f = files[s.key]
            return f ? <span key={s.key} className="rounded-lg border border-green-300 bg-white px-2 py-1" title={`${f.name} · tải lúc ${new Date(f.at).toLocaleString('vi-VN')}`}>✓ <b>{s.label}</b> <span className="text-gray-500">{f.name} · {fmt(f.rows.length)} dòng</span></span>
              : <span key={s.key} className="rounded-lg border border-amber-300 bg-amber-50 text-amber-800 px-2 py-1">Thiếu <b>{s.label}</b></span>
          })}
        </div>
        {n && (
          <div className="flex flex-wrap gap-1.5 text-xs">
            {n.rosterEmpty && <span className="rounded-lg border border-amber-300 bg-amber-50 text-amber-800 px-2 py-1">⚠ Chưa có danh sách Nhân sự kho HCM — chưa loại được đơn văn phòng / kho khác</span>}
            {n.other > 0 && <span className="rounded-lg border border-gray-200 bg-white px-2 py-1">Đã loại <b>{fmt(n.other)}</b> kiện không phải kho HCM (văn phòng) — bốc / đóng hàng không thuộc Nhân sự kho HCM</span>}
            {n.mismatch.length > 0 && <button type="button" onClick={() => setShowMismatch(v => !v)} className="rounded-lg border border-amber-300 bg-amber-50 text-amber-800 px-2 py-1">⚠ {fmt(n.mismatch.length)} kiện bốc và đóng lệch kho — chưa tính, {showMismatch ? 'ẩn' : 'bấm xem'}</button>}
            {n.notInDtt > 0 && files.dtt && <span className="rounded-lg border border-gray-200 bg-white px-2 py-1">{fmt(n.notInDtt)} kiện không có trong file Đơn truyền thống — vẫn tính</span>}
            {n.huy > 0 && <span className="rounded-lg border border-gray-200 bg-white px-2 py-1">{fmt(n.huy)} đơn đối tác đã huỷ — không tính</span>}
            {n.ptGuess > 0 && <span className="rounded-lg border border-gray-200 bg-white px-2 py-1">{fmt(n.ptGuess)} đơn trống phương tiện, người giao chưa có trong danh sách — lấy phương tiện người đó hay dùng</span>}
            {n.ngoaiTuan > 0 && <span className="rounded-lg border border-gray-200 bg-white px-2 py-1">{fmt(n.ngoaiTuan)} đơn có hạn chuyển ngoài tuần báo cáo — vẫn tính trong tổng, không vẽ trên biểu đồ</span>}
          </div>
        )}
        {showMismatch && n?.mismatch.length > 0 && (
          <div className="overflow-x-auto rounded-lg border border-amber-200 bg-white"><table className="w-full text-xs border-collapse">
            <thead><tr className="text-left text-gray-500 bg-amber-50">{['Mã kiện', 'Khách hàng', 'Bốc hàng', 'Đóng hàng'].map(h => <th key={h} className="px-2 py-1 font-semibold">{h}</th>)}</tr></thead>
            <tbody>{n.mismatch.map(x => <tr key={x.kien} className="border-t border-gray-100"><td className="px-2 py-1">{x.kien}</td><td className="px-2 py-1">{x.kh}</td><td className="px-2 py-1">{x.boc}</td><td className="px-2 py-1">{x.dong}</td></tr>)}</tbody>
          </table></div>
        )}
        {panel === 'roster' && <RosterModal onClose={() => setPanel('')} onSaved={t => { setRosterText(t); setPanel(''); setMsg('Đã lưu danh sách Nhân sự kho HCM.') }} />}
        {panel === 'staff' && <StaffModal staff={staff} suggest={r?.suggestStaff || []} onClose={() => setPanel('')}
          onSave={l => { setStaff(l); opsStore.setItem(STAFF_KEY, JSON.stringify(l)); setPanel(''); setMsg(`Đã lưu ${l.length} nhân viên giao hàng.`) }} />}
        {msg && <div className="text-xs text-gray-700" role="status">{msg}</div>}

        {!r ? (
          <div className="rounded-2xl border-2 border-dashed border-gray-300 bg-white p-8 text-center text-sm text-gray-500">
            Tải các file trong tuần (chọn nhiều file 1 lần, app tự nhận dạng): <b>Danh sách giao hàng</b> (bắt buộc), <b>Đơn truyền thống</b>, danh sách vận đơn đầy đủ <b>VTP Kho C</b> và <b>VTP Kho DTP</b>, <b>cod_SPX</b>.
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2 text-xs text-gray-500">
              {editTitle ? (
                <form className="flex items-center gap-1" onSubmit={e => { e.preventDefault(); opsStore.setItem(TITLE_KEY, title); setEditTitle(false) }}>
                  <input value={title} onChange={e => setTitle(e.target.value)} aria-label="Dòng tiêu đề nhỏ" className="border border-gray-200 rounded px-2 py-1 text-xs w-64" />
                  <button type="submit" className="sheet-tab-action">Lưu</button>
                </form>
              ) : <button type="button" onClick={() => setEditTitle(true)} className="flex items-center gap-1 text-[#1d6fd1] hover:underline"><Pencil size={12} /> Sửa dòng tiêu đề nhỏ</button>}
              <span className="flex items-center gap-1">Tuần báo cáo:
                <input type="date" value={range.from || r.from} onChange={e => saveRange({ ...range, from: e.target.value })} aria-label="Từ ngày" className="border border-gray-200 rounded px-1.5 py-0.5" />–
                <input type="date" value={range.to || r.to} onChange={e => saveRange({ ...range, to: e.target.value })} aria-label="Đến ngày" className="border border-gray-200 rounded px-1.5 py-0.5" />
                {(range.from || range.to) && <button type="button" className="text-[#1d6fd1] hover:underline" onClick={() => saveRange({ from: '', to: '' })}>Tự động</button>}
              </span>
              <label className="flex items-center gap-1 ml-auto">Chi tiết nhân viên:
                <select value={nvNhom} onChange={e => setNvNhom(e.target.value)} aria-label="Nhóm xem chi tiết nhân viên" className="border border-gray-200 rounded px-2 py-1 text-xs">
                  <option value="xemay">Xe máy</option><option value="oto">Ô tô</option>
                </select></label>
            </div>
            <div ref={reportRef}><Report r={r} title={title} weekLabel={weekLabel} nvNhom={nvNhom} nvkd={nvkd} onNvkd={saveNvkd} /></div>
            <div className="rounded-xl border border-gray-200 bg-white px-3.5 py-3 text-xs text-gray-600">
              <b className="text-gray-800">Cách tính (theo file kho HCM)</b>
              <ul className="m-0 mt-1 pl-4 list-disc flex flex-col gap-0.5">
                <li><b>Chỉ tính đơn kho HCM (giống bản cũ)</b>: ghép mã kiện với file Đơn truyền thống lấy Bốc hàng / Đóng hàng, so với Nhân sự kho HCM — cả 2 là người kho HCM → tính; cả 2 không phải → loại (văn phòng / kho khác); lệch 1 trong 2 → cảnh báo, không tính.</li>
                <li><b>Mỗi mã kiện = 1 đơn</b> (kiện lặp lấy lần check cuối). Giao trực tiếp: Đã giao = Đã báo cáo + Hoàn thành · Đang giao = Đang thực hiện · Chưa giao = Mới tạo · Thất bại = Không gặp + khách từ chối nhận + không thu được tiền vì không gặp khách.</li>
                <li><b>Nhóm giao</b>: Ô tô / Xe máy theo cột Phương tiện (trống thì lấy phương tiện mặc định trong danh sách nhân viên giao hàng); Chành xe theo Đối tác vận chuyển; ViettelPost tách Kho C / Kho DTP theo file vận đơn khớp mã; SPX theo file cod_SPX. Đơn đối tác đã huỷ không tính.</li>
                <li><b>Thu hộ</b> = cộng Thu hộ các đơn giao trực tiếp (ô tô, xe máy) đã giao. <b>Tuyến</b> = cột Tỉnh/Thành phố, dưới {MIN_TUYEN} đơn gộp "Tỉnh khác". <b>Đơn theo ngày</b> = cột Hạn chuyển, ngày cuối tuần làm mờ (○).</li>
                <li><b>Vấn đề phát sinh</b>: tự gom đơn thất bại của giao trực tiếp + lý do giao không thành công của VTP / SPX, xếp nhóm theo từ khoá; khách website gộp 1 dòng; cột NV kinh doanh điền tay, app tự lưu.</li>
              </ul>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
