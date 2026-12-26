import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Job, Store } from './local';
import { Till } from './till';

const text = (sq: string) => ({ sq, en: sq, it: sq });
const menu = { branchId: 1, categories: [], optionGroups: [], products: [{ id: 5, categoryId: 1, code: 'fries', name: text('Patate'), price: 150, available: true, vatRate: 20, groups: [] }] };
const info = { device: { id: 9, branchId: 1, kind: 'TILL', name: 'Arka 1', series: 'KAV-1', numberFrom: 1, numberTo: 29, active: true }, branch: { id: 1, name: 'Rr. e Kavajës' }, nipt: 'L00000000X', company: 'French Tacos', staff: [] };
const me = { staff: { id: 3, displayName: 'Elira' }, permissions: ['SELL'] };

function memory(): Store & { values: Record<string, unknown>; jobs: Job[] } {
  let seq = 0;
  const store = {
    values: {} as Record<string, unknown>, jobs: [] as Job[],
    load: async () => ({ values: { ...store.values }, jobs: [...store.jobs] }),
    commit: async (values: Record<string, unknown>, job?: Job) => { Object.assign(store.values, values); if (!job) return undefined; store.jobs.push({ ...job, seq: ++seq }); return seq; },
    finish: async (n: number) => { store.jobs = store.jobs.filter((j) => j.seq !== n); },
    mark: async (job: Job) => { store.jobs = store.jobs.map((j) => (j.seq === job.seq ? job : j)); },
    wipe: async () => {},
  };
  return store;
}

let online = true;
let sent: { path: string; body: any }[] = [];
let shift: unknown = null;
let refuse: string | null = null;
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

beforeEach(() => {
  online = true; sent = []; shift = null; refuse = null;
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (!online) throw new TypeError('network');
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    if (url.endsWith('/device')) return json(200, info);
    if (url.endsWith('/device/pin')) return body.pin === '1111' ? json(200, { token: 'T', user: me }) : json(401, { code: 'bad_pin' });
    if (url.endsWith('/state')) return json(200, { shift, lastNumber: 0, lastOrdinal: 0, year: 2027, fiscalWaiting: 0, explainOver: 100 });
    if (url.includes('/api/orders?')) return json(200, []);
    if (url.includes('/api/menu')) return json(200, menu);
    if (refuse && url.endsWith(refuse)) return json(422, { code: 'invalid_fields' });
    if (url.endsWith('/receipt')) return new Response(null, { status: 204 });
    sent.push({ path: url, body });
    if (url.endsWith('/shifts')) shift = { id: body.id, branchId: 1 };
    return new Response(null, { status: 204 });
  });
});
afterEach(() => vi.unstubAllGlobals());

const cart = [{ key: '5', productId: 5, quantity: 2, optionIds: [] }];
const cash = [{ method: 'CASH' as const, amount: 300 }];
async function opened(store = memory()) {
  const till = new Till(store, 'D', '', () => new Date('2027-01-15T18:44:00Z'));
  await till.start(0);
  await till.unlock(3, '1111');
  await till.beginShift(5000);
  await till.sync();
  return { till, store };
}

describe('arka pa internet', () => {
  it('shet, numëron dhe i dërgon me radhë kur kthehet rrjeti', async () => {
    const { till, store } = await opened();
    online = false;
    const first = await till.sell(cart, 'PICKUP', cash, 500);
    const second = await till.sell(cart, 'DINE_IN', cash);
    await till.sync();
    expect([first.order.number, second.order.number]).toEqual([1, 2]);
    expect([first.documents[0]!.ordinal, second.documents[0]!.ordinal]).toEqual([1, 2]);
    expect(first.documents[0]!.nslf).toMatch(/^TEST-/);
    expect(till.snapshot().offlineSince).not.toBeNull();
    expect(store.jobs).toHaveLength(2);

    online = true;
    await till.sync();
    expect(sent.map((s) => s.path)).toEqual(['/api/pos/shifts', '/api/pos/sales', '/api/pos/sales']);
    expect(sent[1]!.body).toMatchObject({ number: 1, lines: [{ unitPrice: 150 }], fiscal: { ordinal: 1 } });
    expect(sent[2]!.body.offline).toBe(true);
    expect(store.jobs).toHaveLength(0);
    expect(till.snapshot().offlineSince).toBeNull();
  });

  it('pas rinisjes vazhdon nga i njëjti numër dhe nuk humbet shitje', async () => {
    const { till, store } = await opened();
    online = false;
    await till.sell(cart, 'PICKUP', cash);
    await till.sync();
    const again = new Till(store, 'D');
    await again.start(0);
    expect(again.snapshot().waiting).toHaveLength(1);
    await expect(again.unlock(3, '9999')).rejects.toMatchObject({ code: 'bad_pin' });
    await expect(again.unlock(4, '1111')).rejects.toMatchObject({ code: 'pin_needs_internet' });
    await again.unlock(3, '1111');
    expect((await again.sell(cart, 'PICKUP', cash)).order.number).toBe(2);
  });

  it('dy prekje njëkohësisht marrin dy numra kuponi', async () => {
    const { till } = await opened();
    const [a, b] = await Promise.all([till.sell(cart, 'PICKUP', cash), till.sell(cart, 'PICKUP', cash)]);
    expect(a!.documents[0]!.ordinal).not.toBe(b!.documents[0]!.ordinal);
    expect(a!.order.number).not.toBe(b!.order.number);
  });

  it('turni nuk mbyllet pa u dërguar shitjet', async () => {
    const { till } = await opened();
    online = false;
    await till.sell(cart, 'PICKUP', cash);
    await expect(till.endShift({ 1000: 5 })).rejects.toMatchObject({ code: 'shift_needs_internet' });
  });

  it('një shitje e refuzuar mbetet te arka dhe nuk i bllokon të tjerat', async () => {
    const { till, store } = await opened();
    refuse = '/sales';
    await till.sell(cart, 'PICKUP', cash);
    await till.sync();
    expect(till.snapshot().stuck).toHaveLength(1);
    expect(store.jobs[0]!.error).toBe('invalid_fields');
    refuse = null;
    await till.retryStuck();
    expect(store.jobs).toHaveLength(0);
  });
});
