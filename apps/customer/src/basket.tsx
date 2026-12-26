import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { branchFor, type CartLine, type Fulfilment, type PublicBranch, type SavedAddress } from '@ft/shared';
import { prefs } from '@ft/native';
import { useBranches, useConfig, useSession } from './session';

interface Basket { fulfilment: Exclude<Fulfilment, 'DINE_IN'>; branchId?: number; addressId?: number; lines: CartLine[]; couponId?: number }
interface State extends Basket {
  update: (change: Partial<Basket>) => void;
  address: SavedAddress | undefined;
  /** Filiali që e bën porosinë: më i afërti me adresën, ose ai që zgjodhi klienti. */
  branch: PublicBranch | undefined;
  /** Adresa ka vendndodhje, por asnjë filial nuk e mbulon. */
  outOfZone: boolean;
}

const EMPTY: Basket = { fulfilment: 'PICKUP', lines: [] };
const Context = createContext<State | null>(null);

export function useBasket(): State {
  const value = useContext(Context);
  if (!value) throw new Error('BasketProvider missing');
  return value;
}

export function BasketProvider({ children }: { children: ReactNode }) {
  const [basket, setBasket] = useState<Basket>(EMPTY);
  const [loaded, setLoaded] = useState(false);
  const { me } = useSession();
  const branches = useBranches().data;
  const { deliveryRadiusKm } = useConfig();

  useEffect(() => {
    void prefs.get('basket').then((saved) => {
      try { if (saved) setBasket({ ...EMPTY, ...(JSON.parse(saved) as Basket) }); } catch { /* shportë e dëmtuar: nis bosh */ }
      setLoaded(true);
    });
  }, []);
  useEffect(() => { if (loaded) void prefs.set('basket', JSON.stringify(basket)); }, [basket, loaded]);

  const update = useCallback((change: Partial<Basket>) => setBasket((b) => ({ ...b, ...change })), []);
  const value = useMemo<State>(() => {
    const address = me?.addresses.find((a) => a.id === basket.addressId) ?? me?.addresses[0];
    const chosen = branches?.find((b) => b.id === (basket.branchId ?? me?.favoriteBranchId)) ?? branches?.find((b) => b.opening.open) ?? branches?.[0];
    const located = basket.fulfilment === 'DELIVERY' && address?.address.lat !== undefined && branches !== undefined;
    const nearest = located ? branchFor(branches, address.address, deliveryRadiusKm) : undefined;
    return { ...basket, update, address, branch: nearest ?? chosen, outOfZone: located && !nearest };
  }, [basket, update, me, branches, deliveryRadiusKm]);
  return loaded ? <Context value={value}>{children}</Context> : null;
}
