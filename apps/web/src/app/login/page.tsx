import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { BrandWordmark } from '@/components/brand';
import { CityParticles } from '@/components/city-particles';
import { getSession } from '@/lib/session';
import { LoginForm } from './login-form';

export const metadata: Metadata = { title: 'Đăng nhập' };

export default async function LoginPage({ searchParams }: PageProps<'/login'>) {
  if (await getSession()) redirect('/dashboard');
  const { registered } = await searchParams;

  return (
    <main className="auth-stage">
      <div className="auth-panel">
        <figure className="auth-photo">
          <CityParticles />
          <figcaption>
            Mỗi ngày một bước.<br />
            <span>Tiến gần mục tiêu.</span>
          </figcaption>
        </figure>
        <section aria-label="Biểu mẫu đăng nhập" className="auth-form-col">
          <div className="mb-[30px]">
            <BrandWordmark showSub />
          </div>
          <h1 className="text-[clamp(24px,2.25vw,32px)] font-bold leading-tight tracking-[-0.04em] text-[#f1f5fb]">
            Chào mừng trở lại
          </h1>
          <p className="mt-2 text-[#b0bfd9]">
            Đăng nhập để tiếp tục kế hoạch hôm nay.
          </p>
          {registered === '1' && (
            <p role="status" className="mt-4 rounded-lg border border-[#2ecc8f]/35 bg-[#2ecc8f]/14 px-3.5 py-2.5 text-xs font-medium text-[#7eeac4]">
              Tạo tài khoản thành công. Bạn có thể đăng nhập ngay.
            </p>
          )}
          <div className="mt-5">
            <LoginForm />
          </div>
          <p className="mt-5 text-center text-[#b0bfd9]">
            Chưa có tài khoản?{' '}
            <Link href="/register" className="font-semibold text-[#a6e3f7] hover:underline">
              Đăng ký
            </Link>
          </p>
        </section>
      </div>
    </main>
  );
}
