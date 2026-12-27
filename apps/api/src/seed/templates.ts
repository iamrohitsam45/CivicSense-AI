import type { Category, DepartmentCode } from '@civicsense/shared-types';

export const DEPARTMENTS: Record<DepartmentCode, [string, string]> = {
  ROAD_MAINTENANCE: ['Road Maintenance', 'Roads, potholes and footpaths'],
  SOLID_WASTE: ['Solid Waste Management', 'Garbage collection and illegal dumping'],
  WATER_SUPPLY: ['Water Supply', 'Water leaks and supply pipelines'],
  ELECTRICAL: ['Street Lighting', 'Streetlights and public lighting'],
  STORMWATER_DRAINS: ['Storm Water Drains', 'Drains and waterlogging'],
  TRAFFIC_ENGINEERING: ['Traffic Engineering', 'Signals and road markings'],
  PARKS_PUBLIC_SPACES: ['Parks & Public Spaces', 'Parks, playgrounds and lakesides'],
  PUBLIC_INFRASTRUCTURE: ['Public Infrastructure', 'Bridges, shelters and accessibility'],
};

export const TEMPLATES: Record<Exclude<Category, 'OTHER'>, [string, string][]> = {
  ROAD_DAMAGE: [
    ['Deep pothole near the bus stop', 'A deep pothole in the left lane. Two-wheelers swerve around it, especially after dark.'],
    ['Road surface broken after digging', 'The road was dug up for cable work and never relaid. Loose gravel is spread across the lane.'],
    ['Row of potholes on the main road', 'Several potholes in a line slow down traffic every morning.'],
  ],
  GARBAGE: [
    ['Garbage piling up at the corner', 'Household waste has not been collected for four days and is spilling onto the road.'],
    ['Overflowing bin outside the market', 'The public bin is overflowing and stray dogs are scattering the waste.'],
  ],
  WATER_LEAKAGE: [
    ['Water leaking from a roadside pipe', 'Clean water has been leaking from the pipe joint since yesterday and is running down the street.'],
    ['Pipeline burst near the junction', 'A burst pipeline is sending a lot of water onto the road.'],
  ],
  STREETLIGHT: [
    ['Three streetlights not working', 'Three streetlights in a row are off, so the stretch is completely dark at night.'],
    ['Streetlight flickers all night', 'The lamp outside the park gate flickers on and off through the night.'],
  ],
  DRAINAGE: [
    ['Blocked drain overflowing', 'The roadside drain is blocked with plastic and dirty water is overflowing onto the footpath.'],
    ['Drain cover missing', 'The slab over the drain is missing, leaving a gap at the edge of the road.'],
  ],
  INFRASTRUCTURE_DAMAGE: [
    ['Bus shelter roof is broken', 'Part of the bus shelter roof has come loose and hangs over the seats.'],
    ['Railing damaged on the flyover', 'A section of the railing is bent outward after being hit.'],
  ],
  ILLEGAL_DUMPING: [
    ['Construction debris dumped on the roadside', 'A truckload of construction debris was dumped here overnight and blocks half the lane.'],
    ['Empty plot used for dumping', 'The vacant plot is being used as a dumping ground for mixed waste.'],
  ],
  TRAFFIC_SIGNAL: [
    ['Traffic signal stuck on red', 'The signal stays red in one direction, so vehicles are jumping it.'],
    ['Signal not working at the junction', 'The traffic signal has been off since morning and the junction is chaotic.'],
  ],
  FOOTPATH: [
    ['Broken footpath slabs', 'Several slabs are broken and uneven. Older residents have to walk on the road.'],
    ['Footpath dug up and left open', 'The footpath was dug up last month and has not been restored.'],
  ],
  ACCESSIBILITY: [
    ['No ramp at the crossing', 'The footpath has a high kerb and no ramp, so wheelchair users cannot cross here.'],
    ['Tactile paving blocked by a pole', 'A new pole stands in the middle of the tactile path.'],
  ],
  WATERLOGGING: [
    ['Road floods after light rain', 'Water collects knee-deep in this dip after every shower and takes hours to drain.'],
    ['Underpass waterlogged', 'The underpass is waterlogged and small vehicles are turning back.'],
  ],
  PUBLIC_SPACE: [
    ['Park overgrown with weeds', 'The walking path in the park is covered with weeds and the benches are broken.'],
    ['Playground equipment damaged', 'The slide has a sharp broken edge and the swings are missing.'],
  ],
};
export const CATEGORY_WEIGHTS: [Exclude<Category, 'OTHER'>, number][] = [
  ['ROAD_DAMAGE', 24], ['GARBAGE', 20], ['STREETLIGHT', 12], ['DRAINAGE', 9], ['WATERLOGGING', 8], ['WATER_LEAKAGE', 7],
  ['FOOTPATH', 6], ['ILLEGAL_DUMPING', 5], ['TRAFFIC_SIGNAL', 3], ['PUBLIC_SPACE', 3], ['INFRASTRUCTURE_DAMAGE', 2], ['ACCESSIBILITY', 1],
];
