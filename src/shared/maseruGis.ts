export interface LatLng {
  lat: number;
  lng: number;
}

export interface WorldPoint {
  x: number;
  y: number;
  z: number;
}

export type NodeType = 'water_source' | 'joint' | 'tap';

export interface NetworkNode {
  id: string;
  type: NodeType;
  name: string;
  registeredBy: 'customer' | 'worker';
  lat: number;
  lng: number;
  accuracyMeters: number | null;
  elevationMeters: number;
  createdAt: string;
}

export interface NetworkPipe {
  id: string;
  fromNodeId: string;
  toNodeId: string;
  fromName: string;
  toName: string;
  lengthMeters: number;
  createdAt: string;
}

export interface NetworkSnapshot {
  nodes: NetworkNode[];
  pipes: NetworkPipe[];
}

export const NODE_TYPE_LABELS: Record<NodeType, string> = {
  water_source: 'Water Source / Tank',
  joint: 'Pipe Joint',
  tap: 'Customer Tap',
};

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
 * +X = East, +Z = South.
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

export function mohokareRiverCenterX(z: number): number {
  return -64 + Math.sin(z * 0.042 + 0.6) * 11 + Math.cos(z * 0.019) * 5 - Math.max(0, -z - 25) * 0.35;
}

export function riverDistanceAtXZ(x: number, z: number): number {
  const cx = mohokareRiverCenterX(z);
  return x - cx;
}

export const WATER_SURFACE_Y = 0.32;

export function elevationMetersAtXZ(x: number, z: number): number {
  const signedRiverDist = riverDistanceAtXZ(x, z);
  const absRiver = Math.abs(signedRiverDist);

  let elev = 1510;

  if (absRiver < 16) {
    const t = absRiver / 16;
    const channelFactor = t * t * (3 - 2 * t);
    elev = 1506 + channelFactor * 14;
  } else {
    elev = 1520;
  }

  const eastProgress = Math.max(0, (signedRiverDist - 8) / 140);
  elev += eastProgress * 44;

  const plateauDist = Math.hypot((x - 68) * 0.85, (z + 24) * 0.72);
  const plateauRise = Math.max(0, 1 - plateauDist / 58);
  elev += Math.pow(plateauRise, 1.45) * 195;

  const seHill = Math.exp(-((x - 56) * (x - 56) + (z - 48) * (z - 48)) / 1400);
  elev += seHill * 115;

  const qoalingRidge = Math.exp(-((x - 8) * (x - 8) + (z - 62) * (z - 62)) / 1250);
  elev += qoalingRidge * 72;

  const centralKnoll = Math.exp(-((x - 10) * (x - 10) + (z + 8) * (z + 8)) / 360);
  elev += centralKnoll * 24;

  if (signedRiverDist < -10) {
    const westRise = Math.min(1, (-signedRiverDist - 10) / 48);
    elev += westRise * 52;
  }

  const cbdFlatMask = Math.min(1, Math.hypot(x + 8, z - 2) / 22);
  const riverMask = Math.min(1, absRiver / 10);
  const detail = fbm(x * 0.045 + 12.3, z * 0.045 - 7.1) * 11.5 * cbdFlatMask * riverMask;
  elev += detail;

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

export function haversineMeters(a: LatLng, b: LatLng): number {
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
