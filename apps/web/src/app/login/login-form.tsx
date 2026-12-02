'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { loginSchema, type LoginInput, type SessionUser } from '@jkp/contracts';
import { ArrowRight } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { api, apiMessage } from '@/lib/api';

export function LoginForm() {
  const router = useRouter();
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
    <form onSubmit={submit} noValidate className="space-y-5">
      <div>
        <label htmlFor="email" className="mb-2 block text-sm font-semibold">Email</label>
        <input id="email" type="email" autoComplete="username" className="form-input"
          placeholder="ten@vidu.vn" aria-invalid={!!errors.email}
          aria-describedby={errors.email ? 'email-error' : undefined} {...register('email')} />
        {errors.email && <p id="email-error" className="mt-1 text-sm text-red-700">{errors.email.message}</p>}
      </div>
      <div>
        <label htmlFor="password" className="mb-2 block text-sm font-semibold">Mật khẩu</label>
        <input id="password" type="password" autoComplete="current-password" className="form-input"
          aria-invalid={!!errors.password} aria-describedby={errors.password ? 'password-error' : undefined}
          {...register('password')} />
        {errors.password && <p id="password-error" className="mt-1 text-sm text-red-700">{errors.password.message}</p>}
      </div>
      {errors.root && <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">{errors.root.message}</p>}
      <Button type="submit" disabled={isSubmitting} className="w-full">
        {isSubmitting ? 'Đang đăng nhập…' : 'Đăng nhập'} <ArrowRight size={16} aria-hidden="true" />
      </Button>
    </form>
  );
}
