import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Search,
  CheckCircle2,
  XCircle,
  PackageCheck,
  RotateCcw,
  Printer,
  Eye,
  X,
  Ban,
} from 'lucide-react';
import { apiFetch, fileToCompressedBase64, formatThaiDateTime } from '../lib/api.ts';
import type { BorrowRequest, ReturnRecord, User } from '../types.ts';
import { StatusBadge } from './StatusBadge.tsx';
import { ConfirmModal } from './ConfirmModal.tsx';

interface RequestDetailPayload {
  request: BorrowRequest;
  items: BorrowRequest['items'];
  approvals: Array<{
    id: number;
    action: string;
    actor_name: string;
    remark: string | null;
    created_at: string;
  }>;
  returns: ReturnRecord[];
}

export function BorrowRequestsView({
  user,
  onToast,
  onDataChanged,
}: {
  user: User;
  onToast: (type: 'success' | 'error', msg: string) => void;
  onDataChanged: () => void;
}) {
  const isAdmin = user.role === 'ADMIN';
  const [requests, setRequests] = useState<BorrowRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');

  // Detail & Print modal
  const [detail, setDetail] = useState<RequestDetailPayload | null>(null);

  // Reject modal
  const [rejectTarget, setRejectTarget] = useState<BorrowRequest | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [processingAction, setProcessingAction] = useState(false);

  // Cancel confirm
  const [cancelTarget, setCancelTarget] = useState<BorrowRequest | null>(null);

  // Return modal (Admin)
  const [returnTarget, setReturnTarget] = useState<BorrowRequest | null>(null);
  const [returnSelection, setReturnSelection] = useState<
    Record<number, { checked: boolean; condition: 'GOOD' | 'DAMAGED' | 'LOST'; notes: string }>
  >({});
  const [returnTime, setReturnTime] = useState('');
  const [returnNotes, setReturnNotes] = useState('');
  const [returnEvidence, setReturnEvidence] = useState('');

  async function loadRequests() {
    setLoading(true);
    try {
      const res = await apiFetch<{ requests: BorrowRequest[] }>('/api/borrow-requests');
      setRequests(res.requests);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'ไม่สามารถโหลดคำขอยืมได้');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadRequests();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return requests.filter((r) => {
      if (statusFilter && r.status !== statusFilter) return false;
      if (q) {
        const hay = [
          r.request_code,
          r.borrower_name,
          r.borrower_code,
          r.purpose,
          r.department_name,
          ...r.items.map((i) => `${i.asset_code} ${i.equipment_name}`),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [requests, statusFilter, search]);

  async function openDetail(id: number) {
    try {
      const res = await apiFetch<RequestDetailPayload>(`/api/borrow-requests/${id}`);
      setDetail(res);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'ไม่สามารถโหลดรายละเอียดคำขอได้');
    }
  }

  async function handleApprove(reqItem: BorrowRequest, disburseImmediately: boolean) {
    setProcessingAction(true);
    try {
      await apiFetch(`/api/borrow-requests/${reqItem.id}/approve`, {
        method: 'POST',
        body: JSON.stringify({ disburseImmediately }),
      });
      onToast(
        'success',
        disburseImmediately
          ? `อนุมัติและจ่ายอุปกรณ์สำหรับคำขอ ${reqItem.request_code} แล้ว`
          : `อนุมัติคำขอ ${reqItem.request_code} แล้ว (รอผู้ยืมรับอุปกรณ์)`
      );
      await loadRequests();
      onDataChanged();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'ดำเนินการไม่สำเร็จ');
    } finally {
      setProcessingAction(false);
    }
  }

  async function handleDisburse(reqItem: BorrowRequest) {
    setProcessingAction(true);
    try {
      await apiFetch(`/api/borrow-requests/${reqItem.id}/disburse`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      onToast('success', `บันทึกการจ่ายอุปกรณ์ ${reqItem.request_code} แล้ว`);
      await loadRequests();
      onDataChanged();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'จ่ายอุปกรณ์ไม่สำเร็จ');
    } finally {
      setProcessingAction(false);
    }
  }

  async function handleRejectSubmit(e: FormEvent) {
    e.preventDefault();
    if (!rejectTarget) return;
    setProcessingAction(true);
    try {
      await apiFetch(`/api/borrow-requests/${rejectTarget.id}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reason: rejectReason || 'ไม่ผ่านเกณฑ์การอนุมัติ' }),
      });
      onToast('success', `ปฏิเสธคำขอ ${rejectTarget.request_code} แล้ว`);
      setRejectTarget(null);
      setRejectReason('');
      await loadRequests();
      onDataChanged();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'ดำเนินการไม่สำเร็จ');
    } finally {
      setProcessingAction(false);
    }
  }

  async function handleConfirmCancel() {
    if (!cancelTarget) return;
    setProcessingAction(true);
    try {
      await apiFetch(`/api/borrow-requests/${cancelTarget.id}/cancel`, { method: 'POST' });
      onToast('success', `ยกเลิกคำขอ ${cancelTarget.request_code} เรียบร้อยแล้ว`);
      setCancelTarget(null);
      await loadRequests();
      onDataChanged();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'ยกเลิกคำขอไม่สำเร็จ');
    } finally {
      setProcessingAction(false);
    }
  }

  function openReturnModal(reqItem: BorrowRequest) {
    const initial: Record<number, { checked: boolean; condition: 'GOOD' | 'DAMAGED' | 'LOST'; notes: string }> = {};
    for (const item of reqItem.items) {
      if (item.item_status === 'BORROWED') {
        initial[item.id] = { checked: true, condition: 'GOOD', notes: '' };
      }
    }
    const now = new Date(Date.now() - new Date().getTimezoneOffset() * 60000);
    setReturnTime(now.toISOString().slice(0, 16));
    setReturnSelection(initial);
    setReturnNotes('');
    setReturnEvidence('');
    setReturnTarget(reqItem);
  }

  async function handleEvidenceUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const b64 = await fileToCompressedBase64(file, 900);
      setReturnEvidence(b64);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'ไม่สามารถอัปโหลดรูปภาพได้');
    }
  }

  async function handleSubmitReturn(e: FormEvent) {
    e.preventDefault();
    if (!returnTarget) return;
    const selectedItems = Object.entries(returnSelection)
      .filter(([, val]) => val.checked)
      .map(([id, val]) => ({
        borrowItemId: Number(id),
        condition: val.condition,
        notes: val.notes,
      }));

    if (selectedItems.length === 0) {
      onToast('error', 'กรุณาเลือกรายการอุปกรณ์ที่จะรับคืนอย่างน้อย 1 รายการ');
      return;
    }

    setProcessingAction(true);
    try {
      const res = await apiFetch<{ returnCode: string; isPartial: boolean }>(
        `/api/borrow-requests/${returnTarget.id}/return`,
        {
          method: 'POST',
          body: JSON.stringify({
            items: selectedItems,
            returnedAt: returnTime,
            conditionNotes: returnNotes,
            evidenceImage: returnEvidence || null,
          }),
        }
      );
      onToast(
        'success',
        res.isPartial
          ? `บันทึกการคืนบางส่วน (${res.returnCode}) เรียบร้อยแล้ว`
          : `ตรวจรับคืนอุปกรณ์ทั้งหมด (${res.returnCode}) เรียบร้อยแล้ว`
      );
      setReturnTarget(null);
      await loadRequests();
      onDataChanged();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'บันทึกการคืนไม่สำเร็จ');
    } finally {
      setProcessingAction(false);
    }
  }

  const tabs = [
    { key: '', label: 'ทั้งหมด' },
    { key: 'PENDING', label: 'รออนุมัติ' },
    { key: 'APPROVED', label: 'อนุมัติรอรับ' },
    { key: 'BORROWED', label: 'กำลังยืม' },
    { key: 'PARTIAL_RETURN', label: 'คืนบางส่วน' },
    { key: 'OVERDUE', label: 'เกินกำหนด' },
    { key: 'RETURNED', label: 'คืนแล้ว' },
  ];

  return (
    <div className="space-y-5">
      {/* Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 no-print">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {tabs.map((t) => (
              <button
                key={t.key || 'all'}
                type="button"
                onClick={() => setStatusFilter(t.key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  statusFilter === t.key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="relative w-full md:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ค้นหาเลขที่คำขอ, ชื่อผู้ยืม, อุปกรณ์..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden no-print">
        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500">กำลังโหลดรายการคำขอ...</div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center text-sm text-slate-500">ไม่พบรายการคำขอยืม-คืน</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 text-xs">
                <tr>
                  <th className="px-4 py-3 font-medium">เลขที่คำขอ</th>
                  {isAdmin && <th className="px-4 py-3 font-medium">ผู้ขอยืม</th>}
                  <th className="px-4 py-3 font-medium">อุปกรณ์ที่ยืม</th>
                  <th className="px-4 py-3 font-medium">วันยืม - กำหนดคืน</th>
                  <th className="px-4 py-3 font-medium">สถานะ</th>
                  <th className="px-4 py-3 font-medium text-right">การดำเนินการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70 align-top">
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <p className="font-mono text-xs font-semibold text-slate-900">{r.request_code}</p>
                      <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                        {formatThaiDateTime(r.created_at)}
                      </p>
                    </td>
                    {isAdmin && (
                      <td className="px-4 py-3.5">
                        <p className="font-medium text-slate-900">{r.borrower_name}</p>
                        <p className="text-xs text-slate-500">
                          {r.department_name || '-'} {r.borrower_code ? `· ${r.borrower_code}` : ''}
                        </p>
                      </td>
                    )}
                    <td className="px-4 py-3.5 max-w-xs">
                      <ul className="space-y-1 text-xs">
                        {r.items.map((it) => (
                          <li key={it.id} className="text-slate-700">
                            <span className="font-mono text-slate-900">{it.asset_code}</span> · {it.equipment_name}
                          </li>
                        ))}
                      </ul>
                      <p className="text-xs text-slate-500 mt-1 line-clamp-1">{r.purpose}</p>
                    </td>
                    <td className="px-4 py-3.5 text-xs tabular-nums text-slate-600 whitespace-nowrap">
                      <p>ยืม: {formatThaiDateTime(r.borrow_date)}</p>
                      <p className={r.status === 'OVERDUE' ? 'text-red-700 font-semibold mt-0.5' : 'mt-0.5'}>
                        คืน: {formatThaiDateTime(r.due_date)}
                      </p>
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge status={r.status} />
                    </td>
                    <td className="px-4 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => openDetail(r.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>รายละเอียด / พิมพ์</span>
                        </button>

                        {!isAdmin && r.status === 'PENDING' && (
                          <button
                            type="button"
                            onClick={() => setCancelTarget(r)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-md hover:bg-red-100"
                          >
                            <Ban className="w-3.5 h-3.5" />
                            <span>ยกเลิกคำขอ</span>
                          </button>
                        )}

                        {isAdmin && r.status === 'PENDING' && (
                          <>
                            <button
                              type="button"
                              disabled={processingAction}
                              onClick={() => handleApprove(r, true)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800"
                            >
                              <PackageCheck className="w-3.5 h-3.5" />
                              <span>อนุมัติและจ่ายของ</span>
                            </button>
                            <button
                              type="button"
                              disabled={processingAction}
                              onClick={() => handleApprove(r, false)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md hover:bg-emerald-100"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>อนุมัติ</span>
                            </button>
                            <button
                              type="button"
                              disabled={processingAction}
                              onClick={() => setRejectTarget(r)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-md hover:bg-red-100"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>ไม่อนุมัติ</span>
                            </button>
                          </>
                        )}

                        {isAdmin && r.status === 'APPROVED' && (
                          <button
                            type="button"
                            disabled={processingAction}
                            onClick={() => handleDisburse(r)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800"
                          >
                            <PackageCheck className="w-3.5 h-3.5" />
                            <span>จ่ายอุปกรณ์</span>
                          </button>
                        )}

                        {isAdmin && ['BORROWED', 'PARTIAL_RETURN', 'OVERDUE'].includes(r.status) && (
                          <button
                            type="button"
                            onClick={() => openReturnModal(r)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>รับคืนอุปกรณ์</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Reject Reason Modal */}
      {rejectTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 no-print">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 shadow-lg">
            <h3 className="text-lg font-semibold text-slate-900">
              ไม่อนุมัติคำขอ {rejectTarget.request_code}
            </h3>
            <form onSubmit={handleRejectSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">ระบุเหตุผลที่ไม่อนุมัติ</label>
                <textarea
                  required
                  rows={3}
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="เช่น อุปกรณ์ต้องใช้ในงานสอบปฏิบัติวิชาชีพ..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRejectTarget(null)}
                  className="px-4 py-2 text-sm border border-slate-300 rounded-lg text-slate-700"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={processingAction}
                  className="px-4 py-2 text-sm bg-red-600 text-white rounded-lg hover:bg-red-700"
                >
                  ยืนยันไม่อนุมัติ
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Return Modal (Supports Partial Return + Condition + Evidence Photo) */}
      {returnTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 no-print">
          <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full p-6 shadow-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200">
              <div>
                <h3 className="text-lg font-semibold text-slate-900">
                  ตรวจรับคืนอุปกรณ์ ({returnTarget.request_code})
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  ผู้ยืม: {returnTarget.borrower_name} · รองรับการคืนบางส่วนและการแจ้งอุปกรณ์ชำรุด/สูญหาย
                </p>
              </div>
              <button onClick={() => setReturnTarget(null)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitReturn} className="mt-4 space-y-4">
              <div>
                <p className="text-xs font-medium text-slate-700 mb-2">
                  เลือกรายการอุปกรณ์ที่นำมาคืนในครั้งนี้
                </p>
                <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                  {returnTarget.items.map((item) => {
                    if (item.item_status !== 'BORROWED') {
                      return (
                        <div key={item.id} className="p-3 bg-slate-50 flex items-center justify-between text-xs text-slate-500">
                          <span>
                            <span className="font-mono">{item.asset_code}</span> · {item.equipment_name}
                          </span>
                          <StatusBadge status={item.item_status} />
                        </div>
                      );
                    }
                    const sel = returnSelection[item.id] || { checked: false, condition: 'GOOD', notes: '' };
                    return (
                      <div key={item.id} className="p-3.5 space-y-2.5">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <label className="flex items-center gap-2.5 cursor-pointer text-sm">
                            <input
                              type="checkbox"
                              checked={sel.checked}
                              onChange={(e) =>
                                setReturnSelection((prev) => ({
                                  ...prev,
                                  [item.id]: { ...sel, checked: e.target.checked },
                                }))
                              }
                              className="rounded border-slate-300 text-blue-700"
                            />
                            <span className="font-mono text-xs font-semibold text-slate-900">{item.asset_code}</span>
                            <span className="font-medium text-slate-900">{item.equipment_name}</span>
                          </label>

                          {sel.checked && (
                            <select
                              value={sel.condition}
                              onChange={(e) =>
                                setReturnSelection((prev) => ({
                                  ...prev,
                                  [item.id]: {
                                    ...sel,
                                    condition: e.target.value as 'GOOD' | 'DAMAGED' | 'LOST',
                                  },
                                }))
                              }
                              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                            >
                              <option value="GOOD">สภาพปกติ (พร้อมใช้งาน)</option>
                              <option value="DAMAGED">ชำรุด (ส่งซ่อมอัตโนมัติ)</option>
                              <option value="LOST">สูญหาย (จำหน่ายออก)</option>
                            </select>
                          )}
                        </div>

                        {sel.checked && sel.condition !== 'GOOD' && (
                          <input
                            type="text"
                            required
                            value={sel.notes}
                            onChange={(e) =>
                              setReturnSelection((prev) => ({
                                ...prev,
                                [item.id]: { ...sel, notes: e.target.value },
                              }))
                            }
                            placeholder="ระบุรายละเอียดความเสียหายหรือสาเหตุการสูญหาย..."
                            className="w-full px-3 py-1.5 text-xs border border-red-300 rounded-md bg-red-50/40"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">วันและเวลาที่รับคืนจริง</label>
                  <input
                    type="datetime-local"
                    required
                    value={returnTime}
                    onChange={(e) => setReturnTime(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">แนบรูปภาพหลักฐานการคืน (ถ้ามี)</label>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleEvidenceUpload}
                    className="w-full text-xs text-slate-600 border border-slate-300 rounded-lg p-1.5"
                  />
                </div>
              </div>

              {returnEvidence && (
                <div className="border border-slate-200 rounded-lg p-2 bg-slate-50 inline-block">
                  <img src={returnEvidence} alt="หลักฐานการคืน" className="h-24 rounded object-cover" />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">หมายเหตุการตรวจรับ</label>
                <textarea
                  rows={2}
                  value={returnNotes}
                  onChange={(e) => setReturnNotes(e.target.value)}
                  placeholder="บันทึกเพิ่มเติม เช่น อุปกรณ์ครบชุด สายชาร์จและกระเป๋าครบถ้วน"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setReturnTarget(null)}
                  className="px-4 py-2 text-sm border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={processingAction}
                  className="px-5 py-2 text-sm font-medium bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 disabled:opacity-60"
                >
                  {processingAction ? 'กำลังบันทึก...' : 'ยืนยันการรับคืน'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Printable Detail & Borrow/Return Slip Modal */}
      {detail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 print:static print:bg-white print:p-0">
          <div className="bg-white border border-slate-200 rounded-xl max-w-3xl w-full p-8 shadow-lg max-h-[92vh] overflow-y-auto print:border-0 print:shadow-none print:max-h-none">
            <div className="flex items-start justify-between pb-4 border-b border-slate-200">
              <div>
                <p className="text-xs font-medium text-slate-500">วิทยาลัยการอาชีพวิเชียรบุรี · งานศูนย์ข้อมูลและสารสนเทศ</p>
                <h3 className="text-xl font-semibold text-slate-900 mt-0.5">
                  ใบคำขอยืม-คืนอุปกรณ์สารสนเทศ ({detail.request.request_code})
                </h3>
              </div>
              <div className="flex items-center gap-2 no-print">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-blue-700 text-white rounded-lg hover:bg-blue-800"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>พิมพ์เอกสาร / PDF</span>
                </button>
                <button onClick={() => setDetail(null)} className="text-slate-400 hover:text-slate-700 p-1">
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-4 text-sm">
              <div>
                <p className="text-xs text-slate-500">ผู้ขอยืม</p>
                <p className="font-medium text-slate-900">{detail.request.borrower_name}</p>
                <p className="text-xs text-slate-600">
                  รหัส: {detail.request.borrower_code || '-'} · โทร: {detail.request.borrower_phone || '-'}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">แผนกวิชา / หน่วยงาน</p>
                <p className="font-medium text-slate-900">{detail.request.department_name || '-'}</p>
                <div className="mt-1">
                  <StatusBadge status={detail.request.status} />
                </div>
              </div>
              <div>
                <p className="text-xs text-slate-500">วันที่ยืม / วันที่รับของจริง</p>
                <p className="tabular-nums text-slate-900">{formatThaiDateTime(detail.request.borrow_date)}</p>
                {detail.request.disbursed_at && (
                  <p className="text-xs text-slate-500 tabular-nums">
                    จ่ายของเมื่อ: {formatThaiDateTime(detail.request.disbursed_at)}
                  </p>
                )}
              </div>
              <div>
                <p className="text-xs text-slate-500">กำหนดคืน / วันที่คืนเสร็จสิ้น</p>
                <p className="tabular-nums text-slate-900">{formatThaiDateTime(detail.request.due_date)}</p>
                {detail.request.returned_at && (
                  <p className="text-xs text-emerald-700 tabular-nums">
                    คืนครบเมื่อ: {formatThaiDateTime(detail.request.returned_at)}
                  </p>
                )}
              </div>
              <div className="col-span-2">
                <p className="text-xs text-slate-500">วัตถุประสงค์การใช้งาน</p>
                <p className="text-slate-800">{detail.request.purpose}</p>
                {detail.request.rejected_reason && (
                  <p className="text-xs text-red-700 mt-1">เหตุผลที่ไม่อนุมัติ: {detail.request.rejected_reason}</p>
                )}
              </div>
            </div>

            <div className="mt-6">
              <h4 className="text-sm font-semibold text-slate-900 mb-2">รายการอุปกรณ์ ({detail.items.length} รายการ)</h4>
              <table className="w-full text-xs text-left border border-slate-200">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-2 font-medium">รหัสครุภัณฑ์</th>
                    <th className="px-3 py-2 font-medium">ชื่ออุปกรณ์</th>
                    <th className="px-3 py-2 font-medium">สถานที่เก็บ</th>
                    <th className="px-3 py-2 font-medium">สถานะรายการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {detail.items.map((it) => (
                    <tr key={it.id}>
                      <td className="px-3 py-2 font-mono">{it.asset_code}</td>
                      <td className="px-3 py-2">{it.equipment_name}</td>
                      <td className="px-3 py-2">{it.storage_location || '-'}</td>
                      <td className="px-3 py-2">
                        <StatusBadge status={it.item_status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {detail.returns.length > 0 && (
              <div className="mt-6 space-y-3">
                <h4 className="text-sm font-semibold text-slate-900">ประวัติการรับคืนอุปกรณ์</h4>
                {detail.returns.map((ret) => (
                  <div key={ret.id} className="border border-slate-200 rounded-lg p-3.5 text-xs space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-semibold">{ret.return_code}</span>
                      <span className="tabular-nums text-slate-500">
                        รับคืนโดย {ret.receiver_name} เมื่อ {formatThaiDateTime(ret.returned_at)}
                      </span>
                    </div>
                    {ret.condition_notes && <p className="text-slate-700">หมายเหตุ: {ret.condition_notes}</p>}
                    {ret.evidence_image && (
                      <img src={ret.evidence_image} alt="หลักฐานการรับคืน" className="h-28 rounded border border-slate-200" />
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Print Signatures */}
            <div className="mt-10 pt-6 border-t border-slate-200 grid grid-cols-3 gap-6 text-center text-xs text-slate-700">
              <div>
                <div className="h-10 border-b border-dotted border-slate-400" />
                <p className="mt-2 font-medium">({detail.request.borrower_name})</p>
                <p className="text-slate-500">ผู้ขอยืมอุปกรณ์</p>
              </div>
              <div>
                <div className="h-10 border-b border-dotted border-slate-400" />
                <p className="mt-2 font-medium">({detail.request.approver_name || '....................................'})</p>
                <p className="text-slate-500">ผู้อนุมัติ / ผู้จ่ายอุปกรณ์</p>
              </div>
              <div>
                <div className="h-10 border-b border-dotted border-slate-400" />
                <p className="mt-2 font-medium">(....................................)</p>
                <p className="text-slate-500">ผู้ตรวจรับคืนอุปกรณ์</p>
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(cancelTarget)}
        title="ยืนยันการยกเลิกคำขอยืม"
        message={cancelTarget ? `ต้องการยกเลิกคำขอยืมเลขที่ ${cancelTarget.request_code} ใช่หรือไม่?` : ''}
        confirmLabel="ยืนยันยกเลิกคำขอ"
        danger
        loading={processingAction}
        onConfirm={handleConfirmCancel}
        onCancel={() => setCancelTarget(null)}
      />
    </div>
  );
}
