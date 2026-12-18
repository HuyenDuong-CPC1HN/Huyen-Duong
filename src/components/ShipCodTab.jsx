import { useMemo, useState } from 'react'
import * as XLSX from 'xlsx'
import { Flag, Upload } from 'lucide-react'
import { opsStore } from '../data/workspace'
import { parseBctSheet, VAN_DE_SHOW } from '../utils/baoCaoTuanHcm'
import {
  HANG, HANG_NGAN, KET_QUA, SHIPCOD_KEY, emptyLedger, inRange, lastFail, lastUpTo, mergeUpload, nowStamp, shipCodKind, stAt,
  upsOfDay, vdInWeek, vdNhom, vdOn, vdText,
} from '../utils/shipCod'

// Báo cáo giao ban › Theo dõi ship COD: chỉ theo dõi đơn giao không thành công của VTP-U và SPX ngoại sàn.
// Hai luồng riêng (VTP-U → báo cáo Đơn truyền thống, SPX ngoại sàn → báo cáo Đơn SO), không so sánh với nhau.
const RANGE_KEY = 'shipcod_range'
const readJson = (k, f) => { try { const raw = opsStore.getItem(k); return raw ? JSON.parse(raw) ?? f : f } catch { return f } }
const pad = n => String(n).padStart(2, '0')
const isoDay = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const addDays = (iso, n) => { const d = new Date(`${iso}T00:00:00`); d.setDate(d.getDate() + n); return isoDay(d) }
const dm = s => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}` : '')
const dmhm = s => (s ? `${dm(s)} ${s.slice(11, 16)}` : '')
const WD = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7']
const wd = iso => WD[new Date(`${iso}T00:00:00`).getDay()]
const fmt = n => Number(n || 0).toLocaleString('vi-VN')
const th = 'px-2 py-1.5 text-[11px] uppercase tracking-wide text-slate-400 font-semibold border-b border-slate-200 text-left whitespace-nowrap'
const td = 'px-2 py-1.5 border-b border-slate-100 align-top'
const chipBtn = on => `rounded-xl border-[1.5px] px-3 py-1.5 text-[13px] font-bold text-left leading-tight ${on ? 'border-[#1e3a5f] bg-[#1e3a5f] text-white' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`
const HG_CLS = { vtp: 'bg-red-100 text-red-700', spx: 'bg-orange-100 text-orange-700' }

async function readFile(file) {
  const wb = XLSX.read(await file.arrayBuffer())
  for (const name of wb.SheetNames) {
    const parsed = parseBctSheet(XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: '', raw: true }))
    if (parsed) return parsed
  }
  return null
}

function defaultRange() {
  const r = readJson(RANGE_KEY, null) || readJson('bctuan_hcm_range', null)
  if (r?.from && r?.to) return r
  const to = isoDay(new Date())
  return { from: addDays(to, -6), to }
}

const Hg = ({ dv }) => <span className={`text-[11px] font-extrabold rounded px-1.5 py-px mr-1.5 ${HG_CLS[dv]}`}>{HANG_NGAN[dv]}</span>

// Cờ ⚑ như mẫu chị gửi: chưa gắn là cờ xám viền, đã gắn là cờ đỏ
function VdBtn({ on, onClick, mvd }) {
  return <button type="button" onClick={onClick} aria-pressed={on} aria-label={`Gắn cờ Vấn đề phát sinh — ${mvd}`} title={on ? 'Đã gắn cờ — đơn vào mục Các vấn đề phát sinh. Bấm để bỏ cờ' : 'Gắn cờ để đưa đơn vào mục Các vấn đề phát sinh của Báo cáo tuần'}
    className="inline-flex items-center justify-center w-8 h-8 rounded-md hover:bg-slate-100 shrink-0">
    <Flag size={18} strokeWidth={2} className={on ? 'text-red-600' : 'text-slate-300'} fill={on ? 'currentColor' : 'none'} />
  </button>
}

export default function ShipCodTab() {
  const [led, setLed] = useState(() => readJson(SHIPCOD_KEY, null) || emptyLedger())
  const save = next => { setLed(next); opsStore.setItem(SHIPCOD_KEY, JSON.stringify(next)) }
  const upd = (mvd, patch) => save({ ...led, orders: { ...led.orders, [mvd]: { ...led.orders[mvd], ...patch } } })
  const [range, setRangeState] = useState(defaultRange)
  const setRange = r => { setRangeState(r); opsStore.setItem(RANGE_KEY, JSON.stringify(r)) }
  const days = useMemo(() => { const out = []; for (let d = range.from; d && range.to && d <= range.to && out.length < 31; d = addDays(d, 1)) out.push(d); return out }, [range])
  const [day, setDay] = useState('tuan')
  const [hang, setHang] = useState('')
  const [open, setOpen] = useState({ fail: true, ok: true, hoan: false })
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)
  const [drag, setDrag] = useState(false)
  const [q, setQ] = useState('')
  const [openBo, setOpenBo] = useState(false)
  const [note, setNote] = useState('')
  const [nowMs] = useState(() => Date.now())

  const all = Object.values(led.orders)
  const OS = hang ? all.filter(o => o.dv === hang) : all
  const latest = led.ups.length ? led.ups[led.ups.length - 1].at : ''
  const TL = latest || '9999'

  const onFiles = async list => {
    setBusy(true)
    let next = led
    const out = []
    for (const file of list) {
      try {
        const parsed = await readFile(file)
        const dv = shipCodKind(parsed)
        if (!dv) { out.push({ name: file.name, msg: 'không phải file VTP-U (người gửi Upharma) hoặc cod_SPX' }); continue }
        const at = dv === 'spx' && parsed.info ? parsed.info : nowStamp()
        const before = Object.keys(next.orders).length
        next = mergeUpload(next, parsed, { dv, at, name: file.name })
        const u = next.ups.find(x => x.at === at && x.name === file.name)
        out.push({ name: file.name, dv, at, n: u?.n || 0, nFail: u?.nFail || 0, moi: Object.keys(next.orders).length - before })
      } catch (err) { out.push({ name: file.name, msg: err.message }) }
    }
    save(next)
    setBusy(false)
    setResult(out)
  }

  const toggleVd = o => {
    const on = !vdOn(o)
    if (!on && !window.confirm(`Bỏ cờ đơn ${o.mvd}? Đơn sẽ không vào mục Vấn đề phát sinh của Báo cáo tuần.`)) return // tránh bấm nhầm
    upd(o.mvd, { vd: on ? true : undefined })
  }

  // ----- Ngày -----
  const T = day === 'tuan' ? latest : lastUpTo(led, `${day} 23:59:59`)
  const Tprev = T ? led.ups.filter(u => u.at < T).map(u => u.at).pop() || '' : ''
  const GROUPS = [
    { k: 'fail', cls: 'border-l-red-500', num: 'text-red-600', t: 'Giao không thành công — chờ giao lại', s: 'Gọi khách, ghi kết quả thật (không chỉ lý do hãng ghi)', pick: o => stAt(o, T) === 'fail' },
    { k: 'ok', cls: 'border-l-emerald-500', num: 'text-emerald-600', t: 'Đã giao lại thành công (từ lần tải trước)', s: 'Tự cập nhật, không cần làm gì — tính Đã giao, vẫn giữ lịch sử thất bại', pick: o => o.ev.some(e => e.t <= T) && o.giao && o.giao <= T && (!Tprev || o.giao > Tprev) },
    { k: 'hoan', cls: 'border-l-violet-500', num: 'text-violet-600', t: 'Hãng chuyển hoàn', s: 'Bấm khi hàng hoàn đã về kho', pick: o => stAt(o, T) === 'hoan' && !o.nhan },
  ]
  const sau = o => {
    if (!T || T >= latest) return null
    if (o.giao && o.giao > T) return <span className="inline-block mt-0.5 text-[11.5px] font-bold text-emerald-700 bg-emerald-50 rounded-full px-2">Sau đó: đã giao lại thành công {dmhm(o.giao)}</span>
    if (o.hoan && o.hoan > T) return <span className="inline-block mt-0.5 text-[11.5px] font-bold text-violet-700 bg-violet-50 rounded-full px-2">Sau đó: chuyển hoàn {dmhm(o.hoan)}</span>
    return null
  }
  const info = (k, o) => {
    if (k === 'fail') { const f = lastFail(o, T); return <>Lần {f.lan} · {dmhm(f.t)} · {HANG_NGAN[o.dv]} ghi: {f.ly}<br />{sau(o)}</> }
    if (k === 'ok') return <>Thất bại {o.ev.length} lần · giao thành công {dmhm(o.giao)}</>
    const n = Math.floor((new Date(T.replace(' ', 'T')) - new Date(o.hoan.replace(' ', 'T'))) / 86400000)
    return <>Hoàn {dmhm(o.hoan)} · thất bại {o.ev.length} lần · <span className={n > 5 ? 'text-red-600 font-bold' : ''}>{n} ngày{n > 5 ? ' chưa về' : ''}</span></>
  }
  const act = (k, o) => {
    const vd = <VdBtn on={vdOn(o)} mvd={o.mvd} onClick={() => toggleVd(o)} />
    if (k === 'fail') {
      const lan = lastFail(o, T).lan
      return <div className="flex flex-wrap items-center gap-1.5">
        <select value={o.kq?.[lan] || ''} aria-label={`Kết quả gọi khách — ${o.mvd}`} className="border border-slate-200 rounded-md px-1.5 py-1 text-xs bg-white"
          onChange={e => upd(o.mvd, { kq: { ...(o.kq || {}), [lan]: e.target.value } })}>
          <option value="">Kết quả gọi khách…</option>{KET_QUA.map(x => <option key={x}>{x}</option>)}
        </select>
        <label className="text-xs text-slate-500 flex items-center gap-1"><input type="checkbox" checked={Boolean(o.sai)} onChange={e => upd(o.mvd, { sai: e.target.checked })} /> Hãng ghi sai</label>
        {vd}</div>
    }
    if (k === 'hoan') return <div className="flex flex-wrap items-center gap-1.5"><button type="button" className="sheet-tab-action is-primary" onClick={() => upd(o.mvd, { nhan: nowStamp() })}>Đã nhận về kho</button>{vd}</div>
    return vd
  }
  const done = (k, o) => (k === 'fail' ? Boolean(o.kq?.[lastFail(o, T).lan]) : false)

  // ----- Tuần -----
  const failWk = OS.filter(o => inRange(o, range.from, range.to))
  const fGiao = failWk.filter(o => o.giao && o.giao <= TL).length
  const fHoan = failWk.filter(o => o.hoan && o.hoan <= TL).length
  const fCon = failWk.length - fGiao - fHoan
  const luot = failWk.reduce((n, o) => n + o.ev.filter(e => e.t.slice(0, 10) >= range.from && e.t.slice(0, 10) <= range.to).length, 0)
  const lyDo = new Map()
  for (const o of failWk) o.ev.forEach((e, i) => {
    if (e.t.slice(0, 10) < range.from || e.t.slice(0, 10) > range.to) return
    const k = o.kq?.[i + 1] || `${e.ly} (${HANG_NGAN[o.dv]} ghi)`
    lyDo.set(k, (lyDo.get(k) || 0) + 1)
  })
  const lyList = [...lyDo.entries()].sort((a, b) => b[1] - a[1])
  const lyMax = Math.max(1, ...lyList.map(x => x[1]))
  const xacMinh = failWk.filter(o => Object.values(o.kq || {}).some(Boolean)).length

  // ----- Vấn đề phát sinh -----
  const vdRows = OS.filter(o => vdInWeek(o, range.from, range.to) && vdOn(o))
  const boRows = OS.filter(o => (inRange(o, range.from, range.to) || (o.hoan && o.hoan.slice(0, 10) >= range.from && o.hoan.slice(0, 10) <= range.to)) && !vdOn(o)) // đơn thất bại / hoàn trong tuần chưa gắn cờ
  const vdGroups = VAN_DE_SHOW.map(n => ({ n, l: vdRows.filter(o => vdNhom(o, TL) === n) })).filter(g => g.l.length)
  const stText = o => ({ fail: 'Thất bại', hoan: 'Hoàn', giao: 'Đã giao', dang: 'Đang giao' }[stAt(o, TL)])
  const found = q.trim().length >= 3 ? OS.filter(o => o.mvd.includes(q.trim().toUpperCase()) || (o.maDon || '').toUpperCase().includes(q.trim().toUpperCase())).slice(0, 8) : []

  const noteDay = day === 'tuan' ? '' : day
  const stale = latest && (nowMs - new Date(latest.replace(' ', 'T')).getTime()) / 3600000

  return (
    <div className="flex flex-col gap-4 p-4 max-w-[1200px]" data-testid="ship-cod">
      <div>
        <h2 className="text-xl font-extrabold text-[#1e3a5f] m-0">Theo dõi ship COD — đơn giao không thành công</h2>
        <p className="text-sm text-slate-500 m-0 mt-1"><b>VTP-U</b> (ViettelPost tài khoản Upharma → báo cáo Đơn truyền thống) và <b>SPX ngoại sàn</b> (cod_SPX, đơn website → báo cáo Đơn SO). Xuất và tải file lúc nào rảnh; mỗi đơn tính 1 lần theo trạng thái cuối. Đơn chọn ⚑ đi vào mục Các vấn đề phát sinh của Báo cáo tuần.</p>
      </div>

      <div data-testid="cod-drop" className={`rounded-xl border-[1.5px] border-dashed px-3 py-2.5 flex flex-col gap-1.5 ${drag ? 'border-[#1e3a5f] bg-blue-50' : 'border-blue-300 bg-blue-50/50'}`}
        onDragOver={e => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)}
        onDrop={e => { e.preventDefault(); setDrag(false); const fs = [...(e.dataTransfer?.files || [])]; if (fs.length) void onFiles(fs) }}>
        <div className="flex flex-wrap items-center gap-2">
          <Upload size={16} className="text-[#1e3a5f] shrink-0" />
          <span className="text-[13px] flex-1 min-w-[220px]"><b>Thả file VTP-U và / hoặc cod_SPX vào đây</b> <span className="text-gray-500">— xuất lúc nào cũng được, ngày tải 1–2 lần hay bỏ ngày đều được</span></span>
          <label className="sheet-tab-action is-primary cursor-pointer"><Upload size={12} /> Chọn file
            <input type="file" accept=".xlsx,.xls" multiple hidden aria-label="Chọn file VTP-U / cod_SPX" onChange={e => { const fs = [...(e.target.files || [])]; e.target.value = ''; if (fs.length) void onFiles(fs) }} /></label>
        </div>
        {busy && <div className="text-xs text-gray-500">Đang đọc file…</div>}
        {result && <div className="flex flex-col gap-0.5 text-xs" data-testid="cod-result">
          {result.map((x, i) => <div key={i} className={x.dv ? 'text-emerald-700' : 'text-red-600'}>{x.dv ? '✓' : '✕'} <span className="break-all">{x.name}</span>{x.dv ? <> → <b>{HANG[x.dv]}</b> · giờ ghi nhận {dmhm(x.at)} · {fmt(x.n)} đơn, {fmt(x.nFail)} đang thất bại</> : <> — {x.msg}</>}</div>)}
          <button type="button" className="self-start text-gray-500 hover:underline" onClick={() => setResult(null)}>Ẩn kết quả</button>
        </div>}
        <div className="text-[11.5px] text-slate-500">Giờ ghi nhận: SPX lấy dòng Report Download Time trong file, VTP lấy giờ chị tải lên. Lần thất bại xảy ra giữa 2 lần tải mà sau đó đã giao lại thành công thì file không còn lý do — tải càng thường xuyên càng đủ lý do.</div>
        {latest ? <div className={`text-xs ${stale > 48 ? 'text-amber-700 font-semibold' : 'text-slate-500'}`}>Lần tải mới nhất: {dmhm(latest)}{stale > 48 ? ` — đã ${Math.floor(stale / 24)} ngày chưa tải` : ''} · tổng {fmt(led.ups.length)} lần tải</div>
          : <div className="text-xs text-amber-700 font-semibold">Chưa có lần tải nào.</div>}
      </div>

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <b>Tuần</b>
        <input type="date" value={range.from} aria-label="Từ ngày" onChange={e => setRange({ ...range, from: e.target.value })} className="border border-slate-200 rounded-md px-2 py-1" />
        <span>→</span>
        <input type="date" value={range.to} aria-label="Đến ngày" onChange={e => setRange({ ...range, to: e.target.value })} className="border border-slate-200 rounded-md px-2 py-1" />
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Chọn ngày">
        {days.map(d => { const n = upsOfDay(led, d).length; return <button key={d} type="button" className={chipBtn(day === d)} aria-pressed={day === d} onClick={() => setDay(d)}>{wd(d)} {dm(d)}<span className="block text-[11px] font-medium opacity-75">{n ? `${n} lần tải` : 'chưa tải'}</span></button> })}
        <button type="button" className={`${chipBtn(day === 'tuan')} border-dashed`} aria-pressed={day === 'tuan'} onClick={() => setDay('tuan')}>Cả tuần<span className="block text-[11px] font-medium opacity-75">tổng hợp {dm(range.from)}–{dm(range.to)}</span></button>
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Lọc theo luồng">
        {[['', 'Cả 2 luồng'], ['vtp', HANG.vtp], ['spx', HANG.spx]].map(([k, l]) => <button key={k} type="button" className={chipBtn(hang === k)} aria-pressed={hang === k} onClick={() => setHang(k)}>{l}<span className="block text-[11px] font-medium opacity-75">{fmt((k ? all.filter(o => o.dv === k) : all).filter(o => inRange(o, range.from, range.to)).length)} đơn thất bại trong tuần</span></button>)}
      </div>

      {day !== 'tuan' && (
        <>
          <div className="rounded-xl border border-slate-200 bg-white p-3 text-sm flex flex-col gap-1">
            <b>Lần tải {wd(day)} {dm(day)}</b>
            {upsOfDay(led, day).length
              ? <div className="flex flex-wrap gap-1.5">{upsOfDay(led, day).map((u, i) => <span key={i} className="text-xs rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1">✓ {u.at.slice(11, 16)} · {HANG[u.dv]} · {fmt(u.n)} đơn</span>)}</div>
              : <div className="text-xs rounded-lg border border-amber-300 bg-amber-50 text-amber-800 px-2 py-1">⚠ Ngày này chưa tải file. {T ? `Đang xem theo lần tải gần nhất ${dmhm(T)}.` : 'Chưa có lần tải nào trước ngày này.'}</div>}
            {T && <div className="text-xs text-slate-500">So với lần tải trước{Tprev ? ` (${dmhm(Tprev)})` : ''}: <b>+{fmt(OS.reduce((n, o) => n + o.ev.filter(e => e.t > (Tprev || '') && e.t <= T).length, 0))}</b> lượt thất bại mới · <b>{fmt(OS.filter(o => o.ev.length && o.giao > (Tprev || '') && o.giao <= T).length)}</b> đơn giao lại thành công · <b>{fmt(OS.filter(o => o.hoan > (Tprev || '') && o.hoan <= T).length)}</b> đơn hoàn. Đang chờ giao lại: <b>{fmt(OS.filter(o => stAt(o, T) === 'fail').length)}</b> đơn.</div>}
          </div>
          {T && GROUPS.map(g => {
            const list = OS.filter(g.pick).sort((a, b) => a.mvd.localeCompare(b.mvd))
            const nDone = list.filter(o => done(g.k, o)).length
            return (
              <div key={g.k} className={`rounded-xl border border-slate-200 border-l-[5px] ${g.cls} bg-white`} data-testid={`cod-${g.k}`}>
                <button type="button" className="w-full flex flex-wrap items-center gap-3 px-3 py-2 text-left" aria-expanded={open[g.k]} onClick={() => setOpen(x => ({ ...x, [g.k]: !x[g.k] }))}>
                  <span className={`text-2xl font-extrabold min-w-[2ch] text-center ${g.num}`}>{fmt(list.length)}</span>
                  <span className="flex-1 min-w-[220px]"><b className="block">{g.t}</b><span className="text-xs text-slate-500">{g.s}</span></span>
                  {g.k === 'fail' && list.length > 0 && <span className="text-xs font-bold rounded-full border border-slate-200 px-2 py-0.5">{nDone}/{list.length} đã gọi khách</span>}
                </button>
                {open[g.k] && (list.length ? (
                  <div className="overflow-x-auto border-t border-slate-100 px-2 pb-2"><table className="w-full text-[13px] border-collapse">
                    <thead><tr><th className={th}>Mã vận đơn</th><th className={th}>Mã đơn</th><th className={th}>Người nhận · tỉnh</th><th className={th}>Tình trạng</th><th className={th}>Xử lý</th></tr></thead>
                    <tbody>{list.map(o => (
                      <tr key={o.mvd} className={done(g.k, o) ? 'opacity-70' : ''}>
                        <td className={`${td} whitespace-nowrap font-semibold`}><Hg dv={o.dv} />{o.mvd}</td>
                  <td className={`${td} text-[12.5px] text-slate-600 break-all`}>{o.maDon || <span className="text-slate-300">—</span>}</td>
                        <td className={td}>{o.nn}<div className="text-xs text-slate-500">{o.tinh}</div></td>
                        <td className={td}>{info(g.k, o)}</td>
                        <td className={td}>{act(g.k, o)}</td>
                      </tr>
                    ))}</tbody>
                  </table></div>
                ) : <div className="border-t border-slate-100 px-3 py-2 text-sm text-slate-500">Không có đơn nào.</div>)}
              </div>
            )
          })}
          <div className="rounded-xl border border-slate-200 bg-white p-3 flex flex-col gap-1.5">
            <b className="text-sm">Ghi chú ngày {dm(day)} <span className="text-xs font-normal text-slate-400">(không bắt buộc)</span></b>
            {led.notes?.[noteDay] && <div className="text-sm text-slate-700">✓ {led.notes[noteDay]}</div>}
            <div className="flex flex-wrap gap-2">
              <input value={note} onChange={e => setNote(e.target.value)} placeholder="vd: SPX báo thiếu xe tuyến Đồng Nai" aria-label="Ghi chú ngày" className="flex-1 min-w-[240px] border border-slate-200 rounded-md px-2 py-1 text-sm" />
              <button type="button" className="sheet-tab-action" disabled={!note.trim()} onClick={() => { save({ ...led, notes: { ...(led.notes || {}), [noteDay]: note.trim() } }); setNote('') }}>Lưu ghi chú</button>
            </div>
          </div>
        </>
      )}

      {day === 'tuan' && (
        <div className="rounded-xl border border-slate-200 bg-white p-3 flex flex-col gap-3" data-testid="cod-tuan">
          <div><b>Đơn giao không thành công {dm(range.from)} – {dm(range.to)}{hang ? ` · ${HANG[hang]}` : ''}</b>
            <div className="text-xs text-slate-500">Theo lần tải mới nhất {latest ? dmhm(latest) : '—'}{latest && latest.slice(0, 10) > range.to ? ' — đã sau khi hết tuần ✓' : ' — nên tải thêm 1 lần sau khi hết tuần để có kết quả cuối'}.{hang ? '' : ' Đang xem cả 2 luồng; bấm nút lọc để xem số của từng luồng.'}</div></div>
          <div className="grid gap-2 grid-cols-[repeat(auto-fit,minmax(160px,1fr))]">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5"><b className="block text-2xl text-red-600">{fmt(failWk.length)}</b><span className="text-xs text-slate-500">Đơn từng giao không thành công ({fmt(luot)} lượt)</span></div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5"><b className="block text-2xl text-emerald-600">{fmt(fGiao)}</b><span className="text-xs text-slate-500">Giao lại thành công → tính Đã giao</span></div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5"><b className="block text-2xl text-red-600">{fmt(fCon)}</b><span className="text-xs text-slate-500">Vẫn chờ giao lại → tính Thất bại</span></div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5"><b className="block text-2xl text-violet-600">{fmt(fHoan)}</b><span className="text-xs text-slate-500">Hoàn → tính Hoàn</span></div>
          </div>
          {failWk.length > 0 && <div className="flex h-5 rounded-md overflow-hidden border border-slate-200" role="img" aria-label={`Giao lại thành công ${fGiao}, vẫn chờ giao lại ${fCon}, hoàn ${fHoan}`}>
            <i className="bg-emerald-500" style={{ width: `${fGiao / failWk.length * 100}%` }} /><i className="bg-red-500" style={{ width: `${fCon / failWk.length * 100}%` }} /><i className="bg-violet-500" style={{ width: `${fHoan / failWk.length * 100}%` }} />
          </div>}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-200 p-2.5 flex flex-col gap-1"><b className="text-sm">Lý do (mọi lượt thất bại trong tuần)</b>
              {lyList.length ? lyList.map(([k, v]) => <div key={k} className="grid grid-cols-[minmax(0,160px)_minmax(0,1fr)_32px] gap-2 items-center text-[13px]"><span>{k}</span><span className="h-3 rounded bg-slate-100 overflow-hidden"><i className="block h-full bg-red-500" style={{ width: `${v / lyMax * 100}%` }} /></span><b className="text-right">{v}</b></div>) : <span className="text-sm text-slate-500">Không có.</span>}
              <span className="text-xs text-slate-500">{fmt(xacMinh)}/{fmt(failWk.length)} đơn đã gọi khách xác minh; lượt chưa xác minh giữ lý do hãng ghi.</span></div>
            <div className="rounded-xl border border-slate-200 p-2.5 flex flex-col gap-1"><b className="text-sm">Số lần thất bại mỗi đơn</b>
              <span className="text-[13px]">Thất bại 1 lần: <b>{fmt(failWk.filter(o => o.ev.length === 1).length)}</b></span>
              <span className="text-[13px]">Thất bại 2 lần trở lên: <b>{fmt(failWk.filter(o => o.ev.length > 1).length)}</b></span>
              <span className="text-[13px]">Hãng ghi sai lý do: <b>{fmt(failWk.filter(o => o.sai).length)}</b></span></div>
          </div>
        </div>
      )}

      <div className="rounded-xl border border-amber-200 bg-white p-3 flex flex-col gap-2" data-testid="cod-vande">
        <b>⚑ Các vấn đề phát sinh — {fmt(vdRows.length)} đơn đã gắn cờ, sẽ vào Báo cáo tuần</b>
        <div className="text-xs text-slate-500">Chỉ đơn chị <b>gắn cờ</b> (cờ chuyển đỏ) mới vào mục này; đơn không gắn cờ không tính. Gắn cờ ở danh sách theo ngày phía trên, ở danh sách "chưa gắn cờ" bên dưới, hoặc tìm mã vận đơn. VTP-U vào báo cáo Đơn truyền thống, SPX ngoại sàn vào báo cáo Đơn SO.</div>
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Tìm mã vận đơn / mã đơn hàng (ít nhất 3 ký tự) để thêm…" aria-label="Tìm mã vận đơn" className="border border-slate-200 rounded-md px-2 py-1 text-sm max-w-[320px]" />
        {found.length > 0 && <div className="flex flex-col gap-1">{found.map(o => <div key={o.mvd} className="flex flex-wrap items-center gap-2 text-[13px]"><span className="font-semibold"><Hg dv={o.dv} />{o.mvd}{o.maDon ? <span className="font-normal text-slate-500"> · Mã đơn: {o.maDon}</span> : null}</span><span className="text-slate-500">{o.nn} · {o.tinh} · {stText(o)}</span><VdBtn on={vdOn(o)} mvd={o.mvd} onClick={() => toggleVd(o)} /></div>)}</div>}
        {vdGroups.length ? vdGroups.map(g => (
          <div key={g.n} className="flex flex-col">
            <div className="rounded-lg bg-slate-100 px-3 py-1.5 text-sm font-bold">{g.n} — {fmt(g.l.length)} đơn</div>
            <div className="overflow-x-auto"><table className="w-full min-w-[860px] text-[13px] border-collapse">
              <thead><tr><th className={th}>Ngày tạo</th><th className={th}>Mã vận đơn</th><th className={th}>Mã đơn</th><th className={th}>Vấn đề</th><th className={th}>Nhóm</th><th className={th}>Tỉnh</th><th className={th}>Trạng thái</th><th className={th} /></tr></thead>
              <tbody>{g.l.map(o => (
                <tr key={o.mvd}>
                  <td className={`${td} whitespace-nowrap`}>{dm(o.ngay)}</td>
                  <td className={`${td} whitespace-nowrap font-semibold`}><Hg dv={o.dv} />{o.mvd}</td>
                  <td className={`${td} text-[12.5px] text-slate-600 break-all`}>{o.maDon || <span className="text-slate-300">—</span>}</td>
                  <td className={td}><input key={`${o.mvd}-${vdText(o, TL)}`} defaultValue={vdText(o, TL)} aria-label={`Vấn đề — ${o.mvd}`} className="w-full border border-slate-200 rounded px-1.5 py-0.5"
                    onBlur={e => { if (e.target.value !== vdText(o, TL)) upd(o.mvd, { vdText: e.target.value }) }} /></td>
                  <td className={td}><select value={vdNhom(o, TL)} aria-label={`Nhóm vấn đề — ${o.mvd}`} className="w-full border border-slate-200 rounded px-1 py-0.5 bg-white" onChange={e => upd(o.mvd, { vdNhom: e.target.value })}>{VAN_DE_SHOW.map(n => <option key={n}>{n}</option>)}</select></td>
                  <td className={td}>{o.tinh}</td>
                  <td className={td}>{stText(o)}</td>
                  <td className={td}><VdBtn on mvd={o.mvd} onClick={() => toggleVd(o)} /></td>
                </tr>
              ))}</tbody>
            </table></div>
          </div>
        )) : <div className="text-sm text-slate-500">Chưa có đơn nào.</div>}
        {boRows.length > 0 && <div className="text-xs text-slate-500" data-testid="cod-bo">{fmt(boRows.length)} đơn thất bại / hoàn trong tuần chưa gắn cờ — không tính vào mục này.
          <button type="button" className="ml-1 text-[#1d6fd1] hover:underline" onClick={() => setOpenBo(v => !v)}>{openBo ? 'Ẩn' : 'Xem / gắn cờ'}</button>
          {openBo && <div className="flex flex-col gap-1 mt-1">{boRows.map(o => <div key={o.mvd} className="flex flex-wrap items-center gap-2 text-[13px] text-slate-700"><span className="font-semibold"><Hg dv={o.dv} />{o.mvd}</span><span className="text-slate-500">{o.nn} · {stText(o)}</span><VdBtn on={false} mvd={o.mvd} onClick={() => toggleVd(o)} /></div>)}</div>}
        </div>}
      </div>
    </div>
  )
}
