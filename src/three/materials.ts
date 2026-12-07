import * as THREE from 'three';

export function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function createStadiumPitchTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  // Mowed turf stripes
  const stripes = 12;
  const sw = canvas.width / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#2f8543' : '#3a964f';
    ctx.fillRect(i * sw, 0, sw + 1, canvas.height);
  }

  // White pitch markings
  ctx.strokeStyle = 'rgba(255,255,255,0.88)';
  ctx.lineWidth = 3;
  ctx.strokeRect(18, 18, canvas.width - 36, canvas.height - 36);
  ctx.beginPath();
  ctx.moveTo(canvas.width / 2, 18);
  ctx.lineTo(canvas.width / 2, canvas.height - 18);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(canvas.width / 2, canvas.height / 2, 34, 0, Math.PI * 2);
  ctx.stroke();

  // Penalty boxes
  ctx.strokeRect(18, canvas.height / 2 - 52, 58, 104);
  ctx.strokeRect(canvas.width - 76, canvas.height / 2 - 52, 58, 104);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createThatchRoofTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#b9935a';
  ctx.fillRect(0, 0, 256, 256);

  // Woven Mokorotlo grass rings & radial ribs
  for (let y = 0; y < 256; y += 6) {
    ctx.fillStyle = y % 12 === 0 ? 'rgba(92, 66, 30, 0.25)' : 'rgba(232, 204, 152, 0.22)';
    ctx.fillRect(0, y, 256, 3);
  }
  for (let x = 0; x < 256; x += 8) {
    ctx.fillStyle = 'rgba(72, 50, 22, 0.16)';
    ctx.fillRect(x, 0, 2, 256);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 2);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createCurtainWallTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#254a66';
  ctx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y += 24) {
    ctx.fillStyle = y % 48 === 0 ? '#316287' : '#295475';
    ctx.fillRect(0, y + 3, 256, 18);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(0, y, 256, 3);
  }

  for (let x = 0; x < 256; x += 32) {
    ctx.fillStyle = '#64748b';
    ctx.fillRect(x, 0, 3, 256);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 3);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createRoadSurfaceTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#3b424c';
  ctx.fillRect(0, 0, 128, 256);

  // Subtle asphalt shoulders
  ctx.fillStyle = '#535c68';
  ctx.fillRect(0, 0, 8, 256);
  ctx.fillRect(120, 0, 8, 256);

  // Dashed center line
  ctx.fillStyle = '#e2e8f0';
  for (let y = 12; y < 256; y += 44) {
    ctx.fillRect(62, y, 4, 24);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 18);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
  grad.addColorStop(0, 'rgba(15, 23, 42, 0.55)');
  grad.addColorStop(0.55, 'rgba(15, 23, 42, 0.22)');
  grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export interface MaterialPalette {
  sandstone: THREE.MeshStandardMaterial;
  sandstoneDark: THREE.MeshStandardMaterial;
  concrete: THREE.MeshStandardMaterial;
  terracottaRoof: THREE.MeshStandardMaterial;
  slateRoof: THREE.MeshStandardMaterial;
  thatchRoof: THREE.MeshStandardMaterial;
  curtainGlass: THREE.MeshPhysicalMaterial;
  brushedSteel: THREE.MeshStandardMaterial;
  bronzePatina: THREE.MeshStandardMaterial;
  pitchTurf: THREE.MeshStandardMaterial;
  reservoirWater: THREE.MeshStandardMaterial;
  roadAsphalt: THREE.MeshStandardMaterial;
  contactShadow: THREE.MeshBasicMaterial;
  dispose: () => void;
}

export function createLandmarkMaterialPalette(
  maxAnisotropy: number,
  isSoftwareGl: boolean,
): MaterialPalette {
  const pitchTex = createStadiumPitchTexture(maxAnisotropy);
  const thatchTex = createThatchRoofTexture(maxAnisotropy);
  const glassTex = createCurtainWallTexture(maxAnisotropy);
  const roadTex = createRoadSurfaceTexture(maxAnisotropy);
  const shadowTex = createContactShadowTexture();

  const sandstone = new THREE.MeshStandardMaterial({
    color: 0xd9c29c,
    roughness: 0.88,
    metalness: 0.04,
  });

  const sandstoneDark = new THREE.MeshStandardMaterial({
    color: 0xa68963,
    roughness: 0.9,
    metalness: 0.05,
  });

  const concrete = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.82,
    metalness: 0.06,
  });

  const terracottaRoof = new THREE.MeshStandardMaterial({
    color: 0xb4533c,
    roughness: 0.65,
    metalness: 0.08,
  });

  const slateRoof = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.55,
    metalness: 0.18,
  });

  const thatchRoof = new THREE.MeshStandardMaterial({
    map: thatchTex,
    roughness: 0.92,
    metalness: 0.02,
  });

  const curtainGlass = new THREE.MeshPhysicalMaterial({
    map: glassTex,
    color: 0xbae6fd,
    roughness: 0.14,
    metalness: 0.35,
    clearcoat: 1.0,
    clearcoatRoughness: 0.1,
    reflectivity: 0.9,
    transmission: isSoftwareGl ? 0 : 0.15,
  });

  const brushedSteel = new THREE.MeshStandardMaterial({
    color: 0xdbe4ee,
    roughness: 0.26,
    metalness: 0.88,
  });

  const bronzePatina = new THREE.MeshStandardMaterial({
    color: 0x6b5a3e,
    roughness: 0.34,
    metalness: 0.82,
  });

  const pitchTurf = new THREE.MeshStandardMaterial({
    map: pitchTex,
    roughness: 0.86,
    metalness: 0.02,
  });

  const reservoirWater = new THREE.MeshStandardMaterial({
    color: 0x0284c7,
    roughness: 0.12,
    metalness: 0.3,
  });

  const roadAsphalt = new THREE.MeshStandardMaterial({
    map: roadTex,
    roughness: 0.85,
    metalness: 0.05,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const contactShadow = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.48,
  });

  const allMaterials = [
    sandstone,
    sandstoneDark,
    concrete,
    terracottaRoof,
    slateRoof,
    thatchRoof,
    curtainGlass,
    brushedSteel,
    bronzePatina,
    pitchTurf,
    reservoirWater,
    roadAsphalt,
    contactShadow,
  ];

  const allTextures = [pitchTex, thatchTex, glassTex, roadTex, shadowTex];

  return {
    sandstone,
    sandstoneDark,
    concrete,
    terracottaRoof,
    slateRoof,
    thatchRoof,
    curtainGlass,
    brushedSteel,
    bronzePatina,
    pitchTurf,
    reservoirWater,
    roadAsphalt,
    contactShadow,
    dispose: () => {
      allMaterials.forEach((m) => m.dispose());
      allTextures.forEach((t) => t.dispose());
    },
  };
}
