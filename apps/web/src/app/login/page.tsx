import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Brand } from '@/components/brand';
import { getSession } from '@/lib/session';
import { LoginForm } from './login-form';

export const metadata: Metadata = { title: 'Đăng nhập' };

export default async function LoginPage() {
  if (await getSession()) redirect('/dashboard');

  return (
    <main className="mx-auto grid min-h-screen max-w-300 content-center items-center gap-8 px-6 py-12 md:grid-cols-[1fr_440px] md:gap-12 md:px-12">
      <div className="self-center">
        <Brand />
        <h1 className="mt-6 max-w-md text-4xl font-bold tracking-tight md:mt-10 md:text-5xl">
          Đăng nhập JKP
        </h1>
      </div>
      <section aria-label="Biểu mẫu đăng nhập" className="rounded-2xl border border-teal-950/10 bg-white p-6 shadow-sm sm:p-9">
        <LoginForm />
      </section>
    </main>
  );
}
