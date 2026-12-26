/** Tekst në disa gjuhë. "sq" ekziston gjithmonë. */
export type Text = { sq: string } & Record<string, string>;

export type Role = 'CASHIER' | 'KITCHEN' | 'MANAGER' | 'OWNER' | 'HQ';
export type Permission =
  | 'SELL' | 'ACCEPT_ORDERS' | 'RUN_KITCHEN' | 'REQUEST_CANCEL' | 'APPROVE_CANCEL' | 'VIEW_REVENUE' | 'ADD_EXPENSES' | 'SET_AVAILABILITY'
  | 'ALL_BRANCHES' | 'EDIT_CATALOG' | 'MANAGE_STAFF' | 'EDIT_SETTINGS';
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
  createdAt: string; acceptedAt?: string; readyAt?: string; completedAt?: string; lines: OrderLine[]; cancellation?: Cancellation;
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
