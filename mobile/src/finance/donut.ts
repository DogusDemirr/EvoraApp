// Floating point is only used for drawing; money labels remain exact API strings.
export function donutSegments(values: string[]) {
  const numbers = values.map(Number);
  if (numbers.some(value => !Number.isFinite(value) || value < 0)) return [];
  const total = numbers.reduce((sum, value) => sum + value, 0);
  if (!Number.isFinite(total) || total <= 0) return [];
  let offset = 0;
  return numbers.map(value => {
    const fraction = value / total;
    const segment = { fraction, offset }; offset += fraction;
    return segment;
  });
}
const keys = ['GROCERIES', 'BILLS', 'TRANSPORT', 'RENT', 'INTERNET', 'FUEL', 'DUES', 'OTHER'];
const palette = {
  light: ['#087F8C', '#2563EB', '#C56A12', '#8055C7', '#BC3971', '#607D28', '#337DAB', '#6B7280'],
  dark: ['#42CDBB', '#72A9FF', '#F3B657', '#BE9BFA', '#F48DB4', '#ACCB70', '#72C4E7', '#A7B4C4'],
};
export function categoryColor(key: string, dark: boolean) {
  let index = keys.indexOf(key);
  if (index < 0) index = [...key].reduce((hash, char) => (hash * 31 + char.charCodeAt(0)) >>> 0, 0) % keys.length;
  return palette[dark ? 'dark' : 'light'][index];
}
