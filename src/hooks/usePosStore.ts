import { useCallback, useEffect, useRef, useState } from 'react';
import {
  apiRequest,
  downloadAuthenticatedFile,
  getActiveHotelHeader,
  getAuthToken,
} from '../services/apiClient';
import type {
  AppState,
  Bill,
  ClientOrderNotification,
  HotelSafetySummary,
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
  ToastKind,
} from '../types';
import { playOrderBell, playSettlementTick, registerAudioUnlock } from '../utils/sound';

export interface IncomingAlert {
  id: string;
  kind: 'order' | 'message';
  tableName: string;
  title: string;
  detail: string;
}

export interface PosStoreOptions {
  hotelId: string;
  isPublicMenu: boolean;
  enabled: boolean;
  onToast?: (kind: ToastKind, title: string, detail?: string) => void;
}

export function usePosStore(
  soundEnabled: boolean,
  enableOrderAlerts: boolean,
  options: PosStoreOptions
) {
  const { hotelId, isPublicMenu, enabled, onToast } = options;
  const [state, setState] = useState<AppState | null>(null);
  const [loading, setLoading] = useState(enabled);
  const [connected, setConnected] = useState(false);
  const [alerts, setAlerts] = useState<IncomingAlert[]>([]);
  const [clientNotifications, setClientNotifications] = useState<ClientOrderNotification[]>([]);
  const [subscriptionBlocked, setSubscriptionBlocked] = useState(false);
  const [subscriptionMessage, setSubscriptionMessage] = useState<string | null>(null);

  const soundRef = useRef(soundEnabled);
  const alertsEnabledRef = useRef(enableOrderAlerts);
  const onToastRef = useRef(onToast);
  const wasConnectedRef = useRef(false);

  useEffect(() => {
    soundRef.current = soundEnabled;
  }, [soundEnabled]);

  useEffect(() => {
    alertsEnabledRef.current = enableOrderAlerts;
  }, [enableOrderAlerts]);

  useEffect(() => {
    onToastRef.current = onToast;
  }, [onToast]);

  useEffect(() => {
    registerAudioUnlock();
  }, []);

  // Repeat bell ring every 4.5s while any table has an unacknowledged NEW order
  const hasNewOrderTable = Boolean(state?.tables.some((t) => t.status === 'new_order'));

  useEffect(() => {
    if (!enabled || !soundEnabled || !enableOrderAlerts || !hasNewOrderTable) return;
    const timer = setInterval(() => {
      playOrderBell();
    }, 4500);
    return () => clearInterval(timer);
  }, [enabled, soundEnabled, enableOrderAlerts, hasNewOrderTable]);

  const dismissAlert = useCallback((id: string) => {
    setAlerts((prev) => prev.filter((a) => a.id !== id));
  }, []);

  const dismissClientNotification = useCallback((id: string) => {
    setClientNotifications((prev) => prev.filter((n) => n.id !== id));
  }, []);

  const fetchState = useCallback(async () => {
    if (!enabled) {
      setState(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      if (isPublicMenu) {
        const res = await fetch(
          `/api/public/menu-state?hotel=${encodeURIComponent(hotelId || 'hotel-annpurna')}`
        );
        if (res.ok) {
          const data = (await res.json()) as {
            state: AppState;
            subscriptionBlocked: boolean;
            subscriptionMessage: string | null;
          };
          setState(data.state);
          setSubscriptionBlocked(Boolean(data.subscriptionBlocked));
          setSubscriptionMessage(data.subscriptionMessage || null);
        }
      } else {
        const data = await apiRequest<AppState>(
          `/api/state?hotelId=${encodeURIComponent(hotelId || 'hotel-annpurna')}`
        );
        setState(data);
        setSubscriptionBlocked(false);
        setSubscriptionMessage(null);
      }
    } catch (err) {
      onToastRef.current?.(
        'error',
        'Workspace sync failed',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setLoading(false);
    }
  }, [enabled, isPublicMenu, hotelId]);

  useEffect(() => {
    if (!enabled) {
      setState(null);
      setConnected(false);
      setLoading(false);
      wasConnectedRef.current = false;
      return;
    }

    fetchState();

    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let unmounted = false;

    const connect = () => {
      if (unmounted) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      ws = new WebSocket(
        `${protocol}//${window.location.host}/ws?hotel=${encodeURIComponent(
          hotelId || 'hotel-annpurna'
        )}`
      );

      ws.onopen = () => {
        if (unmounted) return;
        if (wasConnectedRef.current) {
          onToastRef.current?.('success', 'Live sync restored', 'Real-time POS connection is back online.');
        }
        wasConnectedRef.current = true;
        setConnected(true);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as ServerMessage;
          if (msg.hotelId && msg.hotelId !== hotelId) return;

          if (msg.type === 'state:sync') {
            if (!isPublicMenu) {
              setState(msg.state);
            } else {
              // Preserve public-safe filtering on guest views
              setState({
                ...msg.state,
                menu: msg.state.menu.filter((m) => !m.deleted),
                orders: msg.state.orders.filter((o) => !o.billed && o.status !== 'cancelled'),
                bills: [],
                staff: [],
                customers: [],
                messages: [],
              });
            }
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
            setAlerts((prev) =>
              [alertObj, ...prev.filter((a) => a.id !== alertObj.id)].slice(0, 4)
            );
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
            setAlerts((prev) =>
              [alertObj, ...prev.filter((a) => a.id !== alertObj.id)].slice(0, 4)
            );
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
          if (wasConnectedRef.current && !isPublicMenu) {
            onToastRef.current?.(
              'warning',
              'Offline / sync interrupted',
              'Attempting to reconnect to live POS server…'
            );
          }
          setConnected(false);
          reconnectTimer = setTimeout(connect, 2500);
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
  }, [enabled, isPublicMenu, hotelId, fetchState]);

  const apiCall = useCallback(
    async <T,>(url: string, requestOptions?: RequestInit): Promise<T> => {
      try {
        return await apiRequest<T>(url, requestOptions);
      } catch (err) {
        onToastRef.current?.(
          'error',
          'Action failed',
          err instanceof Error ? err.message : 'Server rejected request'
        );
        throw err;
      }
    },
    []
  );

  const startTable = useCallback(
    (tableId: string) => apiCall<TableEntity>(`/api/tables/${tableId}/start`, { method: 'POST' }),
    [apiCall]
  );

  const regeneratePin = useCallback(
    (tableId: string) =>
      apiCall<TableEntity>(`/api/tables/${tableId}/regenerate-pin`, { method: 'POST' }),
    [apiCall]
  );

  const acknowledgeTable = useCallback(
    (tableId: string) =>
      apiCall<TableEntity>(`/api/tables/${tableId}/acknowledge`, { method: 'POST' }),
    [apiCall]
  );

  const closeTable = useCallback(
    async (tableId: string) => {
      const res = await apiCall<TableEntity>(`/api/tables/${tableId}/close`, { method: 'POST' });
      onToastRef.current?.('info', `${res.name} session released`);
      return res;
    },
    [apiCall]
  );

  const transferTable = useCallback(
    async (sourceTableId: string, targetTableId: string) => {
      const res = await apiCall<{
        sourceTable: TableEntity;
        targetTable: TableEntity;
        movedOrders: number;
      }>(`/api/tables/${sourceTableId}/transfer`, {
        method: 'POST',
        body: JSON.stringify({ targetTableId }),
      });
      onToastRef.current?.(
        'success',
        `Moved to ${res.targetTable.name}`,
        `Transferred session & ${res.movedOrders} active order(s) from ${res.sourceTable.name}.`
      );
      return res.targetTable;
    },
    [apiCall]
  );

  const addTable = useCallback(
    async (payload: { name: string; zone: 'dining' | 'lounge'; capacity: number; baseCharge: number }) => {
      const res = await apiCall<TableEntity>('/api/tables', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      onToastRef.current?.('success', `Added ${res.name}`);
      return res;
    },
    [apiCall]
  );

  const notifyTableScanned = useCallback(
    (tableId: string) =>
      apiCall<TableMessage>(`/api/tables/${tableId}/scanned`, {
        method: 'POST',
        body: JSON.stringify({ hotelId }),
      }),
    [apiCall, hotelId]
  );

  const sendGuestMessage = useCallback(
    (payload: {
      tableId: string | null;
      senderName: string;
      text: string;
      type?: 'guest_message' | 'service_request';
    }) =>
      apiCall<TableMessage>('/api/messages', {
        method: 'POST',
        body: JSON.stringify({ ...payload, hotelId }),
      }),
    [apiCall, hotelId]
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
      customerLat?: number;
      customerLng?: number;
      items: { menuItemId: string; qty: number }[];
    }) =>
      apiCall<Order>('/api/orders', {
        method: 'POST',
        body: JSON.stringify({ ...payload, hotelId }),
      }),
    [apiCall, hotelId]
  );

  const updateOrderStatus = useCallback(
    async (orderId: string, status: OrderStatus, cancelReason?: string) => {
      const res = await apiCall<Order>(`/api/orders/${orderId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status, cancelReason }),
      });
      if (status === 'cancelled') {
        onToastRef.current?.('warning', `${res.orderNumber} cancelled`, cancelReason);
      }
      return res;
    },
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
      const bill = await apiCall<Bill>('/api/bills', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (soundRef.current) playSettlementTick();
      onToastRef.current?.(
        'success',
        `Bill ${bill.billNumber} settled`,
        `${bill.tableName} · ₹${bill.grandTotal} via ${bill.paymentMethod}`
      );
      return bill;
    },
    [apiCall]
  );

  const voidBill = useCallback(
    async (billId: string, reason: string) => {
      const bill = await apiCall<Bill>(`/api/bills/${billId}/void`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      });
      onToastRef.current?.('warning', `Bill ${bill.billNumber} voided`, reason);
      return bill;
    },
    [apiCall]
  );

  const addMenuItem = useCallback(
    async (payload: Omit<MenuItem, 'id' | 'inStock' | 'image'>) => {
      const item = await apiCall<MenuItem>('/api/menu', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      onToastRef.current?.('success', `Added "${item.name}" to menu`);
      return item;
    },
    [apiCall]
  );

  const updateMenuItem = useCallback(
    async (id: string, payload: Partial<MenuItem>) => {
      const item = await apiCall<MenuItem>(`/api/menu/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      onToastRef.current?.('success', `Updated "${item.name}"`);
      return item;
    },
    [apiCall]
  );

  const deleteMenuItem = useCallback(
    async (id: string) => {
      const res = await apiCall<{ deleted: boolean }>(`/api/menu/${id}`, { method: 'DELETE' });
      onToastRef.current?.('info', 'Menu item archived cleanly');
      return res;
    },
    [apiCall]
  );

  const addStaff = useCallback(
    async (payload: {
      name: string;
      role: StaffRole;
      phone: string;
      shift: string;
      salary: number;
      joinedAt?: string;
      notes?: string;
    }) => {
      const res = await apiCall('/api/staff', { method: 'POST', body: JSON.stringify(payload) });
      onToastRef.current?.('success', `Added staff member ${payload.name}`);
      return res;
    },
    [apiCall]
  );

  const updateStaff = useCallback(
    async (
      id: string,
      payload: {
        name?: string;
        role?: StaffRole;
        phone?: string;
        shift?: string;
        salary?: number;
        presentDays?: number;
        joinedAt?: string;
        notes?: string;
      }
    ) => {
      const res = await apiCall(`/api/staff/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      onToastRef.current?.('success', 'Staff details updated');
      return res;
    },
    [apiCall]
  );

  const deleteStaff = useCallback(
    async (id: string) => {
      const res = await apiCall<{ deleted: boolean }>(`/api/staff/${id}`, {
        method: 'DELETE',
      });
      onToastRef.current?.('info', 'Staff member removed');
      return res;
    },
    [apiCall]
  );

  const toggleAttendance = useCallback(
    (id: string) => apiCall(`/api/staff/${id}/toggle-attendance`, { method: 'POST' }),
    [apiCall]
  );

  const addOffer = useCallback(
    async (payload: Omit<Offer, 'id' | 'active'>) => {
      const res = await apiCall<Offer>('/api/offers', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      onToastRef.current?.('success', `Offer ${res.code} created`);
      return res;
    },
    [apiCall]
  );

  const toggleOffer = useCallback(
    (id: string) => apiCall<Offer>(`/api/offers/${id}/toggle`, { method: 'PATCH' }),
    [apiCall]
  );

  const updateSettings = useCallback(
    async (payload: Partial<RestaurantSettings>) => {
      const res = await apiCall<RestaurantSettings>('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      onToastRef.current?.('success', 'Settings saved');
      return res;
    },
    [apiCall]
  );

  const resetDemo = useCallback(
    async () => {
      const res = await apiCall<AppState>('/api/reset-demo', { method: 'POST' });
      onToastRef.current?.('info', 'Demo workspace restored to initial dataset');
      return res;
    },
    [apiCall]
  );

  const getSafetySummary = useCallback(
    () => apiCall<HotelSafetySummary>('/api/hotel/safety'),
    [apiCall]
  );

  const triggerHotelBackup = useCallback(
    () => apiCall<HotelSafetySummary>('/api/hotel/backup', { method: 'POST' }),
    [apiCall]
  );

  const downloadSalesCsv = useCallback(
    () =>
      downloadAuthenticatedFile(
        '/api/hotel/report-csv',
        `${hotelId || 'hotel'}-sales-report-${new Date().toISOString().slice(0, 10)}.csv`
      ),
    [hotelId]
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
    const headers: Record<string, string> = {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    };
    const token = getAuthToken();
    const scopedHotel = getActiveHotelHeader();
    if (token) headers.Authorization = `Bearer ${token}`;
    if (scopedHotel) headers['X-Hotel-Id'] = scopedHotel;

    const res = await fetch('/api/database/import-excel', {
      method: 'POST',
      headers,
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
    subscriptionBlocked,
    subscriptionMessage,
    alerts,
    dismissAlert,
    clientNotifications,
    dismissClientNotification,
    refreshState: fetchState,
    startTable,
    regeneratePin,
    acknowledgeTable,
    closeTable,
    transferTable,
    addTable,
    notifyTableScanned,
    sendGuestMessage,
    markMessagesRead,
    placeOrder,
    updateOrderStatus,
    settleBill,
    voidBill,
    addMenuItem,
    updateMenuItem,
    deleteMenuItem,
    addStaff,
    updateStaff,
    deleteStaff,
    toggleAttendance,
    addOffer,
    toggleOffer,
    updateSettings,
    resetDemo,
    getSafetySummary,
    triggerHotelBackup,
    downloadSalesCsv,
    getDatabaseSummary,
    updateJsonCollection,
    importJsonDatabase,
    importExcelDatabase,
    createJsonBackup,
    restoreJsonBackup,
  };
}
