import type { CurrencyCode } from '../types/api';

const rubFmt = new Intl.NumberFormat('ru-RU', {
  maximumFractionDigits: 0,
});

const usdFmt = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 0,
});

export function formatMoney(
  amountRub: number,
  currency: CurrencyCode,
  usdRate: number
): string {
  if (currency === 'USD') {
    const usd = Math.round(amountRub / Math.max(1, usdRate) / 10) * 10;
    return `$${usdFmt.format(usd)}`;
  }
  return `${rubFmt.format(Math.round(amountRub))} ₽`;
}

export function formatNumber(n: number): string {
  return rubFmt.format(n);
}

export function formatMs(ms: number): string {
  if (ms < 1) return `${ms.toFixed(2)} мс`;
  if (ms < 10) return `${ms.toFixed(2)} мс`;
  return `${ms.toFixed(1)} мс`;
}

export function pluralizeDays(days: number): string {
  const mod10 = days % 10;
  const mod100 = days % 100;
  if (mod10 === 1 && mod100 !== 11) return `${days} рабочий день`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return `${days} рабочих дня`;
  }
  return `${days} рабочих дней`;
}

export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
