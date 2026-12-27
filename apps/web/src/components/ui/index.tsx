'use client';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { LoaderCircle, X } from 'lucide-react';
import { type ComponentProps, type ReactNode, useId } from 'react';
import { cn } from '@/lib/utils';

export const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 rounded-lg font-semibold transition-colors disabled:opacity-55 disabled:cursor-not-allowed whitespace-nowrap [&_svg]:size-[1.1em] [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        primary: 'bg-brand text-brand-ink hover:bg-[color-mix(in_oklab,var(--brand),black_14%)]',
        secondary: 'border bg-surface text-ink hover:bg-raised',
        ghost: 'text-ink hover:bg-raised',
        danger: 'bg-[#be123c] text-white hover:bg-[#9f1239]',
      },
      size: { sm: 'h-9 px-3 text-[0.95rem]', md: 'h-11 px-4', lg: 'h-13 px-6 text-lg', icon: 'size-11' },
    },
    defaultVariants: { variant: 'primary', size: 'md' },
  },
);
export function Button({ className, variant, size, asChild, busy, children, disabled, type, ...p }: ComponentProps<'button'> & VariantProps<typeof buttonVariants> & { asChild?: boolean; busy?: boolean }) {
  if (asChild) return <Slot className={cn(buttonVariants({ variant, size }), className)} {...p}>{children}</Slot>;
  return (
    <button type={type ?? 'button'} className={cn(buttonVariants({ variant, size }), className)} disabled={disabled || busy} aria-busy={busy || undefined} {...p}>
      {busy && <LoaderCircle className="animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

const field = 'w-full rounded-lg border bg-surface text-ink px-3 placeholder:text-muted disabled:opacity-60 aria-invalid:border-critical';
export const Input = ({ className, ...p }: ComponentProps<'input'>) => <input className={cn(field, 'h-11', className)} {...p} />;
export const Textarea = ({ className, ...p }: ComponentProps<'textarea'>) => <textarea className={cn(field, 'min-h-28 py-2', className)} {...p} />;
export const Select = ({ className, ...p }: ComponentProps<'select'>) => <select className={cn(field, 'h-11', className)} {...p} />;

export function Field({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: (a: { id: string; 'aria-invalid': boolean; 'aria-describedby'?: string }) => ReactNode }) {
  const id = useId();
  const note = error ?? hint;
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="font-semibold">{label}</label>
      {children({ id, 'aria-invalid': Boolean(error), 'aria-describedby': note ? `${id}-note` : undefined })}
      {note && <p id={`${id}-note`} role={error ? 'alert' : undefined} className={cn('text-[0.95rem]', error ? 'text-critical' : 'text-muted')}>{note}</p>}
    </div>
  );
}

export const Card = ({ className, ...p }: ComponentProps<'section'>) => <section className={cn('rounded-xl border bg-surface p-5', className)} {...p} />;
export const Skeleton = ({ className }: { className?: string }) => <div aria-hidden className={cn('animate-pulse rounded-lg bg-raised', className)} />;

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="grid justify-items-start gap-2 rounded-xl border border-dashed p-6">
      <h3 className="text-lg">{title}</h3>
      {children && <p className="max-w-prose text-muted">{children}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
export function ErrorNote({ error, retry }: { error: unknown; retry?: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-critical p-4">
      <p>{(error as Error)?.message ?? 'This could not be loaded.'}</p>
      {retry && <Button size="sm" variant="secondary" onClick={retry}>Try again</Button>}
    </div>
  );
}

export function Dialog({ open, onOpenChange, title, description, children }: { open: boolean; onOpenChange: (o: boolean) => void; title: string; description?: string; children: ReactNode }) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-[#050a1c]/70" />
        <DialogPrimitive.Content aria-describedby={description ? undefined : ''} className="fixed inset-x-3 top-1/2 z-50 mx-auto max-h-[88dvh] max-w-lg -translate-y-1/2 overflow-y-auto rounded-2xl border bg-surface p-6 shadow-2xl">
          <DialogPrimitive.Title className="pr-10 text-xl">{title}</DialogPrimitive.Title>
          {description && <DialogPrimitive.Description className="mt-1 text-muted">{description}</DialogPrimitive.Description>}
          <DialogPrimitive.Close className="absolute right-3 top-3 grid size-11 place-items-center rounded-lg hover:bg-raised" aria-label="Close"><X className="size-5" /></DialogPrimitive.Close>
          <div className="mt-5">{children}</div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
