import { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  Laptop,
  ClipboardList,
  Package,
  Wrench,
  Users,
  FolderTree,
  FileBarChart,
  History,
  Settings,
  UserCircle,
  Bell,
  LogOut,
  Menu,
  X,
  CheckCheck,
} from 'lucide-react';
import { apiFetch, formatThaiDateTime, setAuthToken } from './lib/api.ts';
import type { AppNotification, User } from './types.ts';
import { AuthScreen } from './components/AuthScreen.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { EquipmentCatalogView } from './components/EquipmentCatalogView.tsx';
import { BorrowRequestsView } from './components/BorrowRequestsView.tsx';
import {
  ActivityLogsView,
  MaintenanceView,
  MasterDataView,
  ProfileView,
  ReportsView,
  SettingsBackupView,
  UsersManagementView,
} from './components/AdminModulesView.tsx';
import { ToastStack, type ToastItem } from './components/ConfirmModal.tsx';

interface NavItem {
  id: string;
  label: string;
  icon: typeof LayoutDashboard;
  adminOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'ภาพรวมระบบ', icon: LayoutDashboard },
  { id: 'catalog', label: 'รายการอุปกรณ์และยืม', icon: Laptop },
  { id: 'requests', label: 'รายการคำขอยืม-คืน', icon: ClipboardList },
  { id: 'equipment', label: 'จัดการทะเบียนอุปกรณ์', icon: Package, adminOnly: true },
  { id: 'maintenance', label: 'ซ่อมบำรุงอุปกรณ์', icon: Wrench, adminOnly: true },
  { id: 'users', label: 'จัดการผู้ใช้งาน', icon: Users, adminOnly: true },
  { id: 'master', label: 'ประเภทและแผนกวิชา', icon: FolderTree, adminOnly: true },
  { id: 'reports', label: 'รายงานและส่งออก', icon: FileBarChart, adminOnly: true },
  { id: 'logs', label: 'ประวัติการใช้งาน (Logs)', icon: History, adminOnly: true },
  { id: 'settings', label: 'ตั้งค่า สำรองข้อมูล & คู่มือ', icon: Settings },
  { id: 'profile', label: 'ข้อมูลส่วนตัว', icon: UserCircle },
];

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [cartIds, setCartIds] = useState<number[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifOpen, setNotifOpen] = useState(false);

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [refreshTick, setRefreshTick] = useState(0);

  function addToast(type: 'success' | 'error', message: string) {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev, { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }

  async function loadNotifications() {
    if (!user) return;
    try {
      const res = await apiFetch<{ notifications: AppNotification[]; unreadCount: number }>('/api/notifications');
      setNotifications(res.notifications);
      setUnreadCount(res.unreadCount);
    } catch {
      // ignore background poll error
    }
  }

  useEffect(() => {
    if (!user) return;
    loadNotifications();
    const timer = setInterval(loadNotifications, 30000);
    return () => clearInterval(timer);
  }, [user, refreshTick]);

  function handleToggleCart(equipmentId: number) {
    setCartIds((prev) =>
      prev.includes(equipmentId) ? prev.filter((id) => id !== equipmentId) : [...prev, equipmentId]
    );
  }

  async function handleReadAllNotifications() {
    try {
      await apiFetch('/api/notifications/read-all', { method: 'POST' });
      setUnreadCount(0);
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: 1 })));
    } catch {
      // ignore
    }
  }

  async function handleReadNotification(id: number) {
    try {
      await apiFetch(`/api/notifications/${id}/read`, { method: 'POST' });
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: 1 } : n)));
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch {
      // ignore
    }
  }

  function handleLogout() {
    setAuthToken(null);
    setUser(null);
    setCartIds([]);
    setNotifications([]);
    setActiveTab('dashboard');
  }

  if (!user) {
    return (
      <>
        <AuthScreen onAuthenticated={(u) => setUser(u)} />
        <ToastStack toasts={toasts} onDismiss={(id) => setToasts((p) => p.filter((t) => t.id !== id))} />
      </>
    );
  }

  const isAdmin = user.role === 'ADMIN';
  const visibleNav = NAV_ITEMS.filter((item) => !item.adminOnly || isAdmin);
  const currentNav = visibleNav.find((n) => n.id === activeTab) || visibleNav[0];

  // Role guard: if non-admin somehow holds an admin tab ID, fall back to dashboard
  const safeTab = currentNav.id;

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/40 lg:hidden no-print"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar Navigation */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-white border-r border-slate-200 flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 no-print ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-5 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-blue-700 text-white flex items-center justify-center shrink-0">
              <Laptop className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900 truncate">ยืม-คืนอุปกรณ์ IT</p>
              <p className="text-[11px] text-slate-500 truncate">วิทยาลัยการอาชีพวิเชียรบุรี</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden text-slate-500 hover:text-slate-800"
            aria-label="ปิดเมนู"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = safeTab === item.id;
            const displayLabel =
              !isAdmin && item.id === 'requests'
                ? 'คำขอและประวัติของฉัน'
                : !isAdmin && item.id === 'settings'
                ? 'คู่มือการใช้งานระบบ'
                : item.label;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setSidebarOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-50 text-blue-800'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-blue-700' : 'text-slate-400'}`} />
                <span className="truncate">{displayLabel}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-3 shrink-0">
          <div className="text-xs">
            <p className="font-semibold text-slate-900 truncate">{user.full_name}</p>
            <p className="text-slate-500 truncate mt-0.5">{user.role_name}</p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>ออกจากระบบ</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-30 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-lg"
              aria-label="เปิดเมนู"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <p className="text-xs text-slate-500 hidden sm:block truncate">
                วิทยาลัยการอาชีพวิเชียรบุรี · งานศูนย์ข้อมูลและสารสนเทศ
              </p>
              <h1 className="text-base sm:text-lg font-semibold text-slate-900 truncate">
                {!isAdmin && safeTab === 'requests'
                  ? 'คำขอและประวัติของฉัน'
                  : !isAdmin && safeTab === 'settings'
                  ? 'คู่มือการใช้งานระบบ'
                  : currentNav.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {/* Notification Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((o) => !o)}
                className="relative p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
                aria-label="การแจ้งเตือน"
              >
                <Bell className="w-5 h-5" />
                {unreadCount > 0 && (
                  <span className="absolute top-1 right-1 min-w-[18px] h-[18px] px-1 bg-red-600 text-white text-[10px] font-semibold rounded-full flex items-center justify-center tabular-nums">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white border border-slate-200 rounded-xl shadow-lg z-50 overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                    <span className="text-sm font-semibold text-slate-900">การแจ้งเตือน</span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={handleReadAllNotifications}
                        className="inline-flex items-center gap-1 text-xs text-blue-700 hover:text-blue-800"
                      >
                        <CheckCheck className="w-3.5 h-3.5" />
                        <span>อ่านทั้งหมด</span>
                      </button>
                    )}
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                    {notifications.length === 0 ? (
                      <div className="p-6 text-center text-xs text-slate-500">ไม่มีการแจ้งเตือน</div>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => handleReadNotification(n.id)}
                          className={`w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors ${
                            n.is_read ? 'opacity-70' : 'bg-blue-50/40'
                          }`}
                        >
                          <p className="text-xs font-semibold text-slate-900">{n.title}</p>
                          <p className="text-xs text-slate-600 mt-0.5">{n.message}</p>
                          <p className="text-[11px] text-slate-400 mt-1 tabular-nums">
                            {formatThaiDateTime(n.created_at)}
                          </p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setActiveTab('profile')}
              className="hidden sm:flex items-center gap-2 pl-2 pr-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap"
            >
              <UserCircle className="w-5 h-5 text-slate-500" />
              <span className="max-w-[140px] truncate">{user.full_name}</span>
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1400px] w-full mx-auto">
          {safeTab === 'dashboard' && (
            <DashboardView key={refreshTick} user={user} onNavigate={(tab) => setActiveTab(tab)} />
          )}

          {safeTab === 'catalog' && (
            <EquipmentCatalogView
              key={`cat-${refreshTick}`}
              user={user}
              mode="catalog"
              cartIds={cartIds}
              onToggleCart={handleToggleCart}
              onClearCart={() => setCartIds([])}
              onToast={addToast}
              onBorrowSuccess={() => {
                setRefreshTick((t) => t + 1);
                setActiveTab('requests');
              }}
            />
          )}

          {safeTab === 'requests' && (
            <BorrowRequestsView
              key={`req-${refreshTick}`}
              user={user}
              onToast={addToast}
              onDataChanged={() => setRefreshTick((t) => t + 1)}
            />
          )}

          {safeTab === 'equipment' && isAdmin && (
            <EquipmentCatalogView
              key={`adm-eq-${refreshTick}`}
              user={user}
              mode="admin"
              cartIds={cartIds}
              onToggleCart={handleToggleCart}
              onClearCart={() => setCartIds([])}
              onToast={addToast}
              onBorrowSuccess={() => setRefreshTick((t) => t + 1)}
            />
          )}

          {safeTab === 'maintenance' && isAdmin && <MaintenanceView onToast={addToast} />}

          {safeTab === 'users' && isAdmin && <UsersManagementView onToast={addToast} />}

          {safeTab === 'master' && isAdmin && <MasterDataView onToast={addToast} />}

          {safeTab === 'reports' && isAdmin && <ReportsView onToast={addToast} />}

          {safeTab === 'logs' && isAdmin && <ActivityLogsView onToast={addToast} />}

          {safeTab === 'settings' && <SettingsBackupView user={user} onToast={addToast} />}

          {safeTab === 'profile' && (
            <ProfileView user={user} onUserUpdated={(u) => setUser(u)} onToast={addToast} />
          )}
        </main>
      </div>

      <ToastStack toasts={toasts} onDismiss={(id) => setToasts((p) => p.filter((t) => t.id !== id))} />
    </div>
  );
}
