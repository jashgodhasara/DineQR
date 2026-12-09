import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ClipboardPaste,
  CloudDownload,
  CloudUpload,
  Code2,
  Copy,
  Database,
  Download,
  ExternalLink,
  FileJson,
  FileSpreadsheet,
  HardDriveDownload,
  History,
  Layers,
  LogOut,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Table2,
  Upload,
  X,
} from 'lucide-react';
import type {
  AppState,
  JsonCollectionName,
  JsonDatabaseSummary,
  RestaurantSettings,
} from '../types';
import type { GoogleSheetsSyncController } from '../hooks/useGoogleSheetsSync';
import { downloadAuthenticatedFile } from '../services/apiClient';
import {
  buildSpreadsheetUrl,
  createNewGoogleSheet,
  DATABASE_SHEET_TABS,
  extractSpreadsheetId,
  getGoogleAccessToken,
  restoreDatabaseFromGoogleSheet,
} from '../utils/googleSheets';

const COLLECTION_DESCRIPTIONS: Record<JsonCollectionName, string> = {
  tables: 'Dining tables, lounges, active PINs, and occupancy state',
  menu: 'Menu items, pricing, Veg/Non-Veg marks, and stock status',
  orders: 'Live and completed Kitchen Order Tickets (KOT)',
  bills: 'Settled invoices, taxes, discounts, and payment modes',
  customers: 'Guest CRM profiles, visit counts, and total spend',
  staff: 'Team directory, roles, shifts, and salary details',
  offers: 'Promo codes, discounts, and active status',
  messages: 'QR scan logs, guest messages, and waiter requests',
  settings: 'Restaurant identity, UPI details, GST, and QR config',
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Just now';
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatCellValue(value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (Array.isArray(value)) return `${value.length} item${value.length === 1 ? '' : 's'}`;
  if (typeof value === 'object') return JSON.stringify(value);
  const str = String(value);
  return str.length > 48 ? `${str.slice(0, 48)}…` : str;
}

export function JsonDatabaseView({
  state,
  sheetsSync,
  standaloneWindow = false,
  onExitStandalone,
  onFetchSummary,
  onUpdateCollection,
  onImportDatabase,
  onImportExcel,
  onCreateBackup,
  onRestoreBackup,
  onUpdateSettings,
}: {
  state: AppState;
  sheetsSync: GoogleSheetsSyncController;
  standaloneWindow?: boolean;
  onExitStandalone?: () => void;
  onFetchSummary: () => Promise<JsonDatabaseSummary>;
  onUpdateCollection: (
    collection: JsonCollectionName,
    data: unknown
  ) => Promise<{ ok: boolean; summary: JsonDatabaseSummary }>;
  onImportDatabase: (
    payload: unknown
  ) => Promise<{ ok: boolean; summary: JsonDatabaseSummary }>;
  onImportExcel: (
    file: File
  ) => Promise<{ ok: boolean; summary: JsonDatabaseSummary }>;
  onCreateBackup: (label?: string) => Promise<{ summary: JsonDatabaseSummary }>;
  onRestoreBackup: (
    fileName: string
  ) => Promise<{ ok: boolean; summary: JsonDatabaseSummary }>;
  onUpdateSettings: (payload: Partial<RestaurantSettings>) => Promise<unknown>;
}) {
  const [summary, setSummary] = useState<JsonDatabaseSummary | null>(null);
  const [selectedCollection, setSelectedCollection] = useState<JsonCollectionName>('tables');
  const [editorMode, setEditorMode] = useState<'all' | 'table' | 'json'>(
    standaloneWindow ? 'all' : 'json'
  );
  const [jsonDraft, setJsonDraft] = useState('');
  const [isDirty, setIsDirty] = useState(false);
  const [tableSearch, setTableSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [busyBackup, setBusyBackup] = useState(false);
  const [busyExcel, setBusyExcel] = useState(false);
  const [confirmRestoreFile, setConfirmRestoreFile] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(
    null
  );

  // Google Sheets UI state
  const [sheetLinkInput, setSheetLinkInput] = useState(state.settings.googleSheetUrl || '');
  const [savingSheetLink, setSavingSheetLink] = useState(false);
  const [busyGoogleSheets, setBusyGoogleSheets] = useState(false);
  const [sheetConfirmAction, setSheetConfirmAction] = useState<
    'sync' | 'autosync' | 'restore' | null
  >(null);

  const jsonFileInputRef = useRef<HTMLInputElement | null>(null);
  const excelFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (state.settings.googleSheetUrl && !sheetLinkInput) {
      setSheetLinkInput(state.settings.googleSheetUrl);
    }
  }, [state.settings.googleSheetUrl]);

  const loadSummary = async () => {
    try {
      const next = await onFetchSummary();
      setSummary(next);
    } catch {
      // Keep existing summary on transient failure
    }
  };

  useEffect(() => {
    loadSummary();
  }, [state]);

  useEffect(() => {
    const formatted = JSON.stringify(state[selectedCollection], null, 2);
    if (!isDirty) {
      setJsonDraft(formatted);
    }
  }, [state, selectedCollection, isDirty]);

  const parsedSpreadsheetId = useMemo(
    () => extractSpreadsheetId(sheetLinkInput),
    [sheetLinkInput]
  );

  const handleSelectCollection = (name: JsonCollectionName) => {
    setSelectedCollection(name);
    setJsonDraft(JSON.stringify(state[name], null, 2));
    setIsDirty(false);
    setTableSearch('');
    setFeedback(null);
    if (editorMode === 'all') {
      setEditorMode('table');
    }
  };

  const liveParseError = useMemo(() => {
    if (!jsonDraft.trim()) return 'JSON cannot be empty.';
    try {
      JSON.parse(jsonDraft);
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : 'Invalid JSON syntax';
    }
  }, [jsonDraft]);

  const showBanner = (kind: 'success' | 'error', text: string) => {
    setFeedback({ kind, text });
  };

  const handleSaveCollection = async () => {
    if (liveParseError) {
      showBanner('error', `Fix JSON syntax error first: ${liveParseError}`);
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const parsed = JSON.parse(jsonDraft);
      const res = await onUpdateCollection(selectedCollection, parsed);
      setSummary(res.summary);
      setIsDirty(false);
      showBanner('success', `Saved changes directly to data/json-db/${selectedCollection}.json`);
    } catch (err) {
      showBanner('error', err instanceof Error ? err.message : 'Failed to save JSON file.');
    } finally {
      setSaving(false);
    }
  };

  const handleFormatJson = () => {
    if (liveParseError) {
      showBanner('error', `Cannot format invalid JSON: ${liveParseError}`);
      return;
    }
    setJsonDraft(JSON.stringify(JSON.parse(jsonDraft), null, 2));
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(jsonDraft);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      showBanner('error', 'Could not copy to clipboard.');
    }
  };

  const handleDownloadCollection = () => {
    const blob = new Blob([`${jsonDraft}\n`], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${selectedCollection}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleDownloadFullJson = async () => {
    try {
      const slug = state.hotelId || 'dineqr';
      await downloadAuthenticatedFile(
        '/api/database/export',
        `${slug}-database-${new Date().toISOString().slice(0, 10)}.json`
      );
      showBanner('success', 'Downloaded isolated JSON snapshot for this hotel.');
    } catch (err) {
      showBanner('error', err instanceof Error ? err.message : 'Could not download JSON.');
    }
  };

  const handleDownloadExcel = async () => {
    try {
      const slug = state.hotelId || 'dineqr';
      await downloadAuthenticatedFile(
        '/api/database/export-excel',
        `${slug}-database-${new Date().toISOString().slice(0, 10)}.xlsx`
      );
      showBanner('success', 'Downloaded full hotel database as an Excel (.xlsx) workbook.');
    } catch (err) {
      showBanner('error', err instanceof Error ? err.message : 'Could not download Excel file.');
    }
  };

  const handleExcelUploadChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      showBanner('error', 'Excel file is too large. Please keep files under 5 MB.');
      return;
    }

    setBusyExcel(true);
    setFeedback(null);
    try {
      const res = await onImportExcel(file);
      setSummary(res.summary);
      setIsDirty(false);
      showBanner(
        'success',
        `Restored full database from Excel file "${file.name}". An automatic pre-restore snapshot was saved.`
      );
    } catch (err) {
      showBanner(
        'error',
        err instanceof Error ? err.message : 'Could not restore the uploaded Excel sheet.'
      );
    } finally {
      setBusyExcel(false);
    }
  };

  const handleJsonImportChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      showBanner('error', 'JSON file is too large. Please keep backups under 2 MB.');
      return;
    }

    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const text = String(reader.result || '');
        const parsed = JSON.parse(text);
        const res = await onImportDatabase(parsed);
        setSummary(res.summary);
        setIsDirty(false);
        showBanner(
          'success',
          `Imported "${file.name}" into JSON database. A pre-import snapshot was saved automatically.`
        );
      } catch (err) {
        showBanner('error', err instanceof Error ? err.message : 'Invalid JSON backup file.');
      }
    };
    reader.onerror = () => {
      showBanner('error', 'Could not read the selected file.');
    };
    reader.readAsText(file);
  };

  const handleCreateSnapshot = async () => {
    setBusyBackup(true);
    setFeedback(null);
    try {
      const res = await onCreateBackup('manual');
      setSummary(res.summary);
      showBanner('success', 'Saved new JSON snapshot in data/json-db/backups/');
    } catch (err) {
      showBanner('error', err instanceof Error ? err.message : 'Could not create snapshot.');
    } finally {
      setBusyBackup(false);
    }
  };

  const handleRestoreSnapshot = async (fileName: string) => {
    setBusyBackup(true);
    setFeedback(null);
    try {
      const res = await onRestoreBackup(fileName);
      setSummary(res.summary);
      setConfirmRestoreFile(null);
      setIsDirty(false);
      showBanner('success', `Restored database from snapshot ${fileName}`);
    } catch (err) {
      showBanner('error', err instanceof Error ? err.message : 'Could not restore snapshot.');
    } finally {
      setBusyBackup(false);
    }
  };

  // --- Google Sheets Handlers ---
  const ensureGoogleSignedIn = async (): Promise<boolean> => {
    if (!sheetsSync.needsAuth && getGoogleAccessToken()) {
      return true;
    }
    try {
      const { user } = await sheetsSync.signIn();
      showBanner(
        'success',
        `Signed in as ${user.email || user.displayName || 'Google Account'}.`
      );
      return true;
    } catch (err) {
      showBanner(
        'error',
        err instanceof Error ? err.message : 'Google Sign-In was cancelled or failed.'
      );
      return false;
    }
  };

  const handleGoogleSignIn = async () => {
    setFeedback(null);
    await ensureGoogleSignedIn();
  };

  const handleGoogleSignOut = async () => {
    await sheetsSync.signOut();
    showBanner('success', 'Signed out of Google Sheets.');
  };

  const handlePasteSheetLink = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        showBanner('error', 'Clipboard is empty. Copy your Google Sheet link first.');
        return;
      }
      setSheetLinkInput(text.trim());
      const id = extractSpreadsheetId(text.trim());
      if (id) {
        const canonical = buildSpreadsheetUrl(id);
        await onUpdateSettings({ googleSheetUrl: canonical });
        showBanner('success', 'Pasted and linked your Google Sheet automatically!');
      } else {
        showBanner(
          'error',
          'Pasted text does not look like a Google Sheet link. Copy the URL from Google Sheets address bar.'
        );
      }
    } catch {
      showBanner(
        'error',
        'Browser blocked automatic clipboard read — tap inside the Google Sheet link box below and press Ctrl+V (or long-press Paste).'
      );
    }
  };

  const handleSaveSheetLink = async () => {
    const trimmed = sheetLinkInput.trim();
    if (!trimmed) {
      setSavingSheetLink(true);
      try {
        await onUpdateSettings({ googleSheetUrl: '' });
        sheetsSync.disableAutoSync();
        showBanner('success', 'Cleared saved Google Sheet link.');
      } finally {
        setSavingSheetLink(false);
      }
      return;
    }

    const id = extractSpreadsheetId(trimmed);
    if (!id) {
      showBanner(
        'error',
        'Please paste a valid Google Sheet link (like https://docs.google.com/spreadsheets/d/...) or Spreadsheet ID.'
      );
      return;
    }

    setSavingSheetLink(true);
    try {
      const canonical = buildSpreadsheetUrl(id);
      setSheetLinkInput(canonical);
      await onUpdateSettings({ googleSheetUrl: canonical });
      showBanner('success', 'Saved your Google Sheet link! Now click Save Data to Google Sheet or Enable Auto-Sync.');
    } catch (err) {
      showBanner('error', err instanceof Error ? err.message : 'Could not save Google Sheet link.');
    } finally {
      setSavingSheetLink(false);
    }
  };

  const handleCreateGoogleSheet = async () => {
    const signedIn = await ensureGoogleSignedIn();
    if (!signedIn) return;
    const token = getGoogleAccessToken();
    if (!token) return;

    setBusyGoogleSheets(true);
    setFeedback(null);
    try {
      const created = await createNewGoogleSheet(token, state.settings.name);
      setSheetLinkInput(created.spreadsheetUrl);
      await onUpdateSettings({ googleSheetUrl: created.spreadsheetUrl });
      const synced = await sheetsSync.enableAutoSync(created.spreadsheetId);
      showBanner(
        'success',
        `Created "${created.title}", saved ${synced.totalRows} rows across all tabs, and enabled live Auto-Sync!`
      );
    } catch (err) {
      showBanner('error', err instanceof Error ? err.message : 'Could not create Google Sheet.');
    } finally {
      setBusyGoogleSheets(false);
    }
  };

  const requestGoogleSheetAction = async (action: 'sync' | 'autosync' | 'restore') => {
    if (!parsedSpreadsheetId) {
      showBanner('error', 'Please paste a valid Google Sheet link first (or click Create New Sheet).');
      return;
    }
    const signedIn = await ensureGoogleSignedIn();
    if (!signedIn) return;
    setSheetConfirmAction(action);
  };

  const executeConfirmedGoogleSheetAction = async () => {
    const action = sheetConfirmAction;
    if (!action) return;
    const token = getGoogleAccessToken();
    if (!token) {
      setSheetConfirmAction(null);
      showBanner('error', 'Please sign in with Google first.');
      return;
    }
    const id = parsedSpreadsheetId;
    if (!id) {
      setSheetConfirmAction(null);
      showBanner('error', 'Please paste a valid Google Sheet link first.');
      return;
    }

    setBusyGoogleSheets(true);
    setFeedback(null);
    try {
      const canonical = buildSpreadsheetUrl(id);
      if (state.settings.googleSheetUrl !== canonical) {
        await onUpdateSettings({ googleSheetUrl: canonical });
      }

      if (action === 'sync') {
        const result = await sheetsSync.syncNow(id);
        showBanner(
          'success',
          `Saved ${result.totalRows} records to Google Sheet "${result.title}" (Overview + 9 tabs). Refresh your Google Sheet tab to view them!`
        );
      } else if (action === 'autosync') {
        const result = await sheetsSync.enableAutoSync(id);
        showBanner(
          'success',
          `Live Auto-Sync enabled! Saved ${result.totalRows} records to "${result.title}". New orders, bills, and edits will now save to Google Sheets automatically.`
        );
      } else {
        const restored = await restoreDatabaseFromGoogleSheet(token, id);
        const res = await onImportDatabase(restored.payload);
        setSummary(res.summary);
        setIsDirty(false);
        showBanner(
          'success',
          `Restored ${restored.sheetsRead} sheets from Google Sheet "${restored.title}" into your app!`
        );
      }
    } catch (err) {
      showBanner('error', err instanceof Error ? err.message : 'Google Sheets sync failed.');
    } finally {
      setBusyGoogleSheets(false);
      setSheetConfirmAction(null);
    }
  };

  // Structured rows for Table Preview mode
  const tablePreview = useMemo(() => {
    const current = state[selectedCollection];
    if (Array.isArray(current)) {
      const records = current as unknown as Record<string, unknown>[];
      const q = tableSearch.trim().toLowerCase();
      const filtered = q
        ? records.filter((row) => JSON.stringify(row).toLowerCase().includes(q))
        : records;
      const sample = filtered[0] || records[0];
      const columns = sample
        ? Object.keys(sample)
            .filter((k) => k !== 'image' && k !== 'heroImage')
            .slice(0, 6)
        : [];
      return { isArray: true, columns, rows: filtered };
    }
    const obj = current as unknown as Record<string, unknown>;
    const entries = Object.entries(obj).map(([key, value]) => ({
      field: key,
      value,
    }));
    const q = tableSearch.trim().toLowerCase();
    const filtered = q
      ? entries.filter(
          (row) =>
            row.field.toLowerCase().includes(q) ||
            String(row.value ?? '')
              .toLowerCase()
              .includes(q)
        )
      : entries;
    return { isArray: false, columns: ['field', 'value'], rows: filtered };
  }, [state, selectedCollection, tableSearch]);

  const collections = summary?.collections || [];
  const backups = summary?.backups || [];

  const totalRecordCount =
    summary?.totalRecords ??
    state.tables.length +
      state.menu.length +
      state.orders.length +
      state.bills.length +
      state.customers.length +
      state.staff.length +
      state.offers.length +
      state.messages.length +
      1;

  return (
    <div className={standaloneWindow ? 'min-h-screen bg-[#F6F7F9] text-slate-900' : ''}>
      {standaloneWindow && (
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-orange-600 text-white font-display font-extrabold text-xs flex items-center justify-center shrink-0">
              DB
            </div>
            <div className="min-w-0">
              <div className="font-display font-bold text-slate-900 text-sm sm:text-base truncate">
                {state.settings.name} · Full Database (/database)
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownloadExcel}
              className="h-9 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Download Excel
            </button>
            <button
              type="button"
              disabled={busyExcel}
              onClick={() => excelFileInputRef.current?.click()}
              className="h-9 px-3.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50"
            >
              <Upload className="w-3.5 h-3.5" />
              {busyExcel ? 'Restoring…' : 'Upload Excel'}
            </button>
            {onExitStandalone && (
              <button
                type="button"
                onClick={onExitStandalone}
                className="h-9 px-3.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to POS
              </button>
            )}
          </div>
        </header>
      )}

      <div className={standaloneWindow ? 'max-w-[1440px] mx-auto p-4 sm:p-6 lg:p-8 space-y-6' : 'space-y-6'}>
        {/* Hidden File Inputs for Excel (.xlsx) and JSON (.json) */}
        <input
          ref={excelFileInputRef}
          type="file"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          onChange={handleExcelUploadChange}
          className="hidden"
        />
        <input
          ref={jsonFileInputRef}
          type="file"
          accept=".json,application/json"
          onChange={handleJsonImportChange}
          className="hidden"
        />

        {/* Header Row */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              Database Backup, Excel &amp; Google Sheets
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Direct URL: <span className="font-mono-num text-slate-700">/database</span> · Download
              or upload Excel (.xlsx), sync to Google Sheets, or edit JSON files
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadExcel}
              className="h-10 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Download Excel (.xlsx)
            </button>
            <button
              type="button"
              disabled={busyExcel}
              onClick={() => excelFileInputRef.current?.click()}
              className="h-10 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50"
            >
              <Upload className="w-3.5 h-3.5" />
              {busyExcel ? 'Restoring Excel…' : 'Upload & Restore Excel'}
            </button>
            <button
              type="button"
              onClick={handleDownloadFullJson}
              className="h-10 px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <HardDriveDownload className="w-3.5 h-3.5" />
              Download JSON
            </button>
            <button
              type="button"
              onClick={() => jsonFileInputRef.current?.click()}
              className="h-10 px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <FileJson className="w-3.5 h-3.5" />
              Import JSON
            </button>
            <button
              type="button"
              disabled={busyBackup}
              onClick={handleCreateSnapshot}
              className="h-10 px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50"
            >
              <History className="w-3.5 h-3.5" />
              Snapshot
            </button>
          </div>
        </div>

        {/* Feedback Banner */}
        {feedback && (
          <div
            className={`rounded-xl px-4 py-3 text-xs font-medium flex items-center justify-between gap-3 border ${
              feedback.kind === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-700'
            }`}
          >
            <span>{feedback.text}</span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="text-xs font-semibold underline cursor-pointer shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Google Sheets Cloud Sync Card */}
        <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
                <h2 className="text-sm font-bold text-slate-900">
                  Google Sheets Live Backup &amp; Restore
                </h2>
              </div>
              <p className="text-xs text-slate-500">
                Paste your Google Sheet link below (or create a brand-new sheet) to store and restore
                all restaurant data directly in Google Sheets
              </p>
            </div>

            {sheetsSync.needsAuth ? (
              <button
                type="button"
                disabled={sheetsSync.signingIn}
                onClick={handleGoogleSignIn}
                className="h-10 px-4 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center gap-2.5 shadow-xs transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
              >
                <svg
                  version="1.1"
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 48 48"
                  className="w-4 h-4 block shrink-0"
                >
                  <path
                    fill="#EA4335"
                    d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                  />
                  <path
                    fill="#34A853"
                    d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                  />
                  <path fill="none" d="M0 0h48v48H0z" />
                </svg>
                <span>{sheetsSync.signingIn ? 'Signing in…' : 'Sign in with Google'}</span>
              </button>
            ) : (
              <div className="flex items-center gap-3 text-xs">
                <span className="text-slate-600">
                  Signed in as{' '}
                  <strong className="text-slate-900">
                    {sheetsSync.googleUser?.email ||
                      sheetsSync.googleUser?.displayName ||
                      'Google Account'}
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={handleGoogleSignOut}
                  className="h-8 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign out
                </button>
              </div>
            )}
          </div>

          {/* Paste Google Sheet Link Row */}
          <div className="space-y-3">
            <label
              htmlFor="google-sheet-url-input"
              className="block text-xs font-semibold text-slate-700"
            >
              Google Sheet Link or Spreadsheet ID
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                id="google-sheet-url-input"
                type="text"
                value={sheetLinkInput}
                onChange={(e) => setSheetLinkInput(e.target.value)}
                placeholder="Paste your Google Sheet link here (e.g. https://docs.google.com/spreadsheets/d/...)"
                className="flex-1 h-10 px-3.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-orange-500"
              />
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handlePasteSheetLink}
                  className="h-10 px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <ClipboardPaste className="w-3.5 h-3.5" />
                  Paste Link
                </button>
                <button
                  type="button"
                  disabled={savingSheetLink}
                  onClick={handleSaveSheetLink}
                  className="h-10 px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  {savingSheetLink ? 'Saving…' : 'Save Link'}
                </button>
                <button
                  type="button"
                  disabled={busyGoogleSheets || sheetsSync.syncing}
                  onClick={handleCreateGoogleSheet}
                  className="h-10 px-3.5 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-45"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Create New Sheet
                </button>
              </div>
            </div>

            {sheetsSync.lastError && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 flex items-center justify-between gap-2">
                <span>{sheetsSync.lastError}</span>
                <button
                  type="button"
                  onClick={sheetsSync.clearError}
                  className="font-semibold underline shrink-0 cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="text-xs text-slate-500 space-y-0.5">
                {parsedSpreadsheetId ? (
                  <div className="text-emerald-700 font-medium">
                    Linked Sheet ID: <span className="font-mono-num">{parsedSpreadsheetId}</span>
                    {sheetsSync.lastSyncedAt && (
                      <span className="text-slate-600 font-normal">
                        {' '}
                        · Last synced {formatTimestamp(sheetsSync.lastSyncedAt)} (
                        {sheetsSync.lastSyncedRows ?? totalRecordCount} rows)
                      </span>
                    )}
                  </div>
                ) : sheetLinkInput.trim() ? (
                  <div className="text-red-600 font-medium">
                    Link format not recognized yet — copy the full URL from Google Sheets.
                  </div>
                ) : (
                  <div>
                    Paste any Google Sheet link or click Create New Sheet to start syncing.
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {parsedSpreadsheetId && (
                  <a
                    href={buildSpreadsheetUrl(parsedSpreadsheetId)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-9 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Open Sheet
                  </a>
                )}

                {sheetsSync.autoSyncEnabled ? (
                  <button
                    type="button"
                    onClick={sheetsSync.disableAutoSync}
                    className="h-9 px-3.5 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${sheetsSync.syncing ? 'animate-spin' : ''}`}
                    />
                    Auto-Sync ON (Stop)
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busyGoogleSheets || sheetsSync.syncing || !parsedSpreadsheetId}
                    onClick={() => requestGoogleSheetAction('autosync')}
                    className="h-9 px-3.5 rounded-lg border border-emerald-600 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Enable Auto-Sync
                  </button>
                )}

                <button
                  type="button"
                  disabled={busyGoogleSheets || sheetsSync.syncing || !parsedSpreadsheetId}
                  onClick={() => requestGoogleSheetAction('sync')}
                  className="h-9 px-3.5 rounded-lg bg-orange-600 hover:bg-orange-700 disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <CloudUpload className="w-3.5 h-3.5" />
                  {busyGoogleSheets || sheetsSync.syncing
                    ? 'Saving…'
                    : 'Save Data to Google Sheet'}
                </button>
                <button
                  type="button"
                  disabled={busyGoogleSheets || sheetsSync.syncing || !parsedSpreadsheetId}
                  onClick={() => requestGoogleSheetAction('restore')}
                  className="h-9 px-3.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <CloudDownload className="w-3.5 h-3.5" />
                  Restore from Google Sheet
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Flat Single-Elevation KPI Strip */}
        <div className="bg-white border border-slate-200 rounded-2xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
          <div className="p-4">
            <div className="text-xs text-slate-500">Database Collections</div>
            <div className="font-mono-num text-xl font-bold text-slate-900 mt-1">
              {summary ? summary.totalFiles : 9}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">JSON files · Excel &amp; Sheet tabs</div>
          </div>
          <div className="p-4">
            <div className="text-xs text-slate-500">Total Stored Records</div>
            <div className="font-mono-num text-xl font-bold text-slate-900 mt-1">
              {totalRecordCount}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">Synced live via WebSocket</div>
          </div>
          <div className="p-4">
            <div className="text-xs text-slate-500">Database Size</div>
            <div className="font-mono-num text-xl font-bold text-slate-900 mt-1">
              {summary ? formatBytes(summary.totalSizeBytes) : '—'}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">Formatted UTF-8 JSON</div>
          </div>
          <div className="p-4">
            <div className="text-xs text-slate-500">Last Atomic Write</div>
            <div className="font-mono-num text-sm font-bold text-slate-900 mt-2">
              {summary ? formatTimestamp(summary.lastSavedAt) : 'Loading…'}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              {backups.length} snapshot{backups.length === 1 ? '' : 's'} available
            </div>
          </div>
        </div>

        {/* Main Split: Collection Files + Snapshots (Left) | Full Data / Table / JSON Editor (Right) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Collections & Snapshots */}
          <div className="lg:col-span-4 space-y-6">
            <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Database className="w-4 h-4 text-orange-600" />
                  Collections
                </div>
                <span className="text-xs text-slate-400 font-mono-num">data/json-db/</span>
              </div>

              <div className="divide-y divide-slate-100">
                {collections.map((col) => {
                  const active = editorMode !== 'all' && selectedCollection === col.name;
                  return (
                    <button
                      key={col.name}
                      type="button"
                      onClick={() => handleSelectCollection(col.name)}
                      className={`w-full px-4 py-3 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                        active
                          ? 'bg-orange-50/70 text-orange-950'
                          : 'hover:bg-slate-50 text-slate-800'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <FileJson
                            className={`w-4 h-4 shrink-0 ${
                              active ? 'text-orange-600' : 'text-slate-400'
                            }`}
                          />
                          <span className="font-mono-num text-xs font-bold truncate">
                            {col.fileName}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                          {COLLECTION_DESCRIPTIONS[col.name]}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-mono-num text-xs font-bold text-slate-900">
                          {col.recordCount}
                        </div>
                        <div className="font-mono-num text-[11px] text-slate-400">
                          {formatBytes(col.sizeBytes)}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Saved Snapshots Panel */}
            <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <History className="w-4 h-4 text-slate-600" />
                  Saved Snapshots
                </div>
                <span className="text-xs text-slate-400 font-mono-num">{backups.length}</span>
              </div>

              {backups.length === 0 ? (
                <div className="p-5 text-center space-y-2.5">
                  <p className="text-xs text-slate-500">
                    No snapshots saved yet. Snapshots are created automatically before any restore.
                  </p>
                  <button
                    type="button"
                    disabled={busyBackup}
                    onClick={handleCreateSnapshot}
                    className="h-9 px-3.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                  >
                    Create First Snapshot
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                  {backups.map((b) => {
                    const isConfirming = confirmRestoreFile === b.fileName;
                    return (
                      <div
                        key={b.fileName}
                        className="px-4 py-3 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="font-mono-num text-xs font-semibold text-slate-900 truncate">
                            {b.fileName}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono-num mt-0.5">
                            {formatTimestamp(b.createdAt)} · {formatBytes(b.sizeBytes)}
                          </div>
                        </div>
                        <div className="shrink-0 flex items-center gap-1.5">
                          {isConfirming ? (
                            <>
                              <button
                                type="button"
                                disabled={busyBackup}
                                onClick={() => handleRestoreSnapshot(b.fileName)}
                                className="h-7 px-2.5 rounded-md bg-orange-600 hover:bg-orange-700 text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmRestoreFile(null)}
                                className="h-7 px-2 rounded-md border border-slate-200 text-[11px] font-semibold text-slate-600 cursor-pointer"
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmRestoreFile(b.fileName)}
                              className="h-7 px-2.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 cursor-pointer"
                            >
                              Restore
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>

          {/* Right Column: All Data Window / Table Preview / Raw JSON Editor */}
          <section className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col">
            {/* Toolbar */}
            <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="font-mono-num text-sm font-bold text-slate-900">
                    {editorMode === 'all' ? 'Full Database (All 9 Collections)' : `${selectedCollection}.json`}
                  </h2>
                  {editorMode === 'json' && isDirty && (
                    <span className="text-xs font-semibold text-amber-700">· Unsaved edits</span>
                  )}
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  {editorMode === 'all'
                    ? 'Complete snapshot of your restaurant data across tables, menu, orders, bills, customers, staff, offers, messages, and settings'
                    : COLLECTION_DESCRIPTIONS[selectedCollection]}
                </p>
              </div>

              <div className="inline-flex p-1 bg-slate-100 rounded-xl gap-1">
                <button
                  type="button"
                  onClick={() => setEditorMode('all')}
                  className={`h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                    editorMode === 'all'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  All Data
                </button>
                <button
                  type="button"
                  onClick={() => setEditorMode('table')}
                  className={`h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                    editorMode === 'table'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Table2 className="w-3.5 h-3.5" />
                  Table View
                </button>
                <button
                  type="button"
                  onClick={() => setEditorMode('json')}
                  className={`h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                    editorMode === 'json'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Code2 className="w-3.5 h-3.5" />
                  JSON Editor
                </button>
              </div>
            </div>

            {editorMode === 'all' ? (
              <div className="p-4 bg-slate-950 overflow-auto max-h-[580px]">
                <pre className="text-xs font-mono-num text-slate-100 leading-relaxed whitespace-pre">
                  {JSON.stringify(state, null, 2)}
                </pre>
              </div>
            ) : editorMode === 'json' ? (
              <div className="flex flex-col flex-1">
                {/* Editor Action Strip */}
                <div className="px-5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleFormatJson}
                      className="h-8 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer whitespace-nowrap"
                    >
                      Format JSON
                    </button>
                    <button
                      type="button"
                      onClick={handleCopyJson}
                      className="h-8 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      {copied ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      {copied ? 'Copied' : 'Copy'}
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadCollection}
                      className="h-8 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download File
                    </button>
                    {isDirty && (
                      <button
                        type="button"
                        onClick={() => {
                          setJsonDraft(JSON.stringify(state[selectedCollection], null, 2));
                          setIsDirty(false);
                        }}
                        className="h-8 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-600 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Discard
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={saving || Boolean(liveParseError) || !isDirty}
                    onClick={handleSaveCollection}
                    className="h-8 px-3.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {saving ? 'Saving…' : 'Save JSON File'}
                  </button>
                </div>

                {/* Monospace JSON Textarea */}
                <div className="p-4 bg-slate-950">
                  <textarea
                    value={jsonDraft}
                    onChange={(e) => {
                      setJsonDraft(e.target.value);
                      setIsDirty(true);
                    }}
                    spellCheck={false}
                    aria-label={`Edit ${selectedCollection}.json`}
                    className="w-full h-[460px] bg-slate-950 text-slate-100 font-mono-num text-xs leading-relaxed resize-y focus:outline-none"
                  />
                </div>

                {/* Validation Footer */}
                <div className="px-5 py-2.5 border-t border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2 text-xs">
                  {liveParseError ? (
                    <span className="text-red-600 font-medium">Syntax error: {liveParseError}</span>
                  ) : (
                    <span className="text-emerald-700 font-medium">
                      Valid JSON · Ready to save to data/json-db/{selectedCollection}.json
                    </span>
                  )}
                  <span className="font-mono-num text-slate-400">
                    {jsonDraft.split('\n').length} lines · {formatBytes(new Blob([jsonDraft]).size)}
                  </span>
                </div>
              </div>
            ) : (
              /* Structured Table Preview Mode */
              <div className="flex flex-col">
                <div className="px-5 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
                  <div className="relative w-full sm:w-72">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={tableSearch}
                      onChange={(e) => setTableSearch(e.target.value)}
                      placeholder={`Filter ${selectedCollection}.json records…`}
                      className="w-full h-8 pl-8 pr-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-orange-500"
                    />
                  </div>
                  <span className="text-xs text-slate-500 font-mono-num">
                    Showing {tablePreview.rows.length} row
                    {tablePreview.rows.length === 1 ? '' : 's'}
                  </span>
                </div>

                {tablePreview.rows.length === 0 ? (
                  <div className="p-10 text-center text-xs text-slate-500">
                    No records match your filter in {selectedCollection}.json.
                  </div>
                ) : (
                  <div className="overflow-x-auto max-h-[500px] overflow-y-auto">
                    <table className="w-full text-xs">
                      <thead className="sticky top-0 bg-slate-50 border-b border-slate-200">
                        <tr className="text-slate-500">
                          {tablePreview.columns.map((col) => (
                            <th
                              key={col}
                              className="text-left py-2.5 px-4 font-semibold whitespace-nowrap"
                            >
                              {col}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {tablePreview.rows.map((row, idx) => (
                          <tr key={idx} className="hover:bg-slate-50/70">
                            {tablePreview.columns.map((col) => (
                              <td
                                key={col}
                                className="py-2.5 px-4 text-slate-800 font-mono-num whitespace-nowrap"
                              >
                                {formatCellValue((row as Record<string, unknown>)[col])}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Mandatory Explicit Confirmation Modal for Google Sheets Sync / Auto-Sync / Restore */}
      {sheetConfirmAction && parsedSpreadsheetId && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {sheetConfirmAction === 'sync'
                    ? 'Confirm Save to Google Sheet'
                    : sheetConfirmAction === 'autosync'
                      ? 'Confirm Live Auto-Sync to Google Sheet'
                      : 'Confirm Restore from Google Sheet'}
                </h3>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  {sheetConfirmAction === 'sync'
                    ? `This will update your Google Sheet (${parsedSpreadsheetId}) with ${totalRecordCount} current records across the Overview tab and 9 structured tabs.`
                    : sheetConfirmAction === 'autosync'
                      ? `This will immediately save all ${totalRecordCount} records to your Google Sheet (${parsedSpreadsheetId}) and automatically update it whenever you add orders, bills, or menu items while signed in.`
                      : `This will read your Google Sheet (${parsedSpreadsheetId}) and replace your current app database. An automatic local snapshot will be saved first.`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSheetConfirmAction(null)}
                aria-label="Close confirmation dialog"
                className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-1.5">
              <div className="text-xs font-semibold text-slate-700">
                Affected Google Sheet Tabs (Overview + 9):
              </div>
              <div className="text-xs text-slate-600 font-mono-num leading-relaxed">
                Sheet1/Overview · {DATABASE_SHEET_TABS.join(' · ')}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={busyGoogleSheets || sheetsSync.syncing}
                onClick={() => setSheetConfirmAction(null)}
                className="h-9 px-4 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyGoogleSheets || sheetsSync.syncing}
                onClick={executeConfirmedGoogleSheetAction}
                className="h-9 px-4 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {busyGoogleSheets || sheetsSync.syncing
                  ? 'Saving…'
                  : sheetConfirmAction === 'sync'
                    ? 'Confirm & Save Now'
                    : sheetConfirmAction === 'autosync'
                      ? 'Confirm & Turn On Auto-Sync'
                      : 'Confirm & Restore Data'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
