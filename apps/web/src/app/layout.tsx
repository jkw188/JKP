import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'JiKang Productivity', template: '%s | JiKang Productivity' },
  description: 'Không gian quản lý công việc cá nhân của JiKang.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="vi"><body>{children}</body></html>;
}
