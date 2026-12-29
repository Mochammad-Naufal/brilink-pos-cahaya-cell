// Tanggal operasional memakai zona waktu Jakarta (sama dengan server).
const TZ = 'Asia/Jakarta';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });

/** Hari ini dalam bentuk YYYY-MM-DD (Jakarta). */
export const todayIso = (): string => fmt.format(new Date());
/** Tanggal Jakarta (YYYY-MM-DD) dari sebuah waktu. */
export const isoDay = (at: Date): string => fmt.format(at);
export const addDays = (iso: string, n: number): string => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
/** Sapaan sesuai jam Jakarta. */
export const greeting = (now = new Date()): string => {
  const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hourCycle: 'h23' }).format(now));
  return h >= 4 && h < 11 ? 'Selamat Pagi' : h >= 11 && h < 15 ? 'Selamat Siang' : h >= 15 && h < 18 ? 'Selamat Sore' : 'Selamat Malam';
};
/** "11 Okt 2026" dari YYYY-MM-DD. */
export const longDate = (iso: string): string => {
  const [y, m, d] = iso.split('-').map(Number);
  return `${String(d).padStart(2, '0')} ${MONTHS[m - 1]} ${y}`;
};
/** "04 Okt - 11 Okt 2026" */
export const rangeLabel = (from: string, to: string): string => {
  const [fy, fm, fd] = from.split('-').map(Number);
  const head = `${String(fd).padStart(2, '0')} ${MONTHS[fm - 1]}${fy !== Number(to.slice(0, 4)) ? ` ${fy}` : ''}`;
  return from === to ? longDate(to) : `${head} - ${longDate(to)}`;
};
