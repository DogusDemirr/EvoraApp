import { z } from 'zod';
const safeText = (value: string, multiline = false) => Array.from(value).every(char => { const code = char.codePointAt(0)!; return multiline && [9, 10, 13].includes(code) || code >= 32 && (code < 127 || code > 159); });
const cleanName = z.string().max(100, 'En fazla 100 karakter girin.').refine(s => safeText(s), 'Kontrol karakteri kullanmayın.').refine(s => s.trim().length > 0, 'Bu alan zorunludur.');
const text = (max: number, multiline = true) => z.string().max(max, `En fazla ${max} karakter girin.`).refine(s => safeText(s, multiline), 'Kontrol karakteri kullanmayın.');
// No parseFloat, exponent, thousands separators or silent rounding. At most 12 digits.
export function parseQuantity(value: string): number | null {
  const normalized = value.trim().replace(',', '.');
  if (!/^\d{1,9}(\.\d{1,3})?$/.test(normalized)) return null;
  const amount = Number(normalized);
  return amount >= 0.001 && amount <= 999999999.999 ? amount : null;
}
export const listFormSchema = z.object({ name: cleanName, description: text(500) });
export const itemFormSchema = z.object({ name: cleanName, quantity: z.string().refine(v => parseQuantity(v) !== null, '0,001–999999999,999 aralığında, en fazla 3 ondalıklı miktar girin.'), unit: text(20, false), note: text(500) });
export const optionalText = (value: string) => value.trim() || null;
