export const applicationTimeZone = 'Asia/Ho_Chi_Minh';

export function calendarDateFormatter(timeZone: string) {
  const formatter = new Intl.DateTimeFormat('en', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  });

  return (now: Date): string => {
    const { year, month, day } = Object.fromEntries(
      formatter.formatToParts(now).map(({ type, value }) => [type, value]),
    );
    return `${year.padStart(4, '0')}-${month}-${day}`;
  };
}

const formatApplicationDate = calendarDateFormatter(applicationTimeZone);

export function applicationDate(now = new Date()): string {
  return formatApplicationDate(now);
}
