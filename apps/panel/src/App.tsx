import { useState } from 'react';
import { Navigate, NavLink, Route, Routes } from 'react-router-dom';
import { LANGUAGES, type IconName, type MessageKey, type Permission, type ThemeMode } from '@ft/shared';
import { Button, Dialog, Field, Icon, Logo, useApp } from '@ft/ui';
import { useSession } from './session';
import { Alerts, UnreadAlerts } from './pages/Alerts';
import { Audit } from './pages/Audit';
import { BranchNow } from './pages/BranchNow';
import { Branches } from './pages/Branches';
import { Catalog } from './pages/Catalog';
import { Customers } from './pages/Customers';
import { Deliveries } from './pages/Deliveries';
import { Login } from './pages/Login';
import { Money } from './pages/Money';
import { Offers } from './pages/Offers';
import { Orders } from './pages/Orders';
import { Receipts } from './pages/Receipts';
import { Recipes } from './pages/Recipes';
import { Reports } from './pages/Reports';
import { Reviews } from './pages/Reviews';
import { Staff } from './pages/Staff';
import { Stock } from './pages/Stock';
import { Tills } from './pages/Tills';
import { Today } from './pages/Today';
import { WaitingChats, WhatsApp } from './pages/WhatsApp';

interface Page { path: string; label: MessageKey; icon: IconName; needs?: Permission; element: React.ReactNode }
/** Radha e menusë. Katër të parat që personi sheh dalin poshtë në telefon; të tjerat te "Më shumë". */
const PAGES: Page[] = [
  { path: 'today', label: 'nav.today', icon: 'home', needs: 'VIEW_REVENUE', element: <Today /> },
  { path: 'orders', label: 'nav.orders', icon: 'doc', element: <Orders /> },
  { path: 'alerts', label: 'nav.alerts', icon: 'bell', needs: 'VIEW_REVENUE', element: <Alerts /> },
  { path: 'money', label: 'nav.money', icon: 'cash', needs: 'ADD_EXPENSES', element: <Money /> },
  { path: 'deliveries', label: 'nav.deliveries', icon: 'moto', needs: 'DISPATCH', element: <Deliveries /> },
  { path: 'reports', label: 'nav.reports', icon: 'chart', needs: 'VIEW_REVENUE', element: <Reports /> },
  { path: 'stock', label: 'nav.stock', icon: 'box', needs: 'MANAGE_STOCK', element: <Stock /> },
  { path: 'whatsapp', label: 'nav.whatsapp', icon: 'wa', needs: 'ACCEPT_ORDERS', element: <WhatsApp /> },
  { path: 'tills', label: 'nav.tills', icon: 'lock', needs: 'VIEW_REVENUE', element: <Tills /> },
  { path: 'receipts', label: 'nav.fiscal', icon: 'print', needs: 'VIEW_REVENUE', element: <Receipts /> },
  { path: 'catalog', label: 'nav.catalog', icon: 'menu', needs: 'SET_AVAILABILITY', element: <Catalog /> },
  { path: 'recipes', label: 'nav.recipes', icon: 'doc', needs: 'VIEW_REVENUE', element: <Recipes /> },
  { path: 'reviews', label: 'nav.reviews', icon: 'star', needs: 'VIEW_REVENUE', element: <Reviews /> },
  { path: 'customers', label: 'nav.customers', icon: 'tel', needs: 'MANAGE_OFFERS', element: <Customers /> },
  { path: 'offers', label: 'nav.offers', icon: 'gift', needs: 'MANAGE_OFFERS', element: <Offers /> },
  { path: 'audit', label: 'nav.audit', icon: 'clock', needs: 'VIEW_REVENUE', element: <Audit /> },
  { path: 'staff', label: 'nav.staff', icon: 'user', needs: 'MANAGE_STAFF', element: <Staff /> },
  { path: 'branches', label: 'nav.branches', icon: 'shop', needs: 'EDIT_SETTINGS', element: <Branches /> },
];

export function App() {
  const { me, ready, can } = useSession();
  const { t } = useApp();
  const [more, setMore] = useState(false);
  if (!ready) return <div className="splash"><Logo size={64} /></div>;
  if (!me) return <Login />;
  const pages = PAGES.filter((p) => !p.needs || can(p.needs));
  const link = (p: Page) => <NavLink key={p.path} to={`/${p.path}`} onClick={() => setMore(false)}><Icon name={p.icon} />{t(p.label)}{p.path === 'whatsapp' && <WaitingChats />}{p.path === 'alerts' && <UnreadAlerts />}</NavLink>;
  return (
    <div className="shell">
      <nav className="sidebar on-bar">
        <Logo size={23} />
        <div className="col g4 grow">{pages.map(link)}</div>
        <Preferences />
      </nav>
      <main className="page">
        <Routes>
          {pages.map((p) => <Route key={p.path} path={`${p.path}/*`} element={p.element} />)}
          {can('VIEW_REVENUE') && <Route path="branch/:id" element={<BranchNow />} />}
          <Route path="*" element={<Navigate to={`/${pages[0]!.path}`} replace />} />
        </Routes>
      </main>
      <nav className="tabbar">
        {pages.slice(0, 4).map(link)}
        <button type="button" onClick={() => setMore(true)}><Icon name="gear" />{t('common.more')}</button>
      </nav>
      {more && (
        <Dialog label={t('common.more')} onClose={() => setMore(false)}>
          <div className="more-links">{pages.slice(4).map(link)}</div>
          <Preferences />
        </Dialog>
      )}
    </div>
  );
}

function Preferences() {
  const { t, locale, setLocale, mode, setMode } = useApp();
  const { me, api, signOut } = useSession();
  const changeLocale = (next: string) => { setLocale(next); void api.put('/api/auth/locale', { locale: next }).catch(() => {}); };
  return (
    <div className="preferences">
      <div className="prefs-row">
        <Field label={t('common.language')}>
          <select className="input" value={locale} onChange={(e) => changeLocale(e.target.value)}>{Object.entries(LANGUAGES).map(([code, l]) => <option key={code} value={code}>{l.name}</option>)}</select>
        </Field>
        <Field label={t('common.theme')}>
          <select className="input" value={mode} onChange={(e) => setMode(e.target.value as ThemeMode)}>{(['system', 'light', 'dark'] as const).map((m) => <option key={m} value={m}>{t(`theme.${m}`)}</option>)}</select>
        </Field>
      </div>
      <div className="row between"><div><div className="bold">{me!.staff.displayName}</div><div className="small dim">{t(`role.${me!.staff.role}`)}</div></div>
        <Button kind="quiet" icon="out" aria-label={t('login.signOut')} title={t('login.signOut')} onClick={signOut} /></div>
    </div>
  );
}
