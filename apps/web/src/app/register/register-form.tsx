'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { registerAccountIssuesSchema, registerAccountSchema, type RegisterAccountInput, type RegisterResult } from '@jkp/contracts';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { api, ApiError, apiMessage } from '@/lib/api';

const fields = [
  { name: 'email', label: 'Email', type: 'email', autoComplete: 'username' },
  { name: 'password', label: 'Mật khẩu', type: 'password', autoComplete: 'new-password' },
  { name: 'confirmPassword', label: 'Xác nhận mật khẩu', type: 'password', autoComplete: 'new-password' },
] as const;

export function RegisterForm() {
  const router = useRouter();
  const submissionStarted = useRef(false);
  const [registered, setRegistered] = useState(false);
  const { register, handleSubmit, reset, setError, formState: { errors, isSubmitting } } =
    useForm<RegisterAccountInput>({
      resolver: zodResolver(registerAccountSchema),
      defaultValues: { email: '', password: '', confirmPassword: '' },
    });

  const submit = handleSubmit(async input => {
    if (submissionStarted.current) return;
    submissionStarted.current = true;
    try {
      await api<RegisterResult>('/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
    } catch (error) {
      submissionStarted.current = false;
      if (error instanceof ApiError && error.status === 409 && error.field === 'email') {
        setError('email', { message: error.message });
        return;
      }
      if (error instanceof ApiError && error.status === 400) {
        const issues = registerAccountIssuesSchema.safeParse(error.issues);
        if (issues.success && issues.data.length) {
          for (const { field, message } of issues.data) setError(field, { message });
          return;
        }
      }
      setError('root', { message: apiMessage(error) });
      return;
    }
    reset({ email: input.email, password: '', confirmPassword: '' });
    setRegistered(true);
    router.replace('/login?registered=1');
  });

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      {fields.map(({ name, label, type, autoComplete }) => (
        <div key={name}>
          <label htmlFor={name} className="mb-2 block text-sm font-semibold">{label}</label>
          <input id={name} type={type} autoComplete={autoComplete} className="form-input" required
            readOnly={isSubmitting || registered} aria-invalid={!!errors[name]}
            aria-describedby={errors[name] ? `${name}-error` : undefined} {...register(name)} />
          {errors[name] && <p id={`${name}-error`} className="mt-1 text-sm text-red-700">{errors[name]?.message}</p>}
        </div>
      ))}
      {errors.root && <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">{errors.root.message}</p>}
      {registered && (
        <p role="status" className="rounded-md bg-teal-50 px-3 py-2 text-sm text-teal-900">
          Tạo tài khoản thành công.
        </p>
      )}
      <Button type="submit" disabled={isSubmitting || registered} className="w-full">
        {isSubmitting ? 'Đang đăng ký…' : 'Đăng ký'}
      </Button>
    </form>
  );
}
