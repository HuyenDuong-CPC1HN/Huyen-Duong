import { useState } from 'react'
import { GROUPS } from '../utils/baoCaoTuanHcm'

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
const SHOP_CLS = ['#f97316', '#0ea5e9', '#1d4ed8', '#16a34a', '#64748b']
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
      <svg viewBox={`0 0 ${Math.max(1, byDay.length) * W} ${H + 34}`} className="w-full" role="img" aria-label="Đơn theo ngày">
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

function NvkdInput({ kien, value, onSave, label }) {
  const [v, setV] = useState(value || '')
  return <input value={v} onChange={e => setV(e.target.value)} onBlur={() => { if (v !== (value || '')) onSave(kien, v) }} placeholder="điền tay…" aria-label={`NV kinh doanh ${label}`}
    className="w-full min-w-[110px] text-[12.5px] border border-dashed border-amber-400 bg-amber-50 rounded-md px-1.5 py-0.5" />
}

function VanDe({ vanDe, nvkd, onNvkd }) {
  if (!vanDe.length) return <div className="text-sm text-slate-500">Tuần này không có đơn giao thất bại.</div>
  return vanDe.map(v => (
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
  ))
}

const shell = 'flex flex-col gap-3 bg-[#eef1f5] p-3 rounded-2xl text-slate-900'
const font = { fontFamily: 'Inter, system-ui, sans-serif' }
const section = 'rounded-2xl bg-white p-4 flex flex-col gap-3'
const grpLabel = 'text-[11px] font-extrabold tracking-widest uppercase text-slate-500'

// ===== Luồng Đơn truyền thống =====
export function ReportTT({ r, title, weekLabel, kenhLabel, nvNhom, nvkd, onNvkd }) {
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
        ['Đã giao', fmt(all.da), `${pct(all.tiLe)} tỉ lệ`, 'text-emerald-400'],
        ['Đang giao', fmt(all.dang), all.chua ? `+ ${fmt(all.chua)} chưa giao` : 'đơn đang trên đường', 'text-orange-400'],
        ['Thất bại', fmt(all.tb), `trực tiếp ${fmt(all.tbTT)} · đối tác ${fmt(all.tbDT)}`, 'text-red-400'],
        ['Thu hộ', ty(all.thuHo), 'giao trực tiếp đã thu', 'text-teal-300'],
      ]} />

      <section className={section}>
        <SectionHead n={1} title="Đơn theo nhóm giao hàng" />
        <div className={grpLabel}>Giao hàng trực tiếp</div>
        <div className="grid gap-3 sm:grid-cols-3">{['oto', 'xemay', 'chanh'].map(k => <StatusCard key={k} id={`card-${k}`} label={g[k].label} sub={groupSub(g[k])} g={g[k]} color={COLOR[k]} />)}</div>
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
        <VanDe vanDe={r.vanDe} nvkd={nvkd} onNvkd={onNvkd} />
      </section>
    </div>
  )
}

// ===== Luồng Đơn SO =====
export function ReportSO({ r, title, weekLabel, nvkd, onNvkd }) {
  const w = r.web
  const tbBy = new Map()
  for (const v of r.vanDe) for (const x of v.web) tbBy.set(x.ttGoc || 'Thất bại', (tbBy.get(x.ttGoc || 'Thất bại') || 0) + 1)
  return (
    <div className={shell} style={font}>
      <Header eyebrow={`${title} · Đơn SO`} weekLabel={weekLabel} to={r.to} kpis={[
        ['Tổng đơn SO', fmt(r.tong), 'kiện hàng', 'text-white'],
        ['Sàn TMĐT', fmt(r.tmdt), `${pct(r.tong ? r.tmdt / r.tong : 0)} · ${r.shops.filter(s => s.tong).length} shop`, 'text-sky-300'],
        ['Website', fmt(w.tong), `${pct(r.tong ? w.tong / r.tong : 0)} · giao qua SPX`, 'text-purple-300'],
        ['Website đã giao', fmt(w.da), `${pct(w.tiLe)} · đang ${fmt(w.dang + w.chua)}`, 'text-emerald-400'],
        ['Website thất bại', fmt(w.tb), [...tbBy.entries()].map(([k, n]) => `${k.toLowerCase()} ${n}`).join(' · ') || 'không có', 'text-red-400'],
      ]} />

      <section className={section}>
        <SectionHead n={1} title="Đơn theo kênh bán" />
        <div className={grpLabel}>Sàn TMĐT — chi tiết theo shop</div>
        <div className="grid gap-3 grid-cols-2 sm:grid-cols-4">
          {r.shops.map((s, i) => (
            <div key={s.label} className="rounded-xl border border-slate-200 p-3.5 flex flex-col gap-1 min-w-0" style={{ borderLeft: `4px solid ${SHOP_CLS[i % SHOP_CLS.length]}` }}>
              <b className="text-sm truncate" title={s.label}>{s.label}</b>
              <span className="text-[11px] text-slate-400">{s.code || 'mã khách khác'} · {pct(r.tmdt ? s.tong / r.tmdt : 0)}</span>
              <div className="text-[28px] font-extrabold leading-none tabular-nums">{fmt(s.tong)}</div>
            </div>
          ))}
        </div>
        <div className={grpLabel}>Ngoại sàn — website (giao qua SPX)</div>
        <div className="grid gap-3 sm:grid-cols-3"><StatusCard id="card-web" label="Website · SPX" sub={`${r.webTinh} tỉnh`} g={{ ...w, miss: r.notes.spxMiss }} color={COLOR.spx} missText="đơn chưa có trong file cod_SPX — tạm tính đang giao" /></div>
      </section>

      <section className={section}>
        <SectionHead n={2} title="Đơn website theo tuyến giao" />
        <div className="min-w-0 overflow-x-auto">
          <table className="w-full text-[13px] border-collapse">
            <thead><tr>{['Tuyến', 'Đơn website', 'Đã giao', 'Đang giao', 'Thất bại', 'Tỉ lệ'].map((h, i) => <th key={h} className={`${th} ${i ? 'text-right' : 'text-left'}`}>{h}</th>)}</tr></thead>
            <tbody>
              {r.tuyen.map(t => (
                <tr key={t.tuyen}>
                  <td className={`${td} font-bold whitespace-nowrap`} title={t.khac ? t.khac.join(', ') : undefined}>{t.tuyen}</td>
                  {[t.tong, t.da, t.dang + t.chua, t.tb].map((v, i) => <td key={i} className={`${td} text-right tabular-nums`}>{fmt(v)}</td>)}
                  <td className={`${td} text-right tabular-nums font-bold whitespace-nowrap`}>{pct(t.tiLe)}{t.tuyen === r.best ? <span className="text-amber-500"> ★</span> : null}</td>
                </tr>
              ))}
              <tr className="bg-slate-50 font-extrabold"><td className={td}>Tổng cộng</td>
                {[w.tong, w.da, w.dang + w.chua, w.tb].map((v, i) => <td key={i} className={`${td} text-right tabular-nums`}>{fmt(v)}</td>)}
                <td className={`${td} text-right tabular-nums`}>{pct(w.tiLe)}</td></tr>
            </tbody>
          </table>
          {r.best && <div className="text-[11px] italic text-slate-400 mt-1.5">★ {r.best} tốt nhất{r.worst && r.worst !== r.best ? ` · ${r.worst} thấp nhất` : ''}</div>}
        </div>
        {r.byDay.length > 0 && <div className="w-full max-w-2xl"><DayChart byDay={r.byDay} lastDay={r.lastDay} series={[{ key: 'web', label: 'WEBSITE', color: COLOR.web }, { key: 'da', label: 'ĐÃ GIAO', color: COLOR.da }]} /></div>}
      </section>

      <section className={section}>
        <SectionHead n={3} title="Các vấn đề phát sinh — website" />
        <VanDe vanDe={r.vanDe} nvkd={nvkd} onNvkd={onNvkd} />
      </section>
    </div>
  )
}
