import type { Metadata } from 'next';
import { JetBrains_Mono, Plus_Jakarta_Sans } from 'next/font/google';
import type { ReactNode } from 'react';
import { ToastProvider } from '@/components/ui/toast';
import './globals.css';
import './dashboard.css';

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin', 'vietnamese'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-plus-jakarta',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin', 'vietnamese'],
  weight: ['500', '600', '700'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

const faviconSvg =
  "data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%2232%22%20height%3D%2232%22%20viewBox%3D%220%200%2032%2032%22%20fill%3D%22none%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%3E%3Crect%20width%3D%2232%22%20height%3D%2232%22%20rx%3D%229%22%20fill%3D%22%23203654%22%2F%3E%3Cg%20stroke-width%3D%222%22%3E%3Cpath%20d%3D%22M5%2021l11%205%2011-5%22%20stroke%3D%22%23419edb%22%2F%3E%3Cpath%20d%3D%22M5%2016l11%205%2011-5%22%20stroke%3D%22%2364c5eb%22%2F%3E%3Cpath%20d%3D%22m5%2011%2011-5%2011%205-11%205z%22%20stroke%3D%22%23a6e3f7%22%20fill%3D%22%2342a7d6%22%2F%3E%3C%2Fg%3E%3C%2Fsvg%3E";

export const metadata: Metadata = {
  title: { default: 'JiKang Productivity', template: '%s | JiKang Productivity' },
  description: 'Không gian quản lý công việc cá nhân của JiKang.',
  icons: { icon: faviconSvg },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="vi" className={`${plusJakartaSans.variable} ${jetbrainsMono.variable} dark`}>
      <body>
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
