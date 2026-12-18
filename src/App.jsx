import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Home, Menu, X, ChevronRight, ChevronDown, FileBarChart2, LayoutGrid, Search, FolderOpen, RefreshCw, LogOut, PanelLeftClose, CalendarClock, PackagePlus, RotateCcw, ListChecks, Layers, Hourglass, Warehouse, History, Workflow, ClipboardCheck, GraduationCap, ShoppingCart, Package, Truck } from 'lucide-react'
import { assertCloudAvailable, supabase, supabaseConfigReady, supabaseMissingEnv } from './supabase'
import { loadWorkspace } from './data/workspace'
import { getCachedActiveTab, setCachedActiveTab } from './utils/activeTabCache'
import ExpiryStockTab from './components/ExpiryStockTab'
import NhapHangTab from './components/NhapHangTab'
import DoiSoatThucTeTab from './components/DoiSoatThucTeTab'
import NhapHangHistoryTab from './components/NhapHangHistoryTab'
import ReturnSlipsTab from './components/ReturnSlipsTab'
import HangHuyTab from './components/HangHuyTab'
import HangLookup from './components/HangLookup'
import DamagedGoodsTrackingTab from './components/DamagedGoodsTrackingTab'
import SwapReturnHub from './components/SwapReturnHub'
import Login from './components/Login'
import HomeBrief from './components/HomeBrief'
import cpcLogo from './assets/cpc1hn_logo.png'
import { loginExpired } from './utils/dailyLogin'

const TongDonTab = lazy(() => import('./components/TongDonTab'))
const UnifiedTrialTab = lazy(() => import('./components/UnifiedTrialTab'))
const FlowV2Tab = lazy(() => import('./components/FlowV2Tab'))
const DoiChieuSoSachTab = lazy(() => import('./components/DoiChieuSoSachTab'))
const LoTrinhHocTab = lazy(() => import('./components/LoTrinhHocTab'))
const DuTruHangTab = lazy(() => import('./components/DuTruHangTab'))
const QuyCachTab = lazy(() => import('./components/QuyCachTab'))
const BaoCaoTuanDemoTab = lazy(() => import('./components/BaoCaoTuanDemoTab'))
const ShipCodTab = lazy(() => import('./components/ShipCodTab'))

const NAV = [
  { id: 'home', label: 'Trang chủ', icon: Home },
  {
    id: 'baocao',
    label: 'Báo cáo giao ban',
    icon: FileBarChart2,
    children: [
      { id: 'tongdon', label: 'Phân tích giao hàng',           icon: LayoutGrid },
      { id: 'gopKenh', label: 'Chi tiết giao hàng theo kênh', icon: Layers },
      { id: 'bcTuanDemo', label: 'Báo cáo tuần (Demo)', icon: FileBarChart2 },
      { id: 'shipCod', label: 'Theo dõi ship COD', icon: Truck },
    ],
  },
  {
    id: 'quanlytonkho',
    label: 'Quản lý tồn kho',
    icon: Warehouse,
    children: [
      { id: 'tonkhocandate', label: 'Hàng cận date', icon: CalendarClock },
      { id: 'hangchamluanchuyen', label: 'Hàng chậm luân chuyển', icon: Hourglass },
      { id: 'duTruHang', label: 'Dự trù hàng', icon: ShoppingCart },
      { id: 'quyCachHang', label: 'Quy cách hàng hoá', icon: Package },
    ],
  },
  {
    id: 'nhaphang',
    label: 'Nhập hàng',
    icon: PackagePlus,
    children: [
      { id: 'nhaphang', label: 'Nhập hàng', icon: PackagePlus },
      { id: 'doisoatthucte', label: 'Tool - Đối soát nhanh Web - TT', icon: ListChecks },
      { id: 'doichieusosach', label: 'Đối chiếu sổ sách (PXK)', icon: ClipboardCheck },
      { id: 'lichsunhaphang', label: 'Tra cứu lịch sử nhập hàng', icon: History },
    ],
  },
  {
    id: 'hangTraDoiHuy',
    label: 'Quản lý hàng trả, đổi, huỷ',
    icon: RotateCcw,
    children: [
      { id: 'traCuuHang', label: 'Tra cứu hàng', icon: Search },
      // 3 tab cũ (Theo dõi nhập trả lại · Theo dõi hàng huỷ · Đổi trả hàng) đã gỡ khỏi menu — dữ liệu đã sang Hàng trả & huỷ.
      { id: 'flowV2', label: 'Hàng trả & huỷ', icon: Workflow },
    ],
  },
  // Kho A không phải kho theo dõi hàng: mỗi tháng chỉ hoàn thiện hồ sơ huỷ cho kế toán, nên tách riêng khỏi nhóm trên.
  { id: 'hangHuyA', label: 'Hồ sơ huỷ Kho A', icon: FolderOpen },
  { id: 'loTrinhHoc', label: 'Lộ trình học DA/DS', icon: GraduationCap },
]

// Mục menu (hoặc con của nó, tới cấp cuối) có đang được chọn không — để tô sáng cả nhóm cha.
function hasActiveDescendant(item, active) {
  return !!item.children?.some(child => child.id === active || hasActiveDescendant(child, active))
}

const BREADCRUMB = {
  home:     ['Trang chủ'],
  tongdon:  ['Trang chủ', 'Báo cáo giao ban', 'Phân tích giao hàng'],
  gopKenh:  ['Trang chủ', 'Báo cáo giao ban', 'Chi tiết giao hàng theo kênh'],
  bcTuanDemo: ['Trang chủ', 'Báo cáo giao ban', 'Báo cáo tuần (Demo)'],
  shipCod: ['Trang chủ', 'Báo cáo giao ban', 'Theo dõi ship COD'],
  tonkhocandate: ['Trang chủ', 'Quản lý tồn kho', 'Hàng cận date'],
  hangchamluanchuyen: ['Trang chủ', 'Quản lý tồn kho', 'Hàng chậm luân chuyển'],
  duTruHang: ['Trang chủ', 'Quản lý tồn kho', 'Dự trù hàng'],
  quyCachHang: ['Trang chủ', 'Quản lý tồn kho', 'Quy cách hàng hoá'],
  nhaphang: ['Trang chủ', 'Nhập hàng'],
  doisoatthucte: ['Trang chủ', 'Nhập hàng', 'Tool - Đối soát nhanh Web - TT'],
  doichieusosach: ['Trang chủ', 'Nhập hàng', 'Đối chiếu sổ sách (PXK)'],
  lichsunhaphang: ['Trang chủ', 'Nhập hàng', 'Tra cứu lịch sử nhập hàng'],
  traHang:    ['Trang chủ', 'Quản lý hàng trả, đổi, huỷ', 'Theo dõi nhập trả lại'],
  traCuuHang: ['Trang chủ', 'Quản lý hàng trả, đổi, huỷ', 'Tra cứu hàng'],
  hangHuyCD:  ['Trang chủ', 'Quản lý hàng trả, đổi, huỷ', 'Theo dõi hàng huỷ'],
  hangHuyA:   ['Trang chủ', 'Hồ sơ huỷ Kho A'],
  doiTra:     ['Trang chủ', 'Quản lý hàng trả, đổi, huỷ', 'Đổi trả hàng'],
  flowV2:     ['Trang chủ', 'Quản lý hàng trả, đổi, huỷ', 'Hàng trả & huỷ'],
  loTrinhHoc: ['Trang chủ', 'Lộ trình học DA/DS'],
}

export default function App() {
  const [authState, setAuthState] = useState('checking') // checking | loggedOut | syncing | ready | blocked
  const [user, setUser] = useState(null)
  const [blockingError, setBlockingError] = useState('')

  useEffect(() => {
    const block = (event) => {
      setBlockingError(event.detail || 'Không thể ghi dữ liệu lên Supabase.')
      setAuthState('blocked')
    }
    window.addEventListener('ops-store-error', block)
    return () => window.removeEventListener('ops-store-error', block)
  }, [])

  useEffect(() => {
    if (!supabaseConfigReady || !supabase) return undefined
    let active = true
    const currentUserIdRef = { current: null }
    const openWorkspace = async (session) => {
      if (!session) {
        currentUserIdRef.current = null
        if (active) { setUser(null); setAuthState('loggedOut') }
        return
      }
      currentUserIdRef.current = session.user.id
      if (active) { setUser(session.user); setAuthState('syncing') }
      try {
        await assertCloudAvailable(supabase)
        await loadWorkspace(supabase)
        if (active) setAuthState('ready')
      } catch (error) {
        if (active) {
          setBlockingError(error.message || 'Không thể kết nối dữ liệu đám mây.')
          setAuthState('blocked')
        }
      }
    }
    const boot = async () => {
      try {
        await assertCloudAvailable(supabase)
        const { data, error } = await supabase.auth.getSession()
        if (error) throw error
        // Sang ngày mới (hoặc phiên cũ chưa ghi ngày đăng nhập) thì bắt đăng nhập lại.
        if (data.session && loginExpired()) {
          await supabase.auth.signOut()
          await openWorkspace(null)
          return
        }
        await openWorkspace(data.session)
      } catch (error) {
        if (active) {
          setBlockingError(error.message || 'Ứng dụng chỉ hoạt động khi có Internet.')
          setAuthState('blocked')
        }
      }
    }
    void boot()
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      // Refresh token khi tab được focus lại chỉ cập nhật user, không tải lại workspace
      // để tránh unmount màn hình hiện tại (mất tab đang mở).
      if (event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        if (active && session) setUser(session.user)
        return
      }
      // Supabase co the phat lai SIGNED_IN cho cung 1 phien khi tab duoc
      // focus lai (khong phai dang nhap moi) - bo qua de khong tai lai
      // workspace va mat man hinh dang xem.
      if (event === 'SIGNED_IN' && session && currentUserIdRef.current === session.user.id) {
        if (active) setUser(session.user)
        return
      }
      void openWorkspace(session)
    })
    // App mở xuyên đêm: quay lại tab sau nửa đêm thì đăng xuất.
    const checkDay = () => {
      if (document.visibilityState === 'visible' && currentUserIdRef.current && loginExpired()) void supabase.auth.signOut()
    }
    document.addEventListener('visibilitychange', checkDay)
    return () => { active = false; subscription.unsubscribe(); document.removeEventListener('visibilitychange', checkDay) }
  }, [])

  if (!supabaseConfigReady) {
    return (
      <div className="app-loading-state" role="alert">
        <img src={cpcLogo} alt="CPC1HN" width="78" height="81" />
        <strong>Thiếu cấu hình Supabase</strong>
        <span>
          Local: thêm các key sau vào <code>.env.local</code> (xem <code>.env.example</code>) rồi chạy lại{' '}
          <code>npm run dev</code>. Production: thêm cùng key trên Vercel (Production) rồi Redeploy:
        </span>
        <ul style={{ textAlign: 'left', margin: 0, paddingLeft: 18, color: 'var(--text-secondary)', fontSize: '0.8125rem' }}>
          {supabaseMissingEnv.map((key) => (
            <li key={key}><code>{key}</code></li>
          ))}
        </ul>
      </div>
    )
  }

  if (authState === 'checking') {
    return (
      <div className="app-loading-state" role="status" aria-live="polite">
        <img src={cpcLogo} alt="CPC1HN" width="78" height="81" />
        <RefreshCw size={22} className="animate-spin" aria-hidden="true" />
        <span>Đang khởi tạo ứng dụng...</span>
      </div>
    )
  }

  if (authState === 'loggedOut') {
    return <Login />
  }

  if (authState === 'blocked') {
    let remediationHint = <span>Kiểm tra kết nối mạng và trạng thái Supabase, sau đó tải lại trang.</span>
    if (/expiry_stock_months/i.test(blockingError || '')) {
      remediationHint = (
        <span>
          Chưa chạy migration tồn kho cận date trên Supabase. Mở SQL Editor, chạy toàn bộ file
          {' '}<code>supabase/migrations/20260828_expiry_stock.sql</code>, rồi tải lại trang.
        </span>
      )
    } else if (/goods_receipt_batches|goods_receipt_lines/i.test(blockingError || '')) {
      remediationHint = (
        <span>
          Chưa chạy migration nhập hàng trên Supabase. Mở SQL Editor, chạy toàn bộ file
          {' '}<code>supabase/migrations/20260901_goods_receipt.sql</code>, rồi tải lại trang.
        </span>
      )
    } else if (/return_records|return_record_invoices|return_record_products/i.test(blockingError || '')) {
      remediationHint = (
        <span>
          Chưa chạy migration theo dõi nhập trả lại trên Supabase. Mở SQL Editor, chạy toàn bộ file
          {' '}<code>supabase/migrations/20260904_return_records.sql</code>, rồi tải lại trang.
        </span>
      )
    } else if (/carrier_sales_order_weeks/i.test(blockingError || '')) {
      remediationHint = (
        <span>
          Chưa chạy migration đối soát đơn ngoại sàn SPX trên Supabase. Mở SQL Editor, chạy toàn bộ file
          {' '}<code>supabase/migrations/20260905_carrier_sales_order_weeks.sql</code>, rồi tải lại trang.
        </span>
      )
    } else if (/carrier_packing_weeks/i.test(blockingError || '')) {
      remediationHint = (
        <span>
          Chưa chạy migration mốc đóng kiện (đối soát đơn ngoại sàn SPX) trên Supabase. Mở SQL Editor, chạy toàn bộ file
          {' '}<code>supabase/migrations/20260905_carrier_packing_weeks.sql</code>, rồi tải lại trang.
        </span>
      )
    }

    return (
      <div className="app-loading-state" role="alert">
        <img src={cpcLogo} alt="CPC1HN" width="78" height="81" />
        <strong>Ứng dụng chỉ hoạt động khi có Internet</strong>
        <span>{blockingError}</span>
        {remediationHint}
      </div>
    )
  }

  if (authState === 'syncing') {
    return (
      <div className="app-loading-state" role="status" aria-live="polite">
        <img src={cpcLogo} alt="CPC1HN" width="78" height="81" />
        <RefreshCw size={22} className="animate-spin" aria-hidden="true" />
        <span>Đang tải không gian làm việc trên đám mây...</span>
      </div>
    )
  }

  return <AppContent user={user} />
}

function AppContent({ user }) {
  // Tab đã nhớ có thể là tab đã bị gỡ (vd Giao hàng Đơn C) — khi đó về Trang chủ thay vì màn hình trống.
  const [active, setActive] = useState(() => {
    const cached = getCachedActiveTab('home')
    return BREADCRUMB[cached] ? cached : 'home'
  })
  const [sidebarOpen, setSidebarOpen] = useState(
    () => typeof window === 'undefined' || window.innerWidth >= 900,
  )
  const [expanded, setExpanded] = useState({ baocao: true })
  const [openTarget, setOpenTarget] = useState(null) // phiếu cần mở sẵn khi chuyển từ Tra cứu hàng sang tab phiếu
  const menuTriggerRef = useRef(null)

  // Chuyển tab từ menu / chuông / Trang chủ: bỏ phiếu mở sẵn từ Tra cứu hàng (chỉ dùng khi bấm mở phiếu trong Tra cứu).
  const selectTab = (id) => { setOpenTarget(null); setActive(id) }
  const closeSidebar = () => {
    setSidebarOpen(false)
    requestAnimationFrame(() => menuTriggerRef.current?.focus())
  }

  // Persist active tab to sessionStorage so it survives tab visibility changes
  useEffect(() => {
    setCachedActiveTab(active)
    try {
      sessionStorage.setItem('appActiveTab', active)
    } catch {
      // sessionStorage unavailable
    }
  }, [active])

  const crumbs = BREADCRUMB[active] || []
  const pageTitle = crumbs.at(-1) || 'CPC1HN'
  const tabLoadingState = (
    <div className="app-loading-state" role="status" aria-live="polite">
      <img src={cpcLogo} alt="CPC1HN" width="78" height="81" />
      <RefreshCw size={22} className="animate-spin" aria-hidden="true" />
      <span>Đang tải báo cáo...</span>
    </div>
  )


  const handleNav = (id, hasChildren) => {
    if (hasChildren) {
      setExpanded(e => ({ ...e, [id]: !e[id] }))
    } else {
      selectTab(id)
    }
  }

  return (
    <div className="dashboard-shell">
      <a className="skip-link" href="#main-content">Bỏ qua điều hướng</a>

      {sidebarOpen && (
        <button
          type="button"
          className="dashboard-sidebar-scrim is-visible"
          onClick={closeSidebar}
          aria-label="Đóng menu"
        />
      )}

      {/* Sidebar */}
      <aside
        id="primary-sidebar"
        className={`dashboard-sidebar ${sidebarOpen ? 'is-open' : 'is-closed'}`}
        aria-hidden={!sidebarOpen}
        inert={!sidebarOpen}
      >
        {/* Logo */}
        <div className="dashboard-brand">
          <img src={cpcLogo} alt="CPC1HN" width="104" height="108" />
          <button type="button" className="dashboard-sidebar-close" onClick={closeSidebar} aria-label="Đóng menu">
            <X size={18} />
          </button>
        </div>

        {/* Nav */}
        <nav className="dashboard-nav" aria-label="Điều hướng chính">
          {NAV.map(item => {
            const Icon = item.icon
            const hasChildren = !!item.children
            const isExpanded = expanded[item.id]
            const isActive = active === item.id
            const isSectionActive = isActive || hasActiveDescendant(item, active)

            return (
              <div key={item.id} className="dashboard-nav-group">
                {/* Parent item */}
                <button
                  type="button"
                  onClick={() => handleNav(item.id, hasChildren)}
                  className={`dashboard-nav-item ${isSectionActive ? 'is-active' : ''}`}
                  aria-current={isActive ? 'page' : undefined}
                  aria-expanded={hasChildren ? isExpanded : undefined}
                  aria-controls={hasChildren ? `nav-group-${item.id}` : undefined}
                >
                  <Icon size={18} className="shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                  {hasChildren && (
                    <ChevronDown
                      size={15}
                      className={`dashboard-nav-chevron ${isExpanded ? 'is-expanded' : ''}`}
                      aria-hidden="true"
                    />
                  )}
                </button>

                {/* Children */}
                {hasChildren && isExpanded && (
                  <div id={`nav-group-${item.id}`} className="dashboard-nav-children">
                    {item.children.map(child => {
                      const ChildIcon = child.icon
                      const isChildActive = active === child.id
                      const goTo = (id) => { selectTab(id); if (window.innerWidth < 900) closeSidebar() }
                      if (child.children) {
                        const open = expanded[child.id]
                        return (
                          <div key={child.id}>
                            <button
                              type="button"
                              onClick={() => setExpanded(e => ({ ...e, [child.id]: !e[child.id] }))}
                              className={`dashboard-nav-child ${hasActiveDescendant(child, active) ? 'is-active' : ''}`}
                              aria-expanded={open}
                              aria-controls={`nav-group-${child.id}`}
                            >
                              <ChildIcon size={16} aria-hidden="true" />
                              <span>{child.label}</span>
                              <ChevronDown size={14} className={`dashboard-nav-chevron ${open ? 'is-expanded' : ''}`} aria-hidden="true" />
                            </button>
                            {open && (
                              <div id={`nav-group-${child.id}`} style={{ paddingLeft: 14 }}>
                                {child.children.map(sub => {
                                  const SubIcon = sub.icon
                                  const isSubActive = active === sub.id
                                  return (
                                    <button type="button" key={sub.id} onClick={() => goTo(sub.id)}
                                      className={`dashboard-nav-child ${isSubActive ? 'is-active' : ''}`} aria-current={isSubActive ? 'page' : undefined}>
                                      <SubIcon size={15} aria-hidden="true" />
                                      <span>{sub.label}</span>
                                    </button>
                                  )
                                })}
                              </div>
                            )}
                          </div>
                        )
                      }
                      return (
                        <button
                          type="button"
                          key={child.id}
                          onClick={() => goTo(child.id)}
                          className={`dashboard-nav-child ${isChildActive ? 'is-active' : ''}`}
                          aria-current={isChildActive ? 'page' : undefined}
                        >
                          <ChildIcon size={16} aria-hidden="true" />
                          <span>{child.label}</span>
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            )
          })}
        </nav>

        <div className="dashboard-account">
          <div className="dashboard-account-label">Đang đăng nhập</div>
          <div className="dashboard-account-email">{user?.email}</div>
          <button
            type="button"
            onClick={() => supabase.auth.signOut()}
            className="dashboard-account-action is-logout"
          >
            <LogOut size={16} aria-hidden="true" /> Đăng xuất
          </button>
        </div>
      </aside>

      {/* Main */}
      <div className="dashboard-workspace">
        {/* Header */}
        <header className="dashboard-header">
          <div className="dashboard-header-inner">
            <button
              ref={menuTriggerRef}
              type="button"
              onClick={() => setSidebarOpen(o => !o)}
              className="dashboard-menu-trigger"
              aria-controls="primary-sidebar"
              aria-expanded={sidebarOpen}
              aria-label={sidebarOpen ? 'Thu gọn menu' : 'Mở menu'}
            >
              {sidebarOpen ? <PanelLeftClose size={20} /> : <Menu size={20} />}
            </button>
            <div className="dashboard-page-context">
              <nav className="dashboard-breadcrumb" aria-label="Đường dẫn trang">
                {crumbs.map((c, i) => (
                  <span key={c} className="dashboard-breadcrumb-item">
                    {i > 0 && <ChevronRight size={13} aria-hidden="true" />}
                    <span aria-current={i === crumbs.length - 1 ? 'page' : undefined}>{c}</span>
                  </span>
                ))}
              </nav>
              <h1>{pageTitle}</h1>
            </div>
          </div>
        </header>

        {/* Content */}
        <main id="main-content" className="dashboard-main" tabIndex="-1">
          {active === 'home' && (
            <HomeBrief
              onNavigate={(id) => {
                selectTab(id)
                if (id === 'tongdon') {
                  setExpanded((current) => ({ ...current, baocao: true }))
                }
              }}
            />
          )}
          {active === 'tongdon' && <Suspense fallback={tabLoadingState}><TongDonTab onNavigate={selectTab} /></Suspense>}
          {active === 'gopKenh' && <Suspense fallback={tabLoadingState}><UnifiedTrialTab /></Suspense>}
          {active === 'tonkhocandate' && <ExpiryStockTab key="canDate" mode="canDate" />}
          {active === 'hangchamluanchuyen' && <ExpiryStockTab key="clc" mode="clc" />}
          {active === 'duTruHang' && <Suspense fallback={tabLoadingState}><DuTruHangTab /></Suspense>}
          {active === 'quyCachHang' && <Suspense fallback={tabLoadingState}><QuyCachTab /></Suspense>}
          {active === 'nhaphang' && <NhapHangTab />}
          {active === 'doisoatthucte' && <DoiSoatThucTeTab />}
          {active === 'doichieusosach' && <Suspense fallback={tabLoadingState}><DoiChieuSoSachTab /></Suspense>}
          {active === 'lichsunhaphang' && <NhapHangHistoryTab />}
          {active === 'traCuuHang' && <HangLookup onOpen={(row) => { setOpenTarget(row.v2 ? { v2: row.v2, id: row.ref } : row.ref); setActive(row.v2 ? 'flowV2' : { tra: 'traHang', doitra: 'doiTra', kho: 'hangHuyCD' }[row.nguon]) }} />}
          {active === 'traHang' && <ReturnSlipsTab key={`tra-${openTarget}`} initialOpenId={openTarget} />}
          {active === 'hangHuyCD'  && <HangHuyTab key={`huy-${openTarget}`} initialOpenId={openTarget} />}
          {active === 'hangHuyA'   && <DamagedGoodsTrackingTab />}
          {active === 'doiTra'     && <SwapReturnHub key={`swap-${openTarget}`} initialOpenRecordId={openTarget} />}
          {active === 'bcTuanDemo' && <Suspense fallback={tabLoadingState}><BaoCaoTuanDemoTab /></Suspense>}
          {active === 'shipCod' && <Suspense fallback={tabLoadingState}><ShipCodTab /></Suspense>}
          {active === 'flowV2'     && <Suspense fallback={tabLoadingState}><FlowV2Tab key={`v2-${openTarget?.id || ''}`} initialOpen={openTarget?.v2 ? openTarget : null} /></Suspense>}
          {active === 'loTrinhHoc' && <Suspense fallback={tabLoadingState}><LoTrinhHocTab /></Suspense>}
        </main>
      </div>
    </div>
  )
}
