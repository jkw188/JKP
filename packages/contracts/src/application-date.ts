export const applicationTimeZone = 'Asia/Ho_Chi_Minh';

const formatter = new Intl.DateTimeFormat('en', {
  timeZone: applicationTimeZone, year: 'numeric', month: '2-digit', day: '2-digit',
});

export function applicationDate(now = new Date()): string {
  const { year, month, day } = Object.fromEntries(
    formatter.formatToParts(now).map(({ type, value }) => [type, value]),
  );
  return `${year.padStart(4, '0')}-${month}-${day}`;
}
