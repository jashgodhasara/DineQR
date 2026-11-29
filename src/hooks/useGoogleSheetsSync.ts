import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import type { AppState } from '../types';
import {
  extractSpreadsheetId,
  getGoogleAccessToken,
  initGoogleAuth,
  signInWithGoogle,
  signOutGoogle,
  syncDatabaseToGoogleSheet,
} from '../utils/googleSheets';

export interface GoogleSheetsSyncController {
  googleUser: User | null;
  needsAuth: boolean;
  signingIn: boolean;
  autoSyncEnabled: boolean;
  syncing: boolean;
  lastSyncedAt: string | null;
  lastSyncedTitle: string | null;
  lastSyncedRows: number | null;
  lastError: string | null;
  signIn: () => Promise<{ user: User; accessToken: string }>;
  signOut: () => Promise<void>;
  syncNow: (spreadsheetId: string, stateSnapshot?: AppState) => Promise<{
    title: string;
    spreadsheetUrl: string;
    totalRows: number;
    syncedAt: string;
  }>;
  enableAutoSync: (spreadsheetId: string) => Promise<{
    title: string;
    spreadsheetUrl: string;
    totalRows: number;
    syncedAt: string;
  }>;
  disableAutoSync: () => void;
  clearError: () => void;
}

/**
 * App-level Google Sheets auth & live auto-sync controller.
 * Keeps Google Sign-In state and Auto-Sync active across all dashboard views
 * (Tables, Menu, Billing, Operations, and /database) while caching the OAuth token
 * strictly in memory.
 */
export function useGoogleSheetsSync(state: AppState | null): GoogleSheetsSyncController {
  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [signingIn, setSigningIn] = useState(false);
  const [autoSyncEnabled, setAutoSyncEnabled] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [lastSyncedTitle, setLastSyncedTitle] = useState<string | null>(null);
  const [lastSyncedRows, setLastSyncedRows] = useState<number | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);

  const stateRef = useRef<AppState | null>(state);
  const lastSyncedSignatureRef = useRef<string>('');
  const syncInFlightRef = useRef<boolean>(false);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    const unsub = initGoogleAuth(
      (user) => {
        setGoogleUser(user);
        setNeedsAuth(false);
      },
      () => {
        setGoogleUser(null);
        setNeedsAuth(true);
        setAutoSyncEnabled(false);
      }
    );
    return () => unsub();
  }, []);

  const signIn = useCallback(async () => {
    setSigningIn(true);
    setLastError(null);
    try {
      const res = await signInWithGoogle();
      setGoogleUser(res.user);
      setNeedsAuth(false);
      return res;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Sign-In failed.';
      setLastError(msg);
      throw err;
    } finally {
      setSigningIn(false);
    }
  }, []);

  const signOut = useCallback(async () => {
    await signOutGoogle();
    setGoogleUser(null);
    setNeedsAuth(true);
    setAutoSyncEnabled(false);
    setLastError(null);
  }, []);

  const syncNow = useCallback(async (spreadsheetId: string, stateSnapshot?: AppState) => {
    const targetState = stateSnapshot || stateRef.current;
    if (!targetState) {
      throw new Error('App data is still loading.');
    }
    const token = getGoogleAccessToken();
    if (!token) {
      setNeedsAuth(true);
      setAutoSyncEnabled(false);
      throw new Error('Please sign in with Google first.');
    }

    syncInFlightRef.current = true;
    setSyncing(true);
    setLastError(null);
    try {
      const result = await syncDatabaseToGoogleSheet(token, spreadsheetId, targetState);
      lastSyncedSignatureRef.current = JSON.stringify(targetState);
      setLastSyncedAt(result.syncedAt);
      setLastSyncedTitle(result.title);
      setLastSyncedRows(result.totalRows);
      return result;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Sheets sync failed.';
      if (!getGoogleAccessToken()) {
        setNeedsAuth(true);
        setAutoSyncEnabled(false);
      }
      setLastError(msg);
      throw err;
    } finally {
      syncInFlightRef.current = false;
      setSyncing(false);
    }
  }, []);

  const enableAutoSync = useCallback(
    async (spreadsheetId: string) => {
      const result = await syncNow(spreadsheetId);
      setAutoSyncEnabled(true);
      return result;
    },
    [syncNow]
  );

  const disableAutoSync = useCallback(() => {
    setAutoSyncEnabled(false);
  }, []);

  const clearError = useCallback(() => {
    setLastError(null);
  }, []);

  // Live debounced auto-sync whenever app state changes while Auto-Sync is explicitly enabled
  useEffect(() => {
    if (!autoSyncEnabled || !state) return;
    const spreadsheetId = extractSpreadsheetId(state.settings.googleSheetUrl || '');
    if (!spreadsheetId) return;
    if (!getGoogleAccessToken()) {
      setNeedsAuth(true);
      setAutoSyncEnabled(false);
      return;
    }

    const signature = JSON.stringify(state);
    if (signature === lastSyncedSignatureRef.current) return;

    const timer = setTimeout(() => {
      if (syncInFlightRef.current) return;
      syncNow(spreadsheetId, state).catch(() => {
        // Error captured in lastError state
      });
    }, 1500);

    return () => clearTimeout(timer);
  }, [autoSyncEnabled, state, syncNow]);

  return {
    googleUser,
    needsAuth,
    signingIn,
    autoSyncEnabled,
    syncing,
    lastSyncedAt,
    lastSyncedTitle,
    lastSyncedRows,
    lastError,
    signIn,
    signOut,
    syncNow,
    enableAutoSync,
    disableAutoSync,
    clearError,
  };
}
