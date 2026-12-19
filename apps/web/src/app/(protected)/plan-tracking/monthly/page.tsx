import type { Metadata } from 'next';
import { renderTrackingSheetPage, type TrackingSearchParams } from '../_components/render-tracking-page';

export const metadata: Metadata = { title: 'Monthly — Theo dõi kế hoạch' };

export default function MonthlyTrackingPage({ searchParams }: { searchParams: Promise<TrackingSearchParams> }) {
  return renderTrackingSheetPage('MONTH', searchParams);
}
