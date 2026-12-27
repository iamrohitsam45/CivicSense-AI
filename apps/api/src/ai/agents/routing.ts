import { CATEGORY_DEPARTMENT, type Category, type RoutingSuggestionDto, type Severity } from '@civicsense/shared-types';
import { Ward } from '../../db/models';
import { point } from '../../lib/geo';
import { getSettings } from '../../modules/settings';

export async function findWard(lat: number, lng: number) {
  return Ward.findOne({ boundary: { $geoIntersects: { $geometry: point(lat, lng) } } }).select('name number').lean();
}

/** Rule-based on purpose: routing has to be explainable and follow configured boundaries. */
export async function suggestRouting(input: {
  category: Category;
  severity: Severity;
  confidence: number;
  lat?: number;
  lng?: number;
  supportCount?: number;
}): Promise<RoutingSuggestionDto> {
  const { aiConfidenceThreshold } = await getSettings();
  const ward = input.lat !== undefined && input.lng !== undefined ? await findWard(input.lat, input.lng) : null;
  const reasons: string[] = [`${input.category} is configured to route to ${CATEGORY_DEPARTMENT[input.category]}`];
  let ambiguous = false;
  if (input.category === 'OTHER') {
    ambiguous = true;
    reasons.push('The category is unclear, so an administrator should choose the department');
  }
  if (input.confidence < aiConfidenceThreshold) {
    ambiguous = true;
    reasons.push(`Classification confidence ${Math.round(input.confidence * 100)}% is below the ${Math.round(aiConfidenceThreshold * 100)}% review threshold`);
  }
  if (input.lat === undefined) reasons.push('No location yet, so the ward is unknown');
  else if (!ward) {
    ambiguous = true;
    reasons.push('The location is outside every configured ward boundary');
  } else reasons.push(`Location falls in ward ${ward.number}, ${ward.name}`);
  const crowd = (input.supportCount ?? 0) >= 10;
  if (crowd) reasons.push('Ten or more residents support this report');
  const priority = input.severity === 'CRITICAL' ? 'URGENT' : input.severity === 'HIGH' || crowd ? 'PRIORITY' : 'ROUTINE';
  return {
    department: CATEGORY_DEPARTMENT[input.category],
    ward: ward ? { id: String(ward._id), name: ward.name, number: ward.number } : null,
    priority,
    ambiguous,
    reasons,
  };
}
