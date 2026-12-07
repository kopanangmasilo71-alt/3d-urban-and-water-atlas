import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  MASERU_BOUNDS,
  MASERU_LANDMARKS,
  WASCO_TRUNK_NETWORK,
  elevationMetersAtLatLng,
  findNearestPipelineConnection,
  type CoordinateCategory,
  type CoordinateSubmission,
  type ReporterRole,
} from './src/shared/maseruGis.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, 'data');
const SUBMISSIONS_FILE = path.resolve(DATA_DIR, 'coordinates.json');

const VALID_ROLES = new Set<ReporterRole>(['field_personnel', 'customer']);
const VALID_CATEGORIES = new Set<CoordinateCategory>([
  'valve',
  'junction',
  'tank',
  'water_source',
  'pipeline_node',
  'leak',
  'low_pressure',
  'blockage',
  'broken_cover',
  'pollution',
  'sewer_flooding',
]);

function buildInitialSeedSubmissions(): CoordinateSubmission[] {
  const seeds: Array<{
    id: string;
    reporterRole: ReporterRole;
    reporterName: string;
    category: CoordinateCategory;
    lat: number;
    lng: number;
    accuracyMeters: number;
    streetOrLandmark: string;
    notes: string;
    verified: boolean;
    createdAt: string;
  }> = [
    {
      id: 'WSC-1001',
      reporterRole: 'field_personnel',
      reporterName: 'T. Mokoena (WASCO Field)',
      category: 'valve',
      lat: -29.3149,
      lng: 27.4841,
      accuracyMeters: 3.2,
      streetOrLandmark: 'Kingsway & Moshoeshoe Rd Junction',
      notes: 'DN350 gate valve inspected; chamber dry and pressure nominal at 4.9 bar.',
      verified: true,
      createdAt: '2026-12-01T08:45:00.000Z',
    },
    {
      id: 'WSC-1002',
      reporterRole: 'customer',
      reporterName: 'M. Letsoela',
      category: 'leak',
      lat: -29.3215,
      lng: 27.4844,
      accuracyMeters: 5.8,
      streetOrLandmark: 'Moshoeshoe Road, Maseru',
      notes: 'Surface seepage reported beside kerbside meter box; team dispatched.',
      verified: false,
      createdAt: '2026-12-02T11:20:00.000Z',
    },
    {
      id: 'WSC-1003',
      reporterRole: 'field_personnel',
      reporterName: 'K. Masilo (GIS Pilot)',
      category: 'tank',
      lat: -29.3031,
      lng: 27.5078,
      accuracyMeters: 2.4,
      streetOrLandmark: 'Mejametalana Upper Reservoir',
      notes: 'Elevated concrete storage tank #2 telemetry marker verified.',
      verified: true,
      createdAt: '2026-12-03T14:10:00.000Z',
    },
    {
      id: 'WSC-1004',
      reporterRole: 'field_personnel',
      reporterName: 'R. Nthunya (WASCO Field)',
      category: 'junction',
      lat: -29.3161,
      lng: 27.4946,
      accuracyMeters: 3.6,
      streetOrLandmark: 'Cathedral Circle',
      notes: 'Three-way distribution manifold feeding Main South 1 and Mpilo loop.',
      verified: true,
      createdAt: '2026-12-04T09:15:00.000Z',
    },
    {
      id: 'WSC-1005',
      reporterRole: 'customer',
      reporterName: 'L. Phamotse',
      category: 'low_pressure',
      lat: -29.332,
      lng: 27.4972,
      accuracyMeters: 8.5,
      streetOrLandmark: 'Qoaling / Ha Tsolo',
      notes: 'Reduced morning pressure on upper slope residential connection.',
      verified: false,
      createdAt: '2026-12-05T06:50:00.000Z',
    },
    {
      id: 'WSC-1006',
      reporterRole: 'field_personnel',
      reporterName: 'P. Ramonate (WASCO Field)',
      category: 'water_source',
      lat: -29.2994,
      lng: 27.4582,
      accuracyMeters: 4.1,
      streetOrLandmark: 'Mohokare River Intake Approach',
      notes: 'Raw water corridor monitoring marker east of Maseru Bridge.',
      verified: true,
      createdAt: '2026-12-06T07:30:00.000Z',
    },
  ];

  return seeds.map((seed) => {
    const nearest = findNearestPipelineConnection(seed.lat, seed.lng);
    return {
      ...seed,
      elevationMeters: elevationMetersAtLatLng(seed.lat, seed.lng),
      connectedMainId: nearest.pipelineId,
      connectedMainName: nearest.pipelineName,
      distanceToMainMeters: nearest.distanceMeters,
    };
  });
}

function ensureStoreInitialized(): CoordinateSubmission[] {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(SUBMISSIONS_FILE)) {
    const initial = buildInitialSeedSubmissions();
    fs.writeFileSync(SUBMISSIONS_FILE, JSON.stringify(initial, null, 2), 'utf-8');
    return initial;
  }
  try {
    const raw = fs.readFileSync(SUBMISSIONS_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed as CoordinateSubmission[];
    }
  } catch {
    // Re-seed if file was corrupted
  }
  const initial = buildInitialSeedSubmissions();
  fs.writeFileSync(SUBMISSIONS_FILE, JSON.stringify(initial, null, 2), 'utf-8');
  return initial;
}

function saveSubmissions(items: CoordinateSubmission[]): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpFile = `${SUBMISSIONS_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(items, null, 2), 'utf-8');
  fs.renameSync(tmpFile, SUBMISSIONS_FILE);
}

function sanitizeText(input: unknown, maxLen: number, fallback = ''): string {
  if (typeof input !== 'string') return fallback;
  return input
    .replace(/[\u0000-\u001F\u007F<>]/g, '')
    .trim()
    .slice(0, maxLen);
}

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;

  app.set('trust proxy', true);
  app.use(express.json({ limit: '64kb' }));

  let submissions: CoordinateSubmission[] = ensureStoreInitialized();

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      city: 'Maseru, Lesotho',
      totalCoordinates: submissions.length,
    });
  });

  app.get('/api/atlas', (_req, res) => {
    res.json({
      bounds: MASERU_BOUNDS,
      landmarks: MASERU_LANDMARKS,
      pipelines: WASCO_TRUNK_NETWORK,
    });
  });

  app.get('/api/coordinates', (_req, res) => {
    res.json({
      items: submissions,
      count: submissions.length,
    });
  });

  app.post('/api/coordinates', (req, res) => {
    const body = req.body ?? {};
    const lat = Number(body.lat);
    const lng = Number(body.lng);

    if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
      res.status(400).json({ error: 'Latitude must be a valid number between -90 and 90.' });
      return;
    }
    if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
      res.status(400).json({ error: 'Longitude must be a valid number between -180 and 180.' });
      return;
    }

    const reporterRole: ReporterRole = VALID_ROLES.has(body.reporterRole)
      ? body.reporterRole
      : 'field_personnel';
    const category: CoordinateCategory = VALID_CATEGORIES.has(body.category)
      ? body.category
      : 'pipeline_node';

    const reporterName = sanitizeText(body.reporterName, 80, 'Field Contributor');
    const streetOrLandmark = sanitizeText(
      body.streetOrLandmark,
      120,
      'Maseru Urban Area',
    );
    const notes = sanitizeText(body.notes, 400, '');

    let accuracyMeters: number | null = null;
    if (body.accuracyMeters !== undefined && body.accuracyMeters !== null && body.accuracyMeters !== '') {
      const parsedAcc = Number(body.accuracyMeters);
      if (Number.isFinite(parsedAcc) && parsedAcc >= 0 && parsedAcc <= 50000) {
        accuracyMeters = Math.round(parsedAcc * 10) / 10;
      }
    }

    const insideMaseruBounds =
      lat >= MASERU_BOUNDS.minLat &&
      lat <= MASERU_BOUNDS.maxLat &&
      lng >= MASERU_BOUNDS.minLng &&
      lng <= MASERU_BOUNDS.maxLng;

    const clampedLat = Math.max(MASERU_BOUNDS.minLat, Math.min(MASERU_BOUNDS.maxLat, lat));
    const clampedLng = Math.max(MASERU_BOUNDS.minLng, Math.min(MASERU_BOUNDS.maxLng, lng));

    const nearest = findNearestPipelineConnection(clampedLat, clampedLng);
    const elevationMeters = elevationMetersAtLatLng(clampedLat, clampedLng);

    const nextNum =
      submissions.reduce((max, item) => {
        const match = /^WSC-(\d+)$/.exec(item.id);
        return match ? Math.max(max, Number(match[1])) : max;
      }, 1000) + 1;

    const record: CoordinateSubmission = {
      id: `WSC-${nextNum}`,
      reporterRole,
      reporterName: reporterName || 'Field Contributor',
      category,
      lat: Math.round(lat * 1_000_000) / 1_000_000,
      lng: Math.round(lng * 1_000_000) / 1_000_000,
      accuracyMeters,
      elevationMeters,
      streetOrLandmark: streetOrLandmark || 'Maseru Urban Area',
      notes,
      verified: reporterRole === 'field_personnel',
      connectedMainId: nearest.pipelineId,
      connectedMainName: nearest.pipelineName,
      distanceToMainMeters: nearest.distanceMeters,
      createdAt: new Date().toISOString(),
    };

    submissions = [record, ...submissions].slice(0, 500);
    saveSubmissions(submissions);

    res.status(201).json({
      item: record,
      insideMaseruBounds,
    });
  });

  app.patch('/api/coordinates/:id/verify', (req, res) => {
    const id = sanitizeText(req.params.id, 32);
    const idx = submissions.findIndex((item) => item.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Coordinate record not found.' });
      return;
    }

    const verified = typeof req.body?.verified === 'boolean' ? req.body.verified : !submissions[idx].verified;
    submissions[idx] = { ...submissions[idx], verified };
    saveSubmissions(submissions);

    res.json({ item: submissions[idx] });
  });

  app.delete('/api/coordinates/:id', (req, res) => {
    const id = sanitizeText(req.params.id, 32);
    const before = submissions.length;
    submissions = submissions.filter((item) => item.id !== id);
    if (submissions.length === before) {
      res.status(404).json({ error: 'Coordinate record not found.' });
      return;
    }
    saveSubmissions(submissions);
    res.json({ deletedId: id });
  });

  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.resolve(__dirname, 'dist', 'index.html'));

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Maseru 3D Urban & Water Atlas server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
