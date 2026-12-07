import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  clampLatLngToMaseru,
  elevationMetersAtXZ,
  groundHeightAt,
  latLngToWorldXZ,
  worldXZToLatLng,
  type CoordinateSubmission,
  type MaseruLandmark,
} from '../shared/maseruGis.ts';
import { buildMaseruLandmarks } from '../three/landmarks.ts';
import { createLandmarkMaterialPalette, detectSoftwareWebGL } from '../three/materials.ts';
import { buildMaseruTerrain, type TerrainColorMode } from '../three/terrain.ts';
import { buildWaterNetwork } from '../three/waterNetwork.ts';

export type LightingPreset = 'day' | 'golden' | 'blueprint';

export interface SceneLayersState {
  contours: boolean;
  waterNetwork: boolean;
  landmarks: boolean;
  urbanBlocks: boolean;
  fieldPins: boolean;
}

export interface CameraTargetRequest {
  lat: number;
  lng: number;
  offset?: [number, number, number];
  nonce: number;
}

interface MaseruSceneViewportProps {
  submissions: CoordinateSubmission[];
  layers: SceneLayersState;
  terrainMode: TerrainColorMode;
  lightingPreset: LightingPreset;
  selectedLandmarkId: string | null;
  selectedPinId: string | null;
  cameraRequest: CameraTargetRequest | null;
  pickTerrainMode: boolean;
  onSelectLandmark: (landmark: MaseruLandmark) => void;
  onSelectPin: (submission: CoordinateSubmission) => void;
  onPickTerrainCoordinate: (coord: { lat: number; lng: number; elevationMeters: number }) => void;
  onHoverCoordsChange?: (coord: { lat: number; lng: number; elevationMeters: number } | null) => void;
}

const _desiredPos = new THREE.Vector3();
const _desiredTarget = new THREE.Vector3();

export function MaseruSceneViewport({
  submissions,
  layers,
  terrainMode,
  lightingPreset,
  selectedLandmarkId,
  selectedPinId,
  cameraRequest,
  pickTerrainMode,
  onSelectLandmark,
  onSelectPin,
  onPickTerrainCoordinate,
  onHoverCoordsChange,
}: MaseruSceneViewportProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  // Mutable refs so React UI updates never tear down WebGL
  const callbacksRef = useRef({
    onSelectLandmark,
    onSelectPin,
    onPickTerrainCoordinate,
    onHoverCoordsChange,
  });
  callbacksRef.current = {
    onSelectLandmark,
    onSelectPin,
    onPickTerrainCoordinate,
    onHoverCoordsChange,
  };

  const stateRef = useRef({
    layers,
    selectedLandmarkId,
    selectedPinId,
    pickTerrainMode,
  });
  stateRef.current = {
    layers,
    selectedLandmarkId,
    selectedPinId,
    pickTerrainMode,
  };

  const sceneApiRef = useRef<{
    applyLayers: (l: SceneLayersState) => void;
    applyTerrainMode: (m: TerrainColorMode) => void;
    applyLighting: (p: LightingPreset) => void;
    syncSubmissions: (subs: CoordinateSubmission[], selectedId: string | null) => void;
    flyTo: (lat: number, lng: number, offset?: [number, number, number]) => void;
  } | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth, container.clientHeight);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xd7e7f2);
    scene.fog = new THREE.FogExp2(0xd7e7f2, 0.0038);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(
      46,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.5,
      650,
    );
    camera.position.set(-46, 48, 72);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.maxPolarAngle = Math.PI / 2.08;
    controls.minPolarAngle = 0.14;
    controls.minDistance = 12;
    controls.maxDistance = 185;
    controls.target.set(0, 2.5, 2);
    controls.update();

    // 3-Point Warm/Cool Outdoor Lighting Rig
    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x7c6f5b, 0.72);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff1d6, 1.85);
    keyLight.position.set(68, 92, 54);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 10;
    keyLight.shadow.camera.far = 260;
    keyLight.shadow.camera.left = -105;
    keyLight.shadow.camera.right = 105;
    keyLight.shadow.camera.top = 105;
    keyLight.shadow.camera.bottom = -105;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.025;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.55);
    rimLight.position.set(-75, 42, -68);
    scene.add(rimLight);

    // Procedural Materials, Terrain, Landmarks & Water Network
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const palette = createLandmarkMaterialPalette(maxAniso, isSoftwareGl);
    const terrain = buildMaseruTerrain(palette);
    const landmarks = buildMaseruLandmarks(palette);
    const waterNet = buildWaterNetwork();

    scene.add(terrain.group, landmarks.group, waterNet.pipelinesGroup, waterNet.pinsGroup);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Camera flight state
    let flightActive = false;
    let lastTime = performance.now();

    // Render-on-demand loop with Software WebGL pacing
    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (status === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const requestRender = () => {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;
        const now = performance.now();
        const delta = Math.min(0.05, (now - lastTime) / 1000);
        lastTime = now;

        if (flightActive) {
          camera.position.x = THREE.MathUtils.damp(camera.position.x, _desiredPos.x, 5.5, delta);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, _desiredPos.y, 5.5, delta);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, _desiredPos.z, 5.5, delta);
          controls.target.x = THREE.MathUtils.damp(controls.target.x, _desiredTarget.x, 6.2, delta);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, _desiredTarget.y, 6.2, delta);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, _desiredTarget.z, 6.2, delta);

          const distPos = camera.position.distanceTo(_desiredPos);
          const distTarget = controls.target.distanceTo(_desiredTarget);
          if (distPos < 0.25 && distTarget < 0.15) {
            flightActive = false;
          } else {
            renderDirty = true;
          }
        }

        const didUpdate = controls.update();
        if (didUpdate && !isSoftwareGl && controls.enableDamping) {
          // Allow damping tail to settle smoothly
          if (flightActive) renderDirty = true;
        }

        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (renderDirty && !disposed) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };

    const onControlsStart = () => {
      flightActive = false;
    };
    const onControlsChange = () => {
      requestRender();
    };
    controls.addEventListener('start', onControlsStart);
    controls.addEventListener('change', onControlsChange);

    // Raycasting on dedicated layer 1 (landmarks + coordinate pins) + terrain hover/pick
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let pointerDownPos = { x: 0, y: 0 };
    let lastMoveRaycast = 0;

    const updatePointer = (ev: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const onPointerDown = (ev: PointerEvent) => {
      pointerDownPos = { x: ev.clientX, y: ev.clientY };
    };

    const onPointerMove = (ev: PointerEvent) => {
      const now = performance.now();
      if (now - lastMoveRaycast < 65) return;
      lastMoveRaycast = now;

      updatePointer(ev);

      if (!stateRef.current.pickTerrainMode) {
        raycaster.layers.set(1);
        raycaster.setFromCamera(pointer, camera);
        const targets = [...waterNet.pinHitMeshes, ...landmarks.hitMeshes];
        const hits = raycaster.intersectObjects(targets, false);
        if (hits.length > 0) {
          renderer.domElement.style.cursor = 'pointer';
        } else {
          renderer.domElement.style.cursor = 'grab';
        }
      } else {
        renderer.domElement.style.cursor = 'crosshair';
      }

      if (callbacksRef.current.onHoverCoordsChange) {
        raycaster.layers.set(0);
        raycaster.setFromCamera(pointer, camera);
        const terrainHits = raycaster.intersectObject(terrain.terrainMesh, false);
        if (terrainHits.length > 0) {
          const pt = terrainHits[0].point;
          const ll = worldXZToLatLng(pt.x, pt.z);
          callbacksRef.current.onHoverCoordsChange({
            lat: Number(ll.lat.toFixed(5)),
            lng: Number(ll.lng.toFixed(5)),
            elevationMeters: Math.round(elevationMetersAtXZ(pt.x, pt.z)),
          });
        } else {
          callbacksRef.current.onHoverCoordsChange(null);
        }
      }
    };

    const onPointerUp = (ev: PointerEvent) => {
      const moved = Math.hypot(ev.clientX - pointerDownPos.x, ev.clientY - pointerDownPos.y);
      if (moved > 6) return;

      updatePointer(ev);

      if (stateRef.current.pickTerrainMode || ev.shiftKey) {
        raycaster.layers.set(0);
        raycaster.setFromCamera(pointer, camera);
        const terrainHits = raycaster.intersectObject(terrain.terrainMesh, false);
        if (terrainHits.length > 0) {
          const pt = terrainHits[0].point;
          const ll = worldXZToLatLng(pt.x, pt.z);
          callbacksRef.current.onPickTerrainCoordinate({
            lat: Number(ll.lat.toFixed(6)),
            lng: Number(ll.lng.toFixed(6)),
            elevationMeters: Math.round(elevationMetersAtXZ(pt.x, pt.z)),
          });
        }
        return;
      }

      raycaster.layers.set(1);
      raycaster.setFromCamera(pointer, camera);
      const targets = [...waterNet.pinHitMeshes, ...landmarks.hitMeshes];
      const hits = raycaster.intersectObjects(targets, false);
      if (hits.length > 0) {
        const data = hits[0].object.userData;
        if (data?.kind === 'pin' && data.submission) {
          callbacksRef.current.onSelectPin(data.submission);
        } else if (data?.kind === 'landmark' && data.landmark) {
          callbacksRef.current.onSelectLandmark(data.landmark);
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const onResize = () => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    };
    window.addEventListener('resize', onResize);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglUnavailable(true);
    };
    const onContextRestored = () => {
      setWebglUnavailable(false);
      requestRender();
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    sceneApiRef.current = {
      applyLayers: (nextLayers: SceneLayersState) => {
        terrain.contourLines.visible = nextLayers.contours;
        waterNet.pipelinesGroup.visible = nextLayers.waterNetwork;
        landmarks.group.visible = nextLayers.landmarks;
        terrain.urbanBlocksGroup.visible = nextLayers.urbanBlocks;
        waterNet.pinsGroup.visible = nextLayers.fieldPins;
        requestRender();
      },
      applyTerrainMode: (mode: TerrainColorMode) => {
        terrain.setTerrainColorMode(mode);
        requestRender();
      },
      applyLighting: (preset: LightingPreset) => {
        if (preset === 'day') {
          scene.background = new THREE.Color(0xd7e7f2);
          scene.fog = new THREE.FogExp2(0xd7e7f2, 0.0038);
          keyLight.color.setHex(0xfff1d6);
          keyLight.intensity = 1.85;
          keyLight.position.set(68, 92, 54);
          hemiLight.color.setHex(0xdbeafe);
          hemiLight.groundColor.setHex(0x7c6f5b);
          hemiLight.intensity = 0.72;
          renderer.toneMappingExposure = 1.08;
        } else if (preset === 'golden') {
          scene.background = new THREE.Color(0xe6ccb5);
          scene.fog = new THREE.FogExp2(0xe6ccb5, 0.0044);
          keyLight.color.setHex(0xffb870);
          keyLight.intensity = 2.05;
          keyLight.position.set(-85, 34, 48);
          hemiLight.color.setHex(0xfde68a);
          hemiLight.groundColor.setHex(0x4a3b32);
          hemiLight.intensity = 0.62;
          renderer.toneMappingExposure = 1.04;
        } else {
          scene.background = new THREE.Color(0x091624);
          scene.fog = new THREE.FogExp2(0x091624, 0.0042);
          keyLight.color.setHex(0xe0f2fe);
          keyLight.intensity = 1.35;
          keyLight.position.set(55, 96, 45);
          hemiLight.color.setHex(0x38bdf8);
          hemiLight.groundColor.setHex(0x0f172a);
          hemiLight.intensity = 0.68;
          renderer.toneMappingExposure = 1.12;
        }
        requestRender();
      },
      syncSubmissions: (subs: CoordinateSubmission[], selectedId: string | null) => {
        waterNet.updateSubmissions(subs, selectedId);
        requestRender();
      },
      flyTo: (lat: number, lng: number, offset: [number, number, number] = [20, 15, 22]) => {
        const clamped = clampLatLngToMaseru(lat, lng);
        const { x, z } = latLngToWorldXZ(clamped.lat, clamped.lng);
        const y = groundHeightAt(x, z);
        _desiredTarget.set(x, y + 1.2, z);
        _desiredPos.set(x + offset[0], y + offset[1], z + offset[2]);
        flightActive = true;
        requestRender();
      },
    };

    // Initial sync
    sceneApiRef.current.applyLayers(layers);
    sceneApiRef.current.applyTerrainMode(terrainMode);
    sceneApiRef.current.applyLighting(lightingPreset);
    sceneApiRef.current.syncSubmissions(submissions, selectedPinId);
    requestRender();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      controls.removeEventListener('start', onControlsStart);
      controls.removeEventListener('change', onControlsChange);
      controls.dispose();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      envTarget.dispose();
      terrain.dispose();
      landmarks.dispose();
      waterNet.dispose();
      palette.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      sceneApiRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    sceneApiRef.current?.applyLayers(layers);
  }, [layers]);

  useEffect(() => {
    sceneApiRef.current?.applyTerrainMode(terrainMode);
  }, [terrainMode]);

  useEffect(() => {
    sceneApiRef.current?.applyLighting(lightingPreset);
  }, [lightingPreset]);

  useEffect(() => {
    sceneApiRef.current?.syncSubmissions(submissions, selectedPinId);
  }, [submissions, selectedPinId]);

  useEffect(() => {
    if (!cameraRequest) return;
    sceneApiRef.current?.flyTo(cameraRequest.lat, cameraRequest.lng, cameraRequest.offset);
  }, [cameraRequest]);

  return (
    <div className="relative w-full h-full overflow-hidden bg-slate-950">
      <div ref={mountRef} className="w-full h-full" />

      {webglUnavailable && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-950 p-6 text-center">
          <div className="max-w-md rounded-xl border border-slate-800 bg-slate-900 p-6">
            <h2 className="text-lg font-semibold text-white">3D Viewport Unavailable</h2>
            <p className="mt-2 text-sm text-slate-400">
              WebGL rendering could not be initialized in this browser session. You can still upload
              and inspect Maseru coordinates via the Upload Portal and Submissions log.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
