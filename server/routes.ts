import express, { type Express, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import QRCode from 'qrcode';
import {
  db,
  DB_PATH,
  logActivity,
  createNotification,
  notifyAllAdmins,
  syncOverdueAndDueSoon,
} from './db.ts';
import {
  type AuthenticatedRequest,
  type RoleCode,
  hashPassword,
  verifyPassword,
  signToken,
  sanitizeImageInput,
  requireAuth,
  requireAdmin,
} from './security.ts';

function getClientIp(req: express.Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string') return fwd.split(',')[0].trim();
  return req.socket?.remoteAddress || 'unknown';
}

function nowLocalSql(): string {
  return new Date(Date.now() - new Date().getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 19)
    .replace('T', ' ');
}

function generateRequestCode(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `REQ-${y}${m}${day}-${rand}`;
}

function generateReturnCode(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `RET-${y}${m}${day}-${rand}`;
}

export function registerApiRoutes(app: Express): void {
  app.use('/api', express.json({ limit: '5mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, database: 'connected' });
  });

  // =========================================================================
  // AUTH & FIRST-RUN BOOTSTRAP
  // =========================================================================
  app.get('/api/auth/bootstrap-status', (_req, res) => {
    const adminRow = db.prepare(`
      SELECT COUNT(*) as c FROM users u
      JOIN roles r ON u.role_id = r.id
      WHERE r.code = 'ADMIN'
    `).get() as { c: number };
    const departments = db.prepare('SELECT id, code, name_th, building FROM departments ORDER BY id').all();
    res.json({
      needsSetup: adminRow.c === 0,
      departments,
    });
  });

  app.post('/api/auth/bootstrap', (req, res) => {
    const { username, password, fullName, email, seedSampleUsers, sampleUserPassword } = req.body || {};

    if (!username || typeof username !== 'string' || username.trim().length < 3) {
      res.status(400).json({ error: 'ชื่อผู้ใช้ต้องมีอย่างน้อย 3 ตัวอักษร' });
      return;
    }
    if (!password || typeof password !== 'string' || password.length < 6) {
      res.status(400).json({ error: 'รหัสผ่านผู้ดูแลระบบต้องมีอย่างน้อย 6 ตัวอักษร' });
      return;
    }
    if (seedSampleUsers && (!sampleUserPassword || typeof sampleUserPassword !== 'string' || sampleUserPassword.length < 6)) {
      res.status(400).json({ error: 'รหัสผ่านสำหรับบัญชีทดสอบต้องมีอย่างน้อย 6 ตัวอักษร' });
      return;
    }

    const bootstrapTx = db.transaction(() => {
      const adminCount = (db.prepare(`
        SELECT COUNT(*) as c FROM users u
        JOIN roles r ON u.role_id = r.id
        WHERE r.code = 'ADMIN'
      `).get() as { c: number }).c;

      if (adminCount > 0) {
        throw new Error('ALREADY_CLAIMED');
      }

      const adminRole = db.prepare("SELECT id FROM roles WHERE code = 'ADMIN'").get() as { id: number };
      const teacherRole = db.prepare("SELECT id FROM roles WHERE code = 'TEACHER'").get() as { id: number };
      const studentRole = db.prepare("SELECT id FROM roles WHERE code = 'STUDENT'").get() as { id: number };
      const itCenter = db.prepare("SELECT id FROM departments WHERE code = 'IT-CENTER'").get() as { id: number };
      const itDept = db.prepare("SELECT id FROM departments WHERE code = 'IT'").get() as { id: number };
      const bcDept = db.prepare("SELECT id FROM departments WHERE code = 'BC'").get() as { id: number };

      const info = db.prepare(`
        INSERT INTO users (username, password_hash, full_name, email, phone, person_code, role_id, department_id, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE')
      `).run(
        username.trim(),
        hashPassword(password),
        (fullName && String(fullName).trim()) || 'ผู้ดูแลระบบศูนย์สารสนเทศ (Admin)',
        (email && String(email).trim()) || 'it-center@wichianburi.ac.th',
        '056-791-100',
        'EMP-IT-001',
        adminRole.id,
        itCenter.id
      );

      const adminId = Number(info.lastInsertRowid);

      if (seedSampleUsers) {
        const sampleHash = hashPassword(sampleUserPassword);
        db.prepare(`
          INSERT OR IGNORE INTO users (username, password_hash, full_name, email, phone, person_code, role_id, department_id, status)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE')
        `).run(
          'teacher01',
          sampleHash,
          'อาจารย์สมชาย ใจดี',
          'somchai@wichianburi.ac.th',
          '081-234-5678',
          'TCH-IT-012',
          teacherRole.id,
          itDept.id
        );

        db.prepare(`
          INSERT OR IGNORE INTO users (username, password_hash, full_name, email, phone, person_code, role_id, department_id, status)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE')
        `).run(
          'student01',
          sampleHash,
          'นางสาวพิมพ์ชนก รักเรียน',
          'pimchanok@wichianburi.ac.th',
          '089-876-5432',
          '67209010015',
          studentRole.id,
          bcDept.id
        );

        // Seed 1 sample active borrow request + 1 pending request so dashboard & workflow have realistic initial data
        const teacher = db.prepare("SELECT id, department_id FROM users WHERE username = 'teacher01'").get() as
          | { id: number; department_id: number }
          | undefined;
        const student = db.prepare("SELECT id, department_id FROM users WHERE username = 'student01'").get() as
          | { id: number; department_id: number }
          | undefined;
        const proj = db.prepare("SELECT id FROM equipment WHERE asset_code = 'WIC-PJ-001'").get() as { id: number } | undefined;
        const tablet = db.prepare("SELECT id FROM equipment WHERE asset_code = 'WIC-TB-001'").get() as { id: number } | undefined;

        if (teacher && proj) {
          const tomorrow = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10) + ' 16:30';
          const today = new Date().toISOString().slice(0, 10) + ' 08:30';
          const reqRes = db.prepare(`
            INSERT INTO borrow_requests (request_code, user_id, department_id, purpose, borrow_date, due_date, disbursed_at, status, approved_by)
            VALUES ('REQ-2026-DEMO1', ?, ?, 'ใช้ประกอบการสอนรายวิชาเครือข่ายคอมพิวเตอร์ ห้อง 302', ?, ?, datetime('now', 'localtime'), 'BORROWED', ?)
          `).run(teacher.id, teacher.department_id, today, tomorrow, adminId);
          db.prepare("INSERT INTO borrow_items (request_id, equipment_id, item_status) VALUES (?, ?, 'BORROWED')").run(
            reqRes.lastInsertRowid,
            proj.id
          );
          db.prepare("INSERT INTO approvals (request_id, action, actor_id, remark) VALUES (?, 'DISBURSED', ?, 'อนุมัติและจ่ายอุปกรณ์เรียบร้อย')").run(
            reqRes.lastInsertRowid,
            adminId
          );
          db.prepare("UPDATE equipment SET status = 'BORROWED' WHERE id = ?").run(proj.id);
        }

        if (student && tablet) {
          const due = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10) + ' 16:00';
          const today = new Date().toISOString().slice(0, 10) + ' 09:00';
          const reqRes2 = db.prepare(`
            INSERT INTO borrow_requests (request_code, user_id, department_id, purpose, borrow_date, due_date, status)
            VALUES ('REQ-2026-DEMO2', ?, ?, 'จัดทำโครงงานวิชาชีพการออกแบบสื่อดิจิทัล', ?, ?, 'PENDING')
          `).run(student.id, student.department_id, today, due);
          db.prepare("INSERT INTO borrow_items (request_id, equipment_id, item_status) VALUES (?, ?, 'PENDING')").run(
            reqRes2.lastInsertRowid,
            tablet.id
          );
          db.prepare("UPDATE equipment SET status = 'PENDING' WHERE id = ?").run(tablet.id);
          createNotification({
            userId: adminId,
            type: 'NEW_REQUEST',
            title: 'มีคำขอยืมอุปกรณ์ใหม่ (REQ-2026-DEMO2)',
            message: 'นางสาวพิมพ์ชนก รักเรียน ส่งคำขอยืมแท็บเล็ต iPad Air M2',
            relatedRequestId: Number(reqRes2.lastInsertRowid),
          });
        }
      }

      logActivity({
        userId: adminId,
        action: 'BOOTSTRAP_ADMIN',
        entityType: 'users',
        entityId: adminId,
        details: `ตั้งค่าผู้ดูแลระบบเริ่มต้น (${username.trim()})`,
        ipAddress: getClientIp(req),
      });

      return adminId;
    });

    try {
      const adminId = bootstrapTx();
      const user = db.prepare(`
        SELECT u.id, u.username, u.full_name, u.email, u.phone, u.person_code, u.status,
               r.code as role, r.name_th as role_name,
               d.id as department_id, d.name_th as department_name
        FROM users u
        JOIN roles r ON u.role_id = r.id
        LEFT JOIN departments d ON u.department_id = d.id
        WHERE u.id = ?
      `).get(adminId) as Record<string, unknown>;

      const token = signToken(adminId, String(user.username), 'ADMIN');
      res.status(201).json({ token, user });
    } catch (err) {
      if (err instanceof Error && err.message === 'ALREADY_CLAIMED') {
        res.status(403).json({ error: 'ระบบได้ตั้งค่าผู้ดูแลระบบไปแล้ว กรุณาเข้าสู่ระบบตามปกติ' });
        return;
      }
      res.status(500).json({ error: 'เกิดข้อผิดพลาดในการตั้งค่าระบบเริ่มต้น' });
    }
  });

  app.post('/api/auth/login', (req, res) => {
    const { username, password } = req.body || {};
    if (!username || !password || typeof username !== 'string' || typeof password !== 'string') {
      res.status(400).json({ error: 'กรุณากรอกชื่อผู้ใช้และรหัสผ่าน' });
      return;
    }

    const userRow = db.prepare(`
      SELECT u.*, r.code as role, r.name_th as role_name, d.name_th as department_name
      FROM users u
      JOIN roles r ON u.role_id = r.id
      LEFT JOIN departments d ON u.department_id = d.id
      WHERE u.username = ?
    `).get(username.trim()) as (Record<string, unknown> & {
      id: number;
      username: string;
      password_hash: string;
      status: string;
      role: RoleCode;
    }) | undefined;

    if (!userRow || !verifyPassword(password, userRow.password_hash)) {
      res.status(401).json({ error: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง' });
      return;
    }

    if (userRow.status !== 'ACTIVE') {
      res.status(403).json({ error: 'บัญชีผู้ใช้นี้ถูกระงับการใช้งาน กรุณาติดต่อผู้ดูแลระบบ' });
      return;
    }

    syncOverdueAndDueSoon();
    logActivity({
      userId: userRow.id,
      action: 'LOGIN',
      entityType: 'users',
      entityId: userRow.id,
      details: `เข้าสู่ระบบ (${userRow.role})`,
      ipAddress: getClientIp(req),
    });

    const token = signToken(userRow.id, userRow.username, userRow.role);
    const { password_hash: _removed, ...safeUser } = userRow;
    res.json({ token, user: safeUser });
  });

  app.post('/api/auth/register', (req, res) => {
    const { username, password, fullName, email, phone, personCode, roleCode, departmentId } = req.body || {};

    if (!username || typeof username !== 'string' || username.trim().length < 3) {
      res.status(400).json({ error: 'ชื่อผู้ใช้ต้องมีอย่างน้อย 3 ตัวอักษร' });
      return;
    }
    if (!password || typeof password !== 'string' || password.length < 6) {
      res.status(400).json({ error: 'รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร' });
      return;
    }
    if (!fullName || typeof fullName !== 'string' || fullName.trim().length < 2) {
      res.status(400).json({ error: 'กรุณากรอกชื่อ-นามสกุล' });
      return;
    }
    // Strictly prevent self-registration as ADMIN
    const safeRoleCode = roleCode === 'TEACHER' ? 'TEACHER' : 'STUDENT';
    const roleRow = db.prepare('SELECT id FROM roles WHERE code = ?').get(safeRoleCode) as { id: number };

    const exists = db.prepare('SELECT id FROM users WHERE username = ?').get(username.trim());
    if (exists) {
      res.status(409).json({ error: 'ชื่อผู้ใช้นี้ถูกใช้งานแล้ว กรุณาใช้ชื่อผู้ใช้อื่น' });
      return;
    }

    const deptIdNum = departmentId ? Number(departmentId) : null;
    if (deptIdNum) {
      const deptExists = db.prepare('SELECT id FROM departments WHERE id = ?').get(deptIdNum);
      if (!deptExists) {
        res.status(400).json({ error: 'ไม่พบแผนกวิชาที่เลือก' });
        return;
      }
    }

    const result = db.prepare(`
      INSERT INTO users (username, password_hash, full_name, email, phone, person_code, role_id, department_id, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE')
    `).run(
      username.trim(),
      hashPassword(password),
      fullName.trim(),
      email ? String(email).trim() : null,
      phone ? String(phone).trim() : null,
      personCode ? String(personCode).trim() : null,
      roleRow.id,
      deptIdNum
    );

    const userId = Number(result.lastInsertRowid);
    logActivity({
      userId,
      action: 'REGISTER',
      entityType: 'users',
      entityId: userId,
      details: `สมัครสมาชิกใหม่ (${safeRoleCode})`,
      ipAddress: getClientIp(req),
    });

    const safeUser = db.prepare(`
      SELECT u.id, u.username, u.full_name, u.email, u.phone, u.person_code, u.status,
             r.code as role, r.name_th as role_name, u.department_id, d.name_th as department_name
      FROM users u
      JOIN roles r ON u.role_id = r.id
      LEFT JOIN departments d ON u.department_id = d.id
      WHERE u.id = ?
    `).get(userId);

    const token = signToken(userId, username.trim(), safeRoleCode);
    res.status(201).json({ token, user: safeUser });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = db.prepare(`
      SELECT u.id, u.username, u.full_name, u.email, u.phone, u.person_code, u.status,
             r.code as role, r.name_th as role_name, u.department_id, d.name_th as department_name,
             u.created_at
      FROM users u
      JOIN roles r ON u.role_id = r.id
      LEFT JOIN departments d ON u.department_id = d.id
      WHERE u.id = ?
    `).get(req.user!.userId);

    if (!user) {
      res.status(404).json({ error: 'ไม่พบข้อมูลผู้ใช้' });
      return;
    }
    res.json({ user });
  });

  app.patch('/api/auth/profile', requireAuth, (req: AuthenticatedRequest, res) => {
    const { fullName, email, phone, personCode, departmentId, currentPassword, newPassword } = req.body || {};
    const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user!.userId) as
      | (Record<string, unknown> & { password_hash: string })
      | undefined;

    if (!userRow) {
      res.status(404).json({ error: 'ไม่พบผู้ใช้' });
      return;
    }

    let nextPasswordHash = userRow.password_hash;
    if (newPassword) {
      if (typeof newPassword !== 'string' || newPassword.length < 6) {
        res.status(400).json({ error: 'รหัสผ่านใหม่ต้องมีอย่างน้อย 6 ตัวอักษร' });
        return;
      }
      if (!currentPassword || !verifyPassword(String(currentPassword), userRow.password_hash)) {
        res.status(400).json({ error: 'รหัสผ่านเดิมไม่ถูกต้อง' });
        return;
      }
      nextPasswordHash = hashPassword(newPassword);
    }

    db.prepare(`
      UPDATE users
      SET full_name = ?, email = ?, phone = ?, person_code = ?, department_id = ?,
          password_hash = ?, updated_at = datetime('now', 'localtime')
      WHERE id = ?
    `).run(
      fullName ? String(fullName).trim() : userRow.full_name,
      email !== undefined ? (email ? String(email).trim() : null) : userRow.email,
      phone !== undefined ? (phone ? String(phone).trim() : null) : userRow.phone,
      personCode !== undefined ? (personCode ? String(personCode).trim() : null) : userRow.person_code,
      departmentId !== undefined ? (departmentId ? Number(departmentId) : null) : userRow.department_id,
      nextPasswordHash,
      req.user!.userId
    );

    logActivity({
      userId: req.user!.userId,
      action: 'UPDATE_PROFILE',
      entityType: 'users',
      entityId: req.user!.userId,
      details: newPassword ? 'อัปเดตข้อมูลส่วนตัวและเปลี่ยนรหัสผ่าน' : 'อัปเดตข้อมูลส่วนตัว',
      ipAddress: getClientIp(req),
    });

    const updated = db.prepare(`
      SELECT u.id, u.username, u.full_name, u.email, u.phone, u.person_code, u.status,
             r.code as role, r.name_th as role_name, u.department_id, d.name_th as department_name
      FROM users u
      JOIN roles r ON u.role_id = r.id
      LEFT JOIN departments d ON u.department_id = d.id
      WHERE u.id = ?
    `).get(req.user!.userId);

    res.json({ user: updated });
  });

  // =========================================================================
  // DASHBOARD
  // =========================================================================
  app.get('/api/dashboard', requireAuth, (req: AuthenticatedRequest, res) => {
    syncOverdueAndDueSoon();
    const isAdmin = req.user!.role === 'ADMIN';

    const equipmentCounts = db.prepare(`
      SELECT
        COUNT(*) as total,
        SUM(CASE WHEN status = 'AVAILABLE' THEN 1 ELSE 0 END) as available,
        SUM(CASE WHEN status = 'PENDING' THEN 1 ELSE 0 END) as pending,
        SUM(CASE WHEN status = 'BORROWED' THEN 1 ELSE 0 END) as borrowed,
        SUM(CASE WHEN status = 'OVERDUE' THEN 1 ELSE 0 END) as overdue,
        SUM(CASE WHEN status IN ('DAMAGED', 'MAINTENANCE') THEN 1 ELSE 0 END) as damaged_or_maint
      FROM equipment
      WHERE status != 'RETIRED'
    `).get();

    if (isAdmin) {
      const pendingRequestsCount = (db.prepare(`
        SELECT COUNT(*) as c FROM borrow_requests WHERE status = 'PENDING'
      `).get() as { c: number }).c;

      const overdueRequestsCount = (db.prepare(`
        SELECT COUNT(*) as c FROM borrow_requests WHERE status = 'OVERDUE'
      `).get() as { c: number }).c;

      const monthlyStats = db.prepare(`
        SELECT strftime('%Y-%m', created_at) as month,
               COUNT(*) as total_requests,
               SUM(CASE WHEN status IN ('BORROWED', 'RETURNED', 'PARTIAL_RETURN', 'OVERDUE') THEN 1 ELSE 0 END) as approved_count
        FROM borrow_requests
        GROUP BY strftime('%Y-%m', created_at)
        ORDER BY month DESC
        LIMIT 6
      `).all().reverse();

      const topEquipment = db.prepare(`
        SELECT e.id, e.asset_code, e.name, c.name_th as category_name, COUNT(bi.id) as borrow_count
        FROM borrow_items bi
        JOIN equipment e ON bi.equipment_id = e.id
        JOIN categories c ON e.category_id = c.id
        WHERE bi.item_status != 'CANCELLED'
        GROUP BY e.id
        ORDER BY borrow_count DESC
        LIMIT 5
      `).all();

      const topBorrowers = db.prepare(`
        SELECT u.id, u.full_name, u.person_code, d.name_th as department_name, COUNT(br.id) as request_count
        FROM borrow_requests br
        JOIN users u ON br.user_id = u.id
        LEFT JOIN departments d ON u.department_id = d.id
        WHERE br.status != 'CANCELLED'
        GROUP BY u.id
        ORDER BY request_count DESC
        LIMIT 5
      `).all();

      const recentRequests = db.prepare(`
        SELECT br.id, br.request_code, br.status, br.borrow_date, br.due_date, br.created_at,
               u.full_name as borrower_name, d.name_th as department_name,
               (SELECT COUNT(*) FROM borrow_items bi WHERE bi.request_id = br.id) as item_count
        FROM borrow_requests br
        JOIN users u ON br.user_id = u.id
        LEFT JOIN departments d ON br.department_id = d.id
        ORDER BY br.created_at DESC
        LIMIT 8
      `).all();

      res.json({
        equipmentCounts,
        pendingRequestsCount,
        overdueRequestsCount,
        monthlyStats,
        topEquipment,
        topBorrowers,
        recentRequests,
      });
      return;
    }

    // Teacher / Student personal dashboard
    const myStats = db.prepare(`
      SELECT
        COUNT(*) as total_requests,
        SUM(CASE WHEN status = 'PENDING' THEN 1 ELSE 0 END) as pending_count,
        SUM(CASE WHEN status IN ('BORROWED', 'PARTIAL_RETURN') THEN 1 ELSE 0 END) as active_borrowed,
        SUM(CASE WHEN status = 'OVERDUE' THEN 1 ELSE 0 END) as overdue_count,
        SUM(CASE WHEN status = 'RETURNED' THEN 1 ELSE 0 END) as returned_count
      FROM borrow_requests
      WHERE user_id = ?
    `).get(req.user!.userId);

    const myRecentRequests = db.prepare(`
      SELECT br.id, br.request_code, br.status, br.purpose, br.borrow_date, br.due_date, br.created_at,
             (SELECT COUNT(*) FROM borrow_items bi WHERE bi.request_id = br.id) as item_count
      FROM borrow_requests br
      WHERE br.user_id = ?
      ORDER BY br.created_at DESC
      LIMIT 8
    `).all(req.user!.userId);

    res.json({
      equipmentCounts,
      myStats,
      myRecentRequests,
    });
  });

  // =========================================================================
  // DEPARTMENTS & CATEGORIES
  // =========================================================================
  app.get('/api/departments', requireAuth, (_req, res) => {
    const rows = db.prepare(`
      SELECT d.*, (SELECT COUNT(*) FROM users u WHERE u.department_id = d.id) as user_count
      FROM departments d ORDER BY d.id ASC
    `).all();
    res.json({ departments: rows });
  });

  app.post('/api/departments', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const { code, name_th, building } = req.body || {};
    if (!code || !name_th) {
      res.status(400).json({ error: 'กรุณากรอกรหัสและชื่อแผนกวิชา/หน่วยงาน' });
      return;
    }
    try {
      const result = db.prepare('INSERT INTO departments (code, name_th, building) VALUES (?, ?, ?)').run(
        String(code).trim().toUpperCase(),
        String(name_th).trim(),
        building ? String(building).trim() : null
      );
      logActivity({
        userId: req.user!.userId,
        action: 'CREATE_DEPARTMENT',
        entityType: 'departments',
        entityId: result.lastInsertRowid,
        details: `${code} - ${name_th}`,
        ipAddress: getClientIp(req),
      });
      res.status(201).json({ id: result.lastInsertRowid });
    } catch {
      res.status(409).json({ error: 'รหัสแผนกวิชานี้มีอยู่ในระบบแล้ว' });
    }
  });

  app.put('/api/departments/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const { code, name_th, building } = req.body || {};
    if (!code || !name_th) {
      res.status(400).json({ error: 'กรุณากรอกรหัสและชื่อแผนกวิชา/หน่วยงาน' });
      return;
    }
    try {
      db.prepare('UPDATE departments SET code = ?, name_th = ?, building = ? WHERE id = ?').run(
        String(code).trim().toUpperCase(),
        String(name_th).trim(),
        building ? String(building).trim() : null,
        Number(req.params.id)
      );
      res.json({ ok: true });
    } catch {
      res.status(409).json({ error: 'รหัสแผนกซ้ำกับรายการอื่น' });
    }
  });

  app.delete('/api/departments/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const inUse = db.prepare('SELECT id FROM users WHERE department_id = ? LIMIT 1').get(id);
    if (inUse) {
      res.status(409).json({ error: 'ไม่สามารถลบแผนกวิชาที่มีผู้ใช้งานสังกัดอยู่ได้' });
      return;
    }
    db.prepare('DELETE FROM departments WHERE id = ?').run(id);
    res.json({ ok: true });
  });

  app.get('/api/categories', requireAuth, (_req, res) => {
    const rows = db.prepare(`
      SELECT c.*, (SELECT COUNT(*) FROM equipment e WHERE e.category_id = c.id) as equipment_count
      FROM categories c ORDER BY c.id ASC
    `).all();
    res.json({ categories: rows });
  });

  app.post('/api/categories', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const { code, name_th, description } = req.body || {};
    if (!code || !name_th) {
      res.status(400).json({ error: 'กรุณากรอกรหัสและชื่อประเภทอุปกรณ์' });
      return;
    }
    try {
      const result = db.prepare('INSERT INTO categories (code, name_th, description) VALUES (?, ?, ?)').run(
        String(code).trim().toUpperCase(),
        String(name_th).trim(),
        description ? String(description).trim() : null
      );
      logActivity({
        userId: req.user!.userId,
        action: 'CREATE_CATEGORY',
        entityType: 'categories',
        entityId: result.lastInsertRowid,
        details: `${code} - ${name_th}`,
        ipAddress: getClientIp(req),
      });
      res.status(201).json({ id: result.lastInsertRowid });
    } catch {
      res.status(409).json({ error: 'รหัสประเภทอุปกรณ์นี้มีอยู่ในระบบแล้ว' });
    }
  });

  app.put('/api/categories/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const { code, name_th, description } = req.body || {};
    if (!code || !name_th) {
      res.status(400).json({ error: 'กรุณากรอกรหัสและชื่อประเภทอุปกรณ์' });
      return;
    }
    try {
      db.prepare('UPDATE categories SET code = ?, name_th = ?, description = ? WHERE id = ?').run(
        String(code).trim().toUpperCase(),
        String(name_th).trim(),
        description ? String(description).trim() : null,
        Number(req.params.id)
      );
      res.json({ ok: true });
    } catch {
      res.status(409).json({ error: 'รหัสประเภทอุปกรณ์ซ้ำกับรายการอื่น' });
    }
  });

  app.delete('/api/categories/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const inUse = db.prepare('SELECT id FROM equipment WHERE category_id = ? LIMIT 1').get(id);
    if (inUse) {
      res.status(409).json({ error: 'ไม่สามารถลบประเภทอุปกรณ์ที่มีครุภัณฑ์ผูกอยู่ได้' });
      return;
    }
    db.prepare('DELETE FROM categories WHERE id = ?').run(id);
    res.json({ ok: true });
  });

  // =========================================================================
  // EQUIPMENT MANAGEMENT & QR CODE
  // =========================================================================
  app.get('/api/equipment', requireAuth, (req, res) => {
    syncOverdueAndDueSoon();
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const categoryId = req.query.categoryId ? Number(req.query.categoryId) : null;
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';

    let sql = `
      SELECT e.*, c.name_th as category_name, c.code as category_code
      FROM equipment e
      JOIN categories c ON e.category_id = c.id
      WHERE 1=1
    `;
    const params: Array<string | number> = [];

    if (search) {
      sql += ` AND (e.asset_code LIKE ? OR e.name LIKE ? OR e.brand LIKE ? OR e.model LIKE ? OR e.serial_number LIKE ? OR e.storage_location LIKE ?)`;
      const like = `%${search}%`;
      params.push(like, like, like, like, like, like);
    }
    if (categoryId) {
      sql += ` AND e.category_id = ?`;
      params.push(categoryId);
    }
    if (status) {
      sql += ` AND e.status = ?`;
      params.push(status);
    }
    sql += ` ORDER BY e.id DESC`;

    const items = db.prepare(sql).all(...params);
    res.json({ equipment: items });
  });

  app.get('/api/equipment/:id', requireAuth, async (req, res) => {
    const id = Number(req.params.id);
    const item = db.prepare(`
      SELECT e.*, c.name_th as category_name, c.code as category_code
      FROM equipment e
      JOIN categories c ON e.category_id = c.id
      WHERE e.id = ?
    `).get(id) as (Record<string, unknown> & { asset_code: string; name: string }) | undefined;

    if (!item) {
      res.status(404).json({ error: 'ไม่พบข้อมูลอุปกรณ์' });
      return;
    }

    const qrPayload = JSON.stringify({
      college: 'WIC',
      asset_code: item.asset_code,
      equipment_id: id,
    });
    const qrDataUrl = await QRCode.toDataURL(qrPayload, { width: 220, margin: 1 });

    const borrowHistory = db.prepare(`
      SELECT br.id as request_id, br.request_code, br.borrow_date, br.due_date, br.status as request_status,
             bi.item_status, bi.returned_at, bi.return_condition,
             u.full_name as borrower_name, d.name_th as department_name
      FROM borrow_items bi
      JOIN borrow_requests br ON bi.request_id = br.id
      JOIN users u ON br.user_id = u.id
      LEFT JOIN departments d ON br.department_id = d.id
      WHERE bi.equipment_id = ?
      ORDER BY br.created_at DESC
      LIMIT 20
    `).all(id);

    const maintenanceHistory = db.prepare(`
      SELECT m.*, u.full_name as reporter_name
      FROM maintenance m
      LEFT JOIN users u ON m.reported_by = u.id
      WHERE m.equipment_id = ?
      ORDER BY m.created_at DESC
    `).all(id);

    res.json({
      equipment: item,
      qrDataUrl,
      borrowHistory,
      maintenanceHistory,
    });
  });

  app.post('/api/equipment', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const {
      asset_code,
      name,
      category_id,
      brand,
      model,
      serial_number,
      description,
      image_url,
      storage_location,
      acquired_date,
      status,
      notes,
    } = req.body || {};

    if (!asset_code || !name || !category_id) {
      res.status(400).json({ error: 'กรุณากรอกรหัสครุภัณฑ์ ชื่ออุปกรณ์ และประเภทอุปกรณ์' });
      return;
    }

    let safeImg: string | null = null;
    try {
      safeImg = sanitizeImageInput(image_url);
    } catch (e) {
      res.status(400).json({ error: e instanceof Error ? e.message : 'รูปภาพไม่ถูกต้อง' });
      return;
    }

    const validStatuses = ['AVAILABLE', 'MAINTENANCE', 'DAMAGED', 'RETIRED'];
    const safeStatus = validStatuses.includes(status) ? status : 'AVAILABLE';

    try {
      const result = db.prepare(`
        INSERT INTO equipment (
          asset_code, name, category_id, brand, model, serial_number,
          description, image_url, storage_location, acquired_date, status, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        String(asset_code).trim().toUpperCase(),
        String(name).trim(),
        Number(category_id),
        brand ? String(brand).trim() : null,
        model ? String(model).trim() : null,
        serial_number ? String(serial_number).trim() : null,
        description ? String(description).trim() : null,
        safeImg,
        storage_location ? String(storage_location).trim() : null,
        acquired_date ? String(acquired_date).trim() : null,
        safeStatus,
        notes ? String(notes).trim() : null
      );

      logActivity({
        userId: req.user!.userId,
        action: 'CREATE_EQUIPMENT',
        entityType: 'equipment',
        entityId: result.lastInsertRowid,
        details: `เพิ่มอุปกรณ์ ${asset_code} - ${name}`,
        ipAddress: getClientIp(req),
      });

      res.status(201).json({ id: result.lastInsertRowid });
    } catch {
      res.status(409).json({ error: 'รหัสครุภัณฑ์ (Asset Code) นี้มีอยู่ในระบบแล้ว' });
    }
  });

  app.post('/api/equipment/bulk', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const rows = Array.isArray(req.body?.items) ? req.body.items : [];
    if (rows.length === 0) {
      res.status(400).json({ error: 'ไม่พบข้อมูลรายการอุปกรณ์สำหรับนำเข้า' });
      return;
    }

    const cats = db.prepare('SELECT id, code, name_th FROM categories').all() as Array<{
      id: number;
      code: string;
      name_th: string;
    }>;
    const defaultCatId = cats[0]?.id;
    if (!defaultCatId) {
      res.status(400).json({ error: 'กรุณาสร้างประเภทอุปกรณ์อย่างน้อย 1 ประเภทก่อนนำเข้า' });
      return;
    }

    const insertStmt = db.prepare(`
      INSERT INTO equipment (
        asset_code, name, category_id, brand, model, serial_number,
        description, storage_location, acquired_date, status, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const bulkTx = db.transaction((items: Array<Record<string, unknown>>) => {
      let inserted = 0;
      const skipped: Array<{ asset_code: string; reason: string }> = [];

      for (const row of items) {
        const assetCode = String(row.asset_code || '').trim().toUpperCase();
        const name = String(row.name || '').trim();
        if (!assetCode || !name) {
          skipped.push({ asset_code: assetCode || '-', reason: 'ไม่มีรหัสครุภัณฑ์หรือชื่ออุปกรณ์' });
          continue;
        }
        const exists = db.prepare('SELECT id FROM equipment WHERE asset_code = ?').get(assetCode);
        if (exists) {
          skipped.push({ asset_code: assetCode, reason: 'รหัสครุภัณฑ์ซ้ำในระบบ' });
          continue;
        }

        const catMatch = cats.find(
          (c) =>
            c.code.toUpperCase() === String(row.category_code || '').trim().toUpperCase() ||
            c.name_th === String(row.category_name || '').trim()
        );
        const catId = row.category_id ? Number(row.category_id) : catMatch?.id || defaultCatId;

        const validStatuses = ['AVAILABLE', 'MAINTENANCE', 'DAMAGED', 'RETIRED'];
        const st = validStatuses.includes(String(row.status || '').toUpperCase())
          ? String(row.status).toUpperCase()
          : 'AVAILABLE';

        insertStmt.run(
          assetCode,
          name,
          catId,
          row.brand ? String(row.brand).trim() : null,
          row.model ? String(row.model).trim() : null,
          row.serial_number ? String(row.serial_number).trim() : null,
          row.description ? String(row.description).trim() : null,
          row.storage_location ? String(row.storage_location).trim() : null,
          row.acquired_date ? String(row.acquired_date).trim() : null,
          st,
          row.notes ? String(row.notes).trim() : null
        );
        inserted++;
      }
      return { inserted, skipped };
    });

    const summary = bulkTx(rows);
    logActivity({
      userId: req.user!.userId,
      action: 'BULK_IMPORT_EQUIPMENT',
      entityType: 'equipment',
      details: `นำเข้าอุปกรณ์สำเร็จ ${summary.inserted} รายการ (ข้าม ${summary.skipped.length} รายการ)`,
      ipAddress: getClientIp(req),
    });

    res.status(201).json(summary);
  });

  app.put('/api/equipment/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM equipment WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'ไม่พบข้อมูลอุปกรณ์' });
      return;
    }

    const {
      asset_code,
      name,
      category_id,
      brand,
      model,
      serial_number,
      description,
      image_url,
      storage_location,
      acquired_date,
      status,
      notes,
    } = req.body || {};

    let safeImg = existing.image_url as string | null;
    if (image_url !== undefined) {
      try {
        safeImg = sanitizeImageInput(image_url);
      } catch (e) {
        res.status(400).json({ error: e instanceof Error ? e.message : 'รูปภาพไม่ถูกต้อง' });
        return;
      }
    }

    // Do not allow manually changing status away from BORROWED/PENDING/OVERDUE if active borrow item exists
    if (status && status !== existing.status && ['BORROWED', 'PENDING', 'OVERDUE'].includes(String(existing.status))) {
      const activeItem = db.prepare(`
        SELECT id FROM borrow_items WHERE equipment_id = ? AND item_status IN ('PENDING', 'APPROVED', 'BORROWED') LIMIT 1
      `).get(id);
      if (activeItem) {
        res.status(409).json({ error: 'อุปกรณ์นี้อยู่ระหว่างการยืมหรือรออนุมัติ ไม่สามารถเปลี่ยนสถานะด้วยตนเองได้' });
        return;
      }
    }

    try {
      db.prepare(`
        UPDATE equipment
        SET asset_code = ?, name = ?, category_id = ?, brand = ?, model = ?, serial_number = ?,
            description = ?, image_url = ?, storage_location = ?, acquired_date = ?, status = ?, notes = ?,
            updated_at = datetime('now', 'localtime')
        WHERE id = ?
      `).run(
        asset_code ? String(asset_code).trim().toUpperCase() : existing.asset_code,
        name ? String(name).trim() : existing.name,
        category_id ? Number(category_id) : existing.category_id,
        brand !== undefined ? (brand ? String(brand).trim() : null) : existing.brand,
        model !== undefined ? (model ? String(model).trim() : null) : existing.model,
        serial_number !== undefined ? (serial_number ? String(serial_number).trim() : null) : existing.serial_number,
        description !== undefined ? (description ? String(description).trim() : null) : existing.description,
        safeImg,
        storage_location !== undefined ? (storage_location ? String(storage_location).trim() : null) : existing.storage_location,
        acquired_date !== undefined ? (acquired_date ? String(acquired_date).trim() : null) : existing.acquired_date,
        status || existing.status,
        notes !== undefined ? (notes ? String(notes).trim() : null) : existing.notes,
        id
      );

      logActivity({
        userId: req.user!.userId,
        action: 'UPDATE_EQUIPMENT',
        entityType: 'equipment',
        entityId: id,
        details: `แก้ไขข้อมูลอุปกรณ์ ${asset_code || existing.asset_code}`,
        ipAddress: getClientIp(req),
      });

      res.json({ ok: true });
    } catch {
      res.status(409).json({ error: 'รหัสครุภัณฑ์ซ้ำกับรายการอื่นในระบบ' });
    }
  });

  app.delete('/api/equipment/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT asset_code, name FROM equipment WHERE id = ?').get(id) as
      | { asset_code: string; name: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'ไม่พบข้อมูลอุปกรณ์' });
      return;
    }

    const usedBorrow = db.prepare('SELECT id FROM borrow_items WHERE equipment_id = ? LIMIT 1').get(id);
    const usedMaint = db.prepare('SELECT id FROM maintenance WHERE equipment_id = ? LIMIT 1').get(id);
    if (usedBorrow || usedMaint) {
      res.status(409).json({
        error: 'อุปกรณ์นี้มีประวัติการยืม-คืนหรือซ่อมบำรุงในระบบแล้ว ไม่สามารถลบถาวรได้ (กรุณาเปลี่ยนสถานะเป็น "เลิกใช้งาน / RETIRED" แทน)',
      });
      return;
    }

    db.prepare('DELETE FROM equipment WHERE id = ?').run(id);
    logActivity({
      userId: req.user!.userId,
      action: 'DELETE_EQUIPMENT',
      entityType: 'equipment',
      entityId: id,
      details: `ลบอุปกรณ์ ${existing.asset_code} (${existing.name})`,
      ipAddress: getClientIp(req),
    });
    res.json({ ok: true });
  });

  // =========================================================================
  // BORROWING WORKFLOW (ATOMIC TRANSACTIONS)
  // =========================================================================
  app.get('/api/borrow-requests', requireAuth, (req: AuthenticatedRequest, res) => {
    syncOverdueAndDueSoon();
    const isAdmin = req.user!.role === 'ADMIN';
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

    let sql = `
      SELECT br.*,
             u.full_name as borrower_name, u.person_code as borrower_code, u.phone as borrower_phone,
             r.code as borrower_role,
             d.name_th as department_name,
             ap.full_name as approver_name
      FROM borrow_requests br
      JOIN users u ON br.user_id = u.id
      JOIN roles r ON u.role_id = r.id
      LEFT JOIN departments d ON br.department_id = d.id
      LEFT JOIN users ap ON br.approved_by = ap.id
      WHERE 1=1
    `;
    const params: Array<string | number> = [];

    if (!isAdmin) {
      sql += ` AND br.user_id = ?`;
      params.push(req.user!.userId);
    }
    if (status) {
      sql += ` AND br.status = ?`;
      params.push(status);
    }
    if (search) {
      sql += ` AND (br.request_code LIKE ? OR br.purpose LIKE ? OR u.full_name LIKE ? OR u.person_code LIKE ?)`;
      const like = `%${search}%`;
      params.push(like, like, like, like);
    }

    sql += ` ORDER BY br.created_at DESC`;
    const requests = db.prepare(sql).all(...params) as Array<Record<string, unknown> & { id: number }>;

    const itemsStmt = db.prepare(`
      SELECT bi.*, e.asset_code, e.name as equipment_name, e.brand, e.model, e.serial_number,
             e.storage_location, e.status as equipment_status, c.name_th as category_name
      FROM borrow_items bi
      JOIN equipment e ON bi.equipment_id = e.id
      JOIN categories c ON e.category_id = c.id
      WHERE bi.request_id = ?
    `);

    const enriched = requests.map((r) => ({
      ...r,
      items: itemsStmt.all(r.id),
    }));

    res.json({ requests: enriched });
  });

  app.get('/api/borrow-requests/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    syncOverdueAndDueSoon();
    const id = Number(req.params.id);
    const request = db.prepare(`
      SELECT br.*,
             u.full_name as borrower_name, u.person_code as borrower_code, u.phone as borrower_phone, u.email as borrower_email,
             r.code as borrower_role, r.name_th as borrower_role_name,
             d.name_th as department_name,
             ap.full_name as approver_name
      FROM borrow_requests br
      JOIN users u ON br.user_id = u.id
      JOIN roles r ON u.role_id = r.id
      LEFT JOIN departments d ON br.department_id = d.id
      LEFT JOIN users ap ON br.approved_by = ap.id
      WHERE br.id = ?
    `).get(id) as (Record<string, unknown> & { user_id: number }) | undefined;

    if (!request) {
      res.status(404).json({ error: 'ไม่พบคำขอยืมอุปกรณ์' });
      return;
    }

    if (req.user!.role !== 'ADMIN' && request.user_id !== req.user!.userId) {
      res.status(403).json({ error: 'คุณไม่มีสิทธิ์เข้าถึงคำขอยืมของผู้ใช้อื่น' });
      return;
    }

    const items = db.prepare(`
      SELECT bi.*, e.asset_code, e.name as equipment_name, e.brand, e.model, e.serial_number,
             e.storage_location, e.status as equipment_status, c.name_th as category_name
      FROM borrow_items bi
      JOIN equipment e ON bi.equipment_id = e.id
      JOIN categories c ON e.category_id = c.id
      WHERE bi.request_id = ?
    `).all(id);

    const approvals = db.prepare(`
      SELECT a.*, u.full_name as actor_name
      FROM approvals a
      JOIN users u ON a.actor_id = u.id
      WHERE a.request_id = ?
      ORDER BY a.created_at ASC
    `).all(id);

    const returns = db.prepare(`
      SELECT ret.*, u.full_name as receiver_name
      FROM returns ret
      JOIN users u ON ret.received_by = u.id
      WHERE ret.request_id = ?
      ORDER BY ret.returned_at DESC
    `).all(id) as Array<Record<string, unknown> & { id: number }>;

    const retItemStmt = db.prepare(`
      SELECT ri.*, e.asset_code, e.name as equipment_name
      FROM return_items ri
      JOIN equipment e ON ri.equipment_id = e.id
      WHERE ri.return_id = ?
    `);

    const returnsWithItems = returns.map((r) => ({
      ...r,
      items: retItemStmt.all(r.id),
    }));

    res.json({ request, items, approvals, returns: returnsWithItems });
  });

  app.post('/api/borrow-requests', requireAuth, (req: AuthenticatedRequest, res) => {
    const { equipmentIds, borrowDate, dueDate, purpose } = req.body || {};

    if (!Array.isArray(equipmentIds) || equipmentIds.length === 0) {
      res.status(400).json({ error: 'กรุณาเลือกอุปกรณ์อย่างน้อย 1 รายการ' });
      return;
    }
    if (!borrowDate || !dueDate || !purpose || String(purpose).trim().length < 3) {
      res.status(400).json({ error: 'กรุณาระบุวันที่ยืม วันที่คืน และวัตถุประสงค์ในการใช้งาน' });
      return;
    }

    const uniqueIds = [...new Set(equipmentIds.map((x) => Number(x)).filter((x) => Number.isInteger(x) && x > 0))];
    if (uniqueIds.length === 0) {
      res.status(400).json({ error: 'รายการอุปกรณ์ไม่ถูกต้อง' });
      return;
    }

    const borrowMs = new Date(String(borrowDate)).getTime();
    const dueMs = new Date(String(dueDate)).getTime();
    if (Number.isNaN(borrowMs) || Number.isNaN(dueMs) || dueMs <= borrowMs) {
      res.status(400).json({ error: 'วันและเวลาที่คืนต้องอยู่หลังวันและเวลาที่ยืม' });
      return;
    }

    // Check max items and max days settings
    const settingsRows = db.prepare('SELECT key, value FROM system_settings').all() as Array<{ key: string; value: string }>;
    const settings = Object.fromEntries(settingsRows.map((s) => [s.key, s.value]));
    const maxItems = Number(settings.max_items_per_request || 5);
    if (req.user!.role !== 'ADMIN' && uniqueIds.length > maxItems) {
      res.status(400).json({ error: `สามารถยืมอุปกรณ์ได้สูงสุด ${maxItems} รายการต่อ 1 คำขอ` });
      return;
    }

    const maxDays =
      req.user!.role === 'STUDENT'
        ? Number(settings.max_borrow_days_student || 3)
        : Number(settings.max_borrow_days_teacher || 14);
    const diffDays = (dueMs - borrowMs) / (1000 * 60 * 60 * 24);
    if (req.user!.role !== 'ADMIN' && diffDays > maxDays) {
      res.status(400).json({ error: `สิทธิ์ของคุณสามารถยืมได้สูงสุด ${maxDays} วันต่อคำขอ` });
      return;
    }

    const createTx = db.transaction(() => {
      const userRow = db.prepare('SELECT id, full_name, department_id, status FROM users WHERE id = ?').get(req.user!.userId) as
        | { id: number; full_name: string; department_id: number | null; status: string }
        | undefined;
      if (!userRow || userRow.status !== 'ACTIVE') {
        throw new Error('ACCOUNT_INACTIVE');
      }

      // Lock & validate every requested item is currently AVAILABLE and has no active borrow item
      for (const eqId of uniqueIds) {
        const eq = db.prepare('SELECT id, asset_code, name, status FROM equipment WHERE id = ?').get(eqId) as
          | { id: number; asset_code: string; name: string; status: string }
          | undefined;
        if (!eq) {
          throw new Error(`NOT_FOUND:${eqId}`);
        }
        if (eq.status !== 'AVAILABLE') {
          throw new Error(`UNAVAILABLE:${eq.asset_code} (${eq.name})`);
        }
        const conflict = db.prepare(`
          SELECT id FROM borrow_items
          WHERE equipment_id = ? AND item_status IN ('PENDING', 'APPROVED', 'BORROWED')
          LIMIT 1
        `).get(eqId);
        if (conflict) {
          throw new Error(`UNAVAILABLE:${eq.asset_code} (${eq.name})`);
        }
      }

      const requestCode = generateRequestCode();
      const reqRes = db.prepare(`
        INSERT INTO borrow_requests (request_code, user_id, department_id, purpose, borrow_date, due_date, status)
        VALUES (?, ?, ?, ?, ?, ?, 'PENDING')
      `).run(
        requestCode,
        userRow.id,
        userRow.department_id,
        String(purpose).trim(),
        String(borrowDate).replace('T', ' '),
        String(dueDate).replace('T', ' ')
      );
      const requestId = Number(reqRes.lastInsertRowid);

      const insertItem = db.prepare("INSERT INTO borrow_items (request_id, equipment_id, item_status) VALUES (?, ?, 'PENDING')");
      const markEqPending = db.prepare("UPDATE equipment SET status = 'PENDING', updated_at = datetime('now', 'localtime') WHERE id = ?");

      for (const eqId of uniqueIds) {
        insertItem.run(requestId, eqId);
        markEqPending.run(eqId);
      }

      notifyAllAdmins({
        type: 'NEW_REQUEST',
        title: `มีคำขอยืมอุปกรณ์ใหม่ (${requestCode})`,
        message: `${userRow.full_name} ส่งคำขอยืมอุปกรณ์จำนวน ${uniqueIds.length} รายการ`,
        relatedRequestId: requestId,
      });

      logActivity({
        userId: userRow.id,
        action: 'CREATE_BORROW_REQUEST',
        entityType: 'borrow_requests',
        entityId: requestId,
        details: `สร้างคำขอยืม ${requestCode} (${uniqueIds.length} รายการ)`,
        ipAddress: getClientIp(req),
      });

      return { id: requestId, request_code: requestCode };
    });

    try {
      const created = createTx();
      res.status(201).json(created);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.startsWith('UNAVAILABLE:')) {
        res.status(409).json({ error: `อุปกรณ์ ${msg.slice('UNAVAILABLE:'.length)} ไม่พร้อมให้ยืมหรือถูกจองไปแล้ว` });
        return;
      }
      if (msg.startsWith('NOT_FOUND:')) {
        res.status(404).json({ error: 'ไม่พบอุปกรณ์บางรายการที่เลือก' });
        return;
      }
      res.status(400).json({ error: 'ไม่สามารถบันทึกคำขอยืมได้' });
    }
  });

  app.post('/api/borrow-requests/:id/cancel', requireAuth, (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const cancelTx = db.transaction(() => {
      const br = db.prepare('SELECT * FROM borrow_requests WHERE id = ?').get(id) as
        | { id: number; user_id: number; request_code: string; status: string }
        | undefined;
      if (!br) throw new Error('NOT_FOUND');

      if (req.user!.role !== 'ADMIN' && br.user_id !== req.user!.userId) {
        throw new Error('FORBIDDEN');
      }
      if (br.status !== 'PENDING') {
        throw new Error('INVALID_STATE');
      }

      db.prepare(`
        UPDATE borrow_requests SET status = 'CANCELLED', updated_at = datetime('now', 'localtime') WHERE id = ?
      `).run(id);

      db.prepare(`
        UPDATE equipment SET status = 'AVAILABLE', updated_at = datetime('now', 'localtime')
        WHERE id IN (SELECT equipment_id FROM borrow_items WHERE request_id = ? AND item_status = 'PENDING')
      `).run(id);

      db.prepare("UPDATE borrow_items SET item_status = 'CANCELLED' WHERE request_id = ?").run(id);

      logActivity({
        userId: req.user!.userId,
        action: 'CANCEL_BORROW_REQUEST',
        entityType: 'borrow_requests',
        entityId: id,
        details: `ยกเลิกคำขอยืม ${br.request_code}`,
        ipAddress: getClientIp(req),
      });
    });

    try {
      cancelTx();
      res.json({ ok: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'FORBIDDEN') {
        res.status(403).json({ error: 'ไม่มีสิทธิ์ยกเลิกคำขอนี้' });
        return;
      }
      if (msg === 'INVALID_STATE') {
        res.status(409).json({ error: 'สามารถยกเลิกได้เฉพาะคำขอที่ยังรออนุมัติ (PENDING) เท่านั้น' });
        return;
      }
      res.status(404).json({ error: 'ไม่พบคำขอยืม' });
    }
  });

  app.post('/api/borrow-requests/:id/approve', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const { remark, disburseImmediately } = req.body || {};

    const approveTx = db.transaction(() => {
      const br = db.prepare('SELECT * FROM borrow_requests WHERE id = ?').get(id) as
        | { id: number; user_id: number; request_code: string; status: string }
        | undefined;
      if (!br) throw new Error('NOT_FOUND');
      if (br.status !== 'PENDING') throw new Error('INVALID_STATE');

      const items = db.prepare(`
        SELECT bi.id, bi.equipment_id, e.asset_code, e.name, e.status as eq_status
        FROM borrow_items bi
        JOIN equipment e ON bi.equipment_id = e.id
        WHERE bi.request_id = ?
      `).all(id) as Array<{ id: number; equipment_id: number; asset_code: string; name: string; eq_status: string }>;

      // Verify none of the items were hijacked/borrowed by another request
      for (const item of items) {
        const conflict = db.prepare(`
          SELECT id FROM borrow_items
          WHERE equipment_id = ? AND request_id != ? AND item_status IN ('APPROVED', 'BORROWED')
          LIMIT 1
        `).get(item.equipment_id, id);
        if (conflict || !['PENDING', 'AVAILABLE'].includes(item.eq_status)) {
          throw new Error(`CONFLICT:${item.asset_code} (${item.name})`);
        }
      }

      if (disburseImmediately) {
        const now = nowLocalSql();
        db.prepare(`
          UPDATE borrow_requests
          SET status = 'BORROWED', approved_by = ?, disbursed_at = ?, updated_at = datetime('now', 'localtime')
          WHERE id = ?
        `).run(req.user!.userId, now, id);

        db.prepare("UPDATE borrow_items SET item_status = 'BORROWED' WHERE request_id = ?").run(id);
        db.prepare(`
          UPDATE equipment SET status = 'BORROWED', updated_at = datetime('now', 'localtime')
          WHERE id IN (SELECT equipment_id FROM borrow_items WHERE request_id = ?)
        `).run(id);

        db.prepare("INSERT INTO approvals (request_id, action, actor_id, remark) VALUES (?, 'DISBURSED', ?, ?)").run(
          id,
          req.user!.userId,
          remark ? String(remark).trim() : 'อนุมัติและจ่ายอุปกรณ์ให้ผู้ยืมเรียบร้อย'
        );

        createNotification({
          userId: br.user_id,
          type: 'APPROVED',
          title: `คำขอยืมได้รับอนุมัติและจ่ายอุปกรณ์แล้ว (${br.request_code})`,
          message: `ผู้ดูแลระบบอนุมัติและบันทึกการจ่ายอุปกรณ์สำหรับคำขอ ${br.request_code} แล้ว`,
          relatedRequestId: id,
        });

        logActivity({
          userId: req.user!.userId,
          action: 'APPROVE_AND_DISBURSE',
          entityType: 'borrow_requests',
          entityId: id,
          details: `อนุมัติและจ่ายอุปกรณ์คำขอ ${br.request_code}`,
          ipAddress: getClientIp(req),
        });
      } else {
        db.prepare(`
          UPDATE borrow_requests
          SET status = 'APPROVED', approved_by = ?, updated_at = datetime('now', 'localtime')
          WHERE id = ?
        `).run(req.user!.userId, id);

        db.prepare("UPDATE borrow_items SET item_status = 'APPROVED' WHERE request_id = ?").run(id);
        db.prepare("INSERT INTO approvals (request_id, action, actor_id, remark) VALUES (?, 'APPROVED', ?, ?)").run(
          id,
          req.user!.userId,
          remark ? String(remark).trim() : 'อนุมัติคำขอยืม รอผู้ยืมมารับอุปกรณ์ที่ศูนย์ IT'
        );

        createNotification({
          userId: br.user_id,
          type: 'APPROVED',
          title: `คำขอยืมได้รับการอนุมัติ (${br.request_code})`,
          message: `คำขอยืม ${br.request_code} ได้รับอนุมัติแล้ว กรุณาติดต่อรับอุปกรณ์ที่ศูนย์ IT`,
          relatedRequestId: id,
        });

        logActivity({
          userId: req.user!.userId,
          action: 'APPROVE_REQUEST',
          entityType: 'borrow_requests',
          entityId: id,
          details: `อนุมัติคำขอ ${br.request_code}`,
          ipAddress: getClientIp(req),
        });
      }
    });

    try {
      approveTx();
      res.json({ ok: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.startsWith('CONFLICT:')) {
        res.status(409).json({ error: `ไม่สามารถอนุมัติได้ เนื่องจาก ${msg.slice('CONFLICT:'.length)} ถูกยืมอยู่ในรายการอื่น` });
        return;
      }
      if (msg === 'INVALID_STATE') {
        res.status(409).json({ error: 'คำขอนี้ไม่อยู่ในสถานะรออนุมัติ' });
        return;
      }
      res.status(404).json({ error: 'ไม่พบคำขอยืม' });
    }
  });

  app.post('/api/borrow-requests/:id/disburse', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const { remark } = req.body || {};

    const disburseTx = db.transaction(() => {
      const br = db.prepare('SELECT * FROM borrow_requests WHERE id = ?').get(id) as
        | { id: number; user_id: number; request_code: string; status: string }
        | undefined;
      if (!br) throw new Error('NOT_FOUND');
      if (br.status !== 'APPROVED') throw new Error('INVALID_STATE');

      const now = nowLocalSql();
      db.prepare(`
        UPDATE borrow_requests
        SET status = 'BORROWED', disbursed_at = ?, updated_at = datetime('now', 'localtime')
        WHERE id = ?
      `).run(now, id);

      db.prepare("UPDATE borrow_items SET item_status = 'BORROWED' WHERE request_id = ?").run(id);
      db.prepare(`
        UPDATE equipment SET status = 'BORROWED', updated_at = datetime('now', 'localtime')
        WHERE id IN (SELECT equipment_id FROM borrow_items WHERE request_id = ?)
      `).run(id);

      db.prepare("INSERT INTO approvals (request_id, action, actor_id, remark) VALUES (?, 'DISBURSED', ?, ?)").run(
        id,
        req.user!.userId,
        remark ? String(remark).trim() : 'จ่ายอุปกรณ์ให้ผู้ยืมเรียบร้อย'
      );

      logActivity({
        userId: req.user!.userId,
        action: 'DISBURSE_EQUIPMENT',
        entityType: 'borrow_requests',
        entityId: id,
        details: `จ่ายอุปกรณ์สำหรับคำขอ ${br.request_code}`,
        ipAddress: getClientIp(req),
      });
    });

    try {
      disburseTx();
      res.json({ ok: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'INVALID_STATE') {
        res.status(409).json({ error: 'คำขอต้องอยู่ในสถานะอนุมัติแล้ว (APPROVED) ก่อนจ่ายอุปกรณ์' });
        return;
      }
      res.status(404).json({ error: 'ไม่พบคำขอยืม' });
    }
  });

  app.post('/api/borrow-requests/:id/reject', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const reason = req.body?.reason ? String(req.body.reason).trim() : 'ไม่ผ่านเกณฑ์การอนุมัติ';

    const rejectTx = db.transaction(() => {
      const br = db.prepare('SELECT * FROM borrow_requests WHERE id = ?').get(id) as
        | { id: number; user_id: number; request_code: string; status: string }
        | undefined;
      if (!br) throw new Error('NOT_FOUND');
      if (!['PENDING', 'APPROVED'].includes(br.status)) throw new Error('INVALID_STATE');

      db.prepare(`
        UPDATE borrow_requests
        SET status = 'REJECTED', approved_by = ?, rejected_reason = ?, updated_at = datetime('now', 'localtime')
        WHERE id = ?
      `).run(req.user!.userId, reason, id);

      db.prepare(`
        UPDATE equipment SET status = 'AVAILABLE', updated_at = datetime('now', 'localtime')
        WHERE id IN (SELECT equipment_id FROM borrow_items WHERE request_id = ? AND item_status IN ('PENDING', 'APPROVED'))
      `).run(id);

      db.prepare("UPDATE borrow_items SET item_status = 'CANCELLED' WHERE request_id = ?").run(id);
      db.prepare("INSERT INTO approvals (request_id, action, actor_id, remark) VALUES (?, 'REJECTED', ?, ?)").run(
        id,
        req.user!.userId,
        reason
      );

      createNotification({
        userId: br.user_id,
        type: 'REJECTED',
        title: `คำขอยืมไม่ได้รับอนุมัติ (${br.request_code})`,
        message: `เหตุผล: ${reason}`,
        relatedRequestId: id,
      });

      logActivity({
        userId: req.user!.userId,
        action: 'REJECT_REQUEST',
        entityType: 'borrow_requests',
        entityId: id,
        details: `ปฏิเสธคำขอ ${br.request_code}: ${reason}`,
        ipAddress: getClientIp(req),
      });
    });

    try {
      rejectTx();
      res.json({ ok: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'INVALID_STATE') {
        res.status(409).json({ error: 'ไม่สามารถปฏิเสธคำขอที่จ่ายอุปกรณ์ไปแล้วได้' });
        return;
      }
      res.status(404).json({ error: 'ไม่พบคำขอยืม' });
    }
  });

  // =========================================================================
  // RETURN MANAGEMENT (FULL / PARTIAL / DAMAGED / LOST + EVIDENCE PHOTO)
  // =========================================================================
  app.post('/api/borrow-requests/:id/return', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const requestId = Number(req.params.id);
    const { items, conditionNotes, evidenceImage, returnedAt } = req.body || {};

    if (!Array.isArray(items) || items.length === 0) {
      res.status(400).json({ error: 'กรุณาเลือกรายการอุปกรณ์ที่ต้องการรับคืนอย่างน้อย 1 รายการ' });
      return;
    }

    let safeEvidence: string | null = null;
    try {
      safeEvidence = sanitizeImageInput(evidenceImage);
    } catch (e) {
      res.status(400).json({ error: e instanceof Error ? e.message : 'รูปภาพหลักฐานไม่ถูกต้อง' });
      return;
    }

    const returnTx = db.transaction(() => {
      const br = db.prepare('SELECT * FROM borrow_requests WHERE id = ?').get(requestId) as
        | { id: number; user_id: number; request_code: string; status: string }
        | undefined;
      if (!br) throw new Error('NOT_FOUND');
      if (!['BORROWED', 'PARTIAL_RETURN', 'OVERDUE'].includes(br.status)) {
        throw new Error('INVALID_STATE');
      }

      const returnTime = returnedAt ? String(returnedAt).replace('T', ' ') : nowLocalSql();
      const returnCode = generateReturnCode();

      let hasDamaged = false;
      let hasLost = false;
      const processedItems: Array<{
        borrowItemId: number;
        equipmentId: number;
        assetCode: string;
        equipmentName: string;
        condition: 'GOOD' | 'DAMAGED' | 'LOST';
        notes: string | null;
      }> = [];

      for (const entry of items) {
        const borrowItemId = Number(entry.borrowItemId);
        const condition: 'GOOD' | 'DAMAGED' | 'LOST' =
          entry.condition === 'DAMAGED' ? 'DAMAGED' : entry.condition === 'LOST' ? 'LOST' : 'GOOD';
        const noteText = entry.notes ? String(entry.notes).trim() : null;

        const bi = db.prepare(`
          SELECT bi.id, bi.equipment_id, bi.item_status, e.asset_code, e.name
          FROM borrow_items bi
          JOIN equipment e ON bi.equipment_id = e.id
          WHERE bi.id = ? AND bi.request_id = ?
        `).get(borrowItemId, requestId) as
          | { id: number; equipment_id: number; item_status: string; asset_code: string; name: string }
          | undefined;

        if (!bi) throw new Error('ITEM_NOT_FOUND');
        if (bi.item_status !== 'BORROWED') {
          throw new Error(`ALREADY_RETURNED:${bi.asset_code}`);
        }

        if (condition === 'DAMAGED') hasDamaged = true;
        if (condition === 'LOST') hasLost = true;

        processedItems.push({
          borrowItemId: bi.id,
          equipmentId: bi.equipment_id,
          assetCode: bi.asset_code,
          equipmentName: bi.name,
          condition,
          notes: noteText,
        });
      }

      // Check how many items will remain unreturned after this return
      const totalBorrowedBefore = (db.prepare(`
        SELECT COUNT(*) as c FROM borrow_items WHERE request_id = ? AND item_status = 'BORROWED'
      `).get(requestId) as { c: number }).c;

      const isPartial = processedItems.length < totalBorrowedBefore;
      let returnStatus: 'RETURNED' | 'PARTIAL_RETURN' | 'DAMAGED' | 'LOST' = 'RETURNED';
      if (isPartial) {
        returnStatus = 'PARTIAL_RETURN';
      } else if (hasLost) {
        returnStatus = 'LOST';
      } else if (hasDamaged) {
        returnStatus = 'DAMAGED';
      }

      const retRes = db.prepare(`
        INSERT INTO returns (return_code, request_id, received_by, returned_at, return_status, condition_notes, evidence_image)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(
        returnCode,
        requestId,
        req.user!.userId,
        returnTime,
        returnStatus,
        conditionNotes ? String(conditionNotes).trim() : null,
        safeEvidence
      );
      const returnId = Number(retRes.lastInsertRowid);

      for (const item of processedItems) {
        const nextBorrowItemStatus =
          item.condition === 'DAMAGED' ? 'DAMAGED' : item.condition === 'LOST' ? 'LOST' : 'RETURNED';
        db.prepare(`
          UPDATE borrow_items
          SET item_status = ?, returned_at = ?, return_condition = ?, notes = COALESCE(?, notes)
          WHERE id = ?
        `).run(nextBorrowItemStatus, returnTime, item.condition, item.notes, item.borrowItemId);

        db.prepare(`
          INSERT INTO return_items (return_id, borrow_item_id, equipment_id, condition_status, notes)
          VALUES (?, ?, ?, ?, ?)
        `).run(returnId, item.borrowItemId, item.equipmentId, item.condition, item.notes);

        // Update physical equipment status accurately; unreturned items are untouched!
        if (item.condition === 'GOOD') {
          db.prepare("UPDATE equipment SET status = 'AVAILABLE', updated_at = datetime('now', 'localtime') WHERE id = ?").run(
            item.equipmentId
          );
        } else if (item.condition === 'DAMAGED') {
          db.prepare("UPDATE equipment SET status = 'DAMAGED', updated_at = datetime('now', 'localtime') WHERE id = ?").run(
            item.equipmentId
          );
          db.prepare(`
            INSERT INTO maintenance (equipment_id, reported_by, issue_description, maintenance_status)
            VALUES (?, ?, ?, 'OPEN')
          `).run(
            item.equipmentId,
            req.user!.userId,
            item.notes || `แจ้งชำรุดจากการรับคืนใบยืม ${br.request_code} (${returnCode})`
          );
          notifyAllAdmins({
            type: 'DAMAGED',
            title: `อุปกรณ์แจ้งชำรุดขณะรับคืน (${item.assetCode})`,
            message: `${item.equipmentName} จากใบยืม ${br.request_code} ถูกบันทึกว่าชำรุด`,
            relatedRequestId: requestId,
          });
        } else if (item.condition === 'LOST') {
          db.prepare(`
            UPDATE equipment
            SET status = 'RETIRED',
                notes = TRIM(COALESCE(notes, '') || '\nสูญหายจากใบยืม ' || ? || ' เมื่อ ' || ?),
                updated_at = datetime('now', 'localtime')
            WHERE id = ?
          `).run(br.request_code, returnTime, item.equipmentId);
        }
      }

      // Update parent borrow_request status
      if (isPartial) {
        db.prepare(`
          UPDATE borrow_requests
          SET status = 'PARTIAL_RETURN', updated_at = datetime('now', 'localtime')
          WHERE id = ?
        `).run(requestId);
      } else {
        db.prepare(`
          UPDATE borrow_requests
          SET status = 'RETURNED', returned_at = ?, updated_at = datetime('now', 'localtime')
          WHERE id = ?
        `).run(returnTime, requestId);
      }

      logActivity({
        userId: req.user!.userId,
        action: isPartial ? 'PARTIAL_RETURN' : 'COMPLETE_RETURN',
        entityType: 'returns',
        entityId: returnId,
        details: `รับคืนอุปกรณ์ ${returnCode} สำหรับคำขอ ${br.request_code} (${processedItems.length} รายการ)`,
        ipAddress: getClientIp(req),
      });

      return { returnId, returnCode, returnStatus, isPartial };
    });

    try {
      const result = returnTx();
      res.status(201).json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.startsWith('ALREADY_RETURNED:')) {
        res.status(409).json({ error: `อุปกรณ์ ${msg.slice('ALREADY_RETURNED:'.length)} ถูกรับคืนไปแล้ว` });
        return;
      }
      if (msg === 'INVALID_STATE') {
        res.status(409).json({ error: 'คำขอนี้ไม่อยู่ในสถานะที่สามารถรับคืนได้' });
        return;
      }
      res.status(400).json({ error: 'ไม่สามารถบันทึกการรับคืนอุปกรณ์ได้' });
    }
  });

  // =========================================================================
  // MAINTENANCE MANAGEMENT
  // =========================================================================
  app.get('/api/maintenance', requireAuth, requireAdmin, (_req, res) => {
    const rows = db.prepare(`
      SELECT m.*, e.asset_code, e.name as equipment_name, e.status as equipment_status,
             u.full_name as reporter_name
      FROM maintenance m
      JOIN equipment e ON m.equipment_id = e.id
      LEFT JOIN users u ON m.reported_by = u.id
      ORDER BY m.created_at DESC
    `).all();
    res.json({ maintenance: rows });
  });

  app.post('/api/maintenance', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const { equipmentId, issueDescription, technician, cost } = req.body || {};
    if (!equipmentId || !issueDescription) {
      res.status(400).json({ error: 'กรุณาเลือกอุปกรณ์และระบุอาการชำรุด' });
      return;
    }

    const tx = db.transaction(() => {
      const eq = db.prepare('SELECT id, asset_code, status FROM equipment WHERE id = ?').get(Number(equipmentId)) as
        | { id: number; asset_code: string; status: string }
        | undefined;
      if (!eq) throw new Error('NOT_FOUND');
      if (['BORROWED', 'PENDING', 'OVERDUE'].includes(eq.status)) {
        throw new Error('IN_BORROW');
      }

      const resInsert = db.prepare(`
        INSERT INTO maintenance (equipment_id, reported_by, issue_description, maintenance_status, technician, cost)
        VALUES (?, ?, ?, 'IN_PROGRESS', ?, ?)
      `).run(
        eq.id,
        req.user!.userId,
        String(issueDescription).trim(),
        technician ? String(technician).trim() : null,
        Number(cost || 0)
      );

      db.prepare("UPDATE equipment SET status = 'MAINTENANCE', updated_at = datetime('now', 'localtime') WHERE id = ?").run(
        eq.id
      );

      logActivity({
        userId: req.user!.userId,
        action: 'CREATE_MAINTENANCE',
        entityType: 'maintenance',
        entityId: resInsert.lastInsertRowid,
        details: `ส่งซ่อมอุปกรณ์ ${eq.asset_code}`,
        ipAddress: getClientIp(req),
      });

      return Number(resInsert.lastInsertRowid);
    });

    try {
      const id = tx();
      res.status(201).json({ id });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'IN_BORROW') {
        res.status(409).json({ error: 'อุปกรณ์กำลังถูกยืมอยู่ กรุณารับคืนก่อนส่งซ่อม' });
        return;
      }
      res.status(404).json({ error: 'ไม่พบอุปกรณ์' });
    }
  });

  app.put('/api/maintenance/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const { maintenance_status, technician, cost, resolution_notes } = req.body || {};

    const tx = db.transaction(() => {
      const m = db.prepare('SELECT * FROM maintenance WHERE id = ?').get(id) as
        | { id: number; equipment_id: number; maintenance_status: string }
        | undefined;
      if (!m) throw new Error('NOT_FOUND');

      const validStatuses = ['OPEN', 'IN_PROGRESS', 'COMPLETED', 'UNREPAIRABLE'];
      const nextStatus = validStatuses.includes(maintenance_status) ? maintenance_status : m.maintenance_status;
      const completedAt = ['COMPLETED', 'UNREPAIRABLE'].includes(nextStatus) ? nowLocalSql() : null;

      db.prepare(`
        UPDATE maintenance
        SET maintenance_status = ?, technician = ?, cost = ?, resolution_notes = ?, completed_at = COALESCE(?, completed_at)
        WHERE id = ?
      `).run(
        nextStatus,
        technician !== undefined ? (technician ? String(technician).trim() : null) : null,
        Number(cost || 0),
        resolution_notes ? String(resolution_notes).trim() : null,
        completedAt,
        id
      );

      if (nextStatus === 'COMPLETED') {
        db.prepare("UPDATE equipment SET status = 'AVAILABLE', updated_at = datetime('now', 'localtime') WHERE id = ?").run(
          m.equipment_id
        );
      } else if (nextStatus === 'UNREPAIRABLE') {
        db.prepare("UPDATE equipment SET status = 'RETIRED', updated_at = datetime('now', 'localtime') WHERE id = ?").run(
          m.equipment_id
        );
      } else {
        db.prepare("UPDATE equipment SET status = 'MAINTENANCE', updated_at = datetime('now', 'localtime') WHERE id = ?").run(
          m.equipment_id
        );
      }

      logActivity({
        userId: req.user!.userId,
        action: 'UPDATE_MAINTENANCE',
        entityType: 'maintenance',
        entityId: id,
        details: `อัปเดตสถานะซ่อมบำรุงเป็น ${nextStatus}`,
        ipAddress: getClientIp(req),
      });
    });

    try {
      tx();
      res.json({ ok: true });
    } catch {
      res.status(404).json({ error: 'ไม่พบรายการซ่อมบำรุง' });
    }
  });

  // =========================================================================
  // USER MANAGEMENT (ADMIN)
  // =========================================================================
  app.get('/api/users', requireAuth, requireAdmin, (req, res) => {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const role = typeof req.query.role === 'string' ? req.query.role.trim() : '';
    let sql = `
      SELECT u.id, u.username, u.full_name, u.email, u.phone, u.person_code, u.status,
             u.created_at, r.code as role, r.name_th as role_name,
             u.department_id, d.name_th as department_name
      FROM users u
      JOIN roles r ON u.role_id = r.id
      LEFT JOIN departments d ON u.department_id = d.id
      WHERE 1=1
    `;
    const params: Array<string> = [];
    if (search) {
      sql += ` AND (u.username LIKE ? OR u.full_name LIKE ? OR u.person_code LIKE ? OR u.email LIKE ?)`;
      const like = `%${search}%`;
      params.push(like, like, like, like);
    }
    if (role) {
      sql += ` AND r.code = ?`;
      params.push(role);
    }
    sql += ` ORDER BY u.id DESC`;
    res.json({ users: db.prepare(sql).all(...params) });
  });

  app.post('/api/users', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const { username, password, full_name, email, phone, person_code, role, department_id, status } = req.body || {};
    if (!username || !password || !full_name || !role) {
      res.status(400).json({ error: 'กรุณากรอกชื่อผู้ใช้ รหัสผ่าน ชื่อ-นามสกุล และสิทธิ์การใช้งาน' });
      return;
    }
    if (String(password).length < 6) {
      res.status(400).json({ error: 'รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร' });
      return;
    }

    const roleRow = db.prepare('SELECT id FROM roles WHERE code = ?').get(String(role).toUpperCase()) as
      | { id: number }
      | undefined;
    if (!roleRow) {
      res.status(400).json({ error: 'ไม่พบสิทธิ์การใช้งานที่ระบุ' });
      return;
    }

    try {
      const result = db.prepare(`
        INSERT INTO users (username, password_hash, full_name, email, phone, person_code, role_id, department_id, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        String(username).trim(),
        hashPassword(String(password)),
        String(full_name).trim(),
        email ? String(email).trim() : null,
        phone ? String(phone).trim() : null,
        person_code ? String(person_code).trim() : null,
        roleRow.id,
        department_id ? Number(department_id) : null,
        status === 'SUSPENDED' ? 'SUSPENDED' : 'ACTIVE'
      );

      logActivity({
        userId: req.user!.userId,
        action: 'CREATE_USER',
        entityType: 'users',
        entityId: result.lastInsertRowid,
        details: `สร้างบัญชีผู้ใช้ ${username} (${role})`,
        ipAddress: getClientIp(req),
      });

      res.status(201).json({ id: result.lastInsertRowid });
    } catch {
      res.status(409).json({ error: 'ชื่อผู้ใช้นี้มีอยู่ในระบบแล้ว' });
    }
  });

  app.put('/api/users/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare(`
      SELECT u.*, r.code as role_code FROM users u JOIN roles r ON u.role_id = r.id WHERE u.id = ?
    `).get(id) as (Record<string, unknown> & { id: number; role_code: string; status: string; password_hash: string }) | undefined;

    if (!existing) {
      res.status(404).json({ error: 'ไม่พบผู้ใช้งาน' });
      return;
    }

    const { full_name, email, phone, person_code, role, department_id, status, new_password } = req.body || {};
    const nextRoleCode = role ? String(role).toUpperCase() : existing.role_code;
    const nextStatus = status === 'SUSPENDED' ? 'SUSPENDED' : status === 'ACTIVE' ? 'ACTIVE' : existing.status;

    // Protect last active admin
    if (existing.role_code === 'ADMIN' && (nextRoleCode !== 'ADMIN' || nextStatus !== 'ACTIVE')) {
      const otherAdmins = (db.prepare(`
        SELECT COUNT(*) as c FROM users u JOIN roles r ON u.role_id = r.id
        WHERE r.code = 'ADMIN' AND u.status = 'ACTIVE' AND u.id != ?
      `).get(id) as { c: number }).c;
      if (otherAdmins === 0) {
        res.status(409).json({ error: 'ไม่สามารถระงับหรือเปลี่ยนสิทธิ์ผู้ดูแลระบบคนสุดท้ายได้' });
        return;
      }
    }

    const roleRow = db.prepare('SELECT id FROM roles WHERE code = ?').get(nextRoleCode) as { id: number } | undefined;
    if (!roleRow) {
      res.status(400).json({ error: 'ไม่พบสิทธิ์การใช้งาน' });
      return;
    }

    let nextPassHash = existing.password_hash;
    if (new_password) {
      if (String(new_password).length < 6) {
        res.status(400).json({ error: 'รหัสผ่านใหม่ต้องมีอย่างน้อย 6 ตัวอักษร' });
        return;
      }
      nextPassHash = hashPassword(String(new_password));
    }

    db.prepare(`
      UPDATE users
      SET full_name = ?, email = ?, phone = ?, person_code = ?, role_id = ?, department_id = ?, status = ?,
          password_hash = ?, updated_at = datetime('now', 'localtime')
      WHERE id = ?
    `).run(
      full_name ? String(full_name).trim() : existing.full_name,
      email !== undefined ? (email ? String(email).trim() : null) : existing.email,
      phone !== undefined ? (phone ? String(phone).trim() : null) : existing.phone,
      person_code !== undefined ? (person_code ? String(person_code).trim() : null) : existing.person_code,
      roleRow.id,
      department_id !== undefined ? (department_id ? Number(department_id) : null) : existing.department_id,
      nextStatus,
      nextPassHash,
      id
    );

    logActivity({
      userId: req.user!.userId,
      action: 'UPDATE_USER',
      entityType: 'users',
      entityId: id,
      details: `แก้ไขบัญชี ${existing.username} (สิทธิ์: ${nextRoleCode}, สถานะ: ${nextStatus})`,
      ipAddress: getClientIp(req),
    });

    res.json({ ok: true });
  });

  // =========================================================================
  // NOTIFICATIONS
  // =========================================================================
  app.get('/api/notifications', requireAuth, (req: AuthenticatedRequest, res) => {
    syncOverdueAndDueSoon();
    const rows = db.prepare(`
      SELECT * FROM notifications
      WHERE user_id = ?
      ORDER BY created_at DESC
      LIMIT 40
    `).all(req.user!.userId);
    const unread = (db.prepare(`
      SELECT COUNT(*) as c FROM notifications WHERE user_id = ? AND is_read = 0
    `).get(req.user!.userId) as { c: number }).c;

    res.json({ notifications: rows, unreadCount: unread });
  });

  app.post('/api/notifications/read-all', requireAuth, (req: AuthenticatedRequest, res) => {
    db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.user!.userId);
    res.json({ ok: true });
  });

  app.post('/api/notifications/:id/read', requireAuth, (req: AuthenticatedRequest, res) => {
    db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(
      Number(req.params.id),
      req.user!.userId
    );
    res.json({ ok: true });
  });

  // =========================================================================
  // REPORTS, ACTIVITY LOGS, SETTINGS, BACKUP & RESTORE
  // =========================================================================
  app.get('/api/reports', requireAuth, requireAdmin, (req, res) => {
    syncOverdueAndDueSoon();
    const startDate = typeof req.query.startDate === 'string' ? req.query.startDate.trim() : '';
    const endDate = typeof req.query.endDate === 'string' ? req.query.endDate.trim() : '';
    const categoryId = req.query.categoryId ? Number(req.query.categoryId) : null;
    const departmentId = req.query.departmentId ? Number(req.query.departmentId) : null;
    const borrower = typeof req.query.borrower === 'string' ? req.query.borrower.trim() : '';

    let sql = `
      SELECT br.id as request_id, br.request_code, br.borrow_date, br.due_date, br.disbursed_at, br.returned_at,
             br.status as request_status, br.purpose,
             u.full_name as borrower_name, u.person_code as borrower_code,
             d.name_th as department_name,
             e.asset_code, e.name as equipment_name, c.name_th as category_name,
             bi.item_status, bi.return_condition, bi.returned_at as item_returned_at
      FROM borrow_items bi
      JOIN borrow_requests br ON bi.request_id = br.id
      JOIN users u ON br.user_id = u.id
      LEFT JOIN departments d ON br.department_id = d.id
      JOIN equipment e ON bi.equipment_id = e.id
      JOIN categories c ON e.category_id = c.id
      WHERE 1=1
    `;
    const params: Array<string | number> = [];

    if (startDate) {
      sql += ` AND date(br.borrow_date) >= date(?)`;
      params.push(startDate);
    }
    if (endDate) {
      sql += ` AND date(br.borrow_date) <= date(?)`;
      params.push(endDate);
    }
    if (categoryId) {
      sql += ` AND e.category_id = ?`;
      params.push(categoryId);
    }
    if (departmentId) {
      sql += ` AND br.department_id = ?`;
      params.push(departmentId);
    }
    if (borrower) {
      sql += ` AND (u.full_name LIKE ? OR u.person_code LIKE ?)`;
      const like = `%${borrower}%`;
      params.push(like, like);
    }

    sql += ` ORDER BY br.created_at DESC`;
    const rows = db.prepare(sql).all(...params);
    res.json({ rows });
  });

  app.get('/api/activity-logs', requireAuth, requireAdmin, (req, res) => {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    let sql = `
      SELECT l.*, u.username, u.full_name
      FROM activity_logs l
      LEFT JOIN users u ON l.user_id = u.id
      WHERE 1=1
    `;
    const params: string[] = [];
    if (search) {
      sql += ` AND (l.action LIKE ? OR l.details LIKE ? OR l.entity_type LIKE ? OR u.full_name LIKE ?)`;
      const like = `%${search}%`;
      params.push(like, like, like, like);
    }
    sql += ` ORDER BY l.created_at DESC LIMIT 200`;
    res.json({ logs: db.prepare(sql).all(...params) });
  });

  app.get('/api/settings', requireAuth, (_req, res) => {
    const rows = db.prepare('SELECT key, value, label_th, updated_at FROM system_settings ORDER BY key').all();
    res.json({ settings: rows });
  });

  app.put('/api/settings', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const updates = req.body?.settings;
    if (!updates || typeof updates !== 'object') {
      res.status(400).json({ error: 'รูปแบบข้อมูลตั้งค่าไม่ถูกต้อง' });
      return;
    }
    const stmt = db.prepare("UPDATE system_settings SET value = ?, updated_at = datetime('now', 'localtime') WHERE key = ?");
    const tx = db.transaction(() => {
      for (const [key, val] of Object.entries(updates)) {
        stmt.run(String(val), key);
      }
      logActivity({
        userId: req.user!.userId,
        action: 'UPDATE_SETTINGS',
        entityType: 'system_settings',
        details: 'อัปเดตการตั้งค่าระบบ',
        ipAddress: getClientIp(req),
      });
    });
    tx();
    res.json({ ok: true });
  });

  app.get('/api/backup/export', requireAuth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const tables = [
      'roles',
      'departments',
      'categories',
      'users',
      'equipment',
      'borrow_requests',
      'borrow_items',
      'approvals',
      'returns',
      'return_items',
      'maintenance',
      'notifications',
      'activity_logs',
      'system_settings',
    ];
    const snapshot: Record<string, unknown> = {
      exportedAt: new Date().toISOString(),
      system: 'WIC IT Borrowing System',
      version: '1.0',
      tables: {},
    };
    const dataMap: Record<string, unknown[]> = {};
    for (const t of tables) {
      dataMap[t] = db.prepare(`SELECT * FROM ${t}`).all();
    }
    snapshot.tables = dataMap;

    logActivity({
      userId: req.user!.userId,
      action: 'BACKUP_EXPORT',
      entityType: 'database',
      details: 'สำรองข้อมูลฐานข้อมูล (JSON Snapshot)',
      ipAddress: getClientIp(req),
    });

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="wic_borrowing_backup_${new Date().toISOString().slice(0, 10)}.json"`
    );
    res.send(JSON.stringify(snapshot, null, 2));
  });

  app.get('/api/backup/sqlite', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const tmpBackupPath = path.join(path.dirname(DB_PATH), `backup_${Date.now()}.db`);
    try {
      await db.backup(tmpBackupPath);
      logActivity({
        userId: req.user!.userId,
        action: 'BACKUP_SQLITE',
        entityType: 'database',
        details: 'ดาวน์โหลดไฟล์ฐานข้อมูล SQLite (.db)',
        ipAddress: getClientIp(req),
      });
      res.download(tmpBackupPath, `wic_borrowing_${new Date().toISOString().slice(0, 10)}.db`, () => {
        if (fs.existsSync(tmpBackupPath)) fs.unlinkSync(tmpBackupPath);
      });
    } catch {
      if (fs.existsSync(tmpBackupPath)) fs.unlinkSync(tmpBackupPath);
      res.status(500).json({ error: 'ไม่สามารถสำรองไฟล์ฐานข้อมูลได้' });
    }
  });

  app.post('/api/backup/restore', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const snapshot = req.body?.snapshot;
    if (!snapshot || typeof snapshot !== 'object' || !snapshot.tables || typeof snapshot.tables !== 'object') {
      res.status(400).json({ error: 'ไฟล์สำรองข้อมูลไม่ถูกต้อง' });
      return;
    }

    const tablesOrder = [
      'roles',
      'departments',
      'categories',
      'users',
      'equipment',
      'borrow_requests',
      'borrow_items',
      'approvals',
      'returns',
      'return_items',
      'maintenance',
      'notifications',
      'activity_logs',
      'system_settings',
    ];

    const tablesData = snapshot.tables as Record<string, Array<Record<string, unknown>>>;
    if (!Array.isArray(tablesData.users) || tablesData.users.length === 0) {
      res.status(400).json({ error: 'ไฟล์สำรองต้องมีข้อมูลผู้ใช้งานอย่างน้อย 1 รายการ' });
      return;
    }

    try {
      db.pragma('foreign_keys = OFF');
      const restoreTx = db.transaction(() => {
        for (const t of [...tablesOrder].reverse()) {
          db.prepare(`DELETE FROM ${t}`).run();
        }
        for (const t of tablesOrder) {
          const rows = tablesData[t];
          if (!Array.isArray(rows) || rows.length === 0) continue;
          const cols = Object.keys(rows[0]).filter((c) => /^[a-zA-Z0-9_]+$/.test(c));
          if (cols.length === 0) continue;
          const placeholders = cols.map(() => '?').join(', ');
          const stmt = db.prepare(`INSERT INTO ${t} (${cols.join(', ')}) VALUES (${placeholders})`);
          for (const r of rows) {
            stmt.run(...cols.map((c) => (r[c] === undefined ? null : r[c])));
          }
        }
      });
      restoreTx();
      db.pragma('foreign_keys = ON');

      logActivity({
        userId: req.user!.userId,
        action: 'BACKUP_RESTORE',
        entityType: 'database',
        details: 'กู้คืนข้อมูลจากไฟล์สำรองเรียบร้อย',
        ipAddress: getClientIp(req),
      });

      res.json({ ok: true });
    } catch (err) {
      db.pragma('foreign_keys = ON');
      res.status(400).json({ error: `กู้คืนข้อมูลไม่สำเร็จ: ${err instanceof Error ? err.message : 'รูปแบบข้อมูลผิดพลาด'}` });
    }
  });

  app.get('/api/docs/mysql-schema', requireAuth, (_req, res) => {
    const sqlPath = path.resolve(process.cwd(), 'docs/wic_borrowing_mysql.sql');
    if (!fs.existsSync(sqlPath)) {
      res.status(404).json({ error: 'ไม่พบไฟล์ SQL Script' });
      return;
    }
    res.setHeader('Content-Type', 'application/sql; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="wic_borrowing_mysql.sql"');
    res.send(fs.readFileSync(sqlPath, 'utf8'));
  });
}
