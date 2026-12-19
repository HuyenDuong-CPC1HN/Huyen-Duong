import { useState } from 'react'
import * as XLSX from 'xlsx'
import { KH_CHUA_GIAO, VAN_DE_SHOW, fold } from '../utils/baoCaoTuanHcm'
import { KHU_VUC_HCM } from '../utils/hcmQuanCu'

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
  'Lấy hàng không thành công': 'bg-orange-100 text-orange-900',
}
const SRC = { tt: ['bg-blue-100 text-blue-700', 'Trực tiếp'], chanh: ['bg-slate-200 text-slate-700', 'Chành xe'], vtp: ['bg-red-100 text-red-700', 'VTP'], spx: ['bg-orange-100 text-orange-700', 'SPX'] }
const tinhText = list => (list.length === 1 ? list[0] : `${list.length} tỉnh`)
const td = 'px-2 py-2 border-b border-slate-100'
const th = 'px-2 py-2 text-[11px] uppercase tracking-wide text-slate-400 font-semibold border-b border-slate-200 whitespace-nowrap'

function SectionHead({ n, title }) {
  return <h2 className="m-0 flex items-center gap-2.5 text-[15px] font-extrabold uppercase tracking-wide text-slate-800"><span className="w-6 h-6 rounded-full bg-[#111827] text-white text-xs flex items-center justify-center">{n}</span>{title}</h2>
}

// Nút Refresh cờ ship COD ở đầu mục Các vấn đề phát sinh (chỉ trên app, không vào ảnh xuất)
function CodRefresh({ onRefresh, busy, at }) {
  if (!onRefresh) return null
  return <span className="ml-auto flex items-center gap-2" data-noexport="1">{at && !busy && <span className="text-xs text-emerald-700">✓ Đã cập nhật lúc {at}</span>}<button type="button" onClick={onRefresh} disabled={busy} className="sheet-tab-action" title="Lấy lại đơn cắm cờ mới nhất ở mục Theo dõi ship COD — không cần tải lại trang">{busy ? '↻ Đang cập nhật…' : '↻ Refresh cờ ship COD'}</button></span>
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
        {kpis.map(([l, v, s, c, hint, alt]) => (
          <div key={l} className="px-4 py-3 bg-white/5 border-r border-white/10 last:border-r-0">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">{l}</div>
            <div className={`text-2xl font-extrabold tabular-nums ${c}`}>{v}</div>
            <div className="text-[11px] text-slate-400" {...(hint ? { 'data-noexport': '1' } : {})}>{s}</div>
            {hint && alt ? <div className="text-[11px] text-slate-400 rpt-only">{alt}</div> : null}
          </div>
        ))}
      </div>
    </header>
  )
}

// Thanh trạng thái cùng màu với chữ chú thích: xanh lá đã giao · cam đang · xám chưa giao · đỏ thất bại
const ST_BAR = [['da', '#059669', 'đã giao'], ['dang', '#f97316', 'đang'], ['chua', '#94a3b8', 'chưa giao'], ['tb', '#ef4444', 'thất bại']]
function StatusCard({ id, label, sub, g, missText }) {
  return (
    <div className="rounded-xl border border-slate-200 p-3.5 flex flex-col gap-1.5 min-w-0" data-testid={id}>
      <div className="flex items-center justify-between gap-2"><b className="text-sm">{label}</b><span className="text-[11px] text-slate-400 truncate">{g.tong ? sub : ''}</span></div>
      <div className="text-[32px] font-extrabold leading-none tabular-nums">{fmt(g.tong)}</div>
      <div className="text-xs"><span className="text-emerald-600">{fmt(g.da)} đã giao</span> · <span className="text-orange-500">{fmt(g.dang)} đang</span>{g.chua ? <> · <span className="text-slate-500">{fmt(g.chua)} chưa giao</span></> : null} · <span className="text-red-500">{fmt(g.tb)} thất bại</span></div>
      <div className="h-2 rounded-full bg-slate-100 overflow-hidden flex" data-testid={`${id}-bar`}>
        {ST_BAR.map(([k, c, t]) => (g.tong && g[k] ? <div key={k} className="h-full" title={`${fmt(g[k])} ${t}`} style={{ width: `${(g[k] / g.tong) * 100}%`, background: c }} /> : null))}
      </div>
      <b className="text-sm">Tỉ lệ: {pct(g.tong ? g.da / g.tong : 0)}</b>
      {g.miss > 0 && <div className="text-[11.5px] text-amber-800 bg-amber-50 rounded-md px-2 py-0.5">{fmt(g.miss)} {missText}</div>}
    </div>
  )
}

// Chành xe: không theo dõi trạng thái giao. Có số đếm theo Bảng check (dem: dòng chành của Đơn C tạo kiện trong tuần) thì
// tổng = số đó; tồn chưa gửi chành cuối tuần (nhập tay) ghi riêng, KHÔNG cộng vào tổng để tuần sau không bị đếm trùng
// (ghi chú đơn chưa cộng chỉ hiện trên app, không đưa vào ảnh báo cáo: data-noexport).
// Không có Bảng check thì đếm theo Danh sách giao hàng: đã gửi chành + chưa gửi chành.
function ChanhCard({ g, dem = null }) {
  const gui = dem ? dem.chanh : g.gui ?? g.da ?? 0
  const tong = dem ? dem.chanh : g.tong
  const chuaGui = dem ? dem.chuaGui : tong - gui
  return (
    <div className="rounded-xl border border-slate-200 p-3.5 flex flex-col gap-1.5 min-w-0" data-testid="card-chanh">
      <div className="flex items-center justify-between gap-2"><b className="text-sm">{g.label}</b><span className="text-[11px] text-slate-400 truncate">{g.tong ? groupSub(g) : ''}</span></div>
      <div className="text-[32px] font-extrabold leading-none tabular-nums">{fmt(tong)}</div>
      {dem ? (
        <div className="rounded-lg bg-amber-50 px-2.5 py-1.5 mt-1" data-noexport="1"><div className="text-[11px] text-amber-700">Tồn chưa gửi chành cuối tuần (nhập tay) · không cộng vào tổng</div><div className="text-lg font-extrabold tabular-nums text-amber-700">{fmt(chuaGui)}</div></div>
      ) : (
        <div className="grid grid-cols-2 gap-2 mt-1">
          <div className="rounded-lg bg-slate-100 px-2.5 py-1.5"><div className="text-[11px] text-slate-500">Đã gửi chành</div><div className="text-lg font-extrabold tabular-nums text-slate-700">{fmt(gui)}</div></div>
          <div className="rounded-lg bg-amber-50 px-2.5 py-1.5"><div className="text-[11px] text-amber-700">Chưa gửi chành</div><div className="text-lg font-extrabold tabular-nums text-amber-700">{fmt(chuaGui)}</div></div>
        </div>
      )}
      <div className="text-[11px] text-slate-400" data-noexport="1">{dem ? 'Đếm theo Bảng check kiện hàng như bản cũ · ' : ''}Không theo dõi trạng thái giao · không tính vào tỉ lệ</div>
    </div>
  )
}

function chuaGiaoText(dem) {
  const part = (k, label) => {
    const d = dem[k]
    if (!d.chuaGiao) return ''
    const items = d.kh ? KH_CHUA_GIAO[k].filter(([t]) => d.kh[t]).map(([t, , short]) => `${fmt(d.kh[t])} ${short}`) : [fmt(d.chuaGiao)]
    return `${label}: ${items.join(' + ')}`
  }
  return [part('c', 'Đơn C'), part('dtp', 'Đơn DTP')].filter(Boolean).join(' · ')
}

function groupSub(g) {
  if (g.key === 'oto' || g.key === 'xemay') return `${g.ten} NV · ${tinhText(g.tinh)}`
  if (g.key === 'chanh') return `${g.chanh} chành · ${tinhText(g.tinh)}`
  if (g.key === 'spx' && g.tong && g.web === g.tong) return 'đơn website'
  return tinhText(g.tinh)
}

// rate = { num, den, label }: thêm hàng tỉ lệ num/den dưới mỗi ngày. Ngày cuối (chưa chốt, đơn còn đang giao) và
// ngày không có đơn ghi "—" thay vì 0% để khỏi hiểu nhầm.
// fadeKeys: ngày cuối chỉ làm mờ các cột có key này (vd Đối tác chưa chốt, giao trực tiếp đã xong); không truyền thì mờ cả ngày.
export function DayChart({ byDay, lastDay, series, rate, fadeKeys }) {
  const max = Math.max(1, ...byDay.flatMap(d => series.map(s => d[s.key])))
  const bw = 14
  const W = series.length * (bw + 2) + 14
  const H = 115
  const fade = (s, last) => last && Boolean(fadeKeys?.includes(s.key))
  const rateOf = d => (d.ngay === lastDay || !d[rate.den] ? null : d[rate.num] / d[rate.den])
  return (
    <div className="flex flex-col gap-2 min-w-0">
      <div className="flex flex-wrap items-center gap-3 text-xs font-extrabold text-slate-800">ĐƠN THEO NGÀY
        {series.map(s => <span key={s.key} className="flex items-center gap-1 text-[11px]" style={{ color: s.color }}><i className="w-2.5 h-2.5 rounded-sm inline-block" style={{ background: s.color }} />{s.label}</span>)}
        {rate && <span className="text-[11px] font-bold text-slate-500">{rate.label}</span>}
      </div>
      <svg viewBox={`0 0 ${Math.max(1, byDay.length) * W} ${H + (rate ? 48 : 34)}`} className="w-full" style={{ maxHeight: 240 }} role="img" aria-label="Đơn theo ngày">
        {byDay.map((d, i) => {
          const x = i * W
          const last = d.ngay === lastDay
          return (
            <g key={d.ngay} opacity={last && !fadeKeys ? 0.5 : 1}>
              <text x={x + W / 2} y={10} textAnchor="middle" fontSize="8.5" fontWeight="700">{series.map((s, j) => <tspan key={s.key} fill={s.color} fillOpacity={fade(s, last) ? 0.5 : 1} dx={j ? 3 : 0}>{d[s.key]}</tspan>)}</text>
              {series.map((s, j) => { const h = (d[s.key] / max) * H; return <rect key={s.key} x={x + 7 + j * (bw + 2)} y={16 + H - h} width={bw} height={h} rx="2" fill={s.color} opacity={fade(s, last) ? 0.5 : 1} /> })}
              <line x1={x + 3} x2={x + W - 3} y1={16 + H} y2={16 + H} stroke="#e5e7eb" />
              <text x={x + W / 2} y={H + 30} textAnchor="middle" fontSize="9" fill="#6b7280">{dm(d.ngay)}{last ? ' ○' : ''}</text>
              {rate && <text x={x + W / 2} y={H + 44} textAnchor="middle" fontSize="9" fontWeight="800" fill="#334155" data-testid="day-rate">{pct(rateOf(d))}</text>}
            </g>
          )
        })}
      </svg>
    </div>
  )
}

// Mục "Các vấn đề phát sinh": mỗi đơn thất bại 1 dòng, nút ✎ Sửa để sửa khách hàng, vấn đề, nhóm, giao bởi, NV kinh doanh, tỉnh, trạng thái.
// Phần sửa lưu theo mã kiện (edits), "↺ Gốc" trả về đúng dữ liệu file. Nút Sửa không đưa vào ảnh báo cáo (data-noexport).
function EditRow({ x, nvkd, onSave, onCancel, onReset, showMaDon = false }) {
  const [f, setF] = useState({ kh: x.kh, vanDe: x.vanDe, nhom: x.nhom, nv: nvkd || '', tinh: x.tinh, tt: x.tt, by: x.by || '' })
  const set = k => e => setF(v => ({ ...v, [k]: e.target.value }))
  const inp = 'w-full min-w-[90px] text-[13.5px] border border-blue-300 rounded-md px-1.5 py-0.5 bg-white'
  return (
    <tr className="align-top bg-blue-50/60">
      <td className={`${td} text-slate-500 whitespace-nowrap`}>{dm(x.ngay)}</td>
      <td className={td}><input value={f.kh} onChange={set('kh')} aria-label="Sửa khách hàng" className={inp} /><div className="text-[11px] text-slate-400">{x.mvd ? `Mã vận đơn ${x.mvd}` : `Mã kiện ${x.kien}`}{x.n > 1 ? ` · ${x.n} đơn` : ''}</div></td>
      {showMaDon && <td className={`${td} text-[12.5px] break-all`}>{x.maDon || <span className="text-slate-300">—</span>}</td>}
      <td className={td}><input value={f.vanDe} onChange={set('vanDe')} aria-label="Sửa vấn đề" className={inp} />
        <select value={f.nhom} onChange={set('nhom')} aria-label="Nhóm vấn đề" className={`${inp} mt-1`}>{VAN_DE_SHOW.map(n => <option key={n} value={n}>{n}</option>)}</select></td>
      <td className={td}><SrcChip x={{ ...x, by: '' }} /><input value={f.by} onChange={set('by')} aria-label="Sửa giao bởi" className={`${inp} mt-1`} placeholder="vd: Xe máy · Tên người giao" /></td>
      <td className={td}><input value={f.nv} onChange={set('nv')} aria-label="Sửa NV kinh doanh" className={`${inp} border-dashed border-amber-400 bg-amber-50`} /></td>
      <td className={td}><input value={f.tinh} onChange={set('tinh')} aria-label="Sửa tỉnh" className={inp} /></td>
      <td className={td}><input value={f.tt} onChange={set('tt')} aria-label="Sửa trạng thái" className={inp} /></td>
      <td className={td} data-noexport="1"><div className="flex flex-wrap gap-1">
        <button type="button" className={`${btnV} border-blue-600 bg-blue-600 text-white hover:bg-blue-700`} onClick={() => onSave(f)}>Lưu</button>
        <button type="button" className={btnV} onClick={onCancel}>Huỷ</button>
        <button type="button" className={btnV} title="Trả về đúng dữ liệu từ file" onClick={onReset}>↺ Gốc</button>
      </div></td>
    </tr>
  )
}

function SrcChip({ x }) {
  const s = SRC[x.src] || SRC.tt
  const raw = String(x.by || '')
  const by = x.src === 'vtp' ? raw.replace('ViettelPost · ', '') : fold(raw) === fold(s[1]) ? '' : raw // SPX ghi "SPX" thì không lặp lại
  return <><span className={`text-[12px] font-bold rounded-md px-1.5 py-px whitespace-nowrap ${s[0]}`}>{s[1]}</span>{by ? <span className="text-[13px] text-slate-500"> {by}</span> : null}</>
}

// Độ rộng cột cố định để các nhóm vấn đề thẳng hàng với nhau
// Trạng thái "… thành công" / "Hoàn thành" (vd giao lại thành công): ô xanh, không tính vào Thất bại.
// Không tính trạng thái hoàn hàng của hãng như "Phát hoàn thành công", "Duyệt hoàn".
const daThanhCong = tt => { const t = fold(tt); return (t.includes('thanh cong') || t.includes('hoan thanh')) && !/\b(phat|tra|chuyen|duyet) hoan\b/.test(t) }
// Màu nhãn Trạng thái theo bảng màu app Viettel Post (nền đậm, chữ trắng)
const TT_MAU = [
  [/(duyet|phat|tra|chuyen|dang|da) hoan\b|tra hang|\bhoan hang\b/, '#5157d6'], // Đã duyệt hoàn / trả hàng — xanh tím
  [/den bu/, '#7b2d26'], // Xử lý đền bù — nâu
  [/cho xu ly|that bai|khong thanh cong|khong gap|tu choi/, '#f04a23'], // Chờ xử lý / thất bại / lấy hàng không thành công — đỏ cam
  [/thanh cong|hoan thanh/, '#0a9a4d'], // Giao thành công — xanh lá
  [/phat tiep/, '#8aa75a'], // Phát tiếp — xanh rêu
  [/cho phat lai|cho giao lai|hen/, '#df5f92'], // Chờ phát lại — hồng
  [/dang giao|dang phat/, '#f47a35'], // Đang giao hàng — cam
  [/van chuyen|buu cuc|nhap kho|xuat kho/, '#f2a52b'], // Đang vận chuyển — vàng cam
  [/lay hang/, '#c4b42a'], // Đã lấy hàng — vàng rêu
]
const ttMau = tt => { const t = fold(tt); return (TT_MAU.find(([re]) => re.test(t)) || [null, '#64748b'])[1] }
// Thứ tự nhóm màu khi sắp xếp, theo thanh trạng thái app Viettel Post: Đã lấy hàng → Đang vận chuyển → Đang giao → Chờ phát lại
// → Chờ xử lý → Giao thành công → Đã duyệt hoàn → Phát tiếp → Đền bù → khác
const TT_THU_TU = ['#c4b42a', '#f2a52b', '#f47a35', '#df5f92', '#f04a23', '#0a9a4d', '#5157d6', '#8aa75a', '#7b2d26', '#64748b']
const ttThuTu = tt => TT_THU_TU.indexOf(ttMau(tt))
const VD_COLS = ['6%', '20%', '17%', '13%', '10%', '9%', '13%', '12%']
// có cột Mã đơn (báo cáo Đơn truyền thống: Mã đơn hàng của vận đơn VTP)
const VD_COLS_MD = ['6%', '16%', '11%', '15%', '11%', '9%', '8%', '13%', '11%']
// Dòng thấp, chữ to: đệm dọc nhỏ, nút Sửa / Xoá nằm ngang cùng 1 dòng
const tdV = 'px-2 py-1.5 border-b border-slate-100'
const btnV = 'inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[12px] font-semibold whitespace-nowrap hover:bg-slate-50'

function VanDe({ vanDe, nvkd, onNvkd, edits = {}, onEdit, showMaDon = false }) {
  const cols = showMaDon ? VD_COLS_MD : VD_COLS
  const [editing, setEditing] = useState('')
  const items = vanDe.flatMap(v => [...v.rows.map(x => ({ ...x, web: false })), ...v.web.map(x => ({ ...x, web: true, kh: x.nn || x.kh }))].map(x => {
    const base = { ...x, nhom: v.nhom, tt: x.src === 'tt' || x.src === 'chanh' ? 'Thất bại' : x.ttGoc || 'Thất bại' }
    return edits[x.kien] ? { ...base, ...edits[x.kien] } : base
  })).filter(x => !x.codAn)
  // đơn ship COD chưa gắn cờ ở mục Theo dõi ship COD: không hiện ở đây (gắn cờ ở mục đó)
  const codAnList = vanDe.flatMap(v => [...v.rows, ...v.web].filter(x => x.codAn))
  const codAn = codAnList.length
  const [openAn, setOpenAn] = useState(false)
  // Dòng anh/chị bấm Xoá: ẩn khỏi báo cáo (lưu theo mã kiện, hiện lại được); số liệu tổng phía trên không đổi
  const hidden = items.filter(x => x.an)
  const shown = items.filter(x => !x.an)
  const groups = VAN_DE_SHOW.map(nhom => ({ nhom, list: shown.filter(x => x.nhom === nhom).sort((a, b) => ttThuTu(a.tt) - ttThuTu(b.tt) || (a.ngay || '').localeCompare(b.ngay || '') || a.kh.localeCompare(b.kh, 'vi')) })).filter(g => g.list.length)
  const restore = () => {
    for (const x of hidden) {
      const rest = { ...(edits[x.kien] || {}) }
      delete rest.an
      onEdit(x.kien, Object.keys(rest).length ? rest : null)
    }
  }
  const removeRow = x => { if (window.confirm(`Xoá dòng ${x.kh} khỏi mục Vấn đề phát sinh? (Hiện lại được ở cuối mục)`)) onEdit(x.kien, { ...(edits[x.kien] || {}), an: true }) }
  const restoreBar = (hidden.length > 0 && onEdit) || codAn > 0 ? (
    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500" data-noexport="1">
      {hidden.length > 0 && onEdit && <>Đã xoá {fmt(hidden.length)} dòng khỏi mục này.
        <button type="button" className="sheet-tab-action" onClick={restore}>↺ Hiện lại</button></>}
      {codAn > 0 && <span data-testid="cod-an">{fmt(codAn)} đơn ship COD chưa gắn cờ ở mục Theo dõi ship COD — không tính vào mục này.
        <button type="button" className="ml-1 text-[#1d6fd1] hover:underline" onClick={() => setOpenAn(v => !v)}>{openAn ? 'Ẩn danh sách' : 'Xem danh sách'}</button></span>}
      {codAn > 0 && openAn && <div className="w-full flex flex-col gap-0.5" data-testid="cod-an-list">{codAnList.map(x => (
        <div key={x.kien}>{x.mvd} · {x.nn || x.kh} · trạng thái hãng: {x.codSt || x.ttGoc || '—'}</div>
      ))}</div>}
    </div>
  ) : null
  if (!groups.length) return <><div className="text-sm text-slate-500">{codAn > 0 ? 'Chưa có đơn nào được gắn cờ ở mục Theo dõi ship COD.' : 'Tuần này không có đơn giao thất bại.'}</div>{restoreBar}</>
  return <>{groups.map(g => (
    <div key={g.nhom} className="flex flex-col min-w-0">
      <div className={`flex items-center justify-between rounded-lg px-3 py-2 ${VD_CLS[g.nhom] || 'bg-slate-100 text-slate-800'}`}>
        <b className="text-sm">{g.nhom} — {fmt(g.list.filter(x => !daThanhCong(x.tt)).length)} thất bại{g.list.some(x => daThanhCong(x.tt)) ? ` · ${fmt(g.list.filter(x => daThanhCong(x.tt)).length)} giao lại thành công` : ''}</b><span className="text-xs">{new Set(g.list.filter(x => !x.web).map(x => x.kh)).size} KH · {g.list.filter(x => x.web).length} website</span>
      </div>
      <div className="overflow-x-auto"><table className={`w-full ${showMaDon ? 'min-w-[1000px]' : 'min-w-[900px]'} table-fixed text-[14px] leading-snug border-collapse`}>
        <colgroup>{cols.map((w, i) => <col key={i} style={{ width: w }} {...(i === cols.length - 1 ? { 'data-noexport': '1' } : {})} />)}</colgroup>
        <thead><tr>{['Ngày', 'Khách hàng', ...(showMaDon ? ['Mã đơn'] : []), 'Vấn đề', 'Giao bởi', 'NV kinh doanh', 'Tỉnh', 'Trạng thái'].map(h => <th key={h} className={`${th} text-left py-1.5`}>{h}</th>)}<th className={th} data-noexport="1" /></tr></thead>
        <tbody>
          {g.list.map(x => (editing === x.kien ? (
            <EditRow key={x.kien} x={x} showMaDon={showMaDon} nvkd={nvkd[x.kien]} onCancel={() => setEditing('')}
              onReset={() => { onEdit(x.kien, null); setEditing('') }}
              onSave={f => { const { nv, ...rest } = f; onEdit(x.kien, rest); if (nv !== (nvkd[x.kien] || '')) onNvkd(x.kien, nv); setEditing('') }} />
          ) : (
            <tr key={x.kien} className="align-top">
              <td className={`${tdV} text-slate-500 whitespace-nowrap`}>{dm(x.ngay)}</td>
              <td className={tdV}><b>{x.kh}</b><div className="text-[12px] text-slate-400">{x.mvd ? `Mã vận đơn ${x.mvd}` : `Mã kiện ${x.kien}`}{x.n > 1 ? ` · ${x.n} đơn` : ''}</div></td>
              {showMaDon && <td className={`${tdV} text-[13px] text-slate-600 break-all`}>{x.maDon || <span className="text-slate-300">—</span>}</td>}
              <td className={`${tdV} text-slate-600`}>{x.vanDe}</td>
              <td className={tdV}><SrcChip x={x} /></td>
              <td className={tdV}>{nvkd[x.kien] || <span className="text-slate-300">—</span>}</td>
              <td className={`${tdV} font-bold`}>{x.tinh}</td>
              <td className={tdV}><span className="inline-block rounded-[10px] text-[11.5px] font-bold px-2 py-0.5 leading-snug text-white" style={{ background: ttMau(x.tt) }}>{x.tt}</span></td>
              <td className={tdV} data-noexport="1">{onEdit && <div className="flex gap-1">
                <button type="button" className={btnV} aria-label={`Sửa ${x.kh}`} onClick={() => setEditing(x.kien)}>✎ Sửa</button>
                <button type="button" className={`${btnV} text-red-600`} aria-label={`Xoá ${x.kh}`} onClick={() => removeRow(x)}>🗑 Xoá</button>
              </div>}</td>
            </tr>
          )))}
        </tbody>
      </table></div>
    </div>
  ))}{restoreBar}</>
}

const shell = 'flex flex-col gap-3 bg-[#eef1f5] p-3 rounded-2xl text-slate-900'
const font = { fontFamily: 'Inter, system-ui, sans-serif' }
const section = 'rounded-2xl bg-white p-4 flex flex-col gap-3'
const grpLabel = 'text-[11px] font-extrabold tracking-widest uppercase text-slate-500'

// ===== Luồng Đơn truyền thống =====
// Tuyến giao trực tiếp: quận / huyện TP.HCM trước sáp nhập (TP Thủ Đức 1 tuyến, Bình Dương cũ 1 tuyến), chỉ đơn Ô tô / Xe máy.
// Thanh xếp chồng ô tô (xanh dương) / xe máy (xanh lá) so với tuyến nhiều đơn nhất; Tỉnh khác / Chưa rõ quận để xám cuối bảng.
const ST_TEXT = { da: 'Đã giao', dang: 'Đang giao', chua: 'Chưa giao', tb: 'Thất bại' }
const ganLabel = v => (v === 'chanh' ? 'Chành xe' : v || '—')
function TuyenTT({ r, g, onGan }) {
  const rows = r.tuyen || []
  const [openDs, setOpenDs] = useState(false)
  const khac = rows.find(t => t.ds?.length)
  const xuatDs = () => {
    const ws = XLSX.utils.json_to_sheet(khac.ds.map(x => ({ 'Mã kiện': x.kien, 'Số đơn': x.n, 'Ngày giao': x.ngay ? x.ngay.split('-').reverse().join('/') : '', 'Khách hàng': x.kh, 'Giao bởi': x.by, 'Trạng thái': ST_TEXT[x.st] || x.st, 'Phân loại': x.loai, 'Tỉnh/Thành phố': x.tinh, 'Xã/Phường': x.px, 'Địa điểm nhận hàng': x.dc, 'Tính vào tuyến': ganLabel(x.gan) })))
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Don_tuyen_Khac'); XLSX.writeFile(wb, 'Don_tuyen_Khac.xlsx')
  }
  const max = Math.max(1, ...rows.map(t => t.tong))
  const tong = ['tong', 'oto', 'xemay', 'da', 'dang', 'tb'].reduce((o, f) => ({ ...o, [f]: rows.reduce((n, t) => n + (t[f] || 0), 0) }), {})
  const tdN = `${td} text-right tabular-nums whitespace-nowrap`
  const nz = v => (v ? fmt(v) : <span className="text-slate-300">—</span>)
  return (
    <div className="min-w-0 flex flex-col gap-1.5" data-testid="tuyen-tt">
      <div className="flex flex-wrap gap-3 text-[11.5px] text-slate-500">
        <span className="inline-flex items-center gap-1.5"><i className="w-2.5 h-2.5 rounded-sm inline-block" style={{ background: COLOR.oto }} />Ô tô</span>
        <span className="inline-flex items-center gap-1.5"><i className="w-2.5 h-2.5 rounded-sm inline-block" style={{ background: COLOR.xemay }} />Xe máy</span>
        <span data-noexport="1">Quận / huyện TP.HCM trước sáp nhập · không tính chành xe, đối tác</span>
      </div>
      {r.notes?.taiLaiDsgh && <div className="text-[11.5px] text-amber-800 bg-amber-50 rounded-md px-2 py-1" data-noexport="1">Danh sách giao hàng đang lưu chưa có cột Xã/Phường — tải lại file để chia tuyến theo quận.</div>}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-[13px] border-collapse">
          <thead><tr>{['Tuyến', 'Số đơn', '', 'Ô tô', 'Xe máy', 'Đã giao', 'Đang giao', 'Thất bại', 'Tỉ lệ'].map((h, i) => <th key={i} className={`${th} ${i ? 'text-right' : 'text-left'}`}>{h}</th>)}</tr></thead>
          <tbody>
            {rows.map(t => {
              const best = r.best && t.tuyen === r.best.tuyen
              const worst = r.worst && t.tuyen === r.worst.tuyen
              return (
                <tr key={t.tuyen} className={t.ngoai ? 'bg-slate-50 text-slate-500' : ''}>
                  <td className={`${td} font-bold whitespace-nowrap`} title={t.khac ? t.khac.join(', ') : undefined}>{t.ds?.length ? <button type="button" onClick={() => setOpenDs(v => !v)} aria-expanded={openDs} className="font-bold underline decoration-dotted">{t.tuyen}</button> : t.tuyen}{t.khac?.length ? <div className="text-[11px] font-normal text-slate-400 whitespace-normal">{t.khac.join(', ')}{t.ds?.length ? <span data-noexport="1"> · bấm để xem từng đơn</span> : null}</div> : null}</td>
                  <td className={`${tdN} font-extrabold`}>{fmt(t.tong)}</td>
                  <td className={`${td} w-[26%]`}><div className="flex h-2.5 rounded-full overflow-hidden bg-slate-100">
                    <i className="block h-full" style={{ width: `${(t.oto / max) * 100}%`, background: COLOR.oto, opacity: t.ngoai ? 0.45 : 1 }} />
                    <i className="block h-full" style={{ width: `${(t.xemay / max) * 100}%`, background: COLOR.xemay, opacity: t.ngoai ? 0.45 : 1 }} />
                  </div></td>
                  <td className={tdN}>{nz(t.oto)}</td>
                  <td className={tdN}>{nz(t.xemay)}</td>
                  <td className={`${tdN} font-bold text-emerald-600`}>{fmt(t.da)}</td>
                  <td className={`${tdN} font-bold text-orange-500`}>{fmt(t.dang)}</td>
                  <td className={`${tdN} font-bold text-red-500`}>{fmt(t.tb)}</td>
                  <td className={tdN}><span className={`inline-block rounded-full px-2 py-0.5 text-xs font-extrabold ${best ? 'bg-emerald-100 text-emerald-700' : worst ? 'bg-red-100 text-red-600' : 'bg-amber-100 text-amber-700'}`}>{pct(t.tiLe)}{best ? ' ★' : worst ? ' ↓' : ''}</span></td>
                </tr>
              )
            })}
            <tr className="bg-slate-900 text-white font-extrabold">
              <td className={`${td} border-0`}>Tổng giao trực tiếp</td><td className={`${tdN} border-0`}>{fmt(tong.tong)}</td><td className={`${td} border-0`} />
              <td className={`${tdN} border-0`}>{fmt(tong.oto)}</td><td className={`${tdN} border-0`}>{fmt(tong.xemay)}</td><td className={`${tdN} border-0`}>{fmt(tong.da)}</td>
              <td className={`${tdN} border-0`}>{fmt(tong.dang)}</td><td className={`${tdN} border-0`}>{fmt(tong.tb)}</td><td className={`${tdN} border-0`}>{pct(tong.tong ? tong.da / tong.tong : 0)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      {openDs && khac && (
        <div className="rounded-lg border border-slate-200 p-2 flex flex-col gap-1.5 text-xs" data-noexport="1" data-testid="ds-khac">
          <div className="flex flex-wrap items-center gap-2"><b>Đơn ở dòng "Khác" — {fmt(khac.ds.length)} kiện</b><span className="text-slate-500">Danh sách giao hàng không ghi rõ phường / quận. Chọn ở cột "Tính vào tuyến" để tính đơn vào 1 tuyến giao trực tiếp hoặc Chành xe; đơn đã gán vẫn nằm trong danh sách để sửa lại. Chỉ hiện trên app, không vào ảnh báo cáo.</span>
            <button type="button" className="sheet-tab-action ml-auto" onClick={xuatDs}>Tải Excel</button></div>
          <div className="overflow-x-auto max-h-80 overflow-y-auto"><table className="w-full border-collapse">
            <thead className="sticky top-0 bg-white"><tr className="text-left text-slate-500">{['Mã kiện', 'Ngày giao', 'Khách hàng', 'Giao bởi', 'Trạng thái', 'Phân loại', 'Tỉnh', 'Xã/Phường', 'Địa điểm nhận hàng', 'Tính vào tuyến'].map(h => <th key={h} className="px-2 py-1 font-semibold whitespace-nowrap">{h}</th>)}</tr></thead>
            <tbody>{khac.ds.map(x => <tr key={x.kien} className="border-t border-slate-100 align-top"><td className="px-2 py-1 font-mono">{x.kien}{x.n > 1 ? ` · ${x.n} đơn` : ''}</td><td className="px-2 py-1">{x.ngay ? x.ngay.slice(8, 10) + '/' + x.ngay.slice(5, 7) : ''}</td><td className="px-2 py-1">{x.kh}</td><td className="px-2 py-1 whitespace-nowrap">{x.by}</td><td className="px-2 py-1 whitespace-nowrap">{ST_TEXT[x.st] || x.st}</td><td className="px-2 py-1 whitespace-nowrap">{x.loai}</td><td className="px-2 py-1">{x.tinh || '—'}</td><td className="px-2 py-1">{x.px || '—'}</td><td className="px-2 py-1 min-w-56">{x.dc}</td><td className="px-2 py-1 whitespace-nowrap">{onGan
              ? <select value={x.gan || ''} onChange={e => onGan(x.kien, e.target.value)} aria-label={`Tính vào tuyến — ${x.kien}`} className="border border-slate-300 rounded px-1 py-0.5 bg-white max-w-52">
                <option value="">— Chưa gán (vẫn ở Khác) —</option>
                {KHU_VUC_HCM.map(k => <option key={k.ten} value={k.ten}>{k.ten}</option>)}
                <option value="chanh">Chành xe (không tính giao trực tiếp)</option>
              </select>
              : ganLabel(x.gan)}</td></tr>)}</tbody>
          </table></div>
        </div>
      )}
      {r.best && <div className="text-[11px] italic text-slate-400" data-noexport="1">★ {r.best.tuyen} tốt nhất {pct(r.best.tiLe)}{r.worst && r.worst.tuyen !== r.best.tuyen ? ` · ↓ ${r.worst.tuyen} thấp nhất ${pct(r.worst.tiLe)}` : ''}{r.lastDay ? ` — còn ${fmt((g.oto?.dang || 0) + (g.xemay?.dang || 0))} đơn đang giao trực tiếp` : ''}</div>}
    </div>
  )
}

export function ReportTT({ r, title, weekLabel, nvkd, onNvkd, edits, onEdit, onGan, onRefreshCod = null, codBusy = false, codAt = '' }) {
  const { all, groups } = r
  const g = Object.fromEntries(groups.map(x => [x.key, x]))
  const tt = ['tong', 'da', 'dang', 'chua', 'tb'].reduce((o, f) => ({ ...o, [f]: (g.oto?.[f] || 0) + (g.xemay?.[f] || 0) }), {}) // giao trực tiếp = ô tô + xe máy
  const doiTac = ['vtpC', 'vtpD', ...(g.spx?.tong ? ['spx'] : [])]
  const kc = r.notes?.kenh
  // Thất bại (giao trực tiếp) đếm theo đúng mục Các vấn đề phát sinh anh đã sửa: dòng đã Xoá hoặc sửa Trạng thái thành "… thành công" không tính; mỗi dòng tính đủ số đơn
  const tbRows = (r.vanDe || []).flatMap(v => v.rows || []).filter(x => x.src === 'tt' && !edits?.[x.kien]?.an && !daThanhCong(edits?.[x.kien]?.tt))
  const sumN = rows => rows.reduce((t, x) => t + (x.n || 1), 0)
  const byOf = x => String(edits?.[x.kien]?.by ?? x.by ?? '') // giao bởi: theo phần chị sửa nếu có
  const tb = { all: sumN(tbRows), oto: sumN(tbRows.filter(x => byOf(x).startsWith('Ô tô'))), xemay: sumN(tbRows.filter(x => byOf(x).startsWith('Xe máy'))) }
  return (
    <div className={shell} style={font}>
      <Header eyebrow={`${title} · Đơn truyền thống`} weekLabel={weekLabel} to={r.to} capNhat={r.capNhat} kpis={[
        // chỉ theo dõi tổng số Đơn C / Đơn DTP, còn lại báo cáo gộp
        // Số đơn theo cách bản cũ (dem) khi có Bảng check kiện hàng; tuần lưu từ bản trước chưa có dem thì giữ số cũ
        r.dem
          ? ['Tổng đơn', fmt(r.dem.total), `Đơn C ${fmt(r.dem.c.total)} · Đơn DTP ${fmt(r.dem.dtp.total)}`, 'text-white']
          : ['Tổng đơn', fmt(all.tong), r.notes?.noDtt ? 'chưa tách Đơn C / DTP (thiếu Bảng check kiện hàng)' : kc ? `Đơn C ${fmt(kc.c)} · Đơn DTP ${fmt(kc.dtp)}` : 'kiện hàng', 'text-white'],
        // Đã giao / Thất bại / Thu hộ: chỉ đơn giao trực tiếp (ô tô + xe máy), không tính đối tác, chành
        ['Đã giao trực tiếp', fmt(tt.da), `tỉ lệ ${pct(tt.tong ? tt.da / tt.tong : null)} · ô tô ${fmt(g.oto.da)} · xe máy ${fmt(g.xemay.da)}`, 'text-emerald-400'],
        // Tồn chưa giao trực tiếp cuối tuần: số nhập tay theo loại khách hàng (Đơn C + Đơn DTP), không tính đơn đối tác, KHÔNG cộng vào Tổng đơn
        r.dem ? ['Tồn chưa giao trực tiếp', fmt(r.dem.c.chuaGiao + r.dem.dtp.chuaGiao), chuaGiaoText(r.dem) || 'nhập tồn chưa giao cuối tuần theo loại khách hàng', 'text-orange-400', !chuaGiaoText(r.dem)] : ['Đang giao trực tiếp', fmt(tt.dang + tt.chua), `ô tô ${fmt(g.oto.dang + g.oto.chua)} · xe máy ${fmt(g.xemay.dang + g.xemay.chua)}`, 'text-orange-400'],
        ['Thất bại', fmt(tb.all), `giao trực tiếp · ô tô ${fmt(tb.oto)} · xe máy ${fmt(tb.xemay)}`, 'text-red-400'],
        ['Thu hộ', ty(all.thuHo), 'giao trực tiếp đã thu', 'text-teal-300'],
      ]} />

      <section className={section}>
        <SectionHead n={1} title="Đơn theo nhóm giao hàng" />
        {r.dem && <DemTable dem={r.dem} taoNgoai={r.notes?.taoNgoaiTuan} />}
        <div className={grpLabel}>Giao hàng trực tiếp</div>
        <div className="grid gap-3 sm:grid-cols-3">{['oto', 'xemay'].map(k => <StatusCard key={k} id={`card-${k}`} label={g[k].label} sub={groupSub(g[k])} g={g[k]} />)}<ChanhCard g={g.chanh} dem={r.dem?.c || null} /></div>
        <div className={grpLabel}>Giao qua đối tác vận chuyển</div>
        <div className={`grid gap-3 ${doiTac.length === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>{doiTac.map(k => <StatusCard key={k} id={`card-${k}`} label={g[k].label} sub={groupSub(g[k])} g={g[k]} missText={`vận đơn chưa có trong file ${k === 'spx' ? 'cod_SPX' : 'VTP'} — tạm tính đang giao`} />)}</div>
      </section>

      <section className={section}>
        <SectionHead n={2} title="Đơn theo tuyến giao — giao trực tiếp" />
        <div className="flex flex-col gap-4">
          <TuyenTT r={r} g={g} onGan={onGan} />
          <div className="w-full max-w-2xl"><DayChart byDay={r.byDay} lastDay={r.lastDay} series={[{ key: 'oto', label: 'Ô TÔ', color: COLOR.oto }, { key: 'xemay', label: 'XE MÁY', color: COLOR.xemay }, { key: 'dt', label: 'ĐỐI TÁC', color: COLOR.dt }]}  fadeKeys={['dt']} /></div>
        </div>
        {['xemay', 'oto'].map(k => <NvDetail key={k} nvG={g[k]} nvRows={r.nv[k] || []} />)}
      </section>

      <section className={section}>
        <div className="flex flex-wrap items-center gap-2"><SectionHead n={3} title="Các vấn đề phát sinh" /><CodRefresh onRefresh={onRefreshCod} busy={codBusy} at={codAt} /></div>
        <VanDe vanDe={r.vanDe} nvkd={nvkd} onNvkd={onNvkd} edits={edits} onEdit={onEdit} showMaDon />
      </section>
    </div>
  )
}

// Số đơn chính thức theo cách bản cũ: đếm theo dòng Bảng check kiện hàng (tạo kiện trong tuần) + VTP; tồn chưa giao / chưa gửi chành ghi riêng. Các thẻ bên dưới (Ô tô, Xe máy,
// đối tác…) lấy từ Danh sách giao hàng / file VTP để phân tích trạng thái, nên có thể lệch với bảng này.
function DemTable({ dem, taoNgoai }) {
  // Hàng Đơn C nền đỏ, Đơn DTP nền xanh (cùng màu VTP Kho C / Kho DTP); hàng Tổng đơn cộng từng cột
  const rows = [
    { label: 'Đơn C', d: dem.c, row: 'bg-red-100', bar: 'bg-red-600', text: 'text-red-800', chanh: true, spx: false },
    { label: 'Đơn DTP', d: dem.dtp, row: 'bg-blue-100', bar: 'bg-blue-600', text: 'text-blue-800', chanh: false, spx: true },
  ]
  const sum = { tructiep: dem.c.tructiep + dem.dtp.tructiep, chanh: dem.c.chanh, viettel: dem.c.viettel + dem.dtp.viettel, spx: dem.dtp.spx }
  const thB = 'px-3 py-2 text-[11px] font-bold tracking-wide text-slate-500 uppercase'
  const th2 = `${thB} text-right`
  const cellB = 'px-3 py-2.5 tabular-nums text-[14px]'
  const cell = `${cellB} text-right`
  const dash = <span className="text-slate-300">—</span>
  return (
    <div className="flex flex-col gap-1.5" data-testid="dem-table">
      <div className="overflow-x-auto rounded-xl border border-slate-200">
        <table className="w-full min-w-[520px] border-collapse">
          <colgroup><col style={{ width: '22%' }} /><col /><col /><col /><col /><col style={{ width: '16%' }} /></colgroup>
          <thead className="bg-slate-50"><tr><th className={`${thB} text-left`}>Số đơn</th><th className={th2}>Giao trực tiếp</th><th className={th2}>Chành xe</th><th className={th2}>ViettelPost</th><th className={th2}>SPX</th><th className={th2}>Tổng</th></tr></thead>
          <tbody>
            {rows.map(({ label, d, row, bar, text, chanh, spx }) => (
              <tr key={label} className={`${row} border-t border-white`}>
                <td className={`${cellB} text-left`}><span className="flex items-center gap-2"><i className={`w-1.5 h-5 rounded-full ${bar}`} /><b className={text}>{label}</b></span></td>
                <td className={cell}>{fmt(d.tructiep)}</td>
                <td className={cell}>{chanh ? fmt(d.chanh) : dash}</td>
                <td className={cell}>{fmt(d.viettel)}</td>
                <td className={cell}>{spx ? fmt(d.spx) : dash}</td>
                <td className={`${cell} text-[16px] font-extrabold ${text}`}>{fmt(d.total)}</td>
              </tr>
            ))}
            <tr className="bg-slate-900 text-white font-extrabold">
              <td className={`${cellB} text-left`}>Tổng đơn</td>
              <td className={cell}>{fmt(sum.tructiep)}</td>
              <td className={cell}>{fmt(sum.chanh)}</td>
              <td className={cell}>{fmt(sum.viettel)}</td>
              <td className={cell}>{fmt(sum.spx)}</td>
              <td className={`${cell} text-[18px]`}>{fmt(dem.total)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      {dem.c.chuaGiao + dem.dtp.chuaGiao > 0 && <div className="px-1 text-[11.5px] text-slate-500" data-noexport="1">Tồn chưa giao trực tiếp cuối tuần (không cộng vào tổng): <b className="text-orange-500">{fmt(dem.c.chuaGiao + dem.dtp.chuaGiao)}</b> — {chuaGiaoText(dem)}</div>}
      {(taoNgoai > 0 || dem.notes?.chuaCoDsgh > 0) && <div className="px-1 text-[11.5px] text-slate-500" data-noexport="1" data-testid="note-hai-moc">Thẻ Ô tô / Xe máy tính theo <b>ngày giao</b> (Hạn chuyển trong tuần), bảng Số đơn tính theo <b>ngày tạo kiện</b> trong tuần nên 2 số có thể lệch:{taoNgoai > 0 ? <> <b>{fmt(taoNgoai)}</b> đơn tạo kiện ngoài tuần nhưng giao trong tuần (chỉ có ở thẻ)</> : null}{taoNgoai > 0 && dem.notes?.chuaCoDsgh > 0 ? ';' : null}{dem.notes?.chuaCoDsgh > 0 ? <> <b>{fmt(dem.notes.chuaCoDsgh)}</b> đơn tạo kiện trong tuần nhưng chưa có trong Danh sách giao hàng của tuần (chỉ có ở bảng)</> : null}.</div>}
      {dem.c.chuaGui > 0 && <div className="px-1 text-[11.5px] text-slate-500" data-noexport="1">Tồn chưa gửi chành cuối tuần (không cộng vào tổng): <b className="text-amber-600">{fmt(dem.c.chuaGui)}</b> đơn C</div>}
    </div>
  )
}

function NvDetail({ nvG, nvRows }) {
  return (
        <div className="flex flex-col gap-1.5 border-t border-slate-100 pt-3">
          <div className="text-xs font-extrabold uppercase text-slate-800">Chi tiết nhân viên — giao trực tiếp {nvG.label} ({fmt(nvG.tong)} đơn)</div>
          {nvRows.length ? (
            <div className="overflow-x-auto"><table className="w-full text-[13px] border-collapse">
              <thead><tr className="bg-slate-50">{['Nhân viên', 'Tổng', 'Đã giao', 'Đang giao', 'Thất bại', 'Tỉ lệ'].map((h, i) => <th key={h} className={`${th} ${i ? 'text-center' : 'text-left'}`}>{h}</th>)}</tr></thead>
              <tbody>{nvRows.map(x => (
                <tr key={x.ten} className={x.kho ? 'text-slate-500' : ''}>
                  <td className={`${td} whitespace-nowrap`}>{x.ten}</td><td className={`${td} text-center tabular-nums`}>{fmt(x.tong)}</td>
                  <td className={`${td} text-center tabular-nums text-emerald-600 font-bold`}>{fmt(x.da)}</td>
                  <td className={`${td} text-center tabular-nums text-orange-500 font-bold`}>{fmt(x.dang + x.chua)}</td>
                  <td className={`${td} text-center tabular-nums text-red-500 font-bold`}>{fmt(x.tb)}</td>
                  <td className={`${td} text-center`}>{x.tiLe == null ? <span className="text-slate-400">0 đơn</span> : <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-extrabold ${x.best ? 'bg-emerald-100 text-emerald-700' : x.worst ? 'bg-red-100 text-red-600' : 'bg-amber-100 text-amber-700'}`}>{pct(x.tiLe)}{x.best ? ' ★' : x.worst ? ' ↓' : ''}</span>}</td>
                </tr>
              ))}</tbody>
            </table></div>
          ) : <div className="text-xs text-slate-400">Chưa có đơn giao trực tiếp {nvG.label.toLowerCase()}.</div>}
        </div>
  )
}

// ===== Đơn đạt (đơn website SPX) =====
const ZONE_ROWS = [['noiTinh', 'Nội tỉnh (HCM)', 48], ['noiMien', 'Nội miền', 72], ['lienMien', 'Liên miền', 96], ['khac', 'Chưa rõ vùng', 48]]
const STAGE_UI = { kho: ['bg-amber-100 text-amber-800', 'Đóng kiện trễ'], bg: ['bg-indigo-100 text-indigo-800', 'SPX lấy hàng trễ'], spx: ['bg-orange-100 text-orange-700', 'SPX vận chuyển'] }
const hh = v => (v == null ? '—' : `${v.toLocaleString('vi-VN', { maximumFractionDigits: 1 })}h`)

// Trong báo cáo (có trong ảnh): chỉ % đơn đạt tổng + tách theo vùng
function DonDatSection({ dat }) {
  const rows = ZONE_ROWS.filter(([k]) => k !== 'khac' || dat.zones.khac.dat + dat.zones.khac.tre > 0)
  return (
    <section className={section} data-testid="don-dat">
      <SectionHead n={2} title="Đơn giao thành công theo vùng" />
      {dat.taiLai?.length > 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 text-amber-800 text-sm px-3 py-2" data-noexport="1">
          Chưa tính được đơn đạt: file {dat.taiLai.map(k => (k === 'so' ? '① Báo cáo đóng gói (Đơn SO)' : '② cod_SPX')).join(' và ')} được tải trước khi app có phần này nên chưa có các mốc thời gian. Chị bấm <b>Thay file</b> và tải lại {dat.taiLai.length > 1 ? '2 file này' : 'file này'} ở khu tải file Đơn SO.
        </div>
      )}
      {!dat.taiLai?.length && dat.C.thieuMoc > 0 && dat.denHan === 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 text-amber-800 text-sm px-3 py-2" data-noexport="1">
          {fmt(dat.C.thieuMoc)} đơn website SPX không có Ngày tạo trong file Đơn SO nên chưa tính được đơn đạt.
        </div>
      )}
      <div className="grid gap-4 md:grid-cols-[minmax(0,260px)_minmax(0,1fr)] items-center">
        <div className="rounded-2xl bg-emerald-50 px-4 py-3.5 flex flex-col gap-1">
          <div className="text-xs font-bold uppercase tracking-wide text-emerald-700">Đơn đạt</div>
          <div className="text-[44px] leading-none font-extrabold text-emerald-600 tabular-nums">{pct(dat.tiLe)}</div>
          <div className="text-xs text-slate-500"><b className="text-slate-800">{fmt(dat.C.dat)}</b> / {fmt(dat.denHan)} đơn đã giao thành công, giao trong hạn vùng (tính từ lúc tạo đơn)</div>
          {dat.C.quaHan > 0 && <div className="text-xs text-red-600" data-noexport="1">+ {fmt(dat.C.quaHan)} đơn chưa giao đã quá hạn</div>}
        </div>
        <div className="overflow-x-auto"><table className="w-full text-[13.5px] border-collapse">
          <thead><tr>{['Vùng', 'Hạn', 'Đạt', 'Trễ', 'Tỉ lệ'].map((h, i) => <th key={h} className={`${th} ${i ? 'text-right' : 'text-left'}`}>{h}</th>)}</tr></thead>
          <tbody>{rows.map(([k, label, sla]) => {
            const z = dat.zones[k]
            const n = z.dat + z.tre
            return (
              <tr key={k}>
                <td className={td}>{label}</td><td className={`${td} text-right tabular-nums`}>{sla}h</td>
                <td className={`${td} text-right tabular-nums font-bold text-emerald-600`}>{fmt(z.dat)}</td>
                <td className={`${td} text-right tabular-nums font-bold text-red-500`}>{fmt(z.tre)}</td>
                <td className={`${td} text-right tabular-nums font-extrabold`}>{n ? pct(z.dat / n) : '—'}</td>
              </tr>
            )
          })}</tbody>
        </table></div>
      </div>
    </section>
  )
}

const moc = v => (v ? `${v.slice(8, 10)}/${v.slice(5, 7)} ${v.slice(11, 16)}` : '')
// Khung theo dõi riêng (không nằm trong ảnh báo cáo): đóng kiện, SPX lấy hàng, danh sách đơn chưa đạt lọc theo khâu / vùng
export function DonDatTracker({ dat, fileName = 'DonChuaDat' }) {
  const [stage, setStage] = useState('')
  const [zone, setZone] = useState('')
  const [q, setQ] = useState('')
  const key = q.trim().toLowerCase()
  const list = dat.list.filter(x => (!stage || x.stage === stage) && (!zone || x.zone === zone) && (!key || `${x.mvd} ${x.tinh}`.toLowerCase().includes(key)))
  const zoneLabel = Object.fromEntries(ZONE_ROWS.map(([k, l]) => [k, l]))
  const chipBtn = on => `rounded-full border-[1.5px] px-3 py-1 text-[12.5px] font-bold ${on ? 'border-[#1e3a5f] bg-[#1e3a5f] text-white' : 'border-slate-200 bg-white text-slate-700'}`
  const exportXlsx = () => {
    const full = v => (v ? `${v.slice(8, 10)}/${v.slice(5, 7)}/${v.slice(0, 4)} ${v.slice(11, 16)}` : '')
    const ws = XLSX.utils.json_to_sheet(list.map(x => ({ 'Mã vận đơn': x.mvd, 'Tỉnh nhận': x.tinh, Vùng: zoneLabel[x.zone], 'Hạn (giờ)': x.sla, 'Tạo đơn': full(x.tao), 'Đóng kiện lúc': full(x.dong) || 'Chưa đóng', 'Đóng kiện (giờ)': x.a == null ? '' : Math.round(x.a * 10) / 10, 'SPX lấy lúc': full(x.lay) || 'Chưa lấy', 'Đóng → SPX lấy (giờ)': x.b == null ? '' : Math.round(x.b * 10) / 10, 'Đến giao (giờ)': Math.round(x.c * 10) / 10, 'Vượt hạn (giờ)': Math.round(x.over * 10) / 10, 'Đã giao': x.giao ? 'Có' : 'Chưa', 'Trễ do': STAGE_UI[x.stage][1] })))
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Đơn chưa đạt')
    XLSX.writeFile(wb, `${fileName}.xlsx`)
  }
  const { A, B } = dat
  return (
    <div className="rounded-2xl border-2 border-dashed border-blue-300 bg-white p-4 flex flex-col gap-3" data-testid="don-dat-tracker">
      <div className="flex flex-wrap items-baseline justify-between gap-2"><b className="text-[15px]">Theo dõi đơn chưa đạt — website SPX</b><span className="text-[11.5px] font-bold text-blue-700 bg-blue-50 rounded-md px-2 py-0.5">Chỉ để theo dõi · không in vào ảnh báo cáo</span></div>
      <div className="grid gap-3 sm:grid-cols-2 text-[12.5px]">
        <div className="rounded-xl border border-slate-200 px-3 py-2"><b>Kho đóng kiện</b> <span className="text-slate-500">(tạo → đóng kiện, đạt ≤ 24h)</span>
          <div className="flex flex-wrap gap-x-3 mt-1"><span>Đạt <b className="text-emerald-600">{fmt(A.dat)}</b></span><span>Trễ <b className="text-red-500">{fmt(A.tre)}</b></span><span>Chờ đóng, còn hạn <b>{fmt(A.cho)}</b></span><span>Chưa đóng, quá 24h <b className="text-red-700">{fmt(A.quaHan)}</b></span></div></div>
        <div className="rounded-xl border border-slate-200 px-3 py-2"><b>SPX lấy hàng</b> <span className="text-slate-500">(từ lúc đóng kiện)</span>
          <div className="flex flex-wrap gap-x-3 mt-1"><span>≤ 24h <b className="text-emerald-600">{fmt(B.h24)}</b></span><span>≤ 48h <b>{fmt(B.h48)}</b></span><span>≤ 72h <b>{fmt(B.h72)}</b></span><span>&gt; 72h <b className="text-red-500">{fmt(B.qua72)}</b></span><span>Chưa lấy <b>{fmt(B.chuaLay)}</b></span></div></div>
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Lọc theo khâu trễ">
        <button type="button" className={chipBtn(!stage)} aria-pressed={!stage} onClick={() => setStage('')}>Tất cả <span className="font-medium opacity-75">{fmt(dat.list.length)}</span></button>
        {Object.entries(STAGE_UI).map(([k, [, l]]) => <button key={k} type="button" className={chipBtn(stage === k)} aria-pressed={stage === k} onClick={() => setStage(stage === k ? '' : k)}>{l} <span className="font-medium opacity-75">{fmt(dat.stages[k])}</span></button>)}
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Lọc theo vùng">
        <button type="button" className={chipBtn(!zone)} aria-pressed={!zone} onClick={() => setZone('')}>Mọi vùng</button>
        {ZONE_ROWS.filter(([k]) => dat.list.some(x => x.zone === k)).map(([k, l]) => <button key={k} type="button" className={chipBtn(zone === k)} aria-pressed={zone === k} onClick={() => setZone(zone === k ? '' : k)}>{l} <span className="font-medium opacity-75">{fmt(dat.list.filter(x => x.zone === k).length)}</span></button>)}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Tìm mã vận đơn / tỉnh…" aria-label="Tìm đơn chưa đạt" className="border border-slate-200 rounded-lg px-2.5 py-1.5 text-sm min-w-[220px]" />
        <span className="text-slate-500">{fmt(list.length)} đơn</span>
        {list.length > 0 && <button type="button" className="sheet-tab-action ml-auto" onClick={exportXlsx}>Tải Excel danh sách đang lọc</button>}
      </div>
      {list.length ? (
        <div className="overflow-x-auto max-h-[480px] overflow-y-auto"><table className="w-full text-[13px] border-collapse">
          <thead className="sticky top-0 bg-white"><tr>{['Mã vận đơn', 'Tỉnh nhận', 'Vùng · hạn', 'Tạo đơn', 'Đóng kiện lúc', 'Đóng kiện', 'SPX lấy lúc', 'Đóng → SPX lấy', 'Đến giao', 'Vượt hạn', 'Trễ do'].map((h, i) => <th key={h} className={`${th} ${i >= 3 && i <= 9 ? 'text-right' : 'text-left'}`}>{h}</th>)}</tr></thead>
          <tbody>{list.map(x => (
            <tr key={x.kien}>
              <td className={`${td} whitespace-nowrap`}>{x.mvd}</td>
              <td className={td}>{x.tinh}</td>
              <td className={`${td} whitespace-nowrap`}>{zoneLabel[x.zone]} · {x.sla}h</td>
              <td className={`${td} text-right whitespace-nowrap tabular-nums text-slate-500`}>{moc(x.tao)}</td>
              <td className={`${td} text-right whitespace-nowrap tabular-nums`}>{x.dong ? moc(x.dong) : <span className="text-[11px] text-slate-400">chưa đóng</span>}</td>
              <td className={`${td} text-right tabular-nums ${x.a != null && x.a > 24 ? 'text-red-500 font-bold' : ''}`}>{hh(x.a)}</td>
              <td className={`${td} text-right whitespace-nowrap tabular-nums`}>{x.lay ? moc(x.lay) : <span className="text-[11px] text-slate-400">chưa lấy</span>}</td>
              <td className={`${td} text-right tabular-nums ${x.b != null && x.b > 8 ? 'text-red-500 font-bold' : ''}`}>{hh(x.b)}</td>
              <td className={`${td} text-right tabular-nums`}>{hh(x.c)}{x.giao ? '' : <span className="text-[11px] text-slate-400"> chưa giao</span>}</td>
              <td className={`${td} text-right tabular-nums font-bold text-red-500`}>+{hh(x.over)}</td>
              <td className={td}><span className={`text-[11px] font-extrabold rounded-full px-2 py-0.5 whitespace-nowrap ${STAGE_UI[x.stage][0]}`}>{STAGE_UI[x.stage][1]}</span></td>
            </tr>
          ))}</tbody>
        </table></div>
      ) : <div className="text-sm text-slate-500">Không có đơn chưa đạt{stage || zone || key ? ' theo bộ lọc này' : ''}.</div>}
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

export function ReportSO({ r, title, weekLabel, nvkd, onNvkd, edits, onEdit, onGanShop = null, onRefreshCod = null, codBusy = false, codAt = '' }) {
  const w = r.web
  const tbBy = new Map()
  for (const v of r.vanDe) for (const x of v.web) tbBy.set(x.ttGoc || 'Thất bại', (tbBy.get(x.ttGoc || 'Thất bại') || 0) + 1)
  const tbText = [...tbBy.entries()].map(([k, n]) => `${k.toLowerCase()} ${n}`).join(' · ')
  const shops = [...r.shops].filter(s => s.tong || s.code).sort((a, b) => b.tong - a.tong).map((s, i) => ({ ...s, color: s.code ? SHOP_COLOR[i % 4] : SHOP_COLOR[4] }))
  // Shop khác: bấm tên để xem từng đơn (mã kiện, mã vận đơn, mã + tên khách, ngày), tải Excel — chỉ trên app
  const [openKhac, setOpenKhac] = useState(false)
  const [tick, setTick] = useState([])
  const [ganTo, setGanTo] = useState('')
  // Đơn TMĐT không rõ mã khách: chọn shop theo tên (từng đơn, hoặc tick nhiều đơn rồi gán 1 lần); đã chọn thì tính vào shop đó
  const khacDs = r.shopKhacDs || shops.find(s => !s.code && s.ds?.length)?.ds || []
  const shopList = r.shops.filter(s => s.code)
  const shopName = code => shopList.find(s => s.code === code)?.label || ''
  const nGan = khacDs.filter(x => x.gan).length
  const xuatKhac = () => {
    const ws = XLSX.utils.json_to_sheet(khacDs.map(x => ({ 'Mã kiện': x.kien, 'Mã vận đơn': x.mvd, 'Mã khách hàng': x.maKh, 'Tên khách hàng': x.kh, 'Ngày tạo': x.ngay ? x.ngay.split('-').reverse().join('/') : '', 'Shop đã chọn': shopName(x.gan) })))
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Shop_khac'); XLSX.writeFile(wb, 'Don_TMDT_Shop_khac.xlsx')
  }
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
        ['Website thất bại', fmt(w.tb), tbText || 'không có', 'text-red-400', Boolean(tbText), `${pct(w.tong ? w.tb / w.tong : 0)} website`], // chi tiết chỉ trên app, ảnh xuất ghi tỉ lệ
      ]} />

      <section className={section}>
        <SectionHead n={1} title="Đơn theo kênh bán" />
        {r.tong > 0 && (
          <div>
            <div className="flex h-11 rounded-xl overflow-hidden" role="img" aria-label="Cơ cấu đơn SO theo kênh" data-testid="so-mix">
              {parts.map(p => <div key={p.label} title={`${p.label}: ${fmt(p.tong)}`} className={`flex items-center justify-center font-extrabold whitespace-nowrap overflow-hidden ${p.tong / r.tong < 0.05 ? 'text-[11px]' : 'text-[13px]'}`} style={{ width: `${(p.tong / r.tong) * 100}%`, background: p.color, color: p.color === '#bfdbfe' ? '#1e3a8a' : '#fff' }}>{p.tong / r.tong >= 0.015 ? fmt(p.tong) : ''}</div>)}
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
                <div key={`${s.label}-n`} className="font-semibold truncate" title={s.label}>{!s.code && khacDs.length ? <button type="button" onClick={() => setOpenKhac(v => !v)} aria-expanded={openKhac} className="font-semibold underline decoration-dotted">{s.label}</button> : s.label}<div className="text-[11px] font-normal text-slate-400 whitespace-normal" {...(s.code ? {} : { 'data-noexport': '1' })}>{s.code || (s.ma?.length ? s.ma.map(m => `${m.ma}${m.kh ? ` ${m.kh}` : ''} (${m.n})`).join(' · ') : 'mã khách khác')}</div></div>,
                <div key={`${s.label}-b`} className="h-3 rounded-full bg-slate-100 overflow-hidden"><i className="block h-full rounded-full" style={{ width: `${(s.tong / maxShop) * 100}%`, background: s.color }} /></div>,
                <div key={`${s.label}-v`} className="text-right font-extrabold tabular-nums">{fmt(s.tong)}</div>,
                <div key={`${s.label}-p`} className="text-right text-xs text-slate-500 tabular-nums min-w-[44px]">{pct(r.tmdt ? s.tong / r.tmdt : 0)}</div>,
              ])}
            </div>
            {khacDs.length > 0 && !shops.some(x => !x.code && x.tong) && (
              <button type="button" onClick={() => setOpenKhac(v => !v)} className="self-start text-[11.5px] text-[#1d6fd1] underline" data-noexport="1">Đơn không rõ mã khách: {fmt(khacDs.length)} (đã chọn shop {fmt(nGan)}) — {openKhac ? 'ẩn' : 'xem / đổi shop'}</button>
            )}
            {openKhac && khacDs.length > 0 && (
              <div className="rounded-lg border border-slate-200 p-2 flex flex-col gap-1.5 text-xs" data-noexport="1" data-testid="ds-shop-khac">
                <div className="flex flex-wrap items-center gap-2"><b>Đơn TMĐT không rõ mã khách — {fmt(khacDs.length)} đơn · đã chọn shop {fmt(nGan)}</b>
                  <span className="text-slate-500">Chọn shop cho từng đơn, hoặc tick nhiều đơn rồi gán 1 lần. Đơn đã chọn tính vào shop đó. Chỉ hiện trên app.</span>
                  <button type="button" className="sheet-tab-action ml-auto" onClick={xuatKhac}>Tải Excel</button></div>
                {onGanShop && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span>Gán {fmt(tick.length)} đơn đã tick vào</span>
                    <select value={ganTo} onChange={e => setGanTo(e.target.value)} aria-label="Shop để gán các đơn đã tick" className="border border-slate-200 rounded-md px-2 py-1 bg-white">
                      <option value="">— chọn shop —</option>{shopList.map(x => <option key={x.code} value={x.code}>{x.label}</option>)}<option value="-">Bỏ chọn (về Shop khác)</option>
                    </select>
                    <button type="button" className="sheet-tab-action is-primary" disabled={!tick.length || !ganTo} onClick={() => { onGanShop(Object.fromEntries(tick.map(k => [k, ganTo === '-' ? '' : ganTo]))); setTick([]) }}>Áp dụng</button>
                  </div>
                )}
                <div className="overflow-x-auto max-h-72 overflow-y-auto"><table className="w-full border-collapse">
                  <thead className="sticky top-0 bg-white"><tr className="text-left text-slate-500">
                    {onGanShop && <th className="px-2 py-1"><input type="checkbox" aria-label="Tick tất cả đơn không rõ mã khách" checked={tick.length === khacDs.length} onChange={e => setTick(e.target.checked ? khacDs.map(x => x.kien) : [])} /></th>}
                    {['Mã kiện', 'Mã vận đơn', 'Mã khách hàng', 'Tên khách hàng', 'Ngày tạo', 'Thuộc shop'].map(h => <th key={h} className="px-2 py-1 font-semibold whitespace-nowrap">{h}</th>)}</tr></thead>
                  <tbody>{khacDs.map(x => <tr key={x.kien} className={`border-t border-slate-100 ${x.gan ? 'bg-emerald-50/60' : ''}`}>
                    {onGanShop && <td className="px-2 py-1"><input type="checkbox" aria-label={`Tick đơn ${x.kien}`} checked={tick.includes(x.kien)} onChange={() => setTick(t => (t.includes(x.kien) ? t.filter(k => k !== x.kien) : [...t, x.kien]))} /></td>}
                    <td className="px-2 py-1 font-mono">{x.kien}</td><td className="px-2 py-1 font-mono">{x.mvd || '—'}</td><td className="px-2 py-1 font-mono">{x.maKh || '—'}</td><td className="px-2 py-1">{x.kh}</td><td className="px-2 py-1">{x.ngay ? x.ngay.slice(8, 10) + '/' + x.ngay.slice(5, 7) : ''}</td>
                    <td className="px-2 py-1">{onGanShop
                      ? <select value={x.gan || ''} onChange={e => onGanShop({ [x.kien]: e.target.value })} aria-label={`Shop của đơn ${x.kien}`} className="border border-slate-200 rounded-md px-1.5 py-0.5 bg-white"><option value="">— Shop khác —</option>{shopList.map(sh => <option key={sh.code} value={sh.code}>{sh.label}</option>)}</select>
                      : shopName(x.gan) || '—'}</td>
                  </tr>)}</tbody>
                </table></div>
              </div>
            )}
          </div>
          <div className="rounded-2xl border border-slate-200 p-3.5 flex flex-col gap-2.5 min-w-0" data-testid="card-web">
            <div className="flex items-baseline justify-between gap-2"><b className="text-sm">Website{quaText ? <span className="font-normal text-slate-500"> — {quaText}</span> : ' — giao qua SPX'}</b><span className="text-[26px] font-extrabold tabular-nums">{fmt(w.tong)}</span></div>
            <div className="flex items-baseline gap-2"><b className="text-[40px] leading-none font-extrabold text-emerald-600 tabular-nums">{pct(w.tiLe)}</b><span className="text-[13px] text-slate-500">đã giao · {r.webTinh} tỉnh</span></div>
            <Stack n={w.tong} da={w.da} dang={dang} tb={w.tb} h="h-4" />
            <div className="grid grid-cols-3 gap-2">
              {[['Đã giao', w.da, 'text-emerald-600', pct(w.tong ? w.da / w.tong : 0)], ['Đang giao', dang, 'text-orange-500', pct(w.tong ? dang / w.tong : 0)], ['Thất bại', w.tb, 'text-red-500', pct(w.tong ? w.tb / w.tong : 0), tbText]].map(([l, v, c, d, note]) => (
                <div key={l} className="rounded-xl bg-slate-100 px-2.5 py-2 min-w-0"><div className="text-[11.5px] text-slate-500">{l}</div><div className={`text-xl font-extrabold tabular-nums ${c}`}>{fmt(v)}</div>{note ? <><div className="text-[11px] text-slate-500" data-noexport="1">{note}</div><div className="text-[11px] text-slate-500 rpt-only">{d}</div></> : <div className="text-[11px] text-slate-500">{d}</div>}</div>
              ))}
            </div>
            {r.notes.spxMiss > 0 && <div className="text-xs text-amber-800 bg-amber-50 rounded-lg px-2 py-1" data-noexport="1">{fmt(r.notes.spxMiss)} đơn chưa có trạng thái trong file SPX / VTP — tạm tính đang giao</div>}
          </div>
        </div>
      </section>

      {r.dat && <DonDatSection dat={r.dat} />}

      <section className={section}>
        <SectionHead n={r.dat ? 3 : 2} title="Đơn theo tuyến giao" />
        <div className="min-w-0 overflow-x-auto">
          <table className="w-full text-[13px] border-collapse">
            <thead><tr>{['Tuyến', 'Đơn', 'Tiến độ', 'Đã giao', 'Đang giao', 'Thất bại', 'Tỉ lệ'].map((h, i) => <th key={h} className={`${th} ${i && i !== 2 ? 'text-right' : 'text-left'}`}>{h}</th>)}</tr></thead>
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
          <div className="text-[11px] italic text-slate-400 mt-1.5" data-noexport="1">{r.best ? `★ ${r.best} tốt nhất ${pct(tiLeOf(r.best))}${r.worst && r.worst !== r.best ? ` · ${r.worst} thấp nhất ${pct(tiLeOf(r.worst))}` : ''} — ` : ''}màu tỉ lệ: xanh ≥ 80%, vàng 60–80%, đỏ dưới 60%</div>
        </div>
        {r.byDay.length > 0 && <div className="w-full max-w-2xl"><DayChart byDay={r.byDay} lastDay={r.lastDay} series={[{ key: 'web', label: 'WEBSITE', color: COLOR.web }, { key: 'da', label: 'ĐÃ GIAO', color: COLOR.da }]} rate={{ num: 'da', den: 'web', label: 'TỈ LỆ = ĐÃ GIAO / WEBSITE' }} /></div>}
      </section>

      <section className={section}>
        <div className="flex flex-wrap items-center gap-2"><SectionHead n={r.dat ? 4 : 3} title="Các vấn đề phát sinh — website" /><CodRefresh onRefresh={onRefreshCod} busy={codBusy} at={codAt} /></div>
        <VanDe vanDe={r.vanDe} nvkd={nvkd} onNvkd={onNvkd} edits={edits} onEdit={onEdit} />
      </section>
    </div>
  )
}
