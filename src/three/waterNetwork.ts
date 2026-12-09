import * as THREE from 'three';
import {
  clampLatLngToMaseru,
  groundHeightAt,
  latLngToWorldXZ,
  type NetworkNode,
  type NetworkPipe,
} from '../shared/maseruGis.ts';

export type AtlasViewMode = 'terrain' | 'topology';

export interface WorkerLocationPoint {
  lat: number;
  lng: number;
  accuracyMeters?: number | null;
}

export interface WorkerLocationMarkerResult {
  group: THREE.Group;
  update: (location: WorkerLocationPoint | null, viewMode: AtlasViewMode) => void;
  dispose: () => void;
}

export interface WaterNetworkBuildResult {
  nodesGroup: THREE.Group;
  pipesGroup: THREE.Group;
  hitMeshes: THREE.Mesh[];
  updateNetwork: (
    nodes: NetworkNode[],
    pipes: NetworkPipe[],
    selectedNodeId: string | null,
    selectedPipeId: string | null,
    viewMode: AtlasViewMode,
  ) => void;
  dispose: () => void;
}

function createWaterSourceMesh(
  isSelected: boolean,
  disposables: Array<{ dispose: () => void }>,
): THREE.Group {
  const g = new THREE.Group();

  const padGeo = new THREE.CylinderGeometry(1.7, 1.85, 0.3, 20);
  padGeo.translate(0, 0.15, 0);
  const padMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.85,
    metalness: 0.08,
  });
  const pad = new THREE.Mesh(padGeo, padMat);
  pad.receiveShadow = true;

  const tankGeo = new THREE.CylinderGeometry(1.25, 1.28, 1.85, 24);
  tankGeo.translate(0, 1.22, 0);
  const tankMat = new THREE.MeshPhysicalMaterial({
    color: isSelected ? 0x38bdf8 : 0x0284c7,
    roughness: 0.25,
    metalness: 0.45,
    clearcoat: 0.65,
    emissive: isSelected ? 0x0369a1 : 0x000000,
    emissiveIntensity: isSelected ? 0.5 : 0,
  });
  const tank = new THREE.Mesh(tankGeo, tankMat);
  tank.castShadow = true;

  const domeGeo = new THREE.SphereGeometry(1.25, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.35);
  domeGeo.translate(0, 1.48, 0);
  const domeMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.35,
    metalness: 0.6,
  });
  const dome = new THREE.Mesh(domeGeo, domeMat);
  dome.castShadow = true;

  const ringGeo = new THREE.TorusGeometry(1.3, 0.07, 8, 24);
  ringGeo.rotateX(Math.PI / 2);
  ringGeo.translate(0, 2.15, 0);
  const ring = new THREE.Mesh(ringGeo, domeMat);

  g.add(pad, tank, dome, ring);
  disposables.push(padGeo, padMat, tankGeo, tankMat, domeGeo, domeMat, ringGeo);
  return g;
}

function createJointMesh(
  isSelected: boolean,
  disposables: Array<{ dispose: () => void }>,
): THREE.Group {
  const g = new THREE.Group();

  const collarGeo = new THREE.CylinderGeometry(0.62, 0.72, 0.35, 16);
  collarGeo.translate(0, 0.175, 0);
  const collarMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.6,
    metalness: 0.4,
  });
  const collar = new THREE.Mesh(collarGeo, collarMat);

  const bodyGeo = new THREE.SphereGeometry(0.55, 16, 14);
  bodyGeo.translate(0, 0.85, 0);
  const bodyMat = new THREE.MeshStandardMaterial({
    color: isSelected ? 0xfde047 : 0xf59e0b,
    roughness: 0.28,
    metalness: 0.55,
    emissive: isSelected ? 0xb45309 : 0x000000,
    emissiveIntensity: isSelected ? 0.5 : 0,
  });
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.castShadow = true;

  const stemGeo = new THREE.CylinderGeometry(0.1, 0.1, 0.7, 10);
  stemGeo.translate(0, 1.55, 0);
  const wheelGeo = new THREE.TorusGeometry(0.35, 0.06, 8, 16);
  wheelGeo.rotateX(Math.PI / 2);
  wheelGeo.translate(0, 1.9, 0);
  const metalMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.25,
    metalness: 0.85,
  });
  const stem = new THREE.Mesh(stemGeo, metalMat);
  const wheel = new THREE.Mesh(wheelGeo, metalMat);

  g.add(collar, body, stem, wheel);
  disposables.push(collarGeo, collarMat, bodyGeo, bodyMat, stemGeo, wheelGeo, metalMat);
  return g;
}

function createTapMesh(
  isSelected: boolean,
  disposables: Array<{ dispose: () => void }>,
): THREE.Group {
  const g = new THREE.Group();

  const baseGeo = new THREE.CylinderGeometry(0.48, 0.56, 0.22, 16);
  baseGeo.translate(0, 0.11, 0);
  const baseMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.75,
    metalness: 0.2,
  });
  const base = new THREE.Mesh(baseGeo, baseMat);

  const postGeo = new THREE.CylinderGeometry(0.14, 0.16, 1.45, 12);
  postGeo.translate(0, 0.92, 0);
  const tapMat = new THREE.MeshStandardMaterial({
    color: isSelected ? 0x6ee7b7 : 0x10b981,
    roughness: 0.28,
    metalness: 0.45,
    emissive: isSelected ? 0x047857 : 0x000000,
    emissiveIntensity: isSelected ? 0.55 : 0,
  });
  const post = new THREE.Mesh(postGeo, tapMat);
  post.castShadow = true;

  const headGeo = new THREE.OctahedronGeometry(0.34, 1);
  headGeo.translate(0, 1.92, 0);
  const head = new THREE.Mesh(headGeo, tapMat);
  head.castShadow = true;

  const spoutGeo = new THREE.BoxGeometry(0.55, 0.14, 0.14);
  spoutGeo.translate(0.28, 1.42, 0);
  const spout = new THREE.Mesh(spoutGeo, baseMat);

  g.add(base, post, head, spout);
  disposables.push(baseGeo, baseMat, postGeo, tapMat, headGeo, spoutGeo);
  return g;
}

export function buildWaterNetwork(): WaterNetworkBuildResult {
  const nodesGroup = new THREE.Group();
  nodesGroup.name = 'wasco-dynamic-nodes';
  const pipesGroup = new THREE.Group();
  pipesGroup.name = 'wasco-dynamic-pipes';

  const hitMeshes: THREE.Mesh[] = [];
  let dynamicDisposables: Array<{ dispose: () => void }> = [];

  const clearAll = () => {
    while (nodesGroup.children.length > 0) nodesGroup.remove(nodesGroup.children[0]);
    while (pipesGroup.children.length > 0) pipesGroup.remove(pipesGroup.children[0]);
    hitMeshes.length = 0;
    dynamicDisposables.forEach((d) => d.dispose());
    dynamicDisposables = [];
  };

  const getNodeWorldPos = (node: NetworkNode, viewMode: AtlasViewMode): THREE.Vector3 => {
    const clamped = clampLatLngToMaseru(node.lat, node.lng);
    const { x, z } = latLngToWorldXZ(clamped.lat, clamped.lng);
    const y = viewMode === 'terrain' ? groundHeightAt(x, z) : groundHeightAt(x, z) * 0.65 + 0.5;
    return new THREE.Vector3(x, y, z);
  };

  const updateNetwork = (
    nodes: NetworkNode[],
    pipes: NetworkPipe[],
    selectedNodeId: string | null,
    selectedPipeId: string | null,
    viewMode: AtlasViewMode,
  ) => {
    clearAll();

    const nodeWorldMap = new Map<string, THREE.Vector3>();

    for (const node of nodes) {
      const pos = getNodeWorldPos(node, viewMode);
      nodeWorldMap.set(node.id, pos);
      const isSelected = node.id === selectedNodeId;

      let model: THREE.Group;
      if (node.type === 'water_source') {
        model = createWaterSourceMesh(isSelected, dynamicDisposables);
      } else if (node.type === 'joint') {
        model = createJointMesh(isSelected, dynamicDisposables);
      } else {
        model = createTapMesh(isSelected, dynamicDisposables);
      }

      model.position.copy(pos);
      if (isSelected) {
        model.scale.setScalar(1.22);
      }

      // Selection ring on ground / plane
      const ringGeo = new THREE.RingGeometry(0.95, 1.35, 24);
      ringGeo.rotateX(-Math.PI / 2);
      const ringMat = new THREE.MeshBasicMaterial({
        color: isSelected
          ? 0xffffff
          : node.type === 'water_source'
            ? 0x38bdf8
            : node.type === 'joint'
              ? 0xf59e0b
              : 0x10b981,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: isSelected ? 0.95 : 0.55,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.y = 0.06;
      model.add(ring);

      // Layer 1 hit proxy
      const hitGeo = new THREE.CylinderGeometry(1.4, 1.4, 3.0, 10);
      hitGeo.translate(0, 1.5, 0);
      const hitMat = new THREE.MeshBasicMaterial({ visible: false });
      const hitMesh = new THREE.Mesh(hitGeo, hitMat);
      hitMesh.layers.set(1);
      hitMesh.userData = { kind: 'node', node };
      model.add(hitMesh);

      nodesGroup.add(model);
      hitMeshes.push(hitMesh);
      dynamicDisposables.push(ringGeo, ringMat, hitGeo, hitMat);
    }

    // Automatically generate 3D pipes from registered pipe connections
    for (const pipe of pipes) {
      const pFrom = nodeWorldMap.get(pipe.fromNodeId);
      const pTo = nodeWorldMap.get(pipe.toNodeId);
      if (!pFrom || !pTo) continue;

      const isSelected = pipe.id === selectedPipeId;
      const curvePts: THREE.Vector3[] = [];
      const steps = viewMode === 'terrain' ? 24 : 8;

      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const x = THREE.MathUtils.lerp(pFrom.x, pTo.x, t);
        const z = THREE.MathUtils.lerp(pFrom.z, pTo.z, t);
        const y =
          viewMode === 'terrain'
            ? groundHeightAt(x, z) + 0.45
            : THREE.MathUtils.lerp(pFrom.y + 0.6, pTo.y + 0.6, t);
        curvePts.push(new THREE.Vector3(x, y, z));
      }

      const curve = new THREE.CatmullRomCurve3(curvePts);
      const tubeGeo = new THREE.TubeGeometry(curve, Math.max(12, steps * 2), 0.28, 10, false);
      const tubeMat = new THREE.MeshPhysicalMaterial({
        color: isSelected ? 0xfacc15 : 0x38bdf8,
        roughness: 0.26,
        metalness: 0.35,
        clearcoat: 0.6,
        emissive: isSelected ? 0x854d0e : 0x082f49,
        emissiveIntensity: isSelected ? 0.55 : 0.22,
      });
      const tubeMesh = new THREE.Mesh(tubeGeo, tubeMat);
      tubeMesh.castShadow = true;
      tubeMesh.layers.enable(1);
      tubeMesh.userData = { kind: 'pipe', pipe };

      pipesGroup.add(tubeMesh);
      hitMeshes.push(tubeMesh);
      dynamicDisposables.push(tubeGeo, tubeMat);
    }
  };

  return {
    nodesGroup,
    pipesGroup,
    hitMeshes,
    updateNetwork,
    dispose: () => {
      clearAll();
    },
  };
}

export function buildWorkerLocationMarker(): WorkerLocationMarkerResult {
  const group = new THREE.Group();
  group.name = 'wasco-worker-location';
  group.visible = false;

  const accuracyDiscGeo = new THREE.CircleGeometry(1, 36);
  accuracyDiscGeo.rotateX(-Math.PI / 2);
  const accuracyDiscMat = new THREE.MeshBasicMaterial({
    color: 0x3b82f6,
    transparent: true,
    opacity: 0.2,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const accuracyDisc = new THREE.Mesh(accuracyDiscGeo, accuracyDiscMat);
  accuracyDisc.position.y = 0.07;

  const accuracyRingGeo = new THREE.RingGeometry(0.92, 1.0, 36);
  accuracyRingGeo.rotateX(-Math.PI / 2);
  const accuracyRingMat = new THREE.MeshBasicMaterial({
    color: 0x60a5fa,
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide,
  });
  const accuracyRing = new THREE.Mesh(accuracyRingGeo, accuracyRingMat);
  accuracyRing.position.y = 0.09;

  const baseGeo = new THREE.CylinderGeometry(0.75, 0.85, 0.2, 24);
  baseGeo.translate(0, 0.14, 0);
  const whiteMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.25,
    metalness: 0.15,
    emissive: 0x1e3a8a,
    emissiveIntensity: 0.2,
  });
  const base = new THREE.Mesh(baseGeo, whiteMat);
  base.castShadow = true;

  const domeGeo = new THREE.SphereGeometry(0.55, 22, 16);
  domeGeo.translate(0, 0.42, 0);
  const blueMat = new THREE.MeshPhysicalMaterial({
    color: 0x2563eb,
    roughness: 0.2,
    metalness: 0.3,
    clearcoat: 0.75,
    emissive: 0x1d4ed8,
    emissiveIntensity: 0.65,
  });
  const dome = new THREE.Mesh(domeGeo, blueMat);
  dome.castShadow = true;

  const mastGeo = new THREE.CylinderGeometry(0.06, 0.06, 2.2, 10);
  mastGeo.translate(0, 1.75, 0);
  const mast = new THREE.Mesh(mastGeo, whiteMat);

  const beaconGeo = new THREE.OctahedronGeometry(0.42, 0);
  beaconGeo.translate(0, 3.05, 0);
  const beaconMat = new THREE.MeshPhysicalMaterial({
    color: 0x60a5fa,
    roughness: 0.15,
    metalness: 0.25,
    clearcoat: 0.8,
    emissive: 0x2563eb,
    emissiveIntensity: 0.85,
  });
  const beacon = new THREE.Mesh(beaconGeo, beaconMat);
  beacon.castShadow = true;

  group.add(accuracyDisc, accuracyRing, base, dome, mast, beacon);

  const disposables: Array<{ dispose: () => void }> = [
    accuracyDiscGeo,
    accuracyDiscMat,
    accuracyRingGeo,
    accuracyRingMat,
    baseGeo,
    whiteMat,
    domeGeo,
    blueMat,
    mastGeo,
    beaconGeo,
    beaconMat,
  ];

  const update = (location: WorkerLocationPoint | null, viewMode: AtlasViewMode) => {
    if (!location || !Number.isFinite(location.lat) || !Number.isFinite(location.lng)) {
      group.visible = false;
      return;
    }

    const clamped = clampLatLngToMaseru(location.lat, location.lng);
    const { x, z } = latLngToWorldXZ(clamped.lat, clamped.lng);
    const y = viewMode === 'terrain' ? groundHeightAt(x, z) : groundHeightAt(x, z) * 0.65 + 0.5;
    group.position.set(x, y, z);

    const accMeters =
      typeof location.accuracyMeters === 'number' && Number.isFinite(location.accuracyMeters)
        ? location.accuracyMeters
        : 35;
    const radius = Math.max(1.4, Math.min(7.5, accMeters / 35));
    accuracyDisc.scale.set(radius, radius, 1);
    accuracyRing.scale.set(radius, radius, 1);
    group.visible = true;
  };

  return {
    group,
    update,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
