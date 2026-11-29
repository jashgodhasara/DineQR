import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { JsonDatabase, isValidCollectionName } from './jsonDatabase.ts';
import type {
  AppState,
  Bill,
  ClientOrderNotification,
  CustomerRecord,
  MenuItem,
  Offer,
  Order,
  OrderItem,
  OrderStatus,
  PaymentMethod,
  RestaurantSettings,
  StaffMember,
  TableEntity,
  TableMessage,
} from './src/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const jsonDb = new JsonDatabase(__dirname);

function generatePin(): string {
  return String(Math.floor(100 + Math.random() * 900));
}

function makeInitialState(): AppState {
  const now = new Date();
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 3600 * 1000).toISOString();

  const tables: TableEntity[] = [
    ...Array.from({ length: 10 }, (_, idx) => {
      const num = idx + 1;
      const isTable1 = num === 1;
      const isTable4 = num === 4;
      return {
        id: `table-${num}`,
        number: num,
        name: `Table ${num}`,
        zone: 'dining' as const,
        capacity: num <= 4 ? 4 : num <= 8 ? 6 : 8,
        baseCharge: 0,
        status: isTable1 ? ('occupied' as const) : isTable4 ? ('occupied' as const) : ('available' as const),
        pin: isTable1 ? '936' : isTable4 ? '482' : null,
        sessionStartedAt: isTable1 ? hoursAgo(0.25) : isTable4 ? hoursAgo(0.6) : null,
        customerName: isTable4 ? 'Priya Sharma' : undefined,
        customerPhone: isTable4 ? '9820144510' : undefined,
      };
    }),
    {
      id: 'lounge-1',
      number: 11,
      name: 'Lounge Room',
      zone: 'lounge',
      capacity: 12,
      baseCharge: 1000,
      status: 'available',
      pin: null,
      sessionStartedAt: null,
    },
    {
      id: 'lounge-2',
      number: 12,
      name: 'Royal Boardroom',
      zone: 'lounge',
      capacity: 16,
      baseCharge: 1500,
      status: 'available',
      pin: null,
      sessionStartedAt: null,
    },
  ];

  const menu: MenuItem[] = [
    {
      id: 'item-roti',
      name: 'Tandoori Roti',
      category: 'Tandoor Se',
      price: 15,
      isVeg: true,
      isChefSpecial: false,
      inStock: true,
      description: 'Whole wheat flatbread roasted crisp in a charcoal clay tandoor.',
      image: '/src/assets/images/dish_tandoori_roti_1795886480986.jpg',
    },
    {
      id: 'item-butter-roti',
      name: 'Butter Roti',
      category: 'Tandoor Se',
      price: 20,
      isVeg: true,
      isChefSpecial: false,
      inStock: true,
      description: 'Char-kissed clay oven roti brushed generously with melted butter.',
      image: '/src/assets/images/dish_tandoori_roti_1795886480986.jpg',
    },
    {
      id: 'item-garlic-naan',
      name: 'Garlic Butter Naan',
      category: 'Tandoor Se',
      price: 55,
      isVeg: true,
      isChefSpecial: true,
      inStock: true,
      description: 'Leavened soft naan topped with roasted garlic slivers and fresh coriander.',
      image: '/src/assets/images/dish_tandoori_roti_1795886480986.jpg',
    },
    {
      id: 'item-paneer-tikka',
      name: 'Smoky Paneer Tikka',
      category: 'Tandoor Se',
      price: 240,
      isVeg: true,
      isChefSpecial: true,
      inStock: true,
      description: 'Cottage cheese cubes marinated in hung curd and Kashmiri chilli, served with mint chutney.',
      image: '/src/assets/images/dish_paneer_tikka_1795886484365.jpg',
    },
    {
      id: 'item-baby-corn',
      name: 'Crispy Baby Corn Chilli',
      category: 'Chinese Special',
      price: 180,
      isVeg: true,
      isChefSpecial: true,
      inStock: true,
      description: 'Golden-fried baby corn tossed in glossy chilli-garlic wok sauce with bell peppers.',
      image: '/src/assets/images/dish_baby_corn_chilli_1795886481471.jpg',
    },
    {
      id: 'item-chilli-mushroom',
      name: 'Crispy Chilli Mushroom',
      category: 'Chinese Special',
      price: 200,
      isVeg: true,
      isChefSpecial: false,
      inStock: true,
      description: 'Button mushrooms wok-tossed with dark soy, cracked pepper, and spring onions.',
      image: '/src/assets/images/dish_chilli_mushroom_1795886481476.jpg',
    },
    {
      id: 'item-hakka-noodles',
      name: 'Veg Hakka Noodles',
      category: 'Chinese Special',
      price: 160,
      isVeg: true,
      isChefSpecial: false,
      inStock: true,
      description: 'Wok-seared street-style noodles with julienned vegetables and toasted sesame.',
    },
    {
      id: 'item-paneer-butter-masala',
      name: 'Paneer Butter Masala',
      category: 'Main Course',
      price: 250,
      isVeg: true,
      isChefSpecial: true,
      inStock: true,
      description: 'Velvety tomato-cashew makhani gravy simmered with soft malai paneer and fenugreek.',
      image: '/src/assets/images/dish_paneer_tikka_1795886484365.jpg',
    },
    {
      id: 'item-dal-makhani',
      name: 'Slow-Simmered Dal Makhani',
      category: 'Main Course',
      price: 210,
      isVeg: true,
      isChefSpecial: false,
      inStock: true,
      description: 'Overnight slow-cooked black lentils finished with white butter and cream.',
    },
    {
      id: 'item-kadhai-chicken',
      name: 'Kadhai Chicken',
      category: 'Main Course',
      price: 290,
      isVeg: false,
      isChefSpecial: true,
      inStock: true,
      description: 'Succulent chicken cooked with freshly pounded coriander seeds and bell peppers.',
    },
    {
      id: 'item-veg-biryani',
      name: 'Royal Handi Dum Biryani',
      category: 'Biryani & Rice',
      price: 230,
      isVeg: true,
      isChefSpecial: true,
      inStock: true,
      description: 'Saffron-infused basmati rice slow-sealed in a clay handi, served with burhani raita.',
      image: '/src/assets/images/dish_royal_biryani_1795886484185.jpg',
    },
    {
      id: 'item-chicken-biryani',
      name: 'Hyderabadi Chicken Biryani',
      category: 'Biryani & Rice',
      price: 280,
      isVeg: false,
      isChefSpecial: true,
      inStock: true,
      description: 'Aromatic long-grain rice layered with spiced chicken, caramelized onions, and mint.',
      image: '/src/assets/images/dish_royal_biryani_1795886484185.jpg',
    },
    {
      id: 'item-fresh-lime',
      name: 'Fresh Lime Soda',
      category: 'Beverages',
      price: 60,
      isVeg: true,
      isChefSpecial: false,
      inStock: true,
      description: 'Chilled sweet & salted sparkling lime cooler with black salt.',
    },
    {
      id: 'item-masala-chaas',
      name: 'Spiced Masala Chaas',
      category: 'Beverages',
      price: 55,
      isVeg: true,
      isChefSpecial: false,
      inStock: true,
      description: 'Churned buttermilk tempered with roasted cumin, mint, and ginger.',
    },
  ];

  const sampleActiveOrder: Order = {
    id: 'ord-1004',
    orderNumber: 'KOT-1004',
    tableId: 'table-4',
    tableName: 'Table 4',
    orderType: 'dine_in',
    customerName: 'Priya Sharma',
    customerPhone: '9820144510',
    cookingInstructions: 'Medium spicy, serve mint chutney on the side',
    items: [
      { menuItemId: 'item-paneer-tikka', name: 'Smoky Paneer Tikka', price: 240, qty: 1, isVeg: true },
      { menuItemId: 'item-garlic-naan', name: 'Garlic Butter Naan', price: 55, qty: 2, isVeg: true },
      { menuItemId: 'item-fresh-lime', name: 'Fresh Lime Soda', price: 60, qty: 2, isVeg: true },
    ],
    subtotal: 470,
    status: 'preparing',
    createdAt: hoursAgo(0.35),
    billed: false,
  };

  const bills: Bill[] = [
    {
      id: 'bill-501',
      billNumber: 'INV-2601',
      tableId: 'table-2',
      tableName: 'Table 2',
      orderType: 'dine_in',
      customerName: 'Rohan Verma',
      customerPhone: '9876541201',
      items: [
        { menuItemId: 'item-veg-biryani', name: 'Royal Handi Dum Biryani', price: 230, qty: 2, isVeg: true },
        { menuItemId: 'item-masala-chaas', name: 'Spiced Masala Chaas', price: 55, qty: 2, isVeg: true },
      ],
      subtotal: 570,
      discountType: 'amount',
      discountValue: 0,
      discountAmount: 0,
      extraChargeLabel: '',
      extraChargeAmount: 0,
      taxAmount: 29,
      grandTotal: 599,
      paymentMethod: 'UPI',
      includeUpiQr: true,
      settledAt: hoursAgo(4.2),
    },
    {
      id: 'bill-502',
      billNumber: 'INV-2602',
      tableId: 'table-5',
      tableName: 'Table 5',
      orderType: 'dine_in',
      customerName: 'Sneha Kulkarni',
      customerPhone: '9811223344',
      items: [
        { menuItemId: 'item-baby-corn', name: 'Crispy Baby Corn Chilli', price: 180, qty: 1, isVeg: true },
        { menuItemId: 'item-paneer-butter-masala', name: 'Paneer Butter Masala', price: 250, qty: 1, isVeg: true },
        { menuItemId: 'item-butter-roti', name: 'Butter Roti', price: 20, qty: 4, isVeg: true },
      ],
      subtotal: 510,
      discountType: 'percent',
      discountValue: 10,
      discountAmount: 51,
      extraChargeLabel: '',
      extraChargeAmount: 0,
      taxAmount: 23,
      grandTotal: 482,
      paymentMethod: 'UPI',
      includeUpiQr: true,
      settledAt: hoursAgo(2.8),
    },
    {
      id: 'bill-503',
      billNumber: 'INV-2603',
      tableId: null,
      tableName: 'Takeaway #12',
      orderType: 'takeaway',
      customerName: 'Vikram Singh',
      customerPhone: '9988776655',
      items: [
        { menuItemId: 'item-chicken-biryani', name: 'Hyderabadi Chicken Biryani', price: 280, qty: 2, isVeg: false },
        { menuItemId: 'item-chilli-mushroom', name: 'Crispy Chilli Mushroom', price: 200, qty: 1, isVeg: true },
      ],
      subtotal: 760,
      discountType: 'amount',
      discountValue: 0,
      discountAmount: 0,
      extraChargeLabel: 'Packaging',
      extraChargeAmount: 30,
      taxAmount: 38,
      grandTotal: 828,
      paymentMethod: 'Cash',
      includeUpiQr: false,
      settledAt: hoursAgo(1.5),
    },
    {
      id: 'bill-504',
      billNumber: 'INV-2604',
      tableId: 'table-7',
      tableName: 'Table 7',
      orderType: 'dine_in',
      customerName: 'Ananya Nair',
      customerPhone: '9765432109',
      items: [
        { menuItemId: 'item-kadhai-chicken', name: 'Kadhai Chicken', price: 290, qty: 1, isVeg: false },
        { menuItemId: 'item-dal-makhani', name: 'Slow-Simmered Dal Makhani', price: 210, qty: 1, isVeg: true },
        { menuItemId: 'item-garlic-naan', name: 'Garlic Butter Naan', price: 55, qty: 4, isVeg: true },
      ],
      subtotal: 720,
      discountType: 'amount',
      discountValue: 0,
      discountAmount: 0,
      extraChargeLabel: '',
      extraChargeAmount: 0,
      taxAmount: 36,
      grandTotal: 756,
      paymentMethod: 'Card',
      includeUpiQr: false,
      settledAt: hoursAgo(0.9),
    },
  ];

  const staff: StaffMember[] = [
    {
      id: 'st-1',
      name: 'Akash Barnwal',
      role: 'Owner',
      phone: '9835100290',
      shift: 'Full Day (10:00 - 23:00)',
      checkedIn: true,
      lastCheckIn: hoursAgo(5),
      salary: 0,
    },
    {
      id: 'st-2',
      name: 'Rajesh Kumar',
      role: 'Manager',
      phone: '9835104412',
      shift: 'Morning (10:00 - 19:00)',
      checkedIn: true,
      lastCheckIn: hoursAgo(4.5),
      salary: 28000,
    },
    {
      id: 'st-3',
      name: 'Chef Harpreet Gill',
      role: 'Chef',
      phone: '9708211904',
      shift: 'Full Day (11:00 - 22:30)',
      checkedIn: true,
      lastCheckIn: hoursAgo(4),
      salary: 35000,
    },
    {
      id: 'st-4',
      name: 'Deepak Mahato',
      role: 'Waiter',
      phone: '9122334455',
      shift: 'Evening (16:00 - 23:30)',
      checkedIn: true,
      lastCheckIn: hoursAgo(2),
      salary: 14500,
    },
    {
      id: 'st-5',
      name: 'Suman Devi',
      role: 'Cashier',
      phone: '9431188270',
      shift: 'Morning (10:00 - 18:00)',
      checkedIn: false,
      lastCheckIn: hoursAgo(22),
      salary: 18000,
    },
  ];

  const offers: Offer[] = [
    {
      id: 'off-1',
      code: 'WELCOME10',
      title: '10% Off First Dine-In',
      description: 'Applies to orders above ₹400 on dine-in tables.',
      discountType: 'percent',
      value: 10,
      minOrder: 400,
      active: true,
    },
    {
      id: 'off-2',
      code: 'FEAST100',
      title: 'Flat ₹100 Off Family Table',
      description: 'Valid on orders above ₹900 across all categories.',
      discountType: 'amount',
      value: 100,
      minOrder: 900,
      active: true,
    },
    {
      id: 'off-3',
      code: 'LUNCH15',
      title: '15% Weekday Lunch Special',
      description: 'Valid between 12 PM and 3:30 PM on Tandoor & Biryani.',
      discountType: 'percent',
      value: 15,
      minOrder: 300,
      active: false,
    },
  ];

  const customers: CustomerRecord[] = [
    { id: 'cust-1', name: 'Rohan Verma', phone: '9876541201', visits: 5, totalSpent: 3420, lastVisit: hoursAgo(4.2) },
    { id: 'cust-2', name: 'Sneha Kulkarni', phone: '9811223344', visits: 3, totalSpent: 1690, lastVisit: hoursAgo(2.8) },
    { id: 'cust-3', name: 'Vikram Singh', phone: '9988776655', visits: 2, totalSpent: 1540, lastVisit: hoursAgo(1.5) },
    { id: 'cust-4', name: 'Ananya Nair', phone: '9765432109', visits: 4, totalSpent: 2890, lastVisit: hoursAgo(0.9) },
    { id: 'cust-5', name: 'Priya Sharma', phone: '9820144510', visits: 6, totalSpent: 4120, lastVisit: hoursAgo(0.35) },
  ];

  const messages: TableMessage[] = [
    {
      id: 'msg-seed-1',
      tableId: 'table-4',
      tableName: 'Table 4',
      type: 'order',
      senderName: 'Priya Sharma',
      text: 'Placed order KOT-1004: Smoky Paneer Tikka ×1, Garlic Butter Naan ×2, Fresh Lime Soda ×2 (₹470)',
      createdAt: hoursAgo(0.35),
      read: true,
    },
  ];

  return {
    settings: {
      name: 'Hotel Annpurna',
      tagline: 'Authentic Tandoor & Indo-Chinese Kitchen',
      address: 'Royal Garden Park, Jainamore, Bokaro',
      phone: '+91 98351 00290',
      whatsappNumber: '919835100290',
      qrMode: 'menu',
      publicAppUrl: '',
      gstin: '20AAACH7409R1Z4',
      gstRate: 0,
      upiId: 'hotelannpurna@okaxis',
      upiName: 'Hotel Annpurna',
      currencySymbol: '₹',
      heroImage: '/src/assets/images/hero_indian_feast_1795886480262.jpg',
    },
    tables,
    menu,
    orders: [sampleActiveOrder],
    bills,
    staff,
    offers,
    customers,
    messages,
  };
}

function saveStore(nextState: AppState): void {
  try {
    jsonDb.saveAll(nextState);
  } catch (err) {
    console.error('Failed to persist JSON database:', err);
  }
}

let state: AppState = jsonDb.load(makeInitialState);

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  const clients = new Set<WebSocket>();

  function broadcast(payload: unknown) {
    const serialized = JSON.stringify(payload);
    for (const ws of clients) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(serialized);
      }
    }
  }

  function syncAll() {
    saveStore(state);
    broadcast({ type: 'state:sync', state });
  }

  wss.on('connection', (ws) => {
    clients.add(ws);
    ws.send(JSON.stringify({ type: 'state:sync', state }));
    ws.on('close', () => {
      clients.delete(ws);
    });
  });

  // --- API ROUTES ---

  app.get('/api/state', (_req, res) => {
    res.json(state);
  });

  app.get('/api/app-url', (_req, res) => {
    res.json({ appUrl: (process.env.APP_URL || '').replace(/\/+$/, '') });
  });

  // Start / unlock a table session and generate a 3-digit security PIN
  app.post('/api/tables/:tableId/start', (req, res) => {
    const table = state.tables.find((t) => t.id === req.params.tableId);
    if (!table) return res.status(404).json({ error: 'Table not found' });

    const customPin = typeof req.body?.pin === 'string' && /^\d{3}$/.test(req.body.pin) ? req.body.pin : generatePin();
    table.status = 'occupied';
    table.pin = customPin;
    table.sessionStartedAt = new Date().toISOString();
    syncAll();
    return res.json(table);
  });

  // Regenerate PIN for an occupied table
  app.post('/api/tables/:tableId/regenerate-pin', (req, res) => {
    const table = state.tables.find((t) => t.id === req.params.tableId);
    if (!table) return res.status(404).json({ error: 'Table not found' });
    table.pin = generatePin();
    if (table.status === 'available') {
      table.status = 'occupied';
      table.sessionStartedAt = new Date().toISOString();
    }
    syncAll();
    return res.json(table);
  });

  // Acknowledge new order notification (changes blue NEW table back to occupied)
  app.post('/api/tables/:tableId/acknowledge', (req, res) => {
    const table = state.tables.find((t) => t.id === req.params.tableId);
    if (!table) return res.status(404).json({ error: 'Table not found' });
    if (table.status === 'new_order') {
      table.status = 'occupied';
    }
    syncAll();
    return res.json(table);
  });

  // Close / clear table session without billing (or cancel empty session)
  app.post('/api/tables/:tableId/close', (req, res) => {
    const table = state.tables.find((t) => t.id === req.params.tableId);
    if (!table) return res.status(404).json({ error: 'Table not found' });
    table.status = 'available';
    table.pin = null;
    table.sessionStartedAt = null;
    table.customerName = undefined;
    table.customerPhone = undefined;
    state.orders.forEach((o) => {
      if (o.tableId === table.id && !o.billed) {
        o.billed = true;
        if (o.status === 'new' || o.status === 'preparing') {
          o.status = 'cancelled';
        }
      }
    });
    syncAll();
    return res.json(table);
  });

  // Place order (from Customer QR Menu with Table PIN, or directly from POS/Takeaway)
  app.post('/api/orders', (req, res) => {
    const {
      tableId,
      orderType = 'dine_in',
      customerName = 'Guest',
      customerPhone = '',
      cookingInstructions = '',
      pin,
      bypassPin = false,
      items,
    } = req.body as {
      tableId?: string | null;
      orderType?: 'dine_in' | 'takeaway';
      customerName?: string;
      customerPhone?: string;
      cookingInstructions?: string;
      pin?: string;
      bypassPin?: boolean;
      items?: { menuItemId: string; qty: number }[];
    };

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'Please add at least one item to your order.' });
    }

    let resolvedTable: TableEntity | undefined;
    if (orderType === 'dine_in') {
      resolvedTable = state.tables.find((t) => t.id === tableId);
      if (!resolvedTable) {
        return res.status(404).json({ error: 'Selected table was not found.' });
      }
      if (!bypassPin) {
        if (!resolvedTable.pin || resolvedTable.status === 'available') {
          return res.status(403).json({
            error: 'This table session is not active yet. Please ask your waiter to unlock the table and share the 3-digit PIN.',
          });
        }
        if (String(pin ?? '').trim() !== resolvedTable.pin) {
          return res.status(403).json({
            error: 'Incorrect Table PIN. Please check the 3-digit security PIN with your waiter.',
          });
        }
      } else if (resolvedTable.status === 'available') {
        resolvedTable.status = 'occupied';
        resolvedTable.pin = generatePin();
        resolvedTable.sessionStartedAt = new Date().toISOString();
      }
    }

    const orderItems: OrderItem[] = [];
    for (const entry of items) {
      const menuItem = state.menu.find((m) => m.id === entry.menuItemId);
      const qty = Math.max(1, Math.min(50, Math.floor(Number(entry.qty) || 0)));
      if (menuItem && qty > 0) {
        orderItems.push({
          menuItemId: menuItem.id,
          name: menuItem.name,
          price: menuItem.price,
          qty,
          isVeg: menuItem.isVeg,
        });
      }
    }

    if (orderItems.length === 0) {
      return res.status(400).json({ error: 'No valid menu items selected.' });
    }

    const subtotal = orderItems.reduce((sum, item) => sum + item.price * item.qty, 0);
    const nextNum = 1005 + state.orders.length;
    const cleanName = String(customerName || 'Guest').trim().slice(0, 60) || 'Guest';
    const cleanPhone = String(customerPhone || '').trim().slice(0, 20);
    const cleanNotes = String(cookingInstructions || '').trim().slice(0, 200);

    const newOrder: Order = {
      id: `ord-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      orderNumber: `KOT-${nextNum}`,
      tableId: resolvedTable ? resolvedTable.id : null,
      tableName: resolvedTable ? resolvedTable.name : `Takeaway #${nextNum - 1000}`,
      orderType,
      customerName: cleanName,
      customerPhone: cleanPhone,
      cookingInstructions: cleanNotes,
      items: orderItems,
      subtotal,
      status: 'new',
      createdAt: new Date().toISOString(),
      billed: false,
    };

    state.orders.unshift(newOrder);

    if (resolvedTable) {
      resolvedTable.status = 'new_order';
      resolvedTable.customerName = cleanName;
      if (cleanPhone) resolvedTable.customerPhone = cleanPhone;
    }

    const orderSummary = orderItems.map((i) => `${i.name} ×${i.qty}`).join(', ');
    const orderMsg: TableMessage = {
      id: `msg-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      tableId: resolvedTable ? resolvedTable.id : null,
      tableName: newOrder.tableName,
      type: 'order',
      senderName: cleanName,
      text: `Placed ${newOrder.orderNumber}: ${orderSummary} (${state.settings.currencySymbol}${subtotal})${cleanNotes ? ` · Note: ${cleanNotes}` : ''}`,
      createdAt: newOrder.createdAt,
      read: false,
    };
    state.messages.unshift(orderMsg);
    state.messages = state.messages.slice(0, 100);

    saveStore(state);
    broadcast({ type: 'state:sync', state });
    broadcast({ type: 'order:new', order: newOrder, tableName: newOrder.tableName });
    broadcast({ type: 'message:new', message: orderMsg });

    return res.status(201).json(newOrder);
  });

  // Notify dashboard immediately when a guest scans a table QR code on their mobile
  app.post('/api/tables/:tableId/scanned', (req, res) => {
    const table = state.tables.find((t) => t.id === req.params.tableId);
    if (!table) return res.status(404).json({ error: 'Table not found' });

    const msg: TableMessage = {
      id: `msg-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      tableId: table.id,
      tableName: table.name,
      type: 'scan',
      senderName: 'Mobile QR Scan',
      text: `${table.name} QR code scanned on mobile — guest opened the digital menu.${table.pin ? ` Active PIN: ${table.pin}` : ' Tap table to unlock & share PIN.'}`,
      createdAt: new Date().toISOString(),
      read: false,
    };
    state.messages.unshift(msg);
    state.messages = state.messages.slice(0, 100);

    saveStore(state);
    broadcast({ type: 'state:sync', state });
    broadcast({ type: 'message:new', message: msg });
    return res.status(201).json(msg);
  });

  // Guest live message / service request from mobile QR page
  app.post('/api/messages', (req, res) => {
    const {
      tableId = null,
      senderName = 'Table Guest',
      text = '',
      type = 'guest_message',
    } = req.body as {
      tableId?: string | null;
      senderName?: string;
      text?: string;
      type?: 'guest_message' | 'service_request';
    };

    const cleanText = String(text || '').trim().slice(0, 240);
    if (!cleanText) return res.status(400).json({ error: 'Message text is required' });

    const table = tableId ? state.tables.find((t) => t.id === tableId) : undefined;
    const msg: TableMessage = {
      id: `msg-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      tableId: table ? table.id : null,
      tableName: table ? table.name : 'Guest',
      type: type === 'service_request' ? 'service_request' : 'guest_message',
      senderName: String(senderName || table?.customerName || 'Guest').trim().slice(0, 50),
      text: cleanText,
      createdAt: new Date().toISOString(),
      read: false,
    };

    state.messages.unshift(msg);
    state.messages = state.messages.slice(0, 100);

    saveStore(state);
    broadcast({ type: 'state:sync', state });
    broadcast({ type: 'message:new', message: msg });
    return res.status(201).json(msg);
  });

  app.patch('/api/messages/mark-read', (_req, res) => {
    state.messages.forEach((m) => {
      m.read = true;
    });
    syncAll();
    return res.json({ ok: true });
  });

  // Update order status (new -> preparing -> ready -> served -> cancelled)
  app.patch('/api/orders/:orderId/status', (req, res) => {
    const order = state.orders.find((o) => o.id === req.params.orderId);
    if (!order) return res.status(404).json({ error: 'Order not found' });

    const validStatuses: OrderStatus[] = ['new', 'preparing', 'ready', 'served', 'cancelled'];
    const nextStatus = req.body?.status as OrderStatus;
    if (!validStatuses.includes(nextStatus)) {
      return res.status(400).json({ error: 'Invalid status' });
    }

    order.status = nextStatus;

    // If no remaining 'new' unbilled orders on that table, clear blue alert
    if (order.tableId) {
      const table = state.tables.find((t) => t.id === order.tableId);
      if (table && table.status === 'new_order') {
        const stillHasNew = state.orders.some(
          (o) => o.tableId === table.id && !o.billed && o.status === 'new'
        );
        if (!stillHasNew) {
          table.status = 'occupied';
        }
      }
    }

    const statusCopy: Record<OrderStatus, { title: string; message: string }> = {
      new: {
        title: 'Order Received',
        message: `Your order ${order.orderNumber} has been received by ${state.settings.name}.`,
      },
      preparing: {
        title: 'Order Accepted & Cooking',
        message: `Kitchen started preparing your order ${order.orderNumber} for ${order.tableName}.`,
      },
      ready: {
        title: 'Order Ready',
        message: `Your order ${order.orderNumber} is freshly plated and coming to ${order.tableName}!`,
      },
      served: {
        title: 'Order Completed',
        message: `Your order ${order.orderNumber} is marked completed and served. Enjoy your meal at ${state.settings.name}!`,
      },
      cancelled: {
        title: 'Order Cancelled',
        message: `Your order ${order.orderNumber} was cancelled by staff. Please check with your waiter if needed.`,
      },
    };

    const notification: ClientOrderNotification = {
      id: `notif-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      tableId: order.tableId,
      tableName: order.tableName,
      orderNumber: order.orderNumber,
      status: nextStatus,
      title: statusCopy[nextStatus].title,
      message: statusCopy[nextStatus].message,
      createdAt: new Date().toISOString(),
    };

    saveStore(state);
    broadcast({ type: 'state:sync', state });
    broadcast({ type: 'order:status', notification });
    return res.json(order);
  });

  // Settle Bill & Close Session (Dine-In table or Takeaway order)
  app.post('/api/bills', (req, res) => {
    const {
      tableId = null,
      orderIds,
      paymentMethod = 'UPI',
      discountType = 'amount',
      discountValue = 0,
      extraChargeLabel = '',
      extraChargeAmount = 0,
      includeUpiQr = true,
      applyGst = false,
      customerName,
      customerPhone,
    } = req.body as {
      tableId?: string | null;
      orderIds?: string[];
      paymentMethod?: PaymentMethod;
      discountType?: 'amount' | 'percent';
      discountValue?: number;
      extraChargeLabel?: string;
      extraChargeAmount?: number;
      includeUpiQr?: boolean;
      applyGst?: boolean;
      customerName?: string;
      customerPhone?: string;
    };

    const table = tableId ? state.tables.find((t) => t.id === tableId) : undefined;
    const matchingOrders = state.orders.filter((o) => {
      if (o.billed || o.status === 'cancelled') return false;
      if (Array.isArray(orderIds) && orderIds.length > 0) {
        return orderIds.includes(o.id);
      }
      return table ? o.tableId === table.id : false;
    });

    if (matchingOrders.length === 0 && !(table && table.baseCharge > 0)) {
      return res.status(400).json({ error: 'No active unbilled items found to generate a bill.' });
    }

    // Aggregate identical items across orders
    const itemMap = new Map<string, OrderItem>();
    for (const ord of matchingOrders) {
      for (const item of ord.items) {
        const existing = itemMap.get(item.menuItemId);
        if (existing) {
          existing.qty += item.qty;
        } else {
          itemMap.set(item.menuItemId, { ...item });
        }
      }
    }

    if (table && table.baseCharge > 0) {
      itemMap.set(`room-${table.id}`, {
        menuItemId: `room-${table.id}`,
        name: `${table.name} Reservation`,
        price: table.baseCharge,
        qty: 1,
        isVeg: true,
      });
    }

    const items = Array.from(itemMap.values());
    const subtotal = items.reduce((sum, i) => sum + i.price * i.qty, 0);

    const safeDiscountVal = Math.max(0, Number(discountValue) || 0);
    const discountAmount =
      discountType === 'percent'
        ? Math.min(subtotal, Math.round((subtotal * Math.min(100, safeDiscountVal)) / 100))
        : Math.min(subtotal, Math.round(safeDiscountVal));

    const safeExtra = Math.max(0, Math.round(Number(extraChargeAmount) || 0));
    const taxable = Math.max(0, subtotal - discountAmount + safeExtra);
    const gstPct = applyGst ? Math.max(0, state.settings.gstRate || 5) : 0;
    const taxAmount = Math.round((taxable * gstPct) / 100);
    const grandTotal = taxable + taxAmount;

    const resolvedName =
      customerName ||
      table?.customerName ||
      matchingOrders[0]?.customerName ||
      'Walk-in Guest';
    const resolvedPhone =
      customerPhone ||
      table?.customerPhone ||
      matchingOrders[0]?.customerPhone ||
      '';

    const bill: Bill = {
      id: `bill-${Date.now()}`,
      billNumber: `INV-${2605 + state.bills.length}`,
      tableId: table ? table.id : null,
      tableName: table ? table.name : matchingOrders[0]?.tableName || 'Takeaway',
      orderType: table ? 'dine_in' : 'takeaway',
      customerName: resolvedName,
      customerPhone: resolvedPhone,
      items,
      subtotal,
      discountType,
      discountValue: safeDiscountVal,
      discountAmount,
      extraChargeLabel: String(extraChargeLabel || '').trim(),
      extraChargeAmount: safeExtra,
      taxAmount,
      grandTotal,
      paymentMethod,
      includeUpiQr: Boolean(includeUpiQr),
      settledAt: new Date().toISOString(),
    };

    state.bills.unshift(bill);

    // Mark orders billed & served
    for (const ord of matchingOrders) {
      ord.billed = true;
      if (ord.status !== 'cancelled') {
        ord.status = 'served';
      }
    }

    // Clear table session
    if (table) {
      table.status = 'available';
      table.pin = null;
      table.sessionStartedAt = null;
      table.customerName = undefined;
      table.customerPhone = undefined;
    }

    // Update or create customer CRM record
    if (resolvedName && resolvedName !== 'Walk-in Guest' && resolvedName !== 'Guest') {
      const existingCust = state.customers.find(
        (c) =>
          (resolvedPhone && c.phone === resolvedPhone) ||
          c.name.toLowerCase() === resolvedName.toLowerCase()
      );
      if (existingCust) {
        existingCust.visits += 1;
        existingCust.totalSpent += grandTotal;
        existingCust.lastVisit = bill.settledAt;
        if (resolvedPhone && !existingCust.phone) existingCust.phone = resolvedPhone;
      } else {
        state.customers.unshift({
          id: `cust-${Date.now()}`,
          name: resolvedName,
          phone: resolvedPhone || 'Not provided',
          visits: 1,
          totalSpent: grandTotal,
          lastVisit: bill.settledAt,
        });
      }
    }

    const billNotification: ClientOrderNotification = {
      id: `notif-bill-${Date.now()}`,
      tableId: bill.tableId,
      tableName: bill.tableName,
      orderNumber: bill.billNumber,
      status: 'billed',
      title: 'Order & Bill Completed',
      message: `Thank you for dining at ${state.settings.name}! Your bill ${bill.billNumber} (${state.settings.currencySymbol}${bill.grandTotal}) is completed.`,
      createdAt: bill.settledAt,
    };

    saveStore(state);
    broadcast({ type: 'state:sync', state });
    broadcast({ type: 'order:status', notification: billNotification });
    return res.status(201).json(bill);
  });

  // Menu CRUD
  app.post('/api/menu', (req, res) => {
    const { name, category, price, isVeg = true, isChefSpecial = false, description = '' } = req.body;
    if (!name || !category || Number(price) <= 0) {
      return res.status(400).json({ error: 'Name, category, and valid price are required.' });
    }
    const item: MenuItem = {
      id: `item-${Date.now()}`,
      name: String(name).trim().slice(0, 80),
      category: String(category).trim().slice(0, 40),
      price: Math.round(Number(price)),
      isVeg: Boolean(isVeg),
      isChefSpecial: Boolean(isChefSpecial),
      inStock: true,
      description: String(description).trim().slice(0, 180),
    };
    state.menu.push(item);
    syncAll();
    return res.status(201).json(item);
  });

  app.patch('/api/menu/:id', (req, res) => {
    const item = state.menu.find((m) => m.id === req.params.id);
    if (!item) return res.status(404).json({ error: 'Menu item not found' });
    if (typeof req.body.name === 'string') item.name = req.body.name.trim().slice(0, 80);
    if (typeof req.body.category === 'string') item.category = req.body.category.trim().slice(0, 40);
    if (typeof req.body.price === 'number' && req.body.price > 0) item.price = Math.round(req.body.price);
    if (typeof req.body.isVeg === 'boolean') item.isVeg = req.body.isVeg;
    if (typeof req.body.isChefSpecial === 'boolean') item.isChefSpecial = req.body.isChefSpecial;
    if (typeof req.body.inStock === 'boolean') item.inStock = req.body.inStock;
    if (typeof req.body.description === 'string') item.description = req.body.description.trim().slice(0, 180);
    syncAll();
    return res.json(item);
  });

  app.delete('/api/menu/:id', (req, res) => {
    const prevLen = state.menu.length;
    state.menu = state.menu.filter((m) => m.id !== req.params.id);
    if (state.menu.length === prevLen) return res.status(404).json({ error: 'Menu item not found' });
    syncAll();
    return res.json({ deleted: true });
  });

  // Staff & Attendance
  app.post('/api/staff', (req, res) => {
    const { name, role = 'Waiter', phone = '', shift = 'Full Day', salary = 15000 } = req.body;
    if (!name) return res.status(400).json({ error: 'Staff name is required' });
    const member: StaffMember = {
      id: `st-${Date.now()}`,
      name: String(name).trim().slice(0, 60),
      role,
      phone: String(phone).trim().slice(0, 20),
      shift: String(shift).trim().slice(0, 40),
      checkedIn: false,
      lastCheckIn: null,
      salary: Math.max(0, Math.round(Number(salary) || 0)),
    };
    state.staff.push(member);
    syncAll();
    return res.status(201).json(member);
  });

  app.post('/api/staff/:id/toggle-attendance', (req, res) => {
    const member = state.staff.find((s) => s.id === req.params.id);
    if (!member) return res.status(404).json({ error: 'Staff member not found' });
    member.checkedIn = !member.checkedIn;
    if (member.checkedIn) {
      member.lastCheckIn = new Date().toISOString();
    }
    syncAll();
    return res.json(member);
  });

  // Offers
  app.post('/api/offers', (req, res) => {
    const { code, title, description = '', discountType = 'percent', value = 10, minOrder = 200 } = req.body;
    if (!code || !title) return res.status(400).json({ error: 'Offer code and title are required' });
    const offer: Offer = {
      id: `off-${Date.now()}`,
      code: String(code).trim().toUpperCase().slice(0, 20),
      title: String(title).trim().slice(0, 80),
      description: String(description).trim().slice(0, 160),
      discountType,
      value: Math.max(1, Number(value) || 10),
      minOrder: Math.max(0, Number(minOrder) || 0),
      active: true,
    };
    state.offers.unshift(offer);
    syncAll();
    return res.status(201).json(offer);
  });

  app.patch('/api/offers/:id/toggle', (req, res) => {
    const offer = state.offers.find((o) => o.id === req.params.id);
    if (!offer) return res.status(404).json({ error: 'Offer not found' });
    offer.active = !offer.active;
    syncAll();
    return res.json(offer);
  });

  // Restaurant Settings
  app.patch('/api/settings', (req, res) => {
    const allowed: (keyof RestaurantSettings)[] = [
      'name',
      'tagline',
      'address',
      'phone',
      'whatsappNumber',
      'qrMode',
      'publicAppUrl',
      'gstin',
      'gstRate',
      'upiId',
      'upiName',
      'currencySymbol',
      'googleSheetUrl',
    ];
    for (const key of allowed) {
      if (req.body[key] !== undefined) {
        if (key === 'gstRate') {
          state.settings.gstRate = Math.max(0, Math.min(28, Number(req.body[key]) || 0));
        } else if (key === 'qrMode') {
          const val = req.body[key];
          if (val === 'whatsapp' || val === 'sms' || val === 'menu') {
            state.settings.qrMode = val;
          }
        } else if (key === 'whatsappNumber') {
          state.settings.whatsappNumber = String(req.body[key]).replace(/[^\d+]/g, '').slice(0, 20);
        } else if (key === 'publicAppUrl') {
          state.settings.publicAppUrl = String(req.body[key]).trim().replace(/\/+$/, '').slice(0, 240);
        } else if (key === 'googleSheetUrl') {
          const rawUrl = String(req.body[key] || '').trim().slice(0, 300);
          if (!rawUrl) {
            state.settings.googleSheetUrl = '';
          } else {
            try {
              const parsed = new URL(rawUrl);
              if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
                state.settings.googleSheetUrl = rawUrl;
              }
            } catch {
              // Ignore malformed URLs
            }
          }
        } else {
          (state.settings[key] as string) = String(req.body[key]).trim().slice(0, 140);
        }
      }
    }
    syncAll();
    return res.json(state.settings);
  });

  // Add a new Table
  app.post('/api/tables', (req, res) => {
    const { name, zone = 'dining', capacity = 4, baseCharge = 0 } = req.body;
    const nextNum = state.tables.reduce((max, t) => Math.max(max, t.number), 0) + 1;
    const table: TableEntity = {
      id: `${zone}-${Date.now()}`,
      number: nextNum,
      name: String(name || `Table ${nextNum}`).trim().slice(0, 40),
      zone: zone === 'lounge' ? 'lounge' : 'dining',
      capacity: Math.max(1, Math.min(30, Number(capacity) || 4)),
      baseCharge: Math.max(0, Math.round(Number(baseCharge) || 0)),
      status: 'available',
      pin: null,
      sessionStartedAt: null,
    };
    state.tables.push(table);
    syncAll();
    return res.status(201).json(table);
  });

  // Reset demo data
  app.post('/api/reset-demo', (_req, res) => {
    jsonDb.createBackup(state, 'pre-reset');
    state = makeInitialState();
    syncAll();
    return res.json(state);
  });

  // --- STRUCTURED JSON DATABASE ROUTES ---

  // Get JSON database file summary, collection stats, and snapshot backups
  app.get('/api/database', (_req, res) => {
    return res.json(jsonDb.getSummary(state));
  });

  // Export complete database as a downloadable .json file
  app.get('/api/database/export', (_req, res) => {
    const fileName = `dineqr-database-${new Date().toISOString().slice(0, 10)}.json`;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    return res.send(
      JSON.stringify(
        {
          _meta: {
            engine: 'DineQR JSON Database',
            version: '1.0',
            exportedAt: new Date().toISOString(),
          },
          ...state,
        },
        null,
        2
      )
    );
  });

  // Read a single JSON collection file
  app.get('/api/database/collections/:collection', (req, res) => {
    const { collection } = req.params;
    if (!isValidCollectionName(collection)) {
      return res.status(400).json({ error: 'Unknown JSON collection.' });
    }
    return res.json({
      collection,
      fileName: `${collection}.json`,
      data: state[collection],
    });
  });

  // Update a single JSON collection directly from the JSON Database editor
  app.put('/api/database/collections/:collection', (req, res) => {
    const { collection } = req.params;
    if (!isValidCollectionName(collection)) {
      return res.status(400).json({ error: 'Unknown JSON collection.' });
    }
    try {
      const payload = req.body && 'data' in req.body ? req.body.data : req.body;
      state = jsonDb.updateCollection(state, collection, payload);
      broadcast({ type: 'state:sync', state });
      return res.json({
        ok: true,
        collection,
        summary: jsonDb.getSummary(state),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Invalid JSON payload.';
      return res.status(400).json({ error: message });
    }
  });

  // Import a full JSON database backup file
  app.post('/api/database/import', (req, res) => {
    try {
      state = jsonDb.importDatabase(state, req.body);
      broadcast({ type: 'state:sync', state });
      return res.json({
        ok: true,
        summary: jsonDb.getSummary(state),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not import JSON database.';
      return res.status(400).json({ error: message });
    }
  });

  // Export full database as a multi-sheet Excel (.xlsx) workbook
  app.get('/api/database/export-excel', async (_req, res) => {
    try {
      const buffer = await jsonDb.buildExcelBuffer(state);
      const fileName = `dineqr-database-${new Date().toISOString().slice(0, 10)}.xlsx`;
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
      return res.send(buffer);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not generate Excel file.';
      return res.status(500).json({ error: message });
    }
  });

  // Upload & restore full database from an Excel (.xlsx) workbook
  app.post(
    '/api/database/import-excel',
    express.raw({
      type: [
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'application/octet-stream',
      ],
      limit: '5mb',
    }),
    async (req, res) => {
      try {
        if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
          return res.status(400).json({ error: 'Please upload a valid .xlsx Excel file.' });
        }
        state = await jsonDb.importExcelBuffer(state, req.body);
        broadcast({ type: 'state:sync', state });
        return res.json({
          ok: true,
          summary: jsonDb.getSummary(state),
        });
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Could not read the uploaded Excel file.';
        return res.status(400).json({ error: message });
      }
    }
  );

  // Create a timestamped JSON snapshot backup on the server
  app.post('/api/database/backups', (req, res) => {
    try {
      const label = typeof req.body?.label === 'string' ? req.body.label : 'manual';
      const backup = jsonDb.createBackup(state, label);
      return res.status(201).json({
        backup,
        summary: jsonDb.getSummary(state),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not create backup.';
      return res.status(400).json({ error: message });
    }
  });

  // Restore database from a saved JSON snapshot
  app.post('/api/database/backups/:fileName/restore', (req, res) => {
    try {
      state = jsonDb.restoreBackup(state, req.params.fileName);
      broadcast({ type: 'state:sync', state });
      return res.json({
        ok: true,
        summary: jsonDb.getSummary(state),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not restore backup.';
      return res.status(400).json({ error: message });
    }
  });

  // Vite middleware in dev, static dist in production
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`DineQR server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start DineQR server:', err);
  process.exit(1);
});
