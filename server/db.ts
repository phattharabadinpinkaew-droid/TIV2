import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { hashPassword } from './security.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

export const DB_PATH = path.join(DATA_DIR, 'wic_borrowing.db');

export const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function initSchema(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS roles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name_th TEXT NOT NULL,
      description TEXT
    );

    CREATE TABLE IF NOT EXISTS departments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name_th TEXT NOT NULL,
      building TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name_th TEXT NOT NULL,
      description TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      email TEXT,
      phone TEXT,
      person_code TEXT,
      role_id INTEGER NOT NULL REFERENCES roles(id),
      department_id INTEGER REFERENCES departments(id),
      status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED')),
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS equipment (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      asset_code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      category_id INTEGER NOT NULL REFERENCES categories(id),
      brand TEXT,
      model TEXT,
      serial_number TEXT,
      description TEXT,
      image_url TEXT,
      storage_location TEXT,
      acquired_date TEXT,
      status TEXT NOT NULL DEFAULT 'AVAILABLE' CHECK (
        status IN ('AVAILABLE', 'PENDING', 'BORROWED', 'OVERDUE', 'MAINTENANCE', 'DAMAGED', 'RETIRED')
      ),
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS borrow_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_code TEXT NOT NULL UNIQUE,
      user_id INTEGER NOT NULL REFERENCES users(id),
      department_id INTEGER REFERENCES departments(id),
      purpose TEXT NOT NULL,
      borrow_date TEXT NOT NULL,
      due_date TEXT NOT NULL,
      disbursed_at TEXT,
      returned_at TEXT,
      status TEXT NOT NULL DEFAULT 'PENDING' CHECK (
        status IN ('PENDING', 'APPROVED', 'REJECTED', 'BORROWED', 'PARTIAL_RETURN', 'RETURNED', 'OVERDUE', 'CANCELLED')
      ),
      approved_by INTEGER REFERENCES users(id),
      rejected_reason TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS borrow_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_id INTEGER NOT NULL REFERENCES borrow_requests(id) ON DELETE CASCADE,
      equipment_id INTEGER NOT NULL REFERENCES equipment(id),
      item_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (
        item_status IN ('PENDING', 'APPROVED', 'BORROWED', 'RETURNED', 'DAMAGED', 'LOST', 'CANCELLED')
      ),
      returned_at TEXT,
      return_condition TEXT CHECK (return_condition IN ('GOOD', 'DAMAGED', 'LOST') OR return_condition IS NULL),
      notes TEXT
    );

    CREATE TABLE IF NOT EXISTS approvals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_id INTEGER NOT NULL REFERENCES borrow_requests(id) ON DELETE CASCADE,
      action TEXT NOT NULL CHECK (action IN ('APPROVED', 'REJECTED', 'DISBURSED')),
      actor_id INTEGER NOT NULL REFERENCES users(id),
      remark TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS returns (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      return_code TEXT NOT NULL UNIQUE,
      request_id INTEGER NOT NULL REFERENCES borrow_requests(id) ON DELETE CASCADE,
      received_by INTEGER NOT NULL REFERENCES users(id),
      returned_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      return_status TEXT NOT NULL CHECK (return_status IN ('RETURNED', 'PARTIAL_RETURN', 'DAMAGED', 'LOST')),
      condition_notes TEXT,
      evidence_image TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS return_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      return_id INTEGER NOT NULL REFERENCES returns(id) ON DELETE CASCADE,
      borrow_item_id INTEGER NOT NULL REFERENCES borrow_items(id) ON DELETE CASCADE,
      equipment_id INTEGER NOT NULL REFERENCES equipment(id),
      condition_status TEXT NOT NULL CHECK (condition_status IN ('GOOD', 'DAMAGED', 'LOST')),
      notes TEXT
    );

    CREATE TABLE IF NOT EXISTS maintenance (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      equipment_id INTEGER NOT NULL REFERENCES equipment(id),
      reported_by INTEGER REFERENCES users(id),
      issue_description TEXT NOT NULL,
      maintenance_status TEXT NOT NULL DEFAULT 'OPEN' CHECK (
        maintenance_status IN ('OPEN', 'IN_PROGRESS', 'COMPLETED', 'UNREPAIRABLE')
      ),
      cost REAL DEFAULT 0,
      technician TEXT,
      started_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      completed_at TEXT,
      resolution_notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL CHECK (
        type IN ('NEW_REQUEST', 'APPROVED', 'REJECTED', 'DUE_SOON', 'OVERDUE', 'DAMAGED')
      ),
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      related_request_id INTEGER REFERENCES borrow_requests(id) ON DELETE SET NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS activity_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT,
      details TEXT,
      ip_address TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS system_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      label_th TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE INDEX IF NOT EXISTS idx_users_role ON users(role_id);
    CREATE INDEX IF NOT EXISTS idx_users_dept ON users(department_id);
    CREATE INDEX IF NOT EXISTS idx_equipment_status ON equipment(status);
    CREATE INDEX IF NOT EXISTS idx_equipment_cat ON equipment(category_id);
    CREATE INDEX IF NOT EXISTS idx_borrow_req_user ON borrow_requests(user_id);
    CREATE INDEX IF NOT EXISTS idx_borrow_req_status ON borrow_requests(status);
    CREATE INDEX IF NOT EXISTS idx_borrow_req_due ON borrow_requests(due_date);
    CREATE INDEX IF NOT EXISTS idx_borrow_items_req ON borrow_items(request_id);
    CREATE INDEX IF NOT EXISTS idx_borrow_items_eq ON borrow_items(equipment_id);
    CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id, is_read);
    CREATE INDEX IF NOT EXISTS idx_logs_created ON activity_logs(created_at);
  `);
}

export function seedReferenceData(): void {
  const roleCount = (db.prepare('SELECT COUNT(*) as c FROM roles').get() as { c: number }).c;
  if (roleCount === 0) {
    const insertRole = db.prepare('INSERT INTO roles (code, name_th, description) VALUES (?, ?, ?)');
    insertRole.run('ADMIN', 'ผู้ดูแลระบบ / เจ้าหน้าที่ศูนย์ IT', 'จัดการระบบทั้งหมด อุปกรณ์ ผู้ใช้ อนุมัติ รับคืน และรายงาน');
    insertRole.run('TEACHER', 'ครู / บุคลากร', 'ดูรายการอุปกรณ์ ส่งคำขอยืม และติดตามประวัติการยืม');
    insertRole.run('STUDENT', 'นักเรียน / นักศึกษา', 'ดูรายการอุปกรณ์ ส่งคำขอยืม และตรวจสอบกำหนดคืน');
  }

  const deptCount = (db.prepare('SELECT COUNT(*) as c FROM departments').get() as { c: number }).c;
  if (deptCount === 0) {
    const insertDept = db.prepare('INSERT INTO departments (code, name_th, building) VALUES (?, ?, ?)');
    insertDept.run('IT', 'แผนกวิชาเทคโนโลยีสารสนเทศ', 'อาคารศูนย์เทคโนโลยีสารสนเทศ');
    insertDept.run('BC', 'แผนกวิชาคอมพิวเตอร์ธุรกิจ', 'อาคารวิทยบริการ ชั้น 2');
    insertDept.run('EL', 'แผนกวิชาช่างไฟฟ้ากำลัง', 'อาคารปฏิบัติการช่างไฟฟ้า');
    insertDept.run('EC', 'แผนกวิชาช่างอิเล็กทรอนิกส์', 'อาคารปฏิบัติการอิเล็กทรอนิกส์');
    insertDept.run('ME', 'แผนกวิชาช่างยนต์', 'โรงฝึกงานช่างยนต์');
    insertDept.run('AC', 'แผนกวิชาการบัญชี', 'อาคารอำนวยการ ชั้น 2');
    insertDept.run('IT-CENTER', 'งานศูนย์ข้อมูลและสารสนเทศ', 'อาคารอำนวยการ ชั้น 1');
    insertDept.run('GEN-ADMIN', 'ฝ่ายบริหารงานทั่วไป', 'อาคารอำนวยการ ชั้น 1');
  }

  const catCount = (db.prepare('SELECT COUNT(*) as c FROM categories').get() as { c: number }).c;
  if (catCount === 0) {
    const insertCat = db.prepare('INSERT INTO categories (code, name_th, description) VALUES (?, ?, ?)');
    insertCat.run('LAPTOP', 'คอมพิวเตอร์พกพา (Notebook)', 'โน้ตบุ๊กสำหรับจัดการเรียนการสอนและงานสารสนเทศ');
    insertCat.run('PROJECTOR', 'เครื่องฉายภาพ (Projector)', 'โปรเจกเตอร์สำหรับห้องเรียนและห้องประชุม');
    insertCat.run('CAMERA', 'กล้องและอุปกรณ์โสตทัศนูปกรณ์', 'กล้อง DSLR/Mirrorless ไมโครโฟน และชุดบันทึกภาพ');
    insertCat.run('NETWORK', 'อุปกรณ์เครือข่าย (Network)', 'Switch, Router, Access Point และเครื่องทดสอบสาย LAN');
    insertCat.run('TABLET', 'แท็บเล็ตและอุปกรณ์พกพา', 'แท็บเล็ตพร้อมปากกาสไตลัสสำหรับงานสอนและนำเสนอ');
    insertCat.run('PERIPHERAL', 'อุปกรณ์ต่อพ่วงและเครื่องมือวัด', 'Pointer, HDMI Extender, ชุดคีมเข้าหัวแลน และอุปกรณ์เสริม');
  }

  const settingCount = (db.prepare('SELECT COUNT(*) as c FROM system_settings').get() as { c: number }).c;
  if (settingCount === 0) {
    const insertSetting = db.prepare('INSERT INTO system_settings (key, value, label_th) VALUES (?, ?, ?)');
    insertSetting.run('college_name', 'วิทยาลัยการอาชีพวิเชียรบุรี', 'ชื่อสถานศึกษา');
    insertSetting.run('unit_name', 'งานศูนย์ข้อมูลและสารสนเทศ (IT Center)', 'ชื่อหน่วยงานผู้รับผิดชอบ');
    insertSetting.run('max_borrow_days_student', '3', 'จำนวนวันยืมสูงสุด (นักเรียน/นักศึกษา)');
    insertSetting.run('max_borrow_days_teacher', '14', 'จำนวนวันยืมสูงสุด (ครู/บุคลากร)');
    insertSetting.run('max_items_per_request', '5', 'จำนวนอุปกรณ์สูงสุดต่อ 1 คำขอ');
    insertSetting.run('due_soon_hours', '24', 'แจ้งเตือนล่วงหน้าก่อนครบกำหนดคืน (ชั่วโมง)');
  }

  const eqCount = (db.prepare('SELECT COUNT(*) as c FROM equipment').get() as { c: number }).c;
  if (eqCount === 0) {
    const cats = db.prepare('SELECT id, code FROM categories').all() as Array<{ id: number; code: string }>;
    const catMap = Object.fromEntries(cats.map((c) => [c.code, c.id]));

    const insertEq = db.prepare(`
      INSERT INTO equipment (
        asset_code, name, category_id, brand, model, serial_number,
        description, image_url, storage_location, acquired_date, status, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const items = [
      [
        'WIC-NB-001',
        'โน้ตบุ๊ก Dell Latitude 5440',
        catMap.LAPTOP,
        'Dell',
        'Latitude 5440',
        'SN-DL5440-8821',
        'Intel Core i5-1345U, RAM 16GB, SSD 512GB, Windows 11 Pro พร้อมกระเป๋าและสายชาร์จ',
        '/src/assets/images/equip_laptop_1796111520600.jpg',
        'ตู้เก็บอุปกรณ์ A1 - ศูนย์ IT',
        '2025-05-15',
        'AVAILABLE',
        'สภาพสมบูรณ์ ติดตั้งชุด Office และโปรแกรมพื้นฐานแล้ว',
      ],
      [
        'WIC-NB-002',
        'โน้ตบุ๊ก Lenovo ThinkPad E14 Gen 5',
        catMap.LAPTOP,
        'Lenovo',
        'ThinkPad E14 G5',
        'SN-LNV14-4410',
        'AMD Ryzen 5 7530U, RAM 16GB, SSD 512GB สำหรับการสอนและนำเสนองาน',
        '/src/assets/images/equip_laptop_1796111520600.jpg',
        'ตู้เก็บอุปกรณ์ A1 - ศูนย์ IT',
        '2025-05-15',
        'AVAILABLE',
        'พร้อมใช้งาน',
      ],
      [
        'WIC-NB-003',
        'โน้ตบุ๊ก HP ProBook 440 G10',
        catMap.LAPTOP,
        'HP',
        'ProBook 440 G10',
        'SN-HPPB-7719',
        'Intel Core i5-1335U, RAM 16GB, SSD 512GB',
        '/src/assets/images/equip_laptop_1796111520600.jpg',
        'ตู้เก็บอุปกรณ์ A2 - ศูนย์ IT',
        '2025-06-02',
        'AVAILABLE',
        'พร้อมใช้งาน',
      ],
      [
        'WIC-PJ-001',
        'โปรเจกเตอร์ Epson EB-X51',
        catMap.PROJECTOR,
        'Epson',
        'EB-X51 (3,800 Lumens)',
        'SN-EPS-39201',
        'ความสว่าง 3,800 ANSI Lumens ความละเอียด XGA พร้อมสาย HDMI 5 เมตร และรีโมท',
        '/src/assets/images/equip_projector_1796111520893.jpg',
        'ชั้นวาง B1 - ศูนย์ IT',
        '2024-11-10',
        'AVAILABLE',
        'หลอดภาพใช้งานไป 210 ชั่วโมง',
      ],
      [
        'WIC-PJ-002',
        'โปรเจกเตอร์ BenQ MH560 Full HD',
        catMap.PROJECTOR,
        'BenQ',
        'MH560',
        'SN-BNQ-56012',
        'ความสว่าง 3,800 Lumens ความละเอียด 1080p พร้อมกระเป๋าพกพา',
        '/src/assets/images/equip_projector_1796111520893.jpg',
        'ชั้นวาง B1 - ศูนย์ IT',
        '2025-01-20',
        'AVAILABLE',
        'พร้อมใช้งาน',
      ],
      [
        'WIC-CM-001',
        'กล้อง Sony Alpha A7 IV + เลนส์ 24-70mm',
        catMap.CAMERA,
        'Sony',
        'ILCE-7M4',
        'SN-SNY-7M409',
        'กล้อง Mirrorless Full-frame พร้อมเลนส์ 24-70mm, แบตเตอรี่ 2 ก้อน, เมมโมรี่ 128GB',
        '/src/assets/images/equip_camera_1796111521424.jpg',
        'ตู้ควบคุมความชื้น C1 - ศูนย์ IT',
        '2025-02-12',
        'AVAILABLE',
        'ต้องตรวจนับเมมโมรี่การ์ดและฝาปิดเลนส์ทุกครั้งหลังคืน',
      ],
      [
        'WIC-CM-002',
        'กล้อง Canon EOS R50 Kit + ไมค์ไร้สาย',
        catMap.CAMERA,
        'Canon',
        'EOS R50',
        'SN-CNN-R5018',
        'ชุดถ่ายภาพกิจกรรมวิทยาลัย พร้อมไมโครโฟนไร้สายและขาตั้งกล้อง',
        '/src/assets/images/equip_camera_1796111521424.jpg',
        'ตู้ควบคุมความชื้น C1 - ศูนย์ IT',
        '2025-03-04',
        'AVAILABLE',
        'พร้อมใช้งาน',
      ],
      [
        'WIC-NW-001',
        'ชุด Switch Cisco Catalyst 2960-X 24-Port',
        catMap.NETWORK,
        'Cisco',
        'WS-C2960X-24TS-L',
        'SN-CSC-29601',
        'Layer 2 Managed Switch 24 Port Gigabit สำหรับฝึกปฏิบัติการเครือข่าย',
        '/src/assets/images/equip_network_kit_1796111521977.jpg',
        'ห้องปฏิบัติการเครือข่าย Rack D1',
        '2024-08-19',
        'AVAILABLE',
        'รีเซ็ตค่า Config เป็นค่าเริ่มต้นหลังใช้งานทุกครั้ง',
      ],
      [
        'WIC-NW-002',
        'ชุด Router MikroTik RB5009UG + Access Point Wi-Fi 6',
        catMap.NETWORK,
        'MikroTik / Aruba',
        'RB5009 + AP22',
        'SN-MKT-50092',
        'ชุดฝึกปฏิบัติการ Routing & Wireless LAN พร้อมสาย Patch Cord 6 เส้น',
        '/src/assets/images/equip_network_kit_1796111521977.jpg',
        'ห้องปฏิบัติการเครือข่าย Rack D2',
        '2025-04-01',
        'AVAILABLE',
        'พร้อมใช้งาน',
      ],
      [
        'WIC-TB-001',
        'แท็บเล็ต iPad Air M2 (11-inch) + Apple Pencil',
        catMap.TABLET,
        'Apple',
        'iPad Air M2 128GB',
        'SN-APL-M2011',
        'แท็บเล็ตพร้อมปากกาสไตลัส เคสกันกระแทก และหัวชาร์จ USB-C',
        '/src/assets/images/equip_tablet_1796111522793.jpg',
        'ตู้เซฟเก็บอุปกรณ์ E1 - ศูนย์ IT',
        '2025-05-10',
        'AVAILABLE',
        'พร้อมใช้งาน',
      ],
      [
        'WIC-TB-002',
        'แท็บเล็ต Samsung Galaxy Tab S9 FE + S-Pen',
        catMap.TABLET,
        'Samsung',
        'SM-X510',
        'SN-SMS-X5104',
        'แท็บเล็ตหน้าจอ 10.9 นิ้ว พร้อมปากกา S-Pen สำหรับงานสอนและเขียนแบบ',
        '/src/assets/images/equip_tablet_1796111522793.jpg',
        'ตู้เซฟเก็บอุปกรณ์ E1 - ศูนย์ IT',
        '2025-05-10',
        'AVAILABLE',
        'พร้อมใช้งาน',
      ],
      [
        'WIC-PR-001',
        'เครื่องทดสอบสาย LAN Fluke MicroScanner2',
        catMap.PERIPHERAL,
        'Fluke Networks',
        'MS2-100',
        'SN-FLK-99102',
        'เครื่องตรวจวัดระยะและวิเคราะห์ความผิดปกติสายสัญญาณ UTP/STP',
        null,
        'กล่องเครื่องมือ F1 - ศูนย์ IT',
        '2024-09-25',
        'MAINTENANCE',
        'ส่งตรวจสอบหัวต่อ RJ45 และเปลี่ยนแบตเตอรี่',
      ],
    ];

    for (const item of items) {
      insertEq.run(...item);
    }

    // Add initial maintenance log for the item in MAINTENANCE status
    const fluke = db.prepare('SELECT id FROM equipment WHERE asset_code = ?').get('WIC-PR-001') as { id: number } | undefined;
    if (fluke) {
      db.prepare(`
        INSERT INTO maintenance (equipment_id, issue_description, maintenance_status, technician, resolution_notes)
        VALUES (?, ?, 'IN_PROGRESS', 'ช่างเทคนิคศูนย์ IT', 'อยู่ระหว่างตรวจสอบพอร์ต RJ45 และเปลี่ยนแบตเตอรี่ชุดใหม่')
      `).run(fluke.id, 'หน้าจอแสดงผลติดขัดเป็นบางครั้งและหัวพอร์ตทดสอบหลวม');
    }
  }

  // Optional env-configured first admin bootstrap
  const envAdminPass = process.env.ADMIN_INITIAL_PASSWORD?.trim();
  const adminCount = (db.prepare(`
    SELECT COUNT(*) as c FROM users u
    JOIN roles r ON u.role_id = r.id
    WHERE r.code = 'ADMIN'
  `).get() as { c: number }).c;

  if (adminCount === 0 && envAdminPass && envAdminPass.length >= 6) {
    const adminRole = db.prepare("SELECT id FROM roles WHERE code = 'ADMIN'").get() as { id: number };
    const itDept = db.prepare("SELECT id FROM departments WHERE code = 'IT-CENTER'").get() as { id: number };
    db.prepare(`
      INSERT INTO users (username, password_hash, full_name, email, phone, person_code, role_id, department_id, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE')
    `).run(
      'admin',
      hashPassword(envAdminPass),
      'ผู้ดูแลระบบศูนย์สารสนเทศ (Admin)',
      'it-center@wichianburi.ac.th',
      '056-791-xxx',
      'EMP-IT-001',
      adminRole.id,
      itDept.id
    );
  }
}

export function logActivity(params: {
  userId?: number | null;
  action: string;
  entityType: string;
  entityId?: string | number | bigint | null;
  details?: string | null;
  ipAddress?: string | null;
}): void {
  db.prepare(`
    INSERT INTO activity_logs (user_id, action, entity_type, entity_id, details, ip_address)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    params.userId ?? null,
    params.action,
    params.entityType,
    params.entityId != null ? String(params.entityId) : null,
    params.details ?? null,
    params.ipAddress ?? null
  );
}

export function createNotification(params: {
  userId: number;
  type: 'NEW_REQUEST' | 'APPROVED' | 'REJECTED' | 'DUE_SOON' | 'OVERDUE' | 'DAMAGED';
  title: string;
  message: string;
  relatedRequestId?: number | null;
}): void {
  db.prepare(`
    INSERT INTO notifications (user_id, type, title, message, related_request_id)
    VALUES (?, ?, ?, ?, ?)
  `).run(params.userId, params.type, params.title, params.message, params.relatedRequestId ?? null);
}

export function notifyAllAdmins(params: {
  type: 'NEW_REQUEST' | 'APPROVED' | 'REJECTED' | 'DUE_SOON' | 'OVERDUE' | 'DAMAGED';
  title: string;
  message: string;
  relatedRequestId?: number | null;
}): void {
  const admins = db.prepare(`
    SELECT u.id FROM users u
    JOIN roles r ON u.role_id = r.id
    WHERE r.code = 'ADMIN' AND u.status = 'ACTIVE'
  `).all() as Array<{ id: number }>;

  for (const admin of admins) {
    createNotification({ ...params, userId: admin.id });
  }
}

const syncOverdueTx = db.transaction(() => {
  const nowIso = new Date(Date.now() - new Date().getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16)
    .replace('T', ' ');

  // 1. Find BORROWED or PARTIAL_RETURN requests whose due_date has passed
  const overdueRequests = db.prepare(`
    SELECT br.id, br.request_code, br.user_id, br.due_date, u.full_name
    FROM borrow_requests br
    JOIN users u ON br.user_id = u.id
    WHERE br.status IN ('BORROWED', 'PARTIAL_RETURN')
      AND datetime(br.due_date) < datetime(?)
  `).all(nowIso) as Array<{
    id: number;
    request_code: string;
    user_id: number;
    due_date: string;
    full_name: string;
  }>;

  for (const req of overdueRequests) {
    db.prepare(`
      UPDATE borrow_requests
      SET status = 'OVERDUE', updated_at = datetime('now', 'localtime')
      WHERE id = ?
    `).run(req.id);

    // Mark unreturned equipment as OVERDUE
    db.prepare(`
      UPDATE equipment
      SET status = 'OVERDUE', updated_at = datetime('now', 'localtime')
      WHERE id IN (
        SELECT equipment_id FROM borrow_items
        WHERE request_id = ? AND item_status = 'BORROWED'
      )
    `).run(req.id);

    // Deduplicated notification for borrower and admins
    const existingNotif = db.prepare(`
      SELECT id FROM notifications
      WHERE related_request_id = ? AND type = 'OVERDUE' AND user_id = ?
      LIMIT 1
    `).get(req.id, req.user_id);

    if (!existingNotif) {
      createNotification({
        userId: req.user_id,
        type: 'OVERDUE',
        title: `เกินกำหนดคืนอุปกรณ์ (${req.request_code})`,
        message: `คำขอยืมเลขที่ ${req.request_code} ครบกำหนดคืนเมื่อ ${req.due_date} กรุณานำอุปกรณ์มาคืนที่ศูนย์ IT โดยด่วน`,
        relatedRequestId: req.id,
      });
      notifyAllAdmins({
        type: 'OVERDUE',
        title: `อุปกรณ์ค้างคืนเกินกำหนด (${req.request_code})`,
        message: `ผู้ยืม ${req.full_name} เกินกำหนดคืนตั้งแต่ ${req.due_date}`,
        relatedRequestId: req.id,
      });
    }
  }

  // 2. Due soon notifications
  const settingRow = db.prepare("SELECT value FROM system_settings WHERE key = 'due_soon_hours'").get() as
    | { value: string }
    | undefined;
  const dueSoonHours = Number(settingRow?.value || 24) || 24;

  const dueSoonRequests = db.prepare(`
    SELECT br.id, br.request_code, br.user_id, br.due_date
    FROM borrow_requests br
    WHERE br.status IN ('BORROWED', 'PARTIAL_RETURN')
      AND datetime(br.due_date) >= datetime(?)
      AND datetime(br.due_date) <= datetime(?, '+' || ? || ' hours')
  `).all(nowIso, nowIso, dueSoonHours) as Array<{
    id: number;
    request_code: string;
    user_id: number;
    due_date: string;
  }>;

  for (const req of dueSoonRequests) {
    const existing = db.prepare(`
      SELECT id FROM notifications
      WHERE related_request_id = ? AND type = 'DUE_SOON' AND user_id = ?
      LIMIT 1
    `).get(req.id, req.user_id);
    if (!existing) {
      createNotification({
        userId: req.user_id,
        type: 'DUE_SOON',
        title: `ใกล้ถึงกำหนดคืนอุปกรณ์ (${req.request_code})`,
        message: `รายการยืม ${req.request_code} จะครบกำหนดคืนในวันที่ ${req.due_date}`,
        relatedRequestId: req.id,
      });
    }
  }
});

export function syncOverdueAndDueSoon(): void {
  try {
    syncOverdueTx();
  } catch (err) {
    console.error('Failed to sync overdue statuses:', err);
  }
}

initSchema();
seedReferenceData();
