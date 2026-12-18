import Link from 'next/link';
import type { ButtonHTMLAttributes, ComponentProps } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

const buttonStyles = cva(
  'inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition-all outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60 disabled:active:scale-100',
  {
    variants: {
      variant: {
        primary: 'bg-teal-800 text-white shadow-xs hover:bg-teal-900 active:bg-teal-950',
        outline: 'border border-slate-300 bg-white text-slate-800 shadow-xs hover:border-teal-300 hover:bg-teal-50/60 hover:text-teal-950',
      },
    },
    defaultVariants: { variant: 'primary' },
  },
);

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof buttonStyles>;

export function Button({ className, variant, ...props }: ButtonProps) {
  return <button className={twMerge(clsx(buttonStyles({ variant }), className))} {...props} />;
}

type ButtonLinkProps = ComponentProps<typeof Link> & VariantProps<typeof buttonStyles>;

export function ButtonLink({ className, variant, ...props }: ButtonLinkProps) {
  return <Link className={twMerge(clsx(buttonStyles({ variant }), className))} {...props} />;
}
