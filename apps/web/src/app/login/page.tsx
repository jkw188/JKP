import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Brand } from '@/components/brand';
import { getSession } from '@/lib/session';
import { LoginForm } from './login-form';

export const metadata: Metadata = { title: 'Đăng nhập' };

export default async function LoginPage({ searchParams }: PageProps<'/login'>) {
  if (await getSession()) redirect('/dashboard');
  const { registered } = await searchParams;

  return (
    <main className="mx-auto grid min-h-screen max-w-300 content-center items-center gap-8 px-6 py-12 md:grid-cols-[1fr_440px] md:gap-12 md:px-12">
      <div className="self-center">
        <Brand />
        <h1 className="mt-6 max-w-md text-4xl font-bold tracking-tight md:mt-10 md:text-5xl">
          Đăng nhập JKP
        </h1>
      </div>
      <section aria-label="Biểu mẫu đăng nhập" className="rounded-2xl border border-teal-950/10 bg-white p-6 shadow-sm sm:p-9">
        {registered === '1' && (
          <p role="status" className="mb-5 rounded-md bg-teal-50 px-3 py-2 text-sm text-teal-900">
            Tạo tài khoản thành công. Bạn có thể đăng nhập ngay.
          </p>
        )}
        <LoginForm />
        <p className="mt-5 text-center text-sm">
          Chưa có tài khoản? <Link href="/register" className="font-semibold text-teal-800 underline">Đăng ký</Link>
        </p>
      </section>
    </main>
  );
}
