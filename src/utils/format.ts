export const formatIDR = (val: number): string =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 })
    .format(val)
    .replace('IDR', 'Rp')
    .trim();

export const formatNumber = (val: number): string => new Intl.NumberFormat('id-ID').format(val);
