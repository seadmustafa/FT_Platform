import {
  ApiError, createApi, groupsOf, nextNumber, testNslf, uuid, vatOf, unitPrice, FISCAL_YEAR,
  type Api, type CartLine, type CashEntryKind, type DeviceInfo, type FiscalDocument, type Fulfilment, type Me, type Menu, type Order, type OrderReceipt, type Payment, type Shift, type ShiftReport, type TillState,
} from '@ft/shared';
import type { Job, Store } from './local';

export interface PaymentPart { method: 'CASH' | 'CARD_TERMINAL'; amount: number }
interface Credential { token: string; me: Me; salt: string; hash: string }

/** Gjithçka që arka di pa pyetur serverin. */
interface Saved {
  info?: DeviceInfo; menu?: Menu; shift: Shift | null; lastNumber: number; lastOrdinal: number; year: number; explainOver: number;
  people: Record<number, Credential>; recent: OrderReceipt[];
}
export interface Snapshot extends Saved { me: Me | null; orders: Order[]; waiting: Job[]; stuck: Job[]; offlineSince: string | null; ready: boolean; fiscalWaiting: number }

const EMPTY: Saved = { shift: null, lastNumber: 0, lastOrdinal: 0, year: 0, explainOver: 100, people: {}, recent: [] };
const hex = (bytes: ArrayBuffer | Uint8Array) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');

async function pinHash(pin: string, salt: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: 210_000 }, key, 256));
}

/**
 * Arka shkruan te vetja dhe pastaj dërgon. Me internet dërgimi zgjat një çast, pa internet pret, por shitja ecën njësoj:
 * nuk ka një rrugë të veçantë "offline" që do të provohej vetëm ditën kur bie rrjeti.
 */
export class Till {
  private state: Snapshot = { ...EMPTY, me: null, orders: [], waiting: [], stuck: [], offlineSince: null, ready: false, fiscalWaiting: 0 };
  private listeners = new Set<() => void>();
  private sending: Promise<void> | null = null;
  private timer?: ReturnType<typeof setInterval>;
  private ticks = 0;
  /** Shkrimet bëhen një nga një, që dy prekje të shpejta të mos marrin të njëjtin numër kuponi. */
  private writes: Promise<unknown> = Promise.resolve();
  readonly api: Api;

  constructor(private readonly store: Store, private readonly deviceToken: string, private readonly baseUrl = '', private readonly now = () => new Date()) {
    this.api = createApi({ baseUrl, headers: { 'X-Device': deviceToken }, onSignedOut: () => this.lock(), token: () => (this.state.me ? this.state.people[this.state.me.staff.id]?.token ?? null : null) });
  }

  /** Dërgon në emër të atij që e bëri veprimin. Kur hyrja e tij ka skaduar, e dërgon kush është në arkë, por emri mbetet i pari. */
  private async send(job: Job): Promise<OrderReceipt | undefined> {
    const post = (token: string, headers = {}) => this.ask(createApi({ baseUrl: this.baseUrl, headers: { 'X-Device': this.deviceToken, ...headers }, token: () => token }).post<OrderReceipt | undefined>(job.path, job.body));
    const own = this.state.people[job.staffId]?.token;
    const other = this.state.me && this.state.me.staff.id !== job.staffId ? this.state.people[this.state.me.staff.id]?.token : undefined;
    try {
      if (!own) throw new ApiError(401, 'signed_out');
      return await post(own);
    } catch (e) {
      if (!(e instanceof ApiError) || e.status !== 401 || !other) throw e;
      return post(other, { 'X-Acting-For': String(job.staffId) });
    }
  }

  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  snapshot = () => this.state;
  private set(change: Partial<Snapshot>) { this.state = { ...this.state, ...change }; this.listeners.forEach((l) => l()); }
  private serial<T>(work: () => Promise<T>): Promise<T> {
    const result = this.writes.then(work);
    this.writes = result.catch(() => {});
    return result;
  }

  async start(every = 4_000) {
    const { values, jobs } = await this.store.load();
    this.set({ ...EMPTY, ...values, waiting: jobs.filter((j) => !j.error), stuck: jobs.filter((j) => j.error) });
    await this.refreshInfo().catch(() => {});
    this.set({ ready: true });
    if (every > 0) this.timer = setInterval(() => void this.tick(), every);
  }
  stop() { clearInterval(this.timer); }

  private async tick() {
    await this.sync();
    if (this.ticks++ % 15 === 0) await this.refreshInfo().catch(() => {});
  }

  private heard(error?: unknown) {
    const offline = error instanceof ApiError && (error.status === 0 || error.status === 502 || error.status === 503 || error.status === 504);
    if (offline) { if (!this.state.offlineSince) this.set({ offlineSince: this.now().toISOString() }); } else if (this.state.offlineSince) this.set({ offlineSince: null });
  }

  private async ask<T>(request: Promise<T>): Promise<T> {
    try { const result = await request; this.heard(); return result; } catch (e) { this.heard(e); throw e; }
  }

  private async keep(values: Partial<Saved>, job?: Job) {
    const seq = await this.store.commit(values as Record<string, unknown>, job);
    this.set({ ...values, ...(job ? { waiting: [...this.state.waiting, { ...job, seq }] } : {}) });
  }

  async refreshInfo() { await this.keep({ info: await this.ask(this.api.get<DeviceInfo>('/api/public/device')) }); }

  // ---------- hyrja ----------

  async unlock(staffId: number, pin: string) {
    const known = this.state.people[staffId];
    try {
      const { token, user } = await this.ask(this.api.post<{ token: string; user: Me }>('/api/public/device/pin', { staffId, pin }));
      const salt = uuid();
      const hash = await pinHash(pin, salt);
      await this.serial(() => this.keep({ people: { ...this.state.people, [staffId]: { token, me: user, salt, hash } } }));
      this.set({ me: user });
    } catch (e) {
      if (!this.state.offlineSince) throw e;
      // Pa internet hyn vetëm kush ka hyrë më parë në këtë arkë.
      if (!known) throw new ApiError(0, 'pin_needs_internet');
      if ((await pinHash(pin, known.salt)) !== known.hash) throw new ApiError(401, 'bad_pin');
      this.set({ me: known.me });
    }
    await this.sync();
  }
  lock() { this.set({ me: null }); }

  // ---------- turni ----------

  private get person() {
    if (!this.state.me) throw new ApiError(401, 'signed_out');
    return this.state.me.staff;
  }
  private job(path: string, body: unknown): Job { return { path, body, staffId: this.person.id, at: this.now().toISOString() }; }
  private get openShift() {
    if (!this.state.shift) throw new ApiError(409, 'shift_closed');
    return this.state.shift;
  }

  async beginShift(openingFloat: number) {
    await this.serial(async () => {
      if (this.state.shift) return;
      const { id: staffId, displayName: staff } = this.person;
      const { device } = this.state.info!;
      const shift: Shift = { id: uuid(), deviceId: device.id, branchId: device.branchId, staffId, staff, openingFloat, openedAt: this.now().toISOString() };
      await this.keep({ shift }, this.job('/api/pos/shifts', { id: shift.id, openingFloat, openedAt: shift.openedAt }));
    });
    void this.sync();
  }

  async cashEntry(kind: CashEntryKind, amount: number, note: string) {
    await this.serial(() => this.keep({}, this.job(`/api/pos/shifts/${this.openShift.id}/entries`, { id: uuid(), kind, amount, note, at: this.now().toISOString() })));
    void this.sync();
  }

  /** Mbyllja kërkon internet: shuma që pritet del nga serveri pasi të kenë mbërritur të gjitha shitjet. */
  async endShift(denominations: Record<string, number>, explanation?: string): Promise<ShiftReport> {
    await this.sync();
    if (this.state.waiting.length || this.state.offlineSince) throw new ApiError(0, 'shift_needs_internet');
    const report = await this.ask(this.api.post<ShiftReport>(`/api/pos/shifts/${this.openShift.id}/close`, { denominations, explanation }));
    await this.serial(() => this.keep({ shift: null }));
    return report;
  }

  // ---------- shitja ----------

  get upcomingNumber(): number {
    const { info, lastNumber, orders, recent } = this.state;
    const busy = new Set([...orders, ...recent.filter((r) => !orders.some((o) => o.id === r.order.id)).map((r) => r.order)].filter((o) => ['PENDING', 'PREPARING', 'READY'].includes(o.status)).map((o) => o.number));
    return nextNumber(lastNumber, info?.device.numberFrom ?? 1, info?.device.numberTo ?? 29, busy);
  }

  private async document(order: Order, at: string): Promise<{ document: FiscalDocument; counters: Pick<Saved, 'lastOrdinal' | 'year'> }> {
    const { info, lastOrdinal, year } = this.state;
    const thisYear = Number(FISCAL_YEAR.format(new Date(at)));
    const ordinal = (thisYear === year ? lastOrdinal : 0) + 1;
    const { series = '' } = info!.device;
    const document: FiscalDocument = {
      id: uuid(), orderId: order.id, kind: 'SALE', branchId: order.branchId, branch: info!.branch.name, orderNumber: order.number, series, year: thisYear, ordinal, nipt: info!.nipt, issuedAt: at, total: order.total,
      vat: vatOf([...order.lines, ...(order.deliveryFee ? [{ quantity: 1, unitPrice: order.deliveryFee, vatRate: 20 }] : [])]), nslf: await testNslf(info!.nipt, at, series, ordinal, order.total), test: true, state: 'QUEUED', attempts: 0,
      deadline: new Date(new Date(at).getTime() + 48 * 3_600_000).toISOString(),
    };
    return { document, counters: { lastOrdinal: ordinal, year: thisYear } };
  }

  private remember(receipt: OrderReceipt): OrderReceipt[] {
    return [receipt, ...this.state.recent.filter((r) => r.order.id !== receipt.order.id)].slice(0, 60);
  }

  async sell(cart: CartLine[], fulfilment: Exclude<Fulfilment, 'DELIVERY'>, parts: PaymentPart[], cashTendered?: number, customerName?: string): Promise<OrderReceipt> {
    const receipt = await this.serial(async () => {
      const menu = this.state.menu!;
      const at = this.now().toISOString();
      const lines = cart.map((l) => {
        const product = menu.products.find((p) => p.id === l.productId)!;
        const options = groupsOf(menu, product).flatMap((g) => g.options.filter((o) => l.optionIds.includes(o.id)).map((o) => ({ id: o.id, group: g.code, kind: g.kind, name: o.name, price: o.price })));
        return { productId: product.id, name: product.name, quantity: l.quantity, unitPrice: unitPrice(menu, product, l.optionIds), vatRate: product.vatRate, options, note: l.note };
      });
      const total = lines.reduce((sum, l) => sum + l.quantity * l.unitPrice, 0);
      if (parts.reduce((sum, p) => sum + p.amount, 0) !== total) throw new ApiError(422, 'payment_mismatch');
      const paymentMethod: Payment = parts.length > 1 ? 'MIXED' : parts[0]!.method;
      const order: Order = {
        id: uuid(), branchId: this.openShift.branchId, number: this.upcomingNumber, businessDay: at.slice(0, 10), channel: 'COUNTER', fulfilment, status: 'PREPARING', customerName, subtotal: total, discount: 0, deliveryFee: 0, total,
        paymentMethod, cashTendered, createdBy: this.person.displayName, createdAt: at, acceptedAt: at, paidAt: at, offline: this.state.offlineSince !== null, lines,
      };
      const { document, counters } = await this.document(order, at);
      const body = {
        id: order.id, shiftId: this.openShift.id, number: order.number, fulfilment, customerName, cashTendered, at, offline: order.offline,
        lines: lines.map((l) => ({ productId: l.productId, quantity: l.quantity, unitPrice: l.unitPrice, optionIds: l.options.map((o) => o.id), note: l.note })),
        payments: parts.map((p) => ({ id: uuid(), ...p })), fiscal: { id: document.id, ordinal: document.ordinal, issuedAt: at },
      };
      const sold: OrderReceipt = { order, documents: [document] };
      await this.keep({ ...counters, lastNumber: order.number, recent: this.remember(sold) }, this.job('/api/pos/sales', body));
      return sold;
    });
    void this.sync();
    return receipt;
  }

  /** Pagesa në banak e një porosie që erdhi nga telefoni, aplikacioni ose WhatsApp-i. */
  async take(order: Order, parts: PaymentPart[], cashTendered?: number): Promise<OrderReceipt> {
    const receipt = await this.serial(async () => {
      const at = this.now().toISOString();
      const paid: Order = { ...order, paymentMethod: parts.length > 1 ? 'MIXED' : parts[0]!.method, cashTendered, paidAt: at };
      const { document, counters } = await this.document(paid, at);
      const result: OrderReceipt = { order: paid, documents: [document] };
      await this.keep({ ...counters, recent: this.remember(result) }, this.job(`/api/pos/orders/${order.id}/pay`, {
        shiftId: this.openShift.id, cashTendered, payments: parts.map((p) => ({ id: uuid(), ...p })), fiscal: { id: document.id, ordinal: document.ordinal, issuedAt: at },
      }));
      this.set({ orders: this.state.orders.map((o) => (o.id === order.id ? paid : o)) });
      return result;
    });
    void this.sync();
    return receipt;
  }

  // ---------- dërgimi ----------

  /** Dërgon radhën sipas rendit dhe pastaj merr gjendjen e re. Një thirrje e dytë pret të parën. */
  sync(): Promise<void> {
    this.sending ??= this.run().finally(() => { this.sending = null; });
    return this.sending;
  }

  private async run() {
    // Shitja e bërë në çastin kur ra rrjeti nuk e dinte ende: ajo që pret kur arka është pa lidhje shënohet si e tillë.
    const late = new Set(this.state.offlineSince ? this.state.waiting.map((j) => j.seq) : []);
    while (this.state.waiting.length) {
      const next = this.state.waiting[0]!;
      const job = late.has(next.seq) && next.path === '/api/pos/sales' ? { ...next, body: { ...(next.body as object), offline: true } } : next;
      try {
        const reply = await this.send(job);
        await this.store.finish(job.seq!);
        this.set({ waiting: this.state.waiting.slice(1) });
        if (reply?.documents) await this.serial(() => this.keep({ recent: this.state.recent.map((r) => (r.order.id === reply.order.id ? reply : r)) }));
      } catch (e) {
        if (!(e instanceof ApiError)) throw e;
        // Pa rrjet, gabim i serverit ose hyrje e skaduar: provohet më vonë, me të njëjtin rend.
        if (e.status === 0 || e.status === 401 || e.status === 429 || e.status >= 500) return;
        // Serveri e refuzoi. Shitja nuk humbet: mbetet te arka që ta shohë përgjegjësi.
        const stuck = { ...job, error: e.code };
        await this.store.mark(stuck);
        this.set({ waiting: this.state.waiting.slice(1), stuck: [...this.state.stuck, stuck] });
      }
    }
    if (!this.state.me) return;
    try {
      const branchId = this.state.info!.device.branchId;
      const [state, orders, menu] = await Promise.all([
        this.ask(this.api.get<TillState>('/api/pos/state')), this.ask(this.api.get<Order[]>(`/api/orders?branchId=${branchId}`)),
        this.ticks % 15 === 0 || !this.state.menu ? this.ask(this.api.get<Menu>(`/api/menu?branchId=${branchId}`)) : this.state.menu,
      ]);
      // Nëse ndërkohë u bë një shitje, kjo përgjigje është e vjetër.
      if (this.state.waiting.length) return;
      await this.serial(() => this.keep({
        menu, explainOver: state.explainOver, year: state.year, lastOrdinal: Math.max(state.lastOrdinal, state.year === this.state.year ? this.state.lastOrdinal : 0),
        lastNumber: this.state.lastNumber || state.lastNumber, shift: this.state.waiting.length ? this.state.shift : state.shift ?? null,
      }));
      this.set({ orders, fiscalWaiting: state.fiscalWaiting });
      // Numri NIVF vjen pas regjistrimit; merret që kuponi i riprintuar ta ketë.
      const incomplete = this.state.recent.filter((r) => r.documents.some((d) => !d.nivf) && !this.state.stuck.some((j) => JSON.stringify(j).includes(r.order.id))).slice(0, 3);
      for (const { order } of incomplete) {
        const fresh = await this.ask(this.api.get<OrderReceipt | undefined>(`/api/pos/orders/${order.id}/receipt`));
        if (fresh?.documents.length) await this.serial(() => this.keep({ recent: this.state.recent.map((r) => (r.order.id === order.id ? fresh : r)) }));
      }
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
    }
  }

  async retryStuck() {
    for (const { error: _, ...job } of this.state.stuck) await this.store.mark(job);
    this.set({ waiting: [...this.state.stuck.map(({ error: _, ...job }) => job), ...this.state.waiting], stuck: [] });
    await this.sync();
  }
}
