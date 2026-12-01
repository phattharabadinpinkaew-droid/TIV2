import {
  CheckCircle2,
  Clock,
  AlertTriangle,
  Wrench,
  XCircle,
  PackageCheck,
  Archive,
  Ban,
} from 'lucide-react';

const STATUS_CONFIG: Record<
  string,
  { label: string; colorClass: string; Icon: typeof CheckCircle2 }
> = {
  AVAILABLE: {
    label: 'พร้อมให้ยืม',
    colorClass: 'text-emerald-700 bg-emerald-50 border-emerald-200',
    Icon: CheckCircle2,
  },
  PENDING: {
    label: 'รออนุมัติ',
    colorClass: 'text-amber-700 bg-amber-50 border-amber-200',
    Icon: Clock,
  },
  APPROVED: {
    label: 'อนุมัติแล้ว (รอรับ)',
    colorClass: 'text-blue-700 bg-blue-50 border-blue-200',
    Icon: PackageCheck,
  },
  BORROWED: {
    label: 'ถูกยืม',
    colorClass: 'text-indigo-700 bg-indigo-50 border-indigo-200',
    Icon: PackageCheck,
  },
  PARTIAL_RETURN: {
    label: 'คืนบางส่วน',
    colorClass: 'text-amber-800 bg-amber-50 border-amber-200',
    Icon: Clock,
  },
  RETURNED: {
    label: 'คืนเรียบร้อย',
    colorClass: 'text-emerald-700 bg-emerald-50 border-emerald-200',
    Icon: CheckCircle2,
  },
  OVERDUE: {
    label: 'เกินกำหนดคืน',
    colorClass: 'text-red-700 bg-red-50 border-red-200',
    Icon: AlertTriangle,
  },
  MAINTENANCE: {
    label: 'อยู่ระหว่างซ่อม',
    colorClass: 'text-orange-700 bg-orange-50 border-orange-200',
    Icon: Wrench,
  },
  DAMAGED: {
    label: 'ชำรุด',
    colorClass: 'text-red-700 bg-red-50 border-red-200',
    Icon: AlertTriangle,
  },
  LOST: {
    label: 'สูญหาย',
    colorClass: 'text-red-800 bg-red-50 border-red-200',
    Icon: XCircle,
  },
  RETIRED: {
    label: 'เลิกใช้งาน',
    colorClass: 'text-slate-600 bg-slate-100 border-slate-200',
    Icon: Archive,
  },
  REJECTED: {
    label: 'ไม่อนุมัติ',
    colorClass: 'text-red-700 bg-red-50 border-red-200',
    Icon: XCircle,
  },
  CANCELLED: {
    label: 'ยกเลิก',
    colorClass: 'text-slate-600 bg-slate-100 border-slate-200',
    Icon: Ban,
  },
  OPEN: {
    label: 'รอรับซ่อม',
    colorClass: 'text-amber-700 bg-amber-50 border-amber-200',
    Icon: Clock,
  },
  IN_PROGRESS: {
    label: 'กำลังซ่อม',
    colorClass: 'text-blue-700 bg-blue-50 border-blue-200',
    Icon: Wrench,
  },
  COMPLETED: {
    label: 'ซ่อมเสร็จสิ้น',
    colorClass: 'text-emerald-700 bg-emerald-50 border-emerald-200',
    Icon: CheckCircle2,
  },
  UNREPAIRABLE: {
    label: 'ซ่อมไม่ได้ (จำหน่ายออก)',
    colorClass: 'text-red-700 bg-red-50 border-red-200',
    Icon: Archive,
  },
  ACTIVE: {
    label: 'ใช้งานปกติ',
    colorClass: 'text-emerald-700 bg-emerald-50 border-emerald-200',
    Icon: CheckCircle2,
  },
  SUSPENDED: {
    label: 'ระงับสิทธิ์',
    colorClass: 'text-red-700 bg-red-50 border-red-200',
    Icon: Ban,
  },
};

export function StatusBadge({ status }: { status: string }) {
  const cfg = STATUS_CONFIG[status] || {
    label: status,
    colorClass: 'text-slate-700 bg-slate-100 border-slate-200',
    Icon: Clock,
  };
  const Icon = cfg.Icon;
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 text-xs font-medium rounded border whitespace-nowrap shrink-0 ${cfg.colorClass}`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{cfg.label}</span>
    </span>
  );
}
