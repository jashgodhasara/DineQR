import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { isValidCollectionName } from './jsonDatabase.ts';
import {
  PRIMARY_HOTEL_ID,
  SaasPlatformStore,
  buildDailyReportCsv,
  computeSubscriptionStatus,
} from './saasStore.ts';
import type {
  AppState,
  AuthUser,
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
  SubscriptionPlan,
  TableEntity,
  TableMessage,
  UserRole,
} from './src/types.ts';
import {
  calculateDistanceMeters,
  clampGeofenceRadius,
  DEFAULT_GEOFENCE_RADIUS_METERS,
  formatDistanceLabel,
  isValidLatitude,
  isValidLongitude,
} from './src/utils/geo.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function generatePin(): string {
  return String(Math.floor(100 + Math.random() * 900));
}

function makePrimaryInitialState(): AppState {
  const now = new Date();
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 3600 * 1000).toISOString();

  const tables: TableEntity[] = [
    ...Array.from({ length: 10 }, (_, idx) => {
      const num = idx + 1;
      const isTable1 = num === 1;
      const isTable4 = num === 4;
      return {
        id: `table-${num}`,
        hotelId: PRIMARY_HOTEL_ID,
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
      hotelId: PRIMARY_HOTEL_ID,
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
      hotelId: PRIMARY_HOTEL_ID,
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
      hotelId: PRIMARY_HOTEL_ID,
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
      hotelId: PRIMARY_HOTEL_ID,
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
      hotelId: PRIMARY_HOTEL_ID,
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
      hotelId: PRIMARY_HOTEL_ID,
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
      hotelId: PRIMARY_HOTEL_ID,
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
      hotelId: PRIMARY_HOTEL_ID,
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
      hotelId: PRIMARY_HOTEL_ID,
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
      hotelId: PRIMARY_HOTEL_ID,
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
      hotelId: PRIMARY_HOTEL_ID,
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
      hotelId: PRIMARY_HOTEL_ID,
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
      hotelId: PRIMARY_HOTEL_ID,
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
      hotelId: PRIMARY_HOTEL_ID,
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
      hotelId: PRIMARY_HOTEL_ID,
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
      hotelId: PRIMARY_HOTEL_ID,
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
    hotelId: PRIMARY_HOTEL_ID,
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
      hotelId: PRIMARY_HOTEL_ID,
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
      hotelId: PRIMARY_HOTEL_ID,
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
      hotelId: PRIMARY_HOTEL_ID,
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
      hotelId: PRIMARY_HOTEL_ID,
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

  const recentDays = (count: number) =>
    Array.from({ length: count }, (_, idx) =>
      new Date(now.getTime() - idx * 24 * 3600 * 1000).toISOString().slice(0, 10)
    );

  const staff: StaffMember[] = [
    {
      id: 'st-1',
      hotelId: PRIMARY_HOTEL_ID,
      name: 'Akash Barnwal',
      role: 'Owner',
      phone: '9835100290',
      shift: 'Full Day (10:00 - 23:00)',
      checkedIn: true,
      lastCheckIn: hoursAgo(5),
      salary: 0,
      presentDays: 8,
      attendanceDates: recentDays(8),
      joinedAt: '2026-01-10',
    },
    {
      id: 'st-2',
      hotelId: PRIMARY_HOTEL_ID,
      name: 'Rajesh Kumar',
      role: 'Manager',
      phone: '9835104412',
      shift: 'Morning (10:00 - 19:00)',
      checkedIn: true,
      lastCheckIn: hoursAgo(4.5),
      salary: 28000,
      presentDays: 8,
      attendanceDates: recentDays(8),
      joinedAt: '2026-02-01',
    },
    {
      id: 'st-3',
      hotelId: PRIMARY_HOTEL_ID,
      name: 'Chef Harpreet Gill',
      role: 'Chef',
      phone: '9708211904',
      shift: 'Full Day (11:00 - 22:30)',
      checkedIn: true,
      lastCheckIn: hoursAgo(4),
      salary: 35000,
      presentDays: 7,
      attendanceDates: recentDays(7),
      joinedAt: '2026-01-15',
    },
    {
      id: 'st-4',
      hotelId: PRIMARY_HOTEL_ID,
      name: 'Deepak Mahato',
      role: 'Waiter',
      phone: '9122334455',
      shift: 'Evening (16:00 - 23:30)',
      checkedIn: true,
      lastCheckIn: hoursAgo(2),
      salary: 14500,
      presentDays: 6,
      attendanceDates: recentDays(6),
      joinedAt: '2026-04-05',
    },
    {
      id: 'st-5',
      hotelId: PRIMARY_HOTEL_ID,
      name: 'Suman Devi',
      role: 'Cashier',
      phone: '9431188270',
      shift: 'Morning (10:00 - 18:00)',
      checkedIn: false,
      lastCheckIn: hoursAgo(22),
      salary: 18000,
      presentDays: 7,
      attendanceDates: recentDays(7).slice(1),
      joinedAt: '2026-03-12',
    },
  ];

  const offers: Offer[] = [
    {
      id: 'off-1',
      hotelId: PRIMARY_HOTEL_ID,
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
      hotelId: PRIMARY_HOTEL_ID,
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
      hotelId: PRIMARY_HOTEL_ID,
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
    { id: 'cust-1', hotelId: PRIMARY_HOTEL_ID, name: 'Rohan Verma', phone: '9876541201', visits: 5, totalSpent: 3420, lastVisit: hoursAgo(4.2) },
    { id: 'cust-2', hotelId: PRIMARY_HOTEL_ID, name: 'Sneha Kulkarni', phone: '9811223344', visits: 3, totalSpent: 1690, lastVisit: hoursAgo(2.8) },
    { id: 'cust-3', hotelId: PRIMARY_HOTEL_ID, name: 'Vikram Singh', phone: '9988776655', visits: 2, totalSpent: 1540, lastVisit: hoursAgo(1.5) },
    { id: 'cust-4', hotelId: PRIMARY_HOTEL_ID, name: 'Ananya Nair', phone: '9765432109', visits: 4, totalSpent: 2890, lastVisit: hoursAgo(0.9) },
    { id: 'cust-5', hotelId: PRIMARY_HOTEL_ID, name: 'Priya Sharma', phone: '9820144510', visits: 6, totalSpent: 4120, lastVisit: hoursAgo(0.35) },
  ];

  const messages: TableMessage[] = [
    {
      id: 'msg-seed-1',
      hotelId: PRIMARY_HOTEL_ID,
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
    hotelId: PRIMARY_HOTEL_ID,
    settings: {
      hotelId: PRIMARY_HOTEL_ID,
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
      geofenceEnabled: false,
      restaurantLat: null,
      restaurantLng: null,
      geofenceRadiusMeters: DEFAULT_GEOFENCE_RADIUS_METERS,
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

const saas = new SaasPlatformStore(__dirname, makePrimaryInitialState);

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  const clients = new Map<WebSocket, { hotelId: string }>();

  function broadcastToHotel(hotelId: string, payload: Record<string, unknown>) {
    const serialized = JSON.stringify({ ...payload, hotelId });
    for (const [ws, meta] of clients.entries()) {
      if (ws.readyState === WebSocket.OPEN && meta.hotelId === hotelId) {
        ws.send(serialized);
      }
    }
  }

  function syncHotel(hotelId: string, nextState: AppState) {
    const saved = saas.saveHotelState(hotelId, nextState);
    broadcastToHotel(hotelId, { type: 'state:sync', state: saved });
    return saved;
  }

  wss.on('connection', (ws, req) => {
    const reqUrl = new URL(req.url || '/ws', 'http://localhost');
    const requestedHotel = reqUrl.searchParams.get('hotel') || PRIMARY_HOTEL_ID;
    const hotelId = saas.getTenant(requestedHotel) ? requestedHotel : PRIMARY_HOTEL_ID;
    clients.set(ws, { hotelId });
    try {
      const currentState = saas.getHotelState(hotelId);
      ws.send(JSON.stringify({ type: 'state:sync', hotelId, state: currentState }));
    } catch {
      // Ignore transient lookup error
    }
    ws.on('close', () => {
      clients.delete(ws);
    });
  });

  // --- AUTH HELPERS ---
  const getAuthUser = (req: express.Request): AuthUser | null =>
    saas.verifyBearerToken(req.headers.authorization);

  const requireAuth = (req: express.Request, res: express.Response): AuthUser | null => {
    const user = getAuthUser(req);
    if (!user) {
      res.status(401).json({ error: 'Authentication required. Please sign in.' });
      return null;
    }
    return user;
  };

  const requireRole = (
    user: AuthUser,
    res: express.Response,
    allowed: UserRole[]
  ): boolean => {
    if (!allowed.includes(user.role)) {
      res.status(403).json({ error: 'You do not have permission for this action.' });
      return false;
    }
    return true;
  };

  const resolveScopedHotelId = (req: express.Request, user: AuthUser): string => {
    if (user.role === 'super_admin') {
      const candidate =
        (typeof req.query.hotelId === 'string' && req.query.hotelId) ||
        (typeof req.headers['x-hotel-id'] === 'string' && req.headers['x-hotel-id']) ||
        PRIMARY_HOTEL_ID;
      return saas.getTenant(candidate) ? candidate : PRIMARY_HOTEL_ID;
    }
    if (!user.hotelId || !saas.getTenant(user.hotelId)) {
      throw new Error('Assigned hotel workspace was not found.');
    }
    return user.hotelId;
  };

  // --- AUTH ROUTES ---
  app.post('/api/auth/login', (req, res) => {
    try {
      const { identifier = '', password = '', role = 'auto' } = req.body || {};
      const result = saas.loginWithPassword({
        identifier: String(identifier),
        password: String(password),
        role: role === 'super_admin' || role === 'hotel_manager' || role === 'staff' ? role : 'auto',
      });
      const hotel = result.user.hotelId ? saas.getTenantSummary(result.user.hotelId) : null;
      return res.json({ ...result, hotel });
    } catch (err) {
      return res.status(401).json({ error: err instanceof Error ? err.message : 'Login failed.' });
    }
  });

  app.post('/api/auth/register', (req, res) => {
    try {
      const { name = '', hotelName = '', city = '', phone = '', email = '', password = '' } =
        req.body || {};
      const result = saas.registerHotelOwner({
        name: String(name),
        hotelName: String(hotelName),
        city: String(city),
        phone: String(phone),
        email: String(email),
        password: String(password),
      });
      return res.status(201).json(result);
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'Registration failed.' });
    }
  });

  app.get('/api/auth/developer-status', (_req, res) => {
    return res.json(saas.getDeveloperStatus());
  });

  app.post('/api/auth/developer-claim', (req, res) => {
    try {
      const { email, password = '' } = req.body || {};
      const result = saas.claimDeveloperPassword({
        email: typeof email === 'string' ? email : undefined,
        password: String(password),
      });
      return res.json({ ...result, hotel: null });
    } catch (err) {
      return res.status(403).json({ error: err instanceof Error ? err.message : 'Could not set developer password.' });
    }
  });

  app.post('/api/auth/demo-login', (req, res) => {
    try {
      const role = req.body?.role as UserRole;
      const hotelId = typeof req.body?.hotelId === 'string' ? req.body.hotelId : undefined;
      if (role === 'super_admin') {
        return res
          .status(403)
          .json({ error: 'Developer Console requires email and password sign-in.' });
      }
      if (role !== 'hotel_manager' && role !== 'staff') {
        return res.status(400).json({ error: 'Invalid role selected.' });
      }
      const result = saas.demoLogin({ role, hotelId });
      const hotel = result.user.hotelId ? saas.getTenantSummary(result.user.hotelId) : null;
      return res.json({ ...result, hotel });
    } catch (err) {
      return res.status(403).json({ error: err instanceof Error ? err.message : 'Demo login failed.' });
    }
  });

  app.get('/api/auth/me', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const hotel = user.hotelId ? saas.getTenantSummary(user.hotelId) : null;
    return res.json({ user, hotel });
  });

  app.post('/api/auth/logout', (req, res) => {
    saas.revokeToken(req.headers.authorization);
    return res.json({ ok: true });
  });

  app.post('/api/auth/forgot-password', (req, res) => {
    try {
      const result = saas.requestPasswordReset(String(req.body?.identifier || ''));
      return res.json(result);
    } catch (err) {
      return res.status(404).json({ error: err instanceof Error ? err.message : 'Account not found.' });
    }
  });

  app.post('/api/auth/reset-password', (req, res) => {
    try {
      saas.completePasswordReset({
        identifier: String(req.body?.identifier || ''),
        code: String(req.body?.code || ''),
        newPassword: String(req.body?.newPassword || ''),
      });
      return res.json({ ok: true });
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'Reset failed.' });
    }
  });

  // --- PUBLIC GUEST QR ROUTES (No login required, strictly hotel_id scoped) ---
  app.get('/api/app-url', (_req, res) => {
    res.json({ appUrl: (process.env.APP_URL || '').replace(/\/+$/, '') });
  });

  app.get('/api/public/menu-state', (req, res) => {
    const requestedHotel =
      typeof req.query.hotel === 'string' && req.query.hotel.trim()
        ? req.query.hotel.trim()
        : PRIMARY_HOTEL_ID;
    const tenant = saas.getTenant(requestedHotel);
    if (!tenant) {
      return res.status(404).json({ error: 'Restaurant QR workspace not found.' });
    }
    const { subscriptionStatus } = computeSubscriptionStatus(tenant);
    const full = saas.getHotelState(tenant.id);
    const subscriptionBlocked =
      subscriptionStatus === 'suspended' || subscriptionStatus === 'expired';
    const subscriptionMessage =
      subscriptionStatus === 'suspended'
        ? `${full.settings.name} online QR ordering is temporarily paused. Please ask your waiter.`
        : subscriptionStatus === 'expired'
          ? `${full.settings.name} subscription renewal is pending. Please order directly with staff.`
          : null;

    // Return only public-safe guest data (no staff salaries, customer list, or full bill history)
    const publicState: AppState = {
      hotelId: tenant.id,
      tenant: saas.getTenantSummary(tenant.id),
      settings: full.settings,
      tables: full.tables,
      menu: full.menu.filter((m) => !m.deleted),
      orders: full.orders.filter((o) => !o.billed && o.status !== 'cancelled'),
      bills: [],
      staff: [],
      offers: full.offers.filter((o) => o.active),
      customers: [],
      messages: [],
    };

    return res.json({
      state: publicState,
      subscriptionBlocked,
      subscriptionMessage,
    });
  });

  // --- HOTEL-SCOPED POS STATE ---
  app.get('/api/state', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    try {
      const hotelId = resolveScopedHotelId(req, user);
      return res.json(saas.getHotelState(hotelId));
    } catch (err) {
      return res.status(404).json({ error: err instanceof Error ? err.message : 'Not found' });
    }
  });

  // Start / unlock a table session and generate a 3-digit security PIN
  app.post('/api/tables/:tableId/start', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const hotelId = resolveScopedHotelId(req, user);
    const state = saas.getHotelState(hotelId);
    const table = state.tables.find((t) => t.id === req.params.tableId);
    if (!table) return res.status(404).json({ error: 'Table not found' });

    const customPin =
      typeof req.body?.pin === 'string' && /^\d{3}$/.test(req.body.pin)
        ? req.body.pin
        : generatePin();
    table.status = 'occupied';
    table.pin = customPin;
    table.sessionStartedAt = new Date().toISOString();
    syncHotel(hotelId, state);
    return res.json(table);
  });

  app.post('/api/tables/:tableId/regenerate-pin', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const hotelId = resolveScopedHotelId(req, user);
    const state = saas.getHotelState(hotelId);
    const table = state.tables.find((t) => t.id === req.params.tableId);
    if (!table) return res.status(404).json({ error: 'Table not found' });
    table.pin = generatePin();
    if (table.status === 'available') {
      table.status = 'occupied';
      table.sessionStartedAt = new Date().toISOString();
    }
    syncHotel(hotelId, state);
    return res.json(table);
  });

  app.post('/api/tables/:tableId/acknowledge', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const hotelId = resolveScopedHotelId(req, user);
    const state = saas.getHotelState(hotelId);
    const table = state.tables.find((t) => t.id === req.params.tableId);
    if (!table) return res.status(404).json({ error: 'Table not found' });
    if (table.status === 'new_order') {
      table.status = 'occupied';
    }
    syncHotel(hotelId, state);
    return res.json(table);
  });

  app.post('/api/tables/:tableId/close', (req, res) => {
    const user = requireAuth(req, res);
    if (!user || !requireRole(user, res, ['hotel_manager', 'super_admin'])) return;
    const hotelId = resolveScopedHotelId(req, user);
    const state = saas.getHotelState(hotelId);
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
          o.cancelReason = 'Table session released';
          o.cancelledBy = user.name;
          o.cancelledAt = new Date().toISOString();
        }
      }
    });

    saas.appendAuditLog({
      hotelId,
      actorName: user.name,
      actorRole: user.role,
      action: 'TABLE_RELEASED',
      entityType: 'table',
      entityId: table.id,
      summary: `Released ${table.name} session without billing`,
    });
    syncHotel(hotelId, state);
    return res.json(table);
  });

  // Admin-only: change / transfer an active table session and its unbilled orders to another table
  app.post('/api/tables/:tableId/transfer', (req, res) => {
    const user = requireAuth(req, res);
    if (!user || !requireRole(user, res, ['hotel_manager', 'super_admin'])) return;
    const hotelId = resolveScopedHotelId(req, user);
    const state = saas.getHotelState(hotelId);
    const sourceTable = state.tables.find((t) => t.id === req.params.tableId);
    if (!sourceTable) return res.status(404).json({ error: 'Source table not found.' });

    const targetTableId =
      typeof req.body?.targetTableId === 'string' ? req.body.targetTableId.trim() : '';
    const targetTable = state.tables.find((t) => t.id === targetTableId);
    if (!targetTable) return res.status(404).json({ error: 'Target table not found.' });
    if (sourceTable.id === targetTable.id) {
      return res.status(400).json({ error: 'Please select a different destination table.' });
    }
    const targetHasActiveOrders = state.orders.some(
      (o) => o.tableId === targetTable.id && !o.billed && o.status !== 'cancelled'
    );
    if (targetTable.status !== 'available' || targetHasActiveOrders) {
      return res.status(400).json({
        error: `${targetTable.name} is currently occupied. Please release or bill it first.`,
      });
    }

    let movedOrders = 0;
    let hasNewOrder = false;
    state.orders.forEach((o) => {
      if (o.tableId === sourceTable.id && !o.billed && o.status !== 'cancelled') {
        o.tableId = targetTable.id;
        o.tableName = targetTable.name;
        movedOrders += 1;
        if (o.status === 'new') hasNewOrder = true;
      }
    });

    targetTable.status = hasNewOrder ? 'new_order' : 'occupied';
    targetTable.pin = sourceTable.pin || generatePin();
    targetTable.sessionStartedAt = sourceTable.sessionStartedAt || new Date().toISOString();
    targetTable.customerName = sourceTable.customerName;
    targetTable.customerPhone = sourceTable.customerPhone;

    sourceTable.status = 'available';
    sourceTable.pin = null;
    sourceTable.sessionStartedAt = null;
    sourceTable.customerName = undefined;
    sourceTable.customerPhone = undefined;

    saas.appendAuditLog({
      hotelId,
      actorName: user.name,
      actorRole: user.role,
      action: 'TABLE_TRANSFERRED',
      entityType: 'table',
      entityId: targetTable.id,
      summary: `Moved ${sourceTable.name} to ${targetTable.name} (${movedOrders} active order(s))`,
      previousValue: sourceTable.name,
      newValue: targetTable.name,
    });

    syncHotel(hotelId, state);
    return res.json({ sourceTable, targetTable, movedOrders });
  });

  // Place order (Guest QR Menu with PIN + Geofence OR authenticated Staff/Manager POS)
  app.post('/api/orders', (req, res) => {
    const authUser = getAuthUser(req);
    const requestedHotel =
      typeof req.body?.hotelId === 'string' && req.body.hotelId.trim()
        ? req.body.hotelId.trim()
        : PRIMARY_HOTEL_ID;
    const hotelId = authUser
      ? resolveScopedHotelId(req, authUser)
      : saas.getTenant(requestedHotel)
        ? requestedHotel
        : PRIMARY_HOTEL_ID;

    const tenant = saas.getTenant(hotelId);
    if (!tenant) {
      return res.status(404).json({ error: 'Restaurant workspace not found.' });
    }
    const { subscriptionStatus } = computeSubscriptionStatus(tenant);
    if (!authUser && (subscriptionStatus === 'suspended' || subscriptionStatus === 'expired')) {
      return res.status(403).json({
        error: 'QR ordering is currently unavailable for this restaurant. Please check with staff.',
      });
    }

    const state = saas.getHotelState(hotelId);
    const {
      tableId,
      orderType = 'dine_in',
      customerName = 'Guest',
      customerPhone = '',
      cookingInstructions = '',
      pin,
      bypassPin: requestedBypassPin = false,
      customerLat,
      customerLng,
      items,
    } = req.body as {
      tableId?: string | null;
      orderType?: 'dine_in' | 'takeaway';
      customerName?: string;
      customerPhone?: string;
      cookingInstructions?: string;
      pin?: string;
      bypassPin?: boolean;
      customerLat?: unknown;
      customerLng?: unknown;
      items?: { menuItemId: string; qty: number }[];
    };

    // Only authenticated staff/managers can bypass guest Table PIN and geofence
    const bypassPin = Boolean(authUser && requestedBypassPin);

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'Please add at least one item to your order.' });
    }

    if (
      !bypassPin &&
      state.settings.geofenceEnabled &&
      isValidLatitude(state.settings.restaurantLat) &&
      isValidLongitude(state.settings.restaurantLng)
    ) {
      const parsedLat =
        customerLat === null || customerLat === undefined || customerLat === ''
          ? NaN
          : Number(customerLat);
      const parsedLng =
        customerLng === null || customerLng === undefined || customerLng === ''
          ? NaN
          : Number(customerLng);

      if (!isValidLatitude(parsedLat) || !isValidLongitude(parsedLng)) {
        return res.status(403).json({
          error:
            'Location verification is required. Please enable GPS access to confirm you are near the restaurant before booking.',
        });
      }

      const allowedRadius = clampGeofenceRadius(
        state.settings.geofenceRadiusMeters,
        DEFAULT_GEOFENCE_RADIUS_METERS
      );
      const distanceMeters = Math.round(
        calculateDistanceMeters(
          parsedLat,
          parsedLng,
          state.settings.restaurantLat,
          state.settings.restaurantLng
        )
      );

      if (distanceMeters > allowedRadius) {
        return res.status(403).json({
          error: `Outside booking zone: You are ${formatDistanceLabel(
            distanceMeters
          )} away. QR bookings are only allowed within ${formatDistanceLabel(
            allowedRadius
          )} of ${state.settings.name}.`,
        });
      }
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
            error:
              'This table session is not active yet. Please ask your waiter to unlock the table and share the 3-digit PIN.',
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
      const menuItem = state.menu.find((m) => m.id === entry.menuItemId && !m.deleted);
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
      hotelId,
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
      hotelId,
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

    saas.appendAuditLog({
      hotelId,
      actorName: authUser ? authUser.name : cleanName,
      actorRole: authUser ? authUser.role : 'guest',
      action: 'ORDER_CREATED',
      entityType: 'order',
      entityId: newOrder.id,
      summary: `${newOrder.tableName} · ${newOrder.orderNumber} (${state.settings.currencySymbol}${subtotal})`,
    });

    const synced = syncHotel(hotelId, state);
    broadcastToHotel(hotelId, { type: 'order:new', order: newOrder, tableName: newOrder.tableName });
    broadcastToHotel(hotelId, { type: 'message:new', message: orderMsg });
    void synced;

    return res.status(201).json(newOrder);
  });

  app.post('/api/tables/:tableId/scanned', (req, res) => {
    const requestedHotel =
      typeof req.body?.hotelId === 'string' && req.body.hotelId.trim()
        ? req.body.hotelId.trim()
        : PRIMARY_HOTEL_ID;
    const hotelId = saas.getTenant(requestedHotel) ? requestedHotel : PRIMARY_HOTEL_ID;
    const state = saas.getHotelState(hotelId);
    const table = state.tables.find((t) => t.id === req.params.tableId);
    if (!table) return res.status(404).json({ error: 'Table not found' });

    const msg: TableMessage = {
      id: `msg-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      hotelId,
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

    syncHotel(hotelId, state);
    broadcastToHotel(hotelId, { type: 'message:new', message: msg });
    return res.status(201).json(msg);
  });

  app.post('/api/messages', (req, res) => {
    const requestedHotel =
      typeof req.body?.hotelId === 'string' && req.body.hotelId.trim()
        ? req.body.hotelId.trim()
        : PRIMARY_HOTEL_ID;
    const hotelId = saas.getTenant(requestedHotel) ? requestedHotel : PRIMARY_HOTEL_ID;
    const state = saas.getHotelState(hotelId);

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
      hotelId,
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

    syncHotel(hotelId, state);
    broadcastToHotel(hotelId, { type: 'message:new', message: msg });
    return res.status(201).json(msg);
  });

  app.patch('/api/messages/mark-read', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const hotelId = resolveScopedHotelId(req, user);
    const state = saas.getHotelState(hotelId);
    state.messages.forEach((m) => {
      m.read = true;
    });
    syncHotel(hotelId, state);
    return res.json({ ok: true });
  });

  app.patch('/api/orders/:orderId/status', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const hotelId = resolveScopedHotelId(req, user);
    const state = saas.getHotelState(hotelId);
    const order = state.orders.find((o) => o.id === req.params.orderId);
    if (!order) return res.status(404).json({ error: 'Order not found' });

    const validStatuses: OrderStatus[] = ['new', 'preparing', 'ready', 'served', 'cancelled'];
    const nextStatus = req.body?.status as OrderStatus;
    if (!validStatuses.includes(nextStatus)) {
      return res.status(400).json({ error: 'Invalid status' });
    }

    const prevStatus = order.status;
    order.status = nextStatus;

    if (nextStatus === 'cancelled') {
      const reason =
        typeof req.body?.cancelReason === 'string' && req.body.cancelReason.trim()
          ? req.body.cancelReason.trim().slice(0, 180)
          : 'Cancelled by staff';
      order.cancelReason = reason;
      order.cancelledBy = user.name;
      order.cancelledAt = new Date().toISOString();
    }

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

    saas.appendAuditLog({
      hotelId,
      actorName: user.name,
      actorRole: user.role,
      action: nextStatus === 'cancelled' ? 'ORDER_CANCELLED' : 'ORDER_STATUS_UPDATED',
      entityType: 'order',
      entityId: order.id,
      summary: `${order.orderNumber} (${order.tableName}) marked ${nextStatus}`,
      reason: order.cancelReason,
      previousValue: prevStatus,
      newValue: nextStatus,
    });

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
      hotelId,
      tableId: order.tableId,
      tableName: order.tableName,
      orderNumber: order.orderNumber,
      status: nextStatus,
      title: statusCopy[nextStatus].title,
      message: statusCopy[nextStatus].message,
      createdAt: new Date().toISOString(),
    };

    syncHotel(hotelId, state);
    broadcastToHotel(hotelId, { type: 'order:status', notification });
    return res.json(order);
  });

  // Settle Bill & Close Session
  app.post('/api/bills', (req, res) => {
    const user = requireAuth(req, res);
    if (!user || !requireRole(user, res, ['hotel_manager', 'super_admin'])) return;
    const hotelId = resolveScopedHotelId(req, user);
    const state = saas.getHotelState(hotelId);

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

    const itemMap = new Map<string, OrderItem>();
    for (const ord of matchingOrders) {
      for (const item of ord.items) {
        const existing = itemMap.get(item.menuItemId);
        if (existing) existing.qty += item.qty;
        else itemMap.set(item.menuItemId, { ...item });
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
      customerName || table?.customerName || matchingOrders[0]?.customerName || 'Walk-in Guest';
    const resolvedPhone =
      customerPhone || table?.customerPhone || matchingOrders[0]?.customerPhone || '';

    const bill: Bill = {
      id: `bill-${Date.now()}`,
      hotelId,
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

    for (const ord of matchingOrders) {
      ord.billed = true;
      if (ord.status !== 'cancelled') ord.status = 'served';
    }

    if (table) {
      table.status = 'available';
      table.pin = null;
      table.sessionStartedAt = null;
      table.customerName = undefined;
      table.customerPhone = undefined;
    }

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
          hotelId,
          name: resolvedName,
          phone: resolvedPhone || 'Not provided',
          visits: 1,
          totalSpent: grandTotal,
          lastVisit: bill.settledAt,
        });
      }
    }

    saas.appendAuditLog({
      hotelId,
      actorName: user.name,
      actorRole: user.role,
      action: 'BILL_SETTLED',
      entityType: 'bill',
      entityId: bill.id,
      summary: `Settled ${bill.billNumber} (${bill.tableName}) for ${state.settings.currencySymbol}${grandTotal} via ${paymentMethod}`,
    });

    const billNotification: ClientOrderNotification = {
      id: `notif-bill-${Date.now()}`,
      hotelId,
      tableId: bill.tableId,
      tableName: bill.tableName,
      orderNumber: bill.billNumber,
      status: 'billed',
      title: 'Order & Bill Completed',
      message: `Thank you for dining at ${state.settings.name}! Your bill ${bill.billNumber} (${state.settings.currencySymbol}${bill.grandTotal}) is completed.`,
      createdAt: bill.settledAt,
    };

    syncHotel(hotelId, state);
    broadcastToHotel(hotelId, { type: 'order:status', notification: billNotification });
    return res.status(201).json(bill);
  });

  // Soft-void a settled bill with mandatory audit trail
  app.post('/api/bills/:billId/void', (req, res) => {
    const user = requireAuth(req, res);
    if (!user || !requireRole(user, res, ['hotel_manager', 'super_admin'])) return;
    const hotelId = resolveScopedHotelId(req, user);
    const state = saas.getHotelState(hotelId);
    const bill = state.bills.find((b) => b.id === req.params.billId);
    if (!bill) return res.status(404).json({ error: 'Bill not found' });
    if (bill.voided) return res.status(400).json({ error: 'This bill is already voided.' });

    const reason = String(req.body?.reason || '').trim().slice(0, 180);
    if (reason.length < 3) {
      return res.status(400).json({ error: 'Please provide a reason before voiding a bill.' });
    }

    bill.voided = true;
    bill.voidReason = reason;
    bill.voidedAt = new Date().toISOString();
    bill.voidedBy = user.name;

    saas.appendAuditLog({
      hotelId,
      actorName: user.name,
      actorRole: user.role,
      action: 'BILL_VOIDED',
      entityType: 'bill',
      entityId: bill.id,
      summary: `Voided ${bill.billNumber} (${state.settings.currencySymbol}${bill.grandTotal})`,
      reason,
      previousValue: `${state.settings.currencySymbol}${bill.grandTotal} (Settled)`,
      newValue: 'VOIDED',
    });

    syncHotel(hotelId, state);
    return res.json(bill);
  });

  // Menu CRUD (Hotel Manager / Super Admin only, with soft-delete + price audit)
  app.post('/api/menu', (req, res) => {
    const user = requireAuth(req, res);
    if (!user || !requireRole(user, res, ['hotel_manager', 'super_admin'])) return;
    const hotelId = resolveScopedHotelId(req, user);
    const state = saas.getHotelState(hotelId);

    const { name, category, price, isVeg = true, isChefSpecial = false, description = '' } = req.body;
    if (!name || !category || Number(price) <= 0) {
      return res.status(400).json({ error: 'Name, category, and valid price are required.' });
    }
    const item: MenuItem = {
      id: `item-${Date.now()}`,
      hotelId,
      name: String(name).trim().slice(0, 80),
      category: String(category).trim().slice(0, 40),
      price: Math.round(Number(price)),
      isVeg: Boolean(isVeg),
      isChefSpecial: Boolean(isChefSpecial),
      inStock: true,
      description: String(description).trim().slice(0, 180),
    };
    state.menu.push(item);

    saas.appendAuditLog({
      hotelId,
      actorName: user.name,
      actorRole: user.role,
      action: 'MENU_CREATED',
      entityType: 'menu',
      entityId: item.id,
      summary: `Added dish "${item.name}" at ${state.settings.currencySymbol}${item.price}`,
    });

    syncHotel(hotelId, state);
    return res.status(201).json(item);
  });

  app.patch('/api/menu/:id', (req, res) => {
    const user = requireAuth(req, res);
    if (!user || !requireRole(user, res, ['hotel_manager', 'super_admin'])) return;
    const hotelId = resolveScopedHotelId(req, user);
    const state = saas.getHotelState(hotelId);
    const item = state.menu.find((m) => m.id === req.params.id && !m.deleted);
    if (!item) return res.status(404).json({ error: 'Menu item not found' });

    const prevName = item.name;
    const prevPrice = item.price;
    if (typeof req.body.name === 'string' && req.body.name.trim()) {
      item.name = req.body.name.trim().slice(0, 80);
    }
    if (typeof req.body.category === 'string' && req.body.category.trim()) {
      item.category = req.body.category.trim().slice(0, 40);
    }
    if (typeof req.body.price === 'number' && req.body.price > 0) {
      item.price = Math.round(req.body.price);
    }
    if (typeof req.body.isVeg === 'boolean') item.isVeg = req.body.isVeg;
    if (typeof req.body.isChefSpecial === 'boolean') item.isChefSpecial = req.body.isChefSpecial;
    if (typeof req.body.inStock === 'boolean') item.inStock = req.body.inStock;
    if (typeof req.body.description === 'string') item.description = req.body.description.trim().slice(0, 180);

    if (item.price !== prevPrice) {
      saas.appendAuditLog({
        hotelId,
        actorName: user.name,
        actorRole: user.role,
        action: 'MENU_PRICE_UPDATED',
        entityType: 'menu',
        entityId: item.id,
        summary: `Updated price of "${item.name}"`,
        previousValue: `${state.settings.currencySymbol}${prevPrice}`,
        newValue: `${state.settings.currencySymbol}${item.price}`,
      });
    } else if (item.name !== prevName) {
      saas.appendAuditLog({
        hotelId,
        actorName: user.name,
        actorRole: user.role,
        action: 'MENU_ITEM_UPDATED',
        entityType: 'menu',
        entityId: item.id,
        summary: `Renamed dish "${prevName}" to "${item.name}"`,
        previousValue: prevName,
        newValue: item.name,
      });
    }

    syncHotel(hotelId, state);
    return res.json(item);
  });

  // Soft-delete menu item (preserves record for audit & mismatch protection)
  app.delete('/api/menu/:id', (req, res) => {
    const user = requireAuth(req, res);
    if (!user || !requireRole(user, res, ['hotel_manager', 'super_admin'])) return;
    const hotelId = resolveScopedHotelId(req, user);
    const state = saas.getHotelState(hotelId);
    const item = state.menu.find((m) => m.id === req.params.id && !m.deleted);
    if (!item) return res.status(404).json({ error: 'Menu item not found' });

    item.deleted = true;
    item.inStock = false;
    item.deletedAt = new Date().toISOString();

    saas.appendAuditLog({
      hotelId,
      actorName: user.name,
      actorRole: user.role,
      action: 'MENU_ARCHIVED',
      entityType: 'menu',
      entityId: item.id,
      summary: `Archived dish "${item.name}" (${state.settings.currencySymbol}${item.price})`,
    });

    syncHotel(hotelId, state);
    return res.json({ deleted: true });
  });

  // Staff & Attendance
  app.post('/api/staff', (req, res) => {
    const user = requireAuth(req, res);
    if (!user || !requireRole(user, res, ['hotel_manager', 'super_admin'])) return;
    const hotelId = resolveScopedHotelId(req, user);
    const state = saas.getHotelState(hotelId);

    const {
      name,
      role = 'Waiter',
      phone = '',
      shift = 'Full Day',
      salary = 15000,
      joinedAt,
      notes = '',
    } = req.body;
    if (!name || !String(name).trim()) {
      return res.status(400).json({ error: 'Staff name is required' });
    }
    const cleanRole: StaffMember['role'] =
      role === 'Owner' || role === 'Manager' || role === 'Chef' || role === 'Cashier'
        ? role
        : 'Waiter';
    const member: StaffMember = {
      id: `st-${Date.now()}`,
      hotelId,
      name: String(name).trim().slice(0, 60),
      role: cleanRole,
      phone: String(phone).trim().slice(0, 20),
      shift: String(shift).trim().slice(0, 40),
      checkedIn: false,
      lastCheckIn: null,
      salary: Math.max(0, Math.round(Number(salary) || 0)),
      presentDays: 0,
      attendanceDates: [],
      joinedAt:
        typeof joinedAt === 'string' && joinedAt.trim()
          ? joinedAt.trim().slice(0, 10)
          : new Date().toISOString().slice(0, 10),
      notes: String(notes || '').trim().slice(0, 200),
    };
    state.staff.push(member);
    saas.appendAuditLog({
      hotelId,
      actorName: user.name,
      actorRole: user.role,
      action: 'STAFF_ADDED',
      entityType: 'staff',
      entityId: member.id,
      summary: `Added staff member "${member.name}" (${member.role}, ₹${member.salary}/mo)`,
    });
    syncHotel(hotelId, state);
    return res.status(201).json(member);
  });

  app.patch('/api/staff/:id', (req, res) => {
    const user = requireAuth(req, res);
    if (!user || !requireRole(user, res, ['hotel_manager', 'super_admin'])) return;
    const hotelId = resolveScopedHotelId(req, user);
    const state = saas.getHotelState(hotelId);
    const member = state.staff.find((s) => s.id === req.params.id);
    if (!member) return res.status(404).json({ error: 'Staff member not found' });

    const { name, role, phone, shift, salary, presentDays, joinedAt, notes } = req.body || {};
    if (name !== undefined) {
      const cleanName = String(name).trim().slice(0, 60);
      if (!cleanName) return res.status(400).json({ error: 'Staff name cannot be empty' });
      member.name = cleanName;
    }
    if (role === 'Owner' || role === 'Manager' || role === 'Chef' || role === 'Waiter' || role === 'Cashier') {
      member.role = role;
    }
    if (phone !== undefined) member.phone = String(phone).trim().slice(0, 20);
    if (shift !== undefined) member.shift = String(shift).trim().slice(0, 40);
    if (salary !== undefined && Number.isFinite(Number(salary))) {
      member.salary = Math.max(0, Math.round(Number(salary)));
    }
    if (presentDays !== undefined && Number.isFinite(Number(presentDays))) {
      member.presentDays = Math.max(0, Math.round(Number(presentDays)));
    }
    if (joinedAt !== undefined) member.joinedAt = String(joinedAt).trim().slice(0, 10);
    if (notes !== undefined) member.notes = String(notes).trim().slice(0, 200);

    saas.appendAuditLog({
      hotelId,
      actorName: user.name,
      actorRole: user.role,
      action: 'STAFF_UPDATED',
      entityType: 'staff',
      entityId: member.id,
      summary: `Updated staff details for "${member.name}" (${member.role}, ₹${member.salary}/mo, ${member.presentDays ?? 0}d present)`,
    });
    syncHotel(hotelId, state);
    return res.json(member);
  });

  app.delete('/api/staff/:id', (req, res) => {
    const user = requireAuth(req, res);
    if (!user || !requireRole(user, res, ['hotel_manager', 'super_admin'])) return;
    const hotelId = resolveScopedHotelId(req, user);
    const state = saas.getHotelState(hotelId);
    const idx = state.staff.findIndex((s) => s.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Staff member not found' });
    const [removed] = state.staff.splice(idx, 1);

    saas.appendAuditLog({
      hotelId,
      actorName: user.name,
      actorRole: user.role,
      action: 'STAFF_REMOVED',
      entityType: 'staff',
      entityId: removed.id,
      summary: `Removed staff member "${removed.name}" (${removed.role})`,
    });
    syncHotel(hotelId, state);
    return res.json({ deleted: true });
  });

  app.post('/api/staff/:id/toggle-attendance', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const hotelId = resolveScopedHotelId(req, user);
    const state = saas.getHotelState(hotelId);
    const member = state.staff.find((s) => s.id === req.params.id);
    if (!member) return res.status(404).json({ error: 'Staff member not found' });
    member.checkedIn = !member.checkedIn;
    if (member.checkedIn) {
      const nowIso = new Date().toISOString();
      const todayDate = nowIso.slice(0, 10);
      member.lastCheckIn = nowIso;
      const dates = Array.isArray(member.attendanceDates) ? [...member.attendanceDates] : [];
      if (!dates.includes(todayDate)) {
        dates.unshift(todayDate);
        member.attendanceDates = dates.slice(0, 90);
        member.presentDays = Math.max(member.presentDays ?? 0, 0) + 1;
      } else {
        member.presentDays = Math.max(member.presentDays ?? dates.length, dates.length);
      }
    }
    syncHotel(hotelId, state);
    return res.json(member);
  });

  // Offers
  app.post('/api/offers', (req, res) => {
    const user = requireAuth(req, res);
    if (!user || !requireRole(user, res, ['hotel_manager', 'super_admin'])) return;
    const hotelId = resolveScopedHotelId(req, user);
    const state = saas.getHotelState(hotelId);

    const { code, title, description = '', discountType = 'percent', value = 10, minOrder = 200 } = req.body;
    if (!code || !title) return res.status(400).json({ error: 'Offer code and title are required' });
    const offer: Offer = {
      id: `off-${Date.now()}`,
      hotelId,
      code: String(code).trim().toUpperCase().slice(0, 20),
      title: String(title).trim().slice(0, 80),
      description: String(description).trim().slice(0, 160),
      discountType,
      value: Math.max(1, Number(value) || 10),
      minOrder: Math.max(0, Number(minOrder) || 0),
      active: true,
    };
    state.offers.unshift(offer);
    syncHotel(hotelId, state);
    return res.status(201).json(offer);
  });

  app.patch('/api/offers/:id/toggle', (req, res) => {
    const user = requireAuth(req, res);
    if (!user || !requireRole(user, res, ['hotel_manager', 'super_admin'])) return;
    const hotelId = resolveScopedHotelId(req, user);
    const state = saas.getHotelState(hotelId);
    const offer = state.offers.find((o) => o.id === req.params.id);
    if (!offer) return res.status(404).json({ error: 'Offer not found' });
    offer.active = !offer.active;
    syncHotel(hotelId, state);
    return res.json(offer);
  });

  // Restaurant Settings
  app.patch('/api/settings', (req, res) => {
    const user = requireAuth(req, res);
    if (!user || !requireRole(user, res, ['hotel_manager', 'super_admin'])) return;
    const hotelId = resolveScopedHotelId(req, user);
    const state = saas.getHotelState(hotelId);

    const nextSettings: RestaurantSettings = { ...state.settings };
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
      'geofenceEnabled',
      'restaurantLat',
      'restaurantLng',
      'geofenceRadiusMeters',
    ];
    for (const key of allowed) {
      if (req.body[key] !== undefined) {
        if (key === 'gstRate') {
          nextSettings.gstRate = Math.max(0, Math.min(28, Number(req.body[key]) || 0));
        } else if (key === 'qrMode') {
          const val = req.body[key];
          if (val === 'whatsapp' || val === 'sms' || val === 'menu') {
            nextSettings.qrMode = val;
          }
        } else if (key === 'whatsappNumber') {
          nextSettings.whatsappNumber = String(req.body[key]).replace(/[^\d+]/g, '').slice(0, 20);
        } else if (key === 'publicAppUrl') {
          nextSettings.publicAppUrl = String(req.body[key]).trim().replace(/\/+$/, '').slice(0, 240);
        } else if (key === 'googleSheetUrl') {
          const rawUrl = String(req.body[key] || '').trim().slice(0, 300);
          if (!rawUrl) {
            nextSettings.googleSheetUrl = '';
          } else {
            try {
              const parsed = new URL(rawUrl);
              if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
                nextSettings.googleSheetUrl = rawUrl;
              }
            } catch {
              // Ignore malformed URL
            }
          }
        } else if (key === 'geofenceEnabled') {
          nextSettings.geofenceEnabled = Boolean(req.body[key]);
        } else if (key === 'restaurantLat') {
          const val = req.body[key];
          if (val === null || val === '') {
            nextSettings.restaurantLat = null;
          } else {
            const lat = Number(val);
            if (!isValidLatitude(lat)) {
              return res.status(400).json({ error: 'Latitude must be between -90 and 90.' });
            }
            nextSettings.restaurantLat = Number(lat.toFixed(6));
          }
        } else if (key === 'restaurantLng') {
          const val = req.body[key];
          if (val === null || val === '') {
            nextSettings.restaurantLng = null;
          } else {
            const lng = Number(val);
            if (!isValidLongitude(lng)) {
              return res.status(400).json({ error: 'Longitude must be between -180 and 180.' });
            }
            nextSettings.restaurantLng = Number(lng.toFixed(6));
          }
        } else if (key === 'geofenceRadiusMeters') {
          nextSettings.geofenceRadiusMeters = clampGeofenceRadius(
            req.body[key],
            state.settings.geofenceRadiusMeters ?? DEFAULT_GEOFENCE_RADIUS_METERS
          );
        } else {
          (nextSettings[key] as string) = String(req.body[key]).trim().slice(0, 140);
        }
      }
    }

    if (
      nextSettings.geofenceEnabled &&
      (!isValidLatitude(nextSettings.restaurantLat) || !isValidLongitude(nextSettings.restaurantLng))
    ) {
      return res.status(400).json({
        error:
          'Please capture or enter valid restaurant GPS coordinates before enabling Nearby Location Security.',
      });
    }

    state.settings = nextSettings;
    saas.appendAuditLog({
      hotelId,
      actorName: user.name,
      actorRole: user.role,
      action: 'SETTINGS_UPDATED',
      entityType: 'settings',
      entityId: hotelId,
      summary: `Updated restaurant profile & security settings`,
    });
    syncHotel(hotelId, state);
    return res.json(state.settings);
  });

  // Add a new Table
  app.post('/api/tables', (req, res) => {
    const user = requireAuth(req, res);
    if (!user || !requireRole(user, res, ['hotel_manager', 'super_admin'])) return;
    const hotelId = resolveScopedHotelId(req, user);
    const state = saas.getHotelState(hotelId);

    const { name, zone = 'dining', capacity = 4, baseCharge = 0 } = req.body;
    const nextNum = state.tables.reduce((max, t) => Math.max(max, t.number), 0) + 1;
    const table: TableEntity = {
      id: `${zone}-${Date.now()}`,
      hotelId,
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
    syncHotel(hotelId, state);
    return res.status(201).json(table);
  });

  // Reset demo data (for current hotel)
  app.post('/api/reset-demo', (req, res) => {
    const user = requireAuth(req, res);
    if (!user || !requireRole(user, res, ['hotel_manager', 'super_admin'])) return;
    const hotelId = resolveScopedHotelId(req, user);
    const db = saas.getHotelDb(hotelId);
    const current = saas.getHotelState(hotelId);
    db.createBackup(current, 'pre-reset');
    if (hotelId === PRIMARY_HOTEL_ID) {
      const fresh = syncHotel(hotelId, makePrimaryInitialState());
      return res.json(fresh);
    }
    return res.json(current);
  });

  // --- DATA SAFETY, BACKUP & AUDIT ROUTES ---
  app.get('/api/hotel/safety', (req, res) => {
    const user = requireAuth(req, res);
    if (!user || !requireRole(user, res, ['hotel_manager', 'super_admin'])) return;
    const hotelId = resolveScopedHotelId(req, user);
    return res.json(saas.getHotelSafetySummary(hotelId));
  });

  app.post('/api/hotel/backup', (req, res) => {
    const user = requireAuth(req, res);
    if (!user || !requireRole(user, res, ['hotel_manager', 'super_admin'])) return;
    const hotelId = resolveScopedHotelId(req, user);
    return res.status(201).json(saas.triggerHotelBackup(hotelId, user.name));
  });

  app.get('/api/hotel/report-csv', (req, res) => {
    const user = requireAuth(req, res);
    if (!user || !requireRole(user, res, ['hotel_manager', 'super_admin'])) return;
    const hotelId = resolveScopedHotelId(req, user);
    const state = saas.getHotelState(hotelId);
    const csv = buildDailyReportCsv(state);
    const fileName = `${hotelId}-sales-report-${new Date().toISOString().slice(0, 10)}.csv`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    return res.send(csv);
  });

  // --- STRUCTURED JSON DATABASE ROUTES (Strictly hotel_id scoped) ---
  app.get('/api/database', (req, res) => {
    const user = requireAuth(req, res);
    if (!user || !requireRole(user, res, ['hotel_manager', 'super_admin'])) return;
    const hotelId = resolveScopedHotelId(req, user);
    return res.json(saas.getHotelDb(hotelId).getSummary(saas.getHotelState(hotelId)));
  });

  app.get('/api/database/export', (req, res) => {
    const user = requireAuth(req, res);
    if (!user || !requireRole(user, res, ['hotel_manager', 'super_admin'])) return;
    const hotelId = resolveScopedHotelId(req, user);
    const state = saas.getHotelState(hotelId);
    const fileName = `${hotelId}-database-${new Date().toISOString().slice(0, 10)}.json`;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    return res.send(
      JSON.stringify(
        {
          _meta: {
            engine: 'DineQR JSON Database',
            hotelId,
            version: '2.0',
            exportedAt: new Date().toISOString(),
          },
          ...state,
        },
        null,
        2
      )
    );
  });

  app.get('/api/database/collections/:collection', (req, res) => {
    const user = requireAuth(req, res);
    if (!user || !requireRole(user, res, ['hotel_manager', 'super_admin'])) return;
    const { collection } = req.params;
    if (!isValidCollectionName(collection)) {
      return res.status(400).json({ error: 'Unknown JSON collection.' });
    }
    const hotelId = resolveScopedHotelId(req, user);
    const state = saas.getHotelState(hotelId);
    return res.json({
      collection,
      fileName: `${collection}.json`,
      data: state[collection],
    });
  });

  app.put('/api/database/collections/:collection', (req, res) => {
    const user = requireAuth(req, res);
    if (!user || !requireRole(user, res, ['hotel_manager', 'super_admin'])) return;
    const { collection } = req.params;
    if (!isValidCollectionName(collection)) {
      return res.status(400).json({ error: 'Unknown JSON collection.' });
    }
    try {
      const hotelId = resolveScopedHotelId(req, user);
      const db = saas.getHotelDb(hotelId);
      const current = saas.getHotelState(hotelId);
      const payload = req.body && 'data' in req.body ? req.body.data : req.body;
      const updated = db.updateCollection(current, collection, payload);
      const synced = saas.setHotelStateFromDb(hotelId, updated);
      broadcastToHotel(hotelId, { type: 'state:sync', state: synced });
      saas.appendAuditLog({
        hotelId,
        actorName: user.name,
        actorRole: user.role,
        action: 'JSON_COLLECTION_EDITED',
        entityType: 'backup',
        entityId: collection,
        summary: `Updated ${collection}.json directly`,
      });
      return res.json({
        ok: true,
        collection,
        summary: db.getSummary(synced),
      });
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid JSON payload.' });
    }
  });

  app.post('/api/database/import', (req, res) => {
    const user = requireAuth(req, res);
    if (!user || !requireRole(user, res, ['hotel_manager', 'super_admin'])) return;
    try {
      const hotelId = resolveScopedHotelId(req, user);
      const db = saas.getHotelDb(hotelId);
      const current = saas.getHotelState(hotelId);
      const imported = db.importDatabase(current, req.body);
      const synced = saas.setHotelStateFromDb(hotelId, imported);
      broadcastToHotel(hotelId, { type: 'state:sync', state: synced });
      saas.appendAuditLog({
        hotelId,
        actorName: user.name,
        actorRole: user.role,
        action: 'JSON_DATABASE_RESTORED',
        entityType: 'backup',
        entityId: hotelId,
        summary: `Restored database from JSON import`,
      });
      return res.json({
        ok: true,
        summary: db.getSummary(synced),
      });
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'Could not import JSON database.' });
    }
  });

  app.get('/api/database/export-excel', async (req, res) => {
    const user = requireAuth(req, res);
    if (!user || !requireRole(user, res, ['hotel_manager', 'super_admin'])) return;
    try {
      const hotelId = resolveScopedHotelId(req, user);
      const db = saas.getHotelDb(hotelId);
      const buffer = await db.buildExcelBuffer(saas.getHotelState(hotelId));
      const fileName = `${hotelId}-database-${new Date().toISOString().slice(0, 10)}.xlsx`;
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
      return res.send(buffer);
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : 'Could not generate Excel file.' });
    }
  });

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
      const user = requireAuth(req, res);
      if (!user || !requireRole(user, res, ['hotel_manager', 'super_admin'])) return;
      try {
        if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
          return res.status(400).json({ error: 'Please upload a valid .xlsx Excel file.' });
        }
        const hotelId = resolveScopedHotelId(req, user);
        const db = saas.getHotelDb(hotelId);
        const current = saas.getHotelState(hotelId);
        const imported = await db.importExcelBuffer(current, req.body);
        const synced = saas.setHotelStateFromDb(hotelId, imported);
        broadcastToHotel(hotelId, { type: 'state:sync', state: synced });
        saas.appendAuditLog({
          hotelId,
          actorName: user.name,
          actorRole: user.role,
          action: 'EXCEL_DATABASE_RESTORED',
          entityType: 'backup',
          entityId: hotelId,
          summary: `Restored database from Excel (.xlsx) upload`,
        });
        return res.json({
          ok: true,
          summary: db.getSummary(synced),
        });
      } catch (err) {
        return res.status(400).json({ error: err instanceof Error ? err.message : 'Could not read Excel file.' });
      }
    }
  );

  app.post('/api/database/backups', (req, res) => {
    const user = requireAuth(req, res);
    if (!user || !requireRole(user, res, ['hotel_manager', 'super_admin'])) return;
    try {
      const hotelId = resolveScopedHotelId(req, user);
      const db = saas.getHotelDb(hotelId);
      const state = saas.getHotelState(hotelId);
      const label = typeof req.body?.label === 'string' ? req.body.label : 'manual';
      const backup = db.createBackup(state, label);
      return res.status(201).json({
        backup,
        summary: db.getSummary(state),
      });
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'Could not create backup.' });
    }
  });

  app.post('/api/database/backups/:fileName/restore', (req, res) => {
    const user = requireAuth(req, res);
    if (!user || !requireRole(user, res, ['hotel_manager', 'super_admin'])) return;
    try {
      const hotelId = resolveScopedHotelId(req, user);
      const db = saas.getHotelDb(hotelId);
      const current = saas.getHotelState(hotelId);
      const restored = db.restoreBackup(current, req.params.fileName);
      const synced = saas.setHotelStateFromDb(hotelId, restored);
      broadcastToHotel(hotelId, { type: 'state:sync', state: synced });
      saas.appendAuditLog({
        hotelId,
        actorName: user.name,
        actorRole: user.role,
        action: 'SNAPSHOT_RESTORED',
        entityType: 'backup',
        entityId: req.params.fileName,
        summary: `Restored workspace from snapshot ${req.params.fileName}`,
      });
      return res.json({
        ok: true,
        summary: db.getSummary(synced),
      });
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'Could not restore backup.' });
    }
  });

  // --- SUPER ADMIN & DEVELOPER PLATFORM ROUTES ---
  app.get('/api/super-admin/overview', (req, res) => {
    const user = requireAuth(req, res);
    if (!user || !requireRole(user, res, ['super_admin'])) return;
    return res.json(saas.getSuperAdminOverview());
  });

  app.get('/api/super-admin/hotels/:hotelId/full-data', (req, res) => {
    const user = requireAuth(req, res);
    if (!user || !requireRole(user, res, ['super_admin'])) return;
    try {
      return res.json(saas.getHotelFullData(req.params.hotelId));
    } catch (err) {
      return res.status(404).json({ error: err instanceof Error ? err.message : 'Hotel not found.' });
    }
  });

  app.get('/api/super-admin/users/export-excel', async (req, res) => {
    const user = requireAuth(req, res);
    if (!user || !requireRole(user, res, ['super_admin'])) return;
    try {
      const buffer = await saas.buildUsersExcelBuffer();
      const fileName = `dineqr-users-directory-${new Date().toISOString().slice(0, 10)}.xlsx`;
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
      return res.send(buffer);
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : 'Could not export Excel file.' });
    }
  });

  app.post('/api/super-admin/users/bulk-reset-passwords', (req, res) => {
    const user = requireAuth(req, res);
    if (!user || !requireRole(user, res, ['super_admin'])) return;
    try {
      const result = saas.adminBulkResetPasswords({
        resets: Array.isArray(req.body?.resets) ? req.body.resets : [],
        actorName: user.name,
      });
      return res.json({ ok: true, ...result });
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'Could not issue passwords.' });
    }
  });

  app.post('/api/super-admin/users/:userId/reset-password', (req, res) => {
    const user = requireAuth(req, res);
    if (!user || !requireRole(user, res, ['super_admin'])) return;
    try {
      const updated = saas.adminResetUserPassword({
        userId: req.params.userId,
        newPassword: String(req.body?.newPassword || ''),
        actorName: user.name,
      });
      return res.json({ ok: true, user: updated });
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'Could not reset password.' });
    }
  });

  app.post('/api/super-admin/users/:userId/impersonate', (req, res) => {
    const user = requireAuth(req, res);
    if (!user || !requireRole(user, res, ['super_admin'])) return;
    try {
      const session = saas.adminImpersonateUser({
        userId: req.params.userId,
        actorName: user.name,
      });
      return res.json(session);
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'Could not sign in as user.' });
    }
  });

  app.post('/api/super-admin/hotels', (req, res) => {
    const user = requireAuth(req, res);
    if (!user || !requireRole(user, res, ['super_admin'])) return;
    try {
      const {
        name = '',
        city = '',
        address = '',
        ownerName = '',
        phone = '',
        ownerEmail = '',
        password = '',
        plan = 'Growth',
        trialDays,
        subscriptionExpiresAt = '',
        status = 'active',
      } = req.body || {};

      const parsedPlan: SubscriptionPlan =
        plan === 'Trial' || plan === 'Starter' || plan === 'Enterprise' ? plan : 'Growth';
      const parsedTrialDays =
        trialDays !== undefined && trialDays !== null && trialDays !== ''
          ? Number(trialDays)
          : undefined;

      const created = saas.createHotelWorkspace({
        name: String(name),
        city: String(city),
        address: String(address),
        ownerName: String(ownerName),
        phone: String(phone),
        ownerEmail: String(ownerEmail),
        password: String(password),
        plan: parsedPlan,
        trialDays: Number.isFinite(parsedTrialDays) ? parsedTrialDays : undefined,
        subscriptionExpiresAt: String(subscriptionExpiresAt),
        status: status === 'suspended' ? 'suspended' : 'active',
        actorName: user.name,
      });
      return res.status(201).json(created);
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'Could not create hotel.' });
    }
  });

  app.patch('/api/super-admin/hotels/:hotelId', (req, res) => {
    const user = requireAuth(req, res);
    if (!user || !requireRole(user, res, ['super_admin'])) return;
    try {
      const rawPlan = req.body?.plan;
      const parsedPlan: SubscriptionPlan | undefined =
        rawPlan === 'Trial' ||
        rawPlan === 'Starter' ||
        rawPlan === 'Growth' ||
        rawPlan === 'Enterprise'
          ? rawPlan
          : undefined;
      const rawDays = req.body?.trialDays;
      const parsedTrialDays =
        rawDays !== undefined && rawDays !== null && rawDays !== '' ? Number(rawDays) : undefined;

      const updated = saas.updateHotelSubscription({
        hotelId: req.params.hotelId,
        plan: parsedPlan,
        trialDays: Number.isFinite(parsedTrialDays) ? parsedTrialDays : undefined,
        subscriptionExpiresAt: req.body?.subscriptionExpiresAt,
        status: req.body?.status,
        actorName: user.name,
      });
      return res.json(updated);
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'Could not update hotel.' });
    }
  });

  app.post('/api/super-admin/backup-all', (req, res) => {
    const user = requireAuth(req, res);
    if (!user || !requireRole(user, res, ['super_admin'])) return;
    const backup = saas.triggerGlobalBackup(user.name);
    return res.status(201).json({ backup, overview: saas.getSuperAdminOverview() });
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
