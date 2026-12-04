import { useState } from 'react'
import { GROUPS, VAN_DE_SHOW } from '../utils/baoCaoTuanHcm'

// Phần báo cáo (đúng mẫu giao ban mới) của tab Báo cáo tuần (Demo): luồng Đơn truyền thống và luồng Đơn SO.
// Nhận số liệu đã tính sẵn (buildBaoCaoTuanHcm / buildBaoCaoSo hoặc bản đã lưu của tuần cũ).
const fmt = n => Number(n || 0).toLocaleString('vi-VN')
const pct = v => (v == null ? '—' : `${(v * 100).toLocaleString('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`)
const dm = iso => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '')
const dmy = iso => (iso ? `${dm(iso)}/${iso.slice(0, 4)}` : '')
const ty = n => (n >= 1e9 ? `${(n / 1e9).toLocaleString('vi-VN', { maximumFractionDigits: 2 })} tỷ` : n >= 1e6 ? `${(n / 1e6).toLocaleString('vi-VN', { maximumFractionDigits: 0 })} tr` : fmt(n))
const COLOR = { oto: '#1d4ed8', xemay: '#16a34a', chanh: '#64748b', vtpC: '#dc2626', vtpD: '#2563eb', spx: '#f97316', dt: '#a855f7', web: '#a855f7', da: '#059669' }
const VD_CLS = {
  'Liên hệ KH / Định vị': 'bg-amber-100 text-amber-900',
  'Thời gian nhận hàng': 'bg-green-100 text-green-900',
  'Nhận hàng — Từ chối / Sai thông tin': 'bg-violet-100 text-violet-900',
  'Thanh toán': 'bg-pink-100 text-pink-900',
  'Hàng hoá — Thất lạc / Hoàn': 'bg-sky-100 text-sky-900',
}
const SRC = { tt: ['bg-blue-100 text-blue-700', 'Trực tiếp'], chanh: ['bg-slate-200 text-slate-700', 'Chành xe'], vtp: ['bg-red-100 text-red-700', 'VTP'], spx: ['bg-orange-100 text-orange-700', 'SPX'] }
const tinhText = list => (list.length === 1 ? list[0] : `${list.length} tỉnh`)
const td = 'px-2 py-2 border-b border-slate-100'
const th = 'px-2 py-2 text-[11px] uppercase tracking-wide text-slate-400 font-semibold border-b border-slate-200 whitespace-nowrap'

function SectionHead({ n, title }) {
  return <h2 className="m-0 flex items-center gap-2.5 text-[15px] font-extrabold uppercase tracking-wide text-slate-800"><span className="w-6 h-6 rounded-full bg-[#111827] text-white text-xs flex items-center justify-center">{n}</span>{title}</h2>
}

function Header({ eyebrow, weekLabel, to, capNhat, kpis }) {
  return (
    <header className="rounded-2xl bg-[#111827] text-white overflow-hidden">
      <div className="px-5 pt-4 pb-3">
        <div className="text-[11px] tracking-[0.15em] uppercase text-slate-400">{eyebrow}</div>
        <div className="text-[28px] font-extrabold tracking-tight leading-tight">BÁO CÁO TUẦN {weekLabel}</div>
        {to && <div className="text-xs text-slate-400">Tháng {to.slice(5, 7)}/{to.slice(0, 4)}{capNhat ? ` · Cập nhật: ${dmy(capNhat)}` : ''}</div>}
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-5 border-t border-white/10">
        {kpis.map(([l, v, s, c]) => (
          <div key={l} className="px-4 py-3 bg-white/5 border-r border-white/10 last:border-r-0">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">{l}</div>
            <div className={`text-2xl font-extrabold tabular-nums ${c}`}>{v}</div>
            <div className="text-[11px] text-slate-400">{s}</div>
          </div>
        ))}
      </div>
    </header>
  )
}

function StatusCard({ id, label, sub, g, color, missText }) {
  return (
    <div className="rounded-xl border border-slate-200 p-3.5 flex flex-col gap-1.5 min-w-0" data-testid={id}>
      <div className="flex items-center justify-between gap-2"><b className="text-sm">{label}</b><span className="text-[11px] text-slate-400 truncate">{g.tong ? sub : ''}</span></div>
      <div className="text-[32px] font-extrabold leading-none tabular-nums">{fmt(g.tong)}</div>
      <div className="text-xs"><span className="text-emerald-600">{fmt(g.da)} đã giao</span> · <span className="text-orange-500">{fmt(g.dang)} đang</span>{g.chua ? <> · <span className="text-slate-500">{fmt(g.chua)} chưa giao</span></> : null} · <span className="text-red-500">{fmt(g.tb)} thất bại</span></div>
      <div className="h-2 rounded-full bg-slate-100 overflow-hidden"><div className="h-full rounded-full" style={{ width: `${(g.tong ? g.da / g.tong : 0) * 100}%`, background: color }} /></div>
      <b className="text-sm">Tỉ lệ: {pct(g.tong ? g.da / g.tong : 0)}</b>
      {g.miss > 0 && <div className="text-[11.5px] text-amber-800 bg-amber-50 rounded-md px-2 py-0.5">{fmt(g.miss)} {missText}</div>}
    </div>
  )
}

// Chành xe (như bản cũ): không theo dõi trạng thái giao, chỉ tổng đơn = đã gửi chành + chưa gửi chành
function ChanhCard({ g }) {
  const gui = g.gui ?? g.da ?? 0
  return (
    <div className="rounded-xl border border-slate-200 p-3.5 flex flex-col gap-1.5 min-w-0" data-testid="card-chanh">
      <div className="flex items-center justify-between gap-2"><b className="text-sm">{g.label}</b><span className="text-[11px] text-slate-400 truncate">{g.tong ? groupSub(g) : ''}</span></div>
      <div className="text-[32px] font-extrabold leading-none tabular-nums">{fmt(g.tong)}</div>
      <div className="grid grid-cols-2 gap-2 mt-1">
        <div className="rounded-lg bg-slate-100 px-2.5 py-1.5"><div className="text-[11px] text-slate-500">Đã gửi chành</div><div className="text-lg font-extrabold tabular-nums text-slate-700">{fmt(gui)}</div></div>
        <div className="rounded-lg bg-amber-50 px-2.5 py-1.5"><div className="text-[11px] text-amber-700">Chưa gửi chành</div><div className="text-lg font-extrabold tabular-nums text-amber-700">{fmt(g.tong - gui)}</div></div>
      </div>
      <div className="text-[11px] text-slate-400">Không theo dõi trạng thái giao · không tính vào tỉ lệ</div>
    </div>
  )
}

// Khung "Theo nhóm đơn C / DTP" (chỉ hiện ở báo cáo gộp): 2 ô lớn + bảng chỉ số 2 cột, bên tốt hơn in đậm
const KENH_UI = { c: { label: 'Đơn C', color: '#dc2626', chip: 'bg-red-100 text-red-700', cell: 'bg-red-50/60' }, dtp: { label: 'Đơn DTP', color: '#0284c7', chip: 'bg-sky-100 text-sky-700', cell: 'bg-sky-50/60' } }

function KenhChip({ k }) {
  return <span className={`inline-block text-[10.5px] font-extrabold rounded px-1.5 mr-1.5 align-middle ${KENH_UI[k].chip}`}>{k === 'c' ? 'C' : 'DTP'}</span>
}

function KenhCompare({ cmp, noDtt = false, notInDtt = 0 }) {
  if (noDtt) {
    return (
      <section className={section} data-testid="kenh-compare">
        <SectionHead n="★" title="Theo nhóm đơn C / DTP" />
        <div className="rounded-xl border border-amber-300 bg-amber-50 text-amber-800 text-sm px-3 py-2.5">
          Chưa có file <b>② Bảng check kiện hàng</b> ở luồng Đơn truyền thống nên app chưa tách được Đơn C / Đơn DTP (Người tạo kiện adminIT = Đơn DTP, 0201… = Đơn C), chưa bỏ được đơn website (online) và chưa lọc được kho HCM, chành xe. Chị tải file vào ô 2 rồi xem lại.
        </div>
      </section>
    )
  }
  const theoDoi = x => x.tong - (x.kct || 0)
  const rows = [
    ['g', 'Số đơn theo nhóm giao'],
    ['Giao trực tiếp — Ô tô', x => x.oto], ['Giao trực tiếp — Xe máy', x => x.xemay], ['Chành xe', x => x.chanh], ['Đối tác (ViettelPost, SPX)', x => x.dt],
    ['g', 'Kết quả giao'],
    ['Đã giao', x => x.da, 1], ['Đang giao + chưa giao', x => x.dang + x.chua, -1], ['Thất bại', x => x.tb, -1], ['Tỉ lệ đã giao', x => x.tiLe, 1, 'pct'],
    ['g', 'Khác'],
    ['Thu hộ đã thu', x => x.thuHo, 0, 'ty'], ['Số tỉnh giao', x => x.tinh],
  ]
  const show = (v, t) => (t === 'pct' ? pct(v) : t === 'ty' ? ty(v) : v ? fmt(v) : '—')
  const sumRate = (cmp.c.da + cmp.dtp.da) / Math.max(1, theoDoi(cmp.c) + theoDoi(cmp.dtp))
  return (
    <section className={section} data-testid="kenh-compare">
      <SectionHead n="★" title="Theo nhóm đơn C / DTP" />
      <div className="grid gap-3.5 sm:grid-cols-2">
        {['c', 'dtp'].map(k => {
          const x = cmp[k]
          const n = theoDoi(x) || 1
          return (
            <div key={k} className="rounded-2xl border border-slate-200 p-3.5 flex flex-col gap-2.5 min-w-0" style={{ borderTop: `5px solid ${KENH_UI[k].color}` }}>
              <div className="flex items-baseline justify-between gap-2"><b className="text-[15px]" style={{ color: KENH_UI[k].color }}>{KENH_UI[k].label}</b><span className="text-[30px] font-extrabold tabular-nums">{fmt(x.tong)}</span></div>
              <div className="flex items-baseline gap-2"><b className="text-[34px] leading-none font-extrabold text-emerald-600 tabular-nums">{pct(x.tiLe)}</b><span className="text-[13px] text-slate-500">đã giao{x.kct ? ` · không tính ${fmt(x.kct)} đơn chành` : ''}</span></div>
              <div className="flex h-3.5 rounded-full overflow-hidden bg-slate-100">
                {[[x.da, '#059669'], [x.dang + x.chua, '#f97316'], [x.tb, '#ef4444']].map(([v, c], i) => <i key={i} className="block h-full" style={{ width: `${(v / n) * 100}%`, background: c }} />)}
              </div>
              <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500"><span>Đã giao <b className="text-emerald-600">{fmt(x.da)}</b></span><span>Đang giao <b className="text-orange-500">{fmt(x.dang + x.chua)}</b></span><span>Thất bại <b className="text-red-500">{fmt(x.tb)}</b></span></div>
            </div>
          )
        })}
      </div>
      <div className="overflow-x-auto"><table className="w-full text-[13.5px] border-collapse">
        <thead><tr>
          <th className={`${th} text-left`}>Chỉ số</th>
          <th className={`${th} text-right`} style={{ color: KENH_UI.c.color }}>Đơn C</th>
          <th className={`${th} text-right`} style={{ color: KENH_UI.dtp.color }}>Đơn DTP</th>
          <th className={`${th} text-right`}>Cộng</th>
        </tr></thead>
        <tbody>{rows.map(([label, f, better, t]) => {
          if (label === 'g') return <tr key={f}><td colSpan={4} className="px-2 py-1.5 bg-slate-100 text-[11.5px] font-extrabold uppercase tracking-wide text-slate-500">{f}</td></tr>
          const c = f(cmp.c)
          const d = f(cmp.dtp)
          const sum = t === 'pct' ? sumRate : label === 'Số tỉnh giao' && cmp.tinhAll != null ? cmp.tinhAll : c + d
          const wc = c != null && d != null && (better === 1 ? c > d : better === -1 ? c < d : false)
          const wd = c != null && d != null && (better === 1 ? d > c : better === -1 ? d < c : false)
          return (
            <tr key={label}>
              <td className={`${td} text-slate-500`}>{label}</td>
              <td className={`${td} text-right tabular-nums ${KENH_UI.c.cell} ${wc ? 'font-extrabold' : ''}`}>{show(c, t)}</td>
              <td className={`${td} text-right tabular-nums ${KENH_UI.dtp.cell} ${wd ? 'font-extrabold' : ''}`}>{show(d, t)}</td>
              <td className={`${td} text-right tabular-nums`}>{show(sum, t)}</td>
            </tr>
          )
        })}</tbody>
      </table></div>
      {notInDtt > 0 && <div className="text-[11px] italic text-slate-400">{fmt(notInDtt)} kiện không có trong Bảng check kiện hàng — tạm tính Đơn C.</div>}
    </section>
  )
}

function groupSub(g) {
  if (g.key === 'oto' || g.key === 'xemay') return `${g.ten} NV · ${tinhText(g.tinh)}`
  if (g.key === 'chanh') return `${g.chanh} chành · ${tinhText(g.tinh)}`
  if (g.key === 'spx' && g.tong && g.web === g.tong) return 'đơn website'
  return tinhText(g.tinh)
}

function DayChart({ byDay, lastDay, series }) {
  const max = Math.max(1, ...byDay.flatMap(d => series.map(s => d[s.key])))
  const bw = 14
  const W = series.length * (bw + 2) + 14
  const H = 115
  return (
    <div className="flex flex-col gap-2 min-w-0">
      <div className="flex flex-wrap items-center gap-3 text-xs font-extrabold text-slate-800">ĐƠN THEO NGÀY
        {series.map(s => <span key={s.key} className="flex items-center gap-1 text-[11px]" style={{ color: s.color }}><i className="w-2.5 h-2.5 rounded-sm inline-block" style={{ background: s.color }} />{s.label}</span>)}
      </div>
      <svg viewBox={`0 0 ${Math.max(1, byDay.length) * W} ${H + 34}`} className="w-full" style={{ maxHeight: 240 }} role="img" aria-label="Đơn theo ngày">
        {byDay.map((d, i) => {
          const x = i * W
          const last = d.ngay === lastDay
          return (
            <g key={d.ngay} opacity={last ? 0.5 : 1}>
              <text x={x + W / 2} y={10} textAnchor="middle" fontSize="8.5" fontWeight="700">{series.map((s, j) => <tspan key={s.key} fill={s.color} dx={j ? 3 : 0}>{d[s.key]}</tspan>)}</text>
              {series.map((s, j) => { const h = (d[s.key] / max) * H; return <rect key={s.key} x={x + 7 + j * (bw + 2)} y={16 + H - h} width={bw} height={h} rx="2" fill={s.color} /> })}
              <line x1={x + 3} x2={x + W - 3} y1={16 + H} y2={16 + H} stroke="#e5e7eb" />
              <text x={x + W / 2} y={H + 30} textAnchor="middle" fontSize="9" fill="#6b7280">{dm(d.ngay)}{last ? ' ○' : ''}</text>
            </g>
          )
        })}
      </svg>
    </div>
  )
}

// Mục "Các vấn đề phát sinh": mỗi đơn thất bại 1 dòng, nút ✎ Sửa để sửa khách hàng, vấn đề, nhóm, NV kinh doanh, tỉnh, trạng thái.
// Phần sửa lưu theo mã kiện (edits), "↺ Gốc" trả về đúng dữ liệu file. Nút Sửa không đưa vào ảnh báo cáo (data-noexport).
function EditRow({ x, nvkd, onSave, onCancel, onReset }) {
  const [f, setF] = useState({ kh: x.kh, vanDe: x.vanDe, nhom: x.nhom, nv: nvkd || '', tinh: x.tinh, tt: x.tt })
  const set = k => e => setF(v => ({ ...v, [k]: e.target.value }))
  const inp = 'w-full min-w-[90px] text-[12.5px] border border-blue-300 rounded-md px-1.5 py-0.5 bg-white'
  return (
    <tr className="align-top bg-blue-50/60">
      <td className={`${td} text-slate-500 whitespace-nowrap`}>{dm(x.ngay)}</td>
      <td className={td}><input value={f.kh} onChange={set('kh')} aria-label="Sửa khách hàng" className={inp} /><div className="text-[11px] text-slate-400">{x.mvd ? `Mã vận đơn ${x.mvd}` : `Mã kiện ${x.kien}`}</div></td>
      <td className={td}><input value={f.vanDe} onChange={set('vanDe')} aria-label="Sửa vấn đề" className={inp} />
        <select value={f.nhom} onChange={set('nhom')} aria-label="Nhóm vấn đề" className={`${inp} mt-1`}>{VAN_DE_SHOW.map(n => <option key={n} value={n}>{n}</option>)}</select></td>
      <td className={td}><SrcChip x={x} /></td>
      <td className={td}><input value={f.nv} onChange={set('nv')} aria-label="Sửa NV kinh doanh" className={`${inp} border-dashed border-amber-400 bg-amber-50`} /></td>
      <td className={td}><input value={f.tinh} onChange={set('tinh')} aria-label="Sửa tỉnh" className={inp} /></td>
      <td className={td}><input value={f.tt} onChange={set('tt')} aria-label="Sửa trạng thái" className={inp} /></td>
      <td className={td} data-noexport="1"><div className="flex flex-col gap-1">
        <button type="button" className="sheet-tab-action is-primary" onClick={() => onSave(f)}>Lưu</button>
        <button type="button" className="sheet-tab-action" onClick={onCancel}>Huỷ</button>
        <button type="button" className="sheet-tab-action" title="Trả về đúng dữ liệu từ file" onClick={onReset}>↺ Gốc</button>
      </div></td>
    </tr>
  )
}

function SrcChip({ x }) {
  const s = SRC[x.src] || SRC.tt
  const by = x.src === 'tt' || x.src === 'chanh' ? x.by : x.src === 'vtp' ? x.by.replace('ViettelPost · ', '') : ''
  return <><span className={`text-[11px] font-bold rounded-md px-1.5 py-px whitespace-nowrap ${s[0]}`}>{s[1]}</span>{by ? <span className="text-xs text-slate-500"> {by}</span> : null}</>
}

// Độ rộng cột cố định để các nhóm vấn đề thẳng hàng với nhau
const VD_COLS = ['7%', '17%', '21%', '14%', '12%', '10%', '11%', '8%']

function VanDe({ vanDe, nvkd, onNvkd, edits = {}, onEdit, showKenh = false }) {
  const [editing, setEditing] = useState('')
  const items = vanDe.flatMap(v => [...v.rows.map(x => ({ ...x, web: false })), ...v.web.map(x => ({ ...x, web: true, kh: x.nn || x.kh }))].map(x => {
    const base = { ...x, nhom: v.nhom, tt: x.src === 'tt' || x.src === 'chanh' ? 'Thất bại' : x.ttGoc || 'Thất bại' }
    return edits[x.kien] ? { ...base, ...edits[x.kien] } : base
  }))
  const groups = VAN_DE_SHOW.map(nhom => ({ nhom, list: items.filter(x => x.nhom === nhom).sort((a, b) => (a.ngay || '').localeCompare(b.ngay || '') || a.kh.localeCompare(b.kh, 'vi')) })).filter(g => g.list.length)
  if (!groups.length) return <div className="text-sm text-slate-500">Tuần này không có đơn giao thất bại.</div>
  return groups.map(g => (
    <div key={g.nhom} className="flex flex-col min-w-0">
      <div className={`flex items-center justify-between rounded-lg px-3 py-2 ${VD_CLS[g.nhom] || 'bg-slate-100 text-slate-800'}`}>
        <b className="text-sm">{g.nhom} — {fmt(g.list.length)} thất bại</b><span className="text-xs">{new Set(g.list.filter(x => !x.web).map(x => x.kh)).size} KH · {g.list.filter(x => x.web).length} website</span>
      </div>
      <div className="overflow-x-auto"><table className="w-full min-w-[860px] table-fixed text-[13px] border-collapse">
        <colgroup>{VD_COLS.map((w, i) => <col key={i} style={{ width: w }} {...(i === VD_COLS.length - 1 ? { 'data-noexport': '1' } : {})} />)}</colgroup>
        <thead><tr>{['Ngày', 'Khách hàng', 'Vấn đề', 'Giao bởi', 'NV kinh doanh', 'Tỉnh', 'Trạng thái'].map(h => <th key={h} className={`${th} text-left`}>{h}</th>)}<th className={th} data-noexport="1" /></tr></thead>
        <tbody>
          {g.list.map(x => (editing === x.kien ? (
            <EditRow key={x.kien} x={x} nvkd={nvkd[x.kien]} onCancel={() => setEditing('')}
              onReset={() => { onEdit(x.kien, null); setEditing('') }}
              onSave={f => { const { nv, ...rest } = f; onEdit(x.kien, rest); if (nv !== (nvkd[x.kien] || '')) onNvkd(x.kien, nv); setEditing('') }} />
          ) : (
            <tr key={x.kien} className="align-top">
              <td className={`${td} text-slate-500 whitespace-nowrap`}>{dm(x.ngay)}</td>
              <td className={td}>{showKenh && x.kenh ? <KenhChip k={x.kenh} /> : null}<b>{x.kh}</b><div className="text-[11px] text-slate-400">{x.mvd ? `Mã vận đơn ${x.mvd}` : `Mã kiện ${x.kien}`}</div></td>
              <td className={`${td} text-slate-600`}>{x.vanDe}</td>
              <td className={td}><SrcChip x={x} /></td>
              <td className={td}>{nvkd[x.kien] || <span className="text-slate-300">—</span>}</td>
              <td className={`${td} font-bold`}>{x.tinh}</td>
              <td className={td}><span className="rounded-full bg-red-100 text-red-600 text-[11px] font-extrabold px-2 py-0.5 whitespace-nowrap">{x.tt}</span></td>
              <td className={td} data-noexport="1">{onEdit && <button type="button" className="sheet-tab-action whitespace-nowrap" aria-label={`Sửa ${x.kh}`} onClick={() => setEditing(x.kien)}>✎ Sửa</button>}</td>
            </tr>
          )))}
        </tbody>
      </table></div>
    </div>
  ))
}

const shell = 'flex flex-col gap-3 bg-[#eef1f5] p-3 rounded-2xl text-slate-900'
const font = { fontFamily: 'Inter, system-ui, sans-serif' }
const section = 'rounded-2xl bg-white p-4 flex flex-col gap-3'
const grpLabel = 'text-[11px] font-extrabold tracking-widest uppercase text-slate-500'

// ===== Luồng Đơn truyền thống =====
export function ReportTT({ r, title, weekLabel, kenhLabel, nvNhom, nvkd, onNvkd, edits, onEdit }) {
  const { all, groups } = r
  const g = Object.fromEntries(groups.map(x => [x.key, x]))
  const doiTac = ['vtpC', 'vtpD', ...(g.spx?.tong ? ['spx'] : [])]
  const cols = GROUPS.filter(x => x.key !== 'spx' || g.spx?.tong)
  const nvG = g[nvNhom]
  const nvRows = r.nv[nvNhom] || []
  const kc = r.notes?.kenh
  return (
    <div className={shell} style={font}>
      <Header eyebrow={`${title} · Đơn truyền thống${kenhLabel ? ` · ${kenhLabel}` : ''}`} weekLabel={weekLabel} to={r.to} capNhat={r.capNhat} kpis={[
        ['Tổng đơn', fmt(all.tong), !kenhLabel && kc ? `Đơn C ${fmt(kc.c)} · Đơn DTP ${fmt(kc.dtp)}` : 'kiện hàng (không tính văn phòng)', 'text-white'],
        ['Đã giao', fmt(all.da), `${pct(all.tiLe)} tỉ lệ${all.kct ? ' (không tính chành)' : ''}`, 'text-emerald-400'],
        ['Đang giao', fmt(all.dang), all.chua ? `+ ${fmt(all.chua)} chưa giao` : 'đơn đang trên đường', 'text-orange-400'],
        ['Thất bại', fmt(all.tb), `trực tiếp ${fmt(all.tbTT)} · đối tác ${fmt(all.tbDT)}`, 'text-red-400'],
        ['Thu hộ', ty(all.thuHo), 'giao trực tiếp đã thu', 'text-teal-300'],
      ]} />

      {!kenhLabel && r.cmp && <KenhCompare cmp={r.cmp} noDtt={r.notes?.noDtt} notInDtt={r.notes?.notInDtt || 0} />}

      <section className={section}>
        <SectionHead n={1} title="Đơn theo nhóm giao hàng" />
        <div className={grpLabel}>Giao hàng trực tiếp</div>
        <div className="grid gap-3 sm:grid-cols-3">{['oto', 'xemay'].map(k => <StatusCard key={k} id={`card-${k}`} label={g[k].label} sub={groupSub(g[k])} g={g[k]} color={COLOR[k]} />)}<ChanhCard g={g.chanh} /></div>
        <div className={grpLabel}>Giao qua đối tác vận chuyển</div>
        <div className={`grid gap-3 ${doiTac.length === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>{doiTac.map(k => <StatusCard key={k} id={`card-${k}`} label={g[k].label} sub={groupSub(g[k])} g={g[k]} color={COLOR[k]} missText={`vận đơn chưa có trong file ${k === 'spx' ? 'cod_SPX' : 'VTP'} — tạm tính đang giao`} />)}</div>
      </section>

      <section className={section}>
        <SectionHead n={2} title="Đơn theo tuyến giao" />
        <div className="flex flex-col gap-4">
          <div className="min-w-0 overflow-x-auto">
            <table className="w-full text-[13px] border-collapse">
              <thead><tr>{['Tuyến', 'Tổng', ...cols.map(x => ({ oto: 'Ô tô', xemay: 'Xe máy', chanh: 'Chành', vtpC: 'VTP C', vtpD: 'VTP DTP', spx: 'SPX' })[x.key]), 'Đã giao', 'Tỉ lệ'].map((h, i) => <th key={h} className={`${th} ${i ? 'text-right' : 'text-left'}`}>{h}</th>)}</tr></thead>
              <tbody>
                {r.tuyen.map(t => (
                  <tr key={t.tuyen}>
                    <td className={`${td} font-bold whitespace-nowrap`} title={t.khac ? t.khac.join(', ') : undefined}>{t.tuyen}</td><td className={`${td} text-right tabular-nums`}>{fmt(t.tong)}</td>
                    {cols.map(x => <td key={x.key} className={`${td} text-right tabular-nums`}>{t[x.key] ? fmt(t[x.key]) : '—'}</td>)}
                    <td className={`${td} text-right tabular-nums`}>{fmt(t.da)}</td>
                    <td className={`${td} text-right tabular-nums font-bold whitespace-nowrap`}>{pct(t.tiLe)}{r.best && t.tuyen === r.best.tuyen ? <span className="text-amber-500"> ★</span> : null}</td>
                  </tr>
                ))}
                <tr className="bg-slate-50 font-extrabold"><td className={td}>Tổng cộng</td><td className={`${td} text-right tabular-nums`}>{fmt(all.tong)}</td>
                  {cols.map(x => <td key={x.key} className={`${td} text-right tabular-nums`}>{fmt(g[x.key].tong)}</td>)}
                  <td className={`${td} text-right tabular-nums`}>{fmt(all.da)}</td><td className={`${td} text-right tabular-nums`}>{pct(all.tiLe)}</td></tr>
              </tbody>
            </table>
            {r.best && <div className="text-[11px] italic text-slate-400 mt-1.5">★ {r.best.tuyen} tốt nhất: {pct(r.best.tiLe)}{r.worst && r.worst.tuyen !== r.best.tuyen ? ` · ${r.worst.tuyen} thấp nhất ${pct(r.worst.tiLe)}` : ''}{r.lastDay ? ` — còn ${fmt(r.dangLast)} đơn đang giao ${dm(r.lastDay)}` : ''}</div>}
          </div>
          <div className="w-full max-w-2xl"><DayChart byDay={r.byDay} lastDay={r.lastDay} series={[{ key: 'oto', label: 'Ô TÔ', color: COLOR.oto }, { key: 'xemay', label: 'XE MÁY', color: COLOR.xemay }, { key: 'dt', label: 'ĐỐI TÁC', color: COLOR.dt }]} /></div>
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

      <section className={section}>
        <SectionHead n={3} title="Các vấn đề phát sinh" />
        <VanDe vanDe={r.vanDe} nvkd={nvkd} onNvkd={onNvkd} edits={edits} onEdit={onEdit} showKenh={!kenhLabel} />
      </section>
    </div>
  )
}

// ===== Luồng Đơn SO =====
const SHOP_COLOR = ['#1e3a8a', '#2563eb', '#60a5fa', '#bfdbfe', '#94a3b8']
const WEB_COLOR = '#9333ea'
const rateCls = v => (v >= 0.8 ? 'bg-emerald-100 text-emerald-700' : v >= 0.6 ? 'bg-amber-100 text-amber-700' : 'bg-red-100 text-red-600')

function Stack({ n, da, dang, tb, h = 'h-3' }) {
  return (
    <div className={`flex ${h} rounded-full overflow-hidden bg-slate-100`}>
      {[[da, '#059669'], [dang, '#f97316'], [tb, '#ef4444']].map(([v, c], i) => <i key={i} className="block h-full" style={{ width: `${n ? (v / n) * 100 : 0}%`, background: c }} />)}
    </div>
  )
}

export function ReportSO({ r, title, weekLabel, nvkd, onNvkd, edits, onEdit }) {
  const w = r.web
  const tbBy = new Map()
  for (const v of r.vanDe) for (const x of v.web) tbBy.set(x.ttGoc || 'Thất bại', (tbBy.get(x.ttGoc || 'Thất bại') || 0) + 1)
  const tbText = [...tbBy.entries()].map(([k, n]) => `${k.toLowerCase()} ${n}`).join(' · ')
  const shops = [...r.shops].filter(s => s.tong || s.code).sort((a, b) => b.tong - a.tong).map((s, i) => ({ ...s, color: s.code ? SHOP_COLOR[i % 4] : SHOP_COLOR[4] }))
  const parts = [...shops.filter(s => s.tong).map(s => ({ label: s.label, tong: s.tong, color: s.color })), ...(w.tong ? [{ label: 'Website', tong: w.tong, color: WEB_COLOR }] : [])]
  const maxShop = Math.max(1, ...shops.map(s => s.tong))
  const dang = w.dang + w.chua
  const tiLeOf = name => r.tuyen.find(t => t.tuyen === name)?.tiLe
  const quaText = r.qua ? [['SPX', r.qua.spx], ['VTP', r.qua.vtp], ['trực tiếp', r.qua.tt]].filter(([, v]) => v).map(([k, v]) => `${k} ${fmt(v)}`).join(' · ') : ''
  return (
    <div className={shell} style={font}>
      <Header eyebrow={`${title} · Đơn SO`} weekLabel={weekLabel} to={r.to} kpis={[
        ['Tổng đơn SO', fmt(r.tong), 'kiện hàng', 'text-white'],
        ['Sàn TMĐT', fmt(r.tmdt), `${pct(r.tong ? r.tmdt / r.tong : 0)} · ${r.shops.filter(s => s.tong).length} shop`, 'text-sky-300'],
        ['Website', fmt(w.tong), `${pct(r.tong ? w.tong / r.tong : 0)} · ${quaText || 'giao qua SPX'}`, 'text-purple-300'],
        ['Website đã giao', fmt(w.da), `${pct(w.tiLe)} · đang ${fmt(dang)}`, 'text-emerald-400'],
        ['Website thất bại', fmt(w.tb), tbText || 'không có', 'text-red-400'],
      ]} />

      <section className={section}>
        <SectionHead n={1} title="Đơn theo kênh bán" />
        {r.tong > 0 && (
          <div>
            <div className="flex h-11 rounded-xl overflow-hidden" role="img" aria-label="Cơ cấu đơn SO theo kênh" data-testid="so-mix">
              {parts.map(p => <div key={p.label} title={`${p.label}: ${fmt(p.tong)}`} className="flex items-center justify-center font-extrabold text-[13px] whitespace-nowrap overflow-hidden" style={{ width: `${(p.tong / r.tong) * 100}%`, background: p.color, color: p.color === '#bfdbfe' ? '#1e3a8a' : '#fff' }}>{p.tong / r.tong > 0.07 ? fmt(p.tong) : ''}</div>)}
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1.5 mt-2 text-[12.5px]">
              {parts.map(p => <span key={p.label} className="inline-flex items-center gap-1.5"><i className="w-[11px] h-[11px] rounded-sm inline-block" style={{ background: p.color }} />{p.label} <b className="tabular-nums">{pct(p.tong / r.tong)}</b></span>)}
            </div>
          </div>
        )}
        <div className="grid gap-3.5 lg:grid-cols-[1.1fr_1fr]">
          <div className="rounded-2xl border border-slate-200 p-3.5 flex flex-col gap-2.5 min-w-0">
            <div className="flex items-baseline justify-between gap-2"><b className="text-sm">Sàn TMĐT — theo shop</b><span className="text-[26px] font-extrabold tabular-nums">{fmt(r.tmdt)}</span></div>
            <div className="grid grid-cols-[minmax(0,150px)_minmax(0,1fr)_auto_auto] gap-x-2.5 gap-y-2 items-center text-[13px]">
              {shops.map(s => [
                <div key={`${s.label}-n`} className="font-semibold truncate" title={s.label}>{s.label}<div className="text-[11px] font-normal text-slate-400">{s.code || 'mã khách khác'}</div></div>,
                <div key={`${s.label}-b`} className="h-3 rounded-full bg-slate-100 overflow-hidden"><i className="block h-full rounded-full" style={{ width: `${(s.tong / maxShop) * 100}%`, background: s.color }} /></div>,
                <div key={`${s.label}-v`} className="text-right font-extrabold tabular-nums">{fmt(s.tong)}</div>,
                <div key={`${s.label}-p`} className="text-right text-xs text-slate-500 tabular-nums min-w-[44px]">{pct(r.tmdt ? s.tong / r.tmdt : 0)}</div>,
              ])}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 p-3.5 flex flex-col gap-2.5 min-w-0" data-testid="card-web">
            <div className="flex items-baseline justify-between gap-2"><b className="text-sm">Website{quaText ? <span className="font-normal text-slate-500"> — {quaText}</span> : ' — giao qua SPX'}</b><span className="text-[26px] font-extrabold tabular-nums">{fmt(w.tong)}</span></div>
            <div className="flex items-baseline gap-2"><b className="text-[40px] leading-none font-extrabold text-emerald-600 tabular-nums">{pct(w.tiLe)}</b><span className="text-[13px] text-slate-500">đã giao · {r.webTinh} tỉnh</span></div>
            <Stack n={w.tong} da={w.da} dang={dang} tb={w.tb} h="h-4" />
            <div className="grid grid-cols-3 gap-2">
              {[['Đã giao', w.da, 'text-emerald-600', pct(w.tong ? w.da / w.tong : 0)], ['Đang giao', dang, 'text-orange-500', pct(w.tong ? dang / w.tong : 0)], ['Thất bại', w.tb, 'text-red-500', tbText || pct(w.tong ? w.tb / w.tong : 0)]].map(([l, v, c, d]) => (
                <div key={l} className="rounded-xl bg-slate-100 px-2.5 py-2 min-w-0"><div className="text-[11.5px] text-slate-500">{l}</div><div className={`text-xl font-extrabold tabular-nums ${c}`}>{fmt(v)}</div><div className="text-[11px] text-slate-500">{d}</div></div>
              ))}
            </div>
            {r.notes.spxMiss > 0 && <div className="text-xs text-amber-800 bg-amber-50 rounded-lg px-2 py-1">{fmt(r.notes.spxMiss)} đơn chưa có trạng thái trong file SPX / VTP — tạm tính đang giao</div>}
          </div>
        </div>
      </section>

      <section className={section}>
        <SectionHead n={2} title="Đơn website theo tuyến giao" />
        <div className="min-w-0 overflow-x-auto">
          <table className="w-full text-[13px] border-collapse">
            <thead><tr>{['Tuyến', 'Đơn', 'Tiến độ', 'Đã giao', 'Đang', 'Thất bại', 'Tỉ lệ'].map((h, i) => <th key={h} className={`${th} ${i && i !== 2 ? 'text-right' : 'text-left'}`}>{h}</th>)}</tr></thead>
            <tbody>
              {r.tuyen.map(t => (
                <tr key={t.tuyen}>
                  <td className={`${td} font-bold whitespace-nowrap`} title={t.khac ? t.khac.join(', ') : undefined}>{t.tuyen}</td>
                  <td className={`${td} text-right tabular-nums`}>{fmt(t.tong)}</td>
                  <td className={`${td} w-[32%] min-w-[140px]`}><Stack n={t.tong} da={t.da} dang={t.dang + t.chua} tb={t.tb} /></td>
                  <td className={`${td} text-right tabular-nums font-bold text-emerald-600`}>{fmt(t.da)}</td>
                  <td className={`${td} text-right tabular-nums font-bold text-orange-500`}>{fmt(t.dang + t.chua)}</td>
                  <td className={`${td} text-right tabular-nums font-bold text-red-500`}>{fmt(t.tb)}</td>
                  <td className={`${td} text-right whitespace-nowrap`}><span className={`inline-block rounded-full px-2 py-0.5 text-xs font-extrabold ${rateCls(t.tiLe)}`}>{pct(t.tiLe)}{t.tuyen === r.best ? ' ★' : ''}</span></td>
                </tr>
              ))}
              <tr className="bg-slate-50 font-extrabold"><td className={td}>Tổng cộng</td><td className={`${td} text-right tabular-nums`}>{fmt(w.tong)}</td>
                <td className={td}><Stack n={w.tong} da={w.da} dang={dang} tb={w.tb} /></td>
                {[w.da, dang, w.tb].map((v, i) => <td key={i} className={`${td} text-right tabular-nums`}>{fmt(v)}</td>)}
                <td className={`${td} text-right tabular-nums`}>{pct(w.tiLe)}</td></tr>
            </tbody>
          </table>
          <div className="text-[11px] italic text-slate-400 mt-1.5">{r.best ? `★ ${r.best} tốt nhất ${pct(tiLeOf(r.best))}${r.worst && r.worst !== r.best ? ` · ${r.worst} thấp nhất ${pct(tiLeOf(r.worst))}` : ''} — ` : ''}màu tỉ lệ: xanh ≥ 80%, vàng 60–80%, đỏ dưới 60%</div>
        </div>
        {r.byDay.length > 0 && <div className="w-full max-w-2xl"><DayChart byDay={r.byDay} lastDay={r.lastDay} series={[{ key: 'web', label: 'WEBSITE', color: COLOR.web }, { key: 'da', label: 'ĐÃ GIAO', color: COLOR.da }]} /></div>}
      </section>

      <section className={section}>
        <SectionHead n={3} title="Các vấn đề phát sinh — website" />
        <VanDe vanDe={r.vanDe} nvkd={nvkd} onNvkd={onNvkd} edits={edits} onEdit={onEdit} />
      </section>
    </div>
  )
}
