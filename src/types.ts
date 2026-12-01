export type RoleCode = 'ADMIN' | 'TEACHER' | 'STUDENT';

export type EquipmentStatus =
  | 'AVAILABLE'
  | 'PENDING'
  | 'BORROWED'
  | 'OVERDUE'
  | 'MAINTENANCE'
  | 'DAMAGED'
  | 'RETIRED';

export type RequestStatus =
  | 'PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'BORROWED'
  | 'PARTIAL_RETURN'
  | 'RETURNED'
  | 'OVERDUE'
  | 'CANCELLED';

export interface User {
  id: number;
  username: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  person_code: string | null;
  status: 'ACTIVE' | 'SUSPENDED';
  role: RoleCode;
  role_name: string;
  department_id: number | null;
  department_name: string | null;
  created_at?: string;
}

export interface Department {
  id: number;
  code: string;
  name_th: string;
  building: string | null;
  user_count?: number;
}

export interface Category {
  id: number;
  code: string;
  name_th: string;
  description: string | null;
  equipment_count?: number;
}

export interface Equipment {
  id: number;
  asset_code: string;
  name: string;
  category_id: number;
  category_name: string;
  category_code: string;
  brand: string | null;
  model: string | null;
  serial_number: string | null;
  description: string | null;
  image_url: string | null;
  storage_location: string | null;
  acquired_date: string | null;
  status: EquipmentStatus;
  notes: string | null;
  created_at: string;
}

export interface BorrowItem {
  id: number;
  request_id: number;
  equipment_id: number;
  asset_code: string;
  equipment_name: string;
  brand: string | null;
  model: string | null;
  serial_number: string | null;
  storage_location: string | null;
  category_name: string;
  item_status: 'PENDING' | 'APPROVED' | 'BORROWED' | 'RETURNED' | 'DAMAGED' | 'LOST' | 'CANCELLED';
  returned_at: string | null;
  return_condition: 'GOOD' | 'DAMAGED' | 'LOST' | null;
  notes: string | null;
}

export interface BorrowRequest {
  id: number;
  request_code: string;
  user_id: number;
  borrower_name: string;
  borrower_code: string | null;
  borrower_phone: string | null;
  borrower_email?: string | null;
  borrower_role: RoleCode;
  department_id: number | null;
  department_name: string | null;
  purpose: string;
  borrow_date: string;
  due_date: string;
  disbursed_at: string | null;
  returned_at: string | null;
  status: RequestStatus;
  approved_by: number | null;
  approver_name: string | null;
  rejected_reason: string | null;
  created_at: string;
  items: BorrowItem[];
}

export interface ReturnRecord {
  id: number;
  return_code: string;
  request_id: number;
  received_by: number;
  receiver_name: string;
  returned_at: string;
  return_status: 'RETURNED' | 'PARTIAL_RETURN' | 'DAMAGED' | 'LOST';
  condition_notes: string | null;
  evidence_image: string | null;
  items: Array<{
    id: number;
    equipment_id: number;
    asset_code: string;
    equipment_name: string;
    condition_status: 'GOOD' | 'DAMAGED' | 'LOST';
    notes: string | null;
  }>;
}

export interface MaintenanceRecord {
  id: number;
  equipment_id: number;
  asset_code: string;
  equipment_name: string;
  equipment_status: EquipmentStatus;
  reporter_name: string | null;
  issue_description: string;
  maintenance_status: 'OPEN' | 'IN_PROGRESS' | 'COMPLETED' | 'UNREPAIRABLE';
  cost: number;
  technician: string | null;
  started_at: string;
  completed_at: string | null;
  resolution_notes: string | null;
}

export interface AppNotification {
  id: number;
  user_id: number;
  type: 'NEW_REQUEST' | 'APPROVED' | 'REJECTED' | 'DUE_SOON' | 'OVERDUE' | 'DAMAGED';
  title: string;
  message: string;
  related_request_id: number | null;
  is_read: number;
  created_at: string;
}

export interface ActivityLog {
  id: number;
  user_id: number | null;
  username: string | null;
  full_name: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  details: string | null;
  ip_address: string | null;
  created_at: string;
}

export interface SystemSetting {
  key: string;
  value: string;
  label_th: string;
  updated_at: string;
}
