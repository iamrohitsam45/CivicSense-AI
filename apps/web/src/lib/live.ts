'use client';
import type { ClientToServerEvents, ServerToClientEvents } from '@civicsense/shared-types';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { io, type Socket } from 'socket.io-client';
import { toast } from 'sonner';
import { create } from 'zustand';
import { useAuth } from './auth-store';

type Live = Socket<ServerToClientEvents, ClientToServerEvents>;
/** Held in a store because a page can mount before the connection exists, and must react when it appears. */
const useSocket = create<{ socket: Live | null }>(() => ({ socket: null }));

/** One connection per signed-in session. Events only mark cached data stale; the API stays the source of truth. */
export function useLiveUpdates() {
  const qc = useQueryClient();
  const userId = useAuth((s) => s.user?.id);
  useEffect(() => {
    if (!userId) return;
    const s: Live = io(process.env.NEXT_PUBLIC_SOCKET_URL ?? 'http://localhost:4000', {
      auth: (cb) => cb({ token: useAuth.getState().token }),
      transports: ['websocket', 'polling'],
    });
    const stale = (...keys: string[]) => keys.forEach((k) => void qc.invalidateQueries({ queryKey: [k] }));
    s.on('notification:new', (n) => {
      stale('notifications');
      toast(n.title, { description: n.body });
    });
    s.on('complaint:updated', ({ id }) => {
      void qc.invalidateQueries({ queryKey: ['complaint', id] });
      stale('complaints');
    });
    s.on('complaint:comment', ({ id }) => void qc.invalidateQueries({ queryKey: ['complaint', id] }));
    s.on('admin:activity', () => stale('dashboard', 'complaints'));
    s.on('job:updated', ({ id }) => void qc.invalidateQueries({ queryKey: ['job', id] }));
    // Anything missed while offline is picked up by refetching.
    s.io.on('reconnect', () => void qc.invalidateQueries());
    useSocket.setState({ socket: s });
    return () => {
      s.disconnect();
      useSocket.setState({ socket: null });
    };
  }, [qc, userId]);
}
export function useComplaintRoom(id: string) {
  const s = useSocket((x) => x.socket);
  useEffect(() => {
    if (!s) return;
    const join = () => s.emit('complaint:join', id);
    join();
    s.on('connect', join);
    return () => {
      s.off('connect', join);
      s.emit('complaint:leave', id);
    };
  }, [id, s]);
}
