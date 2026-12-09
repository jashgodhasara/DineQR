import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  CloudUpload,
  Database,
  FileJson,
  FileSpreadsheet,
  History,
  Printer,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { downloadAuthenticatedFile } from '../services/apiClient';
import type { AppState, AuditLogEntry, HotelSafetySummary } from '../types';
import { DailyReportModal } from './DailyReportModal';

function formatDateTime(iso: string | null): string {
  if (!iso) return 'Not triggered yet';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export function DataSafetyView({
  state,
  connected,
  onFetchSafety,
  onTriggerBackup,
  onOpenDatabaseConsole,
  onToast,
}: {
  state: AppState;
  connected: boolean;
  onFetchSafety: () => Promise<HotelSafetySummary>;
  onTriggerBackup: () => Promise<HotelSafetySummary>;
  onOpenDatabaseConsole: () => void;
  onToast: (kind: 'success' | 'error' | 'warning' | 'info', title: string, detail?: string) => void;
}) {
  const [safety, setSafety] = useState<HotelSafetySummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [backingUp, setBackingUp] = useState(false);
  const [auditFilter, setAuditFilter] = useState<'all' | AuditLogEntry['entityType']>('all');
  const [showReportModal, setShowReportModal] = useState(false);

  const loadSafety = useCallback(async () => {
    try {
      const next = await onFetchSafety();
      setSafety(next);
    } catch (err) {
      onToast(
        'error',
        'Could not load backup telemetry',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setLoading(false);
    }
  }, [onFetchSafety, onToast]);

  useEffect(() => {
    loadSafety();
  }, [loadSafety, state.bills.length, state.orders.length, state.menu.length]);

  const handleManualBackup = async () => {
    setBackingUp(true);
    try {
      const updated = await onTriggerBackup();
      setSafety(updated);
      onToast(
        'success',
        'Cloud & local snapshot saved',
        `${updated.provider} (${updated.region}) is up to date.`
      );
    } catch (err) {
      onToast('error', 'Backup failed', err instanceof Error ? err.message : undefined);
    } finally {
      setBackingUp(false);
    }
  };

  const handleExportSalesCsv = async () => {
    try {
      const hotelSlug = state.hotelId || 'hotel';
      await downloadAuthenticatedFile(
        '/api/hotel/report-csv',
        `${hotelSlug}-sales-report-${new Date().toISOString().slice(0, 10)}.csv`
      );
      onToast('success', 'Sales CSV downloaded', 'Daily bills & void ledger saved locally.');
    } catch (err) {
      onToast('error', 'CSV download failed', err instanceof Error ? err.message : undefined);
    }
  };

  const handleExportJsonSnapshot = async () => {
    try {
      const hotelSlug = state.hotelId || 'hotel';
      await downloadAuthenticatedFile(
        '/api/database/export',
        `${hotelSlug}-database-${new Date().toISOString().slice(0, 10)}.json`
      );
      onToast('success', 'JSON snapshot downloaded', 'Full isolated workspace exported.');
    } catch (err) {
      onToast('error', 'JSON export failed', err instanceof Error ? err.message : undefined);
    }
  };

  const filteredLogs = useMemo(() => {
    const list = safety?.auditLogs || [];
    if (auditFilter === 'all') return list;
    return list.filter((l) => l.entityType === auditFilter);
  }, [safety, auditFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Data Safety, Backups &amp; Audit Trail</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Cloud snapshot readiness, local disaster-recovery exports, and tamper-evident activity logs for{' '}
            <span className="font-semibold text-slate-700">{state.settings.name}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenDatabaseConsole}
            className="h-10 px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Database className="w-3.5 h-3.5" />
            Excel &amp; JSON Console
          </button>
          <button
            type="button"
            disabled={backingUp}
            onClick={handleManualBackup}
            className="h-10 px-4 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <CloudUpload className="w-4 h-4" />
            {backingUp ? 'Backing Up…' : 'Trigger Manual Backup'}
          </button>
        </div>
      </div>

      {/* Backup & Sync Status Strip */}
      <section className="bg-white border border-slate-200 rounded-2xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-5">
          <div className="text-xs text-slate-500">Cloud Backup Target</div>
          <div className="text-sm font-bold text-slate-900 mt-1.5">
            {safety?.provider || 'AWS RDS / S3 Cloud Snapshot Vault'}
          </div>
          <div className="text-[11px] text-slate-500 font-mono-num mt-0.5">
            Region: {safety?.region || 'ap-south-1 (Mumbai)'}
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs text-slate-500">Last Automatic Cloud Backup</div>
          <div className="font-mono-num text-sm font-bold text-slate-900 mt-1.5">
            {loading ? 'Loading…' : formatDateTime(safety?.lastAutoBackupAt || null)}
          </div>
          <div className="text-[11px] text-emerald-700 font-medium mt-0.5 inline-flex items-center gap-1">
            <CheckCircle2 className="w-3 h-3" />
            Snapshot verified
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs text-slate-500">Last Manual Backup</div>
          <div className="font-mono-num text-sm font-bold text-slate-900 mt-1.5">
            {loading ? 'Loading…' : formatDateTime(safety?.lastManualBackupAt || null)}
          </div>
          <div className="text-[11px] text-slate-500 font-mono-num mt-0.5">
            {safety?.localSnapshots.length ?? 0} local recovery snapshots
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs text-slate-500">Live Sync Status</div>
          <div
            className={`text-sm font-bold mt-1.5 ${
              connected ? 'text-emerald-700' : 'text-amber-700'
            }`}
          >
            {connected ? 'Real-Time Synced' : 'Offline / Reconnecting'}
          </div>
          <div className="text-[11px] text-slate-500 font-mono-num mt-0.5">
            Scope: {state.hotelId || 'hotel-annpurna'}
          </div>
        </div>
      </section>

      {/* Export Daily Report & Snapshots */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-bold text-slate-900">
            Export Daily Report &amp; Local Data Snapshot
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Download tamper-safe CSV accounting reports, full JSON backups, or print the daily bill summary
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportSalesCsv}
            className="h-9 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Export Sales CSV
          </button>
          <button
            type="button"
            onClick={handleExportJsonSnapshot}
            className="h-9 px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <FileJson className="w-3.5 h-3.5" />
            Export JSON Snapshot
          </button>
          <button
            type="button"
            onClick={() => setShowReportModal(true)}
            className="h-9 px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Printable Sales Summary
          </button>
        </div>
      </section>

      {/* Audit & Activity Log + Recent Cloud Backups */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <ShieldCheck className="w-4 h-4 text-orange-600" />
              Audit &amp; Activity Log (Mismatch Protection)
            </div>
            <div className="flex flex-wrap items-center gap-1">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'order', label: 'Orders' },
                  { id: 'bill', label: 'Bills' },
                  { id: 'menu', label: 'Menu / Prices' },
                  { id: 'backup', label: 'Backups' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setAuditFilter(tab.id)}
                  className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold cursor-pointer ${
                    auditFilter === tab.id
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
              <button
                type="button"
                onClick={loadSafety}
                aria-label="Refresh audit log"
                className="h-7 w-7 rounded-lg border border-slate-200 flex items-center justify-center text-slate-500 hover:text-slate-900 cursor-pointer ml-1"
              >
                <RefreshCw className="w-3 h-3" />
              </button>
            </div>
          </div>

          {filteredLogs.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              No activity entries recorded for this filter yet.
            </div>
          ) : (
            <div className="overflow-x-auto max-h-[460px] overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="text-left py-2.5 px-4 font-semibold">When</th>
                    <th className="text-left py-2.5 px-4 font-semibold">Who</th>
                    <th className="text-left py-2.5 px-4 font-semibold">Change &amp; Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-mono-num text-slate-500 whitespace-nowrap">
                        {formatDateTime(log.createdAt)}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <div className="font-semibold text-slate-900">{log.actorName}</div>
                        <div className="text-[11px] text-slate-400">{log.actorRole}</div>
                      </td>
                      <td className="py-2.5 px-4 text-slate-800 space-y-0.5">
                        <div>
                          <span className="font-mono-num font-bold text-slate-900 mr-2">
                            {log.action}
                          </span>
                          <span>{log.summary}</span>
                        </div>
                        {(log.previousValue || log.newValue) && (
                          <div className="font-mono-num text-[11px] text-slate-500">
                            {log.previousValue || '—'} → {log.newValue || '—'}
                          </div>
                        )}
                        {log.reason && (
                          <div className="text-[11px] text-red-700 font-medium">
                            Reason: {log.reason}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <History className="w-4 h-4 text-slate-600" />
              Recent Cloud Backups
            </div>
            <span className="text-xs font-mono-num text-slate-400">
              {safety?.cloudBackups.length ?? 0}
            </span>
          </div>
          <div className="divide-y divide-slate-100 max-h-[460px] overflow-y-auto">
            {(safety?.cloudBackups || []).map((bkp) => (
              <div key={bkp.id} className="px-4 py-3 flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900 truncate">{bkp.hotelName}</div>
                  <div className="text-[11px] text-slate-500 truncate">
                    By {bkp.triggeredBy}
                  </div>
                </div>
                <div className="text-right font-mono-num shrink-0">
                  <div className="font-bold text-emerald-700 uppercase">{bkp.status}</div>
                  <div className="text-[11px] text-slate-500">
                    {formatDateTime(bkp.createdAt)} · {formatBytes(bkp.sizeBytes)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {showReportModal && (
        <DailyReportModal state={state} onClose={() => setShowReportModal(false)} />
      )}
    </div>
  );
}
