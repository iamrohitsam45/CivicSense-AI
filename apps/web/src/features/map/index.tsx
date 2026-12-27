'use client';
import dynamic from 'next/dynamic';
import { Skeleton } from '@/components/ui';

export const LeafletMap = dynamic(() => import('./leaflet-map'), { ssr: false, loading: () => <Skeleton className="size-full min-h-64" /> });
