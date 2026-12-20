'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { loginSchema, type LoginInput, type SessionUser } from '@jkp/contracts';
import { Glyph } from '@/components/ui/glyph';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { api, apiMessage } from '@/lib/api';

export function LoginForm() {
  const router = useRouter();
  const [showPassword, setShowPassword] = useState(false);
  const { register, handleSubmit, clearErrors, setError, formState: { errors, isSubmitting } } =
    useForm<LoginInput>({ resolver: zodResolver(loginSchema), defaultValues: { email: '', password: '' } });

  const submit = handleSubmit(async credentials => {
    clearErrors('root');
    try {
      await api<SessionUser>('/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(credentials),
      });
      router.replace('/dashboard');
      router.refresh();
    } catch (error) {
      setError('root', { message: apiMessage(error) });
    }
  });

  return (
    <form onSubmit={submit} noValidate className="grid gap-2">
      <div>
        <label htmlFor="email" className="mb-2 mt-1.5 block font-semibold text-[#f1f5fb]">
          Email
        </label>
        <div className="auth-field">
          <Glyph name="mail" />
          <input
            id="email"
            type="email"
            autoComplete="username"
            placeholder="ten@vidu.vn"
            aria-invalid={!!errors.email}
            aria-describedby={errors.email ? 'email-error' : undefined}
            {...register('email')}
          />
        </div>
        {errors.email && (
          <p id="email-error" className="mt-1 text-xs text-[#e76f78]">
            {errors.email.message}
          </p>
        )}
      </div>
      <div>
        <label htmlFor="password" className="mb-2 mt-1.5 block font-semibold text-[#f1f5fb]">
          Mật khẩu
        </label>
        <div className="auth-field">
          <Glyph name="lock" />
          <input
            id="password"
            type={showPassword ? 'text' : 'password'}
            autoComplete="current-password"
            placeholder="Nhập mật khẩu"
            aria-invalid={!!errors.password}
            aria-describedby={errors.password ? 'password-error' : undefined}
            {...register('password')}
          />
          <button
            type="button"
            aria-controls="password"
            aria-pressed={showPassword}
            onClick={() => setShowPassword(value => !value)}
            className="cursor-pointer border-0 bg-transparent text-[13px] font-semibold text-[#a6e3f7] hover:text-white"
          >
            {showPassword ? 'Ẩn' : 'Hiện'}
          </button>
        </div>
        {errors.password && (
          <p id="password-error" className="mt-1 text-xs text-[#e76f78]">
            {errors.password.message}
          </p>
        )}
      </div>
      {errors.root && (
        <p role="alert" className="rounded-lg border border-[#e76f78]/35 bg-[#e76f78]/14 px-3.5 py-2 text-xs text-[#e76f78]">
          {errors.root.message}
        </p>
      )}
      <button
        type="submit"
        disabled={isSubmitting}
        className="btn-cyan mt-4 h-[46px] w-full cursor-pointer rounded-full text-sm disabled:cursor-not-allowed disabled:opacity-60"
      >
        {isSubmitting ? 'Đang đăng nhập…' : 'Đăng nhập'} <Glyph name="arrow" />
      </button>
    </form>
  );
}
