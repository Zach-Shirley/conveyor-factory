const UNITS = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc'];
// Big-number formatting: 999, 1.23K, 45.6M ...
export function fmt(n, dec = 0) {
  if (!isFinite(n)) return '∞';
  const neg = n < 0; n = Math.abs(n);
  let s;
  if (n < 1000) s = dec && n < 100 && n % 1 ? n.toFixed(n < 10 ? dec : Math.min(dec, 1)) : Math.floor(n).toString();
  else {
    let k = Math.min(UNITS.length - 1, Math.floor(Math.log10(n) / 3));
    let v = n / Math.pow(1000, k);
    if (v >= 999.5 && k < UNITS.length - 1) { k++; v /= 1000; }
    s = (v < 10 ? v.toFixed(2) : v < 100 ? v.toFixed(1) : Math.floor(v).toString()) + UNITS[k];
  }
  return (neg ? '-' : '') + s;
}
export function fmtTime(sec) {
  sec = Math.max(0, Math.floor(sec));
  const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
  if (h) return `${h}h ${m}m`;
  if (m) return `${m}m ${s}s`;
  return `${s}s`;
}
