'use client';
import type { Language, UserDto } from '@civicsense/shared-types';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button, Card, Dialog, Field, Input, Select } from '@/components/ui';
import { api, download } from '@/lib/api';
import { useAuth } from '@/lib/auth-store';

export default function Page() {
  const { user, setUser } = useAuth();
  const [name, setName] = useState(user!.name);
  const [language, setLanguage] = useState<Language>(user!.language);
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '' });
  const [removing, setRemoving] = useState(false);
  const [confirm, setConfirm] = useState('');
  const run = async (f: () => Promise<unknown>, done: string) => {
    try { await f(); toast.success(done); return true; } catch (e) { toast.error((e as Error).message); return false; }
  };
  // A full page load drops every cached response, and avoids racing the sign-in redirect.
  const leave = () => window.location.assign('/');
  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <div><h1 className="text-3xl">Profile</h1><p className="text-muted">{user!.email}, {user!.role.replaceAll('_', ' ').toLowerCase()}{user!.department && `, ${user!.department.name}`}</p></div>
      <Card><h2 className="mb-4 text-xl">Your details</h2>
        <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void run(async () => setUser(await api<UserDto>('/users/me', { method: 'PATCH', json: { name, language } })), 'Details saved'); }}>
          <Field label="Name">{(a) => <Input {...a} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
          <Field label="Language" hint="Used for AI drafts and the assistant.">{(a) => <Select {...a} value={language} onChange={(e) => setLanguage(e.target.value as Language)}><option value="en">English</option><option value="kn">ಕನ್ನಡ</option><option value="hi">हिन्दी</option></Select>}</Field>
          <Button type="submit" className="justify-self-start">Save details</Button>
        </form>
      </Card>
      <Card><h2 className="mb-4 text-xl">Password</h2>
        <form className="grid gap-4" onSubmit={async (e) => { e.preventDefault(); if (await run(() => api('/users/me', { method: 'PATCH', json: pw }), 'Password changed. Other devices were signed out.')) setPw({ currentPassword: '', newPassword: '' }); }}>
          <Field label="Current password">{(a) => <Input {...a} type="password" autoComplete="current-password" required value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} />}</Field>
          <Field label="New password" hint="At least 10 characters, with a letter and a number.">{(a) => <Input {...a} type="password" autoComplete="new-password" required minLength={10} value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} />}</Field>
          <Button type="submit" variant="secondary" className="justify-self-start">Change password</Button>
        </form>
      </Card>
      <Card><h2 className="mb-2 text-xl">Your data</h2><p className="text-muted">Download everything held about you, or delete your account. Submitted reports stay as anonymous records.</p>
        <div className="mt-4 flex flex-wrap gap-3"><Button variant="secondary" onClick={() => run(() => download('/users/me/export', 'civicsense-export.json'), 'Export downloaded')}>Download my data</Button>{user!.role === 'CITIZEN' && <Button variant="danger" onClick={() => setRemoving(true)}>Delete my account</Button>}</div>
      </Card>
      <Button variant="secondary" size="lg" onClick={async () => { await api('/auth/logout', { json: {} }).catch(() => undefined); leave(); }}>Log out</Button>
      <Dialog open={removing} onOpenChange={setRemoving} title="Delete my account" description="This cannot be undone. Drafts and unattached photos are erased.">
        <form className="grid gap-4" onSubmit={async (e) => { e.preventDefault(); if (await run(() => api('/users/me', { method: 'DELETE', json: { password: confirm } }), 'Account deleted')) leave(); }}>
          <Field label="Password">{(a) => <Input {...a} type="password" autoComplete="current-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} />}</Field><Button type="submit" variant="danger">Delete my account</Button>
        </form>
      </Dialog>
    </div>
  );
}
