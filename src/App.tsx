import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, MapPin } from 'lucide-react';
import { BottomControlDock } from './components/BottomControlDock.tsx';
import { CoordinateUploadPortal } from './components/CoordinateUploadPortal.tsx';
import { InspectorDrawer, type DrawerViewMode } from './components/InspectorDrawer.tsx';
import {
  MaseruSceneViewport,
  type CameraTargetRequest,
  type LightingPreset,
  type SceneLayersState,
} from './components/MaseruSceneViewport.tsx';
import {
  MASERU_BOUNDS,
  type CoordinateSubmission,
  type MaseruLandmark,
} from './shared/maseruGis.ts';
import type { TerrainColorMode } from './three/terrain.ts';

type AppPage = 'atlas' | 'submit';

function getInitialPage(): AppPage {
  const path = window.location.pathname.toLowerCase();
  const params = new URLSearchParams(window.location.search);
  const mode = params.get('mode')?.toLowerCase();
  if (path === '/submit' || path === '/field' || mode === 'submit' || mode === 'field') {
    return 'submit';
  }
  return 'atlas';
}

export default function App() {
  const [page, setPage] = useState<AppPage>(getInitialPage);
  const [submissions, setSubmissions] = useState<CoordinateSubmission[]>([]);
  const [drawerMode, setDrawerMode] = useState<DrawerViewMode>({ type: 'closed' });
  const [dockCollapsed, setDockCollapsed] = useState(false);

  const [layers, setLayers] = useState<SceneLayersState>({
    contours: true,
    waterNetwork: true,
    landmarks: true,
    urbanBlocks: true,
    fieldPins: true,
  });
  const [terrainMode, setTerrainMode] = useState<TerrainColorMode>('natural');
  const [lightingPreset, setLightingPreset] = useState<LightingPreset>('day');
  const [selectedLandmarkId, setSelectedLandmarkId] = useState<string | null>(null);
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);
  const [cameraRequest, setCameraRequest] = useState<CameraTargetRequest | null>(null);

  const [pickTerrainMode, setPickTerrainMode] = useState(false);
  const [draftUploadCoords, setDraftUploadCoords] = useState<{ lat: number; lng: number } | null>(
    null,
  );
  const [hoverCoord, setHoverCoord] = useState<{
    lat: number;
    lng: number;
    elevationMeters: number;
  } | null>(null);
  const [copiedShareLink, setCopiedShareLink] = useState(false);

  const loadSubmissions = useCallback(async () => {
    try {
      const res = await fetch('/api/coordinates');
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.items)) {
        setSubmissions(data.items);
      }
    } catch {
      // Transient fetch failure ignored on background poll
    }
  }, []);

  useEffect(() => {
    loadSubmissions();
    const timer = window.setInterval(loadSubmissions, 12000);
    return () => window.clearInterval(timer);
  }, [loadSubmissions]);

  useEffect(() => {
    const onPopState = () => {
      setPage(getInitialPage());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === 'h' || e.key === 'H') {
        setDockCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const navigateTo = (nextPage: AppPage) => {
    setPage(nextPage);
    const targetPath = nextPage === 'submit' ? '/submit' : '/';
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
  };

  const handleFlyToOverview = () => {
    setSelectedLandmarkId(null);
    setSelectedPinId(null);
    setCameraRequest({
      lat: MASERU_BOUNDS.centerLat,
      lng: MASERU_BOUNDS.centerLng,
      offset: [-46, 48, 72],
      nonce: Date.now(),
    });
  };

  const handleSelectLandmark = (landmark: MaseruLandmark) => {
    setSelectedLandmarkId(landmark.id);
    setSelectedPinId(null);
    setDrawerMode({ type: 'landmark', landmark });
    setCameraRequest({
      lat: landmark.lat,
      lng: landmark.lng,
      offset: landmark.cameraOffset,
      nonce: Date.now(),
    });
  };

  const handleSelectPin = (submission: CoordinateSubmission) => {
    setSelectedPinId(submission.id);
    setSelectedLandmarkId(null);
    setDrawerMode({ type: 'pin', submission });
    setCameraRequest({
      lat: submission.lat,
      lng: submission.lng,
      offset: [14, 12, 16],
      nonce: Date.now(),
    });
  };

  const handlePickTerrainCoordinate = (coord: {
    lat: number;
    lng: number;
    elevationMeters: number;
  }) => {
    setPickTerrainMode(false);
    setDraftUploadCoords({ lat: coord.lat, lng: coord.lng });
    navigateTo('submit');
  };

  const handleToggleLayer = (key: keyof SceneLayersState) => {
    setLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSubmitted = (submission: CoordinateSubmission) => {
    setSubmissions((prev) => [submission, ...prev.filter((item) => item.id !== submission.id)]);
  };

  const handleViewOnMap = (submission?: CoordinateSubmission) => {
    navigateTo('atlas');
    if (submission) {
      window.setTimeout(() => {
        handleSelectPin(submission);
      }, 60);
    }
  };

  const handleToggleVerify = async (id: string, nextVerified: boolean) => {
    const res = await fetch(`/api/coordinates/${encodeURIComponent(id)}/verify`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ verified: nextVerified }),
    });
    if (!res.ok) return;
    const data = await res.json();
    if (data.item) {
      setSubmissions((prev) => prev.map((s) => (s.id === id ? data.item : s)));
      setDrawerMode((prev) =>
        prev.type === 'pin' && prev.submission.id === id
          ? { type: 'pin', submission: data.item }
          : prev,
      );
    }
  };

  const handleDeleteSubmission = async (id: string) => {
    const res = await fetch(`/api/coordinates/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (!res.ok) return;
    setSubmissions((prev) => prev.filter((s) => s.id !== id));
    setSelectedPinId(null);
    setDrawerMode({ type: 'submissions_list' });
  };

  const handleCopyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/submit`);
      setCopiedShareLink(true);
      window.setTimeout(() => setCopiedShareLink(false), 2000);
    } catch {
      setCopiedShareLink(false);
    }
  };

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-slate-950 text-slate-100">
      {/* 3-Zone Top Bar Contract */}
      <header className="z-40 flex h-14 shrink-0 items-center justify-between gap-8 border-b border-slate-800 bg-slate-950 px-4 md:px-6">
        {/* Zone 1: Single-element brand wordmark */}
        <button
          type="button"
          onClick={() => navigateTo('atlas')}
          className="text-base md:text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 text-left"
        >
          Maseru 3D Atlas
        </button>

        {/* Zone 2: Concise single-line navigation links */}
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-300">
          <button
            type="button"
            onClick={() => {
              navigateTo('atlas');
              setDrawerMode({ type: 'closed' });
            }}
            className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${
              page === 'atlas' && drawerMode.type === 'closed' ? 'text-white underline underline-offset-4' : ''
            }`}
          >
            3D Terrain
          </button>
          <button
            type="button"
            onClick={() => {
              navigateTo('atlas');
              setDrawerMode({ type: 'landmarks_list' });
            }}
            className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${
              page === 'atlas' && drawerMode.type === 'landmarks_list' ? 'text-white underline underline-offset-4' : ''
            }`}
          >
            Landmarks
          </button>
          <button
            type="button"
            onClick={() => {
              navigateTo('atlas');
              setDrawerMode({ type: 'submissions_list' });
            }}
            className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${
              page === 'atlas' && drawerMode.type === 'submissions_list' ? 'text-white underline underline-offset-4' : ''
            }`}
          >
            Submissions
          </button>
          <button
            type="button"
            onClick={handleCopyShareLink}
            className="inline-flex items-center gap-1.5 hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            {copiedShareLink ? (
              <Check className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <Copy className="h-3.5 w-3.5 text-slate-400" />
            )}
            {copiedShareLink ? 'Link Copied' : 'Share Link'}
          </button>
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={() => navigateTo(page === 'submit' ? 'atlas' : 'submit')}
            className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-3.5 py-2 text-xs md:text-sm font-semibold text-white hover:bg-sky-500 transition-colors whitespace-nowrap shrink-0"
          >
            <MapPin className="h-3.5 w-3.5 shrink-0" />
            {page === 'submit' ? 'Back to 3D Map' : 'Upload Coordinates'}
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="relative flex-1 overflow-hidden">
        {page === 'atlas' ? (
          <>
            <MaseruSceneViewport
              submissions={submissions}
              layers={layers}
              terrainMode={terrainMode}
              lightingPreset={lightingPreset}
              selectedLandmarkId={selectedLandmarkId}
              selectedPinId={selectedPinId}
              cameraRequest={cameraRequest}
              pickTerrainMode={pickTerrainMode}
              onSelectLandmark={handleSelectLandmark}
              onSelectPin={handleSelectPin}
              onPickTerrainCoordinate={handlePickTerrainCoordinate}
              onHoverCoordsChange={setHoverCoord}
            />

            {/* Minimal Top-Left Coordinate Readout (static typography, no pulsing dots) */}
            <div className="pointer-events-none fixed top-16 left-4 z-20 rounded-lg border border-slate-700/90 bg-slate-900/92 px-3 py-1.5 text-xs text-slate-200 shadow-lg">
              {hoverCoord ? (
                <span className="font-mono-tabular">
                  {hoverCoord.lat.toFixed(5)}°, {hoverCoord.lng.toFixed(5)}° · {hoverCoord.elevationMeters} m ASL
                </span>
              ) : (
                <span className="font-mono-tabular">
                  Maseru, Lesotho · 1,508–1,825 m ASL · {submissions.length} records
                </span>
              )}
            </div>

            <InspectorDrawer
              mode={drawerMode}
              submissions={submissions}
              onClose={() => {
                setDrawerMode({ type: 'closed' });
                setSelectedLandmarkId(null);
                setSelectedPinId(null);
              }}
              onSelectLandmark={handleSelectLandmark}
              onSelectPin={handleSelectPin}
              onToggleVerify={handleToggleVerify}
              onDeleteSubmission={handleDeleteSubmission}
              onOpenUploadWithCoords={(lat, lng) => {
                setDraftUploadCoords({ lat, lng });
                navigateTo('submit');
              }}
            />

            <BottomControlDock
              collapsed={dockCollapsed}
              onToggleCollapse={() => setDockCollapsed((prev) => !prev)}
              layers={layers}
              onToggleLayer={handleToggleLayer}
              terrainMode={terrainMode}
              onChangeTerrainMode={setTerrainMode}
              lightingPreset={lightingPreset}
              onChangeLighting={setLightingPreset}
              selectedLandmarkId={selectedLandmarkId}
              onFlyToOverview={handleFlyToOverview}
              onFlyToLandmark={handleSelectLandmark}
              pickTerrainMode={pickTerrainMode}
              onTogglePickTerrainMode={() => setPickTerrainMode((prev) => !prev)}
            />
          </>
        ) : (
          <div className="h-full overflow-y-auto">
            <CoordinateUploadPortal
              initialLat={draftUploadCoords?.lat}
              initialLng={draftUploadCoords?.lng}
              onSubmitted={handleSubmitted}
              onViewOnMap={handleViewOnMap}
            />
          </div>
        )}
      </main>
    </div>
  );
}
