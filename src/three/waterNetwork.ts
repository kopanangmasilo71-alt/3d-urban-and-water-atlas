import * as THREE from 'three';
import {
  WASCO_TRUNK_NETWORK,
  clampLatLngToMaseru,
  findNearestPipelineConnection,
  groundHeightAt,
  latLngToWorldXZ,
  type CoordinateSubmission,
} from '../shared/maseruGis.ts';

export interface WaterNetworkBuildResult {
  pipelinesGroup: THREE.Group;
  pinsGroup: THREE.Group;
  pinHitMeshes: THREE.Mesh[];
  updateSubmissions: (submissions: CoordinateSubmission[], selectedPinId: string | null) => void;
  dispose: () => void;
}

function getCategoryColor(category: CoordinateSubmission['category'], verified: boolean): number {
  switch (category) {
    case 'leak':
    case 'sewer_flooding':
    case 'pollution':
      return 0xef4444; // Alert crimson
    case 'low_pressure':
    case 'blockage':
    case 'broken_cover':
      return 0xf59e0b; // Service amber
    case 'tank':
    case 'water_source':
      return 0x0ea5e9; // Bulk water cyan-blue
    case 'valve':
    case 'junction':
    case 'pipeline_node':
    default:
      return verified ? 0x10b981 : 0x38bdf8;
  }
}

export function buildWaterNetwork(): WaterNetworkBuildResult {
  const pipelinesGroup = new THREE.Group();
  pipelinesGroup.name = 'wasco-trunk-pipelines';
  const pinsGroup = new THREE.Group();
  pinsGroup.name = 'uploaded-coordinate-pins';

  const staticDisposables: Array<{ dispose: () => void }> = [];
  let pinDisposables: Array<{ dispose: () => void }> = [];
  const pinHitMeshes: THREE.Mesh[] = [];

  const primaryMat = new THREE.MeshPhysicalMaterial({
    color: 0x2563eb,
    roughness: 0.28,
    metalness: 0.25,
    clearcoat: 0.6,
    clearcoatRoughness: 0.2,
  });

  const secondaryMat = new THREE.MeshPhysicalMaterial({
    color: 0x10b981,
    roughness: 0.3,
    metalness: 0.2,
    clearcoat: 0.5,
    emissive: 0x042f2e,
    emissiveIntensity: 0.25,
  });

  const collarMat = new THREE.MeshStandardMaterial({
    color: 0x1e3a8a,
    roughness: 0.55,
    metalness: 0.3,
  });

  staticDisposables.push(primaryMat, secondaryMat, collarMat);

  // Build WASCO trunk & distribution mains following terrain height + thrust block collars
  for (const pipe of WASCO_TRUNK_NETWORK) {
    const curvePts: THREE.Vector3[] = [];
    for (let i = 0; i < pipe.points.length; i++) {
      const curr = latLngToWorldXZ(pipe.points[i].lat, pipe.points[i].lng);
      curvePts.push(new THREE.Vector3(curr.x, groundHeightAt(curr.x, curr.z) + 0.42, curr.z));

      if (i < pipe.points.length - 1) {
        const next = latLngToWorldXZ(pipe.points[i + 1].lat, pipe.points[i + 1].lng);
        const mx = (curr.x + next.x) * 0.5;
        const mz = (curr.z + next.z) * 0.5;
        curvePts.push(new THREE.Vector3(mx, groundHeightAt(mx, mz) + 0.42, mz));
      }
    }

    const curve = new THREE.CatmullRomCurve3(curvePts);
    const radius = pipe.tier === 'primary' ? 0.36 : 0.24;
    const tubeGeo = new THREE.TubeGeometry(curve, 64, radius, 10, false);
    const tubeMesh = new THREE.Mesh(
      tubeGeo,
      pipe.tier === 'primary' ? primaryMat : secondaryMat,
    );
    tubeMesh.castShadow = true;
    pipelinesGroup.add(tubeMesh);
    staticDisposables.push(tubeGeo);

    // Concrete thrust-block collars at pipeline bends
    const blockGeo = new THREE.BoxGeometry(radius * 2.9, radius * 2.5, radius * 2.9);
    staticDisposables.push(blockGeo);
    pipe.points.forEach((pt) => {
      const { x, z } = latLngToWorldXZ(pt.lat, pt.lng);
      const y = groundHeightAt(x, z) + 0.42;
      const collar = new THREE.Mesh(blockGeo, collarMat);
      collar.position.set(x, y, z);
      collar.castShadow = true;
      pipelinesGroup.add(collar);
    });
  }

  // Shared geometries for dynamic coordinate pins
  const baseRingGeo = new THREE.RingGeometry(0.55, 0.88, 24);
  baseRingGeo.rotateX(-Math.PI / 2);
  const mastGeo = new THREE.CylinderGeometry(0.06, 0.08, 2.4, 10);
  mastGeo.translate(0, 1.2, 0);
  const headGeo = new THREE.OctahedronGeometry(0.45, 1);
  headGeo.translate(0, 2.75, 0);
  const hitGeo = new THREE.CylinderGeometry(0.95, 0.95, 3.6, 8);
  hitGeo.translate(0, 1.8, 0);
  const mastMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.3,
    metalness: 0.75,
  });

  staticDisposables.push(baseRingGeo, mastGeo, headGeo, hitGeo, mastMat);

  const clearPins = () => {
    while (pinsGroup.children.length > 0) {
      pinsGroup.remove(pinsGroup.children[0]);
    }
    pinHitMeshes.length = 0;
    pinDisposables.forEach((d) => d.dispose());
    pinDisposables = [];
  };

  const updateSubmissions = (
    submissions: CoordinateSubmission[],
    selectedPinId: string | null,
  ) => {
    clearPins();

    for (const sub of submissions) {
      const { lat, lng } = clampLatLngToMaseru(sub.lat, sub.lng);
      const { x, z } = latLngToWorldXZ(lat, lng);
      const y = groundHeightAt(x, z);
      const isSelected = sub.id === selectedPinId;
      const colorHex = getCategoryColor(sub.category, sub.verified);

      const pinGroup = new THREE.Group();
      pinGroup.position.set(x, y, z);
      if (isSelected) {
        pinGroup.scale.setScalar(1.32);
      }

      const headMat = new THREE.MeshStandardMaterial({
        color: colorHex,
        emissive: colorHex,
        emissiveIntensity: isSelected ? 0.65 : 0.28,
        roughness: 0.25,
        metalness: 0.35,
      });

      const ringMat = new THREE.MeshBasicMaterial({
        color: isSelected ? 0xffffff : colorHex,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: isSelected ? 0.95 : 0.72,
      });

      const baseRing = new THREE.Mesh(baseRingGeo, ringMat);
      baseRing.position.y = 0.08;

      const mast = new THREE.Mesh(mastGeo, mastMat);
      mast.castShadow = true;

      const head = new THREE.Mesh(headGeo, headMat);
      head.castShadow = true;

      const hitMat = new THREE.MeshBasicMaterial({ visible: false });
      const hitMesh = new THREE.Mesh(hitGeo, hitMat);
      hitMesh.layers.set(1);
      hitMesh.userData = { kind: 'pin', submission: sub };

      pinGroup.add(baseRing, mast, head, hitMesh);
      pinsGroup.add(pinGroup);
      pinHitMeshes.push(hitMesh);
      pinDisposables.push(headMat, ringMat, hitMat);

      // Lateral connection line reconstructing topology from coordinate to nearest trunk main
      const nearest = findNearestPipelineConnection(lat, lng);
      const targetXZ = latLngToWorldXZ(nearest.nearestPoint.lat, nearest.nearestPoint.lng);
      const targetY = groundHeightAt(targetXZ.x, targetXZ.z) + 0.42;

      const midX = (x + targetXZ.x) * 0.5;
      const midZ = (z + targetXZ.z) * 0.5;
      const midY = groundHeightAt(midX, midZ) + 0.35;

      const lineGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(x, y + 0.32, z),
        new THREE.Vector3(midX, midY, midZ),
        new THREE.Vector3(targetXZ.x, targetY, targetXZ.z),
      ]);
      const lineMat = new THREE.LineDashedMaterial({
        color: isSelected ? 0xfef08a : colorHex,
        dashSize: 0.7,
        gapSize: 0.35,
        transparent: true,
        opacity: isSelected ? 0.95 : 0.65,
      });
      const linkLine = new THREE.Line(lineGeo, lineMat);
      linkLine.computeLineDistances();
      pinsGroup.add(linkLine);
      pinDisposables.push(lineGeo, lineMat);
    }
  };

  return {
    pipelinesGroup,
    pinsGroup,
    pinHitMeshes,
    updateSubmissions,
    dispose: () => {
      clearPins();
      staticDisposables.forEach((d) => d.dispose());
    },
  };
}
