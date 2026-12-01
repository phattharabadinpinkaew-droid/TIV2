import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Plus,
  Search,
  Edit3,
  Trash2,
  Download,
  Upload,
  Printer,
  FileSpreadsheet,
  Database,
  Save,
  X,
  BookOpen,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { apiFetch, downloadWithAuth, formatThaiDateTime } from '../lib/api.ts';
import type {
  ActivityLog,
  Category,
  Department,
  Equipment,
  MaintenanceRecord,
  RoleCode,
  SystemSetting,
  User,
} from '../types.ts';
import { StatusBadge } from './StatusBadge.tsx';
import { ConfirmModal } from './ConfirmModal.tsx';

// ============================================================================
// 1. USER MANAGEMENT (ADMIN)
// ============================================================================
export function UsersManagementView({
  onToast,
}: {
  onToast: (type: 'success' | 'error', msg: string) => void;
}) {
  const [users, setUsers] = useState<User[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<User | null>(null);
  const [fUsername, setFUsername] = useState('');
  const [fPassword, setFPassword] = useState('');
  const [fFullName, setFFullName] = useState('');
  const [fPersonCode, setFPersonCode] = useState('');
  const [fEmail, setFEmail] = useState('');
  const [fPhone, setFPhone] = useState('');
  const [fRole, setFRole] = useState<RoleCode>('STUDENT');
  const [fDeptId, setFDeptId] = useState('');
  const [fStatus, setFStatus] = useState<'ACTIVE' | 'SUSPENDED'>('ACTIVE');
  const [saving, setSaving] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const [uRes, dRes] = await Promise.all([
        apiFetch<{ users: User[] }>(`/api/users?search=${encodeURIComponent(search)}&role=${encodeURIComponent(roleFilter)}`),
        apiFetch<{ departments: Department[] }>('/api/departments'),
      ]);
      setUsers(uRes.users);
      setDepartments(dRes.departments);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'ไม่สามารถโหลดรายชื่อผู้ใช้ได้');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [roleFilter]);

  function openCreate() {
    setEditing(null);
    setFUsername('');
    setFPassword('');
    setFFullName('');
    setFPersonCode('');
    setFEmail('');
    setFPhone('');
    setFRole('STUDENT');
    setFDeptId(departments[0] ? String(departments[0].id) : '');
    setFStatus('ACTIVE');
    setModalOpen(true);
  }

  function openEdit(u: User) {
    setEditing(u);
    setFUsername(u.username);
    setFPassword('');
    setFFullName(u.full_name);
    setFPersonCode(u.person_code || '');
    setFEmail(u.email || '');
    setFPhone(u.phone || '');
    setFRole(u.role);
    setFDeptId(u.department_id ? String(u.department_id) : '');
    setFStatus(u.status);
    setModalOpen(true);
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      if (editing) {
        await apiFetch(`/api/users/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            full_name: fFullName,
            person_code: fPersonCode,
            email: fEmail,
            phone: fPhone,
            role: fRole,
            department_id: fDeptId ? Number(fDeptId) : null,
            status: fStatus,
            new_password: fPassword || undefined,
          }),
        });
        onToast('success', 'แก้ไขบัญชีผู้ใช้งานเรียบร้อยแล้ว');
      } else {
        await apiFetch('/api/users', {
          method: 'POST',
          body: JSON.stringify({
            username: fUsername,
            password: fPassword,
            full_name: fFullName,
            person_code: fPersonCode,
            email: fEmail,
            phone: fPhone,
            role: fRole,
            department_id: fDeptId ? Number(fDeptId) : null,
            status: fStatus,
          }),
        });
        onToast('success', 'เพิ่มบัญชีผู้ใช้งานใหม่เรียบร้อยแล้ว');
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'บันทึกข้อมูลผู้ใช้ไม่สำเร็จ');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && load()}
              placeholder="ค้นหาชื่อ, รหัส, Username..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="">ทุกกลุ่มสิทธิ์</option>
            <option value="ADMIN">ผู้ดูแลระบบ (ADMIN)</option>
            <option value="TEACHER">ครู / บุคลากร</option>
            <option value="STUDENT">นักเรียน / นักศึกษา</option>
          </select>
          <button
            type="button"
            onClick={load}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg hover:bg-slate-50"
          >
            ค้นหา
          </button>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>เพิ่มผู้ใช้งาน</span>
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500">กำลังโหลดข้อมูลผู้ใช้...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 text-xs">
                <tr>
                  <th className="px-4 py-3 font-medium">Username</th>
                  <th className="px-4 py-3 font-medium">ชื่อ-นามสกุล</th>
                  <th className="px-4 py-3 font-medium">รหัสประจำตัว</th>
                  <th className="px-4 py-3 font-medium">สิทธิ์การใช้งาน</th>
                  <th className="px-4 py-3 font-medium">แผนกวิชา</th>
                  <th className="px-4 py-3 font-medium">สถานะ</th>
                  <th className="px-4 py-3 font-medium text-right">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono text-xs font-medium text-slate-900">{u.username}</td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{u.full_name}</p>
                      <p className="text-xs text-slate-500">{u.email || u.phone || '-'}</p>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-700">{u.person_code || '-'}</td>
                    <td className="px-4 py-3 text-xs text-slate-700">{u.role_name}</td>
                    <td className="px-4 py-3 text-slate-600">{u.department_name || '-'}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={u.status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => openEdit(u)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>แก้ไข</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 shadow-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200">
              <h3 className="text-lg font-semibold text-slate-900">
                {editing ? `แก้ไขบัญชี ${editing.username}` : 'สร้างบัญชีผู้ใช้งานใหม่'}
              </h3>
              <button onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="mt-4 space-y-3.5">
              {!editing && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Username *</label>
                  <input
                    type="text"
                    required
                    value={fUsername}
                    onChange={(e) => setFUsername(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">ชื่อ-นามสกุล *</label>
                <input
                  type="text"
                  required
                  value={fFullName}
                  onChange={(e) => setFFullName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">สิทธิ์การใช้งาน</label>
                  <select
                    value={fRole}
                    onChange={(e) => setFRole(e.target.value as RoleCode)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="STUDENT">นักเรียน / นักศึกษา</option>
                    <option value="TEACHER">ครู / บุคลากร</option>
                    <option value="ADMIN">ผู้ดูแลระบบ (ADMIN)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">สถานะบัญชี</label>
                  <select
                    value={fStatus}
                    onChange={(e) => setFStatus(e.target.value as 'ACTIVE' | 'SUSPENDED')}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="ACTIVE">ใช้งานปกติ (ACTIVE)</option>
                    <option value="SUSPENDED">ระงับสิทธิ์ (SUSPENDED)</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">รหัสนักศึกษา / บุคลากร</label>
                  <input
                    type="text"
                    value={fPersonCode}
                    onChange={(e) => setFPersonCode(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">แผนกวิชา / หน่วยงาน</label>
                  <select
                    value={fDeptId}
                    onChange={(e) => setFDeptId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">-- ไม่ระบุ --</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name_th}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">เบอร์โทรศัพท์</label>
                  <input
                    type="text"
                    value={fPhone}
                    onChange={(e) => setFPhone(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">อีเมล</label>
                  <input
                    type="email"
                    value={fEmail}
                    onChange={(e) => setFEmail(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {editing ? 'ตั้งรหัสผ่านใหม่ (เว้นว่างหากไม่ต้องการเปลี่ยน)' : 'รหัสผ่าน (อย่างน้อย 6 ตัวอักษร) *'}
                </label>
                <input
                  type="password"
                  required={!editing}
                  minLength={6}
                  value={fPassword}
                  onChange={(e) => setFPassword(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm border border-slate-300 rounded-lg text-slate-700"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-sm font-medium bg-blue-700 text-white rounded-lg hover:bg-blue-800"
                >
                  {saving ? 'กำลังบันทึก...' : 'บันทึก'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 2. CATEGORIES & DEPARTMENTS (ADMIN)
// ============================================================================
export function MasterDataView({
  onToast,
}: {
  onToast: (type: 'success' | 'error', msg: string) => void;
}) {
  const [departments, setDepartments] = useState<Department[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);

  const [deptCode, setDeptCode] = useState('');
  const [deptName, setDeptName] = useState('');
  const [deptBuilding, setDeptBuilding] = useState('');

  const [catCode, setCatCode] = useState('');
  const [catName, setCatName] = useState('');
  const [catDesc, setCatDesc] = useState('');

  async function load() {
    try {
      const [dRes, cRes] = await Promise.all([
        apiFetch<{ departments: Department[] }>('/api/departments'),
        apiFetch<{ categories: Category[] }>('/api/categories'),
      ]);
      setDepartments(dRes.departments);
      setCategories(cRes.categories);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'โหลดข้อมูลพื้นฐานไม่สำเร็จ');
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function handleAddDept(e: FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/departments', {
        method: 'POST',
        body: JSON.stringify({ code: deptCode, name_th: deptName, building: deptBuilding }),
      });
      setDeptCode('');
      setDeptName('');
      setDeptBuilding('');
      onToast('success', 'เพิ่มแผนกวิชา/หน่วยงานเรียบร้อย');
      await load();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'เพิ่มแผนกไม่สำเร็จ');
    }
  }

  async function handleDeleteDept(id: number) {
    try {
      await apiFetch(`/api/departments/${id}`, { method: 'DELETE' });
      onToast('success', 'ลบแผนกวิชาเรียบร้อย');
      await load();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'ลบแผนกไม่สำเร็จ');
    }
  }

  async function handleAddCat(e: FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/categories', {
        method: 'POST',
        body: JSON.stringify({ code: catCode, name_th: catName, description: catDesc }),
      });
      setCatCode('');
      setCatName('');
      setCatDesc('');
      onToast('success', 'เพิ่มประเภทอุปกรณ์เรียบร้อย');
      await load();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'เพิ่มประเภทอุปกรณ์ไม่สำเร็จ');
    }
  }

  async function handleDeleteCat(id: number) {
    try {
      await apiFetch(`/api/categories/${id}`, { method: 'DELETE' });
      onToast('success', 'ลบประเภทอุปกรณ์เรียบร้อย');
      await load();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'ลบประเภทอุปกรณ์ไม่สำเร็จ');
    }
  }

  return (
    <div className="grid lg:grid-cols-2 gap-6">
      {/* Categories */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div>
          <h3 className="text-base font-semibold text-slate-900">ประเภทอุปกรณ์ IT</h3>
          <p className="text-xs text-slate-500">จัดการหมวดหมู่ครุภัณฑ์สำหรับจัดกลุ่มและออกรายงาน</p>
        </div>
        <form onSubmit={handleAddCat} className="grid grid-cols-12 gap-2">
          <input
            type="text"
            required
            placeholder="รหัส (เช่น AUDIO)"
            value={catCode}
            onChange={(e) => setCatCode(e.target.value)}
            className="col-span-4 px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
          />
          <input
            type="text"
            required
            placeholder="ชื่อประเภทอุปกรณ์"
            value={catName}
            onChange={(e) => setCatName(e.target.value)}
            className="col-span-5 px-3 py-2 text-xs border border-slate-300 rounded-lg"
          />
          <button
            type="submit"
            className="col-span-3 px-3 py-2 text-xs font-medium bg-blue-700 text-white rounded-lg hover:bg-blue-800"
          >
            + เพิ่ม
          </button>
        </form>

        <div className="divide-y divide-slate-100 border-t border-slate-100">
          {categories.map((c) => (
            <div key={c.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
              <div>
                <p className="font-medium text-slate-900">
                  <span className="font-mono text-xs text-blue-700 mr-2">{c.code}</span>
                  {c.name_th}
                </p>
                <p className="text-xs text-slate-500">อุปกรณ์ในหมวด: {c.equipment_count || 0} รายการ</p>
              </div>
              <button
                type="button"
                onClick={() => handleDeleteCat(c.id)}
                className="p-1.5 text-slate-400 hover:text-red-600 rounded"
                title="ลบประเภท"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Departments */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div>
          <h3 className="text-base font-semibold text-slate-900">แผนกวิชาและหน่วยงาน</h3>
          <p className="text-xs text-slate-500">แผนกสังกัดของผู้ใช้งานภายในวิทยาลัยการอาชีพวิเชียรบุรี</p>
        </div>
        <form onSubmit={handleAddDept} className="grid grid-cols-12 gap-2">
          <input
            type="text"
            required
            placeholder="รหัส (เช่น ARCH)"
            value={deptCode}
            onChange={(e) => setDeptCode(e.target.value)}
            className="col-span-3 px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
          />
          <input
            type="text"
            required
            placeholder="ชื่อแผนกวิชา / หน่วยงาน"
            value={deptName}
            onChange={(e) => setDeptName(e.target.value)}
            className="col-span-6 px-3 py-2 text-xs border border-slate-300 rounded-lg"
          />
          <button
            type="submit"
            className="col-span-3 px-3 py-2 text-xs font-medium bg-blue-700 text-white rounded-lg hover:bg-blue-800"
          >
            + เพิ่ม
          </button>
        </form>

        <div className="divide-y divide-slate-100 border-t border-slate-100">
          {departments.map((d) => (
            <div key={d.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
              <div>
                <p className="font-medium text-slate-900">
                  <span className="font-mono text-xs text-blue-700 mr-2">{d.code}</span>
                  {d.name_th}
                </p>
                <p className="text-xs text-slate-500">
                  {d.building || '-'} · บุคลากร/นักศึกษา: {d.user_count || 0} คน
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleDeleteDept(d.id)}
                className="p-1.5 text-slate-400 hover:text-red-600 rounded"
                title="ลบแผนก"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 3. MAINTENANCE MANAGEMENT (ADMIN)
// ============================================================================
export function MaintenanceView({
  onToast,
}: {
  onToast: (type: 'success' | 'error', msg: string) => void;
}) {
  const [records, setRecords] = useState<MaintenanceRecord[]>([]);
  const [equipmentList, setEquipmentList] = useState<Equipment[]>([]);
  const [loading, setLoading] = useState(true);

  const [createOpen, setCreateOpen] = useState(false);
  const [eqId, setEqId] = useState('');
  const [issueDesc, setIssueDesc] = useState('');
  const [tech, setTech] = useState('');

  const [editTarget, setEditTarget] = useState<MaintenanceRecord | null>(null);
  const [mStatus, setMStatus] = useState<'OPEN' | 'IN_PROGRESS' | 'COMPLETED' | 'UNREPAIRABLE'>('IN_PROGRESS');
  const [mTech, setMTech] = useState('');
  const [mCost, setMCost] = useState('0');
  const [mResNotes, setMResNotes] = useState('');

  async function load() {
    setLoading(true);
    try {
      const [mRes, eRes] = await Promise.all([
        apiFetch<{ maintenance: MaintenanceRecord[] }>('/api/maintenance'),
        apiFetch<{ equipment: Equipment[] }>('/api/equipment'),
      ]);
      setRecords(mRes.maintenance);
      const eligible = eRes.equipment.filter((e) => !['BORROWED', 'PENDING', 'OVERDUE'].includes(e.status));
      setEquipmentList(eligible);
      if (!eqId && eligible[0]) setEqId(String(eligible[0].id));
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'ไม่สามารถโหลดประวัติซ่อมบำรุงได้');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/maintenance', {
        method: 'POST',
        body: JSON.stringify({ equipmentId: Number(eqId), issueDescription: issueDesc, technician: tech }),
      });
      onToast('success', 'บันทึกส่งซ่อมอุปกรณ์เรียบร้อยแล้ว');
      setCreateOpen(false);
      setIssueDesc('');
      setTech('');
      await load();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'ส่งซ่อมไม่สำเร็จ');
    }
  }

  async function handleUpdate(e: FormEvent) {
    e.preventDefault();
    if (!editTarget) return;
    try {
      await apiFetch(`/api/maintenance/${editTarget.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          maintenance_status: mStatus,
          technician: mTech,
          cost: Number(mCost || 0),
          resolution_notes: mResNotes,
        }),
      });
      onToast('success', 'อัปเดตสถานะการซ่อมบำรุงเรียบร้อยแล้ว');
      setEditTarget(null);
      await load();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'อัปเดตไม่สำเร็จ');
    }
  }

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between">
        <div>
          <h3 className="text-base font-semibold text-slate-900">ทะเบียนแจ้งซ่อมและบำรุงรักษา</h3>
          <p className="text-xs text-slate-500">
            เมื่อซ่อมเสร็จสิ้น (COMPLETED) ระบบจะเปลี่ยนสถานะอุปกรณ์กลับเป็นพร้อมให้ยืมอัตโนมัติ
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>แจ้งซ่อมอุปกรณ์</span>
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500">กำลังโหลดข้อมูล...</div>
        ) : records.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">ไม่มีรายการซ่อมบำรุง</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 text-xs">
                <tr>
                  <th className="px-4 py-3 font-medium">รหัสครุภัณฑ์</th>
                  <th className="px-4 py-3 font-medium">อุปกรณ์</th>
                  <th className="px-4 py-3 font-medium">อาการชำรุด</th>
                  <th className="px-4 py-3 font-medium">ผู้รับซ่อม</th>
                  <th className="px-4 py-3 font-medium text-right">ค่าใช้จ่าย</th>
                  <th className="px-4 py-3 font-medium">สถานะซ่อม</th>
                  <th className="px-4 py-3 font-medium text-right">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {records.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono text-xs font-medium">{m.asset_code}</td>
                    <td className="px-4 py-3 font-medium text-slate-900">{m.equipment_name}</td>
                    <td className="px-4 py-3 text-slate-700 max-w-xs">{m.issue_description}</td>
                    <td className="px-4 py-3 text-slate-600">{m.technician || '-'}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{Number(m.cost || 0).toLocaleString('th-TH')} ฿</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={m.maintenance_status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setEditTarget(m);
                          setMStatus(m.maintenance_status);
                          setMTech(m.technician || '');
                          setMCost(String(m.cost || 0));
                          setMResNotes(m.resolution_notes || '');
                        }}
                        className="px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50"
                      >
                        อัปเดตงานซ่อม
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 shadow-lg">
            <h3 className="text-lg font-semibold text-slate-900 mb-4">ส่งซ่อมอุปกรณ์ IT</h3>
            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">เลือกอุปกรณ์</label>
                <select
                  required
                  value={eqId}
                  onChange={(e) => setEqId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {equipmentList.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.asset_code} · {e.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">อาการชำรุด / สาเหตุ *</label>
                <textarea
                  required
                  rows={3}
                  value={issueDesc}
                  onChange={(e) => setIssueDesc(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">ผู้รับผิดชอบ / ช่างซ่อม</label>
                <input
                  type="text"
                  value={tech}
                  onChange={(e) => setTech(e.target.value)}
                  placeholder="เช่น ช่างเทคนิคศูนย์ IT"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-4 py-2 text-sm border border-slate-300 rounded-lg"
                >
                  ยกเลิก
                </button>
                <button type="submit" className="px-4 py-2 text-sm bg-blue-700 text-white rounded-lg">
                  บันทึกส่งซ่อม
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {editTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 shadow-lg">
            <h3 className="text-lg font-semibold text-slate-900 mb-4">
              อัปเดตงานซ่อม ({editTarget.asset_code})
            </h3>
            <form onSubmit={handleUpdate} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">สถานะการซ่อม</label>
                <select
                  value={mStatus}
                  onChange={(e) => setMStatus(e.target.value as typeof mStatus)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="OPEN">รอรับซ่อม (OPEN)</option>
                  <option value="IN_PROGRESS">กำลังดำเนินการซ่อม (IN_PROGRESS)</option>
                  <option value="COMPLETED">ซ่อมเสร็จสิ้น — พร้อมให้ยืม (COMPLETED)</option>
                  <option value="UNREPAIRABLE">ซ่อมไม่ได้ — จำหน่ายออก (UNREPAIRABLE)</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">ช่างผู้ซ่อม</label>
                  <input
                    type="text"
                    value={mTech}
                    onChange={(e) => setMTech(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">ค่าใช้จ่าย (บาท)</label>
                  <input
                    type="number"
                    min="0"
                    value={mCost}
                    onChange={(e) => setMCost(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">รายละเอียดการซ่อม</label>
                <textarea
                  rows={2}
                  value={mResNotes}
                  onChange={(e) => setMResNotes(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditTarget(null)}
                  className="px-4 py-2 text-sm border border-slate-300 rounded-lg"
                >
                  ยกเลิก
                </button>
                <button type="submit" className="px-4 py-2 text-sm bg-blue-700 text-white rounded-lg">
                  บันทึกการอัปเดต
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 4. REPORTS & EXPORT (EXCEL + PRINT PDF)
// ============================================================================
interface ReportRow {
  request_id: number;
  request_code: string;
  borrow_date: string;
  due_date: string;
  disbursed_at: string | null;
  returned_at: string | null;
  request_status: string;
  purpose: string;
  borrower_name: string;
  borrower_code: string | null;
  department_name: string | null;
  asset_code: string;
  equipment_name: string;
  category_name: string;
  item_status: string;
  return_condition: string | null;
}

export function ReportsView({
  onToast,
}: {
  onToast: (type: 'success' | 'error', msg: string) => void;
}) {
  const [rows, setRows] = useState<ReportRow[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [borrower, setBorrower] = useState('');
  const [loading, setLoading] = useState(true);

  async function loadReports() {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (startDate) qs.set('startDate', startDate);
      if (endDate) qs.set('endDate', endDate);
      if (categoryId) qs.set('categoryId', categoryId);
      if (departmentId) qs.set('departmentId', departmentId);
      if (borrower) qs.set('borrower', borrower);
      const res = await apiFetch<{ rows: ReportRow[] }>(`/api/reports?${qs.toString()}`);
      setRows(res.rows);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'ไม่สามารถโหลดรายงานได้');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    Promise.all([
      apiFetch<{ categories: Category[] }>('/api/categories'),
      apiFetch<{ departments: Department[] }>('/api/departments'),
    ]).then(([c, d]) => {
      setCategories(c.categories);
      setDepartments(d.departments);
    });
    loadReports();
  }, []);

  function handleExportExcel() {
    if (rows.length === 0) {
      onToast('error', 'ไม่มีข้อมูลสำหรับส่งออก');
      return;
    }
    const exportData = rows.map((r, idx) => ({
      ลำดับ: idx + 1,
      เลขที่คำขอ: r.request_code,
      รหัสครุภัณฑ์: r.asset_code,
      ชื่ออุปกรณ์: r.equipment_name,
      ประเภท: r.category_name,
      ผู้ยืม: r.borrower_name,
      รหัสผู้ยืม: r.borrower_code || '-',
      แผนกวิชา: r.department_name || '-',
      วันเวลายืม: r.borrow_date,
      กำหนดคืน: r.due_date,
      สถานะคำขอ: r.request_status,
      สภาพการคืน: r.return_condition || '-',
      วัตถุประสงค์: r.purpose,
    }));
    const ws = XLSX.utils.json_to_sheet(exportData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'BorrowReport');
    XLSX.writeFile(wb, `wic_it_borrow_report_${new Date().toISOString().slice(0, 10)}.xlsx`);
    onToast('success', 'ส่งออกไฟล์ Excel (.xlsx) เรียบร้อยแล้ว');
  }

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 no-print">
        <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">ตั้งแต่วันที่</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">ถึงวันที่</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">ประเภทอุปกรณ์</label>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="">ทั้งหมด</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name_th}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">แผนกวิชา / หน่วยงาน</label>
            <select
              value={departmentId}
              onChange={(e) => setDepartmentId(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="">ทั้งหมด</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name_th}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">ชื่อ / รหัสผู้ยืม</label>
            <input
              type="text"
              value={borrower}
              onChange={(e) => setBorrower(e.target.value)}
              placeholder="ค้นหาผู้ยืม..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <p className="text-sm text-slate-600">
            พบรายการทั้งหมด <span className="font-semibold text-slate-900 tabular-nums">{rows.length}</span> รายการ
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={loadReports}
              className="px-4 py-2 text-sm font-medium bg-blue-700 text-white rounded-lg hover:bg-blue-800"
            >
              กรองรายงาน
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Export Excel (.xlsx)</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              <Printer className="w-4 h-4" />
              <span>พิมพ์ / Export PDF</span>
            </button>
          </div>
        </div>
      </div>

      {/* Printable Header */}
      <div className="hidden print:block mb-4">
        <h2 className="text-lg font-bold">รายงานสรุปการยืม-คืนอุปกรณ์ IT วิทยาลัยการอาชีพวิเชียรบุรี</h2>
        <p className="text-xs text-slate-600">พิมพ์เมื่อ: {new Date().toLocaleString('th-TH')}</p>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500">กำลังประมวลผลรายงาน...</div>
        ) : rows.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">ไม่พบข้อมูลตามเงื่อนไขที่เลือก</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 font-medium">เลขที่คำขอ</th>
                  <th className="px-4 py-3 font-medium">รหัสครุภัณฑ์</th>
                  <th className="px-4 py-3 font-medium">อุปกรณ์</th>
                  <th className="px-4 py-3 font-medium">ผู้ยืม</th>
                  <th className="px-4 py-3 font-medium">แผนกวิชา</th>
                  <th className="px-4 py-3 font-medium">วันยืม / กำหนดคืน</th>
                  <th className="px-4 py-3 font-medium">สถานะ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r, i) => (
                  <tr key={`${r.request_id}-${r.asset_code}-${i}`} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5 font-mono">{r.request_code}</td>
                    <td className="px-4 py-2.5 font-mono font-medium">{r.asset_code}</td>
                    <td className="px-4 py-2.5">
                      <p className="font-medium text-slate-900">{r.equipment_name}</p>
                      <p className="text-slate-500">{r.category_name}</p>
                    </td>
                    <td className="px-4 py-2.5">{r.borrower_name}</td>
                    <td className="px-4 py-2.5">{r.department_name || '-'}</td>
                    <td className="px-4 py-2.5 tabular-nums whitespace-nowrap">
                      <p>{formatThaiDateTime(r.borrow_date)}</p>
                      <p className="text-slate-500">{formatThaiDateTime(r.due_date)}</p>
                    </td>
                    <td className="px-4 py-2.5">
                      <StatusBadge status={r.item_status} />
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

// ============================================================================
// 5. ACTIVITY LOGS (ADMIN)
// ============================================================================
export function ActivityLogsView({
  onToast,
}: {
  onToast: (type: 'success' | 'error', msg: string) => void;
}) {
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const res = await apiFetch<{ logs: ActivityLog[] }>(`/api/activity-logs?search=${encodeURIComponent(search)}`);
      setLogs(res.logs);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'ไม่สามารถโหลด Audit Logs ได้');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && load()}
            placeholder="ค้นหากิจกรรม ผู้ดำเนินการ หรือรายละเอียด..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
        </div>
        <button
          type="button"
          onClick={load}
          className="px-4 py-2 text-sm font-medium bg-blue-700 text-white rounded-lg hover:bg-blue-800"
        >
          ค้นหา
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500">กำลังโหลด Activity Logs...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 font-medium">วัน-เวลา</th>
                  <th className="px-4 py-3 font-medium">ผู้ดำเนินการ</th>
                  <th className="px-4 py-3 font-medium">กิจกรรม (Action)</th>
                  <th className="px-4 py-3 font-medium">ตาราง / รายการ</th>
                  <th className="px-4 py-3 font-medium">รายละเอียด</th>
                  <th className="px-4 py-3 font-medium">IP Address</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5 tabular-nums whitespace-nowrap text-slate-600">
                      {formatThaiDateTime(l.created_at)}
                    </td>
                    <td className="px-4 py-2.5 font-medium text-slate-900">
                      {l.full_name || l.username || 'System'}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-blue-800">{l.action}</td>
                    <td className="px-4 py-2.5 font-mono text-slate-600">
                      {l.entity_type} {l.entity_id ? `#${l.entity_id}` : ''}
                    </td>
                    <td className="px-4 py-2.5 text-slate-700">{l.details || '-'}</td>
                    <td className="px-4 py-2.5 font-mono text-slate-500">{l.ip_address || '-'}</td>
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

// ============================================================================
// 6. SETTINGS, BACKUP/RESTORE & SYSTEM DOCS (ER DIAGRAM + SQL + MANUALS)
// ============================================================================
export function SettingsBackupView({
  user,
  onToast,
}: {
  user: User;
  onToast: (type: 'success' | 'error', msg: string) => void;
}) {
  const isAdmin = user.role === 'ADMIN';
  const [settings, setSettings] = useState<SystemSetting[]>([]);
  const [formValues, setFormValues] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [restoreConfirm, setRestoreConfirm] = useState<unknown>(null);

  useEffect(() => {
    if (!isAdmin) return;
    apiFetch<{ settings: SystemSetting[] }>('/api/settings')
      .then((res) => {
        setSettings(res.settings);
        const map: Record<string, string> = {};
        for (const s of res.settings) map[s.key] = s.value;
        setFormValues(map);
      })
      .catch(() => {});
  }, [isAdmin]);

  async function handleSaveSettings(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({ settings: formValues }),
      });
      onToast('success', 'บันทึกการตั้งค่าระบบเรียบร้อยแล้ว');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'บันทึกการตั้งค่าไม่สำเร็จ');
    } finally {
      setSaving(false);
    }
  }

  async function handleRestoreFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      setRestoreConfirm(parsed);
    } catch {
      onToast('error', 'ไฟล์สำรองข้อมูลต้องเป็น JSON Snapshot ที่ถูกต้อง');
    }
  }

  async function confirmRestore() {
    if (!restoreConfirm) return;
    try {
      await apiFetch('/api/backup/restore', {
        method: 'POST',
        body: JSON.stringify({ snapshot: restoreConfirm }),
      });
      onToast('success', 'กู้คืนข้อมูลจากไฟล์สำรองเรียบร้อยแล้ว');
      setRestoreConfirm(null);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'กู้คืนข้อมูลไม่สำเร็จ');
      setRestoreConfirm(null);
    }
  }

  return (
    <div className="space-y-6">
      {isAdmin && (
        <div className="grid lg:grid-cols-12 gap-6">
          {/* System Settings */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
            <h3 className="text-base font-semibold text-slate-900 mb-1">ตั้งค่าเงื่อนไขการยืม-คืนและข้อมูลวิทยาลัย</h3>
            <p className="text-xs text-slate-500 mb-5">กำหนดเพดานวันยืมและเกณฑ์การแจ้งเตือนอัตโนมัติ</p>

            <form onSubmit={handleSaveSettings} className="space-y-4">
              {settings.map((s) => (
                <div key={s.key}>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{s.label_th}</label>
                  <input
                    type="text"
                    value={formValues[s.key] ?? ''}
                    onChange={(e) => setFormValues((prev) => ({ ...prev, [s.key]: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              ))}
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-blue-700 text-white rounded-lg hover:bg-blue-800"
              >
                <Save className="w-4 h-4" />
                <span>{saving ? 'กำลังบันทึก...' : 'บันทึกการตั้งค่า'}</span>
              </button>
            </form>
          </div>

          {/* Backup & Restore */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex items-center gap-2.5">
              <Database className="w-5 h-5 text-blue-700" />
              <div>
                <h3 className="text-base font-semibold text-slate-900">สำรองและกู้คืนฐานข้อมูล</h3>
                <p className="text-xs text-slate-500">Backup & Restore สำหรับผู้ดูแลระบบ</p>
              </div>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() =>
                  downloadWithAuth(
                    '/api/backup/export',
                    `wic_borrowing_backup_${new Date().toISOString().slice(0, 10)}.json`
                  ).then(() => onToast('success', 'ดาวน์โหลดไฟล์สำรอง JSON เรียบร้อย'))
                }
                className="w-full flex items-center justify-between px-4 py-2.5 text-sm font-medium border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                <span>ดาวน์โหลดไฟล์สำรอง (.json Snapshot)</span>
                <Download className="w-4 h-4 text-slate-600" />
              </button>

              <button
                type="button"
                onClick={() =>
                  downloadWithAuth(
                    '/api/backup/sqlite',
                    `wic_borrowing_${new Date().toISOString().slice(0, 10)}.db`
                  ).then(() => onToast('success', 'ดาวน์โหลดไฟล์ฐานข้อมูล SQLite (.db) เรียบร้อย'))
                }
                className="w-full flex items-center justify-between px-4 py-2.5 text-sm font-medium border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                <span>ดาวน์โหลดไฟล์ฐานข้อมูล SQLite (.db)</span>
                <Download className="w-4 h-4 text-slate-600" />
              </button>

              <button
                type="button"
                onClick={() =>
                  downloadWithAuth('/api/docs/mysql-schema', 'wic_borrowing_mysql.sql').then(() =>
                    onToast('success', 'ดาวน์โหลดไฟล์ SQL สำหรับ MySQL/XAMPP เรียบร้อย')
                  )
                }
                className="w-full flex items-center justify-between px-4 py-2.5 text-sm font-medium border border-blue-200 bg-blue-50 text-blue-800 rounded-lg hover:bg-blue-100"
              >
                <span>ดาวน์โหลด SQL Script (MySQL / XAMPP InnoDB)</span>
                <Download className="w-4 h-4" />
              </button>
            </div>

            <div className="pt-4 border-t border-slate-200">
              <label className="block text-xs font-medium text-slate-700 mb-2">
                กู้คืนข้อมูลจากไฟล์ Snapshot (.json)
              </label>
              <label className="flex items-center justify-center gap-2 px-4 py-3 border border-dashed border-slate-300 rounded-lg text-xs text-slate-600 hover:bg-slate-50 cursor-pointer">
                <Upload className="w-4 h-4" />
                <span>เลือกไฟล์ .json เพื่อ Restore ฐานข้อมูล</span>
                <input type="file" accept=".json" onChange={handleRestoreFile} className="hidden" />
              </label>
            </div>
          </div>
        </div>
      )}

      {/* System Architecture, ER Diagram & Thai User/Admin/Deployment Manual */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        <div className="flex items-center gap-2.5 pb-4 border-b border-slate-200">
          <BookOpen className="w-5 h-5 text-blue-700" />
          <div>
            <h3 className="text-lg font-semibold text-slate-900">
              คู่มือการใช้งาน สถาปัตยกรรมระบบ และ ER Diagram (วิทยาลัยการอาชีพวิเชียรบุรี)
            </h3>
            <p className="text-xs text-slate-500">
              เอกสารอ้างอิงโครงสร้างฐานข้อมูล 14 ตาราง คู่มือผู้ใช้งาน และแนวทางติดตั้งบนเครือข่ายภายใน (Intranet)
            </p>
          </div>
        </div>

        <div className="grid md:grid-cols-2 gap-6 text-sm text-slate-700 leading-relaxed">
          <div className="space-y-3">
            <h4 className="font-semibold text-slate-900">1. สถาปัตยกรรมและโครงสร้างฐานข้อมูล (ER Schema)</h4>
            <p className="text-xs text-slate-600">
              ฐานข้อมูล <span className="font-mono font-medium">wic_borrowing</span> ออกแบบตามหลัก Relational Normalization (InnoDB / utf8mb4) ประกอบด้วย 14 ตารางหลัก:
            </p>
            <ul className="text-xs space-y-1.5 list-disc pl-5 text-slate-700">
              <li><span className="font-mono font-medium">roles, departments, users</span>: จัดการสิทธิ์ 3 ระดับ (ADMIN, TEACHER, STUDENT) และรหัสผ่านแบบ Scrypt Hash</li>
              <li><span className="font-mono font-medium">categories, equipment</span>: ทะเบียนครุภัณฑ์ IT พร้อมรหัส Asset Code, Serial และสถานะ 7 แบบ</li>
              <li><span className="font-mono font-medium">borrow_requests, borrow_items, approvals</span>: รองรับการยืมหลายรายการต่อ 1 คำขอ พร้อม Database Transaction ป้องกันการยืมซ้ำ</li>
              <li><span className="font-mono font-medium">returns, return_items, maintenance</span>: รองรับการคืนบางส่วน (Partial Return) แนบรูปหลักฐาน และส่งซ่อมอัตโนมัติเมื่อชำรุด</li>
              <li><span className="font-mono font-medium">notifications, activity_logs, system_settings</span>: แจ้งเตือนภายในและ Audit Log ตรวจสอบย้อนหลัง</li>
            </ul>
          </div>

          <div className="space-y-3">
            <h4 className="font-semibold text-slate-900">2. ขั้นตอนการยืม-คืนสำหรับผู้ใช้งาน (ครู / นักศึกษา)</h4>
            <ol className="text-xs space-y-1.5 list-decimal pl-5 text-slate-700">
              <li>ไปที่เมนู <strong>รายการอุปกรณ์ IT</strong> ค้นหาอุปกรณ์ที่มีสถานะ <span className="text-emerald-700 font-medium">พร้อมให้ยืม</span></li>
              <li>กด <strong>+ เลือกยืมอุปกรณ์</strong> (เลือกได้หลายชิ้น) จากนั้นกดปุ่ม <strong>ส่งคำขอยืม</strong> ด้านบน</li>
              <li>ระบุวันเวลายืม-คืน และวัตถุประสงค์ แล้วกดยืนยัน</li>
              <li>เมื่อผู้ดูแลระบบอนุมัติ ให้ติดต่อรับอุปกรณ์ที่ศูนย์ IT และสามารถพิมพ์ใบคำขอยืมได้จากเมนู <strong>คำขอและประวัติของฉัน</strong></li>
            </ol>
            <h4 className="font-semibold text-slate-900 pt-2">3. การติดตั้งใช้งานบน LAN วิทยาลัย & การสำรองข้อมูล</h4>
            <p className="text-xs text-slate-600">
              ดูรายละเอียดคำสั่งติดตั้งบน Windows Server + XAMPP, การเปิด Firewall Port, และการตั้งค่า NSSM Auto-start ได้ในไฟล์{' '}
              <span className="font-mono">docs/DEPLOYMENT_AND_MANUAL_TH.md</span> และสคริปต์ฐานข้อมูล{' '}
              <span className="font-mono">docs/wic_borrowing_mysql.sql</span>
            </p>
          </div>
        </div>
      </div>

      <ConfirmModal
        open={Boolean(restoreConfirm)}
        title="ยืนยันการกู้คืนฐานข้อมูล"
        message="การกู้คืนข้อมูลจะเขียนทับข้อมูลปัจจุบันทั้งหมดด้วยข้อมูลจากไฟล์สำรองที่เลือก คุณต้องการดำเนินการต่อหรือไม่?"
        confirmLabel="ยืนยันกู้คืนข้อมูล"
        danger
        onConfirm={confirmRestore}
        onCancel={() => setRestoreConfirm(null)}
      />
    </div>
  );
}

// ============================================================================
// 7. USER PROFILE VIEW
// ============================================================================
export function ProfileView({
  user,
  onUserUpdated,
  onToast,
}: {
  user: User;
  onUserUpdated: (u: User) => void;
  onToast: (type: 'success' | 'error', msg: string) => void;
}) {
  const [departments, setDepartments] = useState<Department[]>([]);
  const [fullName, setFullName] = useState(user.full_name);
  const [personCode, setPersonCode] = useState(user.person_code || '');
  const [email, setEmail] = useState(user.email || '');
  const [phone, setPhone] = useState(user.phone || '');
  const [deptId, setDeptId] = useState(user.department_id ? String(user.department_id) : '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    apiFetch<{ departments: Department[] }>('/api/departments').then((res) => setDepartments(res.departments));
  }, []);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiFetch<{ user: User }>('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          fullName,
          personCode,
          email,
          phone,
          departmentId: deptId ? Number(deptId) : null,
          currentPassword: newPassword ? currentPassword : undefined,
          newPassword: newPassword || undefined,
        }),
      });
      onUserUpdated(res.user);
      setCurrentPassword('');
      setNewPassword('');
      onToast('success', 'อัปเดตข้อมูลส่วนตัวเรียบร้อยแล้ว');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'ไม่สามารถบันทึกข้อมูลได้');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-2xl bg-white border border-slate-200 rounded-xl p-6">
      <h3 className="text-lg font-semibold text-slate-900">ข้อมูลส่วนตัวผู้ใช้งาน</h3>
      <p className="text-xs text-slate-500 mt-0.5 mb-5">
        บัญชี: <span className="font-mono font-medium">{user.username}</span> · สิทธิ์: {user.role_name}
      </p>

      <form onSubmit={handleSave} className="space-y-4">
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">ชื่อ-นามสกุล</label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">รหัสประจำตัว</label>
            <input
              type="text"
              value={personCode}
              onChange={(e) => setPersonCode(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">แผนกวิชา / หน่วยงาน</label>
            <select
              value={deptId}
              onChange={(e) => setDeptId(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="">-- ไม่ระบุ --</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name_th}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">เบอร์โทรศัพท์</label>
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">อีเมล</label>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
        </div>

        <div className="pt-4 border-t border-slate-200 grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">รหัสผ่านเดิม (หากต้องการเปลี่ยนรหัสผ่าน)</label>
            <input
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">รหัสผ่านใหม่ (อย่างน้อย 6 ตัว)</label>
            <input
              type="password"
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        <div className="pt-2">
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 text-sm font-medium bg-blue-700 text-white rounded-lg hover:bg-blue-800 disabled:opacity-60"
          >
            {saving ? 'กำลังบันทึก...' : 'บันทึกข้อมูลส่วนตัว'}
          </button>
        </div>
      </form>
    </div>
  );
}
