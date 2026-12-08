import crypto from 'node:crypto';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  MASERU_BOUNDS,
  elevationMetersAtLatLng,
  haversineMeters,
  type NetworkNode,
  type NetworkPipe,
  type NetworkSnapshot,
  type NodeType,
} from './src/shared/maseruGis.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, 'data');
const STORE_FILE = path.resolve(DATA_DIR, 'wasco_network.json');

const VALID_NODE_TYPES = new Set<NodeType>(['water_source', 'joint', 'tap']);
const adminTokens = new Set<string>();

function loadStore(): NetworkSnapshot {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(STORE_FILE)) {
    const empty: NetworkSnapshot = { nodes: [], pipes: [] };
    fs.writeFileSync(STORE_FILE, JSON.stringify(empty, null, 2), 'utf-8');
    return empty;
  }
  try {
    const raw = fs.readFileSync(STORE_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      Array.isArray(parsed.nodes) &&
      Array.isArray(parsed.pipes)
    ) {
      return parsed as NetworkSnapshot;
    }
  } catch {
    // Reset to empty store if unreadable
  }
  const empty: NetworkSnapshot = { nodes: [], pipes: [] };
  fs.writeFileSync(STORE_FILE, JSON.stringify(empty, null, 2), 'utf-8');
  return empty;
}

function saveStore(snapshot: NetworkSnapshot): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpFile = `${STORE_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(snapshot, null, 2), 'utf-8');
  fs.renameSync(tmpFile, STORE_FILE);
}

function sanitizeText(input: unknown, maxLen: number): string {
  if (typeof input !== 'string') return '';
  return input
    .replace(/[\u0000-\u001F\u007F<>]/g, '')
    .trim()
    .slice(0, maxLen);
}

function nextId(prefix: string, existingIds: string[]): string {
  const maxNum = existingIds.reduce((max, id) => {
    const match = new RegExp(`^${prefix}-(\\d+)$`).exec(id);
    return match ? Math.max(max, Number(match[1])) : max;
  }, 0);
  return `${prefix}-${String(maxNum + 1).padStart(3, '0')}`;
}

function resolveNodeByQuery(nodes: NetworkNode[], query: string): NetworkNode | undefined {
  const q = query.trim().toLowerCase();
  if (!q) return undefined;
  return (
    nodes.find((n) => n.id.toLowerCase() === q) ||
    nodes.find((n) => n.name.toLowerCase() === q) ||
    nodes.find((n) => `${n.name} (${n.id})`.toLowerCase() === q)
  );
}

function requireAdmin(req: express.Request, res: express.Response, next: express.NextFunction): void {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Admin authorization required.' });
    return;
  }
  const token = auth.slice('Bearer '.length).trim();
  if (!adminTokens.has(token)) {
    res.status(401).json({ error: 'Invalid or expired admin session.' });
    return;
  }
  next();
}

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;

  app.set('trust proxy', true);
  app.use(express.json({ limit: '64kb' }));

  let store: NetworkSnapshot = loadStore();

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      nodes: store.nodes.length,
      pipes: store.pipes.length,
    });
  });

  // Network snapshot for Worker and Admin 3D views (never exposed to Customer view)
  app.get('/api/network', (_req, res) => {
    res.json(store);
  });

  // Customer self-registration: checks if customer name or pump location already exists
  app.post('/api/customer/register', (req, res) => {
    const body = req.body ?? {};
    const name = sanitizeText(body.name, 100);
    const lat = Number(body.lat);
    const lng = Number(body.lng);

    if (!name) {
      res.status(400).json({ error: 'Please enter your full name.' });
      return;
    }
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
      res.status(400).json({ error: 'Valid latitude is required.' });
      return;
    }
    if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
      res.status(400).json({ error: 'Valid longitude is required.' });
      return;
    }

    let accuracyMeters: number | null = null;
    if (body.accuracyMeters !== undefined && body.accuracyMeters !== null && body.accuracyMeters !== '') {
      const parsedAcc = Number(body.accuracyMeters);
      if (Number.isFinite(parsedAcc) && parsedAcc >= 0 && parsedAcc <= 50000) {
        accuracyMeters = Math.round(parsedAcc * 10) / 10;
      }
    }

    const normalizedName = name.toLowerCase();
    const existing = store.nodes.find((node) => {
      if (node.type !== 'tap') return false;
      if (node.name.trim().toLowerCase() === normalizedName) return true;
      const dist = haversineMeters({ lat: node.lat, lng: node.lng }, { lat, lng });
      return dist <= 12;
    });

    if (existing) {
      res.status(200).json({
        alreadyRegistered: true,
        message: 'This water pump is already registered.',
        recordId: existing.id,
      });
      return;
    }

    const clampedLat = Math.max(MASERU_BOUNDS.minLat, Math.min(MASERU_BOUNDS.maxLat, lat));
    const clampedLng = Math.max(MASERU_BOUNDS.minLng, Math.min(MASERU_BOUNDS.maxLng, lng));

    const newNode: NetworkNode = {
      id: nextId('TAP', store.nodes.map((n) => n.id)),
      type: 'tap',
      name,
      registeredBy: 'customer',
      lat: Math.round(lat * 1_000_000) / 1_000_000,
      lng: Math.round(lng * 1_000_000) / 1_000_000,
      accuracyMeters,
      elevationMeters: elevationMetersAtLatLng(clampedLat, clampedLng),
      createdAt: new Date().toISOString(),
    };

    store = {
      ...store,
      nodes: [newNode, ...store.nodes],
    };
    saveStore(store);

    res.status(201).json({
      alreadyRegistered: false,
      message: 'Water pump registered successfully.',
      recordId: newNode.id,
      node: newNode,
    });
  });

  // WASCO Worker: Register Tap (Customer), Joint, or Water Source
  app.post('/api/nodes', (req, res) => {
    const body = req.body ?? {};
    const type = body.type as NodeType;
    const name = sanitizeText(body.name, 100);
    const lat = Number(body.lat);
    const lng = Number(body.lng);

    if (!VALID_NODE_TYPES.has(type)) {
      res.status(400).json({ error: 'Node type must be water_source, joint, or tap.' });
      return;
    }
    if (!name) {
      res.status(400).json({
        error:
          type === 'tap'
            ? 'Please enter the customer name.'
            : 'Please enter a name for this infrastructure point.',
      });
      return;
    }
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
      res.status(400).json({ error: 'Valid latitude is required.' });
      return;
    }
    if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
      res.status(400).json({ error: 'Valid longitude is required.' });
      return;
    }

    if (type === 'tap') {
      const normalized = name.toLowerCase();
      const dup = store.nodes.find(
        (n) =>
          n.type === 'tap' &&
          (n.name.trim().toLowerCase() === normalized ||
            haversineMeters({ lat: n.lat, lng: n.lng }, { lat, lng }) <= 12),
      );
      if (dup) {
        res.status(409).json({
          error: `Customer water pump is already registered (${dup.id} · ${dup.name}).`,
        });
        return;
      }
    }

    let accuracyMeters: number | null = null;
    if (body.accuracyMeters !== undefined && body.accuracyMeters !== null && body.accuracyMeters !== '') {
      const parsedAcc = Number(body.accuracyMeters);
      if (Number.isFinite(parsedAcc) && parsedAcc >= 0 && parsedAcc <= 50000) {
        accuracyMeters = Math.round(parsedAcc * 10) / 10;
      }
    }

    const prefix = type === 'water_source' ? 'SRC' : type === 'joint' ? 'JNT' : 'TAP';
    const clampedLat = Math.max(MASERU_BOUNDS.minLat, Math.min(MASERU_BOUNDS.maxLat, lat));
    const clampedLng = Math.max(MASERU_BOUNDS.minLng, Math.min(MASERU_BOUNDS.maxLng, lng));

    const newNode: NetworkNode = {
      id: nextId(prefix, store.nodes.map((n) => n.id)),
      type,
      name,
      registeredBy: 'worker',
      lat: Math.round(lat * 1_000_000) / 1_000_000,
      lng: Math.round(lng * 1_000_000) / 1_000_000,
      accuracyMeters,
      elevationMeters: elevationMetersAtLatLng(clampedLat, clampedLng),
      createdAt: new Date().toISOString(),
    };

    store = {
      ...store,
      nodes: [newNode, ...store.nodes],
    };
    saveStore(store);

    res.status(201).json({ node: newNode });
  });

  // WASCO Worker: Register Pipe automatically between two existing nodes
  app.post('/api/pipes', (req, res) => {
    const body = req.body ?? {};
    const fromInput = sanitizeText(body.fromNode, 120);
    const toInput = sanitizeText(body.toNode, 120);

    if (!fromInput || !toInput) {
      res.status(400).json({ error: 'Both source and destination endpoints are required.' });
      return;
    }

    const fromNode = resolveNodeByQuery(store.nodes, fromInput);
    const toNode = resolveNodeByQuery(store.nodes, toInput);

    if (!fromNode) {
      res.status(404).json({ error: `Origin node "${fromInput}" was not found in the database.` });
      return;
    }
    if (!toNode) {
      res.status(404).json({ error: `Target node "${toInput}" was not found in the database.` });
      return;
    }
    if (fromNode.id === toNode.id) {
      res.status(400).json({ error: 'Cannot connect a node to itself. Select two different points.' });
      return;
    }

    const duplicatePipe = store.pipes.find(
      (p) =>
        (p.fromNodeId === fromNode.id && p.toNodeId === toNode.id) ||
        (p.fromNodeId === toNode.id && p.toNodeId === fromNode.id),
    );
    if (duplicatePipe) {
      res.status(409).json({
        error: `A pipe (${duplicatePipe.id}) already connects ${fromNode.name} and ${toNode.name}.`,
      });
      return;
    }

    const lengthMeters = Math.round(
      haversineMeters({ lat: fromNode.lat, lng: fromNode.lng }, { lat: toNode.lat, lng: toNode.lng }),
    );

    const newPipe: NetworkPipe = {
      id: nextId('PIP', store.pipes.map((p) => p.id)),
      fromNodeId: fromNode.id,
      toNodeId: toNode.id,
      fromName: fromNode.name,
      toName: toNode.name,
      lengthMeters,
      createdAt: new Date().toISOString(),
    };

    store = {
      ...store,
      pipes: [newPipe, ...store.pipes],
    };
    saveStore(store);

    res.status(201).json({ pipe: newPipe });
  });

  // Admin Login (allows any non-empty password as requested)
  app.post('/api/admin/login', (req, res) => {
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!password.trim()) {
      res.status(400).json({ error: 'Please enter a password.' });
      return;
    }
    const token = crypto.randomBytes(24).toString('hex');
    adminTokens.add(token);
    res.json({ token });
  });

  // Admin delete node (also removes connected pipes)
  app.delete('/api/nodes/:id', requireAdmin, (req, res) => {
    const id = sanitizeText(req.params.id, 32);
    const exists = store.nodes.some((n) => n.id === id);
    if (!exists) {
      res.status(404).json({ error: 'Node not found.' });
      return;
    }
    store = {
      nodes: store.nodes.filter((n) => n.id !== id),
      pipes: store.pipes.filter((p) => p.fromNodeId !== id && p.toNodeId !== id),
    };
    saveStore(store);
    res.json({ deletedNodeId: id });
  });

  app.delete('/api/pipes/:id', requireAdmin, (req, res) => {
    const id = sanitizeText(req.params.id, 32);
    const exists = store.pipes.some((p) => p.id === id);
    if (!exists) {
      res.status(404).json({ error: 'Pipe not found.' });
      return;
    }
    store = {
      ...store,
      pipes: store.pipes.filter((p) => p.id !== id),
    };
    saveStore(store);
    res.json({ deletedPipeId: id });
  });

  const isProd =
    process.env.NODE_ENV === 'production' &&
    fs.existsSync(path.resolve(__dirname, 'dist', 'index.html'));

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
    console.log(`WASCO 3D Water Network server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
