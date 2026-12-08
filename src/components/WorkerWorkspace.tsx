import { useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Crosshair,
  Droplets,
  GitCommitHorizontal,
  Layers,
  MapPin,
  Network,
  Route,
  Send,
} from 'lucide-react';
import {
  NODE_TYPE_LABELS,
  type NetworkNode,
  type NetworkPipe,
  type NodeType,
} from '../shared/maseruGis.ts';
import type { AtlasViewMode } from '../three/waterNetwork.ts';
import { MaseruSceneViewport, type CameraTargetRequest } from './MaseruSceneViewport.tsx';

type WorkerAction = 'tap' | 'pipe' | 'joint' | 'water_source';

interface WorkerWorkspaceProps {
  nodes: NetworkNode[];
  pipes: NetworkPipe[];
  viewMode: AtlasViewMode;
  onChangeViewMode: (mode: AtlasViewMode) => void;
  onNetworkChanged: () => Promise<void>;
}

export function WorkerWorkspace({
  nodes,
  pipes,
  viewMode,
  onChangeViewMode,
  onNetworkChanged,
}: WorkerWorkspaceProps) {
  const [action, setAction] = useState<WorkerAction>('tap');
  const [nodeName, setNodeName] = useState('');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);
  const [pickTerrainMode, setPickTerrainMode] = useState(false);

  // Pipe connection text inputs
  const [fromNodeText, setFromNodeText] = useState('');
  const [toNodeText, setToNodeText] = useState('');
  const [activePipeField, setActivePipeField] = useState<'from' | 'to'>('from');

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedPipeId, setSelectedPipeId] = useState<string | null>(null);
  const [cameraRequest, setCameraRequest] = useState<CameraTargetRequest | null>(null);
  const [hoverCoord, setHoverCoord] = useState<{
    lat: number;
    lng: number;
    elevationMeters: number;
  } | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(
    null,
  );

  const retrieveDeviceGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus('Device GPS unavailable. Click terrain or enter coordinates.');
      return;
    }
    setGpsLoading(true);
    setGpsStatus(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsLoading(false);
        setLat(pos.coords.latitude.toFixed(6));
        setLng(pos.coords.longitude.toFixed(6));
        setAccuracy(pos.coords.accuracy ? Math.round(pos.coords.accuracy * 10) / 10 : null);
        setGpsStatus('Device location retrieved.');
      },
      (err) => {
        setGpsLoading(false);
        setGpsStatus(`GPS unavailable (${err.message}). Click terrain or enter coordinates.`);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
    );
  };

  useEffect(() => {
    retrieveDeviceGps();
  }, []);

  const handleSelectAction = (nextAction: WorkerAction) => {
    setAction(nextAction);
    setFeedback(null);
    setPickTerrainMode(false);
    if (nextAction !== 'pipe' && (!lat || !lng)) {
      retrieveDeviceGps();
    }
  };

  const handleSelectNodeOn3D = (node: NetworkNode) => {
    setSelectedNodeId(node.id);
    setSelectedPipeId(null);

    if (action === 'pipe') {
      const value = `${node.name} (${node.id})`;
      if (activePipeField === 'from') {
        setFromNodeText(value);
        setActivePipeField('to');
      } else {
        setToNodeText(value);
        setActivePipeField('from');
      }
      setFeedback({
        kind: 'success',
        text: `Selected ${node.name} (${node.id}) from 3D map.`,
      });
    } else {
      setCameraRequest({ lat: node.lat, lng: node.lng, nonce: Date.now() });
    }
  };

  const handleSelectPipeOn3D = (pipe: NetworkPipe) => {
    setSelectedPipeId(pipe.id);
    setSelectedNodeId(null);
  };

  const handlePickTerrainLocation = (coord: {
    lat: number;
    lng: number;
    elevationMeters: number;
  }) => {
    setLat(coord.lat.toFixed(6));
    setLng(coord.lng.toFixed(6));
    setAccuracy(null);
    setPickTerrainMode(false);
    setGpsStatus(`Picked point on terrain (${coord.elevationMeters} m ASL).`);
  };

  const handleSubmitNode = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    const parsedLat = Number(lat);
    const parsedLng = Number(lng);
    if (!nodeName.trim()) {
      setFeedback({
        kind: 'error',
        text: action === 'tap' ? 'Enter customer name.' : 'Enter a name for this point.',
      });
      return;
    }
    if (!lat || !lng || !Number.isFinite(parsedLat) || !Number.isFinite(parsedLng)) {
      setFeedback({ kind: 'error', text: 'Valid coordinates are required.' });
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/nodes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: action as NodeType,
          name: nodeName.trim(),
          lat: parsedLat,
          lng: parsedLng,
          accuracyMeters: accuracy,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ kind: 'error', text: data?.error || 'Failed to register node.' });
        return;
      }
      await onNetworkChanged();
      setSelectedNodeId(data.node.id);
      setCameraRequest({ lat: data.node.lat, lng: data.node.lng, nonce: Date.now() });
      setNodeName('');
      setFeedback({
        kind: 'success',
        text: `Registered ${NODE_TYPE_LABELS[data.node.type as NodeType]}: ${data.node.name} (${data.node.id})`,
      });
    } catch {
      setFeedback({ kind: 'error', text: 'Network error reaching backend.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitPipe = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (!fromNodeText.trim() || !toNodeText.trim()) {
      setFeedback({
        kind: 'error',
        text: 'Select or enter both endpoints (e.g. Water Source and Tap/Joint).',
      });
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/pipes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fromNode: fromNodeText.trim(),
          toNode: toNodeText.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ kind: 'error', text: data?.error || 'Failed to create pipe.' });
        return;
      }
      await onNetworkChanged();
      setSelectedPipeId(data.pipe.id);
      setFromNodeText('');
      setToNodeText('');
      setActivePipeField('from');
      setFeedback({
        kind: 'success',
        text: `Pipe ${data.pipe.id} created automatically (${data.pipe.fromName} to ${data.pipe.toName} · ${data.pipe.lengthMeters} m).`,
      });
    } catch {
      setFeedback({ kind: 'error', text: 'Network error reaching backend.' });
    } finally {
      setSubmitting(false);
    }
  };

  const selectedNode = nodes.find((n) => n.id === selectedNodeId) || null;
  const selectedPipe = pipes.find((p) => p.id === selectedPipeId) || null;

  return (
    <div className="flex h-full flex-col lg:flex-row overflow-hidden bg-slate-950">
      {/* Worker Menu Sidebar */}
      <aside className="w-full lg:w-88 shrink-0 border-b lg:border-b-0 lg:border-r border-slate-800 bg-slate-900 p-4 overflow-y-auto space-y-4">
        <div className="space-y-1">
          <h2 className="text-sm font-semibold text-white">WASCO Field Menu</h2>
          <p className="text-xs text-slate-400">
            Register real field infrastructure or connect existing points with pipes.
          </p>
        </div>

        {/* 4 Menu Actions */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => handleSelectAction('tap')}
            className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
              action === 'tap'
                ? 'border-emerald-500 bg-emerald-500/15 text-emerald-200'
                : 'border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-700'
            }`}
          >
            <MapPin className="h-3.5 w-3.5 shrink-0" />
            Register Tap
          </button>

          <button
            type="button"
            onClick={() => handleSelectAction('pipe')}
            className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
              action === 'pipe'
                ? 'border-sky-500 bg-sky-500/15 text-sky-200'
                : 'border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-700'
            }`}
          >
            <Route className="h-3.5 w-3.5 shrink-0" />
            Register Pipe
          </button>

          <button
            type="button"
            onClick={() => handleSelectAction('joint')}
            className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
              action === 'joint'
                ? 'border-amber-500 bg-amber-500/15 text-amber-200'
                : 'border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-700'
            }`}
          >
            <GitCommitHorizontal className="h-3.5 w-3.5 shrink-0" />
            Register Joint
          </button>

          <button
            type="button"
            onClick={() => handleSelectAction('water_source')}
            className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
              action === 'water_source'
                ? 'border-cyan-500 bg-cyan-500/15 text-cyan-200'
                : 'border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-700'
            }`}
          >
            <Droplets className="h-3.5 w-3.5 shrink-0" />
            Water Source
          </button>
        </div>

        {/* Dynamic Action Form */}
        {action === 'pipe' ? (
          <form onSubmit={handleSubmitPipe} className="space-y-3 border-t border-slate-800 pt-3">
            <p className="text-xs text-slate-400">
              Click two registered objects directly on the 3D map or type their name/ID below.
            </p>

            <datalist id="registered-nodes-list">
              {nodes.map((n) => (
                <option key={n.id} value={`${n.name} (${n.id})`} />
              ))}
            </datalist>

            <div>
              <label htmlFor="pipe-from" className="block text-xs font-medium text-slate-300 mb-1">
                From (Water Source / Joint / Tap)
              </label>
              <input
                id="pipe-from"
                list="registered-nodes-list"
                type="text"
                value={fromNodeText}
                onFocus={() => setActivePipeField('from')}
                onChange={(e) => setFromNodeText(e.target.value)}
                placeholder={
                  activePipeField === 'from'
                    ? 'Click 3D object or type name...'
                    : 'Origin node name or ID'
                }
                className={`w-full rounded-lg border bg-slate-950 px-3 py-2 text-xs text-white focus:outline-none ${
                  activePipeField === 'from' ? 'border-sky-500' : 'border-slate-700'
                }`}
              />
            </div>

            <div>
              <label htmlFor="pipe-to" className="block text-xs font-medium text-slate-300 mb-1">
                To (Tap / Joint / Water Source)
              </label>
              <input
                id="pipe-to"
                list="registered-nodes-list"
                type="text"
                value={toNodeText}
                onFocus={() => setActivePipeField('to')}
                onChange={(e) => setToNodeText(e.target.value)}
                placeholder={
                  activePipeField === 'to'
                    ? 'Click 3D object or type name...'
                    : 'Destination node name or ID'
                }
                className={`w-full rounded-lg border bg-slate-950 px-3 py-2 text-xs text-white focus:outline-none ${
                  activePipeField === 'to' ? 'border-sky-500' : 'border-slate-700'
                }`}
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-60 transition-colors"
            >
              <Send className="h-3.5 w-3.5" />
              {submitting ? 'Creating Pipe...' : 'Create Pipe Connection'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleSubmitNode} className="space-y-3 border-t border-slate-800 pt-3">
            <div>
              <label htmlFor="node-name" className="block text-xs font-medium text-slate-300 mb-1">
                {action === 'tap'
                  ? 'Customer Name'
                  : action === 'joint'
                    ? 'Joint Name / Label'
                    : 'Water Source / Tank Name'}
              </label>
              <input
                id="node-name"
                type="text"
                required
                maxLength={100}
                value={nodeName}
                onChange={(e) => setNodeName(e.target.value)}
                placeholder={
                  action === 'tap'
                    ? 'Enter customer full name'
                    : action === 'joint'
                      ? 'e.g. Kingsway Junction A'
                      : 'e.g. Reservoir Tank 1'
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-sky-500 focus:outline-none"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-300">Location</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={retrieveDeviceGps}
                    disabled={gpsLoading}
                    className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700"
                  >
                    <Crosshair className="h-3 w-3 text-sky-400" />
                    {gpsLoading ? 'GPS...' : 'Auto GPS'}
                  </button>
                  {viewMode === 'terrain' && (
                    <button
                      type="button"
                      onClick={() => setPickTerrainMode((p) => !p)}
                      className={`rounded border px-2 py-1 text-[11px] font-medium transition-colors ${
                        pickTerrainMode
                          ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                          : 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                      }`}
                    >
                      {pickTerrainMode ? 'Click Map...' : 'Pick Map'}
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  step="0.000001"
                  required
                  value={lat}
                  onChange={(e) => setLat(e.target.value)}
                  placeholder="Latitude"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono-tabular text-xs text-white focus:border-sky-500 focus:outline-none"
                />
                <input
                  type="number"
                  step="0.000001"
                  required
                  value={lng}
                  onChange={(e) => setLng(e.target.value)}
                  placeholder="Longitude"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono-tabular text-xs text-white focus:border-sky-500 focus:outline-none"
                />
              </div>
              {gpsStatus && <p className="text-[11px] text-slate-400">{gpsStatus}</p>}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-60 transition-colors"
            >
              <Send className="h-3.5 w-3.5" />
              {submitting ? 'Saving...' : `Save ${NODE_TYPE_LABELS[action]}`}
            </button>
          </form>
        )}

        {feedback && (
          <div
            className={`rounded-lg border px-3 py-2 text-xs flex items-start gap-2 ${
              feedback.kind === 'success'
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
            }`}
          >
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 mt-0.5" />
            <span>{feedback.text}</span>
          </div>
        )}

        {/* Selected Item Summary */}
        {(selectedNode || selectedPipe) && (
          <div className="rounded-lg border border-slate-800 bg-slate-950 p-3 text-xs space-y-1">
            {selectedNode && (
              <>
                <div className="font-semibold text-white">
                  {selectedNode.name} ({selectedNode.id})
                </div>
                <div className="text-slate-400">
                  {NODE_TYPE_LABELS[selectedNode.type]} · {selectedNode.elevationMeters} m ASL
                </div>
                <div className="font-mono-tabular text-sky-300">
                  {selectedNode.lat.toFixed(5)}, {selectedNode.lng.toFixed(5)}
                </div>
              </>
            )}
            {selectedPipe && (
              <>
                <div className="font-semibold text-white">Pipe {selectedPipe.id}</div>
                <div className="text-slate-300">
                  {selectedPipe.fromName} → {selectedPipe.toName}
                </div>
                <div className="font-mono-tabular text-sky-300">
                  Length: {selectedPipe.lengthMeters} m
                </div>
              </>
            )}
          </div>
        )}

        <div className="border-t border-slate-800 pt-3 text-xs text-slate-400 flex items-center justify-between font-mono-tabular">
          <span>Nodes: {nodes.length}</span>
          <span>Pipes: {pipes.length}</span>
        </div>
      </aside>

      {/* 3D Atlas & Topology Viewport */}
      <div className="relative flex-1 overflow-hidden">
        <MaseruSceneViewport
          nodes={nodes}
          pipes={pipes}
          viewMode={viewMode}
          selectedNodeId={selectedNodeId}
          selectedPipeId={selectedPipeId}
          cameraRequest={cameraRequest}
          pickTerrainMode={pickTerrainMode}
          onSelectNode={handleSelectNodeOn3D}
          onSelectPipe={handleSelectPipeOn3D}
          onPickTerrainLocation={handlePickTerrainLocation}
          onHoverCoordsChange={setHoverCoord}
        />

        {/* Top-Left Readout */}
        <div className="pointer-events-none fixed lg:absolute top-3 left-3 z-20 rounded-lg border border-slate-700/90 bg-slate-900/95 px-3 py-1.5 text-xs text-slate-200">
          {hoverCoord && viewMode === 'terrain' ? (
            <span className="font-mono-tabular">
              {hoverCoord.lat.toFixed(5)}°, {hoverCoord.lng.toFixed(5)}° · {hoverCoord.elevationMeters} m ASL
            </span>
          ) : (
            <span className="font-mono-tabular">
              {viewMode === 'topology' ? 'Topology Mode (Nodes & Pipes)' : 'Maseru 3D Terrain'}
            </span>
          )}
        </div>

        {/* Top-Right View Mode Switch */}
        <div className="absolute top-3 right-3 z-20 flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900/95 p-1">
          <button
            type="button"
            onClick={() => onChangeViewMode('terrain')}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
              viewMode === 'terrain'
                ? 'bg-sky-600 text-white'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            3D Terrain
          </button>
          <button
            type="button"
            onClick={() => onChangeViewMode('topology')}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
              viewMode === 'topology'
                ? 'bg-sky-600 text-white'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Network className="h-3.5 w-3.5" />
            Topology Mode
          </button>
        </div>

        {nodes.length === 0 && (
          <div className="pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 z-20 rounded-lg border border-slate-700 bg-slate-900/95 px-4 py-2 text-xs text-slate-200 whitespace-nowrap">
            No registered water sources, joints, or taps yet. Add points using the menu.
          </div>
        )}
      </div>
    </div>
  );
}
