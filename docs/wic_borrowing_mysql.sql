-- =============================================================================
-- ระบบยืม-คืนอุปกรณ์ IT วิทยาลัยการอาชีพวิเชียรบุรี
-- IT Equipment Borrowing & Return Management System
-- Database Engine: MySQL 8.0+ / MariaDB 10.4+ (XAMPP)
-- Engine: InnoDB | Charset: utf8mb4_unicode_ci
-- =============================================================================

CREATE DATABASE IF NOT EXISTS `wic_borrowing`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `wic_borrowing`;

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- 1. roles: ตารางบทบาทและสิทธิ์ผู้ใช้งาน
DROP TABLE IF EXISTS `roles`;
CREATE TABLE `roles` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `code` VARCHAR(32) NOT NULL,
  `name_th` VARCHAR(100) NOT NULL,
  `description` TEXT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_roles_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. departments: ตารางแผนกวิชาและหน่วยงาน
DROP TABLE IF EXISTS `departments`;
CREATE TABLE `departments` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `code` VARCHAR(32) NOT NULL,
  `name_th` VARCHAR(150) NOT NULL,
  `building` VARCHAR(150) NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_departments_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. categories: ตารางประเภทอุปกรณ์ IT
DROP TABLE IF EXISTS `categories`;
CREATE TABLE `categories` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `code` VARCHAR(32) NOT NULL,
  `name_th` VARCHAR(150) NOT NULL,
  `description` TEXT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_categories_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. users: ตารางผู้ใช้งานระบบ (เก็บรหัสผ่านแบบ Hash เท่านั้น)
DROP TABLE IF EXISTS `users`;
CREATE TABLE `users` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `username` VARCHAR(64) NOT NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `full_name` VARCHAR(150) NOT NULL,
  `email` VARCHAR(150) NULL,
  `phone` VARCHAR(32) NULL,
  `person_code` VARCHAR(64) NULL COMMENT 'รหัสนักศึกษาหรือรหัสประจำตัวบุคลากร',
  `role_id` INT UNSIGNED NOT NULL,
  `department_id` INT UNSIGNED NULL,
  `status` ENUM('ACTIVE', 'SUSPENDED') NOT NULL DEFAULT 'ACTIVE',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_users_username` (`username`),
  KEY `idx_users_role` (`role_id`),
  KEY `idx_users_dept` (`department_id`),
  CONSTRAINT `fk_users_role` FOREIGN KEY (`role_id`) REFERENCES `roles` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `fk_users_dept` FOREIGN KEY (`department_id`) REFERENCES `departments` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. equipment: ตารางทะเบียนครุภัณฑ์/อุปกรณ์ IT
DROP TABLE IF EXISTS `equipment`;
CREATE TABLE `equipment` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `asset_code` VARCHAR(64) NOT NULL,
  `name` VARCHAR(200) NOT NULL,
  `category_id` INT UNSIGNED NOT NULL,
  `brand` VARCHAR(100) NULL,
  `model` VARCHAR(100) NULL,
  `serial_number` VARCHAR(120) NULL,
  `description` TEXT NULL,
  `image_url` LONGTEXT NULL,
  `storage_location` VARCHAR(150) NULL,
  `acquired_date` DATE NULL,
  `status` ENUM('AVAILABLE', 'PENDING', 'BORROWED', 'OVERDUE', 'MAINTENANCE', 'DAMAGED', 'RETIRED') NOT NULL DEFAULT 'AVAILABLE',
  `notes` TEXT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_equipment_asset_code` (`asset_code`),
  KEY `idx_equipment_status` (`status`),
  KEY `idx_equipment_category` (`category_id`),
  CONSTRAINT `fk_equipment_category` FOREIGN KEY (`category_id`) REFERENCES `categories` (`id`) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. borrow_requests: ตารางคำขอยืมอุปกรณ์ (รองรับหลายรายการต่อ 1 คำขอ)
DROP TABLE IF EXISTS `borrow_requests`;
CREATE TABLE `borrow_requests` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `request_code` VARCHAR(40) NOT NULL,
  `user_id` INT UNSIGNED NOT NULL,
  `department_id` INT UNSIGNED NULL,
  `purpose` TEXT NOT NULL,
  `borrow_date` DATETIME NOT NULL,
  `due_date` DATETIME NOT NULL,
  `disbursed_at` DATETIME NULL,
  `returned_at` DATETIME NULL,
  `status` ENUM('PENDING', 'APPROVED', 'REJECTED', 'BORROWED', 'PARTIAL_RETURN', 'RETURNED', 'OVERDUE', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
  `approved_by` INT UNSIGNED NULL,
  `rejected_reason` TEXT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_borrow_requests_code` (`request_code`),
  KEY `idx_borrow_requests_user` (`user_id`),
  KEY `idx_borrow_requests_status` (`status`),
  KEY `idx_borrow_requests_due` (`due_date`),
  CONSTRAINT `fk_br_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `fk_br_dept` FOREIGN KEY (`department_id`) REFERENCES `departments` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_br_approver` FOREIGN KEY (`approved_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. borrow_items: ตารางรายการอุปกรณ์ย่อยในคำขอยืม
DROP TABLE IF EXISTS `borrow_items`;
CREATE TABLE `borrow_items` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `request_id` INT UNSIGNED NOT NULL,
  `equipment_id` INT UNSIGNED NOT NULL,
  `item_status` ENUM('PENDING', 'APPROVED', 'BORROWED', 'RETURNED', 'DAMAGED', 'LOST', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
  `returned_at` DATETIME NULL,
  `return_condition` ENUM('GOOD', 'DAMAGED', 'LOST') NULL,
  `notes` TEXT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_bi_request` (`request_id`),
  KEY `idx_bi_equipment` (`equipment_id`),
  CONSTRAINT `fk_bi_request` FOREIGN KEY (`request_id`) REFERENCES `borrow_requests` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_bi_equipment` FOREIGN KEY (`equipment_id`) REFERENCES `equipment` (`id`) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. approvals: ตารางประวัติการอนุมัติ ปฏิเสธ และจ่ายอุปกรณ์
DROP TABLE IF EXISTS `approvals`;
CREATE TABLE `approvals` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `request_id` INT UNSIGNED NOT NULL,
  `action` ENUM('APPROVED', 'REJECTED', 'DISBURSED') NOT NULL,
  `actor_id` INT UNSIGNED NOT NULL,
  `remark` TEXT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_approvals_request` (`request_id`),
  CONSTRAINT `fk_approvals_request` FOREIGN KEY (`request_id`) REFERENCES `borrow_requests` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_approvals_actor` FOREIGN KEY (`actor_id`) REFERENCES `users` (`id`) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 9. returns: ตารางการรับคืนอุปกรณ์ (รองรับการคืนบางส่วนและแนบรูปหลักฐาน)
DROP TABLE IF EXISTS `returns`;
CREATE TABLE `returns` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `return_code` VARCHAR(40) NOT NULL,
  `request_id` INT UNSIGNED NOT NULL,
  `received_by` INT UNSIGNED NOT NULL,
  `returned_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `return_status` ENUM('RETURNED', 'PARTIAL_RETURN', 'DAMAGED', 'LOST') NOT NULL,
  `condition_notes` TEXT NULL,
  `evidence_image` LONGTEXT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_returns_code` (`return_code`),
  KEY `idx_returns_request` (`request_id`),
  CONSTRAINT `fk_returns_request` FOREIGN KEY (`request_id`) REFERENCES `borrow_requests` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_returns_receiver` FOREIGN KEY (`received_by`) REFERENCES `users` (`id`) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 10. return_items: ตารางรายการอุปกรณ์ย่อยในการรับคืนแต่ละครั้ง
DROP TABLE IF EXISTS `return_items`;
CREATE TABLE `return_items` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `return_id` INT UNSIGNED NOT NULL,
  `borrow_item_id` INT UNSIGNED NOT NULL,
  `equipment_id` INT UNSIGNED NOT NULL,
  `condition_status` ENUM('GOOD', 'DAMAGED', 'LOST') NOT NULL,
  `notes` TEXT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_ri_return` (`return_id`),
  CONSTRAINT `fk_ri_return` FOREIGN KEY (`return_id`) REFERENCES `returns` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_ri_borrow_item` FOREIGN KEY (`borrow_item_id`) REFERENCES `borrow_items` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_ri_equipment` FOREIGN KEY (`equipment_id`) REFERENCES `equipment` (`id`) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 11. maintenance: ตารางประวัติการซ่อมบำรุงอุปกรณ์
DROP TABLE IF EXISTS `maintenance`;
CREATE TABLE `maintenance` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `equipment_id` INT UNSIGNED NOT NULL,
  `reported_by` INT UNSIGNED NULL,
  `issue_description` TEXT NOT NULL,
  `maintenance_status` ENUM('OPEN', 'IN_PROGRESS', 'COMPLETED', 'UNREPAIRABLE') NOT NULL DEFAULT 'OPEN',
  `cost` DECIMAL(10, 2) DEFAULT 0.00,
  `technician` VARCHAR(150) NULL,
  `started_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `completed_at` DATETIME NULL,
  `resolution_notes` TEXT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_maint_equipment` (`equipment_id`),
  CONSTRAINT `fk_maint_equipment` FOREIGN KEY (`equipment_id`) REFERENCES `equipment` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `fk_maint_reporter` FOREIGN KEY (`reported_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 12. notifications: ตารางแจ้งเตือนภายในระบบ
DROP TABLE IF EXISTS `notifications`;
CREATE TABLE `notifications` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` INT UNSIGNED NOT NULL,
  `type` ENUM('NEW_REQUEST', 'APPROVED', 'REJECTED', 'DUE_SOON', 'OVERDUE', 'DAMAGED') NOT NULL,
  `title` VARCHAR(200) NOT NULL,
  `message` TEXT NOT NULL,
  `related_request_id` INT UNSIGNED NULL,
  `is_read` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_notif_user_read` (`user_id`, `is_read`),
  CONSTRAINT `fk_notif_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_notif_request` FOREIGN KEY (`related_request_id`) REFERENCES `borrow_requests` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 13. activity_logs: ตาราง Audit Log ตรวจสอบการทำรายการย้อนหลัง
DROP TABLE IF EXISTS `activity_logs`;
CREATE TABLE `activity_logs` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` INT UNSIGNED NULL,
  `action` VARCHAR(64) NOT NULL,
  `entity_type` VARCHAR(64) NOT NULL,
  `entity_id` VARCHAR(64) NULL,
  `details` TEXT NULL,
  `ip_address` VARCHAR(64) NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_logs_created` (`created_at`),
  CONSTRAINT `fk_logs_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 14. system_settings: ตารางตั้งค่าระบบ
DROP TABLE IF EXISTS `system_settings`;
CREATE TABLE `system_settings` (
  `key` VARCHAR(64) NOT NULL,
  `value` TEXT NOT NULL,
  `label_th` VARCHAR(200) NOT NULL,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =============================================================================
-- INITIAL DATA (ข้อมูลตั้งต้นวิทยาลัยการอาชีพวิเชียรบุรี)
-- =============================================================================
INSERT INTO `roles` (`code`, `name_th`, `description`) VALUES
('ADMIN', 'ผู้ดูแลระบบ / เจ้าหน้าที่ศูนย์ IT', 'จัดการระบบทั้งหมด อุปกรณ์ ผู้ใช้ อนุมัติ รับคืน และรายงาน'),
('TEACHER', 'ครู / บุคลากร', 'ดูรายการอุปกรณ์ ส่งคำขอยืม และติดตามประวัติการยืม'),
('STUDENT', 'นักเรียน / นักศึกษา', 'ดูรายการอุปกรณ์ ส่งคำขอยืม และตรวจสอบกำหนดคืน');

INSERT INTO `departments` (`code`, `name_th`, `building`) VALUES
('IT', 'แผนกวิชาเทคโนโลยีสารสนเทศ', 'อาคารศูนย์เทคโนโลยีสารสนเทศ'),
('BC', 'แผนกวิชาคอมพิวเตอร์ธุรกิจ', 'อาคารวิทยบริการ ชั้น 2'),
('EL', 'แผนกวิชาช่างไฟฟ้ากำลัง', 'อาคารปฏิบัติการช่างไฟฟ้า'),
('EC', 'แผนกวิชาช่างอิเล็กทรอนิกส์', 'อาคารปฏิบัติการอิเล็กทรอนิกส์'),
('ME', 'แผนกวิชาช่างยนต์', 'โรงฝึกงานช่างยนต์'),
('AC', 'แผนกวิชาการบัญชี', 'อาคารอำนวยการ ชั้น 2'),
('IT-CENTER', 'งานศูนย์ข้อมูลและสารสนเทศ', 'อาคารอำนวยการ ชั้น 1'),
('GEN-ADMIN', 'ฝ่ายบริหารงานทั่วไป', 'อาคารอำนวยการ ชั้น 1');

INSERT INTO `categories` (`code`, `name_th`, `description`) VALUES
('LAPTOP', 'คอมพิวเตอร์พกพา (Notebook)', 'โน้ตบุ๊กสำหรับจัดการเรียนการสอนและงานสารสนเทศ'),
('PROJECTOR', 'เครื่องฉายภาพ (Projector)', 'โปรเจกเตอร์สำหรับห้องเรียนและห้องประชุม'),
('CAMERA', 'กล้องและอุปกรณ์โสตทัศนูปกรณ์', 'กล้อง DSLR/Mirrorless ไมโครโฟน และชุดบันทึกภาพ'),
('NETWORK', 'อุปกรณ์เครือข่าย (Network)', 'Switch, Router, Access Point และเครื่องทดสอบสาย LAN'),
('TABLET', 'แท็บเล็ตและอุปกรณ์พกพา', 'แท็บเล็ตพร้อมปากกาสไตลัสสำหรับงานสอนและนำเสนอ'),
('PERIPHERAL', 'อุปกรณ์ต่อพ่วงและเครื่องมือวัด', 'Pointer, HDMI Extender, ชุดคีมเข้าหัวแลน และอุปกรณ์เสริม');

INSERT INTO `system_settings` (`key`, `value`, `label_th`) VALUES
('college_name', 'วิทยาลัยการอาชีพวิเชียรบุรี', 'ชื่อสถานศึกษา'),
('unit_name', 'งานศูนย์ข้อมูลและสารสนเทศ (IT Center)', 'ชื่อหน่วยงานผู้รับผิดชอบ'),
('max_borrow_days_student', '3', 'จำนวนวันยืมสูงสุด (นักเรียน/นักศึกษา)'),
('max_borrow_days_teacher', '14', 'จำนวนวันยืมสูงสุด (ครู/บุคลากร)'),
('max_items_per_request', '5', 'จำนวนอุปกรณ์สูงสุดต่อ 1 คำขอ'),
('due_soon_hours', '24', 'แจ้งเตือนล่วงหน้าก่อนครบกำหนดคืน (ชั่วโมง)');

SET FOREIGN_KEY_CHECKS = 1;
