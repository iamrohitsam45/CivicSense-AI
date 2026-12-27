// Writes datasets/wards.sample.json: Voronoi cells around well-known localities.
// These are illustrative shapes for development, NOT official ward boundaries.
import { Delaunay } from 'd3-delaunay';
import { writeFileSync } from 'node:fs';

const places = [
  ['Yelahanka', 13.1, 77.596], ['Hebbal', 13.036, 77.597], ['Malleshwaram', 13.003, 77.569], ['Rajajinagar', 12.99, 77.552],
  ['Vijayanagar', 12.969, 77.535], ['Shivajinagar', 12.986, 77.604], ['Indiranagar', 12.978, 77.641], ['Basavanagudi', 12.942, 77.573],
  ['Jayanagar', 12.927, 77.592], ['Koramangala', 12.935, 77.624], ['HSR Layout', 12.911, 77.645], ['Whitefield', 12.97, 77.75],
];
const bounds = [77.46, 12.85, 77.8, 13.14];
const voronoi = Delaunay.from(places.map(([, lat, lng]) => [lng, lat])).voronoi(bounds);
const r = (n) => Math.round(n * 1e5) / 1e5;
const features = places.map(([name], i) => {
  const ring = voronoi.cellPolygon(i).map(([x, y]) => [r(x), r(y)]);
  const area = ring.slice(1).reduce((s, [x, y], k) => s + ring[k][0] * y - x * ring[k][1], 0);
  return {
    type: 'Feature',
    properties: { number: i + 1, name: `${name} (sample)`, center: [places[i][2], places[i][1]] },
    geometry: { type: 'Polygon', coordinates: [area < 0 ? ring.reverse() : ring] },
  };
});
writeFileSync(new URL('../datasets/wards.sample.json', import.meta.url), JSON.stringify({ type: 'FeatureCollection', note: 'Illustrative shapes, not official ward boundaries', features }, null, 1));
console.log(`${features.length} sample wards written`);
