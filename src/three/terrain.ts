import * as THREE from 'three';
import {
  MASERU_BOUNDS,
  MASERU_ROAD_CORRIDORS,
  WATER_SURFACE_Y,
  elevationMetersAtXZ,
  groundHeightAt,
  latLngToWorldXZ,
  mohokareRiverCenterX,
  riverDistanceAtXZ,
} from '../shared/maseruGis.ts';
import type { MaterialPalette } from './materials.ts';

export type TerrainColorMode = 'natural' | 'elevation' | 'blueprint';

export interface TerrainBuildResult {
  group: THREE.Group;
  terrainMesh: THREE.Mesh;
  contourLines: THREE.LineSegments;
  roadsGroup: THREE.Group;
  urbanBlocksGroup: THREE.Group;
  foliageGroup: THREE.Group;
  setTerrainColorMode: (mode: TerrainColorMode) => void;
  dispose: () => void;
}

function getNaturalColorForPoint(x: number, z: number, elev: number, slope: number): THREE.Color {
  const c = new THREE.Color();
  const riverDist = riverDistanceAtXZ(x, z);
  const absRiver = Math.abs(riverDist);

  // Riverbed & riparian bank
  if (absRiver < 7.5 && elev < 1515) {
    c.setHex(0x6c7a5f);
    return c;
  }
  if (absRiver < 13) {
    c.setHex(0x6d9c58); // lush riparian grass
    return c;
  }

  // Golf course / Victoria greenbelt
  const golfDist = Math.hypot(x + 21, z + 13);
  if (golfDist < 13) {
    c.setHex(0x5fa14d);
    return c;
  }

  // Steep sandstone escarpment / cliff faces
  if (slope > 0.34 || elev > 1675) {
    const cliffBlend = Math.min(1, Math.max(0, (slope - 0.28) * 2.4));
    const plateauGrass = new THREE.Color(0x95ab63);
    const sandstoneRock = new THREE.Color(0xb69571);
    c.copy(plateauGrass).lerp(sandstoneRock, Math.max(cliffBlend, elev > 1715 ? 0.55 : 0.2));
    return c;
  }

  // Urban CBD terrace vs suburban grassland
  const cbdDist = Math.hypot(x + 4, z - 1);
  if (cbdDist < 22 && elev < 1575) {
    c.setHex(0x88ab6e); // clean urban planning greensward
    return c;
  }

  // Elevation-driven highland grass variation
  const t = Math.min(1, Math.max(0, (elev - 1518) / 140));
  const lowGrass = new THREE.Color(0x7fad5f);
  const highGrass = new THREE.Color(0xa1b168);
  c.copy(lowGrass).lerp(highGrass, t);
  return c;
}

function getHypsometricColorForElevation(elev: number): THREE.Color {
  const t = Math.min(1, Math.max(0, (elev - 1508) / 280));
  const c = new THREE.Color();
  if (t < 0.25) {
    c.setHex(0x1d4ed8).lerp(new THREE.Color(0x10b981), t / 0.25);
  } else if (t < 0.55) {
    c.setHex(0x10b981).lerp(new THREE.Color(0xfacc15), (t - 0.25) / 0.3);
  } else if (t < 0.8) {
    c.setHex(0xfacc15).lerp(new THREE.Color(0xf97316), (t - 0.55) / 0.25);
  } else {
    c.setHex(0xf97316).lerp(new THREE.Color(0xdc2626), (t - 0.8) / 0.2);
  }
  return c;
}

function getBlueprintColorForElevation(elev: number, slope: number): THREE.Color {
  const t = Math.min(1, Math.max(0, (elev - 1508) / 260));
  const c = new THREE.Color(0x0f2537);
  c.lerp(new THREE.Color(0x1d4d6b), t);
  if (slope > 0.35) {
    c.lerp(new THREE.Color(0x38bdf8), 0.25);
  }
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

  const getElev = (ix: number, iz: number) => {
    const x = -halfExtent + ix * step;
    const z = -halfExtent + iz * step;
    return elevationMetersAtXZ(x, z);
  };

  const getWorldY = (x: number, z: number) => groundHeightAt(x, z) + 0.09;

  // Marching squares for crisp continuous topographic contour lines
  const elevGrid: number[][] = [];
  for (let ix = 0; ix <= gridRes; ix++) {
    const col: number[] = [];
    for (let iz = 0; iz <= gridRes; iz++) {
      col.push(getElev(ix, iz));
    }
    elevGrid.push(col);
  }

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

function buildRoadRibbonGeometry(points: Array<{ x: number; z: number }>, width: number): THREE.BufferGeometry {
  const curvePoints = points.map((p) => new THREE.Vector3(p.x, groundHeightAt(p.x, p.z) + 0.14, p.z));
  const curve = new THREE.CatmullRomCurve3(curvePoints);
  const samples = 72;
  const sampled = curve.getPoints(samples);

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const halfW = width * 0.5;

  for (let i = 0; i <= samples; i++) {
    const pt = sampled[i];
    const next = sampled[Math.min(samples, i + 1)];
    const prev = sampled[Math.max(0, i - 1)];
    const tx = next.x - prev.x;
    const tz = next.z - prev.z;
    const len = Math.hypot(tx, tz) || 1;
    const nx = -tz / len;
    const nz = tx / len;

    const lx = pt.x + nx * halfW;
    const lz = pt.z + nz * halfW;
    const rx = pt.x - nx * halfW;
    const rz = pt.z - nz * halfW;

    const ly = groundHeightAt(lx, lz) + 0.12;
    const ry = groundHeightAt(rx, rz) + 0.12;

    positions.push(lx, ly, lz, rx, ry, rz);
    const v = i / samples;
    uvs.push(0, v, 1, v);

    if (i < samples) {
      const base = i * 2;
      indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function buildMaseruTerrain(palette: MaterialPalette): TerrainBuildResult {
  const group = new THREE.Group();
  group.name = 'maseru-terrain-root';
  const disposables: Array<{ dispose: () => void }> = [];

  const halfExtent = MASERU_BOUNDS.worldHalfExtent;
  const segs = 200;
  const terrainGeo = new THREE.PlaneGeometry(halfExtent * 2, halfExtent * 2, segs, segs);
  terrainGeo.rotateX(-Math.PI / 2);

  const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
  const vertCount = posAttr.count;
  const naturalColors = new Float32Array(vertCount * 3);
  const elevationColors = new Float32Array(vertCount * 3);
  const blueprintColors = new Float32Array(vertCount * 3);

  for (let i = 0; i < vertCount; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const y = groundHeightAt(x, z);
    posAttr.setY(i, y);
  }
  terrainGeo.computeVertexNormals();

  const normAttr = terrainGeo.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < vertCount; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const elev = elevationMetersAtXZ(x, z);
    const ny = normAttr.getY(i);
    const slope = 1 - Math.max(0, Math.min(1, ny));

    const nc = getNaturalColorForPoint(x, z, elev, slope);
    naturalColors[i * 3] = nc.r;
    naturalColors[i * 3 + 1] = nc.g;
    naturalColors[i * 3 + 2] = nc.b;

    const ec = getHypsometricColorForElevation(elev);
    elevationColors[i * 3] = ec.r;
    elevationColors[i * 3 + 1] = ec.g;
    elevationColors[i * 3 + 2] = ec.b;

    const bc = getBlueprintColorForElevation(elev, slope);
    blueprintColors[i * 3] = bc.r;
    blueprintColors[i * 3 + 1] = bc.g;
    blueprintColors[i * 3 + 2] = bc.b;
  }

  terrainGeo.setAttribute('color', new THREE.BufferAttribute(naturalColors.slice(), 3));

  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.03,
  });

  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  terrainMesh.castShadow = false;
  group.add(terrainMesh);
  disposables.push(terrainGeo, terrainMat);

  // Extended distant surround skirt so outdoor landscape fades organically into horizon fog
  const skirtGeo = new THREE.RingGeometry(halfExtent * 1.38, halfExtent * 4.5, 64, 1);
  skirtGeo.rotateX(-Math.PI / 2);
  const skirtMat = new THREE.MeshStandardMaterial({
    color: 0x8aa16b,
    roughness: 0.95,
    metalness: 0.0,
  });
  const skirtMesh = new THREE.Mesh(skirtGeo, skirtMat);
  skirtMesh.position.y = 0.55;
  skirtMesh.receiveShadow = false;
  group.add(skirtMesh);
  disposables.push(skirtGeo, skirtMat);

  // Mohokare (Caledon) River water surface ribbon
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

  // Topographic Contour Lines (15m interval)
  const contourGeo = buildContourLinesGeometry(halfExtent, 130, 15);
  const contourMat = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.42,
  });
  const contourLines = new THREE.LineSegments(contourGeo, contourMat);
  group.add(contourLines);
  disposables.push(contourGeo, contourMat);

  // Road Corridors
  const roadsGroup = new THREE.Group();
  roadsGroup.name = 'maseru-roads';
  for (const corridor of MASERU_ROAD_CORRIDORS) {
    const worldPts = corridor.points.map((pt) => latLngToWorldXZ(pt.lat, pt.lng));
    const roadGeo = buildRoadRibbonGeometry(worldPts, corridor.width);
    const roadMesh = new THREE.Mesh(roadGeo, palette.roadAsphalt);
    roadMesh.receiveShadow = true;
    roadsGroup.add(roadMesh);
    disposables.push(roadGeo);
  }
  group.add(roadsGroup);

  // Urban Neighborhood Building Massing (InstancedMesh)
  const urbanBlocksGroup = new THREE.Group();
  urbanBlocksGroup.name = 'maseru-urban-blocks';
  const blockGeo = new THREE.BoxGeometry(1, 1, 1);
  // Shift pivot to bottom-center so buildings sit flush on terrain
  blockGeo.translate(0, 0.5, 0);
  const blockMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.78,
    metalness: 0.06,
  });

  const blockCandidates: Array<{
    x: number;
    y: number;
    z: number;
    sx: number;
    sy: number;
    sz: number;
    rot: number;
    color: THREE.Color;
  }> = [];

  // Deterministic pseudo-random urban clusters (CBD, Maseru West, Qoaling, Mabote, Moshoeshoe Ind.)
  let seed = 4219;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  const zones = [
    { cx: -5, cz: 3, radius: 19, count: 110, minH: 0.7, maxH: 2.3, industrial: false }, // CBD outskirts
    { cx: -16, cz: 18, radius: 16, count: 65, minH: 0.8, maxH: 1.7, industrial: true }, // Moshoeshoe Industrial
    { cx: -20, cz: 2, radius: 14, count: 55, minH: 0.55, maxH: 1.1, industrial: false }, // Maseru West
    { cx: 14, cz: 26, radius: 22, count: 95, minH: 0.45, maxH: 0.95, industrial: false }, // Qoaling / Ha Tsolo
    { cx: 24, cz: -24, radius: 22, count: 90, minH: 0.45, maxH: 1.0, industrial: false }, // Mabote / Upper North
    { cx: 18, cz: 4, radius: 16, count: 60, minH: 0.5, maxH: 1.25, industrial: false }, // Hillsview / Cathedral
  ];

  const paletteHexes = [0xe2dcd0, 0xd4c9b8, 0xc9b9a3, 0xcbd5e1, 0xbfd0db, 0xd9a78c];

  for (const zDef of zones) {
    for (let i = 0; i < zDef.count; i++) {
      const angle = rand() * Math.PI * 2;
      const dist = Math.sqrt(rand()) * zDef.radius;
      const x = zDef.cx + Math.cos(angle) * dist;
      const z = zDef.cz + Math.sin(angle) * dist;

      // Avoid placing inside Mohokare River or right on top of core landmark plazas
      if (Math.abs(riverDistanceAtXZ(x, z)) < 14) continue;
      if (Math.hypot(x + 14.4, z + 1.1) < 3.5) continue; // Basotho Hat
      if (Math.hypot(x - 17.6, z + 7.2) < 6.0) continue; // Setsoto Stadium
      if (Math.hypot(x - 6.4, z + 4.0) < 4.5) continue; // State House
      if (Math.hypot(x + 10.4, z - 4.0) < 4.5) continue; // Pioneer Mall

      const elev = elevationMetersAtXZ(x, z);
      if (elev > 1675) continue; // Skip steep escarpment cliffs

      const y = groundHeightAt(x, z);
      const sx = zDef.industrial ? 1.5 + rand() * 1.9 : 0.75 + rand() * 1.05;
      const sz = zDef.industrial ? 1.2 + rand() * 1.5 : 0.75 + rand() * 1.0;
      const sy = zDef.minH + rand() * (zDef.maxH - zDef.minH);
      const hex = zDef.industrial ? 0xcfd6de : paletteHexes[Math.floor(rand() * paletteHexes.length)];

      blockCandidates.push({
        x,
        y: y - 0.08,
        z,
        sx,
        sy,
        sz,
        rot: rand() * Math.PI,
        color: new THREE.Color(hex),
      });
    }
  }

  const instancedBlocks = new THREE.InstancedMesh(blockGeo, blockMat, blockCandidates.length);
  instancedBlocks.castShadow = true;
  instancedBlocks.receiveShadow = true;
  const dummy = new THREE.Object3D();
  blockCandidates.forEach((b, idx) => {
    dummy.position.set(b.x, b.y, b.z);
    dummy.rotation.set(0, b.rot, 0);
    dummy.scale.set(b.sx, b.sy, b.sz);
    dummy.updateMatrix();
    instancedBlocks.setMatrixAt(idx, dummy.matrix);
    instancedBlocks.setColorAt(idx, b.color);
  });
  instancedBlocks.instanceMatrix.needsUpdate = true;
  if (instancedBlocks.instanceColor) instancedBlocks.instanceColor.needsUpdate = true;
  instancedBlocks.computeBoundingSphere();
  urbanBlocksGroup.add(instancedBlocks);
  group.add(urbanBlocksGroup);
  disposables.push(blockGeo, blockMat);

  // Highland Tree Groves (2-part InstancedMesh: trunks + layered canopies)
  const foliageGroup = new THREE.Group();
  foliageGroup.name = 'maseru-foliage';

  const trunkGeo = new THREE.CylinderGeometry(0.08, 0.13, 0.75, 6);
  trunkGeo.translate(0, 0.375, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4f35, roughness: 0.92, metalness: 0.02 });

  const crownGeo = new THREE.DodecahedronGeometry(0.68, 1);
  crownGeo.scale(1.15, 0.85, 1.15);
  crownGeo.translate(0, 1.05, 0);
  const crownMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, metalness: 0.02 });

  const treeSpots: Array<{ x: number; y: number; z: number; scale: number; rot: number; tint: THREE.Color }> = [];
  const treeClusters = [
    { cx: -25, cz: -14, r: 12, count: 48 }, // Victoria / Golf course trees
    { cx: 5, cz: -20, r: 14, count: 42 }, // Mejametalana north grove
    { cx: 36, cz: -12, r: 16, count: 55 }, // Foothills woodland
    { cx: -42, cz: 26, r: 14, count: 40 }, // Riparian willow belt
    { cx: -46, cz: -38, r: 15, count: 38 }, // Northern river bend
    { cx: 38, cz: 32, r: 15, count: 44 }, // South-east hills
  ];
  const greenTints = [0x3b6e34, 0x477d3d, 0x528a42, 0x35622f];

  for (const tc of treeClusters) {
    for (let i = 0; i < tc.count; i++) {
      const ang = rand() * Math.PI * 2;
      const d = Math.sqrt(rand()) * tc.r;
      const x = tc.cx + Math.cos(ang) * d;
      const z = tc.cz + Math.sin(ang) * d;
      if (Math.abs(riverDistanceAtXZ(x, z)) < 11) continue;
      const elev = elevationMetersAtXZ(x, z);
      if (elev > 1690) continue;
      const y = groundHeightAt(x, z) - 0.05;
      treeSpots.push({
        x,
        y,
        z,
        scale: 0.85 + rand() * 0.45,
        rot: rand() * Math.PI * 2,
        tint: new THREE.Color(greenTints[Math.floor(rand() * greenTints.length)]),
      });
    }
  }

  const instTrunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeSpots.length);
  const instCrowns = new THREE.InstancedMesh(crownGeo, crownMat, treeSpots.length);
  instCrowns.castShadow = true;
  instCrowns.receiveShadow = true;

  treeSpots.forEach((t, idx) => {
    dummy.position.set(t.x, t.y, t.z);
    dummy.rotation.set(0, t.rot, 0);
    dummy.scale.setScalar(t.scale);
    dummy.updateMatrix();
    instTrunks.setMatrixAt(idx, dummy.matrix);
    instCrowns.setMatrixAt(idx, dummy.matrix);
    instCrowns.setColorAt(idx, t.tint);
  });
  instTrunks.instanceMatrix.needsUpdate = true;
  instCrowns.instanceMatrix.needsUpdate = true;
  if (instCrowns.instanceColor) instCrowns.instanceColor.needsUpdate = true;
  instTrunks.computeBoundingSphere();
  instCrowns.computeBoundingSphere();

  foliageGroup.add(instTrunks, instCrowns);
  group.add(foliageGroup);
  disposables.push(trunkGeo, trunkMat, crownGeo, crownMat);

  const setTerrainColorMode = (mode: TerrainColorMode) => {
    const colorAttr = terrainGeo.attributes.color as THREE.BufferAttribute;
    const source =
      mode === 'natural'
        ? naturalColors
        : mode === 'elevation'
          ? elevationColors
          : blueprintColors;
    (colorAttr.array as Float32Array).set(source);
    colorAttr.needsUpdate = true;

    skirtMat.color.setHex(mode === 'blueprint' ? 0x0d2130 : mode === 'elevation' ? 0x264e3d : 0x8aa16b);
    contourMat.color.setHex(mode === 'blueprint' ? 0x38bdf8 : 0xffffff);
    contourMat.opacity = mode === 'blueprint' ? 0.65 : 0.42;
  };

  return {
    group,
    terrainMesh,
    contourLines,
    roadsGroup,
    urbanBlocksGroup,
    foliageGroup,
    setTerrainColorMode,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
