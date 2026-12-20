import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { BrandWordmark } from '@/components/brand';
import { CityParticles } from '@/components/city-particles';
import { getSession } from '@/lib/session';
import { RegisterForm } from './register-form';

export const metadata: Metadata = { title: 'Đăng ký tài khoản' };

export default async function RegisterPage() {
  if (await getSession()) redirect('/dashboard');

  return (
    <main className="auth-stage">
      <div className="auth-panel">
        <section aria-label="Biểu mẫu đăng ký" className="auth-form-col">
          <div className="mb-5">
            <BrandWordmark showSub />
          </div>
          <h1 className="text-[clamp(24px,2.25vw,32px)] font-bold leading-tight tracking-[-0.04em] text-[#f1f5fb]">
            Tạo tài khoản
          </h1>
          <p className="mt-1.5 text-sm text-[#b0bfd9]">
            Đăng ký bằng email để bắt đầu sử dụng JiKang.
          </p>
          <div className="mt-5">
            <RegisterForm />
          </div>
          <p className="mt-5 text-center text-xs text-[#b0bfd9]">
            Đã có tài khoản?{' '}
            <Link href="/login" className="font-semibold text-[#a6e3f7] hover:underline">
              Đăng nhập
            </Link>
          </p>
        </section>
        <figure className="auth-photo">
          <CityParticles />
          <figcaption>
            Mỗi ngày một bước.<br />
            <span>Tiến gần mục tiêu.</span>
          </figcaption>
        </figure>
      </div>
    </main>
  );
}
