import { useEffect, useState } from 'react';
import {
  Building2,
  ChefHat,
  Code2,
  KeyRound,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  User,
  UserPlus,
  X,
} from 'lucide-react';
import { apiRequest } from '../services/apiClient';
import type { AuthUser, DeveloperStatus, HotelTenantSummary, UserRole } from '../types';

export interface AuthSessionResponse {
  token: string;
  user: AuthUser;
  hotel: HotelTenantSummary | null;
}

type AuthTab = 'login' | 'register' | 'developer';

interface LoginScreenProps {
  onLoginSuccess: (session: AuthSessionResponse) => void;
  onToast: (kind: 'success' | 'error' | 'warning' | 'info', title: string, detail?: string) => void;
}

export function LoginScreen({ onLoginSuccess, onToast }: LoginScreenProps) {
  const [tab, setTab] = useState<AuthTab>('login');
  const [error, setError] = useState<string | null>(null);

  // Standard Login state
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);

  // Register state
  const [regName, setRegName] = useState('');
  const [regHotelName, setRegHotelName] = useState('');
  const [regCity, setRegCity] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regBusy, setRegBusy] = useState(false);

  // Developer Login / First-Time Claim state
  const [devStatus, setDevStatus] = useState<DeveloperStatus>({
    needsSetup: false,
    developerEmail: 'jashgodhasara06@gmail.com',
    demoEnabled: true,
  });
  const [devEmail, setDevEmail] = useState('jashgodhasara06@gmail.com');
  const [devPassword, setDevPassword] = useState('');
  const [devConfirmPassword, setDevConfirmPassword] = useState('');
  const [devBusy, setDevBusy] = useState(false);

  // Demo quick access
  const [demoBusy, setDemoBusy] = useState<string | null>(null);

  // Forgot Password Modal
  const [showResetModal, setShowResetModal] = useState(false);
  const [resetIdentifier, setResetIdentifier] = useState('');
  const [resetStep, setResetStep] = useState<'request' | 'confirm'>('request');
  const [resetCode, setResetCode] = useState('');
  const [devCodePreview, setDevCodePreview] = useState<string | null>(null);
  const [maskedEmail, setMaskedEmail] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  const [resetMessage, setResetMessage] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<DeveloperStatus>('/api/auth/developer-status')
      .then((status) => {
        setDevStatus(status);
        if (status.developerEmail) {
          setDevEmail(status.developerEmail);
        }
      })
      .catch(() => {});
  }, []);

  const switchTab = (next: AuthTab) => {
    setTab(next);
    setError(null);
  };

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoginBusy(true);
    try {
      const session = await apiRequest<AuthSessionResponse>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          identifier: identifier.trim(),
          password,
          role: 'auto',
        }),
      });
      onToast(
        'success',
        `Welcome back, ${session.user.name}`,
        session.hotel ? session.hotel.name : 'Developer Console'
      );
      onLoginSuccess(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setLoginBusy(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setRegBusy(true);
    try {
      const session = await apiRequest<AuthSessionResponse>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          name: regName.trim(),
          hotelName: regHotelName.trim(),
          city: regCity.trim(),
          phone: regPhone.trim(),
          email: regEmail.trim(),
          password: regPassword,
        }),
      });
      onToast(
        'success',
        'Account created',
        `${session.hotel?.name || 'Your restaurant'} POS is ready to use.`
      );
      onLoginSuccess(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create account.');
    } finally {
      setRegBusy(false);
    }
  };

  const handleDeveloperSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setDevBusy(true);
    try {
      if (devStatus.needsSetup) {
        if (devPassword.trim().length < 6) {
          throw new Error('Choose a password with at least 6 characters.');
        }
        if (devPassword !== devConfirmPassword) {
          throw new Error('Passwords do not match.');
        }
        const session = await apiRequest<AuthSessionResponse>('/api/auth/developer-claim', {
          method: 'POST',
          body: JSON.stringify({
            email: devEmail.trim(),
            password: devPassword,
          }),
        });
        setDevStatus((prev) => ({ ...prev, needsSetup: false }));
        onToast('success', 'Developer password saved', 'Opening Developer Console.');
        onLoginSuccess(session);
      } else {
        const session = await apiRequest<AuthSessionResponse>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({
            identifier: devEmail.trim(),
            password: devPassword,
            role: 'super_admin',
          }),
        });
        onToast('success', 'Developer signed in', 'Viewing all users and restaurant data.');
        onLoginSuccess(session);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Developer login failed.');
    } finally {
      setDevBusy(false);
    }
  };

  const handleDemoLogin = async (role: UserRole, hotelId?: string) => {
    const key = `${role}-${hotelId || 'default'}`;
    setDemoBusy(key);
    setError(null);
    try {
      const session = await apiRequest<AuthSessionResponse>('/api/auth/demo-login', {
        method: 'POST',
        body: JSON.stringify({ role, hotelId }),
      });
      onToast(
        'success',
        `Signed in as ${session.user.name}`,
        session.hotel ? session.hotel.name : 'Developer Console'
      );
      onLoginSuccess(session);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Demo login failed.';
      setError(msg);
      onToast('error', 'Quick sign-in failed', msg);
    } finally {
      setDemoBusy(null);
    }
  };

  const handleRequestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetBusy(true);
    setResetMessage(null);
    try {
      const res = await apiRequest<{ ok: boolean; maskedEmail: string; devResetCode: string }>(
        '/api/auth/forgot-password',
        {
          method: 'POST',
          body: JSON.stringify({ identifier: resetIdentifier.trim() }),
        }
      );
      setMaskedEmail(res.maskedEmail);
      setDevCodePreview(res.devResetCode);
      setResetCode(res.devResetCode);
      setResetStep('confirm');
    } catch (err) {
      setResetMessage(err instanceof Error ? err.message : 'Could not find that account.');
    } finally {
      setResetBusy(false);
    }
  };

  const handleCompleteReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetBusy(true);
    setResetMessage(null);
    try {
      await apiRequest<{ ok: boolean }>('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({
          identifier: resetIdentifier.trim(),
          code: resetCode.trim(),
          newPassword: newPassword.trim(),
        }),
      });
      setIdentifier(resetIdentifier.trim());
      setPassword('');
      setShowResetModal(false);
      setResetStep('request');
      setNewPassword('');
      setDevCodePreview(null);
      onToast('success', 'Password updated', 'You can now sign in with your new password.');
    } catch (err) {
      setResetMessage(err instanceof Error ? err.message : 'Reset failed.');
    } finally {
      setResetBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F7F9] flex flex-col justify-center py-8 px-4">
      <div className="max-w-5xl w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left Brand Guide — Clean, Plain-Language Onboarding */}
        <section className="lg:col-span-5 bg-[#15181F] text-white rounded-2xl p-7 flex flex-col justify-between">
          <div className="space-y-6">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-orange-600 text-white font-display font-extrabold text-sm flex items-center justify-center shrink-0">
                QR
              </div>
              <div>
                <div className="font-display font-bold text-lg tracking-tight">DineQR POS</div>
                <div className="text-xs text-slate-400">Simple Hotel &amp; QR Ordering System</div>
              </div>
            </div>

            <div className="space-y-2.5 pt-1">
              <h1 className="text-2xl font-bold tracking-tight leading-snug text-balance">
                Run Your Restaurant &amp; Table QR Orders in Minutes
              </h1>
              <p className="text-xs text-slate-300 leading-relaxed">
                Register your hotel to get an instant isolated POS, menu builder, table QR codes,
                and safe backups.
              </p>
            </div>

            <div className="space-y-3.5 pt-4 border-t border-white/10 text-xs">
              <div className="flex items-start gap-3">
                <span className="w-6 h-6 rounded-lg bg-white/10 text-orange-400 font-mono-num font-bold flex items-center justify-center shrink-0">
                  1
                </span>
                <div>
                  <div className="font-semibold text-white">Create Your Account</div>
                  <div className="text-slate-400 mt-0.5">
                    Sign up once to get your own restaurant tables, menu, and QR links.
                  </div>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <span className="w-6 h-6 rounded-lg bg-white/10 text-orange-400 font-mono-num font-bold flex items-center justify-center shrink-0">
                  2
                </span>
                <div>
                  <div className="font-semibold text-white">Take Orders &amp; Bills Easily</div>
                  <div className="text-slate-400 mt-0.5">
                    Guests scan table QR codes while staff track kitchen tickets live.
                  </div>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <span className="w-6 h-6 rounded-lg bg-white/10 text-orange-400 font-mono-num font-bold flex items-center justify-center shrink-0">
                  3
                </span>
                <div>
                  <div className="font-semibold text-white">Developer &amp; Data Control</div>
                  <div className="text-slate-400 mt-0.5">
                    Platform developers can sign in to view all users and their live data.
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="pt-6 border-t border-white/10 text-[11px] text-slate-400">
            Developer Portal Account: <span className="text-slate-200 font-mono-num">{devStatus.developerEmail}</span>
          </div>
        </section>

        {/* Right Auth Panel — 3 Clear Tabs (Login | Register | Developer Login) */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 flex flex-col justify-between space-y-6">
          <div className="space-y-5">
            {/* Segmented Mode Switcher */}
            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => switchTab('login')}
                className={`h-10 px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  tab === 'login'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Lock className="w-3.5 h-3.5" />
                Login
              </button>
              <button
                type="button"
                onClick={() => switchTab('register')}
                className={`h-10 px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  tab === 'register'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <UserPlus className="w-3.5 h-3.5" />
                Register
              </button>
              <button
                type="button"
                onClick={() => switchTab('developer')}
                className={`h-10 px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  tab === 'developer'
                    ? 'bg-[#15181F] text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Code2 className="w-3.5 h-3.5" />
                Developer
              </button>
            </div>

            {error && (
              <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs font-medium text-red-700">
                {error}
              </div>
            )}

            {/* TAB 1: STANDARD USER LOGIN */}
            {tab === 'login' && (
              <div className="space-y-4">
                <div>
                  <h2 className="text-xl font-bold text-slate-900">Sign in to Your Restaurant</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Use your registered email, phone number, or username
                  </p>
                </div>

                <form onSubmit={handlePasswordLogin} className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Email, Phone, or Username *
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        placeholder="you@hotel.com or username"
                        className="w-full h-11 pl-9 pr-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-orange-500"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-semibold text-slate-700">Password *</label>
                      <button
                        type="button"
                        onClick={() => {
                          setResetIdentifier(identifier);
                          setResetStep('request');
                          setResetMessage(null);
                          setShowResetModal(true);
                        }}
                        className="text-xs font-semibold text-orange-600 hover:text-orange-700 cursor-pointer"
                      >
                        Forgot Password?
                      </button>
                    </div>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="password"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter password"
                        className="w-full h-11 pl-9 pr-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-orange-500"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loginBusy}
                    className="w-full h-11 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white text-sm font-semibold cursor-pointer transition-colors"
                  >
                    {loginBusy ? 'Signing in…' : 'Sign In'}
                  </button>
                </form>

                <div className="text-center text-xs text-slate-500 pt-1">
                  New hotel or restaurant?{' '}
                  <button
                    type="button"
                    onClick={() => switchTab('register')}
                    className="font-semibold text-orange-600 hover:text-orange-700 cursor-pointer"
                  >
                    Create a free account
                  </button>
                </div>
              </div>
            )}

            {/* TAB 2: REGISTER NEW RESTAURANT / USER */}
            {tab === 'register' && (
              <div className="space-y-4">
                <div>
                  <h2 className="text-xl font-bold text-slate-900">Register Your Restaurant</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Creates your own private restaurant workspace immediately
                  </p>
                </div>

                <form onSubmit={handleRegister} className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Your Full Name *
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        value={regName}
                        onChange={(e) => setRegName(e.target.value)}
                        placeholder="Rahul Patel"
                        className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-orange-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Hotel / Restaurant Name *
                    </label>
                    <div className="relative">
                      <Building2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        value={regHotelName}
                        onChange={(e) => setRegHotelName(e.target.value)}
                        placeholder="Spice Garden Hotel"
                        className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-orange-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">City</label>
                    <input
                      type="text"
                      value={regCity}
                      onChange={(e) => setRegCity(e.target.value)}
                      placeholder="Surat"
                      className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-orange-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Phone Number
                    </label>
                    <div className="relative">
                      <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="tel"
                        value={regPhone}
                        onChange={(e) => setRegPhone(e.target.value)}
                        placeholder="+91 98765 43210"
                        className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-200 text-sm font-mono-num focus:outline-none focus:border-orange-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Email Address *
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="email"
                        required
                        value={regEmail}
                        onChange={(e) => setRegEmail(e.target.value)}
                        placeholder="owner@spicegarden.in"
                        className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-orange-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Password (min 6 chars) *
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={regPassword}
                        onChange={(e) => setRegPassword(e.target.value)}
                        placeholder="Create password"
                        className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-orange-500"
                      />
                    </div>
                  </div>

                  <div className="sm:col-span-2 pt-1">
                    <button
                      type="submit"
                      disabled={regBusy}
                      className="w-full h-11 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white text-sm font-semibold cursor-pointer transition-colors"
                    >
                      {regBusy ? 'Creating Workspace…' : 'Register & Start Using POS'}
                    </button>
                  </div>
                </form>
              </div>
            )}

            {/* TAB 3: DEVELOPER LOGIN SYSTEM (View All Users & Data) */}
            {tab === 'developer' && (
              <div className="space-y-4">
                <div>
                  <h2 className="text-xl font-bold text-slate-900">Developer Console Login</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Sign in to view all registered users, restaurant databases, backups, and activity
                  </p>
                </div>

                {devStatus.needsSetup && (
                  <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs text-amber-950">
                    <strong>First-Time Developer Setup:</strong> Choose a private password for{' '}
                    <span className="font-mono-num font-semibold">{devEmail}</span> to lock your
                    Developer Console.
                  </div>
                )}

                <form onSubmit={handleDeveloperSubmit} className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Developer Email / Username *
                    </label>
                    <div className="relative">
                      <ShieldCheck className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        value={devEmail}
                        onChange={(e) => setDevEmail(e.target.value)}
                        placeholder="jashgodhasara06@gmail.com"
                        className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-200 text-sm font-mono-num focus:outline-none focus:border-slate-900"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-semibold text-slate-700">
                        {devStatus.needsSetup ? 'Set Developer Password (min 6 chars) *' : 'Developer Password *'}
                      </label>
                      {!devStatus.needsSetup && (
                        <button
                          type="button"
                          onClick={() => {
                            setResetIdentifier(devEmail);
                            setResetStep('request');
                            setResetMessage(null);
                            setShowResetModal(true);
                          }}
                          className="text-xs font-semibold text-orange-600 hover:text-orange-700 cursor-pointer"
                        >
                          Reset Password?
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={devPassword}
                        onChange={(e) => setDevPassword(e.target.value)}
                        placeholder={devStatus.needsSetup ? 'Create your developer password' : 'Enter developer password'}
                        className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-slate-900"
                      />
                    </div>
                  </div>

                  {devStatus.needsSetup && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Confirm Password *
                      </label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={devConfirmPassword}
                        onChange={(e) => setDevConfirmPassword(e.target.value)}
                        placeholder="Re-enter developer password"
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-slate-900"
                      />
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={devBusy}
                    className="w-full h-11 rounded-xl bg-[#15181F] hover:bg-slate-800 disabled:opacity-50 text-white text-sm font-semibold cursor-pointer transition-colors"
                  >
                    {devBusy
                      ? 'Opening Console…'
                      : devStatus.needsSetup
                        ? 'Save Developer Password & Open Console'
                        : 'Sign In to Developer Console'}
                  </button>
                </form>
              </div>
            )}
          </div>

          {/* Compact Quick Demo Access Bar (Non-developer preview roles only) */}
          {devStatus.demoEnabled && (
            <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500">Quick preview login:</span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={demoBusy !== null}
                  onClick={() => handleDemoLogin('hotel_manager', 'hotel-annpurna')}
                  className="h-9 px-3 rounded-lg border border-slate-200 hover:border-orange-400 hover:bg-orange-50/50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50"
                >
                  <Building2 className="w-3.5 h-3.5 text-orange-600" />
                  {demoBusy === 'hotel_manager-hotel-annpurna' ? 'Opening…' : 'Demo Owner'}
                </button>
                <button
                  type="button"
                  disabled={demoBusy !== null}
                  onClick={() => handleDemoLogin('staff', 'hotel-annpurna')}
                  className="h-9 px-3 rounded-lg border border-slate-200 hover:border-emerald-400 hover:bg-emerald-50/50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50"
                >
                  <ChefHat className="w-3.5 h-3.5 text-emerald-600" />
                  {demoBusy === 'staff-hotel-annpurna' ? 'Opening…' : 'Demo Kitchen'}
                </button>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Forgot Password / Reset Modal */}
      {showResetModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center">
                  <KeyRound className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Reset Account Password</h3>
                  <p className="text-xs text-slate-500">
                    Enter your registered email or username
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowResetModal(false)}
                aria-label="Close reset password dialog"
                className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {resetMessage && (
              <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700 font-medium">
                {resetMessage}
              </div>
            )}

            {resetStep === 'request' ? (
              <form onSubmit={handleRequestReset} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Email or Username *
                  </label>
                  <input
                    type="text"
                    required
                    value={resetIdentifier}
                    onChange={(e) => setResetIdentifier(e.target.value)}
                    placeholder="e.g. owner@annpurna.in"
                    className="w-full h-10 px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-orange-500"
                  />
                </div>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowResetModal(false)}
                    className="h-9 px-4 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={resetBusy}
                    className="h-9 px-4 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {resetBusy ? 'Sending…' : 'Send Reset Code'}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleCompleteReset} className="space-y-3.5">
                {maskedEmail && (
                  <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-900 space-y-1">
                    <div>
                      Verification code sent for <strong>{maskedEmail}</strong>
                    </div>
                    {devCodePreview && (
                      <div className="font-mono-num font-bold">
                        Verification Code: {devCodePreview}
                      </div>
                    )}
                  </div>
                )}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    6-Digit Verification Code *
                  </label>
                  <input
                    type="text"
                    required
                    value={resetCode}
                    onChange={(e) => setResetCode(e.target.value)}
                    placeholder="6-digit code"
                    className="w-full h-10 px-3.5 rounded-xl border border-slate-200 text-sm font-mono-num focus:outline-none focus:border-orange-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    New Password (min 6 chars) *
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Enter new password"
                    className="w-full h-10 px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-orange-500"
                  />
                </div>
                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setResetStep('request')}
                    className="h-9 px-4 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
                  >
                    Back
                  </button>
                  <button
                    type="submit"
                    disabled={resetBusy}
                    className="h-9 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {resetBusy ? 'Updating…' : 'Update Password'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
