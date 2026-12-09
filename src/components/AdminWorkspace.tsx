import { useState, type FormEvent } from 'react';
import { Layers, Lock, Network, Trash2 } from 'lucide-react';
import {
  NODE_TYPE_LABELS,
  type NetworkNode,
  type NetworkPipe,
} from '../shared/maseruGis.ts';
import type { AtlasViewMode } from '../three/waterNetwork.ts';
import { MaseruSceneViewport, type CameraTargetRequest } from './MaseruSceneViewport.tsx';

interface AdminWorkspaceProps {
  nodes: NetworkNode[];
  pipes: NetworkPipe[];
  viewMode: AtlasViewMode;
  onChangeViewMode: (mode: AtlasViewMode) => void;
  onNetworkChanged: () => Promise<void>;
}

export function AdminWorkspace({
  nodes,
  pipes,
  viewMode,
  onChangeViewMode,
  onNetworkChanged,
}: AdminWorkspaceProps) {
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedPipeId, setSelectedPipeId] = useState<string | null>(null);
  const [cameraRequest, setCameraRequest] = useState<CameraTargetRequest | null>(null);

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    if (!password.trim()) {
      setLoginError('Please enter a password.');
      return;
    }
    setLoggingIn(true);
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = await res.json();
      if (!res.ok || !data.token) {
        setLoginError(data?.error || 'Login failed.');
        return;
      }
      setAdminToken(data.token);
      setPassword('');
    } catch {
      setLoginError('Network error connecting to backend.');
    } finally {
      setLoggingIn(false);
    }
  };

  const handleDeleteNode = async (id: string) => {
    if (!adminToken) return;
    const res = await fetch(`/api/nodes/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (res.ok) {
      if (selectedNodeId === id) setSelectedNodeId(null);
      await onNetworkChanged();
    }
  };

  const handleDeletePipe = async (id: string) => {
    if (!adminToken) return;
    const res = await fetch(`/api/pipes/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (res.ok) {
      if (selectedPipeId === id) setSelectedPipeId(null);
      await onNetworkChanged();
    }
  };

  if (!adminToken) {
    return (
      <div className="flex min-h-full items-center justify-center bg-slate-100 px-4 py-10">
        <div className="w-full max-w-sm rounded-xl border border-slate-300 bg-white p-6 shadow-sm space-y-5">
          <div className="space-y-1">
            <div className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900/10 text-slate-950">
              <Lock className="h-4 w-4" />
            </div>
            <h1 className="text-xl font-bold text-slate-950 pt-1">Admin Access</h1>
            <p className="text-sm text-slate-700">
              Enter your admin password to view the 3D water network topology.
            </p>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label htmlFor="admin-password" className="block text-xs font-semibold text-slate-800 mb-1.5">
                Password
              </label>
              <input
                id="admin-password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter any password"
                className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-base sm:text-sm text-slate-950 placeholder:text-slate-500 focus:border-[#0038A8] focus:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0038A8]/25"
              />
            </div>

            {loginError && (
              <p className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-950">
                {loginError}
              </p>
            )}

            <button
              type="submit"
              disabled={loggingIn}
              className="w-full min-h-[46px] rounded-lg bg-slate-950 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 active:bg-slate-800 disabled:opacity-60 transition-colors"
            >
              {loggingIn ? 'Unlocking...' : 'Open 3D Topology'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col lg:flex-row overflow-hidden bg-slate-100">
      {/* Admin Topology Inventory Sidebar */}
      <aside className="order-2 lg:order-1 w-full lg:w-84 max-h-[46dvh] lg:max-h-none shrink-0 border-t lg:border-t-0 lg:border-r border-slate-300 bg-white p-4 overflow-y-auto space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-950">Network Topology</h2>
          <span className="font-mono-tabular text-xs font-semibold text-slate-700">
            {nodes.length} nodes · {pipes.length} pipes
          </span>
        </div>

        {/* Legend */}
        <div className="grid grid-cols-2 gap-2 rounded-lg border border-slate-300 bg-slate-50 p-2.5 text-xs font-medium text-slate-900">
          <div className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#0038A8] shrink-0" />
            Water Source
          </div>
          <div className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-amber-600 shrink-0" />
            Pipe Joint
          </div>
          <div className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#006E36] shrink-0" />
            Customer Tap
          </div>
          <div className="flex items-center gap-1.5">
            <span className="h-1 w-3 bg-sky-600 shrink-0" />
            Water Pipe
          </div>
        </div>

        {/* Registered Nodes */}
        <div className="space-y-2">
          <h3 className="text-xs font-semibold text-slate-700">Registered Points</h3>
          {nodes.length === 0 ? (
            <p className="text-xs text-slate-600 py-2">No points registered yet.</p>
          ) : (
            <div className="space-y-1.5">
              {nodes.map((node) => (
                <div
                  key={node.id}
                  className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-xs ${
                    selectedNodeId === node.id
                      ? 'border-[#0038A8] bg-blue-50'
                      : 'border-slate-300 bg-slate-50'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedNodeId(node.id);
                      setSelectedPipeId(null);
                      setCameraRequest({ lat: node.lat, lng: node.lng, nonce: Date.now() });
                    }}
                    className="flex-1 text-left min-w-0"
                  >
                    <div className="font-semibold text-slate-950 truncate">{node.name}</div>
                    <div className="text-xs text-slate-700 font-mono-tabular">
                      {node.id} · {NODE_TYPE_LABELS[node.type]}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteNode(node.id)}
                    aria-label={`Delete ${node.name}`}
                    className="rounded p-1.5 text-slate-600 hover:bg-rose-50 hover:text-rose-700 transition-colors"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Registered Pipes */}
        <div className="space-y-2 border-t border-slate-200 pt-3">
          <h3 className="text-xs font-semibold text-slate-700">Registered Pipes</h3>
          {pipes.length === 0 ? (
            <p className="text-xs text-slate-600 py-2">No pipes registered yet.</p>
          ) : (
            <div className="space-y-1.5">
              {pipes.map((pipe) => (
                <div
                  key={pipe.id}
                  className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-xs ${
                    selectedPipeId === pipe.id
                      ? 'border-amber-600 bg-amber-50'
                      : 'border-slate-300 bg-slate-50'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedPipeId(pipe.id);
                      setSelectedNodeId(null);
                    }}
                    className="flex-1 text-left min-w-0"
                  >
                    <div className="font-semibold text-slate-950 truncate">
                      {pipe.fromName} → {pipe.toName}
                    </div>
                    <div className="text-xs text-slate-700 font-mono-tabular">
                      {pipe.id} · {pipe.lengthMeters} m
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeletePipe(pipe.id)}
                    aria-label={`Delete pipe ${pipe.id}`}
                    className="rounded p-1.5 text-slate-600 hover:bg-rose-50 hover:text-rose-700 transition-colors"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </aside>

      {/* 3D Terrain / Topology Viewport */}
      <div className="order-1 lg:order-2 relative flex-1 min-h-[240px] overflow-hidden">
        <MaseruSceneViewport
          nodes={nodes}
          pipes={pipes}
          viewMode={viewMode}
          selectedNodeId={selectedNodeId}
          selectedPipeId={selectedPipeId}
          cameraRequest={cameraRequest}
          pickTerrainMode={false}
          onSelectNode={(n) => {
            setSelectedNodeId(n.id);
            setSelectedPipeId(null);
          }}
          onSelectPipe={(p) => {
            setSelectedPipeId(p.id);
            setSelectedNodeId(null);
          }}
          onPickTerrainLocation={() => {}}
        />

        {/* View Mode Switch */}
        <div className="absolute top-3 right-3 z-20 flex items-center gap-1 rounded-lg border border-slate-300 bg-white/95 p-1 shadow-sm backdrop-blur-sm">
          <button
            type="button"
            onClick={() => onChangeViewMode('terrain')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              viewMode === 'terrain'
                ? 'bg-[#006E36] text-white'
                : 'text-slate-800 hover:text-slate-950 hover:bg-slate-100'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            3D Terrain
          </button>
          <button
            type="button"
            onClick={() => onChangeViewMode('topology')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              viewMode === 'topology'
                ? 'bg-[#0038A8] text-white'
                : 'text-slate-800 hover:text-slate-950 hover:bg-slate-100'
            }`}
          >
            <Network className="h-3.5 w-3.5" />
            Topology Mode
          </button>
        </div>
      </div>
    </div>
  );
}
