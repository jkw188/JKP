import type { Metadata } from 'next';
import { renderTrackingSheetPage, type TrackingSearchParams } from '../_components/render-tracking-page';

export const metadata: Metadata = { title: 'Daily — Theo dõi kế hoạch' };

export default function DailyTrackingPage({ searchParams }: { searchParams: Promise<TrackingSearchParams> }) {
  return renderTrackingSheetPage('DAY', searchParams);
}
