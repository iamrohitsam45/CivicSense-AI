'use client';
import type { AuthResult } from '@civicsense/shared-types';
import { loginSchema, registerSchema } from '@civicsense/validation';
import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { Button, Field, Input, Select } from '@/components/ui';
import { api } from '@/lib/api';
import { homeFor, safeNext, useAuth } from '@/lib/auth-store';
import { Logo } from './theme-toggle';

type Register = z.input<typeof registerSchema>;
export function AuthForm({ mode }: { mode: 'login' | 'register' }) {
  const router = useRouter();
  const next = useSearchParams().get('next');
  const { status, user, signIn } = useAuth();
  const [failure, setFailure] = useState<string | null>(null);
  const isNew = mode === 'register';
  const { register, handleSubmit, formState } = useForm<Register>({
    resolver: zodResolver(isNew ? registerSchema : loginSchema) as never,
    defaultValues: isNew ? { name: '', email: '', password: '', language: 'en' } : ({ email: '', password: '' } as Register),
  });
  useEffect(() => {
    if (status === 'in') router.replace(safeNext(next, homeFor(user?.role)));
  }, [status, user, next, router]);

  const submit = handleSubmit(async (v) => {
    setFailure(null);
    try {
      signIn(await api<AuthResult>(`/auth/${mode}`, { json: v }));
    } catch (e) {
      setFailure((e as Error).message);
    }
  });
  const e = formState.errors;
  const other = next ? `?next=${encodeURIComponent(next)}` : '';
  return (
    <main className="mx-auto grid min-h-dvh max-w-md content-center gap-7 px-5 py-10">
      <Link href="/" className="justify-self-start"><Logo /></Link>
      <h1 className="text-4xl">{isNew ? 'Create your account' : 'Log in'}</h1>
      <form onSubmit={submit} noValidate className="grid gap-5">
        {isNew && <Field label="Name" error={e.name?.message}>{(a) => <Input {...a} autoComplete="name" {...register('name')} />}</Field>}
        <Field label="Email" error={e.email?.message}>{(a) => <Input {...a} type="email" autoComplete="email" {...register('email')} />}</Field>
        <Field label="Password" error={e.password?.message} hint={isNew ? 'At least 10 characters, with a letter and a number.' : undefined}>
          {(a) => <Input {...a} type="password" autoComplete={isNew ? 'new-password' : 'current-password'} {...register('password')} />}
        </Field>
        {isNew && (
          <Field label="Preferred language" hint="Used for AI drafts and the assistant.">
            {(a) => <Select {...a} {...register('language')}><option value="en">English</option><option value="kn">ಕನ್ನಡ</option><option value="hi">हिन्दी</option></Select>}
          </Field>
        )}
        {failure && <p role="alert" className="rounded-lg border border-critical p-3">{failure}</p>}
        <Button type="submit" size="lg" busy={formState.isSubmitting}>{isNew ? 'Create account' : 'Log in'}</Button>
      </form>
      <p>{isNew ? 'Already registered? ' : 'New here? '}<Link className="font-semibold underline" href={isNew ? `/login${other}` : `/register${other}`}>{isNew ? 'Log in' : 'Create an account'}</Link></p>
    </main>
  );
}
