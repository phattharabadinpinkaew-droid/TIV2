import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Search,
  Plus,
  QrCode,
  Upload,
  Download,
  ShoppingBag,
  Trash2,
  Edit3,
  Eye,
  X,
  Laptop,
  Printer,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { apiFetch, fileToCompressedBase64, formatThaiDateTime } from '../lib/api.ts';
import type { Category, Equipment, EquipmentStatus, User } from '../types.ts';
import { StatusBadge } from './StatusBadge.tsx';
import { ConfirmModal } from './ConfirmModal.tsx';

const PRESET_IMAGES = [
  { label: 'โน้ตบุ๊ก (Laptop)', url: '/src/assets/images/equip_laptop_1796111520600.jpg' },
  { label: 'โปรเจกเตอร์ (Projector)', url: '/src/assets/images/equip_projector_1796111520893.jpg' },
  { label: 'กล้องถ่ายภาพ (Camera)', url: '/src/assets/images/equip_camera_1796111521424.jpg' },
  { label: 'อุปกรณ์เครือข่าย (Network)', url: '/src/assets/images/equip_network_kit_1796111521977.jpg' },
  { label: 'แท็บเล็ต (Tablet)', url: '/src/assets/images/equip_tablet_1796111522793.jpg' },
];

interface EquipmentDetailPayload {
  equipment: Equipment;
  qrDataUrl: string;
  borrowHistory: Array<{
    request_id: number;
    request_code: string;
    borrow_date: string;
    due_date: string;
    request_status: string;
    item_status: string;
    returned_at: string | null;
    borrower_name: string;
    department_name: string | null;
  }>;
  maintenanceHistory: Array<{
    id: number;
    issue_description: string;
    maintenance_status: string;
    started_at: string;
    completed_at: string | null;
    technician: string | null;
  }>;
}

export function EquipmentCatalogView({
  user,
  mode,
  cartIds,
  onToggleCart,
  onClearCart,
  onToast,
  onBorrowSuccess,
}: {
  user: User;
  mode: 'catalog' | 'admin';
  cartIds: number[];
  onToggleCart: (id: number) => void;
  onClearCart: () => void;
  onToast: (type: 'success' | 'error', msg: string) => void;
  onBorrowSuccess: () => void;
}) {
  const isAdmin = user.role === 'ADMIN';
  const [equipment, setEquipment] = useState<Equipment[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  // QR lookup input
  const [qrScanModalOpen, setQrScanModalOpen] = useState(false);
  const [qrInput, setQrInput] = useState('');

  // Detail modal
  const [detailData, setDetailData] = useState<EquipmentDetailPayload | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Borrow Request modal
  const [borrowModalOpen, setBorrowModalOpen] = useState(false);
  const [borrowDate, setBorrowDate] = useState(() => {
    const now = new Date(Date.now() - new Date().getTimezoneOffset() * 60000);
    return now.toISOString().slice(0, 16);
  });
  const [dueDate, setDueDate] = useState(() => {
    const tomorrow = new Date(Date.now() + 86400000 - new Date().getTimezoneOffset() * 60000);
    return tomorrow.toISOString().slice(0, 16);
  });
  const [purpose, setPurpose] = useState('');
  const [submittingBorrow, setSubmittingBorrow] = useState(false);

  // Admin Create/Edit modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<Equipment | null>(null);
  const [fAssetCode, setFAssetCode] = useState('');
  const [fName, setFName] = useState('');
  const [fCategoryId, setFCategoryId] = useState('');
  const [fBrand, setFBrand] = useState('');
  const [fModel, setFModel] = useState('');
  const [fSerial, setFSerial] = useState('');
  const [fLocation, setFLocation] = useState('');
  const [fAcquired, setFAcquired] = useState('');
  const [fStatus, setFStatus] = useState<EquipmentStatus>('AVAILABLE');
  const [fDesc, setFDesc] = useState('');
  const [fNotes, setFNotes] = useState('');
  const [fImage, setFImage] = useState('');
  const [savingEq, setSavingEq] = useState(false);

  // Delete confirm
  const [deleteTarget, setDeleteTarget] = useState<Equipment | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Bulk import modal
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkPreview, setBulkPreview] = useState<Array<Record<string, unknown>>>([]);
  const [importingBulk, setImportingBulk] = useState(false);

  async function loadData() {
    setLoading(true);
    try {
      const [eqRes, catRes] = await Promise.all([
        apiFetch<{ equipment: Equipment[] }>('/api/equipment'),
        apiFetch<{ categories: Category[] }>('/api/categories'),
      ]);
      setEquipment(eqRes.equipment);
      setCategories(catRes.categories);
      if (!fCategoryId && catRes.categories.length > 0) {
        setFCategoryId(String(catRes.categories[0].id));
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'ไม่สามารถโหลดรายการอุปกรณ์ได้');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return equipment.filter((item) => {
      if (categoryFilter && String(item.category_id) !== categoryFilter) return false;
      if (statusFilter && item.status !== statusFilter) return false;
      if (q) {
        const hay = [
          item.asset_code,
          item.name,
          item.brand,
          item.model,
          item.serial_number,
          item.storage_location,
          item.category_name,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [equipment, search, categoryFilter, statusFilter]);

  const cartItems = useMemo(
    () => equipment.filter((e) => cartIds.includes(e.id) && e.status === 'AVAILABLE'),
    [equipment, cartIds]
  );

  async function openDetail(id: number) {
    setDetailLoading(true);
    try {
      const res = await apiFetch<EquipmentDetailPayload>(`/api/equipment/${id}`);
      setDetailData(res);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'ไม่สามารถโหลดรายละเอียดอุปกรณ์ได้');
    } finally {
      setDetailLoading(false);
    }
  }

  function handleQrLookup(e: FormEvent) {
    e.preventDefault();
    const raw = qrInput.trim();
    if (!raw) return;
    let targetCode = raw;
    try {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.asset_code) targetCode = String(parsed.asset_code);
    } catch {
      // plain asset code string
    }
    const found = equipment.find((eq) => eq.asset_code.toLowerCase() === targetCode.toLowerCase());
    if (!found) {
      onToast('error', `ไม่พบครุภัณฑ์รหัส ${targetCode} ในระบบ`);
      return;
    }
    setQrScanModalOpen(false);
    setQrInput('');
    openDetail(found.id);
  }

  async function handleSubmitBorrow(e: FormEvent) {
    e.preventDefault();
    if (cartItems.length === 0) {
      onToast('error', 'กรุณาเลือกอุปกรณ์ที่พร้อมให้ยืมอย่างน้อย 1 รายการ');
      return;
    }
    setSubmittingBorrow(true);
    try {
      const res = await apiFetch<{ id: number; request_code: string }>('/api/borrow-requests', {
        method: 'POST',
        body: JSON.stringify({
          equipmentIds: cartItems.map((c) => c.id),
          borrowDate,
          dueDate,
          purpose,
        }),
      });
      onToast('success', `ส่งคำขอยืม ${res.request_code} เรียบร้อยแล้ว`);
      setBorrowModalOpen(false);
      setPurpose('');
      onClearCart();
      await loadData();
      onBorrowSuccess();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'ส่งคำขอยืมไม่สำเร็จ');
    } finally {
      setSubmittingBorrow(false);
    }
  }

  function openCreateModal() {
    setEditingItem(null);
    setFAssetCode('');
    setFName('');
    setFCategoryId(categories[0] ? String(categories[0].id) : '');
    setFBrand('');
    setFModel('');
    setFSerial('');
    setFLocation('');
    setFAcquired(new Date().toISOString().slice(0, 10));
    setFStatus('AVAILABLE');
    setFDesc('');
    setFNotes('');
    setFImage('');
    setFormOpen(true);
  }

  function openEditModal(item: Equipment) {
    setEditingItem(item);
    setFAssetCode(item.asset_code);
    setFName(item.name);
    setFCategoryId(String(item.category_id));
    setFBrand(item.brand || '');
    setFModel(item.model || '');
    setFSerial(item.serial_number || '');
    setFLocation(item.storage_location || '');
    setFAcquired(item.acquired_date || '');
    setFStatus(item.status);
    setFDesc(item.description || '');
    setFNotes(item.notes || '');
    setFImage(item.image_url || '');
    setFormOpen(true);
  }

  async function handleImageUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await fileToCompressedBase64(file, 800);
      setFImage(dataUrl);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'ไม่สามารถอ่านรูปภาพได้');
    }
  }

  async function handleSaveEquipment(e: FormEvent) {
    e.preventDefault();
    setSavingEq(true);
    try {
      const payload = {
        asset_code: fAssetCode,
        name: fName,
        category_id: Number(fCategoryId),
        brand: fBrand,
        model: fModel,
        serial_number: fSerial,
        storage_location: fLocation,
        acquired_date: fAcquired,
        status: fStatus,
        description: fDesc,
        notes: fNotes,
        image_url: fImage || null,
      };
      if (editingItem) {
        await apiFetch(`/api/equipment/${editingItem.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        onToast('success', 'แก้ไขข้อมูลอุปกรณ์เรียบร้อยแล้ว');
      } else {
        await apiFetch('/api/equipment', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onToast('success', 'เพิ่มอุปกรณ์ใหม่เรียบร้อยแล้ว');
      }
      setFormOpen(false);
      await loadData();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'บันทึกข้อมูลอุปกรณ์ไม่สำเร็จ');
    } finally {
      setSavingEq(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiFetch(`/api/equipment/${deleteTarget.id}`, { method: 'DELETE' });
      onToast('success', `ลบอุปกรณ์ ${deleteTarget.asset_code} เรียบร้อยแล้ว`);
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'ไม่สามารถลบอุปกรณ์ได้');
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  function downloadImportTemplate() {
    const sample = [
      {
        asset_code: 'WIC-NB-099',
        name: 'โน้ตบุ๊กตัวอย่าง Dell Vostro 3520',
        category_code: 'LAPTOP',
        brand: 'Dell',
        model: 'Vostro 3520',
        serial_number: 'SN-SAMPLE-001',
        storage_location: 'ตู้ A1 - ศูนย์ IT',
        acquired_date: '2026-01-15',
        status: 'AVAILABLE',
        description: 'อุปกรณ์ตัวอย่างสำหรับนำเข้าจาก Excel',
        notes: '',
      },
    ];
    const ws = XLSX.utils.json_to_sheet(sample);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'EquipmentTemplate');
    XLSX.writeFile(wb, 'wic_equipment_import_template.xlsx');
  }

  async function handleBulkFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf);
      const firstSheet = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet);
      setBulkPreview(rows);
    } catch {
      onToast('error', 'ไม่สามารถอ่านไฟล์ Excel/CSV ได้ กรุณาตรวจสอบรูปแบบไฟล์');
    }
  }

  async function handleSubmitBulk() {
    if (bulkPreview.length === 0) return;
    setImportingBulk(true);
    try {
      const res = await apiFetch<{ inserted: number; skipped: Array<{ asset_code: string; reason: string }> }>(
        '/api/equipment/bulk',
        {
          method: 'POST',
          body: JSON.stringify({ items: bulkPreview }),
        }
      );
      onToast(
        'success',
        `นำเข้าอุปกรณ์สำเร็จ ${res.inserted} รายการ${res.skipped.length > 0 ? ` (ข้าม ${res.skipped.length} รายการ)` : ''}`
      );
      setBulkOpen(false);
      setBulkPreview([]);
      await loadData();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'นำเข้าข้อมูลไม่สำเร็จ');
    } finally {
      setImportingBulk(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ค้นหาชื่อ, รหัสครุภัณฑ์, Serial, ยี่ห้อ..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            <option value="">ทุกประเภทอุปกรณ์</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name_th}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            <option value="">ทุกสถานะ</option>
            <option value="AVAILABLE">พร้อมให้ยืม</option>
            <option value="PENDING">รออนุมัติ</option>
            <option value="BORROWED">ถูกยืม</option>
            <option value="OVERDUE">เกินกำหนดคืน</option>
            <option value="MAINTENANCE">อยู่ระหว่างซ่อม</option>
            <option value="DAMAGED">ชำรุด</option>
            <option value="RETIRED">เลิกใช้งาน</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setQrScanModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
          >
            <QrCode className="w-4 h-4" />
            <span>ค้นหาด้วย QR / รหัส</span>
          </button>

          {cartItems.length > 0 && (
            <button
              type="button"
              onClick={() => setBorrowModalOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap"
            >
              <ShoppingBag className="w-4 h-4" />
              <span>ส่งคำขอยืม ({cartItems.length})</span>
            </button>
          )}

          {isAdmin && mode === 'admin' && (
            <>
              <button
                type="button"
                onClick={() => setBulkOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
              >
                <Upload className="w-4 h-4" />
                <span>นำเข้า Excel</span>
              </button>
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>เพิ่มอุปกรณ์</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Equipment List / Catalog */}
      {loading ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-64 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
          <p className="text-sm text-slate-500">ไม่พบอุปกรณ์ที่ตรงกับเงื่อนไขการค้นหา</p>
          {isAdmin && mode === 'admin' && (
            <button
              type="button"
              onClick={openCreateModal}
              className="mt-3 px-4 py-2 text-sm font-medium text-blue-700 border border-blue-200 rounded-lg hover:bg-blue-50"
            >
              เพิ่มอุปกรณ์ชิ้นแรก
            </button>
          )}
        </div>
      ) : mode === 'admin' && isAdmin ? (
        /* High-Density Admin Table View */
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 text-xs">
                <tr>
                  <th className="px-4 py-3 font-medium">รหัสครุภัณฑ์</th>
                  <th className="px-4 py-3 font-medium">ชื่ออุปกรณ์</th>
                  <th className="px-4 py-3 font-medium">ประเภท</th>
                  <th className="px-4 py-3 font-medium">ยี่ห้อ / รุ่น</th>
                  <th className="px-4 py-3 font-medium">สถานที่เก็บ</th>
                  <th className="px-4 py-3 font-medium">สถานะ</th>
                  <th className="px-4 py-3 font-medium text-right">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono text-xs font-medium text-slate-900 whitespace-nowrap">
                      {item.asset_code}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{item.name}</p>
                      {item.serial_number && (
                        <p className="text-xs text-slate-500 font-mono">S/N: {item.serial_number}</p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{item.category_name}</td>
                    <td className="px-4 py-3 text-slate-600">
                      {[item.brand, item.model].filter(Boolean).join(' ') || '-'}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{item.storage_location || '-'}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={item.status} />
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openDetail(item.id)}
                          className="p-1.5 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded-md"
                          title="ดูรายละเอียด & QR Code"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(item)}
                          className="p-1.5 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded-md"
                          title="แก้ไขข้อมูล"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(item)}
                          className="p-1.5 text-slate-600 hover:text-red-700 hover:bg-red-50 rounded-md"
                          title="ลบอุปกรณ์"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Clean Catalog Cards for Borrowing */
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((item) => {
            const inCart = cartIds.includes(item.id);
            const canBorrow = item.status === 'AVAILABLE';
            return (
              <div
                key={item.id}
                className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between"
              >
                <div>
                  <div className="aspect-[4/3] bg-slate-100 relative overflow-hidden border-b border-slate-100">
                    {item.image_url ? (
                      <img
                        src={item.image_url}
                        alt={item.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center text-slate-400">
                        <Laptop className="w-10 h-10 mb-1" />
                        <span className="text-xs font-mono">{item.asset_code}</span>
                      </div>
                    )}
                  </div>
                  <div className="p-5">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-base font-semibold text-slate-900 leading-snug">{item.name}</h3>
                    </div>
                    <p className="mt-1 text-xs text-slate-500 font-mono">
                      {item.asset_code} · {item.category_name}
                    </p>
                    <p className="mt-2 text-xs text-slate-600 line-clamp-2">
                      {item.description || [item.brand, item.model].filter(Boolean).join(' ') || 'อุปกรณ์มาตรฐานศูนย์ IT'}
                    </p>
                    <div className="mt-3 flex items-center justify-between gap-2">
                      <StatusBadge status={item.status} />
                      <span className="text-xs text-slate-500 truncate">{item.storage_location || '-'}</span>
                    </div>
                  </div>
                </div>

                <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => openDetail(item.id)}
                    className="text-xs font-medium text-slate-700 hover:text-blue-700 whitespace-nowrap"
                  >
                    รายละเอียด / QR
                  </button>
                  <button
                    type="button"
                    disabled={!canBorrow}
                    onClick={() => onToggleCart(item.id)}
                    className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                      !canBorrow
                        ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                        : inCart
                        ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                        : 'bg-blue-700 text-white hover:bg-blue-800'
                    }`}
                  >
                    {!canBorrow ? 'ไม่พร้อมให้ยืม' : inCart ? 'เลือกแล้ว (คลิกเพื่อนำออก)' : '+ เลือกยืมอุปกรณ์'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* QR Quick Lookup Modal */}
      {qrScanModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 shadow-lg">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-lg font-semibold text-slate-900">ค้นหาอุปกรณ์จาก QR Code / รหัส</h3>
              <button onClick={() => setQrScanModalOpen(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm text-slate-600 mb-4">
              ใช้เครื่องสแกนบาร์โค้ด/QR ยิงที่ป้ายครุภัณฑ์ หรือกรอกรหัสครุภัณฑ์ เช่น <span className="font-mono">WIC-NB-001</span>
            </p>
            <form onSubmit={handleQrLookup} className="space-y-4">
              <input
                type="text"
                autoFocus
                value={qrInput}
                onChange={(e) => setQrInput(e.target.value)}
                placeholder="สแกน QR หรือพิมพ์รหัสครุภัณฑ์..."
                className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setQrScanModalOpen(false)}
                  className="px-4 py-2 text-sm border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50"
                >
                  ปิด
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm bg-blue-700 text-white rounded-lg hover:bg-blue-800"
                >
                  ค้นหาครุภัณฑ์
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Borrow Request Cart Modal */}
      {borrowModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-xl w-full p-6 shadow-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200">
              <h3 className="text-lg font-semibold text-slate-900">ยืนยันคำขอยืมอุปกรณ์ IT</h3>
              <button onClick={() => setBorrowModalOpen(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitBorrow} className="mt-4 space-y-4">
              <div>
                <p className="text-xs font-medium text-slate-500 mb-2">
                  อุปกรณ์ที่เลือก ({cartItems.length} รายการ)
                </p>
                <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                  {cartItems.map((item) => (
                    <div key={item.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-sm">
                      <div>
                        <p className="font-medium text-slate-900">{item.name}</p>
                        <p className="text-xs text-slate-500 font-mono">{item.asset_code}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onToggleCart(item.id)}
                        className="text-xs text-red-600 hover:text-red-700 whitespace-nowrap"
                      >
                        นำออก
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">วันและเวลาที่ต้องการยืม</label>
                  <input
                    type="datetime-local"
                    required
                    value={borrowDate}
                    onChange={(e) => setBorrowDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">วันและเวลาที่กำหนดคืน</label>
                  <input
                    type="datetime-local"
                    required
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">วัตถุประสงค์ในการใช้งาน</label>
                <textarea
                  required
                  rows={3}
                  value={purpose}
                  onChange={(e) => setPurpose(e.target.value)}
                  placeholder="ระบุรายวิชา กิจกรรม หรือสถานที่ใช้งาน เช่น ใช้ประกอบการสอนห้อง 302..."
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setBorrowModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={submittingBorrow}
                  className="px-5 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-60"
                >
                  {submittingBorrow ? 'กำลังส่งคำขอ...' : 'ยืนยันส่งคำขอยืม'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Equipment Detail & QR Code Modal */}
      {(detailData || detailLoading) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-3xl w-full p-6 shadow-lg max-h-[90vh] overflow-y-auto">
            {detailLoading || !detailData ? (
              <div className="py-16 text-center text-sm text-slate-500">กำลังโหลดข้อมูลอุปกรณ์...</div>
            ) : (
              <div>
                <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200">
                  <div>
                    <p className="text-xs font-mono text-blue-700">{detailData.equipment.asset_code}</p>
                    <h3 className="text-xl font-semibold text-slate-900 mt-0.5">{detailData.equipment.name}</h3>
                    <p className="text-xs text-slate-500 mt-1">
                      {detailData.equipment.category_name} · สถานที่เก็บ: {detailData.equipment.storage_location || '-'}
                    </p>
                  </div>
                  <button
                    onClick={() => setDetailData(null)}
                    className="text-slate-400 hover:text-slate-700 no-print"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="mt-5 grid md:grid-cols-12 gap-6">
                  <div className="md:col-span-4 space-y-4">
                    <div className="border border-slate-200 rounded-lg p-4 text-center bg-slate-50">
                      <img
                        src={detailData.qrDataUrl}
                        alt={`QR Code ${detailData.equipment.asset_code}`}
                        className="w-40 h-40 mx-auto bg-white p-2 rounded border border-slate-200"
                      />
                      <p className="mt-2 font-mono text-xs font-semibold text-slate-900">
                        {detailData.equipment.asset_code}
                      </p>
                      <p className="text-[11px] text-slate-500">วิทยาลัยการอาชีพวิเชียรบุรี</p>
                      <button
                        type="button"
                        onClick={() => window.print()}
                        className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100 no-print"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>พิมพ์ป้าย QR Code</span>
                      </button>
                    </div>
                  </div>

                  <div className="md:col-span-8 space-y-4">
                    <div className="grid grid-cols-2 gap-3 text-sm border border-slate-200 rounded-lg p-4">
                      <div>
                        <span className="text-xs text-slate-500 block">สถานะปัจจุบัน</span>
                        <div className="mt-1">
                          <StatusBadge status={detailData.equipment.status} />
                        </div>
                      </div>
                      <div>
                        <span className="text-xs text-slate-500 block">ยี่ห้อ / รุ่น</span>
                        <span className="font-medium text-slate-900">
                          {[detailData.equipment.brand, detailData.equipment.model].filter(Boolean).join(' ') || '-'}
                        </span>
                      </div>
                      <div>
                        <span className="text-xs text-slate-500 block">Serial Number</span>
                        <span className="font-mono text-xs text-slate-900">
                          {detailData.equipment.serial_number || '-'}
                        </span>
                      </div>
                      <div>
                        <span className="text-xs text-slate-500 block">วันที่รับเข้าระบบ</span>
                        <span className="tabular-nums text-slate-900">
                          {detailData.equipment.acquired_date || '-'}
                        </span>
                      </div>
                      <div className="col-span-2">
                        <span className="text-xs text-slate-500 block">รายละเอียด</span>
                        <span className="text-slate-700">{detailData.equipment.description || '-'}</span>
                      </div>
                    </div>

                    <div>
                      <h4 className="text-sm font-semibold text-slate-900 mb-2">ประวัติการยืมล่าสุด</h4>
                      {detailData.borrowHistory.length === 0 ? (
                        <p className="text-xs text-slate-500">ยังไม่เคยถูกยืม</p>
                      ) : (
                        <div className="border border-slate-200 rounded-lg overflow-hidden">
                          <table className="w-full text-xs text-left">
                            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                              <tr>
                                <th className="px-3 py-2 font-medium">เลขที่คำขอ</th>
                                <th className="px-3 py-2 font-medium">ผู้ยืม</th>
                                <th className="px-3 py-2 font-medium">กำหนดคืน</th>
                                <th className="px-3 py-2 font-medium">สถานะ</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {detailData.borrowHistory.map((h) => (
                                <tr key={h.request_id}>
                                  <td className="px-3 py-2 font-mono">{h.request_code}</td>
                                  <td className="px-3 py-2">{h.borrower_name}</td>
                                  <td className="px-3 py-2 tabular-nums">{formatThaiDateTime(h.due_date)}</td>
                                  <td className="px-3 py-2">
                                    <StatusBadge status={h.item_status} />
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Admin Add/Edit Equipment Modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full p-6 shadow-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200">
              <h3 className="text-lg font-semibold text-slate-900">
                {editingItem ? 'แก้ไขข้อมูลอุปกรณ์ IT' : 'เพิ่มอุปกรณ์ IT ใหม่'}
              </h3>
              <button onClick={() => setFormOpen(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEquipment} className="mt-4 space-y-4">
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">รหัสครุภัณฑ์ (Asset Code) *</label>
                  <input
                    type="text"
                    required
                    value={fAssetCode}
                    onChange={(e) => setFAssetCode(e.target.value)}
                    placeholder="เช่น WIC-NB-004"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">ประเภทอุปกรณ์ *</label>
                  <select
                    required
                    value={fCategoryId}
                    onChange={(e) => setFCategoryId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name_th}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">ชื่ออุปกรณ์ *</label>
                <input
                  type="text"
                  required
                  value={fName}
                  onChange={(e) => setFName(e.target.value)}
                  placeholder="เช่น โน้ตบุ๊ก Dell Latitude 5440"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">ยี่ห้อ</label>
                  <input
                    type="text"
                    value={fBrand}
                    onChange={(e) => setFBrand(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">รุ่น</label>
                  <input
                    type="text"
                    value={fModel}
                    onChange={(e) => setFModel(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Serial Number</label>
                  <input
                    type="text"
                    value={fSerial}
                    onChange={(e) => setFSerial(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">สถานที่จัดเก็บ</label>
                  <input
                    type="text"
                    value={fLocation}
                    onChange={(e) => setFLocation(e.target.value)}
                    placeholder="เช่น ตู้ A1 - ศูนย์ IT"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">วันที่รับเข้าระบบ</label>
                  <input
                    type="date"
                    value={fAcquired}
                    onChange={(e) => setFAcquired(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">สถานะอุปกรณ์</label>
                  <select
                    value={fStatus}
                    onChange={(e) => setFStatus(e.target.value as EquipmentStatus)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="AVAILABLE">AVAILABLE (พร้อมให้ยืม)</option>
                    <option value="MAINTENANCE">MAINTENANCE (อยู่ระหว่างซ่อม)</option>
                    <option value="DAMAGED">DAMAGED (ชำรุด)</option>
                    <option value="RETIRED">RETIRED (เลิกใช้งาน)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">รูปภาพอุปกรณ์ (อัปโหลดหรือเลือกรูปมาตรฐาน)</label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleImageUpload}
                    className="text-xs text-slate-600"
                  />
                  <select
                    value={PRESET_IMAGES.some((p) => p.url === fImage) ? fImage : ''}
                    onChange={(e) => setFImage(e.target.value)}
                    className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">-- เลือกรูปอุปกรณ์มาตรฐาน --</option>
                    {PRESET_IMAGES.map((p) => (
                      <option key={p.url} value={p.url}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">รายละเอียดสเปค / อุปกรณ์เสริม</label>
                <textarea
                  rows={2}
                  value={fDesc}
                  onChange={(e) => setFDesc(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">หมายเหตุ</label>
                <input
                  type="text"
                  value={fNotes}
                  onChange={(e) => setFNotes(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="px-4 py-2 text-sm border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={savingEq}
                  className="px-5 py-2 text-sm font-medium bg-blue-700 text-white rounded-lg hover:bg-blue-800 disabled:opacity-60"
                >
                  {savingEq ? 'กำลังบันทึก...' : 'บันทึกข้อมูลอุปกรณ์'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Bulk Excel Import Modal */}
      {bulkOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full p-6 shadow-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200">
              <h3 className="text-lg font-semibold text-slate-900">นำเข้าข้อมูลอุปกรณ์จาก Excel / CSV</h3>
              <button onClick={() => setBulkOpen(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="mt-4 space-y-4">
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-sm text-slate-700">
                  <p className="font-medium">1. ดาวน์โหลดไฟล์แม่แบบ Excel (.xlsx)</p>
                  <p className="text-xs text-slate-500">กรอกข้อมูลรหัสครุภัณฑ์ ชื่อ ประเภท ยี่ห้อ รุ่น Serial และสถานที่จัดเก็บ</p>
                </div>
                <button
                  type="button"
                  onClick={downloadImportTemplate}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg hover:bg-slate-100 whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>ดาวน์โหลดแม่แบบ</span>
                </button>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  2. เลือกไฟล์ Excel (.xlsx, .xls) หรือ CSV เพื่อนำเข้า
                </label>
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleBulkFileChange}
                  className="w-full text-sm text-slate-600 border border-slate-300 rounded-lg p-2"
                />
              </div>

              {bulkPreview.length > 0 && (
                <div>
                  <p className="text-xs font-medium text-slate-700 mb-2">
                    พบข้อมูลพร้อมนำเข้า {bulkPreview.length} รายการ (แสดงตัวอย่าง 5 รายการแรก)
                  </p>
                  <div className="border border-slate-200 rounded-lg overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 border-b border-slate-200">
                        <tr>
                          <th className="px-3 py-2">Asset Code</th>
                          <th className="px-3 py-2">ชื่ออุปกรณ์</th>
                          <th className="px-3 py-2">ประเภท</th>
                          <th className="px-3 py-2">สถานที่เก็บ</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {bulkPreview.slice(0, 5).map((r, i) => (
                          <tr key={i}>
                            <td className="px-3 py-2 font-mono">{String(r.asset_code || '-')}</td>
                            <td className="px-3 py-2">{String(r.name || '-')}</td>
                            <td className="px-3 py-2">{String(r.category_code || r.category_name || '-')}</td>
                            <td className="px-3 py-2">{String(r.storage_location || '-')}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setBulkOpen(false)}
                  className="px-4 py-2 text-sm border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  disabled={bulkPreview.length === 0 || importingBulk}
                  onClick={handleSubmitBulk}
                  className="px-5 py-2 text-sm font-medium bg-blue-700 text-white rounded-lg hover:bg-blue-800 disabled:opacity-50"
                >
                  {importingBulk ? 'กำลังนำเข้า...' : `นำเข้า ${bulkPreview.length} รายการ`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="ยืนยันการลบข้อมูลอุปกรณ์"
        message={
          deleteTarget
            ? `ต้องการลบอุปกรณ์ ${deleteTarget.asset_code} (${deleteTarget.name}) ใช่หรือไม่? หากมีประวัติการยืมหรือซ่อมบำรุง ระบบจะป้องกันการลบเพื่อรักษาข้อมูลย้อนหลัง`
            : ''
        }
        confirmLabel="ลบอุปกรณ์"
        danger
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
