import type { Metadata } from 'next';
import { renderTrackingSheetPage, type TrackingSearchParams } from '../_components/render-tracking-page';

export const metadata: Metadata = { title: 'Triennially — Theo dõi kế hoạch' };

export default function TrienniallyTrackingPage({ searchParams }: { searchParams: Promise<TrackingSearchParams> }) {
  return renderTrackingSheetPage('TRIENNIALLY', searchParams);
}
