import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AppState,
  Bill,
  ClientOrderNotification,
  JsonCollectionName,
  JsonDatabaseSummary,
  MenuItem,
  Offer,
  Order,
  OrderStatus,
  PaymentMethod,
  RestaurantSettings,
  ServerMessage,
  StaffRole,
  TableEntity,
  TableMessage,
} from '../types';
import { playOrderBell, playSettlementTick, registerAudioUnlock } from '../utils/sound';

export interface IncomingAlert {
  id: string;
  kind: 'order' | 'message';
  tableName: string;
  title: string;
  detail: string;
}

export function usePosStore(soundEnabled: boolean, enableOrderAlerts: boolean) {
  const [state, setState] = useState<AppState | null>(null);
  const [loading, setLoading] = useState(true);
  const [connected, setConnected] = useState(false);
  const [alerts, setAlerts] = useState<IncomingAlert[]>([]);
  const [clientNotifications, setClientNotifications] = useState<ClientOrderNotification[]>([]);
  const soundRef = useRef(soundEnabled);
  const alertsEnabledRef = useRef(enableOrderAlerts);

  useEffect(() => {
    soundRef.current = soundEnabled;
  }, [soundEnabled]);

  useEffect(() => {
    alertsEnabledRef.current = enableOrderAlerts;
  }, [enableOrderAlerts]);

  useEffect(() => {
    registerAudioUnlock();
  }, []);

  // Repeat bell ring every 4.5s while any table has an unacknowledged NEW order
  const hasNewOrderTable = Boolean(
    state?.tables.some((t) => t.status === 'new_order')
  );

  useEffect(() => {
    if (!soundEnabled || !enableOrderAlerts || !hasNewOrderTable) return;
    const timer = setInterval(() => {
      playOrderBell();
    }, 4500);
    return () => clearInterval(timer);
  }, [soundEnabled, enableOrderAlerts, hasNewOrderTable]);

  const dismissAlert = useCallback((id: string) => {
    setAlerts((prev) => prev.filter((a) => a.id !== id));
  }, []);

  const dismissClientNotification = useCallback((id: string) => {
    setClientNotifications((prev) => prev.filter((n) => n.id !== id));
  }, []);

  const fetchState = useCallback(async () => {
    try {
      const res = await fetch('/api/state');
      if (res.ok) {
        const data = (await res.json()) as AppState;
        setState(data);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchState();

    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let unmounted = false;

    const connect = () => {
      if (unmounted) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      ws = new WebSocket(`${protocol}//${window.location.host}/ws`);

      ws.onopen = () => {
        if (!unmounted) setConnected(true);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as ServerMessage;
          if (msg.type === 'state:sync') {
            setState(msg.state);
            setLoading(false);
          } else if (msg.type === 'order:new' && alertsEnabledRef.current) {
            if (soundRef.current) {
              playOrderBell();
            }
            const itemCount = msg.order.items.reduce((sum, i) => sum + i.qty, 0);
            const alertObj: IncomingAlert = {
              id: msg.order.id,
              kind: 'order',
              tableName: msg.tableName,
              title: `New Order on ${msg.tableName}`,
              detail: `${msg.order.customerName} · ${itemCount} items · ₹${msg.order.subtotal}`,
            };
            setAlerts((prev) => [alertObj, ...prev.filter((a) => a.id !== alertObj.id)].slice(0, 4));
          } else if (
            msg.type === 'message:new' &&
            msg.message.type !== 'order' &&
            alertsEnabledRef.current
          ) {
            if (soundRef.current) {
              playOrderBell();
            }
            const alertObj: IncomingAlert = {
              id: msg.message.id,
              kind: 'message',
              tableName: msg.message.tableName,
              title:
                msg.message.type === 'scan'
                  ? `QR Scanned on ${msg.message.tableName}`
                  : `Message from ${msg.message.tableName}`,
              detail: msg.message.text,
            };
            setAlerts((prev) => [alertObj, ...prev.filter((a) => a.id !== alertObj.id)].slice(0, 4));
          } else if (msg.type === 'order:status') {
            setClientNotifications((prev) =>
              [msg.notification, ...prev.filter((n) => n.id !== msg.notification.id)].slice(0, 10)
            );
            if (!alertsEnabledRef.current && soundRef.current) {
              if (msg.notification.status === 'served' || msg.notification.status === 'billed') {
                playSettlementTick();
              } else {
                playOrderBell();
              }
            }
          }
        } catch {
          // Ignore malformed frames
        }
      };

      ws.onclose = () => {
        if (!unmounted) {
          setConnected(false);
          reconnectTimer = setTimeout(connect, 2000);
        }
      };

      ws.onerror = () => {
        ws?.close();
      };
    };

    connect();

    return () => {
      unmounted = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [fetchState]);

  const apiCall = useCallback(async <T,>(url: string, options?: RequestInit): Promise<T> => {
    const res = await fetch(url, {
      headers: { 'Content-Type': 'application/json' },
      ...options,
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error || 'Request failed');
    }
    return data as T;
  }, []);

  const startTable = useCallback(
    (tableId: string) => apiCall<TableEntity>(`/api/tables/${tableId}/start`, { method: 'POST' }),
    [apiCall]
  );

  const regeneratePin = useCallback(
    (tableId: string) => apiCall<TableEntity>(`/api/tables/${tableId}/regenerate-pin`, { method: 'POST' }),
    [apiCall]
  );

  const acknowledgeTable = useCallback(
    (tableId: string) => apiCall<TableEntity>(`/api/tables/${tableId}/acknowledge`, { method: 'POST' }),
    [apiCall]
  );

  const closeTable = useCallback(
    (tableId: string) => apiCall<TableEntity>(`/api/tables/${tableId}/close`, { method: 'POST' }),
    [apiCall]
  );

  const addTable = useCallback(
    (payload: { name: string; zone: 'dining' | 'lounge'; capacity: number; baseCharge: number }) =>
      apiCall<TableEntity>('/api/tables', { method: 'POST', body: JSON.stringify(payload) }),
    [apiCall]
  );

  const notifyTableScanned = useCallback(
    (tableId: string) => apiCall<TableMessage>(`/api/tables/${tableId}/scanned`, { method: 'POST' }),
    [apiCall]
  );

  const sendGuestMessage = useCallback(
    (payload: {
      tableId: string | null;
      senderName: string;
      text: string;
      type?: 'guest_message' | 'service_request';
    }) => apiCall<TableMessage>('/api/messages', { method: 'POST', body: JSON.stringify(payload) }),
    [apiCall]
  );

  const markMessagesRead = useCallback(
    () => apiCall<{ ok: boolean }>('/api/messages/mark-read', { method: 'PATCH' }),
    [apiCall]
  );

  const placeOrder = useCallback(
    (payload: {
      tableId: string | null;
      orderType: 'dine_in' | 'takeaway';
      customerName: string;
      customerPhone: string;
      cookingInstructions: string;
      pin?: string;
      bypassPin?: boolean;
      items: { menuItemId: string; qty: number }[];
    }) => apiCall<Order>('/api/orders', { method: 'POST', body: JSON.stringify(payload) }),
    [apiCall]
  );

  const updateOrderStatus = useCallback(
    (orderId: string, status: OrderStatus) =>
      apiCall<Order>(`/api/orders/${orderId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }),
    [apiCall]
  );

  const settleBill = useCallback(
    async (payload: {
      tableId: string | null;
      orderIds?: string[];
      paymentMethod: PaymentMethod;
      discountType: 'amount' | 'percent';
      discountValue: number;
      extraChargeLabel: string;
      extraChargeAmount: number;
      includeUpiQr: boolean;
      applyGst: boolean;
      customerName?: string;
      customerPhone?: string;
    }) => {
      const bill = await apiCall<Bill>('/api/bills', { method: 'POST', body: JSON.stringify(payload) });
      if (soundRef.current) playSettlementTick();
      return bill;
    },
    [apiCall]
  );

  const addMenuItem = useCallback(
    (payload: Omit<MenuItem, 'id' | 'inStock' | 'image'>) =>
      apiCall<MenuItem>('/api/menu', { method: 'POST', body: JSON.stringify(payload) }),
    [apiCall]
  );

  const updateMenuItem = useCallback(
    (id: string, payload: Partial<MenuItem>) =>
      apiCall<MenuItem>(`/api/menu/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
    [apiCall]
  );

  const deleteMenuItem = useCallback(
    (id: string) => apiCall<{ deleted: boolean }>(`/api/menu/${id}`, { method: 'DELETE' }),
    [apiCall]
  );

  const addStaff = useCallback(
    (payload: { name: string; role: StaffRole; phone: string; shift: string; salary: number }) =>
      apiCall('/api/staff', { method: 'POST', body: JSON.stringify(payload) }),
    [apiCall]
  );

  const toggleAttendance = useCallback(
    (id: string) => apiCall(`/api/staff/${id}/toggle-attendance`, { method: 'POST' }),
    [apiCall]
  );

  const addOffer = useCallback(
    (payload: Omit<Offer, 'id' | 'active'>) =>
      apiCall<Offer>('/api/offers', { method: 'POST', body: JSON.stringify(payload) }),
    [apiCall]
  );

  const toggleOffer = useCallback(
    (id: string) => apiCall<Offer>(`/api/offers/${id}/toggle`, { method: 'PATCH' }),
    [apiCall]
  );

  const updateSettings = useCallback(
    (payload: Partial<RestaurantSettings>) =>
      apiCall<RestaurantSettings>('/api/settings', { method: 'PATCH', body: JSON.stringify(payload) }),
    [apiCall]
  );

  const resetDemo = useCallback(
    () => apiCall<AppState>('/api/reset-demo', { method: 'POST' }),
    [apiCall]
  );

  const getDatabaseSummary = useCallback(
    () => apiCall<JsonDatabaseSummary>('/api/database'),
    [apiCall]
  );

  const updateJsonCollection = useCallback(
    (collection: JsonCollectionName, data: unknown) =>
      apiCall<{ ok: boolean; summary: JsonDatabaseSummary }>(
        `/api/database/collections/${collection}`,
        { method: 'PUT', body: JSON.stringify({ data }) }
      ),
    [apiCall]
  );

  const importJsonDatabase = useCallback(
    (payload: unknown) =>
      apiCall<{ ok: boolean; summary: JsonDatabaseSummary }>('/api/database/import', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    [apiCall]
  );

  const createJsonBackup = useCallback(
    (label?: string) =>
      apiCall<{ summary: JsonDatabaseSummary }>('/api/database/backups', {
        method: 'POST',
        body: JSON.stringify({ label: label || 'manual' }),
      }),
    [apiCall]
  );

  const restoreJsonBackup = useCallback(
    (fileName: string) =>
      apiCall<{ ok: boolean; summary: JsonDatabaseSummary }>(
        `/api/database/backups/${encodeURIComponent(fileName)}/restore`,
        { method: 'POST' }
      ),
    [apiCall]
  );

  const importExcelDatabase = useCallback(async (file: File) => {
    const buffer = await file.arrayBuffer();
    const res = await fetch('/api/database/import-excel', {
      method: 'POST',
      headers: {
        'Content-Type':
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      },
      body: buffer,
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error || 'Could not restore Excel file.');
    }
    return data as { ok: boolean; summary: JsonDatabaseSummary };
  }, []);

  return {
    state,
    loading,
    connected,
    alerts,
    dismissAlert,
    clientNotifications,
    dismissClientNotification,
    startTable,
    regeneratePin,
    acknowledgeTable,
    closeTable,
    addTable,
    notifyTableScanned,
    sendGuestMessage,
    markMessagesRead,
    placeOrder,
    updateOrderStatus,
    settleBill,
    addMenuItem,
    updateMenuItem,
    deleteMenuItem,
    addStaff,
    toggleAttendance,
    addOffer,
    toggleOffer,
    updateSettings,
    resetDemo,
    getDatabaseSummary,
    updateJsonCollection,
    importJsonDatabase,
    importExcelDatabase,
    createJsonBackup,
    restoreJsonBackup,
  };
}
