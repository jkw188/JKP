import type { Metadata } from 'next';
import { renderTrackingSheetPage, type TrackingSearchParams } from '../_components/render-tracking-page';

export const metadata: Metadata = { title: 'Weekly — Theo dõi kế hoạch' };

export default function WeeklyTrackingPage({ searchParams }: { searchParams: Promise<TrackingSearchParams> }) {
  return renderTrackingSheetPage('WEEK', searchParams);
}
