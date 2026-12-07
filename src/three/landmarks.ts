import * as THREE from 'three';
import {
  MASERU_LANDMARKS,
  WATER_SURFACE_Y,
  groundHeightAt,
  latLngToWorldXZ,
  type MaseruLandmark,
} from '../shared/maseruGis.ts';
import type { MaterialPalette } from './materials.ts';

export interface LandmarkBuildResult {
  group: THREE.Group;
  hitMeshes: THREE.Mesh[];
  landmarkGroups: Map<string, THREE.Group>;
  dispose: () => void;
}

function addContactShadow(
  parent: THREE.Group,
  radius: number,
  palette: MaterialPalette,
  disposables: Array<{ dispose: () => void }>,
): void {
  const geo = new THREE.PlaneGeometry(radius * 2, radius * 2);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, palette.contactShadow);
  mesh.position.y = 0.04;
  mesh.renderOrder = 1;
  parent.add(mesh);
  disposables.push(geo);
}

function addHitProxy(
  parent: THREE.Group,
  landmark: MaseruLandmark,
  width: number,
  height: number,
  depth: number,
  hitMeshes: THREE.Mesh[],
  disposables: Array<{ dispose: () => void }>,
): void {
  const geo = new THREE.BoxGeometry(width, height, depth);
  geo.translate(0, height * 0.5, 0);
  const mat = new THREE.MeshBasicMaterial({ visible: false });
  const proxy = new THREE.Mesh(geo, mat);
  proxy.layers.set(1);
  proxy.userData = { kind: 'landmark', landmark };
  parent.add(proxy);
  hitMeshes.push(proxy);
  disposables.push(geo, mat);
}

function buildBasothoHat(
  palette: MaterialPalette,
  disposables: Array<{ dispose: () => void }>,
): THREE.Group {
  const g = new THREE.Group();

  // 1. Stone plaza plinth
  const plinthGeo = new THREE.CylinderGeometry(3.2, 3.4, 0.35, 24);
  plinthGeo.translate(0, 0.175, 0);
  const plinth = new THREE.Mesh(plinthGeo, palette.concrete);
  plinth.receiveShadow = true;

  // 2. Sandstone drum base
  const drumGeo = new THREE.CylinderGeometry(2.2, 2.35, 1.15, 24);
  drumGeo.translate(0, 0.92, 0);
  const drum = new THREE.Mesh(drumGeo, palette.sandstone);
  drum.castShadow = true;
  drum.receiveShadow = true;

  // 3. Glazed arcade strip
  const glassRingGeo = new THREE.CylinderGeometry(2.26, 2.26, 0.42, 24);
  glassRingGeo.translate(0, 1.0, 0);
  const glassRing = new THREE.Mesh(glassRingGeo, palette.curtainGlass);

  // 4. Conical Mokorotlo hat roof via LatheGeometry
  const lathePts = [
    new THREE.Vector2(0.02, 4.45),
    new THREE.Vector2(0.22, 3.85),
    new THREE.Vector2(0.65, 3.25),
    new THREE.Vector2(1.45, 2.35),
    new THREE.Vector2(2.68, 1.48),
    new THREE.Vector2(2.55, 1.42),
  ];
  const roofGeo = new THREE.LatheGeometry(lathePts, 32);
  const roof = new THREE.Mesh(roofGeo, palette.thatchRoof);
  roof.castShadow = true;

  // 5. Braided top knot collar & finial ring
  const collarGeo = new THREE.TorusGeometry(0.24, 0.08, 10, 20);
  collarGeo.rotateX(Math.PI / 2);
  collarGeo.translate(0, 4.48, 0);
  const collar = new THREE.Mesh(collarGeo, palette.bronzePatina);
  collar.castShadow = true;

  const finialGeo = new THREE.TorusGeometry(0.18, 0.055, 10, 20);
  finialGeo.translate(0, 4.72, 0);
  const finial = new THREE.Mesh(finialGeo, palette.bronzePatina);
  finial.castShadow = true;

  // 6. Entrance portico canopy
  const porticoGeo = new THREE.BoxGeometry(1.4, 0.25, 1.1);
  porticoGeo.translate(0, 1.32, 2.35);
  const portico = new THREE.Mesh(porticoGeo, palette.terracottaRoof);
  portico.castShadow = true;

  g.add(plinth, drum, glassRing, roof, collar, finial, portico);
  addContactShadow(g, 3.6, palette, disposables);
  disposables.push(plinthGeo, drumGeo, glassRingGeo, roofGeo, collarGeo, finialGeo, porticoGeo);
  return g;
}

function buildStateHouse(
  palette: MaterialPalette,
  disposables: Array<{ dispose: () => void }>,
): THREE.Group {
  const g = new THREE.Group();

  // 1. Ceremonial terrace podium
  const podiumGeo = new THREE.BoxGeometry(7.2, 0.5, 4.8);
  podiumGeo.translate(0, 0.25, 0);
  const podium = new THREE.Mesh(podiumGeo, palette.sandstoneDark);
  podium.receiveShadow = true;

  // 2. Main executive pavilion
  const mainGeo = new THREE.BoxGeometry(4.4, 2.1, 2.8);
  mainGeo.translate(0, 1.55, 0);
  const mainBody = new THREE.Mesh(mainGeo, palette.sandstone);
  mainBody.castShadow = true;
  mainBody.receiveShadow = true;

  // 3. Side wings
  const wingGeo = new THREE.BoxGeometry(1.4, 1.55, 2.2);
  const leftWing = new THREE.Mesh(wingGeo, palette.sandstone);
  leftWing.position.set(-2.7, 1.27, 0.1);
  leftWing.castShadow = true;
  const rightWing = new THREE.Mesh(wingGeo, palette.sandstone);
  rightWing.position.set(2.7, 1.27, 0.1);
  rightWing.castShadow = true;

  // 4. Hipped terracotta roof
  const roofGeo = new THREE.ConeGeometry(3.35, 1.15, 4);
  roofGeo.rotateY(Math.PI / 4);
  roofGeo.scale(1.15, 1, 0.78);
  roofGeo.translate(0, 3.15, 0);
  const roof = new THREE.Mesh(roofGeo, palette.terracottaRoof);
  roof.castShadow = true;

  // 5. Front colonnade pillars
  const pillarGeo = new THREE.CylinderGeometry(0.11, 0.13, 1.75, 10);
  for (let i = -2; i <= 2; i++) {
    const col = new THREE.Mesh(pillarGeo, palette.concrete);
    col.position.set(i * 0.65, 1.38, 1.65);
    col.castShadow = true;
    g.add(col);
  }

  // 6. Portico pediment & cupola
  const porticoRoofGeo = new THREE.BoxGeometry(3.2, 0.24, 0.9);
  porticoRoofGeo.translate(0, 2.35, 1.65);
  const porticoRoof = new THREE.Mesh(porticoRoofGeo, palette.concrete);
  porticoRoof.castShadow = true;

  const cupolaGeo = new THREE.CylinderGeometry(0.38, 0.42, 0.75, 12);
  cupolaGeo.translate(0, 3.85, 0);
  const cupola = new THREE.Mesh(cupolaGeo, palette.brushedSteel);
  cupola.castShadow = true;

  g.add(podium, mainBody, leftWing, rightWing, roof, porticoRoof, cupola);
  addContactShadow(g, 4.6, palette, disposables);
  disposables.push(podiumGeo, mainGeo, wingGeo, roofGeo, pillarGeo, porticoRoofGeo, cupolaGeo);
  return g;
}

function buildSetsotoStadium(
  palette: MaterialPalette,
  disposables: Array<{ dispose: () => void }>,
): THREE.Group {
  const g = new THREE.Group();

  // 1. Stadium apron pad
  const padGeo = new THREE.CylinderGeometry(5.6, 5.9, 0.35, 32);
  padGeo.scale(1.22, 1, 0.9);
  padGeo.translate(0, 0.175, 0);
  const pad = new THREE.Mesh(padGeo, palette.concrete);
  pad.receiveShadow = true;

  // 2. Elliptical tiered seating bowl via LatheGeometry
  const bowlPts = [
    new THREE.Vector2(3.15, 0.35),
    new THREE.Vector2(3.45, 0.85),
    new THREE.Vector2(4.45, 1.72),
    new THREE.Vector2(5.15, 1.85),
    new THREE.Vector2(5.35, 0.35),
  ];
  const bowlGeo = new THREE.LatheGeometry(bowlPts, 36);
  bowlGeo.scale(1.22, 1, 0.88);
  const bowl = new THREE.Mesh(bowlGeo, palette.sandstone);
  bowl.castShadow = true;
  bowl.receiveShadow = true;

  // 3. Running track ring
  const trackGeo = new THREE.CylinderGeometry(3.4, 3.4, 0.08, 32);
  trackGeo.scale(1.22, 1, 0.86);
  trackGeo.translate(0, 0.4, 0);
  const track = new THREE.Mesh(trackGeo, palette.terracottaRoof);
  track.receiveShadow = true;

  // 4. Turf football pitch
  const pitchGeo = new THREE.BoxGeometry(5.3, 0.1, 3.2);
  pitchGeo.translate(0, 0.43, 0);
  const pitch = new THREE.Mesh(pitchGeo, palette.pitchTurf);
  pitch.receiveShadow = true;

  // 5. Western VIP cantilevered canopy roof
  const canopyGeo = new THREE.BoxGeometry(4.8, 0.18, 1.75);
  canopyGeo.translate(0, 2.38, -3.55);
  const canopy = new THREE.Mesh(canopyGeo, palette.brushedSteel);
  canopy.castShadow = true;

  // 6. Four corner floodlight masts
  const mastGeo = new THREE.CylinderGeometry(0.08, 0.13, 3.4, 8);
  const headGeo = new THREE.BoxGeometry(0.65, 0.32, 0.2);
  const mastCorners: Array<[number, number]> = [
    [-4.9, -3.4],
    [4.9, -3.4],
    [-4.9, 3.4],
    [4.9, 3.4],
  ];
  mastCorners.forEach(([mx, mz]) => {
    const mast = new THREE.Mesh(mastGeo, palette.brushedSteel);
    mast.position.set(mx, 1.85, mz);
    mast.castShadow = true;
    const head = new THREE.Mesh(headGeo, palette.concrete);
    head.position.set(mx, 3.55, mz);
    head.lookAt(0, 0.5, 0);
    g.add(mast, head);
  });

  g.add(pad, bowl, track, pitch, canopy);
  addContactShadow(g, 6.4, palette, disposables);
  disposables.push(padGeo, bowlGeo, trackGeo, pitchGeo, canopyGeo, mastGeo, headGeo);
  return g;
}

function buildPioneerAndCbdTowers(
  palette: MaterialPalette,
  disposables: Array<{ dispose: () => void }>,
): THREE.Group {
  const g = new THREE.Group();

  // 1. Commercial retail podium (Pioneer Mall footprint)
  const podiumGeo = new THREE.BoxGeometry(5.2, 1.25, 3.8);
  podiumGeo.translate(-0.4, 0.625, 0.3);
  const podium = new THREE.Mesh(podiumGeo, palette.sandstone);
  podium.castShadow = true;
  podium.receiveShadow = true;

  // 2. Skylight atrium barrel roof
  const skylightGeo = new THREE.CylinderGeometry(0.9, 0.9, 3.6, 12, 1, false, 0, Math.PI);
  skylightGeo.rotateZ(Math.PI / 2);
  skylightGeo.translate(-0.4, 1.25, 0.3);
  const skylight = new THREE.Mesh(skylightGeo, palette.curtainGlass);

  // 3. Lesotho Bank / CBD high-rise curtain tower
  const towerGeo = new THREE.BoxGeometry(2.0, 5.4, 1.8);
  towerGeo.translate(2.1, 2.7, -0.7);
  const tower = new THREE.Mesh(towerGeo, palette.curtainGlass);
  tower.castShadow = true;

  // 4. Tower corner structural stone fins
  const finGeo = new THREE.BoxGeometry(2.15, 5.5, 0.35);
  finGeo.translate(2.1, 2.75, -0.7);
  const fin = new THREE.Mesh(finGeo, palette.concrete);
  fin.castShadow = true;

  // 5. Secondary mid-rise office block
  const midGeo = new THREE.BoxGeometry(1.9, 3.2, 1.7);
  midGeo.translate(-2.1, 1.6, -1.4);
  const mid = new THREE.Mesh(midGeo, palette.sandstoneDark);
  mid.castShadow = true;

  // 6. Rooftop mechanical crown & communications mast
  const crownGeo = new THREE.BoxGeometry(1.3, 0.55, 1.1);
  crownGeo.translate(2.1, 5.65, -0.7);
  const crown = new THREE.Mesh(crownGeo, palette.slateRoof);

  const spireGeo = new THREE.CylinderGeometry(0.03, 0.06, 1.4, 8);
  spireGeo.translate(2.1, 6.5, -0.7);
  const spire = new THREE.Mesh(spireGeo, palette.brushedSteel);

  g.add(podium, skylight, tower, fin, mid, crown, spire);
  addContactShadow(g, 4.8, palette, disposables);
  disposables.push(podiumGeo, skylightGeo, towerGeo, finGeo, midGeo, crownGeo, spireGeo);
  return g;
}

function buildCathedral(
  palette: MaterialPalette,
  disposables: Array<{ dispose: () => void }>,
): THREE.Group {
  const g = new THREE.Group();

  // 1. Stone plinth
  const plinthGeo = new THREE.BoxGeometry(3.8, 0.35, 5.0);
  plinthGeo.translate(0, 0.175, 0);
  const plinth = new THREE.Mesh(plinthGeo, palette.concrete);
  plinth.receiveShadow = true;

  // 2. Sandstone nave
  const naveGeo = new THREE.BoxGeometry(2.3, 2.15, 3.8);
  naveGeo.translate(0, 1.42, 0);
  const nave = new THREE.Mesh(naveGeo, palette.sandstone);
  nave.castShadow = true;
  nave.receiveShadow = true;

  // 3. Pitched slate roof
  const roofGeo = new THREE.CylinderGeometry(1.35, 1.35, 3.85, 3);
  roofGeo.rotateX(Math.PI / 2);
  roofGeo.scale(1.1, 0.72, 1);
  roofGeo.translate(0, 2.85, 0);
  const roof = new THREE.Mesh(roofGeo, palette.slateRoof);
  roof.castShadow = true;

  // 4. Twin front bell towers & spires
  const towerGeo = new THREE.BoxGeometry(0.78, 3.55, 0.78);
  const spireGeo = new THREE.ConeGeometry(0.55, 1.45, 4);
  spireGeo.rotateY(Math.PI / 4);
  [-0.95, 0.95].forEach((tx) => {
    const tower = new THREE.Mesh(towerGeo, palette.sandstoneDark);
    tower.position.set(tx, 2.1, 1.75);
    tower.castShadow = true;
    const spire = new THREE.Mesh(spireGeo, palette.terracottaRoof);
    spire.position.set(tx, 4.58, 1.75);
    spire.castShadow = true;
    g.add(tower, spire);
  });

  // 5. Rose window medallion
  const roseGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.14, 16);
  roseGeo.rotateX(Math.PI / 2);
  roseGeo.translate(0, 2.05, 1.92);
  const rose = new THREE.Mesh(roseGeo, palette.curtainGlass);

  g.add(plinth, nave, roof, rose);
  addContactShadow(g, 3.6, palette, disposables);
  disposables.push(plinthGeo, naveGeo, roofGeo, towerGeo, spireGeo, roseGeo);
  return g;
}

function buildMejametalanaReservoirs(
  palette: MaterialPalette,
  disposables: Array<{ dispose: () => void }>,
): THREE.Group {
  const g = new THREE.Group();

  // 1. Concrete treatment pad
  const padGeo = new THREE.BoxGeometry(6.8, 0.35, 5.2);
  padGeo.translate(0, 0.175, 0);
  const pad = new THREE.Mesh(padGeo, palette.concrete);
  pad.receiveShadow = true;

  // 2. Twin ground concrete storage reservoirs with shallow dome roofs
  const tankWallGeo = new THREE.CylinderGeometry(1.45, 1.48, 1.45, 24);
  const tankDomeGeo = new THREE.SphereGeometry(1.45, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.32);
  [-1.7, 1.5].forEach((tx) => {
    const wall = new THREE.Mesh(tankWallGeo, palette.concrete);
    wall.position.set(tx, 1.05, -0.8);
    wall.castShadow = true;
    wall.receiveShadow = true;
    const dome = new THREE.Mesh(tankDomeGeo, palette.sandstone);
    dome.position.set(tx, 1.1, -0.8);
    dome.castShadow = true;
    g.add(wall, dome);
  });

  // 3. Elevated steel water tower (legs + cylindrical vessel + catwalk ring)
  const legGeo = new THREE.CylinderGeometry(0.09, 0.12, 2.7, 8);
  const legOffsets: Array<[number, number]> = [
    [-0.55, -0.55],
    [0.55, -0.55],
    [-0.55, 0.55],
    [0.55, 0.55],
  ];
  legOffsets.forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(legGeo, palette.brushedSteel);
    leg.position.set(-1.5 + lx, 1.65, 1.55 + lz);
    leg.castShadow = true;
    g.add(leg);
  });

  const elevatedTankGeo = new THREE.CylinderGeometry(0.95, 0.95, 1.25, 20);
  elevatedTankGeo.translate(-1.5, 3.45, 1.55);
  const elevatedTank = new THREE.Mesh(elevatedTankGeo, palette.brushedSteel);
  elevatedTank.castShadow = true;

  // 4. Open clarifier / flocculation basin with water surface
  const basinRimGeo = new THREE.CylinderGeometry(1.15, 1.2, 0.65, 20);
  basinRimGeo.translate(1.75, 0.65, 1.4);
  const basinRim = new THREE.Mesh(basinRimGeo, palette.sandstoneDark);
  basinRim.castShadow = true;

  const waterDiskGeo = new THREE.CylinderGeometry(1.02, 1.02, 0.08, 20);
  waterDiskGeo.translate(1.75, 0.98, 1.4);
  const waterDisk = new THREE.Mesh(waterDiskGeo, palette.reservoirWater);

  // 5. Chlorination & pump house
  const pumpGeo = new THREE.BoxGeometry(1.6, 1.05, 1.2);
  pumpGeo.translate(0.1, 0.85, 1.65);
  const pumpHouse = new THREE.Mesh(pumpGeo, palette.terracottaRoof);
  pumpHouse.castShadow = true;

  g.add(pad, elevatedTank, basinRim, waterDisk, pumpHouse);
  addContactShadow(g, 4.4, palette, disposables);
  disposables.push(padGeo, tankWallGeo, tankDomeGeo, legGeo, elevatedTankGeo, basinRimGeo, waterDiskGeo, pumpGeo);
  return g;
}

function buildMaseruBridge(
  palette: MaterialPalette,
  disposables: Array<{ dispose: () => void }>,
  groundY: number,
): THREE.Group {
  const g = new THREE.Group();

  // Bridge spans the Mohokare River horizontally along X
  const deckHeight = Math.max(1.25, WATER_SURFACE_Y + 1.1 - groundY);

  // 1. Multi-span concrete bridge deck
  const deckGeo = new THREE.BoxGeometry(13.2, 0.35, 1.9);
  deckGeo.translate(0, deckHeight, 0);
  const deck = new THREE.Mesh(deckGeo, palette.concrete);
  deck.castShadow = true;
  deck.receiveShadow = true;

  // 2. Asphalt roadway top & safety parapets
  const railGeo = new THREE.BoxGeometry(13.2, 0.28, 0.14);
  const railN = new THREE.Mesh(railGeo, palette.brushedSteel);
  railN.position.set(0, deckHeight + 0.3, -0.88);
  const railS = new THREE.Mesh(railGeo, palette.brushedSteel);
  railS.position.set(0, deckHeight + 0.3, 0.88);

  // 3. Four river piers
  const pierGeo = new THREE.BoxGeometry(0.55, deckHeight + 1.2, 1.45);
  [-4.2, -1.4, 1.4, 4.2].forEach((px) => {
    const pier = new THREE.Mesh(pierGeo, palette.sandstoneDark);
    pier.position.set(px, (deckHeight - 1.0) * 0.5, 0);
    pier.castShadow = true;
    g.add(pier);
  });

  // 4. Eastern Maseru border customs inspection canopy
  const canopyGeo = new THREE.BoxGeometry(2.4, 0.22, 3.2);
  canopyGeo.translate(5.8, deckHeight + 1.15, 0);
  const canopy = new THREE.Mesh(canopyGeo, palette.terracottaRoof);
  canopy.castShadow = true;

  const postGeo = new THREE.CylinderGeometry(0.08, 0.08, 1.15, 8);
  [
    [5.0, -1.1],
    [6.6, -1.1],
    [5.0, 1.1],
    [6.6, 1.1],
  ].forEach(([cx, cz]) => {
    const post = new THREE.Mesh(postGeo, palette.brushedSteel);
    post.position.set(cx, deckHeight + 0.58, cz);
    g.add(post);
  });

  g.rotation.y = 0.24; // Align with Kingsway crossing angle
  g.add(deck, railN, railS, canopy);
  disposables.push(deckGeo, railGeo, pierGeo, canopyGeo, postGeo);
  return g;
}

function buildMoshoeshoeMonument(
  palette: MaterialPalette,
  disposables: Array<{ dispose: () => void }>,
): THREE.Group {
  const g = new THREE.Group();

  // 1. Roundabout grass island & stone curb
  const curbGeo = new THREE.CylinderGeometry(2.3, 2.4, 0.28, 24);
  curbGeo.translate(0, 0.14, 0);
  const curb = new THREE.Mesh(curbGeo, palette.concrete);
  curb.receiveShadow = true;

  // 2. Stepped sandstone pedestal
  const step1Geo = new THREE.BoxGeometry(1.7, 0.45, 1.7);
  step1Geo.translate(0, 0.5, 0);
  const step1 = new THREE.Mesh(step1Geo, palette.sandstoneDark);
  step1.castShadow = true;

  const plinthGeo = new THREE.BoxGeometry(0.95, 1.45, 0.95);
  plinthGeo.translate(0, 1.45, 0);
  const plinth = new THREE.Mesh(plinthGeo, palette.sandstone);
  plinth.castShadow = true;

  // 3. Bronze statue figure + Basotho cloak silhouette
  const cloakGeo = new THREE.ConeGeometry(0.45, 1.35, 12);
  cloakGeo.translate(0, 2.85, 0);
  const cloak = new THREE.Mesh(cloakGeo, palette.bronzePatina);
  cloak.castShadow = true;

  const headGeo = new THREE.SphereGeometry(0.18, 12, 12);
  headGeo.translate(0, 3.62, 0);
  const head = new THREE.Mesh(headGeo, palette.bronzePatina);

  g.add(curb, step1, plinth, cloak, head);
  addContactShadow(g, 2.6, palette, disposables);
  disposables.push(curbGeo, step1Geo, plinthGeo, cloakGeo, headGeo);
  return g;
}

function buildGolfGreenbelt(
  palette: MaterialPalette,
  disposables: Array<{ dispose: () => void }>,
): THREE.Group {
  const g = new THREE.Group();

  // Clubhouse pavilion & retention pond
  const deckGeo = new THREE.BoxGeometry(3.2, 0.3, 2.2);
  deckGeo.translate(0, 0.15, 0);
  const deck = new THREE.Mesh(deckGeo, palette.concrete);
  deck.receiveShadow = true;

  const houseGeo = new THREE.BoxGeometry(2.4, 1.0, 1.5);
  houseGeo.translate(0, 0.8, 0);
  const house = new THREE.Mesh(houseGeo, palette.sandstone);
  house.castShadow = true;

  const roofGeo = new THREE.ConeGeometry(1.9, 0.75, 4);
  roofGeo.rotateY(Math.PI / 4);
  roofGeo.scale(1.2, 1, 0.85);
  roofGeo.translate(0, 1.65, 0);
  const roof = new THREE.Mesh(roofGeo, palette.terracottaRoof);
  roof.castShadow = true;

  const pondGeo = new THREE.CylinderGeometry(2.2, 2.2, 0.08, 24);
  pondGeo.scale(1.4, 1, 0.85);
  pondGeo.translate(4.2, 0.06, 1.6);
  const pond = new THREE.Mesh(pondGeo, palette.reservoirWater);

  g.add(deck, house, roof, pond);
  addContactShadow(g, 3.0, palette, disposables);
  disposables.push(deckGeo, houseGeo, roofGeo, pondGeo);
  return g;
}

function buildLancersGapBeacon(
  palette: MaterialPalette,
  disposables: Array<{ dispose: () => void }>,
): THREE.Group {
  const g = new THREE.Group();

  // Sandstone rock outcrop plinth + trig survey beacon
  const rockGeo = new THREE.DodecahedronGeometry(1.6, 1);
  rockGeo.scale(1.5, 0.55, 1.2);
  rockGeo.translate(0, 0.4, 0);
  const rock = new THREE.Mesh(rockGeo, palette.sandstoneDark);
  rock.castShadow = true;
  rock.receiveShadow = true;

  const platformGeo = new THREE.CylinderGeometry(1.3, 1.45, 0.28, 12);
  platformGeo.translate(0, 0.92, 0);
  const platform = new THREE.Mesh(platformGeo, palette.concrete);

  const pillarGeo = new THREE.CylinderGeometry(0.22, 0.28, 1.65, 10);
  pillarGeo.translate(0, 1.85, 0);
  const pillar = new THREE.Mesh(pillarGeo, palette.concrete);
  pillar.castShadow = true;

  const vaneGeo = new THREE.OctahedronGeometry(0.32, 0);
  vaneGeo.translate(0, 2.88, 0);
  const vane = new THREE.Mesh(vaneGeo, palette.brushedSteel);
  vane.castShadow = true;

  g.add(rock, platform, pillar, vane);
  addContactShadow(g, 2.4, palette, disposables);
  disposables.push(rockGeo, platformGeo, pillarGeo, vaneGeo);
  return g;
}

export function buildMaseruLandmarks(palette: MaterialPalette): LandmarkBuildResult {
  const group = new THREE.Group();
  group.name = 'maseru-landmarks';
  const hitMeshes: THREE.Mesh[] = [];
  const landmarkGroups = new Map<string, THREE.Group>();
  const disposables: Array<{ dispose: () => void }> = [];

  for (const landmark of MASERU_LANDMARKS) {
    const { x, z } = latLngToWorldXZ(landmark.lat, landmark.lng);
    const y = groundHeightAt(x, z);

    let model: THREE.Group;
    let hitDims: [number, number, number] = [4.5, 4.5, 4.5];

    switch (landmark.id) {
      case 'basotho-hat':
        model = buildBasothoHat(palette, disposables);
        hitDims = [6.2, 5.2, 6.2];
        break;
      case 'state-house':
        model = buildStateHouse(palette, disposables);
        hitDims = [7.6, 4.4, 5.4];
        break;
      case 'setsoto-stadium':
        model = buildSetsotoStadium(palette, disposables);
        hitDims = [12.5, 4.2, 9.5];
        break;
      case 'pioneer-mall-cbd':
        model = buildPioneerAndCbdTowers(palette, disposables);
        hitDims = [7.6, 7.2, 5.6];
        break;
      case 'cathedral-victories':
        model = buildCathedral(palette, disposables);
        hitDims = [4.6, 5.6, 5.6];
        break;
      case 'mejametalana-reservoirs':
        model = buildMejametalanaReservoirs(palette, disposables);
        hitDims = [7.4, 4.6, 5.8];
        break;
      case 'maseru-bridge':
        model = buildMaseruBridge(palette, disposables, y);
        hitDims = [13.5, 3.5, 4.2];
        break;
      case 'moshoeshoe-monument':
        model = buildMoshoeshoeMonument(palette, disposables);
        hitDims = [4.8, 4.2, 4.8];
        break;
      case 'maseru-golf-greenbelt':
        model = buildGolfGreenbelt(palette, disposables);
        hitDims = [8.0, 2.8, 5.5];
        break;
      default:
        model = buildLancersGapBeacon(palette, disposables);
        hitDims = [4.5, 3.6, 4.5];
        break;
    }

    model.position.set(x, y - 0.06, z);
    model.userData = { landmarkId: landmark.id };
    addHitProxy(model, landmark, hitDims[0], hitDims[1], hitDims[2], hitMeshes, disposables);

    group.add(model);
    landmarkGroups.set(landmark.id, model);
  }

  return {
    group,
    hitMeshes,
    landmarkGroups,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
