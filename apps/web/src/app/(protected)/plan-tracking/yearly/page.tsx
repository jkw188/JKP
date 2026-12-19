import type { Metadata } from 'next';
import { renderTrackingSheetPage, type TrackingSearchParams } from '../_components/render-tracking-page';

export const metadata: Metadata = { title: 'Yearly — Theo dõi kế hoạch' };

export default function YearlyTrackingPage({ searchParams }: { searchParams: Promise<TrackingSearchParams> }) {
  return renderTrackingSheetPage('YEAR', searchParams);
}
