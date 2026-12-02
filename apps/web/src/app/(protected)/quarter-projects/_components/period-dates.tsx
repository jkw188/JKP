function CalendarDate({ date }: { date: string }) {
  const [year, month, day] = date.split('-');
  return <time dateTime={date}>{day}/{month}/{year}</time>;
}

export function PeriodDates({ startDate, endDate }: { startDate: string; endDate: string }) {
  return <span className="whitespace-nowrap"><CalendarDate date={startDate} /> – <CalendarDate date={endDate} /></span>;
}
