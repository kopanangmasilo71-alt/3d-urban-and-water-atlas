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
  type NetworkNode,
  type NetworkPipe,
} from '../shared/maseruGis.ts';
import { detectSoftwareWebGL } from '../three/materials.ts';
import { buildMaseruTerrain } from '../three/terrain.ts';
import {
  buildWaterNetwork,
  buildWorkerLocationMarker,
  type AtlasViewMode,
  type WorkerLocationPoint,
} from '../three/waterNetwork.ts';

export interface CameraTargetRequest {
  lat: number;
  lng: number;
  offset?: [number, number, number];
  nonce: number;
}

interface MaseruSceneViewportProps {
  nodes: NetworkNode[];
  pipes: NetworkPipe[];
  viewMode: AtlasViewMode;
  selectedNodeId: string | null;
  selectedPipeId: string | null;
  cameraRequest: CameraTargetRequest | null;
  pickTerrainMode: boolean;
  workerLocation?: WorkerLocationPoint | null;
  onSelectNode: (node: NetworkNode) => void;
  onSelectPipe: (pipe: NetworkPipe) => void;
  onPickTerrainLocation: (coord: { lat: number; lng: number; elevationMeters: number }) => void;
  onHoverCoordsChange?: (coord: { lat: number; lng: number; elevationMeters: number } | null) => void;
}

const _desiredPos = new THREE.Vector3();
const _desiredTarget = new THREE.Vector3();

export function MaseruSceneViewport({
  nodes,
  pipes,
  viewMode,
  selectedNodeId,
  selectedPipeId,
  cameraRequest,
  pickTerrainMode,
  workerLocation = null,
  onSelectNode,
  onSelectPipe,
  onPickTerrainLocation,
  onHoverCoordsChange,
}: MaseruSceneViewportProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  const callbacksRef = useRef({
    onSelectNode,
    onSelectPipe,
    onPickTerrainLocation,
    onHoverCoordsChange,
  });
  callbacksRef.current = {
    onSelectNode,
    onSelectPipe,
    onPickTerrainLocation,
    onHoverCoordsChange,
  };

  const stateRef = useRef({
    pickTerrainMode,
    viewMode,
  });
  stateRef.current = {
    pickTerrainMode,
    viewMode,
  };

  const sceneApiRef = useRef<{
    applyViewMode: (mode: AtlasViewMode) => void;
    syncNetwork: (
      n: NetworkNode[],
      p: NetworkPipe[],
      selNode: string | null,
      selPipe: string | null,
      mode: AtlasViewMode,
    ) => void;
    syncWorkerLocation: (loc: WorkerLocationPoint | null, mode: AtlasViewMode) => void;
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
    controls.minDistance = 3.5;
    controls.maxDistance = 185;
    controls.target.set(0, 2.5, 2);
    controls.update();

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

    const terrain = buildMaseruTerrain();
    const waterNet = buildWaterNetwork();
    const workerMarker = buildWorkerLocationMarker();

    scene.add(
      terrain.group,
      terrain.topologyGrid,
      waterNet.nodesGroup,
      waterNet.pipesGroup,
      workerMarker.group,
    );

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let flightActive = false;
    let lastTime = performance.now();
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
        if (didUpdate && !isSoftwareGl && controls.enableDamping && flightActive) {
          renderDirty = true;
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

      if (stateRef.current.pickTerrainMode && stateRef.current.viewMode === 'terrain') {
        renderer.domElement.style.cursor = 'crosshair';
      } else {
        raycaster.layers.set(1);
        raycaster.setFromCamera(pointer, camera);
        const hits = raycaster.intersectObjects(waterNet.hitMeshes, false);
        renderer.domElement.style.cursor = hits.length > 0 ? 'pointer' : 'grab';
      }

      if (callbacksRef.current.onHoverCoordsChange && stateRef.current.viewMode === 'terrain') {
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
      if (moved > 10) return;

      updatePointer(ev);

      // Check node/pipe clicks first unless explicitly picking terrain coordinates
      if (!stateRef.current.pickTerrainMode) {
        raycaster.layers.set(1);
        raycaster.setFromCamera(pointer, camera);
        const hits = raycaster.intersectObjects(waterNet.hitMeshes, false);
        if (hits.length > 0) {
          const data = hits[0].object.userData;
          if (data?.kind === 'node' && data.node) {
            callbacksRef.current.onSelectNode(data.node);
            return;
          }
          if (data?.kind === 'pipe' && data.pipe) {
            callbacksRef.current.onSelectPipe(data.pipe);
            return;
          }
        }
      }

      if (
        (stateRef.current.pickTerrainMode || ev.shiftKey) &&
        stateRef.current.viewMode === 'terrain'
      ) {
        raycaster.layers.set(0);
        raycaster.setFromCamera(pointer, camera);
        const terrainHits = raycaster.intersectObject(terrain.terrainMesh, false);
        if (terrainHits.length > 0) {
          const pt = terrainHits[0].point;
          const ll = worldXZToLatLng(pt.x, pt.z);
          callbacksRef.current.onPickTerrainLocation({
            lat: Number(ll.lat.toFixed(6)),
            lng: Number(ll.lng.toFixed(6)),
            elevationMeters: Math.round(elevationMetersAtXZ(pt.x, pt.z)),
          });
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
    const resizeObserver =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => onResize()) : null;
    resizeObserver?.observe(container);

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
      applyViewMode: (mode: AtlasViewMode) => {
        const isTopology = mode === 'topology';
        terrain.group.visible = !isTopology;
        terrain.topologyGrid.visible = isTopology;
        if (isTopology) {
          scene.background = new THREE.Color(0x07121e);
          scene.fog = new THREE.FogExp2(0x07121e, 0.0022);
        } else {
          scene.background = new THREE.Color(0xd7e7f2);
          scene.fog = new THREE.FogExp2(0xd7e7f2, 0.0038);
        }
        requestRender();
      },
      syncNetwork: (
        n: NetworkNode[],
        p: NetworkPipe[],
        selNode: string | null,
        selPipe: string | null,
        mode: AtlasViewMode,
      ) => {
        waterNet.updateNetwork(n, p, selNode, selPipe, mode);
        requestRender();
      },
      syncWorkerLocation: (loc: WorkerLocationPoint | null, mode: AtlasViewMode) => {
        workerMarker.update(loc, mode);
        requestRender();
      },
      flyTo: (lat: number, lng: number, offset: [number, number, number] = [18, 14, 20]) => {
        const clamped = clampLatLngToMaseru(lat, lng);
        const { x, z } = latLngToWorldXZ(clamped.lat, clamped.lng);
        const y = groundHeightAt(x, z);
        _desiredTarget.set(x, y + 1.0, z);
        _desiredPos.set(x + offset[0], y + offset[1], z + offset[2]);
        flightActive = true;
        requestRender();
      },
    };

    sceneApiRef.current.applyViewMode(viewMode);
    sceneApiRef.current.syncNetwork(nodes, pipes, selectedNodeId, selectedPipeId, viewMode);
    sceneApiRef.current.syncWorkerLocation(workerLocation, viewMode);
    requestRender();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      resizeObserver?.disconnect();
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
      waterNet.dispose();
      workerMarker.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      sceneApiRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    sceneApiRef.current?.applyViewMode(viewMode);
    sceneApiRef.current?.syncNetwork(nodes, pipes, selectedNodeId, selectedPipeId, viewMode);
    sceneApiRef.current?.syncWorkerLocation(workerLocation, viewMode);
  }, [viewMode, nodes, pipes, selectedNodeId, selectedPipeId, workerLocation]);

  useEffect(() => {
    if (!cameraRequest) return;
    sceneApiRef.current?.flyTo(cameraRequest.lat, cameraRequest.lng, cameraRequest.offset);
  }, [cameraRequest]);

  return (
    <div className="relative w-full h-full overflow-hidden bg-slate-200 touch-none">
      <div ref={mountRef} className="w-full h-full touch-none" />
      {webglUnavailable && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-100 p-6 text-center">
          <div className="max-w-md rounded-xl border border-slate-300 bg-white p-6 shadow-sm">
            <h2 className="text-lg font-bold text-slate-950">3D Viewport Unavailable</h2>
            <p className="mt-2 text-sm text-slate-700">
              WebGL rendering could not be initialized in this browser session.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
