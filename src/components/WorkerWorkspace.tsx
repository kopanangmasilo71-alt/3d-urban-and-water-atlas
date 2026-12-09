import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Droplets,
  GitCommitHorizontal,
  Layers,
  LocateFixed,
  MapPin,
  Network,
  Route,
  Send,
} from 'lucide-react';
import {
  NODE_TYPE_LABELS,
  clampLatLngToMaseru,
  type NetworkNode,
  type NetworkPipe,
  type NodeType,
} from '../shared/maseruGis.ts';
import type { AtlasViewMode, WorkerLocationPoint } from '../three/waterNetwork.ts';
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
  const [mobilePanelOpen, setMobilePanelOpen] = useState(true);
  const [workerLocation, setWorkerLocation] = useState<WorkerLocationPoint | null>(null);
  const hasAutoZoomedRef = useRef(false);
  const manualCoordsRef = useRef(false);

  const applyGpsPosition = useCallback(
    (
      pos: GeolocationPosition,
      options: { zoomOnSuccess?: boolean; updateFormCoords?: boolean } = {},
    ) => {
      const nextLat = pos.coords.latitude;
      const nextLng = pos.coords.longitude;
      const nextAcc = pos.coords.accuracy ? Math.round(pos.coords.accuracy * 10) / 10 : null;
      const { clampedToBounds } = clampLatLngToMaseru(nextLat, nextLng);

      setWorkerLocation({
        lat: nextLat,
        lng: nextLng,
        accuracyMeters: nextAcc,
      });

      if (options.updateFormCoords || !manualCoordsRef.current) {
        setLat(nextLat.toFixed(6));
        setLng(nextLng.toFixed(6));
        setAccuracy(nextAcc);
      }

      if (clampedToBounds) {
        setGpsStatus('GPS outside Maseru bounds — plotted at nearest terrain edge.');
      } else {
        setGpsStatus(
          nextAcc !== null
            ? `Worker location plotted on terrain (±${nextAcc} m).`
            : 'Worker location plotted on terrain.',
        );
      }

      if (options.zoomOnSuccess || !hasAutoZoomedRef.current) {
        hasAutoZoomedRef.current = true;
        setCameraRequest({
          lat: nextLat,
          lng: nextLng,
          offset: [7.5, 5.5, 9.5],
          nonce: Date.now(),
        });
      }
    },
    [],
  );

  const retrieveDeviceGps = useCallback(
    (options: { zoomOnSuccess?: boolean; updateFormCoords?: boolean } = {}) => {
      if (!navigator.geolocation) {
        setGpsStatus('Device GPS unavailable. Click terrain or enter coordinates.');
        return;
      }
      setGpsLoading(true);
      setGpsStatus(null);
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setGpsLoading(false);
          applyGpsPosition(pos, options);
        },
        (err) => {
          setGpsLoading(false);
          setGpsStatus(`GPS unavailable (${err.message}). Click terrain or enter coordinates.`);
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
      );
    },
    [applyGpsPosition],
  );

  useEffect(() => {
    retrieveDeviceGps({ zoomOnSuccess: true, updateFormCoords: true });
    if (!navigator.geolocation) return undefined;

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        applyGpsPosition(pos, { zoomOnSuccess: false, updateFormCoords: false });
      },
      () => {
        // Ignore transient watch errors; initial getCurrentPosition handles status
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 },
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [applyGpsPosition, retrieveDeviceGps]);

  const handleZoomToWorkerLocation = () => {
    if (workerLocation) {
      setCameraRequest({
        lat: workerLocation.lat,
        lng: workerLocation.lng,
        offset: [7, 5, 8.5],
        nonce: Date.now(),
      });
    } else {
      retrieveDeviceGps({ zoomOnSuccess: true, updateFormCoords: true });
    }
  };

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
    manualCoordsRef.current = true;
    setLat(coord.lat.toFixed(6));
    setLng(coord.lng.toFixed(6));
    setAccuracy(null);
    setPickTerrainMode(false);
    setMobilePanelOpen(true);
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
    <div className="flex h-full flex-col lg:flex-row overflow-hidden bg-slate-100">
      {/* Worker Menu Sidebar (desktop left, mobile collapsible bottom drawer) */}
      <aside
        className={`order-2 lg:order-1 w-full lg:w-88 shrink-0 border-t lg:border-t-0 lg:border-r border-slate-300 bg-white flex flex-col overflow-hidden transition-[max-height] duration-200 ${
          mobilePanelOpen ? 'max-h-[54dvh] lg:max-h-none' : 'max-h-[54px] lg:max-h-none'
        }`}
      >
        {/* Mobile Drawer Header */}
        <button
          type="button"
          onClick={() => setMobilePanelOpen((open) => !open)}
          aria-expanded={mobilePanelOpen}
          className="lg:hidden flex h-[54px] w-full shrink-0 items-center justify-between gap-3 px-4 border-b border-slate-200 bg-white text-left active:bg-slate-100"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-sm font-bold text-slate-950 truncate">WASCO Field Menu</span>
            <span className="font-mono-tabular text-xs font-medium text-slate-600 shrink-0">
              {nodes.length}N · {pipes.length}P
            </span>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#0038A8] shrink-0">
            {mobilePanelOpen ? 'Map Focus' : 'Open Menu'}
            {mobilePanelOpen ? (
              <ChevronDown className="h-4 w-4" />
            ) : (
              <ChevronUp className="h-4 w-4" />
            )}
          </span>
        </button>

        <div
          className={`flex-1 overflow-y-auto p-3.5 sm:p-4 space-y-3.5 sm:space-y-4 ${
            mobilePanelOpen ? 'block' : 'hidden lg:block'
          }`}
        >
          <div className="hidden lg:block space-y-1">
            <h2 className="text-sm font-bold text-slate-950">WASCO Field Menu</h2>
            <p className="text-xs text-slate-700 leading-relaxed">
              Register real field infrastructure or connect existing points with pipes.
            </p>
          </div>

          {/* 4 Menu Actions */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => handleSelectAction('tap')}
              className={`flex min-h-[42px] items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                action === 'tap'
                  ? 'border-[#006E36] bg-emerald-50 text-emerald-950'
                  : 'border-slate-300 bg-slate-50 text-slate-800 hover:border-slate-400 hover:bg-slate-100'
              }`}
            >
              <MapPin className={`h-3.5 w-3.5 shrink-0 ${action === 'tap' ? 'text-[#006E36]' : 'text-slate-700'}`} />
              Register Tap
            </button>

            <button
              type="button"
              onClick={() => handleSelectAction('pipe')}
              className={`flex min-h-[42px] items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                action === 'pipe'
                  ? 'border-[#0038A8] bg-blue-50 text-blue-950'
                  : 'border-slate-300 bg-slate-50 text-slate-800 hover:border-slate-400 hover:bg-slate-100'
              }`}
            >
              <Route className={`h-3.5 w-3.5 shrink-0 ${action === 'pipe' ? 'text-[#0038A8]' : 'text-slate-700'}`} />
              Register Pipe
            </button>

            <button
              type="button"
              onClick={() => handleSelectAction('joint')}
              className={`flex min-h-[42px] items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                action === 'joint'
                  ? 'border-amber-600 bg-amber-50 text-amber-950'
                  : 'border-slate-300 bg-slate-50 text-slate-800 hover:border-slate-400 hover:bg-slate-100'
              }`}
            >
              <GitCommitHorizontal className={`h-3.5 w-3.5 shrink-0 ${action === 'joint' ? 'text-amber-700' : 'text-slate-700'}`} />
              Register Joint
            </button>

            <button
              type="button"
              onClick={() => handleSelectAction('water_source')}
              className={`flex min-h-[42px] items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                action === 'water_source'
                  ? 'border-[#0038A8] bg-sky-50 text-slate-950'
                  : 'border-slate-300 bg-slate-50 text-slate-800 hover:border-slate-400 hover:bg-slate-100'
              }`}
            >
              <Droplets className={`h-3.5 w-3.5 shrink-0 ${action === 'water_source' ? 'text-[#0038A8]' : 'text-slate-700'}`} />
              Water Source
            </button>
          </div>

          {/* Dynamic Action Form */}
          {action === 'pipe' ? (
            <form onSubmit={handleSubmitPipe} className="space-y-3 border-t border-slate-200 pt-3">
              <p className="text-xs text-slate-700 leading-relaxed">
                Tap two registered objects directly on the 3D map or type their name/ID below.
              </p>

              <datalist id="registered-nodes-list">
                {nodes.map((n) => (
                  <option key={n.id} value={`${n.name} (${n.id})`} />
                ))}
              </datalist>

              <div>
                <label htmlFor="pipe-from" className="block text-xs font-semibold text-slate-800 mb-1">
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
                      ? 'Tap 3D object or type name...'
                      : 'Origin node name or ID'
                  }
                  className={`w-full min-h-[42px] lg:min-h-0 rounded-lg border bg-slate-50 px-3 py-2 text-base lg:text-xs text-slate-950 placeholder:text-slate-500 focus:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0038A8]/25 ${
                    activePipeField === 'from' ? 'border-[#0038A8]' : 'border-slate-300'
                  }`}
                />
              </div>

              <div>
                <label htmlFor="pipe-to" className="block text-xs font-semibold text-slate-800 mb-1">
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
                      ? 'Tap 3D object or type name...'
                      : 'Destination node name or ID'
                  }
                  className={`w-full min-h-[42px] lg:min-h-0 rounded-lg border bg-slate-50 px-3 py-2 text-base lg:text-xs text-slate-950 placeholder:text-slate-500 focus:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0038A8]/25 ${
                    activePipeField === 'to' ? 'border-[#0038A8]' : 'border-slate-300'
                  }`}
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[46px] lg:min-h-0 inline-flex items-center justify-center gap-2 rounded-lg bg-[#0038A8] px-4 py-2.5 lg:py-2 text-sm lg:text-xs font-semibold text-white hover:bg-[#002B80] active:bg-[#002B80] disabled:opacity-60 transition-colors"
              >
                <Send className="h-3.5 w-3.5" />
                {submitting ? 'Creating Pipe...' : 'Create Pipe Connection'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleSubmitNode} className="space-y-3 border-t border-slate-200 pt-3">
              <div>
                <label htmlFor="node-name" className="block text-xs font-semibold text-slate-800 mb-1">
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
                  className="w-full min-h-[42px] lg:min-h-0 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-base lg:text-xs text-slate-950 placeholder:text-slate-500 focus:border-[#0038A8] focus:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0038A8]/25"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800">Location</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        manualCoordsRef.current = false;
                        retrieveDeviceGps({ zoomOnSuccess: true, updateFormCoords: true });
                      }}
                      disabled={gpsLoading}
                      className="inline-flex min-h-[36px] lg:min-h-0 items-center gap-1 rounded-md border border-slate-300 bg-slate-100 px-2.5 py-1.5 lg:px-2 lg:py-1 text-xs lg:text-[11px] font-semibold text-[#0038A8] hover:bg-blue-50 active:bg-blue-100"
                    >
                      <Crosshair className="h-3.5 w-3.5 lg:h-3 lg:w-3 text-[#0038A8]" />
                      {gpsLoading ? 'GPS...' : 'Auto GPS'}
                    </button>
                    {viewMode === 'terrain' && (
                      <button
                        type="button"
                        onClick={() => {
                          setPickTerrainMode((prev) => {
                            const next = !prev;
                            if (next && window.innerWidth < 1024) {
                              setMobilePanelOpen(false);
                            }
                            return next;
                          });
                        }}
                        className={`min-h-[36px] lg:min-h-0 rounded-md border px-2.5 py-1.5 lg:px-2 lg:py-1 text-xs lg:text-[11px] font-semibold transition-colors ${
                          pickTerrainMode
                            ? 'border-amber-600 bg-amber-100 text-amber-950'
                            : 'border-slate-300 bg-slate-100 text-slate-800 hover:bg-slate-200 active:bg-slate-200'
                        }`}
                      >
                        {pickTerrainMode ? 'Tap Map...' : 'Pick Map'}
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-2">
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.000001"
                    required
                    value={lat}
                    onChange={(e) => {
                      manualCoordsRef.current = true;
                      setLat(e.target.value);
                    }}
                    placeholder="Latitude"
                    className="w-full min-h-[42px] lg:min-h-0 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-2 lg:py-1.5 font-mono-tabular text-base lg:text-xs text-slate-950 placeholder:text-slate-500 focus:border-[#0038A8] focus:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0038A8]/25"
                  />
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.000001"
                    required
                    value={lng}
                    onChange={(e) => {
                      manualCoordsRef.current = true;
                      setLng(e.target.value);
                    }}
                    placeholder="Longitude"
                    className="w-full min-h-[42px] lg:min-h-0 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-2 lg:py-1.5 font-mono-tabular text-base lg:text-xs text-slate-950 placeholder:text-slate-500 focus:border-[#0038A8] focus:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0038A8]/25"
                  />
                </div>
                {gpsStatus && <p className="text-xs font-medium text-slate-700">{gpsStatus}</p>}
              </div>

              <button
                type="submit"
                disabled={submitting}
                className={`w-full min-h-[46px] lg:min-h-0 inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 lg:py-2 text-sm lg:text-xs font-semibold text-white disabled:opacity-60 transition-colors ${
                  action === 'tap'
                    ? 'bg-[#006E36] hover:bg-[#00572B] active:bg-[#00572B]'
                    : 'bg-[#0038A8] hover:bg-[#002B80] active:bg-[#002B80]'
                }`}
              >
                <Send className="h-3.5 w-3.5" />
                {submitting ? 'Saving...' : `Save ${NODE_TYPE_LABELS[action]}`}
              </button>
            </form>
          )}

          {feedback && (
            <div
              className={`rounded-lg border px-3 py-2.5 text-xs font-medium flex items-start gap-2 ${
                feedback.kind === 'success'
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
                  : 'border-rose-300 bg-rose-50 text-rose-950'
              }`}
            >
              <CheckCircle2
                className={`h-3.5 w-3.5 shrink-0 mt-0.5 ${
                  feedback.kind === 'success' ? 'text-[#006E36]' : 'text-rose-700'
                }`}
              />
              <span>{feedback.text}</span>
            </div>
          )}

          {/* Selected Item Summary */}
          {(selectedNode || selectedPipe) && (
            <div className="rounded-lg border border-slate-300 bg-slate-50 p-3 text-xs space-y-1">
              {selectedNode && (
                <>
                  <div className="font-bold text-slate-950">
                    {selectedNode.name} ({selectedNode.id})
                  </div>
                  <div className="text-slate-700 font-medium">
                    {NODE_TYPE_LABELS[selectedNode.type]} · {selectedNode.elevationMeters} m ASL
                  </div>
                  <div className="font-mono-tabular font-semibold text-[#0038A8]">
                    {selectedNode.lat.toFixed(5)}, {selectedNode.lng.toFixed(5)}
                  </div>
                </>
              )}
              {selectedPipe && (
                <>
                  <div className="font-bold text-slate-950">Pipe {selectedPipe.id}</div>
                  <div className="text-slate-800 font-medium">
                    {selectedPipe.fromName} → {selectedPipe.toName}
                  </div>
                  <div className="font-mono-tabular font-semibold text-[#0038A8]">
                    Length: {selectedPipe.lengthMeters} m
                  </div>
                </>
              )}
            </div>
          )}

          <div className="border-t border-slate-200 pt-3 text-xs font-medium text-slate-700 flex items-center justify-between font-mono-tabular">
            <span>Nodes: {nodes.length}</span>
            <span>Pipes: {pipes.length}</span>
          </div>
        </div>
      </aside>

      {/* 3D Atlas & Topology Viewport */}
      <div className="order-1 lg:order-2 relative flex-1 min-h-[220px] overflow-hidden">
        <MaseruSceneViewport
          nodes={nodes}
          pipes={pipes}
          viewMode={viewMode}
          selectedNodeId={selectedNodeId}
          selectedPipeId={selectedPipeId}
          cameraRequest={cameraRequest}
          pickTerrainMode={pickTerrainMode}
          workerLocation={workerLocation}
          onSelectNode={handleSelectNodeOn3D}
          onSelectPipe={handleSelectPipeOn3D}
          onPickTerrainLocation={handlePickTerrainLocation}
          onHoverCoordsChange={setHoverCoord}
        />

        {/* Top Viewport Overlay Bar */}
        <div className="pointer-events-none absolute inset-x-2.5 top-2.5 sm:inset-x-3 sm:top-3 z-20 flex flex-wrap items-start justify-between gap-2">
          {/* Top-Left Readout */}
          <div className="hidden sm:block rounded-lg border border-slate-300 bg-white/95 px-3 py-1.5 text-xs font-semibold text-slate-950 shadow-sm backdrop-blur-sm">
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

          {/* Top-Right Viewport Controls */}
          <div className="pointer-events-auto ml-auto flex flex-wrap items-center justify-end gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={handleZoomToWorkerLocation}
              disabled={gpsLoading}
              title="Plot and zoom camera to your current location"
              className="inline-flex min-h-[38px] sm:min-h-0 items-center gap-1.5 rounded-lg border border-slate-300 bg-white/95 px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-slate-950 shadow-sm backdrop-blur-sm hover:border-[#0038A8] hover:bg-blue-50 active:bg-blue-100 disabled:opacity-60 transition-colors whitespace-nowrap"
            >
              <LocateFixed className="h-3.5 w-3.5 text-[#0038A8]" />
              <span className="sm:hidden">{gpsLoading ? 'Locating...' : 'My Location'}</span>
              <span className="hidden sm:inline">
                {gpsLoading ? 'Locating...' : 'Zoom to My Location'}
              </span>
            </button>

            <div className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white/95 p-1 shadow-sm backdrop-blur-sm">
              <button
                type="button"
                onClick={() => onChangeViewMode('terrain')}
                className={`inline-flex min-h-[32px] sm:min-h-0 items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                  viewMode === 'terrain'
                    ? 'bg-[#006E36] text-white'
                    : 'text-slate-800 hover:text-slate-950 hover:bg-slate-100'
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                <span className="sm:hidden">Terrain</span>
                <span className="hidden sm:inline">3D Terrain</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeViewMode('topology')}
                className={`inline-flex min-h-[32px] sm:min-h-0 items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                  viewMode === 'topology'
                    ? 'bg-[#0038A8] text-white'
                    : 'text-slate-800 hover:text-slate-950 hover:bg-slate-100'
                }`}
              >
                <Network className="h-3.5 w-3.5" />
                <span className="sm:hidden">Topology</span>
                <span className="hidden sm:inline">Topology Mode</span>
              </button>
            </div>
          </div>
        </div>

        {pickTerrainMode && viewMode === 'terrain' && (
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2.5 max-w-[calc(100%-1.5rem)] rounded-lg border border-amber-400 bg-amber-50/95 px-3.5 py-2 text-xs font-semibold text-amber-950 shadow-sm">
            <span>Tap terrain to set coordinates</span>
            <button
              type="button"
              onClick={() => {
                setPickTerrainMode(false);
                setMobilePanelOpen(true);
              }}
              className="rounded border border-amber-500/50 bg-white px-2.5 py-1 text-xs font-semibold text-amber-950 hover:bg-amber-100"
            >
              Cancel
            </button>
          </div>
        )}

        {nodes.length === 0 && !pickTerrainMode && (
          <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 z-20 max-w-[calc(100%-1.5rem)] rounded-lg border border-slate-300 bg-white/95 px-3.5 py-2 text-center text-xs font-medium text-slate-900 shadow-sm">
            No registered water sources, joints, or taps yet. Add points using the menu.
          </div>
        )}
      </div>
    </div>
  );
}
