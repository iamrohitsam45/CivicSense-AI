import type { Metadata } from 'next';
import { CityMap } from '@/features/map/city-map';

export const metadata: Metadata = { title: 'City map' };
export default function Page() {
  return <><h1 className="mb-5 text-3xl">City map</h1><CityMap /></>;
}
