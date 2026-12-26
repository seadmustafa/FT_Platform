/** Tekst në disa gjuhë. "sq" ekziston gjithmonë. */
export type Text = { sq: string } & Record<string, string>;

export type Role = 'CASHIER' | 'KITCHEN' | 'MANAGER' | 'OWNER' | 'HQ' | 'COURIER';
export type Permission =
  | 'SELL' | 'ACCEPT_ORDERS' | 'RUN_KITCHEN' | 'REQUEST_CANCEL' | 'APPROVE_CANCEL' | 'VIEW_REVENUE' | 'ADD_EXPENSES' | 'SET_AVAILABILITY' | 'MANAGE_STOCK'
  | 'MANAGE_OFFERS' | 'ALL_BRANCHES' | 'EDIT_CATALOG' | 'MANAGE_STAFF' | 'EDIT_SETTINGS' | 'DISPATCH' | 'DELIVER';
export interface StaffUser { id: number; username: string; displayName: string; role: Role; locale: string; branchIds: number[] }
export interface Me { staff: StaffUser; permissions: Permission[] }
export interface Person { id: number; username: string; displayName: string; role: Role; active: boolean; hasPin: boolean; branchIds: number[] }
export interface Approver { id: number; displayName: string; role: Role }

export interface Hours { weekday: number; opens: string; closes: string }
export interface Branch {
  id: number; legalEntityId: number; code: string; name: string; address: string; phone: string; lat?: number; lng?: number;
  onlineOrdering: boolean; active: boolean; hours: Hours[];
}
export interface LegalEntity { id: number; name: string; nipt?: string }

export interface Category { id: number; code: string; name: Text }
export interface Option { id: number; code: string; name: Text; price: number }
export type GroupKind = 'CHOICE' | 'EXTRA' | 'REMOVE';
export interface OptionGroup { id: number; code: string; name: Text; kind: GroupKind; options: Option[] }
export interface GroupLink { groupId: number; min: number; max: number }
export interface Product {
  id: number; categoryId: number; code: string; name: Text; description: Partial<Text>; art: string; price: number; available: boolean; vatRate: number; groups: GroupLink[];
}
export interface Menu { branchId: number; categories: Category[]; optionGroups: OptionGroup[]; products: Product[] }
export interface BranchState { branchId: number; price: number; ownPrice: boolean; enabled: boolean; available: boolean; soldOutUntil?: string }
export interface PriceRow { branchId?: number; price?: number; effectiveAt: string; by?: string }
export interface AdminProduct extends Omit<Product, 'price' | 'available'> { active: boolean; price?: number; branches: BranchState[]; prices: PriceRow[] }
export interface CatalogOverview { categories: Category[]; optionGroups: OptionGroup[]; products: AdminProduct[] }

export type Channel = 'COUNTER' | 'PHONE' | 'APP' | 'WHATSAPP' | 'WOLT';
export type Fulfilment = 'PICKUP' | 'DELIVERY' | 'DINE_IN';
export type OrderStatus = 'PENDING' | 'PREPARING' | 'READY' | 'OUT_FOR_DELIVERY' | 'COMPLETED' | 'REJECTED' | 'CANCELLED';
export type Payment = 'CASH' | 'CARD_TERMINAL' | 'MIXED' | 'BANK';
export type CancelReason = 'CUSTOMER_LEFT' | 'WRONG_ORDER' | 'OUT_OF_STOCK' | 'KITCHEN_DELAY' | 'PAYMENT_FAILED' | 'NOT_DELIVERED' | 'OTHER';
export type FoodFate = 'DISCARDED' | 'NOT_COOKED' | 'GIVEN_AWAY';
export interface Address { street: string; entrance?: string; floor?: string; apartment?: string; landmark?: string; lat?: number; lng?: number }
export interface ChosenOption { id: number; group: string; kind: GroupKind; name: Text; price: number }
export interface OrderLine { productId: number; name: Text; quantity: number; unitPrice: number; vatRate: number; options: ChosenOption[]; note?: string }
export interface Cancellation { documentNo: string; reason: CancelReason; note?: string; foodFate: FoodFate; refund: number; requestedBy: string; approvedBy: string; at: string }
export interface Order {
  id: string; branchId: number; number: number; businessDay: string; channel: Channel; fulfilment: Fulfilment; status: OrderStatus;
  customerName?: string; customerPhone?: string; address?: Address; note?: string; subtotal: number; discount: number; deliveryFee: number; total: number;
  paymentMethod: Payment; cashTendered?: number; promisedAt?: string; rejectReason?: string; createdBy?: string;
  createdAt: string; scheduledFor?: string; customerId?: number; acceptedAt?: string; readyAt?: string; completedAt?: string; paidAt?: string; calledAt?: string; offline?: boolean; lines: OrderLine[]; cancellation?: Cancellation;
}
export interface OrderEvent { from?: OrderStatus; to: OrderStatus; by?: string; at: string; detail: Record<string, unknown> }

export interface Today {
  day: string; asOf: string; revenue: number; orders: number; cancellations: number; lastWeekRevenue: number;
  branches: { branchId: number; name: string; revenue: number; orders: number; cancellations: number; open: number; lastOrderAt?: string }[];
  hours: { hour: number; revenue: number }[];
  channels: { channel: Channel; orders: number; revenue: number }[];
  attention: { kind: 'SELF_APPROVED' | 'MANY_CANCELLATIONS'; branchId: number; branch: string; person: string; count: number; total: number }[];
}
export interface AuditRow {
  id: number; at: string; branch?: string; person?: string; approvedBy?: string; selfApproved: boolean; action: string; subject: string;
  before?: Record<string, unknown>; after?: Record<string, unknown>;
}

// ---------- aplikacioni i klientit ----------
export interface Opening { open: boolean; until?: string; nextOpening?: string }
export interface PublicBranch { id: number; name: string; address: string; phone: string; lat?: number; lng?: number; hours: Hours[]; opening: Opening }
export interface PublicConfig { deliveryFee: number; deliveryRadiusKm: number; lekPerPoint: number; deliveryMinutes: number; deliveryAvailable: boolean }
export type AddressLabel = 'HOME' | 'WORK' | 'OTHER';
export interface SavedAddress { id: number; label: AddressLabel; address: Address }
export interface Profile {
  phone: string; name: string; locale: string; birthday?: string; favoriteBranchId?: number; offersEnabled: boolean; orderUpdatesEnabled: boolean; points: number; addresses: SavedAddress[];
}
export interface Quote { lines: OrderLine[]; subtotal: number; discount: number; deliveryFee: number; total: number }
export type CouponKind = 'FREE_PRODUCT' | 'PERCENT' | 'AMOUNT';
export interface Coupon { id: number; title: Text; body: Partial<Text>; kind: CouponKind; value: number; productId?: number; requiredCategoryId?: number; minSubtotal: number; validUntil: string }
export interface Reward { id: number; productId: number; name: Text; art: string; points: number }
export interface PointsEntry { delta: number; reason: 'EARNED' | 'REVERSED' | 'REDEEMED' | 'ADJUSTED'; orderNumber?: number; at: string }
export interface Points { balance: number; rewards: Reward[]; history: PointsEntry[] }
export interface Notice { id: number; kind: 'ORDER' | 'OFFER' | 'REVIEW_REPLY'; title: string; body: string; orderId?: string; createdAt: string; read: boolean }
export const REVIEW_TAGS = ['COLD', 'SOGGY_FRIES', 'MISSING', 'SAUCE', 'WRONG'] as const;
export type ReviewTag = (typeof REVIEW_TAGS)[number];
export interface Review { food: number; delivery?: number; tags: ReviewTag[]; comment?: string; reply?: string }
export interface OrderDetail { order: Order; events: OrderEvent[]; review?: Review; courier?: { courier: string; leftAt?: string; dueAt?: string; noAnswerAt?: string } }

// ---------- klientët dhe ofertat në panel ----------
export interface CustomerRow { id: number; name: string; phone: string; orders: number; spent: number; points: number; lastOrderAt?: string }
export type Audience = 'INACTIVE_30_DAYS' | 'WEEKLY' | 'BIRTHDAY_MONTH' | 'EVERYONE' | 'CODE';
export interface AudienceSize { audience: Audience; total: number; reachable: number }
export interface Campaign extends Omit<Coupon, 'body'> { body: Text; audience: Audience; code?: string; sendAt: string; sentAt?: string; recipients: number; used: number; discountGiven: number }
export interface RewardRow { id: number; productId: number; name: Text; price: number; points: number; active: boolean }
export interface ReviewRow extends Review { orderId: string; number: number; branch: string; customer: string; repliedBy?: string; at: string }

// ---------- WhatsApp ----------
export type HandoffReason = 'ASKED' | 'ALLERGY' | 'COMPLAINT' | 'REFUND' | 'MEDIA' | 'UNCLEAR' | 'NO_AI';
export interface Conversation {
  id: number; phone: string; name: string; branchId?: number; locale: string; mode: 'BOT' | 'HUMAN'; handoffReason?: HandoffReason; assignedTo?: string;
  draftVersion: number; unread: number; lastInboundAt?: string; lastMessageAt: string; lastMessage?: string;
}
export interface ChatMessage {
  id: number; author: 'CUSTOMER' | 'BOT' | 'STAFF'; staff?: string; body: string; buttons: { id: string; title: string }[]; buttonId?: string;
  state: 'RECEIVED' | 'HANDLED' | 'QUEUED' | 'SENT' | 'FAILED'; error?: 'window_closed' | 'not_configured' | 'refused' | string; at: string;
}
export interface ConversationDetail { conversation: Conversation; messages: ChatMessage[]; orders: Order[]; windowOpen: boolean }
export interface WhatsAppStatus { connected: boolean; ai: boolean; simulator: boolean }

// ---------- pajisjet, arka dhe kuponët ----------
export type DeviceKind = 'TILL' | 'KITCHEN' | 'HALL';
export interface Device { id: number; branchId: number; kind: DeviceKind; name: string; series?: string; numberFrom?: number; numberTo?: number; active: boolean; lastSeenAt?: string }
export interface DeviceInfo { device: Device; branch: Branch; nipt: string; company: string; staff: { id: number; displayName: string; role: Role }[] }
export interface Shift {
  id: string; deviceId: number; branchId: number; staffId: number; staff: string; openingFloat: number; openedAt: string; closedAt?: string;
  counted?: number; expected?: number; denominations?: Record<string, number>; explanation?: string;
}
export type CashEntryKind = 'EXPENSE' | 'DROP' | 'ADD';
export interface ShiftReport { shift: Shift; orders: number; cash: number; card: number; entries: { id: string; kind: CashEntryKind; amount: number; note: string; by: string; at: string }[] }
export interface TillState { shift?: Shift; lastNumber: number; lastOrdinal: number; year: number; fiscalWaiting: number; explainOver: number }
export interface FiscalDocument {
  id: string; orderId?: string; invoiceId?: string; buyer?: string; buyerNipt?: string; kind: 'SALE' | 'CORRECTION'; correctsId?: string; branchId: number; branch: string; orderNumber?: number; series: string; year: number; ordinal: number; nipt: string; issuedAt: string;
  total: number; vat: { rate: number; net: number; vat: number }[]; nslf: string; nivf?: string; test: boolean; state: 'QUEUED' | 'REGISTERED'; attempts: number; lastError?: string; registeredAt?: string; deadline: string;
}
export interface OrderReceipt { order: Order; documents: FiscalDocument[] }
export interface HallScreen { ready: { number: number; calledAt: string }[]; preparing: number[]; averageMinutes?: number }
export interface KnownCustomer { name: string; orders: number; lastOrder?: Order; lastAddress?: Address }

// ---------- recetat dhe magazina ----------
export type Unit = 'G' | 'ML' | 'PCS';
/** "cost" është lekë pa TVSH për kg, litër ose copë; sasitë janë gjithmonë në g, ml ose copë. */
export interface Ingredient { id: number; code: string; name: Text; unit: Unit; pack: number; daily: boolean; active: boolean; cost?: number; lastPrice?: number }
export interface RecipeLine { ingredientId?: number; componentId?: number; quantity: number }
export interface Recipe { id: number; productId?: number; optionId?: number; version: number; portion: number; lines: RecipeLine[]; steps?: Partial<Text>; note?: string; by?: string; at: string }
export interface CostRow { kind: 'INGREDIENT' | 'COMPONENT' | 'CHOICE'; id: number; name: Text; quantity: number; unit?: Unit; cost?: number; choices: number }
export interface ProductCost { productId: number; name: Text; category: string; art: string; price?: number; vatRate: number; version?: number; cost?: number }
export interface ProductRecipe { product: ProductCost; rows: CostRow[]; recipe?: Recipe; versions: Recipe[] }
export interface OptionRecipe { optionId: number; group: string; kind: GroupKind; name: Text; recipe?: Recipe; cost?: number }
export interface StockItem { ingredient: Ingredient; quantity: number; countedAt?: string; perDay: number; daysLeft?: number; toOrder: number; portion?: { product: Text; each: number } }
export interface Transfer { id: string; fromBranchId: number; from: string; toBranchId: number; to: string; sentBy: string; sentAt: string; receivedAt?: string; value: number; lines: { ingredientId: number; quantity: number }[] }
export interface StockOverview { branchId: number; explainOver: number; items: StockItem[]; incoming: Transfer[]; recentTransfers: Transfer[] }
export type MovementKind = 'SALE' | 'RETURN' | 'DELIVERY' | 'WASTE' | 'COUNT' | 'TRANSFER_OUT' | 'TRANSFER_IN';
export interface Movement { at: string; kind: MovementKind; ingredientId: number; quantity: number; value: number; reason?: string; note?: string; by?: string; orderNumber?: number }

// ---------- paratë dhe raportet ----------
export const EXPENSE_CATEGORIES = ['SUPPLIES', 'REPAIR', 'ENERGY', 'FUEL', 'WAGES', 'RENT', 'GOODS', 'OTHER'] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];
export type PaidFrom = 'DRAWER' | 'BANK' | 'OWNER';
export interface Expense { id: string; branchId: number; branch: string; category: ExpenseCategory; amount: number; description: string; paidFrom: PaidFrom; fromDay: string; toDay: string; photo: boolean; by: string; at: string; voidedAt?: string }
export interface InvoiceLine { description: string; quantity: number; unitPrice: number; vatRate: number }
export interface Buyer { nipt: string; name: string; address?: string }
export interface Invoice { id: string; branchId: number; branch: string; orderNumber?: number; buyer: Buyer; lines: InvoiceLine[]; payment: 'CASH' | 'BANK'; total: number; by: string; at: string; documents: FiscalDocument[] }
export type Period = 'DAY' | 'WEEK' | 'MONTH';
export interface ReportDay { day: string; revenue: number; orders: number; previous: number }
export interface ReportProduct { productId: number; name: Text; pieces: number; revenue: number; net: number; cost?: number; previousPieces: number }
export interface Report {
  period: Period; from: string; to: string; running: boolean; asOf: string; revenue: number; orders: number; discounts: number; previousRevenue: number; previousOrders: number; cancellations: number; cancelled: number;
  days: ReportDay[]; branches: { branchId: number; name: string; revenue: number; orders: number; previous: number }[]; products: ReportProduct[]; channels: { channel: Channel; orders: number; revenue: number }[];
}
export type CostKey = 'INGREDIENTS' | 'WASTE' | 'MISSING' | 'WOLT' | ExpenseCategory;
export interface Profit { period: Period; from: string; to: string; running: boolean; asOf: string; gross: number; net: number; invoices: number; costs: { key: CostKey; amount: number }[]; left: number; unknownCosts: number }
export interface BranchNow {
  branchId: number; name: string; revenue: number; orders: number; minutesToReady?: number; cash: number; card: number; bank: number; unpaid: number; waiting: number; preparing: number; ready: number; outForDelivery: number;
  onShift: { person: string; device: string; since: string }[]; tills: { name: string; online: boolean; seenAt?: string }[];
}
export interface BranchCancellations { from: string; to: string; count: number; total: number; orders: number; share: number; networkShare: number; people: { person: string; count: number; total: number; selfApproved: number }[]; reasons: { reason: CancelReason; count: number }[] }

export const ALERT_KINDS = ['CANCELLATION', 'TILL_OFFLINE', 'CASH_DIFFERENCE', 'STOCK_LOW', 'STOCK_MISSING', 'PRICE_UP', 'LOW_REVIEW', 'FISCAL_LATE', 'WEEKLY_REPORT', 'NEW_ORDER', 'DELIVERY_WAITING', 'DELIVERY_RETURNED', 'DELIVERY_PROBLEM', 'COURIER_CASH'] as const;
export type AlertKind = (typeof ALERT_KINDS)[number];
export interface AlertItem { id: number; kind: AlertKind; branchId?: number; branch?: string; title: string; body: string; at: string; unread: boolean }
export interface AlertInbox { alerts: AlertItem[]; unread: number; preference: { cancelOver: number; muted: AlertKind[] } }

// ---------- dërgesat ----------
export type DeliveryState = 'WAITING' | 'ASSIGNED' | 'PICKED_UP' | 'ON_THE_WAY' | 'RETURNING' | 'RETURNED' | 'DELIVERED' | 'CANCELLED';
export interface CourierPlace { id: number; name: string; address: string; phone: string; lat?: number; lng?: number }
export interface CourierOffer { id: number; orderId: string; branch: CourierPlace; kmToBranch: number; readyAt: string; street: string; km?: number; collect: number; expiresAt: string }
export interface CourierJob {
  orderId: string; number: number; state: DeliveryState; ready: boolean; cancelled: boolean; branch: CourierPlace; km?: number; address: Address; customer?: string; phone?: string; note?: string;
  items: { name: Text; quantity: number; drinks: Text[]; drink: boolean }[]; collect: number; cashTendered?: number; readyAt: string; promisedAt?: string; leftAt?: string; noAnswerAt?: string; noAnswerVia?: 'WHATSAPP' | 'APP' | 'SMS'; photo: boolean;
}
export interface CourierView {
  now: string; since?: string; onDuty: boolean; available: boolean; openingFloat: number; cash: number; cashLimit: number; waitMinutes: number; offerSeconds: number; offer?: CourierOffer; jobs: CourierJob[];
  done: { orderId: string; number: number; branchId: number; street?: string; amount: number; at: string }[]; envelopes: { branchId: number; branch: string; amount: number; handedOver: boolean; receivedBy?: string }[]; waiting: { branch: string; count: number }[];
}
export interface DeliveryLeg { orderId?: string; number?: number; branch: string; state: DeliveryState; street?: string; total?: number; assignedAt: string; leftAt?: string; dueAt?: string; doneAt?: string; noAnswerAt?: string }
export interface BoardCourier { id: number; shiftId: string; name: string; available: boolean; since: string; seenAt: string; cash: number; legs: DeliveryLeg[] }
export interface WaitingDelivery {
  orderId: string; number: number; branchId: number; branch: string; street?: string; km?: number; total: number; ready: boolean; readyAt: string; promisedAt?: string; offerFrom: string; offeredTo?: string; offeredUntil?: string;
  proposal?: { courierId: number; name: string; minutes: number };
}
export interface CashHandover { id: string; branchId: number; branch: string; courier: string; amount: number; at: string; receivedBy?: string; receivedAt?: string; received?: number }
export interface DeliveryBoard {
  now: string; minutesNow: number; pickupOnly: boolean; offerSeconds: number; couriers: BoardCourier[]; waiting: WaitingDelivery[]; delivered: number; averageMinutes?: number; returnedToday: number; handovers: CashHandover[];
  returned: { orderId: string; number: number; branch: string; street?: string; phone?: string; courier: string; at: string; photo: boolean }[];
}
