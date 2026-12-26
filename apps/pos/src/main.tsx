import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { AppProvider } from '@ft/ui';
import { App } from './App';
import './pos.css';

createRoot(document.getElementById('root')!).render(<StrictMode><AppProvider><App /></AppProvider></StrictMode>);

if (import.meta.env.PROD && 'serviceWorker' in navigator && location.protocol.startsWith('http')) {
  void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).then(() => navigator.serviceWorker.ready).then((worker) => {
    // Skedarët e hapjes së parë u ngarkuan para se të niste punëtori, ndaj ruhen tani.
    const fonts = [...document.styleSheets].flatMap((sheet) => [...sheet.cssRules]).filter((rule) => rule instanceof CSSFontFaceRule).flatMap((rule) => [...rule.cssText.matchAll(/url\("([^"]+)"\)/g)].map((m) => new URL(m[1]!, rule.parentStyleSheet!.href ?? location.href).href));
    worker.active?.postMessage([location.pathname, ...fonts, ...performance.getEntriesByType('resource').map((r) => r.name).filter((url) => url.startsWith(location.origin) && !url.includes('/api/'))]);
  });
}
