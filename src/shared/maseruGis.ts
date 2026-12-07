export interface LatLng {
  lat: number;
  lng: number;
}

export interface WorldPoint {
  x: number;
  y: number;
  z: number;
}

export type LandmarkCategory =
  | 'cultural'
  | 'civic'
  | 'commercial'
  | 'water'
  | 'sports'
  | 'transport'
  | 'topography';

export interface MaseruLandmark {
  id: string;
  name: string;
  category: LandmarkCategory;
  lat: number;
  lng: number;
  elevationMeters: number;
  district: string;
  summary: string;
  planningRole: string;
  waterZone: string;
  cameraOffset: [number, number, number];
}

export interface TrunkPipeline {
  id: string;
  name: string;
  tier: 'primary' | 'secondary';
  diameterMm: number;
  pressureBar: number;
  points: LatLng[];
}

export type ReporterRole = 'field_personnel' | 'customer';

export type CoordinateCategory =
  | 'valve'
  | 'junction'
  | 'tank'
  | 'water_source'
  | 'pipeline_node'
  | 'leak'
  | 'low_pressure'
  | 'blockage'
  | 'broken_cover'
  | 'pollution'
  | 'sewer_flooding';

export interface CoordinateSubmission {
  id: string;
  reporterRole: ReporterRole;
  reporterName: string;
  category: CoordinateCategory;
  lat: number;
  lng: number;
  accuracyMeters: number | null;
  elevationMeters: number;
  streetOrLandmark: string;
  notes: string;
  verified: boolean;
  connectedMainId: string;
  connectedMainName: string;
  distanceToMainMeters: number;
  createdAt: string;
}

export const MASERU_BOUNDS = {
  minLat: -29.355,
  maxLat: -29.275,
  minLng: 27.445,
  maxLng: 27.535,
  centerLat: -29.315,
  centerLng: 27.49,
  worldHalfExtent: 90, // 180 x 180 units representing ~9km x 9km (1 unit = 50m)
  baseElevationMeters: 1505,
  verticalExaggeration: 2.1,
} as const;

export function clampLatLngToMaseru(lat: number, lng: number): {
  lat: number;
  lng: number;
  clampedToBounds: boolean;
} {
  const clampedLat = Math.max(MASERU_BOUNDS.minLat, Math.min(MASERU_BOUNDS.maxLat, lat));
  const clampedLng = Math.max(MASERU_BOUNDS.minLng, Math.min(MASERU_BOUNDS.maxLng, lng));
  return {
    lat: clampedLat,
    lng: clampedLng,
    clampedToBounds: clampedLat !== lat || clampedLng !== lng,
  };
}

/**
 * Projects WGS84 (lat, lng) into Three.js world (x, z).
 * +X = East, +Z = South (standard top-down map alignment).
 */
export function latLngToWorldXZ(lat: number, lng: number): { x: number; z: number } {
  const normX =
    (lng - MASERU_BOUNDS.minLng) / (MASERU_BOUNDS.maxLng - MASERU_BOUNDS.minLng);
  const normZ =
    (MASERU_BOUNDS.maxLat - lat) / (MASERU_BOUNDS.maxLat - MASERU_BOUNDS.minLat);

  const span = MASERU_BOUNDS.worldHalfExtent * 2;
  return {
    x: normX * span - MASERU_BOUNDS.worldHalfExtent,
    z: normZ * span - MASERU_BOUNDS.worldHalfExtent,
  };
}

export function worldXZToLatLng(x: number, z: number): LatLng {
  const span = MASERU_BOUNDS.worldHalfExtent * 2;
  const normX = (x + MASERU_BOUNDS.worldHalfExtent) / span;
  const normZ = (z + MASERU_BOUNDS.worldHalfExtent) / span;

  return {
    lat: MASERU_BOUNDS.maxLat - normZ * (MASERU_BOUNDS.maxLat - MASERU_BOUNDS.minLat),
    lng: MASERU_BOUNDS.minLng + normX * (MASERU_BOUNDS.maxLng - MASERU_BOUNDS.minLng),
  };
}

function hashNoise2D(ix: number, iz: number): number {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function smoothNoise2D(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;

  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);

  const a = hashNoise2D(ix, iz);
  const b = hashNoise2D(ix + 1, iz);
  const c = hashNoise2D(ix, iz + 1);
  const d = hashNoise2D(ix + 1, iz + 1);

  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm(x: number, z: number): number {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < 4; i++) {
    value += amp * (smoothNoise2D(x * freq, z * freq) * 2 - 1);
    freq *= 2.05;
    amp *= 0.5;
  }
  return value;
}

/**
 * Signed distance to the Mohokare (Caledon) River centerline on the northwest/west edge of Maseru.
 */
export function mohokareRiverCenterX(z: number): number {
  // River curves along the western/northwestern boundary of Maseru
  return -64 + Math.sin(z * 0.042 + 0.6) * 11 + Math.cos(z * 0.019) * 5 - Math.max(0, -z - 25) * 0.35;
}

export function riverDistanceAtXZ(x: number, z: number): number {
  const cx = mohokareRiverCenterX(z);
  return x - cx;
}

export const WATER_SURFACE_Y = 0.32;

/**
 * Deterministic Maseru topographical elevation in meters above sea level (ASL).
 * Models the Mohokare River valley (~1,508m), Kingsway alluvial terrace (~1,545m),
 * Maseru West/Europa ridge (~1,568m), Qoaling hills (~1,615m), and Berea/Lancers Gap
 * sandstone escarpment (~1,790m).
 */
export function elevationMetersAtXZ(x: number, z: number): number {
  const signedRiverDist = riverDistanceAtXZ(x, z);
  const absRiver = Math.abs(signedRiverDist);

  // Base river valley floor
  let elev = 1510;

  // River channel carving
  if (absRiver < 16) {
    const t = absRiver / 16;
    const channelFactor = t * t * (3 - 2 * t);
    elev = 1506 + channelFactor * 14;
  } else {
    elev = 1520;
  }

  // Eastward gentle urban terrace rising toward CBD and Kingsway
  const eastProgress = Math.max(0, (signedRiverDist - 8) / 140);
  elev += eastProgress * 44;

  // Berea Plateau & Lancers Gap dramatic sandstone escarpment on East / Northeast
  const plateauDist = Math.hypot((x - 68) * 0.85, (z + 24) * 0.72);
  const plateauRise = Math.max(0, 1 - plateauDist / 58);
  elev += Math.pow(plateauRise, 1.45) * 195;

  // Signal Hill / Ha Matala ridge in Southeast
  const seHill = Math.exp(-((x - 56) * (x - 56) + (z - 48) * (z - 48)) / 1400);
  elev += seHill * 115;

  // Qoaling & Maseru South rolling ridge
  const qoalingRidge = Math.exp(-((x - 8) * (x - 8) + (z - 62) * (z - 62)) / 1250);
  elev += qoalingRidge * 72;

  // Royal Palace / State House / Mejametalana knoll
  const palaceKnoll = Math.exp(-((x - 10) * (x - 10) + (z + 8) * (z + 8)) / 360);
  elev += palaceKnoll * 24;

  // Free State bank rise across the Mohokare River (west of border)
  if (signedRiverDist < -10) {
    const westRise = Math.min(1, (-signedRiverDist - 10) / 48);
    elev += westRise * 52;
  }

  // Natural micro-topography & sandstone strata detail (suppressed inside CBD flat & river channel)
  const cbdFlatMask = Math.min(1, Math.hypot(x + 8, z - 2) / 22);
  const riverMask = Math.min(1, absRiver / 10);
  const detail = fbm(x * 0.045 + 12.3, z * 0.045 - 7.1) * 11.5 * cbdFlatMask * riverMask;
  elev += detail;

  // Terraced sandstone mesa stepping on high elevations (> 1655m)
  if (elev > 1655) {
    const excess = elev - 1655;
    const step = Math.floor(excess / 28) * 28 + Math.min(28, (excess % 28) * 1.15);
    elev = 1655 + step * 0.92;
  }

  return Math.round(elev * 10) / 10;
}

export function groundHeightAt(x: number, z: number): number {
  const elev = elevationMetersAtXZ(x, z);
  return ((elev - MASERU_BOUNDS.baseElevationMeters) / 50) * MASERU_BOUNDS.verticalExaggeration;
}

export function elevationMetersAtLatLng(lat: number, lng: number): number {
  const { x, z } = latLngToWorldXZ(lat, lng);
  return elevationMetersAtXZ(x, z);
}

export function latLngToWorldPoint(lat: number, lng: number): WorldPoint {
  const { x, z } = latLngToWorldXZ(lat, lng);
  return { x, y: groundHeightAt(x, z), z };
}

export const MASERU_LANDMARKS: MaseruLandmark[] = [
  {
    id: 'basotho-hat',
    name: 'Basotho Hat (Mokorotlo)',
    category: 'cultural',
    lat: -29.3145,
    lng: 27.4828,
    elevationMeters: elevationMetersAtLatLng(-29.3145, 27.4828),
    district: 'Kingsway West · CBD',
    summary: 'Iconic conical Mokorotlo-shaped cultural craft pavilion anchoring Maseru civic identity along Kingsway.',
    planningRole: 'Heritage tourism anchor & pedestrian civic plaza node',
    waterZone: 'Zone A1 · Central CBD Gravity Main',
    cameraOffset: [16, 12, 18],
  },
  {
    id: 'state-house',
    name: 'Royal Palace & State House',
    category: 'civic',
    lat: -29.3132,
    lng: 27.4932,
    elevationMeters: elevationMetersAtLatLng(-29.3132, 27.4932),
    district: 'Palace Road · Central Hill',
    summary: 'Ceremonial executive and royal complex sited on an elevated central terrace overlooking the CBD.',
    planningRole: 'Protected institutional precinct & strategic high-pressure water zone',
    waterZone: 'Zone A2 · Palace High-Level Feed',
    cameraOffset: [20, 15, 22],
  },
  {
    id: 'pioneer-mall-cbd',
    name: 'Pioneer Mall & CBD Towers',
    category: 'commercial',
    lat: -29.3168,
    lng: 27.4848,
    elevationMeters: elevationMetersAtLatLng(-29.3168, 27.4848),
    district: 'Mpilo Boulevard · CBD Core',
    summary: 'Primary commercial retail complex and high-rise financial district including Lesotho Bank Tower.',
    planningRole: 'High-density mixed-use core & peak commercial water demand hub',
    waterZone: 'Zone A1 · Central CBD Gravity Main',
    cameraOffset: [22, 16, 22],
  },
  {
    id: 'setsoto-stadium',
    name: 'Setsoto National Stadium',
    category: 'sports',
    lat: -29.3118,
    lng: 27.4988,
    elevationMeters: elevationMetersAtLatLng(-29.3118, 27.4988),
    district: 'Mpilo East · Stadium Precinct',
    summary: 'Lesotho national multi-purpose stadium with elliptical bowl stands and four corner floodlight masts.',
    planningRole: 'Major public assembly venue & stormwater retention buffer',
    waterZone: 'Zone B1 · Mejametalana Trunk Line',
    cameraOffset: [24, 18, 24],
  },
  {
    id: 'cathedral-victories',
    name: 'Cathedral of Our Lady of Victories',
    category: 'cultural',
    lat: -29.3162,
    lng: 27.4955,
    elevationMeters: elevationMetersAtLatLng(-29.3162, 27.4955),
    district: 'Cathedral Circle · Main South 1',
    summary: 'Historic twin-spired sandstone Roman Catholic cathedral anchoring the eastern CBD traffic circle.',
    planningRole: 'Heritage landmark & Main South 1 / Kingsway arterial junction',
    waterZone: 'Zone B2 · Cathedral Distribution Loop',
    cameraOffset: [18, 13, 18],
  },
  {
    id: 'mejametalana-reservoirs',
    name: 'Mejametalana Reservoirs & Plant',
    category: 'water',
    lat: -29.3025,
    lng: 27.5085,
    elevationMeters: elevationMetersAtLatLng(-29.3025, 27.5085),
    district: 'Mejametalana · Upper Basin',
    summary: 'Primary WASCO treated water storage tanks and gravity headworks feeding central and eastern Maseru.',
    planningRole: 'Critical bulk water headworks & pressure-zone origin',
    waterZone: 'Headworks · Bulk Supply Origin',
    cameraOffset: [22, 16, 22],
  },
  {
    id: 'maseru-bridge',
    name: 'Maseru Bridge & Mohokare Crossing',
    category: 'transport',
    lat: -29.2985,
    lng: 27.4545,
    elevationMeters: elevationMetersAtLatLng(-29.2985, 27.4545),
    district: 'Mohokare Valley · Western Border',
    summary: 'Primary international bridge and customs plaza spanning the Mohokare (Caledon) River.',
    planningRole: 'International freight gateway & floodplain riparian protection zone',
    waterZone: 'Zone W1 · Border & Intake Corridor',
    cameraOffset: [24, 15, 24],
  },
  {
    id: 'moshoeshoe-monument',
    name: 'Moshoeshoe I Monument Circle',
    category: 'civic',
    lat: -29.318,
    lng: 27.4892,
    elevationMeters: elevationMetersAtLatLng(-29.318, 27.4892),
    district: 'Kingsway · Civic Axis',
    summary: 'Central bronze monument plaza honoring King Moshoeshoe I along Maseru principal boulevard.',
    planningRole: 'Central transit axis & ceremonial urban spine',
    waterZone: 'Zone A1 · Central CBD Gravity Main',
    cameraOffset: [15, 11, 16],
  },
  {
    id: 'maseru-golf-greenbelt',
    name: 'Maseru Golf Course & Greenbelt',
    category: 'topography',
    lat: -29.3092,
    lng: 27.4795,
    elevationMeters: elevationMetersAtLatLng(-29.3092, 27.4795),
    district: 'Maseru West · River Terrace',
    summary: 'Expansive alluvial parkland separating the CBD ridge from the Mohokare riverine corridor.',
    planningRole: 'Urban flood-attenuation greenbelt & groundwater recharge zone',
    waterZone: 'Zone W2 · Maseru West Ring',
    cameraOffset: [28, 18, 28],
  },
  {
    id: 'lancers-gap-escarpment',
    name: 'Lancers Gap Sandstone Escarpment',
    category: 'topography',
    lat: -29.2995,
    lng: 27.5235,
    elevationMeters: elevationMetersAtLatLng(-29.2995, 27.5235),
    district: 'Berea Plateau · Eastern Rim',
    summary: 'Elevated sandstone cliff edge defining Maseru natural eastern topography and high-elevation settlements.',
    planningRole: 'Slope-constrained urban growth boundary & booster-pump zone',
    waterZone: 'Zone E1 · Berea High-Lift Feeder',
    cameraOffset: [30, 20, 30],
  },
];

export const MASERU_ROAD_CORRIDORS: Array<{
  id: string;
  name: string;
  width: number;
  points: LatLng[];
}> = [
  {
    id: 'kingsway',
    name: 'Kingsway Avenue',
    width: 1.55,
    points: [
      { lat: -29.2985, lng: 27.4545 },
      { lat: -29.3055, lng: 27.4685 },
      { lat: -29.3118, lng: 27.478 },
      { lat: -29.3148, lng: 27.4832 },
      { lat: -29.3175, lng: 27.489 },
      { lat: -29.3164, lng: 27.4958 },
    ],
  },
  {
    id: 'moshoeshoe-road',
    name: 'Moshoeshoe Road',
    width: 1.25,
    points: [
      { lat: -29.295, lng: 27.4765 },
      { lat: -29.3035, lng: 27.4792 },
      { lat: -29.3115, lng: 27.482 },
      { lat: -29.3168, lng: 27.4848 },
      { lat: -29.327, lng: 27.4842 },
      { lat: -29.341, lng: 27.479 },
    ],
  },
  {
    id: 'mpilo-blvd',
    name: 'Mpilo Boulevard',
    width: 1.3,
    points: [
      { lat: -29.3065, lng: 27.4995 },
      { lat: -29.3118, lng: 27.4988 },
      { lat: -29.3164, lng: 27.4955 },
      { lat: -29.3185, lng: 27.4892 },
      { lat: -29.3168, lng: 27.4848 },
      { lat: -29.3225, lng: 27.475 },
    ],
  },
  {
    id: 'main-north-1',
    name: 'Main North 1 (A1)',
    width: 1.35,
    points: [
      { lat: -29.3164, lng: 27.4955 },
      { lat: -29.3075, lng: 27.503 },
      { lat: -29.297, lng: 27.511 },
      { lat: -29.282, lng: 27.523 },
    ],
  },
  {
    id: 'main-south-1',
    name: 'Main South 1 (A2)',
    width: 1.35,
    points: [
      { lat: -29.3164, lng: 27.4955 },
      { lat: -29.3265, lng: 27.4985 },
      { lat: -29.339, lng: 27.5015 },
      { lat: -29.351, lng: 27.5045 },
    ],
  },
];

export const WASCO_TRUNK_NETWORK: TrunkPipeline[] = [
  {
    id: 'main-mejametalana-cbd',
    name: 'Mejametalana - CBD Bulk Trunk (DN450)',
    tier: 'primary',
    diameterMm: 450,
    pressureBar: 5.4,
    points: [
      { lat: -29.3025, lng: 27.5085 },
      { lat: -29.3075, lng: 27.5015 },
      { lat: -29.3128, lng: 27.4936 },
      { lat: -29.3162, lng: 27.489 },
      { lat: -29.3168, lng: 27.4848 },
      { lat: -29.3145, lng: 27.481 },
    ],
  },
  {
    id: 'main-kingsway-border',
    name: 'Kingsway - Maseru Bridge Transmission (DN350)',
    tier: 'primary',
    diameterMm: 350,
    pressureBar: 4.8,
    points: [
      { lat: -29.3145, lng: 27.481 },
      { lat: -29.3112, lng: 27.475 },
      { lat: -29.3055, lng: 27.4685 },
      { lat: -29.2995, lng: 27.4575 },
    ],
  },
  {
    id: 'main-moshoeshoe-industrial',
    name: 'Moshoeshoe Rd Distribution Spine (DN300)',
    tier: 'secondary',
    diameterMm: 300,
    pressureBar: 4.1,
    points: [
      { lat: -29.2945, lng: 27.477 },
      { lat: -29.3035, lng: 27.4792 },
      { lat: -29.3145, lng: 27.4828 },
      { lat: -29.326, lng: 27.4845 },
      { lat: -29.342, lng: 27.4795 },
    ],
  },
  {
    id: 'main-cathedral-qoaling',
    name: 'Cathedral - Qoaling South Feeder (DN350)',
    tier: 'secondary',
    diameterMm: 350,
    pressureBar: 4.3,
    points: [
      { lat: -29.3128, lng: 27.4936 },
      { lat: -29.3162, lng: 27.4955 },
      { lat: -29.3265, lng: 27.498 },
      { lat: -29.3385, lng: 27.496 },
      { lat: -29.3485, lng: 27.4905 },
    ],
  },
  {
    id: 'main-berea-booster',
    name: 'Mejametalana - Lancers Gap High-Lift (DN250)',
    tier: 'secondary',
    diameterMm: 250,
    pressureBar: 6.2,
    points: [
      { lat: -29.3025, lng: 27.5085 },
      { lat: -29.301, lng: 27.516 },
      { lat: -29.2995, lng: 27.5235 },
    ],
  },
];

function haversineMeters(a: LatLng, b: LatLng): number {
  const R = 6371000;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function findNearestPipelineConnection(lat: number, lng: number): {
  pipelineId: string;
  pipelineName: string;
  nearestPoint: LatLng;
  distanceMeters: number;
} {
  let bestDist = Number.POSITIVE_INFINITY;
  let bestPipeline = WASCO_TRUNK_NETWORK[0];
  let bestPoint: LatLng = WASCO_TRUNK_NETWORK[0].points[0];

  for (const pipe of WASCO_TRUNK_NETWORK) {
    for (let i = 0; i < pipe.points.length - 1; i++) {
      const p1 = pipe.points[i];
      const p2 = pipe.points[i + 1];
      const dx = p2.lng - p1.lng;
      const dy = p2.lat - p1.lat;
      const lenSq = dx * dx + dy * dy;
      const t =
        lenSq > 0
          ? Math.max(0, Math.min(1, ((lng - p1.lng) * dx + (lat - p1.lat) * dy) / lenSq))
          : 0;
      const proj = { lat: p1.lat + t * dy, lng: p1.lng + t * dx };
      const dist = haversineMeters({ lat, lng }, proj);
      if (dist < bestDist) {
        bestDist = dist;
        bestPipeline = pipe;
        bestPoint = proj;
      }
    }
  }

  return {
    pipelineId: bestPipeline.id,
    pipelineName: bestPipeline.name,
    nearestPoint: bestPoint,
    distanceMeters: Math.round(bestDist),
  };
}

export const COORDINATE_CATEGORY_LABELS: Record<CoordinateCategory, string> = {
  valve: 'Isolation Valve',
  junction: 'Network Junction',
  tank: 'Storage Tank',
  water_source: 'Water Source / Intake',
  pipeline_node: 'Pipeline Node',
  leak: 'Water Leak Report',
  low_pressure: 'No Water / Low Pressure',
  blockage: 'Line Blockage',
  broken_cover: 'Broken Meter / Valve Cover',
  pollution: 'Water Pollution Alert',
  sewer_flooding: 'Sewer Flooding',
};
