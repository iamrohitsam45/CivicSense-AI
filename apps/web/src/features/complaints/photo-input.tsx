'use client';
import type { PhotoDto } from '@civicsense/shared-types';
import { Camera, X } from 'lucide-react';
import { useId, useState } from 'react';
import { toast } from 'sonner';
import { api } from '@/lib/api';

export async function uploadPhoto(file: File): Promise<PhotoDto> {
  const form = new FormData();
  form.set('image', file);
  return api<PhotoDto>('/uploads', { form });
}
export function PhotoInput({ label, photos, onChange, max = 5 }: { label: string; photos: PhotoDto[]; onChange: (p: PhotoDto[]) => void; max?: number }) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  return (
    <div className="grid gap-2">
      <label htmlFor={id} className="font-semibold">{label}</label>
      <div className="flex flex-wrap gap-3">
        {photos.map((p, i) => (
          <div key={p.id} className="relative">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.url} alt={`${label} ${i + 1}`} className="size-24 rounded-lg object-cover" />
            <button type="button" aria-label={`Remove photo ${i + 1}`} onClick={() => onChange(photos.filter((x) => x.id !== p.id))} className="absolute -right-2 -top-2 grid size-7 place-items-center rounded-full bg-[#be123c] text-white"><X className="size-4" /></button>
          </div>
        ))}
        {photos.length < max && (
          <span className="relative grid size-24 place-items-center rounded-lg border-2 border-dashed text-muted focus-within:border-brand hover:bg-raised">
            <Camera className="size-6" aria-hidden />
            <input id={id} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" disabled={busy} className="absolute inset-0 cursor-pointer opacity-0" onChange={async (e) => {
              const input = e.currentTarget;
              const file = input.files?.[0];
              if (!file) return;
              setBusy(true);
              try { onChange([...photos, await uploadPhoto(file)]); } catch (err) { toast.error((err as Error).message); } finally { setBusy(false); input.value = ''; }
            }} />
          </span>
        )}
      </div>
      {busy && <p role="status" className="text-muted">Uploading</p>}
    </div>
  );
}
