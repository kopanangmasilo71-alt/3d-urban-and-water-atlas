import * as THREE from 'three';
import {
  MASERU_BOUNDS,
  WATER_SURFACE_Y,
  elevationMetersAtXZ,
  groundHeightAt,
  mohokareRiverCenterX,
  riverDistanceAtXZ,
} from '../shared/maseruGis.ts';

export interface TerrainBuildResult {
  group: THREE.Group;
  terrainMesh: THREE.Mesh;
  contourLines: THREE.LineSegments;
  topologyGrid: THREE.GridHelper;
  dispose: () => void;
}

function getNaturalColorForPoint(x: number, z: number, elev: number, slope: number): THREE.Color {
  const c = new THREE.Color();
  const absRiver = Math.abs(riverDistanceAtXZ(x, z));

  if (absRiver < 7.5 && elev < 1515) {
    c.setHex(0x6c7a5f);
    return c;
  }
  if (absRiver < 13) {
    c.setHex(0x6d9c58);
    return c;
  }

  if (slope > 0.34 || elev > 1675) {
    const cliffBlend = Math.min(1, Math.max(0, (slope - 0.28) * 2.4));
    const plateauGrass = new THREE.Color(0x95ab63);
    const sandstoneRock = new THREE.Color(0xb69571);
    c.copy(plateauGrass).lerp(sandstoneRock, Math.max(cliffBlend, elev > 1715 ? 0.55 : 0.2));
    return c;
  }

  const t = Math.min(1, Math.max(0, (elev - 1518) / 140));
  const lowGrass = new THREE.Color(0x7fad5f);
  const highGrass = new THREE.Color(0xa1b168);
  c.copy(lowGrass).lerp(highGrass, t);
  return c;
}

function buildContourLinesGeometry(
  halfExtent: number,
  gridRes: number,
  intervalMeters: number,
): THREE.BufferGeometry {
  const step = (halfExtent * 2) / gridRes;
  const vertices: number[] = [];
  const colors: number[] = [];

  const elevGrid: number[][] = [];
  for (let ix = 0; ix <= gridRes; ix++) {
    const col: number[] = [];
    for (let iz = 0; iz <= gridRes; iz++) {
      const x = -halfExtent + ix * step;
      const z = -halfExtent + iz * step;
      col.push(elevationMetersAtXZ(x, z));
    }
    elevGrid.push(col);
  }

  const getWorldY = (x: number, z: number) => groundHeightAt(x, z) + 0.08;

  for (let level = 1520; level <= 1820; level += intervalMeters) {
    const isMajor = level % 60 === 0;
    const cr = isMajor ? 0.14 : 0.22;
    const cg = isMajor ? 0.22 : 0.3;
    const cb = isMajor ? 0.28 : 0.34;

    for (let ix = 0; ix < gridRes; ix++) {
      for (let iz = 0; iz < gridRes; iz++) {
        const x0 = -halfExtent + ix * step;
        const x1 = x0 + step;
        const z0 = -halfExtent + iz * step;
        const z1 = z0 + step;

        const v0 = elevGrid[ix][iz];
        const v1 = elevGrid[ix + 1][iz];
        const v2 = elevGrid[ix + 1][iz + 1];
        const v3 = elevGrid[ix][iz + 1];

        const crossings: Array<[number, number]> = [];
        const checkEdge = (ax: number, az: number, av: number, bx: number, bz: number, bv: number) => {
          if ((av < level && bv >= level) || (bv < level && av >= level)) {
            const t = (level - av) / (bv - av);
            crossings.push([ax + (bx - ax) * t, az + (bz - az) * t]);
          }
        };

        checkEdge(x0, z0, v0, x1, z0, v1);
        checkEdge(x1, z0, v1, x1, z1, v2);
        checkEdge(x1, z1, v2, x0, z1, v3);
        checkEdge(x0, z1, v3, x0, z0, v0);

        if (crossings.length >= 2) {
          for (let k = 0; k + 1 < crossings.length; k += 2) {
            const [ax, az] = crossings[k];
            const [bx, bz] = crossings[k + 1];
            vertices.push(ax, getWorldY(ax, az), az);
            vertices.push(bx, getWorldY(bx, bz), bz);
            colors.push(cr, cg, cb, cr, cg, cb);
          }
        }
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geo;
}

export function buildMaseruTerrain(): TerrainBuildResult {
  const group = new THREE.Group();
  group.name = 'maseru-terrain-only';
  const disposables: Array<{ dispose: () => void }> = [];

  const halfExtent = MASERU_BOUNDS.worldHalfExtent;
  const segs = 200;
  const terrainGeo = new THREE.PlaneGeometry(halfExtent * 2, halfExtent * 2, segs, segs);
  terrainGeo.rotateX(-Math.PI / 2);

  const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
  const vertCount = posAttr.count;
  const naturalColors = new Float32Array(vertCount * 3);

  for (let i = 0; i < vertCount; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    posAttr.setY(i, groundHeightAt(x, z));
  }
  terrainGeo.computeVertexNormals();

  const normAttr = terrainGeo.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < vertCount; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const elev = elevationMetersAtXZ(x, z);
    const slope = 1 - Math.max(0, Math.min(1, normAttr.getY(i)));
    const nc = getNaturalColorForPoint(x, z, elev, slope);
    naturalColors[i * 3] = nc.r;
    naturalColors[i * 3 + 1] = nc.g;
    naturalColors[i * 3 + 2] = nc.b;
  }

  terrainGeo.setAttribute('color', new THREE.BufferAttribute(naturalColors, 3));

  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.03,
  });

  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);
  disposables.push(terrainGeo, terrainMat);

  // Horizon skirt
  const skirtGeo = new THREE.RingGeometry(halfExtent * 1.38, halfExtent * 4.5, 64, 1);
  skirtGeo.rotateX(-Math.PI / 2);
  const skirtMat = new THREE.MeshStandardMaterial({
    color: 0x8aa16b,
    roughness: 0.95,
    metalness: 0.0,
  });
  const skirtMesh = new THREE.Mesh(skirtGeo, skirtMat);
  skirtMesh.position.y = 0.55;
  group.add(skirtMesh);
  disposables.push(skirtGeo, skirtMat);

  // Mohokare River channel
  const riverPoints: number[] = [];
  const riverIndices: number[] = [];
  const riverSegs = 120;
  for (let i = 0; i <= riverSegs; i++) {
    const z = -halfExtent + (i / riverSegs) * halfExtent * 2;
    const cx = mohokareRiverCenterX(z);
    const halfWidth = 6.2 + Math.sin(z * 0.08) * 1.1;
    riverPoints.push(cx - halfWidth, WATER_SURFACE_Y, z, cx + halfWidth, WATER_SURFACE_Y, z);
    if (i < riverSegs) {
      const b = i * 2;
      riverIndices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }
  }
  const riverGeo = new THREE.BufferGeometry();
  riverGeo.setAttribute('position', new THREE.Float32BufferAttribute(riverPoints, 3));
  riverGeo.setIndex(riverIndices);
  riverGeo.computeVertexNormals();
  const riverMat = new THREE.MeshPhysicalMaterial({
    color: 0x1d7ea8,
    roughness: 0.14,
    metalness: 0.18,
    clearcoat: 0.85,
    clearcoatRoughness: 0.15,
    transparent: true,
    opacity: 0.92,
  });
  const riverMesh = new THREE.Mesh(riverGeo, riverMat);
  riverMesh.receiveShadow = true;
  group.add(riverMesh);
  disposables.push(riverGeo, riverMat);

  // 15m Contour Lines
  const contourGeo = buildContourLinesGeometry(halfExtent, 130, 15);
  const contourMat = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.38,
  });
  const contourLines = new THREE.LineSegments(contourGeo, contourMat);
  group.add(contourLines);
  disposables.push(contourGeo, contourMat);

  // Subtle spatial grid shown only in Topology Mode (when terrain is hidden)
  const topologyGrid = new THREE.GridHelper(halfExtent * 2, 36, 0x1e3a5f, 0x0f253a);
  topologyGrid.position.y = 0;
  topologyGrid.visible = false;
  disposables.push(topologyGrid);

  return {
    group,
    terrainMesh,
    contourLines,
    topologyGrid,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
