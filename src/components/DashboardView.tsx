import { useEffect, useState } from 'react';
import {
  Package,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Wrench,
  ArrowRight,
  Layers,
} from 'lucide-react';
import { apiFetch, formatThaiDateTime } from '../lib/api.ts';
import type { User } from '../types.ts';
import { StatusBadge } from './StatusBadge.tsx';

interface DashboardData {
  equipmentCounts: {
    total: number;
    available: number;
    pending: number;
    borrowed: number;
    overdue: number;
    damaged_or_maint: number;
  };
  pendingRequestsCount?: number;
  overdueRequestsCount?: number;
  monthlyStats?: Array<{ month: string; total_requests: number; approved_count: number }>;
  topEquipment?: Array<{ id: number; asset_code: string; name: string; category_name: string; borrow_count: number }>;
  topBorrowers?: Array<{ id: number; full_name: string; person_code: string | null; department_name: string | null; request_count: number }>;
  recentRequests?: Array<{
    id: number;
    request_code: string;
    status: string;
    borrow_date: string;
    due_date: string;
    borrower_name: string;
    department_name: string | null;
    item_count: number;
  }>;
  myStats?: {
    total_requests: number;
    pending_count: number;
    active_borrowed: number;
    overdue_count: number;
    returned_count: number;
  };
  myRecentRequests?: Array<{
    id: number;
    request_code: string;
    status: string;
    purpose: string;
    borrow_date: string;
    due_date: string;
    item_count: number;
  }>;
}

export function DashboardView({
  user,
  onNavigate,
}: {
  user: User;
  onNavigate: (tab: string) => void;
}) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiFetch<DashboardData>('/api/dashboard')
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'ไม่สามารถโหลดข้อมูลได้');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="h-24 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
        <div className="h-72 bg-white border border-slate-200 rounded-xl animate-pulse" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="bg-white border border-red-200 rounded-xl p-6 text-sm text-red-700">
        {error || 'ไม่พบข้อมูลแดชบอร์ด'}
      </div>
    );
  }

  const eq = data.equipmentCounts;

  if (user.role !== 'ADMIN') {
    const my = data.myStats!;
    return (
      <div className="space-y-6">
        {/* Welcome Banner */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-blue-700">
              {user.role_name} {user.department_name ? `· ${user.department_name}` : ''}
            </p>
            <h2 className="text-xl font-semibold text-slate-900 mt-1">สวัสดี, {user.full_name}</h2>
            <p className="text-sm text-slate-600 mt-1">
              ขณะนี้มีอุปกรณ์ IT พร้อมให้ยืมในระบบจำนวน{' '}
              <span className="font-semibold text-emerald-700 tabular-nums">{eq.available}</span> รายการ จากทั้งหมด{' '}
              <span className="font-semibold text-slate-900 tabular-nums">{eq.total}</span> รายการ
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('catalog')}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap"
            >
              <span>เลือกยืมอุปกรณ์ IT</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* User Personal Metric Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs text-slate-500">คำขอรออนุมัติ</p>
            <p className="text-2xl font-semibold text-amber-700 mt-2 tabular-nums">{my.pending_count || 0}</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs text-slate-500">กำลังยืมใช้งาน</p>
            <p className="text-2xl font-semibold text-blue-700 mt-2 tabular-nums">{my.active_borrowed || 0}</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs text-slate-500">เกินกำหนดคืน</p>
            <p className="text-2xl font-semibold text-red-700 mt-2 tabular-nums">{my.overdue_count || 0}</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs text-slate-500">คืนเรียบร้อยแล้ว</p>
            <p className="text-2xl font-semibold text-emerald-700 mt-2 tabular-nums">{my.returned_count || 0}</p>
          </div>
        </div>

        {/* User Recent Requests */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-base font-semibold text-slate-900">รายการคำขอยืมล่าสุดของฉัน</h3>
            <button
              type="button"
              onClick={() => onNavigate('requests')}
              className="text-sm font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap"
            >
              ดูทั้งหมด
            </button>
          </div>

          {!data.myRecentRequests || data.myRecentRequests.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm text-slate-500">ยังไม่มีประวัติคำขอยืมอุปกรณ์</p>
              <button
                type="button"
                onClick={() => onNavigate('catalog')}
                className="mt-3 px-4 py-2 text-sm font-medium text-blue-700 border border-blue-200 rounded-lg hover:bg-blue-50"
              >
                ไปยังรายการอุปกรณ์
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 text-xs">
                  <tr>
                    <th className="px-5 py-3 font-medium">เลขที่คำขอ</th>
                    <th className="px-5 py-3 font-medium">วัตถุประสงค์</th>
                    <th className="px-5 py-3 font-medium text-right">จำนวน</th>
                    <th className="px-5 py-3 font-medium">กำหนดคืน</th>
                    <th className="px-5 py-3 font-medium">สถานะ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.myRecentRequests.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 font-mono text-xs font-medium text-slate-900 whitespace-nowrap">
                        {r.request_code}
                      </td>
                      <td className="px-5 py-3 text-slate-700 max-w-xs truncate">{r.purpose}</td>
                      <td className="px-5 py-3 text-right tabular-nums text-slate-700">{r.item_count} ชิ้น</td>
                      <td className="px-5 py-3 tabular-nums text-xs text-slate-600 whitespace-nowrap">
                        {formatThaiDateTime(r.due_date)}
                      </td>
                      <td className="px-5 py-3">
                        <StatusBadge status={r.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ADMIN DASHBOARD
  const monthly = data.monthlyStats || [];
  const maxMonthly = Math.max(1, ...monthly.map((m) => m.total_requests));

  const kpis = [
    { label: 'อุปกรณ์ทั้งหมด', value: eq.total || 0, icon: Package, color: 'text-slate-900', tab: 'equipment' },
    { label: 'พร้อมให้ยืม', value: eq.available || 0, icon: CheckCircle2, color: 'text-emerald-700', tab: 'equipment' },
    { label: 'กำลังถูกยืม', value: eq.borrowed || 0, icon: Layers, color: 'text-blue-700', tab: 'requests' },
    { label: 'คำขอรออนุมัติ', value: data.pendingRequestsCount || 0, icon: Clock, color: 'text-amber-700', tab: 'requests' },
    { label: 'เกินกำหนดคืน', value: data.overdueRequestsCount || 0, icon: AlertTriangle, color: 'text-red-700', tab: 'requests' },
    { label: 'ชำรุด / ซ่อมบำรุง', value: eq.damaged_or_maint || 0, icon: Wrench, color: 'text-orange-700', tab: 'maintenance' },
  ];

  return (
    <div className="space-y-6">
      {/* 6 Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        {kpis.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.label}
              type="button"
              onClick={() => onNavigate(item.tab)}
              className="text-left bg-white border border-slate-200 rounded-xl p-4 hover:border-blue-300 transition-colors"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500">{item.label}</span>
                <Icon className="w-4 h-4 text-slate-400 shrink-0" />
              </div>
              <p className={`text-2xl font-semibold mt-2 tabular-nums ${item.color}`}>{item.value}</p>
            </button>
          );
        })}
      </div>

      {/* Charts + Top Stats Grid */}
      <div className="grid lg:grid-cols-12 gap-6">
        {/* Monthly Borrowing Bar Chart */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h3 className="text-base font-semibold text-slate-900">สถิติการยืมรายเดือน</h3>
              <p className="text-xs text-slate-500 mt-0.5">จำนวนคำขอยืมอุปกรณ์ย้อนหลัง 6 เดือนล่าสุด</p>
            </div>
          </div>

          {monthly.length === 0 ? (
            <div className="h-48 flex items-center justify-center text-sm text-slate-400">
              ยังไม่มีข้อมูลสถิติรายเดือน
            </div>
          ) : (
            <div className="h-52 flex items-end gap-3 pt-4 border-b border-slate-100 pb-2">
              {monthly.map((m) => {
                const heightPct = Math.max(8, Math.round((m.total_requests / maxMonthly) * 100));
                return (
                  <div key={m.month} className="flex-1 flex flex-col items-center gap-2">
                    <span className="text-xs font-medium text-slate-700 tabular-nums">{m.total_requests}</span>
                    <div className="w-full max-w-[40px] bg-slate-100 rounded-t-md h-36 flex items-end overflow-hidden">
                      <div
                        className="w-full bg-blue-700 rounded-t-md transition-all"
                        style={{ height: `${heightPct}%` }}
                        title={`${m.month}: ${m.total_requests} คำขอ`}
                      />
                    </div>
                    <span className="text-[11px] font-mono text-slate-500">{m.month}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Top Borrowed Equipment */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6">
          <h3 className="text-base font-semibold text-slate-900">อุปกรณ์ที่ถูกยืมบ่อย</h3>
          <p className="text-xs text-slate-500 mt-0.5 mb-4">เรียงตามจำนวนครั้งที่ถูกยืม</p>
          {!data.topEquipment || data.topEquipment.length === 0 ? (
            <p className="text-sm text-slate-400 py-8 text-center">ยังไม่มีข้อมูลการยืม</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.topEquipment.map((item) => (
                <div key={item.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 truncate">{item.name}</p>
                    <p className="text-xs text-slate-500 font-mono truncate">
                      {item.asset_code} · {item.category_name}
                    </p>
                  </div>
                  <span className="text-sm font-semibold text-blue-700 tabular-nums shrink-0">
                    {item.borrow_count} ครั้ง
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Top Borrowers */}
        <div className="lg:col-span-3 bg-white border border-slate-200 rounded-xl p-6">
          <h3 className="text-base font-semibold text-slate-900">ผู้ใช้งานที่ยืมสูงสุด</h3>
          <p className="text-xs text-slate-500 mt-0.5 mb-4">ผู้ยืมที่มีความถี่สูงสุด</p>
          {!data.topBorrowers || data.topBorrowers.length === 0 ? (
            <p className="text-sm text-slate-400 py-8 text-center">ยังไม่มีข้อมูล</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.topBorrowers.map((b) => (
                <div key={b.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 truncate">{b.full_name}</p>
                    <p className="text-xs text-slate-500 truncate">{b.department_name || 'ไม่ระบุแผนก'}</p>
                  </div>
                  <span className="text-sm font-semibold text-slate-800 tabular-nums shrink-0">
                    {b.request_count}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Recent Requests Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="text-base font-semibold text-slate-900">คำขอยืม-คืนล่าสุด</h3>
            <p className="text-xs text-slate-500">รายการเคลื่อนไหวล่าสุดในระบบ</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('requests')}
            className="text-sm font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap"
          >
            จัดการคำขอทั้งหมด
          </button>
        </div>

        {!data.recentRequests || data.recentRequests.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">ยังไม่มีคำขอยืมอุปกรณ์ในระบบ</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 text-xs">
                <tr>
                  <th className="px-5 py-3 font-medium">เลขที่คำขอ</th>
                  <th className="px-5 py-3 font-medium">ผู้ขอยืม</th>
                  <th className="px-5 py-3 font-medium">แผนกวิชา</th>
                  <th className="px-5 py-3 font-medium text-right">จำนวน</th>
                  <th className="px-5 py-3 font-medium">กำหนดคืน</th>
                  <th className="px-5 py-3 font-medium">สถานะ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.recentRequests.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3 font-mono text-xs font-medium text-slate-900 whitespace-nowrap">
                      {r.request_code}
                    </td>
                    <td className="px-5 py-3 font-medium text-slate-900">{r.borrower_name}</td>
                    <td className="px-5 py-3 text-slate-600">{r.department_name || '-'}</td>
                    <td className="px-5 py-3 text-right tabular-nums text-slate-700">{r.item_count}</td>
                    <td className="px-5 py-3 tabular-nums text-xs text-slate-600 whitespace-nowrap">
                      {formatThaiDateTime(r.due_date)}
                    </td>
                    <td className="px-5 py-3">
                      <StatusBadge status={r.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
