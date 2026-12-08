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
      <div className="flex min-h-full items-center justify-center bg-slate-950 px-4 py-10">
        <div className="w-full max-w-sm rounded-xl border border-slate-800 bg-slate-900 p-6 space-y-5">
          <div className="space-y-1">
            <div className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-amber-500/15 text-amber-400">
              <Lock className="h-4 w-4" />
            </div>
            <h1 className="text-xl font-bold text-white pt-1">Admin Access</h1>
            <p className="text-sm text-slate-400">
              Enter your admin password to view the 3D water network topology.
            </p>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label htmlFor="admin-password" className="block text-xs font-medium text-slate-300 mb-1.5">
                Password
              </label>
              <input
                id="admin-password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter any password"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-amber-500 focus:outline-none"
              />
            </div>

            {loginError && (
              <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                {loginError}
              </p>
            )}

            <button
              type="submit"
              disabled={loggingIn}
              className="w-full rounded-lg bg-amber-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-amber-500 disabled:opacity-60 transition-colors"
            >
              {loggingIn ? 'Unlocking...' : 'Open 3D Topology'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col lg:flex-row overflow-hidden bg-slate-950">
      {/* Admin Topology Inventory Sidebar */}
      <aside className="w-full lg:w-84 shrink-0 border-b lg:border-b-0 lg:border-r border-slate-800 bg-slate-900 p-4 overflow-y-auto space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-white">Network Topology</h2>
          <span className="font-mono-tabular text-xs text-slate-400">
            {nodes.length} nodes · {pipes.length} pipes
          </span>
        </div>

        {/* Legend */}
        <div className="grid grid-cols-2 gap-2 rounded-lg border border-slate-800 bg-slate-950 p-2.5 text-[11px] text-slate-300">
          <div className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-sky-500 shrink-0" />
            Water Source
          </div>
          <div className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-amber-500 shrink-0" />
            Pipe Joint
          </div>
          <div className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500 shrink-0" />
            Customer Tap
          </div>
          <div className="flex items-center gap-1.5">
            <span className="h-1 w-3 bg-sky-400 shrink-0" />
            Water Pipe
          </div>
        </div>

        {/* Registered Nodes */}
        <div className="space-y-2">
          <h3 className="text-xs font-medium text-slate-400">Registered Points</h3>
          {nodes.length === 0 ? (
            <p className="text-xs text-slate-500 py-2">No points registered yet.</p>
          ) : (
            <div className="space-y-1.5">
              {nodes.map((node) => (
                <div
                  key={node.id}
                  className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-xs ${
                    selectedNodeId === node.id
                      ? 'border-sky-500 bg-sky-500/10'
                      : 'border-slate-800 bg-slate-950'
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
                    <div className="font-medium text-white truncate">{node.name}</div>
                    <div className="text-[11px] text-slate-400 font-mono-tabular">
                      {node.id} · {NODE_TYPE_LABELS[node.type]}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteNode(node.id)}
                    aria-label={`Delete ${node.name}`}
                    className="rounded p-1 text-slate-500 hover:bg-slate-800 hover:text-rose-400 transition-colors"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Registered Pipes */}
        <div className="space-y-2 border-t border-slate-800 pt-3">
          <h3 className="text-xs font-medium text-slate-400">Registered Pipes</h3>
          {pipes.length === 0 ? (
            <p className="text-xs text-slate-500 py-2">No pipes registered yet.</p>
          ) : (
            <div className="space-y-1.5">
              {pipes.map((pipe) => (
                <div
                  key={pipe.id}
                  className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-xs ${
                    selectedPipeId === pipe.id
                      ? 'border-amber-400 bg-amber-500/10'
                      : 'border-slate-800 bg-slate-950'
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
                    <div className="font-medium text-white truncate">
                      {pipe.fromName} → {pipe.toName}
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono-tabular">
                      {pipe.id} · {pipe.lengthMeters} m
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeletePipe(pipe.id)}
                    aria-label={`Delete pipe ${pipe.id}`}
                    className="rounded p-1 text-slate-500 hover:bg-slate-800 hover:text-rose-400 transition-colors"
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
      <div className="relative flex-1 overflow-hidden">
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
        <div className="absolute top-3 right-3 z-20 flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900/95 p-1">
          <button
            type="button"
            onClick={() => onChangeViewMode('terrain')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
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
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              viewMode === 'topology'
                ? 'bg-sky-600 text-white'
                : 'text-slate-300 hover:text-white'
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
