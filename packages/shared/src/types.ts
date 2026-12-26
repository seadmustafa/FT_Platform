/** Tekst në disa gjuhë. "sq" ekziston gjithmonë. */
export type Text = { sq: string } & Record<string, string>;

export type Role = 'CASHIER' | 'KITCHEN' | 'MANAGER' | 'OWNER' | 'HQ';
export type Permission =
  | 'SELL' | 'ACCEPT_ORDERS' | 'RUN_KITCHEN' | 'REQUEST_CANCEL' | 'APPROVE_CANCEL' | 'VIEW_REVENUE' | 'ADD_EXPENSES' | 'SET_AVAILABILITY'
  | 'MANAGE_OFFERS' | 'ALL_BRANCHES' | 'EDIT_CATALOG' | 'MANAGE_STAFF' | 'EDIT_SETTINGS';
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
export type Payment = 'CASH' | 'CARD_TERMINAL' | 'MIXED';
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
export interface PublicConfig { deliveryFee: number; deliveryRadiusKm: number; lekPerPoint: number }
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
export interface OrderDetail { order: Order; events: OrderEvent[]; review?: Review }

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
  id: string; orderId: string; kind: 'SALE' | 'CORRECTION'; correctsId?: string; branchId: number; branch: string; orderNumber: number; series: string; year: number; ordinal: number; nipt: string; issuedAt: string;
  total: number; vat: { rate: number; net: number; vat: number }[]; nslf: string; nivf?: string; test: boolean; state: 'QUEUED' | 'REGISTERED'; attempts: number; lastError?: string; registeredAt?: string; deadline: string;
}
export interface OrderReceipt { order: Order; documents: FiscalDocument[] }
export interface HallScreen { ready: { number: number; calledAt: string }[]; preparing: number[]; averageMinutes?: number }
export interface KnownCustomer { name: string; orders: number; lastOrder?: Order; lastAddress?: Address }
