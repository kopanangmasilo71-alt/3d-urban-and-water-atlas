import { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Crosshair,
  Layers,
  MapPin,
  Sun,
} from 'lucide-react';
import { MASERU_LANDMARKS, type MaseruLandmark } from '../shared/maseruGis.ts';
import type { TerrainColorMode } from '../three/terrain.ts';
import type { LightingPreset, SceneLayersState } from './MaseruSceneViewport.tsx';

type DockTab = 'camera' | 'layers' | 'atmosphere';

interface BottomControlDockProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  layers: SceneLayersState;
  onToggleLayer: (key: keyof SceneLayersState) => void;
  terrainMode: TerrainColorMode;
  onChangeTerrainMode: (mode: TerrainColorMode) => void;
  lightingPreset: LightingPreset;
  onChangeLighting: (preset: LightingPreset) => void;
  selectedLandmarkId: string | null;
  onFlyToOverview: () => void;
  onFlyToLandmark: (landmark: MaseruLandmark) => void;
  pickTerrainMode: boolean;
  onTogglePickTerrainMode: () => void;
}

export function BottomControlDock({
  collapsed,
  onToggleCollapse,
  layers,
  onToggleLayer,
  terrainMode,
  onChangeTerrainMode,
  lightingPreset,
  onChangeLighting,
  selectedLandmarkId,
  onFlyToOverview,
  onFlyToLandmark,
  pickTerrainMode,
  onTogglePickTerrainMode,
}: BottomControlDockProps) {
  const [activeTab, setActiveTab] = useState<DockTab>('camera');

  return (
    <div className="pointer-events-none fixed bottom-4 left-1/2 z-30 w-[min(920px,95vw)] -translate-x-1/2 flex flex-col items-center">
      {/* Collapse / Expand Handle */}
      <button
        type="button"
        onClick={onToggleCollapse}
        className="pointer-events-auto mb-1.5 inline-flex items-center gap-1.5 rounded-t-lg border border-slate-700 bg-slate-900/95 px-3 py-1 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap"
      >
        {collapsed ? (
          <>
            <ChevronUp className="h-3.5 w-3.5 text-sky-400" />
            Show Controls
          </>
        ) : (
          <>
            <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
            Hide Controls
          </>
        )}
      </button>

      {!collapsed && (
        <div className="pointer-events-auto w-full rounded-xl border border-slate-700/90 bg-slate-900/95 p-3 shadow-2xl">
          {/* Dock Navigation Row */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
            <div className="flex items-center gap-1 rounded-lg bg-slate-950 p-1">
              <button
                type="button"
                onClick={() => setActiveTab('camera')}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  activeTab === 'camera'
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <MapPin className="h-3.5 w-3.5 text-sky-400" />
                Landmarks
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('layers')}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  activeTab === 'layers'
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Layers className="h-3.5 w-3.5 text-emerald-400" />
                Topography & Layers
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('atmosphere')}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  activeTab === 'atmosphere'
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Sun className="h-3.5 w-3.5 text-amber-400" />
                Lighting
              </button>
            </div>

            <button
              type="button"
              onClick={onTogglePickTerrainMode}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                pickTerrainMode
                  ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                  : 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
              }`}
            >
              <Crosshair className="h-3.5 w-3.5" />
              {pickTerrainMode ? 'Click Terrain to Upload Coord' : 'Pick Coord on Map'}
            </button>
          </div>

          {/* Tab Body */}
          <div className="pt-2.5">
            {activeTab === 'camera' && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                <button
                  type="button"
                  onClick={onFlyToOverview}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    selectedLandmarkId === null
                      ? 'border-sky-500 bg-sky-600 text-white'
                      : 'border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-700 hover:text-white'
                  }`}
                >
                  Maseru Overview
                </button>
                {MASERU_LANDMARKS.map((lm) => (
                  <button
                    key={lm.id}
                    type="button"
                    onClick={() => onFlyToLandmark(lm)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      selectedLandmarkId === lm.id
                        ? 'border-sky-500 bg-sky-600 text-white'
                        : 'border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-700 hover:text-white'
                    }`}
                  >
                    {lm.name.split(' (')[0].split(' & ')[0]}
                  </button>
                ))}
              </div>
            )}

            {activeTab === 'layers' && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      ['contours', '15m Contours'],
                      ['waterNetwork', 'WASCO Mains'],
                      ['landmarks', '3D Landmarks'],
                      ['urbanBlocks', 'Urban Massing'],
                      ['fieldPins', 'Coordinate Pins'],
                    ] as Array<[keyof SceneLayersState, string]>
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => onToggleLayer(key)}
                      className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                        layers[key]
                          ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200'
                          : 'border-slate-800 bg-slate-950 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1 rounded-lg bg-slate-950 p-1 border border-slate-800">
                  {(
                    [
                      ['natural', 'Natural Terrain'],
                      ['elevation', 'Elevation Heat'],
                      ['blueprint', 'GIS Blueprint'],
                    ] as Array<[TerrainColorMode, string]>
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => onChangeTerrainMode(mode)}
                      className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                        terrainMode === mode
                          ? 'bg-sky-600 text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {activeTab === 'atmosphere' && (
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    ['day', 'Highland Daylight'],
                    ['golden', 'Maseru Golden Hour'],
                    ['blueprint', 'Night Analysis'],
                  ] as Array<[LightingPreset, string]>
                ).map(([preset, label]) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => onChangeLighting(preset)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      lightingPreset === preset
                        ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                        : 'border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
