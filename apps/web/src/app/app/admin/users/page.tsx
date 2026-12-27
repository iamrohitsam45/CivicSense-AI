'use client';
import { ROLES, type Role, type UserDto } from '@civicsense/shared-types';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button, Dialog, ErrorNote, Field, Input, Select, Skeleton } from '@/components/ui';
import { Pager } from '@/features/complaints/complaint-list';
import { api, apiFull, qs } from '@/lib/api';
import { useAuth } from '@/lib/auth-store';

const LABEL: Record<Role, string> = { CITIZEN: 'Citizen', ADMIN: 'Administrator', FIELD_WORKER: 'Field worker', SUPER_ADMIN: 'Super administrator' };
type Edit = { id?: string; name: string; email: string; password: string; role: Role; departmentId: string; isActive: boolean };
export default function Page() {
  const me = useAuth((s) => s.user);
  const qc = useQueryClient();
  const [f, setF] = useState({ role: '', q: '' });
  const [page, setPage] = useState(1);
  const [edit, setEdit] = useState<Edit | null>(null);
  const [busy, setBusy] = useState(false);
  const query = qs({ ...f, page });
  const q = useQuery({ queryKey: ['users', query], queryFn: () => apiFull<UserDto[]>(`/admin/users${query}`), placeholderData: keepPreviousData });
  const depts = useQuery({ queryKey: ['departments'], queryFn: () => api<{ id: string; name: string }[]>('/public/departments') });
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!edit) return;
    setBusy(true);
    try {
      const { id, name, email, password, role, departmentId, isActive } = edit;
      if (id) await api(`/admin/users/${id}`, { method: 'PATCH', json: { role, isActive, departmentId: departmentId || null } });
      else await api('/admin/users', { json: { name, email, password, role, ...(departmentId ? { departmentId } : {}) } });
      toast.success(id ? 'Account updated' : 'Account created');
      setEdit(null);
      void qc.invalidateQueries({ queryKey: ['users'] });
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="grid gap-5">
      <header className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-3xl">Users</h1><Button onClick={() => setEdit({ name: '', email: '', password: '', role: 'FIELD_WORKER', departmentId: '', isActive: true })}>Create account</Button></header>
      <div className="flex flex-wrap gap-2"><Input type="search" className="max-w-xs" aria-label="Search name or email" placeholder="Name or email" value={f.q} onChange={(e) => { setF({ ...f, q: e.target.value }); setPage(1); }} /><Select className="w-auto" aria-label="Role" value={f.role} onChange={(e) => { setF({ ...f, role: e.target.value }); setPage(1); }}><option value="">Every role</option>{ROLES.map((r) => <option key={r} value={r}>{LABEL[r]}</option>)}</Select></div>
      {q.isPending ? <Skeleton className="h-96" /> : q.isError ? <ErrorNote error={q.error} /> : <>
        <div className="relative overflow-x-auto rounded-xl border bg-surface" tabIndex={0} role="region" aria-label="Users table"><table className="w-full min-w-[720px]"><thead className="text-left text-muted"><tr>{['Name', 'Role', 'Department', 'Access', ''].map((h) => <th key={h} scope="col" className="px-4 py-3 font-semibold">{h || <span className="sr-only">Actions</span>}</th>)}</tr></thead><tbody>{q.data.data.map((u) => <tr key={u.id} className="border-t"><td className="px-4 py-3"><strong>{u.name}</strong><br /><span className="text-muted">{u.email}</span></td><td className="px-4">{LABEL[u.role]}</td><td className="px-4">{u.department?.name ?? 'None'}</td><td className="px-4">{u.isActive ? 'Active' : 'Suspended'}</td><td className="px-4">{u.id !== me?.id && <Button size="sm" variant="secondary" aria-label={`Edit ${u.name}`} onClick={() => setEdit({ id: u.id, name: u.name, email: u.email, password: '', role: u.role, departmentId: u.department?.id ?? '', isActive: u.isActive })}>Edit</Button>}</td></tr>)}</tbody></table></div>
        <Pager page={page} pages={q.data.meta?.totalPages ?? 1} onPage={setPage} /></>}
      <Dialog open={edit !== null} onOpenChange={() => setEdit(null)} title={edit?.id ? `Edit ${edit.name}` : 'Create account'} description={edit?.id ? 'Changing the role or suspending access signs the person out at once.' : 'Share the password through a safe channel and ask them to change it.'}>
        {edit && <form className="grid gap-4" onSubmit={save}>
          {!edit.id && <><Field label="Name">{(a) => <Input {...a} required minLength={2} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />}</Field><Field label="Email">{(a) => <Input {...a} type="email" required value={edit.email} onChange={(e) => setEdit({ ...edit, email: e.target.value })} />}</Field><Field label="Password" hint="At least 10 characters, with a letter and a number.">{(a) => <Input {...a} type="password" autoComplete="new-password" required minLength={10} value={edit.password} onChange={(e) => setEdit({ ...edit, password: e.target.value })} />}</Field></>}
          <Field label="Role">{(a) => <Select {...a} value={edit.role} onChange={(e) => setEdit({ ...edit, role: e.target.value as Role })}>{ROLES.map((r) => <option key={r} value={r}>{LABEL[r]}</option>)}</Select>}</Field>
          <Field label="Department" hint={edit.role === 'FIELD_WORKER' ? 'Required for field workers.' : undefined}>{(a) => <Select {...a} required={edit.role === 'FIELD_WORKER'} value={edit.departmentId} onChange={(e) => setEdit({ ...edit, departmentId: e.target.value })}><option value="">None</option>{depts.data?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select>}</Field>
          {edit.id && <label className="flex items-center gap-3"><input type="checkbox" className="size-5 accent-[var(--brand)]" checked={edit.isActive} onChange={(e) => setEdit({ ...edit, isActive: e.target.checked })} />Can sign in</label>}
          <Button type="submit" busy={busy}>{edit.id ? 'Save changes' : 'Create account'}</Button>
        </form>}
      </Dialog>
    </div>
  );
}
