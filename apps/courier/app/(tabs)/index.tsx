import { courierTask } from '@ft/shared';
import { Loading, Screen } from '@ft/native';
import { Banner } from '../../src/parts';
import { Idle, StartShift } from '../../src/screens/Idle';
import { Offer } from '../../src/screens/Offer';
import { Pickup } from '../../src/screens/Pickup';
import { Road } from '../../src/screens/Road';
import { useWork } from '../../src/work';

/** Një ekran i vetëm që tregon gjithmonë hapin e radhës. */
export default function Work() {
  const { view } = useWork();
  if (!view) return <Screen tab><Banner /><Loading /></Screen>;
  if (view.offer) return <Offer key={view.offer.id} offer={view.offer} seconds={view.offerSeconds} />;
  const task = courierTask(view);
  switch (task.kind) {
    case 'off': return <StartShift />;
    case 'idle': return <Idle view={view} />;
    case 'pickup': return <Pickup jobs={task.jobs} />;
    case 'road': return <Road jobs={task.jobs} view={view} />;
  }
}
