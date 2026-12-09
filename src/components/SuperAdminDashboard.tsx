import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  Building2,
  CloudUpload,
  Code2,
  Copy,
  Database,
  Download,
  Eye,
  FileSpreadsheet,
  HardDrive,
  History,
  KeyRound,
  LogIn,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  Users,
  X,
} from 'lucide-react';
import { apiRequest, downloadAuthenticatedFile } from '../services/apiClient';
import type { AuthSessionResponse } from './LoginScreen';
import type {
  AuthUser,
  HotelFullData,
  HotelTenantSummary,
  SubscriptionPlan,
  SuperAdminOverview,
  UserRole,
} from '../types';

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function roleLabel(role: UserRole): string {
  if (role === 'super_admin') return 'Developer / Admin';
  if (role === 'hotel_manager') return 'Hotel Owner';
  return 'Kitchen / Staff';
}

function generateReadableTempPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  const bytes = new Uint8Array(10);
  window.crypto.getRandomValues(bytes);
  let out = 'DQ-';
  for (let i = 0; i < bytes.length; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

function dateInputPlusDays(days: number): string {
  const safeDays = Math.max(1, Math.min(3650, Math.round(days || 1)));
  return new Date(Date.now() + safeDays * 24 * 3600 * 1000).toISOString().slice(0, 10);
}

export function SuperAdminDashboard({
  user,
  onInspectHotel,
  onImpersonateUser,
  onLogout,
  onToast,
}: {
  user: AuthUser;
  onInspectHotel: (hotelId: string) => void;
  onImpersonateUser?: (session: AuthSessionResponse) => void;
  onLogout: () => void;
  onToast: (kind: 'success' | 'error' | 'warning' | 'info', title: string, detail?: string) => void;
}) {
  const [overview, setOverview] = useState<SuperAdminOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'users' | 'hotels' | 'backups' | 'audit'>('users');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'active' | 'expiring_soon' | 'suspended'
  >('all');
  const [backingUpAll, setBackingUpAll] = useState(false);

  // Full User/Hotel Data Inspector Modal
  const [inspectedData, setInspectedData] = useState<HotelFullData | null>(null);
  const [inspectLoading, setInspectLoading] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<'orders' | 'customers' | 'menu' | 'json'>('orders');

  // Create Hotel Modal state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creating, setCreating] = useState(false);
  const [hotelName, setHotelName] = useState('');
  const [city, setCity] = useState('');
  const [address, setAddress] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [phone, setPhone] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerPassword, setOwnerPassword] = useState('');
  const [plan, setPlan] = useState<SubscriptionPlan>('Trial');
  const [createTrialDays, setCreateTrialDays] = useState('15');
  const [expiryDate, setExpiryDate] = useState(() => dateInputPlusDays(15));
  const [initialStatus, setInitialStatus] = useState<'active' | 'suspended'>('active');
  const [createdCredentials, setCreatedCredentials] = useState<{
    hotelName: string;
    hotelId: string;
    email: string;
    username: string;
    tempPassword?: string;
  } | null>(null);

  // Edit Subscription / Give Trial Modal state
  const [editingHotel, setEditingHotel] = useState<HotelTenantSummary | null>(null);
  const [editPlan, setEditPlan] = useState<SubscriptionPlan>('Growth');
  const [editExpiry, setEditExpiry] = useState('');
  const [editTrialDays, setEditTrialDays] = useState('');
  const [editStatus, setEditStatus] = useState<'active' | 'suspended'>('active');
  const [savingEdit, setSavingEdit] = useState(false);

  // Developer User Excel Export + Password Reset + Login-As + Bulk Issue
  const [exportingUsersExcel, setExportingUsersExcel] = useState(false);
  const [impersonatingUserId, setImpersonatingUserId] = useState<string | null>(null);
  const [resetTargetUser, setResetTargetUser] = useState<AuthUser | null>(null);
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [savingReset, setSavingReset] = useState(false);
  const [issuedCredentials, setIssuedCredentials] = useState<{
    userId: string;
    name: string;
    email: string;
    username: string;
    password: string;
  } | null>(null);
  const [showBulkResetModal, setShowBulkResetModal] = useState(false);
  const [bulkIssuing, setBulkIssuing] = useState(false);
  const [bulkIssuedRows, setBulkIssuedRows] = useState<
    Array<{
      userId: string;
      name: string;
      hotelName: string;
      role: string;
      email: string;
      username: string;
      password: string;
    }> | null
  >(null);

  const loadOverview = useCallback(async () => {
    try {
      const data = await apiRequest<SuperAdminOverview>('/api/super-admin/overview');
      setOverview(data);
    } catch (err) {
      onToast(
        'error',
        'Could not load developer console',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const hotelById = useMemo(() => {
    const map = new Map<string, HotelTenantSummary>();
    for (const h of overview?.hotels || []) {
      map.set(h.id, h);
    }
    return map;
  }, [overview]);

  const filteredUsers = useMemo(() => {
    if (!overview) return [];
    const q = search.trim().toLowerCase();
    return overview.users.filter((u) => {
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (!q) return true;
      const hotel = u.hotelId ? hotelById.get(u.hotelId) : null;
      return (
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        (u.phone || '').toLowerCase().includes(q) ||
        (hotel?.name || '').toLowerCase().includes(q) ||
        (hotel?.city || '').toLowerCase().includes(q)
      );
    });
  }, [overview, search, roleFilter, hotelById]);

  const filteredHotels = useMemo(() => {
    if (!overview) return [];
    const q = search.trim().toLowerCase();
    return overview.hotels.filter((h) => {
      if (statusFilter !== 'all' && h.subscriptionStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        h.name.toLowerCase().includes(q) ||
        h.city.toLowerCase().includes(q) ||
        h.ownerName.toLowerCase().includes(q) ||
        h.ownerEmail.toLowerCase().includes(q) ||
        h.id.toLowerCase().includes(q)
      );
    });
  }, [overview, search, statusFilter]);

  const handleOpenUserData = async (hotelId: string) => {
    setInspectLoading(true);
    setInspectorTab('orders');
    try {
      const data = await apiRequest<HotelFullData>(`/api/super-admin/hotels/${hotelId}/full-data`);
      setInspectedData(data);
    } catch (err) {
      onToast(
        'error',
        'Could not load user data',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setInspectLoading(false);
    }
  };

  const handleDownloadInspectedJson = () => {
    if (!inspectedData) return;
    const blob = new Blob([JSON.stringify(inspectedData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${inspectedData.hotel.id}-full-data-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    onToast('success', 'JSON exported', `Downloaded full data for ${inspectedData.hotel.name}.`);
  };

  const handleCopyInspectedJson = async () => {
    if (!inspectedData) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(inspectedData.state, null, 2));
      onToast('success', 'Copied JSON data to clipboard');
    } catch {
      onToast('error', 'Could not copy to clipboard');
    }
  };

  const handleCreateHotel = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const parsedCreateDays = Number(createTrialDays);
      const res = await apiRequest<{
        hotel: HotelTenantSummary;
        ownerUser: AuthUser;
        username: string;
      }>('/api/super-admin/hotels', {
        method: 'POST',
        body: JSON.stringify({
          name: hotelName.trim(),
          city: city.trim(),
          address: address.trim(),
          ownerName: ownerName.trim(),
          phone: phone.trim(),
          ownerEmail: ownerEmail.trim(),
          password: ownerPassword.trim(),
          plan,
          trialDays:
            plan === 'Trial' && Number.isFinite(parsedCreateDays) && parsedCreateDays >= 1
              ? Math.round(parsedCreateDays)
              : undefined,
          subscriptionExpiresAt: new Date(`${expiryDate}T23:59:59Z`).toISOString(),
          status: initialStatus,
        }),
      });
      const assignedPassword = ownerPassword.trim();
      setCreatedCredentials({
        hotelName: res.hotel.name,
        hotelId: res.hotel.id,
        email: res.ownerUser.email,
        username: res.username,
        tempPassword: assignedPassword,
      });
      setShowCreateModal(false);
      setHotelName('');
      setCity('');
      setAddress('');
      setOwnerName('');
      setPhone('');
      setOwnerEmail('');
      setOwnerPassword('');
      setPlan('Trial');
      setCreateTrialDays('15');
      setExpiryDate(dateInputPlusDays(15));
      await loadOverview();
      onToast('success', 'Restaurant created', `${res.hotel.name} is ready (${res.hotel.id}).`);
    } catch (err) {
      onToast('error', 'Failed to create hotel', err instanceof Error ? err.message : undefined);
    } finally {
      setCreating(false);
    }
  };

  const handleOpenEdit = (hotel: HotelTenantSummary) => {
    setEditingHotel(hotel);
    setEditPlan(hotel.plan);
    setEditExpiry(hotel.subscriptionExpiresAt.slice(0, 10));
    setEditTrialDays(hotel.daysRemaining > 0 ? String(hotel.daysRemaining) : '');
    setEditStatus(hotel.status);
  };

  const applyTrialPresetInEdit = (days: number) => {
    const clean = Math.max(1, Math.min(3650, Math.round(days)));
    setEditPlan('Trial');
    setEditStatus('active');
    setEditTrialDays(String(clean));
    setEditExpiry(dateInputPlusDays(clean));
  };

  const handleGrantTrialNow = async (days: number) => {
    if (!editingHotel) return;
    const clean = Math.max(1, Math.min(3650, Math.round(days)));
    setSavingEdit(true);
    try {
      await apiRequest<HotelTenantSummary>(`/api/super-admin/hotels/${editingHotel.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          plan: 'Trial',
          trialDays: clean,
          status: 'active',
        }),
      });
      setEditingHotel(null);
      await loadOverview();
      onToast(
        'success',
        `${clean}-day trial activated`,
        `${editingHotel.name} now has ${clean} days of active trial access.`
      );
    } catch (err) {
      onToast('error', 'Could not grant trial', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleSaveSubscription = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingHotel) return;
    setSavingEdit(true);
    try {
      await apiRequest<HotelTenantSummary>(`/api/super-admin/hotels/${editingHotel.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          plan: editPlan,
          subscriptionExpiresAt: new Date(`${editExpiry}T23:59:59Z`).toISOString(),
          status: editStatus,
        }),
      });
      setEditingHotel(null);
      await loadOverview();
      onToast('success', 'Plan updated', `${editingHotel.name} status & expiry saved.`);
    } catch (err) {
      onToast('error', 'Update failed', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleBackupAll = async () => {
    setBackingUpAll(true);
    try {
      const res = await apiRequest<{ overview: SuperAdminOverview }>('/api/super-admin/backup-all', {
        method: 'POST',
      });
      setOverview(res.overview);
      onToast(
        'success',
        'All restaurants backed up',
        `Saved snapshots across ${res.overview.hotels.length} restaurants.`
      );
    } catch (err) {
      onToast('error', 'Backup failed', err instanceof Error ? err.message : undefined);
    } finally {
      setBackingUpAll(false);
    }
  };

  const handleLoginAsUser = async (target: AuthUser) => {
    if (!onImpersonateUser) return;
    setImpersonatingUserId(target.id);
    try {
      const session = await apiRequest<AuthSessionResponse>(
        `/api/super-admin/users/${target.id}/impersonate`,
        { method: 'POST' }
      );
      onImpersonateUser(session);
    } catch (err) {
      onToast(
        'error',
        'Could not sign in as user',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setImpersonatingUserId(null);
    }
  };

  const handleBulkIssueHotelPasswords = async () => {
    if (!overview) return;
    const hotelUsers = overview.users.filter((u) => u.role !== 'super_admin');
    if (hotelUsers.length === 0) {
      onToast('warning', 'No hotel owner or staff accounts found');
      return;
    }
    setBulkIssuing(true);
    try {
      const generated = hotelUsers.map((u) => {
        const hotel = u.hotelId ? hotelById.get(u.hotelId) : undefined;
        return {
          userId: u.id,
          name: u.name,
          hotelName: hotel?.name || '—',
          role: roleLabel(u.role),
          email: u.email,
          username: u.username,
          password: generateReadableTempPassword(),
        };
      });
      await apiRequest<{ ok: boolean; updatedCount: number }>(
        '/api/super-admin/users/bulk-reset-passwords',
        {
          method: 'POST',
          body: JSON.stringify({
            resets: generated.map((g) => ({ userId: g.userId, newPassword: g.password })),
          }),
        }
      );
      setBulkIssuedRows(generated);
      await loadOverview();
      onToast(
        'success',
        'One-time passwords generated',
        `Issued fresh passwords for ${generated.length} hotel user accounts.`
      );
    } catch (err) {
      onToast(
        'error',
        'Could not generate passwords',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setBulkIssuing(false);
    }
  };

  const handleDownloadBulkCsv = () => {
    if (!bulkIssuedRows) return;
    const safeCell = (val: unknown) => {
      let s = String(val ?? '');
      if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const header = ['Name', 'Hotel', 'Role', 'User ID', 'Login Email', 'Username', 'One-Time Password'];
    const lines = bulkIssuedRows.map((r) =>
      [r.name, r.hotelName, r.role, r.userId, r.email, r.username, r.password].map(safeCell).join(',')
    );
    const csv = `${header.map(safeCell).join(',')}\n${lines.join('\n')}\n`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `dineqr-user-credentials-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const activeCount = overview?.hotels.filter((h) => h.subscriptionStatus === 'active').length ?? 0;

  return (
    <div className="min-h-screen bg-[#F6F7F9] text-slate-900">
      {/* Clean 3-Zone Top Bar */}
      <header className="h-16 bg-[#15181F] text-white px-4 sm:px-8 flex items-center justify-between gap-4 sticky top-0 z-20">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-orange-600 text-white font-display font-extrabold text-xs flex items-center justify-center shrink-0">
            QR
          </div>
          <span className="font-display font-bold text-sm sm:text-base whitespace-nowrap truncate">
            DineQR Developer Console
          </span>
        </div>

        <div className="hidden md:flex items-center gap-2 text-xs text-slate-300">
          <span>Signed in as</span>
          <span className="font-semibold text-white">{user.name}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono-num text-slate-400">{user.email}</span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="h-9 px-3.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Restaurant
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="h-9 px-3 rounded-lg border border-white/15 hover:bg-white/10 text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </header>

      <main className="max-w-[1440px] mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
        {/* Created Hotel Credentials Banner */}
        {createdCredentials && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-xs font-bold text-emerald-950">
                Restaurant Created: {createdCredentials.hotelName} (Save One-Time Credentials)
              </div>
              <div className="text-xs text-emerald-900 font-mono-num">
                Hotel ID: <strong>{createdCredentials.hotelId}</strong> · Email:{' '}
                <strong>{createdCredentials.email}</strong> · Username:{' '}
                <strong>{createdCredentials.username}</strong>
                {createdCredentials.tempPassword ? (
                  <>
                    {' '}
                    · Password: <strong>{createdCredentials.tempPassword}</strong>
                  </>
                ) : null}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  const text = `DineQR Login\nHotel: ${createdCredentials.hotelName} (${createdCredentials.hotelId})\nEmail: ${createdCredentials.email}\nUsername: ${createdCredentials.username}${
                    createdCredentials.tempPassword
                      ? `\nPassword: ${createdCredentials.tempPassword}`
                      : ''
                  }`;
                  try {
                    await navigator.clipboard.writeText(text);
                    onToast('success', 'Copied onboarding credentials');
                  } catch {
                    onToast('error', 'Could not copy to clipboard');
                  }
                }}
                className="h-8 px-3 rounded-lg border border-emerald-700 text-emerald-900 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Copy className="w-3 h-3" />
                Copy Login
              </button>
              <button
                type="button"
                onClick={() => handleOpenUserData(createdCredentials.hotelId)}
                className="h-8 px-3 rounded-lg border border-emerald-700 text-emerald-900 text-xs font-semibold cursor-pointer"
              >
                View Data
              </button>
              <button
                type="button"
                onClick={() => onInspectHotel(createdCredentials.hotelId)}
                className="h-8 px-3 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer"
              >
                Open Live POS
              </button>
              <button
                type="button"
                onClick={() => setCreatedCredentials(null)}
                className="text-xs font-semibold text-emerald-800 underline cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* Single-Elevation Platform KPI Strip */}
        <section className="bg-white border border-slate-200 rounded-2xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
          <div className="p-5">
            <div className="text-xs text-slate-500">Registered Users</div>
            <div className="font-mono-num text-2xl font-bold text-slate-900 mt-1 tabular-nums">
              {overview?.users.length ?? 0}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Owners, staff &amp; developer accounts
            </div>
          </div>
          <div className="p-5">
            <div className="text-xs text-slate-500">Restaurants / Hotels</div>
            <div className="font-mono-num text-2xl font-bold text-slate-900 mt-1 tabular-nums">
              {overview?.hotels.length ?? 0}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              {activeCount} active workspaces
            </div>
          </div>
          <div className="p-5">
            <div className="text-xs text-slate-500">Total Platform Sales</div>
            <div className="font-mono-num text-2xl font-bold text-slate-900 mt-1 tabular-nums">
              ₹
              {(overview?.hotels.reduce((s, h) => s + h.totalRevenue, 0) ?? 0).toLocaleString(
                'en-IN'
              )}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Combined across all restaurants
            </div>
          </div>
          <div className="p-5">
            <div className="text-xs text-slate-500">Last Global Backup</div>
            <div className="font-mono-num text-base font-bold text-slate-900 mt-2 tabular-nums">
              {overview ? formatDateTime(overview.lastAutoCloudBackupAt) : '—'}
            </div>
            <div className="text-[11px] text-emerald-700 font-medium mt-0.5">
              All restaurant data synced
            </div>
          </div>
        </section>

        {/* Sub-Navigation Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex flex-wrap p-1 bg-slate-200/75 rounded-xl gap-1">
            <button
              type="button"
              onClick={() => setActiveTab('users')}
              className={`h-9 px-4 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'users' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              All Users &amp; Data ({overview?.users.length ?? 0})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('hotels')}
              className={`h-9 px-4 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'hotels' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              Restaurants &amp; Plans ({overview?.hotels.length ?? 0})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('backups')}
              className={`h-9 px-4 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'backups' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              <HardDrive className="w-3.5 h-3.5" />
              Backups
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('audit')}
              className={`h-9 px-4 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'audit' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              Activity Log ({overview?.globalAuditLogs.length ?? 0})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setBulkIssuedRows(null);
                setShowBulkResetModal(true);
              }}
              className="h-9 px-3.5 rounded-xl border border-orange-300 bg-orange-50 hover:bg-orange-100 text-orange-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <KeyRound className="w-3.5 h-3.5" />
              Issue All User Passwords
            </button>
            <button
              type="button"
              disabled={exportingUsersExcel}
              onClick={async () => {
                setExportingUsersExcel(true);
                try {
                  await downloadAuthenticatedFile(
                    '/api/super-admin/users/export-excel',
                    `dineqr-users-directory-${new Date().toISOString().slice(0, 10)}.xlsx`
                  );
                  onToast(
                    'success',
                    'Users Excel downloaded',
                    'Includes all login IDs, emails, roles, and restaurant details.'
                  );
                } catch (err) {
                  onToast(
                    'error',
                    'Excel export failed',
                    err instanceof Error ? err.message : undefined
                  );
                } finally {
                  setExportingUsersExcel(false);
                }
              }}
              className="h-9 px-3.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              {exportingUsersExcel ? 'Preparing Excel…' : 'Export Users Excel (.xlsx)'}
            </button>
            <button
              type="button"
              disabled={backingUpAll}
              onClick={handleBackupAll}
              className="h-9 px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50"
            >
              <CloudUpload className="w-3.5 h-3.5 text-orange-600" />
              {backingUpAll ? 'Backing Up…' : 'Backup All Data'}
            </button>
            <button
              type="button"
              onClick={loadOverview}
              className="h-9 px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </button>
          </div>
        </div>

        {loading || !overview ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-xs text-slate-500">
            Loading developer console…
          </div>
        ) : activeTab === 'users' ? (
          /* TAB 1: ALL USERS & USER DATA INSPECTOR */
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative w-full sm:w-80">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search user name, email, phone, or hotel"
                  className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-200 bg-white text-xs focus:outline-none focus:border-orange-500"
                />
              </div>

              <div className="inline-flex flex-wrap gap-1.5">
                {(['all', 'hotel_manager', 'staff', 'super_admin'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRoleFilter(r)}
                    className={`h-9 px-3 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap ${
                      roleFilter === r
                        ? 'bg-slate-900 text-white'
                        : 'bg-white border border-slate-200 text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {r === 'all'
                      ? 'All Users'
                      : r === 'hotel_manager'
                        ? 'Owners'
                        : r === 'staff'
                          ? 'Staff'
                          : 'Developers'}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-xl bg-slate-100 border border-slate-200 px-4 py-3 text-xs text-slate-700 flex flex-wrap items-center justify-between gap-2">
              <span>
                Every user&apos;s <strong>User ID</strong>, <strong>Email</strong>, and{' '}
                <strong>Username</strong> are shown below. Existing passwords stay encrypted for
                safety—use <strong>Login As</strong> to sign directly into any user&apos;s account
                without a password, or click <strong>Issue Password</strong> /{' '}
                <strong>Issue All User Passwords</strong> to generate copyable one-time passwords.
              </span>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                      <th className="text-left py-3 px-4 font-semibold">User &amp; User ID</th>
                      <th className="text-left py-3 px-4 font-semibold">Login ID &amp; Contact</th>
                      <th className="text-left py-3 px-4 font-semibold">Password Status</th>
                      <th className="text-left py-3 px-4 font-semibold">Role</th>
                      <th className="text-left py-3 px-4 font-semibold">Restaurant Workspace</th>
                      <th className="text-right py-3 px-4 font-semibold">Restaurant Sales</th>
                      <th className="text-right py-3 px-4 font-semibold">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredUsers.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-10 text-center text-slate-500">
                          No users match your search.
                        </td>
                      </tr>
                    ) : (
                      filteredUsers.map((u) => {
                        const hotel = u.hotelId ? hotelById.get(u.hotelId) : undefined;
                        return (
                          <tr key={u.id} className="hover:bg-slate-50/70">
                            <td className="py-3.5 px-4">
                              <div className="font-bold text-slate-900 text-sm">{u.name}</div>
                              <div className="flex items-center gap-1.5 mt-0.5">
                                <span className="text-[11px] text-slate-600 font-mono-num">
                                  ID: {u.id}
                                </span>
                                <button
                                  type="button"
                                  title="Copy User ID"
                                  onClick={async () => {
                                    try {
                                      await navigator.clipboard.writeText(u.id);
                                      onToast('success', 'Copied User ID', u.id);
                                    } catch {
                                      onToast('error', 'Could not copy');
                                    }
                                  }}
                                  className="text-slate-400 hover:text-slate-700 cursor-pointer"
                                >
                                  <Copy className="w-3 h-3" />
                                </button>
                              </div>
                            </td>
                            <td className="py-3.5 px-4">
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono-num font-semibold text-slate-800">
                                  {u.email}
                                </span>
                                <button
                                  type="button"
                                  title="Copy Login Email"
                                  onClick={async () => {
                                    try {
                                      await navigator.clipboard.writeText(u.email);
                                      onToast('success', 'Copied login email', u.email);
                                    } catch {
                                      onToast('error', 'Could not copy');
                                    }
                                  }}
                                  className="text-slate-400 hover:text-slate-700 cursor-pointer"
                                >
                                  <Copy className="w-3 h-3" />
                                </button>
                              </div>
                              <div className="text-[11px] text-slate-500 font-mono-num mt-0.5">
                                Username: @{u.username}
                                {u.phone ? ` · ${u.phone}` : ''}
                              </div>
                            </td>
                            <td className="py-3.5 px-4">
                              {u.hasPassword ? (
                                <div>
                                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                                    Encrypted (Set)
                                  </span>
                                  <div className="text-[11px] text-slate-400 font-mono-num">
                                    Joined {formatDate(u.createdAt)}
                                  </div>
                                </div>
                              ) : (
                                <div>
                                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700">
                                    Not Set Yet
                                  </span>
                                  <div className="text-[11px] text-slate-400">
                                    Click Issue Password
                                  </div>
                                </div>
                              )}
                            </td>
                            <td className="py-3.5 px-4">
                              <div className="font-semibold text-slate-800">{roleLabel(u.role)}</div>
                              {u.staffTitle && (
                                <div className="text-[11px] text-slate-500">{u.staffTitle}</div>
                              )}
                            </td>
                            <td className="py-3.5 px-4">
                              {hotel ? (
                                <div>
                                  <div className="font-semibold text-slate-900">{hotel.name}</div>
                                  <div className="text-[11px] text-slate-500">
                                    {hotel.city} · {hotel.plan} Plan
                                  </div>
                                </div>
                              ) : (
                                <span className="text-slate-500">Platform Wide Access</span>
                              )}
                            </td>
                            <td className="py-3.5 px-4 text-right font-mono-num tabular-nums">
                              {hotel ? (
                                <div>
                                  <div className="font-bold text-slate-900">
                                    ₹{hotel.totalRevenue.toLocaleString('en-IN')}
                                  </div>
                                  <div className="text-[11px] text-slate-500">
                                    {hotel.billsCount} bills · {hotel.menuCount} dishes
                                  </div>
                                </div>
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </td>
                            <td className="py-3.5 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                {onImpersonateUser && u.role !== 'super_admin' && u.active && (
                                  <button
                                    type="button"
                                    disabled={impersonatingUserId === u.id}
                                    onClick={() => handleLoginAsUser(u)}
                                    className="h-8 px-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap disabled:opacity-50"
                                  >
                                    <LogIn className="w-3 h-3" />
                                    {impersonatingUserId === u.id ? 'Opening…' : 'Login As'}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setResetTargetUser(u);
                                    setResetNewPassword('');
                                    setIssuedCredentials(null);
                                  }}
                                  className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:border-orange-400 hover:text-orange-700 text-slate-700 font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                                >
                                  <KeyRound className="w-3 h-3" />
                                  Issue Password
                                </button>
                                {hotel && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => handleOpenEdit(hotel)}
                                      className="h-8 px-2.5 rounded-lg border border-orange-200 bg-orange-50/70 hover:bg-orange-100 text-orange-800 font-semibold cursor-pointer whitespace-nowrap"
                                    >
                                      Trial ({hotel.daysRemaining}d)
                                    </button>
                                    <button
                                      type="button"
                                      disabled={inspectLoading}
                                      onClick={() => handleOpenUserData(hotel.id)}
                                      className="h-8 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                                    >
                                      <Eye className="w-3.5 h-3.5" />
                                      View All Data
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => onInspectHotel(hotel.id)}
                                      className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                                    >
                                      POS
                                      <ArrowUpRight className="w-3 h-3" />
                                    </button>
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        ) : activeTab === 'hotels' ? (
          /* TAB 2: RESTAURANTS & PLANS */
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative w-full sm:w-80">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search restaurant, city, or owner"
                  className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-200 bg-white text-xs focus:outline-none focus:border-orange-500"
                />
              </div>
              <div className="inline-flex gap-1.5">
                {(['all', 'active', 'expiring_soon', 'suspended'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`h-9 px-3 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap ${
                      statusFilter === st
                        ? 'bg-slate-900 text-white'
                        : 'bg-white border border-slate-200 text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {st === 'all'
                      ? 'All'
                      : st === 'expiring_soon'
                        ? 'Expiring Soon'
                        : st.charAt(0).toUpperCase() + st.slice(1)}
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                      <th className="text-left py-3 px-4 font-semibold">Restaurant &amp; ID</th>
                      <th className="text-left py-3 px-4 font-semibold">Owner &amp; Email</th>
                      <th className="text-left py-3 px-4 font-semibold">Plan &amp; Expiry</th>
                      <th className="text-left py-3 px-4 font-semibold">Status</th>
                      <th className="text-right py-3 px-4 font-semibold">Sales</th>
                      <th className="text-right py-3 px-4 font-semibold">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredHotels.map((hotel) => (
                      <tr key={hotel.id} className="hover:bg-slate-50/70">
                        <td className="py-3.5 px-4">
                          <div className="font-bold text-slate-900 text-sm">{hotel.name}</div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {hotel.city} · <span className="font-mono-num">{hotel.id}</span>
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-slate-800">{hotel.ownerName}</div>
                          <div className="text-[11px] text-slate-500 font-mono-num">
                            {hotel.ownerEmail}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-slate-900">{hotel.plan} Plan</div>
                          <div className="text-[11px] text-slate-500 font-mono-num">
                            Exp: {formatDate(hotel.subscriptionExpiresAt)} ({hotel.daysRemaining}d)
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`font-semibold ${
                              hotel.subscriptionStatus === 'active'
                                ? 'text-emerald-700'
                                : hotel.subscriptionStatus === 'expiring_soon'
                                  ? 'text-amber-700'
                                  : 'text-red-700'
                            }`}
                          >
                            {hotel.subscriptionStatus === 'expiring_soon'
                              ? 'Expiring Soon'
                              : hotel.subscriptionStatus.charAt(0).toUpperCase() +
                                hotel.subscriptionStatus.slice(1)}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono-num tabular-nums">
                          <div className="font-bold text-slate-900">
                            ₹{hotel.totalRevenue.toLocaleString('en-IN')}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {hotel.tableCount} tables · {hotel.billsCount} bills
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleOpenUserData(hotel.id)}
                              className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold cursor-pointer"
                            >
                              Data
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenEdit(hotel)}
                              className="h-8 px-2.5 rounded-lg border border-orange-200 bg-orange-50/70 hover:bg-orange-100 text-orange-800 font-semibold cursor-pointer"
                            >
                              Give Trial / Plan
                            </button>
                            <button
                              type="button"
                              onClick={() => onInspectHotel(hotel.id)}
                              className="h-8 px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              Open POS
                              <ArrowUpRight className="w-3 h-3" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        ) : activeTab === 'backups' ? (
          /* TAB 3: CLOUD BACKUPS */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Activity className="w-4 h-4 text-emerald-600" />
                Storage &amp; Backup Status
              </div>
              <div className="space-y-2.5 text-xs">
                <div className="flex justify-between py-2 border-b border-slate-100">
                  <span className="text-slate-500">Database</span>
                  <span className="font-semibold text-slate-900">
                    {overview.systemHealth.databaseEngine}
                  </span>
                </div>
                <div className="flex justify-between py-2 border-b border-slate-100">
                  <span className="text-slate-500">Cloud Vault</span>
                  <span className="font-semibold text-slate-900">
                    {overview.systemHealth.cloudProvider}
                  </span>
                </div>
                <div className="flex justify-between py-2">
                  <span className="text-slate-500">Active Sessions</span>
                  <span className="font-mono-num font-semibold text-slate-900">
                    {overview.systemHealth.activeSessions}
                  </span>
                </div>
              </div>
              <button
                type="button"
                disabled={backingUpAll}
                onClick={handleBackupAll}
                className="w-full h-10 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <CloudUpload className="w-4 h-4" />
                {backingUpAll ? 'Backing Up…' : 'Backup All Restaurants Now'}
              </button>
            </div>

            <div className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                <span className="text-sm font-bold text-slate-900">Backup History</span>
                <span className="text-xs text-slate-500 font-mono-num">
                  {overview.cloudBackups.length} snapshots
                </span>
              </div>
              <div className="divide-y divide-slate-100 max-h-[440px] overflow-y-auto">
                {overview.cloudBackups.map((b) => (
                  <div key={b.id} className="px-5 py-3.5 flex items-center justify-between gap-4 text-xs">
                    <div>
                      <div className="font-bold text-slate-900">{b.hotelName}</div>
                      <div className="text-slate-500 mt-0.5">
                        By {b.triggeredBy} · {b.provider}
                      </div>
                    </div>
                    <div className="text-right font-mono-num shrink-0">
                      <div className="font-bold text-emerald-700 uppercase">{b.status}</div>
                      <div className="text-[11px] text-slate-500">
                        {formatDateTime(b.createdAt)} · {formatBytes(b.sizeBytes)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : (
          /* TAB 4: ACTIVITY LOG */
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <span className="text-sm font-bold text-slate-900">Platform Activity Log</span>
              <span className="text-xs text-slate-500 font-mono-num">
                Latest {overview.globalAuditLogs.length} events
              </span>
            </div>
            <div className="overflow-x-auto max-h-[540px] overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="text-left py-2.5 px-4 font-semibold">Time</th>
                    <th className="text-left py-2.5 px-4 font-semibold">Workspace</th>
                    <th className="text-left py-2.5 px-4 font-semibold">User</th>
                    <th className="text-left py-2.5 px-4 font-semibold">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {overview.globalAuditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-mono-num text-slate-500 whitespace-nowrap">
                        {formatDateTime(log.createdAt)}
                      </td>
                      <td className="py-2.5 px-4 font-mono-num font-semibold text-slate-700 whitespace-nowrap">
                        {log.hotelId}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <span className="font-semibold text-slate-900">{log.actorName}</span>
                        <span className="text-slate-400 ml-1">({log.actorRole})</span>
                      </td>
                      <td className="py-2.5 px-4 text-slate-800">
                        <span className="font-mono-num font-bold text-slate-900 mr-2">
                          {log.action}
                        </span>
                        <span>{log.summary}</span>
                        {log.reason && (
                          <span className="text-red-700 ml-2">· Reason: {log.reason}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>

      {/* FULL USER & RESTAURANT DATA INSPECTOR MODAL */}
      {inspectedData && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-5xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  {inspectedData.hotel.name} — Complete User &amp; Restaurant Data
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Owner: {inspectedData.hotel.ownerName} ({inspectedData.hotel.ownerEmail}) ·{' '}
                  {inspectedData.hotel.city} · ID: {inspectedData.hotel.id}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadInspectedJson}
                  className="h-9 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export JSON
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const id = inspectedData.hotel.id;
                    setInspectedData(null);
                    onInspectHotel(id);
                  }}
                  className="h-9 px-3 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  Open Live POS
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setInspectedData(null)}
                  className="w-9 h-9 rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-slate-900 flex items-center justify-center cursor-pointer"
                  aria-label="Close inspector"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Summary Metrics */}
            <div className="grid grid-cols-2 sm:grid-cols-5 border-b border-slate-200 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 text-xs bg-white">
              <div className="p-3.5">
                <div className="text-slate-500">Revenue</div>
                <div className="font-mono-num font-bold text-base text-slate-900 tabular-nums">
                  ₹{inspectedData.hotel.totalRevenue.toLocaleString('en-IN')}
                </div>
              </div>
              <div className="p-3.5">
                <div className="text-slate-500">Settled Bills</div>
                <div className="font-mono-num font-bold text-base text-slate-900 tabular-nums">
                  {inspectedData.state.bills.length}
                </div>
              </div>
              <div className="p-3.5">
                <div className="text-slate-500">Orders</div>
                <div className="font-mono-num font-bold text-base text-slate-900 tabular-nums">
                  {inspectedData.state.orders.length}
                </div>
              </div>
              <div className="p-3.5">
                <div className="text-slate-500">Customers</div>
                <div className="font-mono-num font-bold text-base text-slate-900 tabular-nums">
                  {inspectedData.state.customers.length}
                </div>
              </div>
              <div className="p-3.5">
                <div className="text-slate-500">Menu Dishes</div>
                <div className="font-mono-num font-bold text-base text-slate-900 tabular-nums">
                  {inspectedData.state.menu.filter((m) => !m.deleted).length}
                </div>
              </div>
            </div>

            {/* Inspector Sub-Tabs */}
            <div className="px-6 py-2.5 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'orders', label: 'Bills & Orders' },
                  { id: 'customers', label: 'Users, Customers & Staff' },
                  { id: 'menu', label: 'Menu & Tables' },
                  { id: 'json', label: 'Raw JSON Database' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setInspectorTab(t.id)}
                  className={`h-8 px-3 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap ${
                    inspectorTab === t.id
                      ? 'bg-slate-900 text-white'
                      : 'bg-white border border-slate-200 text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* Inspector Body */}
            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {inspectorTab === 'orders' && (
                <div className="space-y-6">
                  <div>
                    <h3 className="text-xs font-bold text-slate-800 mb-2">
                      Bills ({inspectedData.state.bills.length})
                    </h3>
                    {inspectedData.state.bills.length === 0 ? (
                      <div className="text-xs text-slate-500 py-4">No bills recorded yet.</div>
                    ) : (
                      <div className="border border-slate-200 rounded-xl overflow-hidden">
                        <table className="w-full text-xs">
                          <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                            <tr>
                              <th className="text-left py-2 px-3 font-semibold">Bill #</th>
                              <th className="text-left py-2 px-3 font-semibold">Customer</th>
                              <th className="text-left py-2 px-3 font-semibold">Table</th>
                              <th className="text-left py-2 px-3 font-semibold">Payment</th>
                              <th className="text-right py-2 px-3 font-semibold">Total</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {inspectedData.state.bills.map((b) => (
                              <tr key={b.id} className={b.voided ? 'bg-red-50/40 text-slate-400' : ''}>
                                <td className="py-2 px-3 font-mono-num font-bold">
                                  {b.billNumber} {b.voided ? '(VOIDED)' : ''}
                                </td>
                                <td className="py-2 px-3">
                                  {b.customerName} {b.customerPhone ? `· ${b.customerPhone}` : ''}
                                </td>
                                <td className="py-2 px-3">{b.tableName}</td>
                                <td className="py-2 px-3">{b.paymentMethod}</td>
                                <td className="py-2 px-3 text-right font-mono-num font-bold tabular-nums">
                                  ₹{b.grandTotal}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  <div>
                    <h3 className="text-xs font-bold text-slate-800 mb-2">
                      Orders ({inspectedData.state.orders.length})
                    </h3>
                    {inspectedData.state.orders.length === 0 ? (
                      <div className="text-xs text-slate-500 py-4">No orders yet.</div>
                    ) : (
                      <div className="border border-slate-200 rounded-xl overflow-hidden">
                        <table className="w-full text-xs">
                          <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                            <tr>
                              <th className="text-left py-2 px-3 font-semibold">Order #</th>
                              <th className="text-left py-2 px-3 font-semibold">Guest</th>
                              <th className="text-left py-2 px-3 font-semibold">Items</th>
                              <th className="text-left py-2 px-3 font-semibold">Status</th>
                              <th className="text-right py-2 px-3 font-semibold">Subtotal</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {inspectedData.state.orders.map((o) => (
                              <tr key={o.id}>
                                <td className="py-2 px-3 font-mono-num font-bold">
                                  {o.orderNumber} · {o.tableName}
                                </td>
                                <td className="py-2 px-3">{o.customerName}</td>
                                <td className="py-2 px-3 text-slate-600">
                                  {o.items.map((i) => `${i.name} x${i.qty}`).join(', ')}
                                </td>
                                <td className="py-2 px-3 capitalize">{o.status}</td>
                                <td className="py-2 px-3 text-right font-mono-num font-bold tabular-nums">
                                  ₹{o.subtotal}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {inspectorTab === 'customers' && (
                <div className="space-y-6">
                  <div>
                    <h3 className="text-xs font-bold text-slate-800 mb-2">
                      Registered Login Accounts ({inspectedData.users.length})
                    </h3>
                    <div className="border border-slate-200 rounded-xl overflow-hidden">
                      <table className="w-full text-xs">
                        <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                          <tr>
                            <th className="text-left py-2 px-3 font-semibold">User ID</th>
                            <th className="text-left py-2 px-3 font-semibold">Name</th>
                            <th className="text-left py-2 px-3 font-semibold">Email</th>
                            <th className="text-left py-2 px-3 font-semibold">Username</th>
                            <th className="text-left py-2 px-3 font-semibold">Password Status</th>
                            <th className="text-left py-2 px-3 font-semibold">Role</th>
                            <th className="text-right py-2 px-3 font-semibold">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {inspectedData.users.map((usr) => (
                            <tr key={usr.id}>
                              <td className="py-2 px-3 font-mono-num text-slate-600">{usr.id}</td>
                              <td className="py-2 px-3 font-semibold text-slate-900">{usr.name}</td>
                              <td className="py-2 px-3 font-mono-num">{usr.email}</td>
                              <td className="py-2 px-3 font-mono-num">@{usr.username}</td>
                              <td className="py-2 px-3">
                                <span
                                  className={`text-[11px] font-semibold ${
                                    usr.hasPassword ? 'text-emerald-700' : 'text-amber-700'
                                  }`}
                                >
                                  {usr.hasPassword ? 'Encrypted (Set)' : 'Not Set Yet'}
                                </span>
                              </td>
                              <td className="py-2 px-3">{roleLabel(usr.role)}</td>
                              <td className="py-2 px-3 text-right">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setResetTargetUser(usr);
                                    setResetNewPassword('');
                                    setIssuedCredentials(null);
                                  }}
                                  className="h-7 px-2.5 rounded-lg border border-slate-200 bg-white hover:border-orange-400 hover:text-orange-700 text-slate-700 font-semibold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <KeyRound className="w-3 h-3" />
                                  Issue Password
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div>
                    <h3 className="text-xs font-bold text-slate-800 mb-2">
                      Customer Records ({inspectedData.state.customers.length})
                    </h3>
                    <div className="border border-slate-200 rounded-xl overflow-hidden">
                      <table className="w-full text-xs">
                        <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                          <tr>
                            <th className="text-left py-2 px-3 font-semibold">Customer Name</th>
                            <th className="text-left py-2 px-3 font-semibold">Phone</th>
                            <th className="text-right py-2 px-3 font-semibold">Visits</th>
                            <th className="text-right py-2 px-3 font-semibold">Total Spent</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {inspectedData.state.customers.map((c) => (
                            <tr key={c.id}>
                              <td className="py-2 px-3 font-semibold text-slate-900">{c.name}</td>
                              <td className="py-2 px-3 font-mono-num">{c.phone}</td>
                              <td className="py-2 px-3 text-right font-mono-num tabular-nums">
                                {c.visits}
                              </td>
                              <td className="py-2 px-3 text-right font-mono-num font-bold tabular-nums">
                                ₹{c.totalSpent}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {inspectorTab === 'menu' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div>
                    <h3 className="text-xs font-bold text-slate-800 mb-2">
                      Menu Items ({inspectedData.state.menu.filter((m) => !m.deleted).length})
                    </h3>
                    <div className="border border-slate-200 rounded-xl divide-y divide-slate-100">
                      {inspectedData.state.menu
                        .filter((m) => !m.deleted)
                        .map((m) => (
                          <div key={m.id} className="px-3.5 py-2.5 flex justify-between text-xs">
                            <div>
                              <div className="font-semibold text-slate-900">{m.name}</div>
                              <div className="text-[11px] text-slate-500">
                                {m.category} · {m.inStock ? 'In Stock' : 'Out of Stock'}
                              </div>
                            </div>
                            <span className="font-mono-num font-bold tabular-nums">₹{m.price}</span>
                          </div>
                        ))}
                    </div>
                  </div>
                  <div>
                    <h3 className="text-xs font-bold text-slate-800 mb-2">
                      Tables ({inspectedData.state.tables.length})
                    </h3>
                    <div className="border border-slate-200 rounded-xl divide-y divide-slate-100">
                      {inspectedData.state.tables.map((t) => (
                        <div key={t.id} className="px-3.5 py-2.5 flex justify-between text-xs">
                          <div>
                            <div className="font-semibold text-slate-900">{t.name}</div>
                            <div className="text-[11px] text-slate-500 capitalize">
                              {t.zone} · {t.status.replace('_', ' ')}
                            </div>
                          </div>
                          <span className="font-mono-num text-slate-700">
                            PIN: {t.pin || 'Unlocked on start'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {inspectorTab === 'json' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5">
                      <Database className="w-3.5 h-3.5 text-orange-600" />
                      Raw Restaurant JSON State ({inspectedData.hotel.id})
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyInspectedJson}
                      className="h-8 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      Copy JSON
                    </button>
                  </div>
                  <pre className="bg-[#15181F] text-slate-100 rounded-xl p-4 text-[11px] font-mono-num overflow-x-auto max-h-[420px]">
                    {JSON.stringify(inspectedData.state, null, 2)}
                  </pre>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Create New Hotel Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-xl p-6 shadow-2xl space-y-4 my-auto">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-900 inline-flex items-center gap-2">
                  <Code2 className="w-4 h-4 text-orange-600" />
                  Add New Restaurant Workspace
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Creates an isolated database, sample menu, table QR links, and owner login
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateHotel} className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Restaurant / Hotel Name *
                </label>
                <input
                  required
                  value={hotelName}
                  onChange={(e) => setHotelName(e.target.value)}
                  placeholder="e.g. Grand Horizon Resort"
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-orange-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">City *</label>
                <input
                  required
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="Jaipur"
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-orange-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Phone *</label>
                <input
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98290 11223"
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm font-mono-num focus:outline-none focus:border-orange-500"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">Address</label>
                <input
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="MI Road, Jaipur"
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-orange-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Owner Name *
                </label>
                <input
                  required
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  placeholder="Vikram Rathore"
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-orange-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Owner Login Email *
                </label>
                <input
                  required
                  type="email"
                  value={ownerEmail}
                  onChange={(e) => setOwnerEmail(e.target.value)}
                  placeholder="owner@grandhorizon.in"
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-orange-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Owner Password (min 6 chars) *
                </label>
                <input
                  required
                  type="password"
                  minLength={6}
                  value={ownerPassword}
                  onChange={(e) => setOwnerPassword(e.target.value)}
                  placeholder="Set initial password"
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-orange-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Plan</label>
                <select
                  value={plan}
                  onChange={(e) => {
                    const nextPlan = e.target.value as SubscriptionPlan;
                    setPlan(nextPlan);
                    if (nextPlan === 'Trial') {
                      const d = Math.max(1, Number(createTrialDays) || 15);
                      setCreateTrialDays(String(d));
                      setExpiryDate(dateInputPlusDays(d));
                    } else if (nextPlan === 'Starter' || nextPlan === 'Growth') {
                      setExpiryDate(dateInputPlusDays(90));
                    } else {
                      setExpiryDate(dateInputPlusDays(365));
                    }
                  }}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm bg-white"
                >
                  <option value="Trial">Free Trial (Custom Days)</option>
                  <option value="Starter">Starter</option>
                  <option value="Growth">Growth</option>
                  <option value="Enterprise">Enterprise</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Trial / Access Days
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={1}
                    max={3650}
                    value={createTrialDays}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCreateTrialDays(val);
                      const num = Number(val);
                      if (Number.isFinite(num) && num >= 1) {
                        setExpiryDate(dateInputPlusDays(num));
                      }
                    }}
                    placeholder="e.g. 15"
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm font-mono-num"
                  />
                  {[10, 15, 20].map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => {
                        setPlan('Trial');
                        setCreateTrialDays(String(d));
                        setExpiryDate(dateInputPlusDays(d));
                      }}
                      className={`h-10 px-2.5 rounded-xl border text-xs font-semibold cursor-pointer whitespace-nowrap ${
                        plan === 'Trial' && Number(createTrialDays) === d
                          ? 'bg-orange-600 border-orange-600 text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-orange-400'
                      }`}
                    >
                      {d}d
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Expiry Date *
                </label>
                <input
                  required
                  type="date"
                  value={expiryDate}
                  onChange={(e) => setExpiryDate(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
                <select
                  value={initialStatus}
                  onChange={(e) => setInitialStatus(e.target.value as 'active' | 'suspended')}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm bg-white"
                >
                  <option value="active">Active</option>
                  <option value="suspended">Suspended</option>
                </select>
              </div>
              <div className="sm:col-span-2 flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="h-10 px-4 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="h-10 px-5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {creating ? 'Creating…' : 'Create Workspace'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Give Trial / Manage Subscription Modal */}
      {editingHotel && (
        <div className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Give Trial / Plan — {editingHotel.name}
                </h3>
                <p className="text-xs text-slate-500 font-mono-num">
                  {editingHotel.id} · Currently {editingHotel.plan} ({editingHotel.daysRemaining}d left)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingHotel(null)}
                className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* One-Click Trial Presets + Custom Days */}
            <div className="rounded-xl bg-orange-50/70 border border-orange-200 p-3.5 space-y-2.5">
              <div className="text-xs font-bold text-slate-900">
                Quick Free Trial Duration
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {[10, 15, 20, 30].map((d) => (
                  <button
                    key={d}
                    type="button"
                    disabled={savingEdit}
                    onClick={() => applyTrialPresetInEdit(d)}
                    className={`h-9 rounded-lg border text-xs font-semibold cursor-pointer transition-colors disabled:opacity-50 ${
                      editPlan === 'Trial' && Number(editTrialDays) === d
                        ? 'bg-orange-600 border-orange-600 text-white'
                        : 'bg-white border-orange-200 text-slate-800 hover:border-orange-500'
                    }`}
                  >
                    {d} Days
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2 pt-0.5">
                <input
                  type="number"
                  min={1}
                  max={3650}
                  value={editTrialDays}
                  onChange={(e) => {
                    const val = e.target.value;
                    setEditTrialDays(val);
                    const num = Number(val);
                    if (Number.isFinite(num) && num >= 1) {
                      setEditPlan('Trial');
                      setEditStatus('active');
                      setEditExpiry(dateInputPlusDays(num));
                    }
                  }}
                  placeholder="Custom days (e.g. 10, 15, 20)"
                  className="flex-1 h-9 px-3 rounded-lg border border-orange-200 bg-white text-xs font-mono-num focus:outline-none focus:border-orange-500"
                />
                <button
                  type="button"
                  disabled={savingEdit || !(Number(editTrialDays) >= 1)}
                  onClick={() => handleGrantTrialNow(Number(editTrialDays))}
                  className="h-9 px-3.5 rounded-lg bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  Grant {Number(editTrialDays) >= 1 ? `${Math.round(Number(editTrialDays))}d` : ''} Trial Now
                </button>
              </div>
            </div>

            <form onSubmit={handleSaveSubscription} className="space-y-3.5 pt-1 border-t border-slate-100">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Plan Tier</label>
                <select
                  value={editPlan}
                  onChange={(e) => setEditPlan(e.target.value as SubscriptionPlan)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm bg-white"
                >
                  <option value="Trial">Free Trial</option>
                  <option value="Starter">Starter</option>
                  <option value="Growth">Growth</option>
                  <option value="Enterprise">Enterprise</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Exact Expiry Date
                </label>
                <input
                  type="date"
                  required
                  value={editExpiry}
                  onChange={(e) => setEditExpiry(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Account Status
                </label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as 'active' | 'suspended')}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm bg-white"
                >
                  <option value="active">Active (POS &amp; QR Enabled)</option>
                  <option value="suspended">Suspended (Pauses Guest QR Ordering)</option>
                </select>
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingHotel(null)}
                  className="h-9 px-4 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="h-9 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
                >
                  {savingEdit ? 'Saving…' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Developer User Password Reset & One-Time Handover Modal */}
      {resetTargetUser && (
        <div className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {issuedCredentials ? 'One-Time Login Credentials Ready' : `Issue Login Password — ${resetTargetUser.name}`}
                </h3>
                <p className="text-xs text-slate-500 font-mono-num">
                  ID: {resetTargetUser.id} · {resetTargetUser.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setResetTargetUser(null);
                  setIssuedCredentials(null);
                  setResetNewPassword('');
                }}
                className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {issuedCredentials ? (
              <div className="space-y-4">
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 space-y-2 text-xs text-emerald-950">
                  <div className="font-bold">
                    Save or share these credentials now — existing passwords are never shown again once closed.
                  </div>
                  <div className="grid grid-cols-1 gap-1.5 font-mono-num bg-white border border-emerald-200 rounded-lg p-3">
                    <div>
                      <span className="text-slate-500">User ID:</span>{' '}
                      <strong>{issuedCredentials.userId}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500">Login Email:</span>{' '}
                      <strong>{issuedCredentials.email}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500">Username:</span>{' '}
                      <strong>@{issuedCredentials.username}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500">New Password:</span>{' '}
                      <strong className="text-emerald-700">{issuedCredentials.password}</strong>
                    </div>
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      const text = `DineQR User Credentials\nName: ${issuedCredentials.name}\nUser ID: ${issuedCredentials.userId}\nLogin Email: ${issuedCredentials.email}\nUsername: ${issuedCredentials.username}\nPassword: ${issuedCredentials.password}`;
                      try {
                        await navigator.clipboard.writeText(text);
                        onToast('success', 'Copied ID & password to clipboard');
                      } catch {
                        onToast('error', 'Could not copy to clipboard');
                      }
                    }}
                    className="h-9 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Copy ID &amp; Password
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setResetTargetUser(null);
                      setIssuedCredentials(null);
                      setResetNewPassword('');
                    }}
                    className="h-9 px-4 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setSavingReset(true);
                  const assigned = resetNewPassword.trim();
                  try {
                    await apiRequest(`/api/super-admin/users/${resetTargetUser.id}/reset-password`, {
                      method: 'POST',
                      body: JSON.stringify({ newPassword: assigned }),
                    });
                    await loadOverview();
                    setIssuedCredentials({
                      userId: resetTargetUser.id,
                      name: resetTargetUser.name,
                      email: resetTargetUser.email,
                      username: resetTargetUser.username,
                      password: assigned,
                    });
                    onToast(
                      'success',
                      'Password updated',
                      `${resetTargetUser.email} can now sign in with the new password.`
                    );
                  } catch (err) {
                    onToast(
                      'error',
                      'Could not reset password',
                      err instanceof Error ? err.message : undefined
                    );
                  } finally {
                    setSavingReset(false);
                  }
                }}
                className="space-y-3.5"
              >
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-600">
                  For security, stored passwords are encrypted one-way. Enter or auto-generate a new
                  password below to assign login access and copy it once.
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-slate-700">
                      New Password (min 6 chars) *
                    </label>
                    <button
                      type="button"
                      onClick={() => setResetNewPassword(generateReadableTempPassword())}
                      className="text-xs font-semibold text-orange-600 hover:text-orange-700 cursor-pointer"
                    >
                      Generate Strong Password
                    </button>
                  </div>
                  <input
                    type="text"
                    required
                    minLength={6}
                    value={resetNewPassword}
                    onChange={(e) => setResetNewPassword(e.target.value)}
                    placeholder="Enter or click Generate Strong Password"
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm font-mono-num focus:outline-none focus:border-orange-500"
                  />
                </div>
                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setResetTargetUser(null);
                      setResetNewPassword('');
                    }}
                    className="h-9 px-4 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingReset}
                    className="h-9 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {savingReset ? 'Updating…' : 'Save & Show Credentials'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Bulk Issue One-Time Hotel User Passwords Modal */}
      {showBulkResetModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-3xl p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {bulkIssuedRows
                    ? 'All Hotel Users — One-Time Login IDs & Passwords'
                    : 'Issue New One-Time Passwords for All Hotel Users'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {bulkIssuedRows
                    ? 'Copy or download these credentials now—for security, they are shown only once and are not stored in plain text.'
                    : 'Existing encrypted passwords cannot be decoded. Generate fresh temporary passwords for all Hotel Owners & Staff below (your Developer passwords stay unchanged).'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowBulkResetModal(false)}
                className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {bulkIssuedRows ? (
              <div className="space-y-4">
                <div className="border border-slate-200 rounded-xl overflow-hidden max-h-[55vh] overflow-y-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                        <th className="text-left py-2.5 px-3 font-semibold">User &amp; Role</th>
                        <th className="text-left py-2.5 px-3 font-semibold">Hotel</th>
                        <th className="text-left py-2.5 px-3 font-semibold">Login Email / Username</th>
                        <th className="text-left py-2.5 px-3 font-semibold">New Password</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono-num">
                      {bulkIssuedRows.map((row) => (
                        <tr key={row.userId}>
                          <td className="py-2.5 px-3">
                            <div className="font-sans font-semibold text-slate-900">{row.name}</div>
                            <div className="text-[11px] text-slate-500">{row.role}</div>
                          </td>
                          <td className="py-2.5 px-3 font-sans text-slate-700">{row.hotelName}</td>
                          <td className="py-2.5 px-3">
                            <div className="font-semibold text-slate-900">{row.email}</div>
                            <div className="text-[11px] text-slate-500">@{row.username}</div>
                          </td>
                          <td className="py-2.5 px-3">
                            <span className="font-bold text-emerald-700">{row.password}</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      const text = bulkIssuedRows
                        .map(
                          (r) =>
                            `${r.name} (${r.hotelName} · ${r.role}) | Email: ${r.email} | Username: ${r.username} | Password: ${r.password}`
                        )
                        .join('\n');
                      try {
                        await navigator.clipboard.writeText(text);
                        onToast('success', 'Copied all IDs & passwords to clipboard');
                      } catch {
                        onToast('error', 'Could not copy to clipboard');
                      }
                    }}
                    className="h-9 px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Copy All
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadBulkCsv}
                    className="h-9 px-3.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download Credentials CSV
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowBulkResetModal(false)}
                    className="h-9 px-4 rounded-xl bg-slate-900 text-white text-xs font-semibold cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 text-xs text-amber-950 space-y-1">
                  <div className="font-bold">Heads up before generating</div>
                  <div>
                    This will replace existing login passwords for{' '}
                    <strong>
                      {overview?.users.filter((u) => u.role !== 'super_admin').length ?? 0} hotel
                      owner &amp; staff accounts
                    </strong>{' '}
                    with fresh random passwords and display the full list once so you can copy or
                    download it. Your Super Admin / Developer passwords will NOT be changed.
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowBulkResetModal(false)}
                    className="h-9 px-4 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={bulkIssuing}
                    onClick={handleBulkIssueHotelPasswords}
                    className="h-9 px-4 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {bulkIssuing ? 'Generating…' : 'Generate & Show All Passwords'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
