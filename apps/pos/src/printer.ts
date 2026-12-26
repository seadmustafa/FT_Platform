import { escpos, type PrintLine } from '@ft/shared';

/** Adresat e printerëve i mban vetë pajisja. Pa guaskën desktop, printimi hap dritaren e zakonshme të shfletuesit. */
export interface PrinterSettings { receipt: string; kitchen: string; auto: boolean; kitchenAlways: boolean }
const KEY = 'ft.printers';
export const printerSettings = (): PrinterSettings => ({ receipt: '', kitchen: '', auto: true, kitchenAlways: false, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') });
export const savePrinterSettings = (value: PrinterSettings) => localStorage.setItem(KEY, JSON.stringify(value));

interface Tauri { core: { invoke: (command: string, args: Record<string, unknown>) => Promise<void> } }
const tauri = () => (globalThis as { __TAURI__?: Tauri }).__TAURI__;
export const canPrintDirectly = () => !!tauri();

export async function printTo(host: string, lines: PrintLine[], drawer = false): Promise<void> {
  await tauri()!.core.invoke('print_raw', { host, bytes: [...escpos(lines, { drawer })] });
}

/** Printon te letra termike kur mundet; përndryshe hap dialogun e printimit me të njëjtat rreshta. */
export async function printReceipt(lines: PrintLine[], drawer = false): Promise<void> {
  const { receipt } = printerSettings();
  if (canPrintDirectly() && receipt) return printTo(receipt, lines, drawer);
  const sheet = document.createElement('div');
  sheet.className = 'paper print-only';
  for (const line of lines) sheet.append(paperRow(line));
  document.body.append(sheet);
  addEventListener('afterprint', () => sheet.remove(), { once: true });
  print();
}

function paperRow(line: PrintLine): HTMLElement {
  const row = document.createElement('div');
  row.className = paperClass(line);
  const left = document.createElement('span');
  left.textContent = line.left;
  row.append(left);
  if (line.right) { const right = document.createElement('span'); right.textContent = line.right; row.append(right); }
  return row;
}
export const paperClass = (line: PrintLine) => ['paper-row', line.rule && 'rule', line.bold && 'bold', line.center && 'center', line.inverse && 'inverse', line.size && `s${line.size}`].filter(Boolean).join(' ');

/** Bona e kuzhinës shkon vetë në printer. Pa printer kuzhine nuk ka kë të njoftojë, ndaj kthen false. */
export async function printKitchen(lines: PrintLine[]): Promise<boolean> {
  const { kitchen } = printerSettings();
  if (!canPrintDirectly() || !kitchen) return false;
  await printTo(kitchen, lines);
  return true;
}
