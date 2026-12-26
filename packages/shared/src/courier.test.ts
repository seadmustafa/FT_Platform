import { describe, expect, it } from 'vitest';
import { applySteps, clock, courierTask, mapLink, type QueuedStep } from './courier';
import type { CourierJob, CourierView } from './types';

const branch = { id: 1, name: 'Komuna e Parisit', address: '', phone: '' };
const job = (orderId: string, number: number, extra: Partial<CourierJob> = {}): CourierJob => ({ orderId, number, state: 'ASSIGNED', ready: true, cancelled: false, branch, address: { street: 'Rr. Medar Shtylla' }, items: [], collect: 1560, readyAt: '', photo: false, ...extra });
const view = (jobs: CourierJob[]): CourierView => ({ now: '', onDuty: true, available: true, openingFloat: 2000, cash: 500, cashLimit: 20000, waitMinutes: 5, offerSeconds: 30, jobs, done: [], envelopes: [{ branchId: 1, branch: branch.name, amount: 500, handedOver: false }], waiting: [] });
const step = (orderId: string, s: QueuedStep['step']): QueuedStep => ({ id: `${orderId}${s}`, orderId, step: s, at: '2027-01-15T19:08:00Z' });

describe('motoristi pa sinjal', () => {
  it('vazhdon nga marrja te dorëzimi me hapat e ruajtur në telefon', () => {
    const start = view([job('a', 57), job('b', 58, { collect: 0 })]);
    expect(courierTask(start)).toMatchObject({ kind: 'pickup' });
    const road = applySteps(start, [step('a', 'PICKED_UP'), step('b', 'PICKED_UP'), step('a', 'LEFT'), step('b', 'LEFT')]);
    expect(courierTask(road)).toMatchObject({ kind: 'road', jobs: [{ number: 57 }, { number: 58 }] });
    const one = applySteps(road, [step('a', 'DELIVERED')]);
    expect(one).toMatchObject({ cash: 2060, envelopes: [{ amount: 2060 }], done: [{ number: 57, amount: 1560 }], jobs: [{ number: 58 }] });
    // Porosia e paguar nuk shton para në zarf.
    expect(applySteps(one, [step('b', 'DELIVERED')])).toMatchObject({ cash: 2060, jobs: [] });
  });
  it('nuk e numëron dy herë një hap që serveri e di tashmë', () => {
    const server = view([]);
    expect(applySteps(server, [step('a', 'DELIVERED')])).toBe(server);
  });
  it('mban orën kur klienti nuk u përgjigj', () => {
    const waiting = applySteps(view([job('a', 57, { state: 'ON_THE_WAY' })]), [step('a', 'NO_ANSWER')]);
    expect(waiting.jobs[0]?.noAnswerAt).toBe('2027-01-15T19:08:00Z');
    expect(courierTask(applySteps(waiting, [step('a', 'RETURNING'), step('a', 'RETURNED')]))).toEqual({ kind: 'idle' });
  });
  it('shfaq kohën dhe hap hartën', () => {
    expect([clock(200), clock(9.2), clock(-4)]).toEqual(['3:20', '0:10', '0:00']);
    expect(mapLink({ lat: 41.3, lng: 19.8 })).toContain('41.3%2C19.8');
    expect(mapLink({ street: 'Rr. Budi' })).toContain('Rr.%20Budi');
  });
});
