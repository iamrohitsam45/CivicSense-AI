export interface Point {
  type: 'Point';
  coordinates: [number, number];
}
export const point = (lat: number, lng: number): Point => ({ type: 'Point', coordinates: [lng, lat] });

const R = 6_371_008;
const rad = (d: number) => (d * Math.PI) / 180;

export function distanceMeters(a: Point, b: Point): number {
  const [lng1, lat1] = a.coordinates;
  const [lng2, lat2] = b.coordinates;
  const h =
    Math.sin(rad(lat2 - lat1) / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Rounds to 3 decimals (about 110 m) so public viewers never see the exact spot. */
export const blur = (n: number) => Math.round(n * 1000) / 1000;

export const nearFilter = (lat: number, lng: number, radius: number) => ({
  $geoWithin: { $centerSphere: [[lng, lat], radius / 6_378_137] },
});
