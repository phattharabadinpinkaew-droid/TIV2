# คู่มือระบบยืม-คืนอุปกรณ์ IT วิทยาลัยการอาชีพวิเชียรบุรี
(Wichian Buri Industrial and Community Education College — IT Equipment Borrowing & Return Management System)

## 1. สถาปัตยกรรมระบบ (System Architecture)
- **Presentation Tier (Frontend):** Web Application แบบ Responsive รองรับ Desktop, Tablet และ Mobile ผ่าน Web Browser ภายในเครือข่าย LAN ของวิทยาลัย
- **Application Tier (Backend API):** RESTful API พร้อมระบบยืนยันตัวตน (HMAC-SHA256 Token & Scrypt Password Hashing), Role-Based Access Control (ADMIN / TEACHER / STUDENT), Transaction Guard ป้องกันการยืมอุปกรณ์ซ้ำซ้อน และ Audit Logging
- **Data Tier (Relational Database):** โครงสร้างฐานข้อมูลเชิงสัมพันธ์ 14 ตาราง รองรับทั้ง SQLite (โหมด Standalone พร้อมใช้งานทันที) และ MySQL/MariaDB InnoDB `utf8mb4_unicode_ci` (`docs/wic_borrowing_mysql.sql`) สำหรับติดตั้งบน XAMPP

## 2. โครงสร้าง ER Diagram (14 ตารางหลัก)
- `roles` 1 ───< `users`
- `departments` 1 ───< `users`
- `departments` 1 ───< `borrow_requests`
- `categories` 1 ───< `equipment`
- `users` 1 ───< `borrow_requests`
- `borrow_requests` 1 ───< `borrow_items` >─── 1 `equipment`
- `borrow_requests` 1 ───< `approvals` >─── 1 `users`
- `borrow_requests` 1 ───< `returns` >─── 1 `users`
- `returns` 1 ───< `return_items` >─── 1 `borrow_items`
- `equipment` 1 ───< `maintenance`
- `users` 1 ───< `notifications`
- `users` 1 ───< `activity_logs`
- `system_settings` (Key-Value Config)

## 3. คู่มือการติดตั้งบน Windows Server + XAMPP (LAN Intranet)
1. **ติดตั้ง XAMPP (MySQL/MariaDB & phpMyAdmin):**
   - เปิด XAMPP Control Panel กด Start `Apache` และ `MySQL`
   - เข้า `http://localhost/phpmyadmin` สร้างฐานข้อมูลชื่อ `wic_borrowing` เลือก Collation `utf8mb4_unicode_ci`
   - นำเข้าไฟล์ `docs/wic_borrowing_mysql.sql` เพื่อสร้างตารางและข้อมูลตั้งต้นทั้งหมด
2. **ติดตั้ง Application Server:**
   - ติดตั้ง Node.js LTS (v20+) หรือ Python/Waitress (หากรันผ่านชุด Python WSGI)
   - กำหนดตัวแปรสภาพแวดล้อมใน `.env` (เช่น `SESSION_SECRET`, `ADMIN_INITIAL_PASSWORD`)
   - สั่ง Build (`npm run build`) และรันโหมด Production (`npm start` บน Port 3000 หรือกำหนด Reverse Proxy ผ่าน IIS/Nginx)
   - สำหรับการเปิดบริการผ่าน LAN ของวิทยาลัย ให้ตั้งค่า Windows Firewall เปิด Inbound TCP Port 3000 และกำหนด Static IP (เช่น `192.168.10.50`) หรือ Local DNS (`itborrow.wic.local`)
3. **เริ่มทำงานอัตโนมัติหลัง Server Restart:**
   - ใช้ NSSM (Non-Sucking Service Manager) หรือ Windows Task Scheduler ตั้งค่า Trigger `At startup` ให้รัน Service ของระบบอัตโนมัติ

## 4. คู่มือการสำรองและกู้คืนข้อมูล (Backup & Restore)
- **สำรองข้อมูลผ่านหน้าเว็บ (สำหรับ Admin):** ไปที่เมนู `ตั้งค่าระบบและสำรองข้อมูล` เลือกดาวน์โหลดไฟล์ฐานข้อมูล `.db` หรือไฟล์ Snapshot `.json` เก็บไว้ใน NAS/External Drive ทุกวันหลังเลิกงาน
- **สำรองข้อมูลผ่าน phpMyAdmin / mysqldump:**
  `mysqldump -u root -p --single-transaction wic_borrowing > wic_borrowing_YYYYMMDD.sql`
- **กู้คืนข้อมูล (Restore):** อัปโหลดไฟล์ `.json` ผ่านหน้า `ตั้งค่าระบบและสำรองข้อมูล` ของ Admin หรือใช้คำสั่ง `mysql -u root -p wic_borrowing < backup.sql`

## 5. คู่มือผู้ใช้งาน (Teacher / Staff / Student)
1. เข้าสู่ระบบ (หรือสมัครสมาชิกใหม่ในฐานะ ครู/บุคลากร หรือ นักศึกษา)
2. ไปที่ **รายการอุปกรณ์ IT** ค้นหาตามชื่อ รหัสครุภัณฑ์ หรือหมวดหมู่ ตรวจสอบสถานะ `พร้อมให้ยืม`
3. กด **+ เพิ่มลงคำขอยืม** สามารถเลือกหลายอุปกรณ์ในคำขอเดียว ระบุวันเวลายืม-คืน และวัตถุประสงค์ แล้วกดส่งคำขอ
4. ตรวจสอบสถานะที่ **คำขอและประวัติของฉัน** สามารถยกเลิกคำขอที่ยังอยู่ในสถานะ `รออนุมัติ` ได้ทันที และพิมพ์ใบยืมได้เมื่ออนุมัติ

## 6. คู่มือผู้ดูแลระบบ (Admin)
1. **อนุมัติและจ่ายอุปกรณ์:** ตรวจสอบคำขอใหม่ กด `อนุมัติ` (หรือ `อนุมัติและจ่ายอุปกรณ์ทันที`) ระบบจะล็อกอุปกรณ์ด้วย Transaction เพื่อป้องกันการยืมซ้ำ
2. **ตรวจรับอุปกรณ์คืน:** กด `รับคืนอุปกรณ์` เลือกรายการที่นำมาคืน (รองรับการคืนบางส่วน) ระบุสภาพ (`ปกติ` / `ชำรุด` / `สูญหาย`) และแนบรูปภาพหลักฐานได้ หากพบชำรุดระบบจะสร้างใบแจ้งซ่อมให้อัตโนมัติ
3. **ทะเบียนอุปกรณ์ & QR Code:** เพิ่ม/แก้ไขอุปกรณ์ นำเข้าจำนวนมากจาก Excel/CSV พิมพ์ป้าย QR Code ติดตัวเครื่อง และดูประวัติรายเครื่อง
4. **รายงานและตรวจสอบย้อนหลัง:** กรองรายงานตามช่วงวันที่ แผนก หมวดหมู่ ผู้ยืม ส่งออก Excel (`.xlsx`) หรือพิมพ์รายงาน PDF พร้อมตรวจสอบ Activity Logs ทั้งหมด
