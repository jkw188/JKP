import Link from 'next/link';
import type { ButtonHTMLAttributes, ComponentProps } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

const buttonStyles = cva(
  'inline-flex min-h-8 cursor-pointer items-center justify-center gap-1.5 rounded-[4px] px-3.5 text-xs font-semibold transition-all outline-none focus-visible:ring-2 focus-visible:ring-[#64c5eb]/60 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-55 disabled:active:scale-100',
  {
    variants: {
      variant: {
        primary:
          'btn-cyan border border-[#a6e3f7]/35 bg-gradient-to-r from-[#77e7ff] to-[#44bcff] font-bold text-[#0e1e30] shadow-[0_3px_12px_rgba(60,168,214,0.25)] hover:brightness-108',
        outline:
          'btn-slate border border-[#414b69] bg-[#262d46] text-[#a2b0cc] hover:border-[#64c5eb]/50 hover:bg-[#262f48] hover:text-white',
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
