export const formatIDR = (val: number): string =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 })
    .format(val)
    .replace('IDR', 'Rp')
    .trim();

/** Angka singkat untuk sumbu grafik: 1.500.000 menjadi "1,5 jt". */
export const formatShort = (val: number): string => {
  const [div, unit] = Math.abs(val) >= 1e9 ? [1e9, ' M'] : Math.abs(val) >= 1e6 ? [1e6, ' jt'] : Math.abs(val) >= 1e3 ? [1e3, ' rb'] : [1, ''];
  return `${new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 }).format(val / div)}${unit}`;
};

export const formatNumber = (val: number): string => new Intl.NumberFormat('id-ID').format(val);
