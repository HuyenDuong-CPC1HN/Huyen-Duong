import { Fragment, useMemo, useState } from 'react'
import * as XLSX from 'xlsx'
import { FileDown, Search } from 'lucide-react'
import { buildLuanChuyen } from '../utils/luanChuyen'
import { readMapCU } from '../data/duTruStore'

// Tab Hàng chậm luân chuyển → "So sánh 2 kho · luân chuyển": cùng 1 sản phẩm ở Kho C và Kho DTP (ghép qua Bảng quy đổi
// mã C ↔ U), xem lượng xuất, tồn, đủ bán, date gần nhất từng kho và đề xuất chuyển từ kho thừa sang kho bán chạy hơn.
const fmt = v => Math.round(v || 0).toLocaleString('vi-VN')
const vi = iso => (iso ? iso.split('-').reverse().join('/') : '')
const monthsTo = (iso, now) => (iso ? (new Date(iso) - now) / (86400000 * 30.44) : Infinity)
const DIR_LABEL = { 'C→DTP': 'Kho C → Kho DTP', 'DTP→C': 'Kho DTP → Kho C' }
const FILTERS = [['all', 'Tất cả'], ['go', 'Nên chuyển'], ['slow', 'Cả 2 kho chậm'], ['ok', 'Ổn']]

function NumSet({ label, value, onChange, suffix }) {
  return (
    <label className="inline-flex items-center gap-1.5 text-xs text-gray-500 bg-gray-50 border border-gray-200 rounded-lg px-2 py-1">{label}
      <input type="number" min={0} step={0.5} value={value} onChange={e => onChange(Math.max(0, Number(e.target.value) || 0))} aria-label={`${label} ${suffix}`}
        className="w-14 border border-gray-200 rounded px-1.5 py-0.5 text-right text-sm text-gray-800 bg-white" />{suffix}
    </label>
  )
}

export default function LuanChuyen2Kho({ entryC, entryD, periodText }) {
  const [map] = useState(() => readMapCU())
  const [hi, setHi] = useState(6)
  const [lo, setLo] = useState(2)
  const [tg, setTg] = useState(3)
  const [filter, setFilter] = useState('all')
  const [q, setQ] = useState('')
  const [open, setOpen] = useState([])
  const now = useMemo(() => new Date(), [])
  const ranges = [entryC?.dateRange, entryD?.dateRange].filter(Boolean)
  const days = ranges.length ? Math.min(...ranges.map(r => r.soNgay)) : 30
  const all = useMemo(() => (map && entryC && entryD
    ? buildLuanChuyen({ rowsC: entryC.rows, rowsD: entryD.rows, map: map.rows, days, now, hi, lo, tg }) : []), [map, entryC, entryD, days, now, hi, lo, tg])

  if (!entryC || !entryD) {
    const miss = [!entryC && 'Kho C', !entryD && 'Kho DTP'].filter(Boolean).join(' và ')
    return <div className="rounded-xl border border-amber-200 bg-amber-50 text-amber-800 text-sm px-3.5 py-3">Tháng này còn thiếu file {miss}. Tải đủ file của cả 2 kho ở ô phía trên để so sánh.</div>
  }
  if (!map) return <div className="rounded-xl border border-amber-200 bg-amber-50 text-amber-800 text-sm px-3.5 py-3">Chưa có Bảng quy đổi mã C ↔ U. Tải bảng ở tab <b>Dự trù hàng → Kho DTP</b> rồi quay lại đây.</div>

  const nq = q.trim().toLowerCase()
  const list = all.filter(r => (filter === 'all' || r.kind === filter) && (!nq || `${r.u} ${r.codesC.join(' ')} ${r.ten}`.toLowerCase().includes(nq)))
  const count = k => all.filter(r => k === 'all' || r.kind === k).length
  const duCell = s => (s.rate === 0
    ? (s.ton > 0 ? <span className="font-bold text-amber-700">không bán</span> : <span className="text-gray-300">—</span>)
    : <span className={`font-bold ${s.du > hi ? 'text-amber-700' : s.du < lo ? 'text-red-600' : 'text-gray-700'}`}>{s.du.toFixed(1)} tháng</span>)
  const hdCell = s => (s.first ? <span className={monthsTo(s.first, now) < 6 ? 'font-bold text-red-600' : ''}>{vi(s.first)}</span> : <span className="text-gray-300">—</span>)
  const exportExcel = () => {
    const rows = all.filter(r => r.kind === 'go').flatMap(r => r.picks.map(p => [DIR_LABEL[r.dir], r.u, r.codesC.join(', '), r.ten, r.dvt, p.lo, vi(p.hd), p.sl,
      Math.round(r.c.xuat), Math.round(r.c.ton), Math.round(r.d.xuat), Math.round(r.d.ton)]))
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Chiều chuyển', 'Mã U', 'Mã C', 'Tên hàng', 'ĐVT (U)', 'Số lô', 'Hạn dùng', 'SL đề xuất chuyển',
      'Kho C xuất kỳ', 'Kho C tồn', 'Kho DTP xuất kỳ', 'Kho DTP tồn'], ...rows]), 'LuanChuyen')
    XLSX.writeFile(wb, `LuanChuyen_2Kho${periodText ? `_${periodText.replace(/\//g, '-')}` : ''}.xlsx`)
  }
  const td = 'px-2.5 py-2 border-t border-gray-100 align-top text-center tabular-nums'
  const lotTable = (s, picks) => (s.lots.length ? (
    <table className="w-full text-xs bg-white border border-gray-200 rounded-lg overflow-hidden">
      <thead className="text-gray-500"><tr><th className="px-2 py-1 text-left">Lô</th><th className="px-2 py-1">Hạn dùng</th><th className="px-2 py-1 text-right">Tồn</th></tr></thead>
      <tbody>{s.lots.map(l => (
        <tr key={l.lo || '—'} className={`border-t border-gray-100 ${picks?.some(p => p.lo === l.lo) ? 'bg-green-50 font-semibold' : ''}`}>
          <td className="px-2 py-1 font-mono">{l.lo || '—'}</td><td className="px-2 py-1 text-center">{vi(l.hd) || '—'}</td><td className="px-2 py-1 text-right tabular-nums">{fmt(l.ton)}</td>
        </tr>
      ))}</tbody>
    </table>
  ) : <span className="text-xs text-gray-400">Không còn tồn.</span>)

  return (
    <section className="bg-white rounded-2xl border border-gray-200 flex flex-col min-w-0" aria-label="So sánh 2 kho luân chuyển">
      <div className="p-3.5 flex flex-col gap-2.5 border-b border-gray-200">
        <div className="text-xs text-gray-500">Ghép cùng 1 sản phẩm qua Bảng quy đổi mã C ↔ U · số lượng quy về đơn vị Kho DTP (mã U) · kỳ báo cáo {days} ngày{periodText ? ` · ${periodText}` : ''}.</div>
        <div className="flex flex-wrap items-center gap-2">
          <NumSet label="Kho thừa: đủ bán trên" value={hi} onChange={setHi} suffix="tháng" />
          <NumSet label="Kho thiếu: đủ bán dưới" value={lo} onChange={setLo} suffix="tháng" />
          <NumSet label="Chuyển đủ bán" value={tg} onChange={setTg} suffix="tháng" />
          <button type="button" onClick={exportExcel} disabled={!count('go')} className="sheet-tab-action ml-auto disabled:opacity-40"><FileDown size={13} /> Xuất Excel đề xuất chuyển</button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Lọc đề xuất">
            {FILTERS.map(([k, l]) => (
              <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)}
                className={`px-3 py-1 rounded-full border text-[12.5px] ${filter === k ? 'bg-[#1e3a5f] border-[#1e3a5f] text-white font-semibold' : 'bg-white border-gray-200 text-gray-500'}`}>{l} <span className="tabular-nums">{count(k)}</span></button>
            ))}
          </div>
          <div className="relative flex-1 min-w-48 max-w-sm">
            <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="Tìm mã C, mã U, tên hàng…" aria-label="Tìm sản phẩm" className="w-full pl-8 pr-2 py-1.5 border border-gray-200 rounded-lg text-sm" />
          </div>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-[13px] border-collapse" style={{ minWidth: 1080 }}>
          <thead className="text-xs">
            <tr className="bg-gray-50 text-gray-500">
              <th rowSpan={2} className="w-7" /><th rowSpan={2} className="px-2.5 py-2 text-left font-semibold">Sản phẩm</th>
              <th colSpan={4} className="px-2.5 py-1.5 font-semibold bg-red-50 text-red-700 border-l-2 border-gray-200">Kho C</th>
              <th colSpan={4} className="px-2.5 py-1.5 font-semibold bg-blue-50 text-blue-700 border-l-2 border-gray-200">Kho DTP</th>
              <th rowSpan={2} className="px-2.5 py-2 text-left font-semibold border-l-2 border-gray-200">Đề xuất luân chuyển</th>
            </tr>
            <tr className="text-gray-500">
              {['red', 'blue'].map(c => ['Xuất kỳ', 'Tồn', 'Đủ bán', 'Date gần nhất'].map((h, i) => (
                <th key={c + h} className={`px-2.5 py-1.5 font-semibold whitespace-nowrap ${c === 'red' ? 'bg-red-50/60' : 'bg-blue-50/60'} ${i === 0 ? 'border-l-2 border-gray-200' : ''}`}>{h}</th>
              )))}
            </tr>
          </thead>
          <tbody>
            {list.length === 0 && <tr><td colSpan={11} className="px-3 py-8 text-center text-gray-400">{all.length ? 'Không có sản phẩm nào ở mục này.' : 'Không có sản phẩm nào có ở cả 2 kho (theo Bảng quy đổi mã C ↔ U).'}</td></tr>}
            {list.map(r => {
              const isOpen = open.includes(r.u)
              return (
                <Fragment key={r.u}>
                  <tr className="hover:bg-slate-50">
                    <td className={td}><button type="button" onClick={() => setOpen(o => (o.includes(r.u) ? o.filter(x => x !== r.u) : [...o, r.u]))} aria-expanded={isOpen} aria-label={`Xem lô ${r.ten}`}
                      className={`px-1 text-gray-400 hover:text-gray-700 transition-transform ${isOpen ? 'rotate-90' : ''}`}>›</button></td>
                    <td className={`${td} text-left`}><div className="font-semibold">{r.ten}</div><span className="font-mono text-[11.5px] text-gray-400">{r.u} · {r.codesC.join(', ')}</span> <span className="text-xs text-gray-400">· {r.dvt}</span></td>
                    <td className={`${td} font-bold border-l-2 border-gray-200`}>{fmt(r.c.xuat)}</td><td className={td}>{fmt(r.c.ton)}</td><td className={td}>{duCell(r.c)}</td><td className={td}>{hdCell(r.c)}</td>
                    <td className={`${td} font-bold border-l-2 border-gray-200`}>{fmt(r.d.xuat)}</td><td className={td}>{fmt(r.d.ton)}</td><td className={td}>{duCell(r.d)}</td><td className={td}>{hdCell(r.d)}</td>
                    <td className={`${td} text-left border-l-2 border-gray-200`}>
                      {r.kind === 'go' ? (
                        <div className="inline-flex flex-col gap-0.5 rounded-lg bg-green-50 text-green-800 px-2.5 py-1.5 text-xs min-w-52">
                          <b className="text-[13px]">Chuyển {DIR_LABEL[r.dir]}: {fmt(r.sl)} {r.dvt}</b>
                          {r.picks.map(p => <span key={p.lo}>lô {p.lo || '—'}{p.hd ? ` (HD ${vi(p.hd)})` : ''} · {fmt(p.sl)}</span>)}
                        </div>
                      ) : r.kind === 'slow' ? (
                        <div className="inline-flex flex-col rounded-lg bg-amber-50 text-amber-800 px-2.5 py-1.5 text-xs"><b className="text-[13px]">Cả 2 kho chậm</b><span>cân nhắc trả hàng / khuyến mãi</span></div>
                      ) : <span className="text-xs text-gray-500">Ổn, chưa cần chuyển</span>}
                    </td>
                  </tr>
                  {isOpen && (
                    <tr><td colSpan={11} className="bg-slate-50 px-3 pb-3 pt-1 sm:pl-12">
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div className="flex flex-col gap-1"><b className="text-xs text-red-700">Kho C</b>{lotTable(r.c, r.dir === 'C→DTP' ? r.picks : null)}</div>
                        <div className="flex flex-col gap-1"><b className="text-xs text-blue-700">Kho DTP</b>{lotTable(r.d, r.dir === 'DTP→C' ? r.picks : null)}</div>
                      </div>
                    </td></tr>
                  )}
                </Fragment>
              )
            })}
          </tbody>
        </table>
      </div>
      <div className="px-3.5 py-2.5 text-xs text-gray-500 flex flex-col gap-1 border-t border-gray-100">
        <span><b>Đủ bán</b> = tồn ÷ lượng xuất 1 tháng của kho đó (xuất kỳ = 0 thì "không bán"). Vàng: thừa (trên ngưỡng), đỏ: sắp thiếu (dưới ngưỡng). Date còn dưới 6 tháng tô đỏ.</span>
        <span><b>Đề xuất</b>: kho thừa chuyển sang kho bán chạy hơn, đủ để kho nhận có hàng bán "Chuyển đủ bán" tháng, kho gửi vẫn giữ lại đủ số tháng đó cho chính nó. Lấy lô date gần nhất trước, chỉ lô kho nhận bán kịp trước hạn.</span>
      </div>
    </section>
  )
}
