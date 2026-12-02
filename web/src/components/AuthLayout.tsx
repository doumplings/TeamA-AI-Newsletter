// written by: Kim Seng Srun
// tested by: Derek Oum
// debugged by: Likheng Yeo
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Logo } from './ui';

export function AuthLayout({ title, subtitle, children, footer, step }: { title: string; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode; step?: string }) {
  return (
    <div className="flex min-h-screen flex-col items-center px-4 py-10">
      <Link to="/" aria-label="Home"><Logo /></Link>
      <div className="mt-10 w-full max-w-md rounded-lg border border-rule bg-white p-6 sm:p-8">
        {step && <p className="mb-2 text-sm font-semibold text-ink-mute">{step}</p>}
        <h1 className="text-title">{title}</h1>
        {subtitle && <p className="mt-2 text-sm leading-relaxed text-ink-mute">{subtitle}</p>}
        <div className="mt-6">{children}</div>
      </div>
      {footer && <div className="mt-6 text-sm text-ink-mute">{footer}</div>}
    </div>
  );
}
