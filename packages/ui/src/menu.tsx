import { groupsOf, lek, toggleOption, type Menu, type OrderLine, type Product } from '@ft/shared';
import { useApp } from './app';

/** Të gjitha zgjedhjet e një produkti në një ekran, pa hapa që hapen njëri pas tjetrit. */
export function OptionPicker({ menu, product, selected, onChange }: { menu: Menu; product: Product; selected: number[]; onChange: (ids: number[]) => void }) {
  const { t, text } = useApp();
  return (
    <div className="col" style={{ gap: 20 }}>
      {groupsOf(menu, product).map((group) => {
        const count = group.options.filter((o) => selected.includes(o.id)).length;
        return (
          <div key={group.id} role="group" aria-label={text(group.name)}>
            <div className="row between" style={{ marginBottom: 8 }}>
              <span className="bold">{text(group.name)}</span>
              {group.kind === 'CHOICE' && <span className={count < group.min ? 'danger' : 'muted'}>{t('compose.chosen', { n: count, max: group.max })}</span>}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 8 }}>
              {group.options.map((option) => {
                const on = selected.includes(option.id);
                return (
                  <button key={option.id} type="button" className={`option ${group.kind === 'REMOVE' ? 'remove' : ''}`} aria-pressed={on} disabled={!on && group.max > 1 && count >= group.max}
                    onClick={() => onChange(toggleOption(group, selected, option.id))}>
                    {text(option.name)}
                    {option.price > 0 && <span className="muted">+{lek(option.price)}</span>}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** "Döner pule, garlic, Pepsi", me heqjet të kuqe që të duken njësoj në kasë, në kuzhinë dhe në panel. */
export function LineOptions({ line }: { line: Pick<OrderLine, 'options' | 'note'> }) {
  const { text } = useApp();
  const removed = line.options.filter((o) => o.kind === 'REMOVE');
  const chosen = line.options.filter((o) => o.kind !== 'REMOVE');
  return (
    <>
      {chosen.length > 0 && <div className="muted">{chosen.map((o) => text(o.name)).join(', ')}</div>}
      {removed.map((o) => <div key={o.id} className="danger bold">{text(o.name)}</div>)}
      {line.note && <div className="bold">“{line.note}”</div>}
    </>
  );
}
