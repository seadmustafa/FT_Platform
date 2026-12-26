import type { CourierJob, CourierView } from './types';

export type CourierStep = 'PICKED_UP' | 'LEFT' | 'NO_ANSWER' | 'DELIVERED' | 'RETURNING' | 'RETURNED';
export interface QueuedStep { id: string; orderId: string; step: CourierStep; at: string }

/** Pamja e serverit bashkë me hapat që telefoni nuk i ka dërguar ende. Kështu puna vazhdon njësoj edhe pa sinjal. */
export function applySteps(view: CourierView, queue: QueuedStep[]): CourierView {
  return queue.reduce(applyStep, view);
}

function applyStep(view: CourierView, { orderId, step, at }: QueuedStep): CourierView {
  const job = view.jobs.find((j) => j.orderId === orderId);
  if (!job) return view;
  const change = (next: Partial<CourierJob>): CourierView => ({ ...view, jobs: view.jobs.map((j) => (j === job ? { ...j, ...next } : j)) });
  const without = view.jobs.filter((j) => j !== job);
  switch (step) {
    case 'PICKED_UP': return job.state === 'ASSIGNED' ? change({ state: 'PICKED_UP' }) : view;
    case 'LEFT': return job.state === 'ASSIGNED' || job.state === 'PICKED_UP' ? change({ state: 'ON_THE_WAY', leftAt: at }) : view;
    case 'NO_ANSWER': return job.noAnswerAt ? view : change({ noAnswerAt: at });
    case 'RETURNING': return change({ state: 'RETURNING' });
    case 'RETURNED': return { ...view, jobs: without };
    case 'DELIVERED': {
      const envelope = view.envelopes.find((e) => e.branchId === job.branch.id);
      const envelopes = job.collect === 0 ? view.envelopes
        : envelope ? view.envelopes.map((e) => (e === envelope ? { ...e, amount: e.amount + job.collect, handedOver: e.amount > 0 && e.handedOver } : e))
        : [...view.envelopes, { branchId: job.branch.id, branch: job.branch.name, amount: job.collect, handedOver: false }];
      return { ...view, jobs: without, cash: view.cash + job.collect, envelopes, done: [{ orderId, number: job.number, branchId: job.branch.id, street: job.address.street, amount: job.collect, at }, ...view.done] };
    }
  }
}

/** Çfarë i duhet motoristit tani: së pari ajo që ka në rrugë, pastaj ajo që duhet marrë. */
export function courierTask(view: CourierView): { kind: 'off' | 'idle' } | { kind: 'pickup' | 'road'; jobs: CourierJob[] } {
  if (!view.onDuty) return { kind: 'off' };
  const road = view.jobs.filter((j) => j.state === 'ON_THE_WAY' || j.state === 'RETURNING');
  if (road.length) return { kind: 'road', jobs: road };
  const first = view.jobs[0];
  return first ? { kind: 'pickup', jobs: view.jobs.filter((j) => j.branch.id === first.branch.id) } : { kind: 'idle' };
}

export function mapLink(place: { lat?: number; lng?: number; street?: string; address?: string }): string {
  const target = place.lat !== undefined && place.lng !== undefined ? `${place.lat},${place.lng}` : `${place.street ?? place.address ?? ''}, Tiranë`;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(target)}`;
}

/** 200 -> "3:20" */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
