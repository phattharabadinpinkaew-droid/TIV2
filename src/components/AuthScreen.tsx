import { useEffect, useState, type FormEvent } from 'react';
import { ShieldCheck, KeyRound, UserPlus, Laptop } from 'lucide-react';
import { apiFetch, setAuthToken } from '../lib/api.ts';
import type { Department, User } from '../types.ts';

interface AuthScreenProps {
  onAuthenticated: (user: User) => void;
}

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // First-run setup form
  const [setupUsername, setSetupUsername] = useState('admin');
  const [setupFullName, setSetupFullName] = useState('ผู้ดูแลระบบศูนย์สารสนเทศ (Admin)');
  const [setupEmail, setSetupEmail] = useState('it-center@wichianburi.ac.th');
  const [setupPassword, setSetupPassword] = useState('');
  const [seedSampleUsers, setSeedSampleUsers] = useState(true);
  const [sampleUserPassword, setSampleUserPassword] = useState('');

  // Login form
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Register form
  const [regUsername, setRegUsername] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regFullName, setRegFullName] = useState('');
  const [regPersonCode, setRegPersonCode] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regRole, setRegRole] = useState<'STUDENT' | 'TEACHER'>('STUDENT');
  const [regDeptId, setRegDeptId] = useState<string>('');

  useEffect(() => {
    let active = true;
    apiFetch<{ needsSetup: boolean; departments: Department[] }>('/api/auth/bootstrap-status')
      .then((res) => {
        if (!active) return;
        setNeedsSetup(res.needsSetup);
        setDepartments(res.departments);
        if (res.departments.length > 0) {
          setRegDeptId(String(res.departments[0].id));
        }
      })
      .catch(() => {
        if (active) setError('ไม่สามารถเชื่อมต่อกับเซิร์ฟเวอร์ได้');
      })
      .finally(() => {
        if (active) setLoadingStatus(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleBootstrap(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ token: string; user: User }>('/api/auth/bootstrap', {
        method: 'POST',
        body: JSON.stringify({
          username: setupUsername,
          password: setupPassword,
          fullName: setupFullName,
          email: setupEmail,
          seedSampleUsers,
          sampleUserPassword: seedSampleUsers ? sampleUserPassword : '',
        }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถตั้งค่าเริ่มต้นได้');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ token: string; user: User }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username: loginUsername, password: loginPassword }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เข้าสู่ระบบไม่สำเร็จ');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRegister(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ token: string; user: User }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          username: regUsername,
          password: regPassword,
          fullName: regFullName,
          personCode: regPersonCode,
          phone: regPhone,
          email: regEmail,
          roleCode: regRole,
          departmentId: regDeptId ? Number(regDeptId) : null,
        }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'สมัครสมาชิกไม่สำเร็จ');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 grid lg:grid-cols-12 items-stretch">
      {/* Left Institutional Visual Panel */}
      <div className="relative hidden lg:flex lg:col-span-6 xl:col-span-7 flex-col justify-between overflow-hidden bg-slate-900">
        <img
          src="/src/assets/images/college_it_lab_banner_1796111520697.jpg"
          alt="ศูนย์ปฏิบัติการเทคโนโลยีสารสนเทศ วิทยาลัยการอาชีพวิเชียรบุรี"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-900/55 to-slate-900/35" />

        <div className="relative z-10 p-10">
          <div className="inline-flex items-center gap-3 text-white">
            <div className="w-10 h-10 rounded-lg bg-blue-600 flex items-center justify-center">
              <Laptop className="w-5 h-5 text-white" />
            </div>
            <div>
              <p className="text-sm font-medium text-blue-200">งานศูนย์ข้อมูลและสารสนเทศ</p>
              <p className="text-base font-semibold tracking-tight">วิทยาลัยการอาชีพวิเชียรบุรี</p>
            </div>
          </div>
        </div>

        <div className="relative z-10 p-10 max-w-xl">
          <h1 className="text-3xl xl:text-4xl font-semibold text-white leading-tight text-balance">
            ระบบยืม-คืนอุปกรณ์ IT และบริหารทะเบียนครุภัณฑ์สารสนเทศ
          </h1>
          <p className="mt-4 text-base text-slate-200 leading-relaxed">
            รองรับการยืม-คืนผ่านเครือข่ายภายในวิทยาลัยอย่างเป็นระบบ ตรวจสอบสถานะอุปกรณ์แบบเรียลไทม์
            ป้องกันการยืมซ้ำซ้อน พร้อม QR Code ครุภัณฑ์และรายงานสรุปผลสำหรับผู้บริหาร
          </p>
          <div className="mt-8 grid grid-cols-3 gap-4 border-t border-white/15 pt-6 text-sm text-slate-200">
            <div>
              <p className="font-semibold text-white">สิทธิ์ 3 ระดับ</p>
              <p className="text-xs text-slate-300 mt-0.5">ผู้ดูแล / ครู / นักศึกษา</p>
            </div>
            <div>
              <p className="font-semibold text-white">QR Code ครุภัณฑ์</p>
              <p className="text-xs text-slate-300 mt-0.5">ค้นหาและพิมพ์ป้ายติดเครื่อง</p>
            </div>
            <div>
              <p className="font-semibold text-white">บันทึกตรวจสอบได้</p>
              <p className="text-xs text-slate-300 mt-0.5">Audit Log & หลักฐานรับคืน</p>
            </div>
          </div>
        </div>
      </div>

      {/* Right Authentication / Setup Panel */}
      <div className="lg:col-span-6 xl:col-span-5 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 sm:p-8 shadow-sm">
          <div className="lg:hidden mb-6 pb-4 border-b border-slate-100">
            <p className="text-xs font-medium text-blue-700">งานศูนย์ข้อมูลและสารสนเทศ</p>
            <h1 className="text-xl font-semibold text-slate-900 mt-0.5">
              ระบบยืม-คืนอุปกรณ์ IT วิทยาลัยการอาชีพวิเชียรบุรี
            </h1>
          </div>

          {loadingStatus ? (
            <div className="py-12 text-center text-sm text-slate-500">กำลังตรวจสอบสถานะระบบ...</div>
          ) : needsSetup ? (
            <div>
              <div className="flex items-center gap-2.5 text-blue-800 mb-2">
                <ShieldCheck className="w-5 h-5 shrink-0" />
                <h2 className="text-xl font-semibold text-slate-900">ตั้งค่าผู้ดูแลระบบครั้งแรก</h2>
              </div>
              <p className="text-sm text-slate-600 mb-6">
                ระบบยังไม่มีบัญชีผู้ดูแลระบบ กรุณากำหนดรหัสผ่านผู้ดูแลระบบหลัก (Admin) เพื่อเริ่มใช้งานจริง
              </p>

              {error && (
                <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
                  {error}
                </div>
              )}

              <form onSubmit={handleBootstrap} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">ชื่อผู้ใช้ (Username)</label>
                  <input
                    type="text"
                    required
                    value={setupUsername}
                    onChange={(e) => setSetupUsername(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">ชื่อ-นามสกุล</label>
                  <input
                    type="text"
                    required
                    value={setupFullName}
                    onChange={(e) => setSetupFullName(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">อีเมลติดต่อ</label>
                  <input
                    type="email"
                    value={setupEmail}
                    onChange={(e) => setSetupEmail(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    กำหนดรหัสผ่านผู้ดูแลระบบ (อย่างน้อย 6 ตัวอักษร)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={setupPassword}
                    onChange={(e) => setSetupPassword(e.target.value)}
                    placeholder="กรอกรหัสผ่านที่ต้องการตั้ง"
                    className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div className="pt-2 border-t border-slate-100">
                  <label className="flex items-start gap-2.5 text-sm text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={seedSampleUsers}
                      onChange={(e) => setSeedSampleUsers(e.target.checked)}
                      className="mt-1 rounded border-slate-300 text-blue-700"
                    />
                    <span>
                      สร้างบัญชีทดสอบบทบาท ครู (<span className="font-mono">teacher01</span>) และนักศึกษา (
                      <span className="font-mono">student01</span>) พร้อมรายการยืมตัวอย่าง
                    </span>
                  </label>

                  {seedSampleUsers && (
                    <div className="mt-3">
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        กำหนดรหัสผ่านสำหรับบัญชีทดสอบ teacher01 / student01
                      </label>
                      <input
                        type="password"
                        required={seedSampleUsers}
                        minLength={6}
                        value={sampleUserPassword}
                        onChange={(e) => setSampleUserPassword(e.target.value)}
                        placeholder="กำหนดรหัสผ่านบัญชีทดสอบ (อย่างน้อย 6 ตัว)"
                        className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-60"
                >
                  {submitting ? 'กำลังบันทึกการตั้งค่า...' : 'บันทึกผู้ดูแลระบบและเข้าใช้งาน'}
                </button>
              </form>
            </div>
          ) : (
            <div>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg mb-6">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError(null);
                  }}
                  className={`flex-1 flex items-center justify-center gap-2 py-2 px-3 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                    mode === 'login' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <KeyRound className="w-4 h-4" />
                  <span>เข้าสู่ระบบ</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setError(null);
                  }}
                  className={`flex-1 flex items-center justify-center gap-2 py-2 px-3 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                    mode === 'register' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <UserPlus className="w-4 h-4" />
                  <span>สมัครสมาชิก</span>
                </button>
              </div>

              {error && (
                <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
                  {error}
                </div>
              )}

              {mode === 'login' ? (
                <form onSubmit={handleLogin} className="space-y-4">
                  <div>
                    <h2 className="text-xl font-semibold text-slate-900">เข้าสู่ระบบใช้งาน</h2>
                    <p className="text-sm text-slate-500 mt-0.5">
                      สำหรับผู้ดูแลระบบ ครู/บุคลากร และนักเรียน/นักศึกษา
                    </p>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">ชื่อผู้ใช้ (Username)</label>
                    <input
                      type="text"
                      required
                      autoComplete="username"
                      value={loginUsername}
                      onChange={(e) => setLoginUsername(e.target.value)}
                      placeholder="กรอกชื่อผู้ใช้"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">รหัสผ่าน</label>
                    <input
                      type="password"
                      required
                      autoComplete="current-password"
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="กรอกรหัสผ่าน"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-2.5 px-4 bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-60"
                  >
                    {submitting ? 'กำลังตรวจสอบ...' : 'เข้าสู่ระบบ'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleRegister} className="space-y-3.5">
                  <div>
                    <h2 className="text-xl font-semibold text-slate-900">ลงทะเบียนผู้ใช้งานใหม่</h2>
                    <p className="text-sm text-slate-500 mt-0.5">
                      สำหรับครู/บุคลากร และนักเรียน/นักศึกษาของวิทยาลัย
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">ประเภทผู้ใช้งาน</label>
                      <select
                        value={regRole}
                        onChange={(e) => setRegRole(e.target.value as 'STUDENT' | 'TEACHER')}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                      >
                        <option value="STUDENT">นักเรียน / นักศึกษา</option>
                        <option value="TEACHER">ครู / บุคลากร</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        {regRole === 'STUDENT' ? 'รหัสนักศึกษา' : 'รหัสบุคลากร'}
                      </label>
                      <input
                        type="text"
                        required
                        value={regPersonCode}
                        onChange={(e) => setRegPersonCode(e.target.value)}
                        placeholder={regRole === 'STUDENT' ? 'เช่น 67209010001' : 'เช่น TCH-024'}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">ชื่อ-นามสกุล</label>
                    <input
                      type="text"
                      required
                      value={regFullName}
                      onChange={(e) => setRegFullName(e.target.value)}
                      placeholder="เช่น นายธนกฤต ใจมั่น"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">แผนกวิชา / หน่วยงาน</label>
                    <select
                      value={regDeptId}
                      onChange={(e) => setRegDeptId(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                    >
                      {departments.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name_th}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">เบอร์โทรศัพท์</label>
                      <input
                        type="text"
                        value={regPhone}
                        onChange={(e) => setRegPhone(e.target.value)}
                        placeholder="08x-xxx-xxxx"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">อีเมล</label>
                      <input
                        type="email"
                        value={regEmail}
                        onChange={(e) => setRegEmail(e.target.value)}
                        placeholder="name@wichianburi.ac.th"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">ชื่อผู้ใช้ (Username)</label>
                      <input
                        type="text"
                        required
                        minLength={3}
                        value={regUsername}
                        onChange={(e) => setRegUsername(e.target.value)}
                        placeholder="อย่างน้อย 3 ตัว"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">รหัสผ่าน</label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={regPassword}
                        onChange={(e) => setRegPassword(e.target.value)}
                        placeholder="อย่างน้อย 6 ตัว"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-2.5 px-4 bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-60"
                  >
                    {submitting ? 'กำลังสมัครสมาชิก...' : 'สร้างบัญชีและเข้าสู่ระบบ'}
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
