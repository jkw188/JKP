'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { registerAccountIssuesSchema, registerAccountSchema, type RegisterAccountInput, type RegisterResult } from '@jkp/contracts';
import { ArrowRight, Lock, Mail } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { api, ApiError, apiMessage } from '@/lib/api';

const fields = [
  { name: 'email', label: 'Email', type: 'email', autoComplete: 'username', placeholder: 'ten@vidu.vn' },
  { name: 'password', label: 'Mật khẩu', type: 'password', autoComplete: 'new-password', placeholder: 'Từ 12 đến 256 ký tự' },
  { name: 'confirmPassword', label: 'Xác nhận mật khẩu', type: 'password', autoComplete: 'new-password', placeholder: 'Nhập lại mật khẩu' },
] as const;

export function RegisterForm() {
  const router = useRouter();
  const submissionStarted = useRef(false);
  const [registered, setRegistered] = useState(false);
  const [visiblePasswords, setVisiblePasswords] = useState<Record<string, boolean>>({});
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
    <form onSubmit={submit} noValidate className="grid gap-3">
      {fields.map(({ name, label, type, autoComplete, placeholder }) => {
        const isPassword = type === 'password';
        const shown = Boolean(visiblePasswords[name]);
        return (
          <div key={name}>
            <label htmlFor={name} className="mb-1.5 block text-xs font-semibold text-[#f1f5fb]">
              {label}
            </label>
            <div className="auth-field">
              {isPassword
                ? <Lock size={17} aria-hidden="true" className="shrink-0" />
                : <Mail size={17} aria-hidden="true" className="shrink-0" />}
              <input
                id={name}
                type={isPassword && shown ? 'text' : type}
                autoComplete={autoComplete}
                placeholder={placeholder}
                required
                readOnly={isSubmitting || registered}
                aria-invalid={!!errors[name]}
                aria-describedby={errors[name] ? `${name}-error` : undefined}
                {...register(name)}
              />
              {isPassword && (
                <button
                  type="button"
                  aria-controls={name}
                  aria-pressed={shown}
                  onClick={() => setVisiblePasswords(prev => ({ ...prev, [name]: !prev[name] }))}
                  className="cursor-pointer border-0 bg-transparent text-xs font-semibold text-[#a6e3f7] hover:text-white"
                >
                  {shown ? 'Ẩn' : 'Hiện'}
                </button>
              )}
            </div>
            {errors[name] && (
              <p id={`${name}-error`} className="mt-1 text-xs text-[#e76f78]">
                {errors[name]?.message}
              </p>
            )}
          </div>
        );
      })}
      {errors.root && (
        <p role="alert" className="rounded-lg border border-[#e76f78]/35 bg-[#e76f78]/14 px-3.5 py-2 text-xs text-[#e76f78]">
          {errors.root.message}
        </p>
      )}
      {registered && (
        <p role="status" className="rounded-lg border border-[#2ecc8f]/35 bg-[#2ecc8f]/14 px-3.5 py-2 text-xs text-[#7eeac4]">
          Tạo tài khoản thành công.
        </p>
      )}
      <button
        type="submit"
        disabled={isSubmitting || registered}
        className="btn-cyan mt-3 h-[46px] w-full cursor-pointer rounded-full text-sm disabled:cursor-not-allowed disabled:opacity-60"
      >
        {isSubmitting ? 'Đang đăng ký…' : 'Đăng ký'} <ArrowRight size={16} aria-hidden="true" />
      </button>
    </form>
  );
}
