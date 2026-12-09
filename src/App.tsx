import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, LogOut } from 'lucide-react';
import { AdminWorkspace } from './components/AdminWorkspace.tsx';
import { CustomerPortal } from './components/CustomerPortal.tsx';
import { RoleSelector, type AppRole } from './components/RoleSelector.tsx';
import { WorkerWorkspace } from './components/WorkerWorkspace.tsx';
import type { NetworkNode, NetworkPipe } from './shared/maseruGis.ts';
import type { AtlasViewMode } from './three/waterNetwork.ts';

function getInitialRole(): AppRole | null {
  const path = window.location.pathname.toLowerCase();
  const params = new URLSearchParams(window.location.search);
  const roleParam = params.get('role')?.toLowerCase();

  if (path === '/customer' || path === '/submit' || roleParam === 'customer') return 'customer';
  if (path === '/worker' || path === '/field' || roleParam === 'worker') return 'worker';
  if (path === '/admin' || roleParam === 'admin') return 'admin';
  return null;
}

export default function App() {
  const [role, setRole] = useState<AppRole | null>(getInitialRole);
  const [nodes, setNodes] = useState<NetworkNode[]>([]);
  const [pipes, setPipes] = useState<NetworkPipe[]>([]);
  const [viewMode, setViewMode] = useState<AtlasViewMode>('terrain');
  const [copiedLink, setCopiedLink] = useState(false);

  const loadNetwork = useCallback(async () => {
    if (role !== 'worker' && role !== 'admin') return;
    try {
      const res = await fetch('/api/network');
      if (!res.ok) return;
      const data = await res.json();
      setNodes(Array.isArray(data.nodes) ? data.nodes : []);
      setPipes(Array.isArray(data.pipes) ? data.pipes : []);
    } catch {
      // Ignore transient poll errors
    }
  }, [role]);

  useEffect(() => {
    loadNetwork();
    if (role === 'worker' || role === 'admin') {
      const timer = window.setInterval(loadNetwork, 10000);
      return () => window.clearInterval(timer);
    }
    return undefined;
  }, [loadNetwork, role]);

  useEffect(() => {
    const onPopState = () => setRole(getInitialRole());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const selectRole = (nextRole: AppRole | null) => {
    setRole(nextRole);
    const targetPath = nextRole ? `/${nextRole}` : '/';
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
  };

  const handleCopyCustomerLink = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/customer`);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      setCopiedLink(false);
    }
  };

  return (
    <div className="flex h-dvh w-screen flex-col overflow-hidden bg-slate-100 text-slate-950">
      {/* Clean 3-Zone Top Bar (Lesotho Blue + White + Green Flag Band) */}
      <header className="z-40 flex h-14 shrink-0 items-center justify-between gap-4 md:gap-8 bg-[#002B7F] px-3 sm:px-4 md:px-6 text-white">
        <button
          type="button"
          onClick={() => selectRole(null)}
          className="min-h-[40px] inline-flex items-center text-sm sm:text-base md:text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 rounded"
        >
          WASCO 3D Network
        </button>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-blue-100">
          <button
            type="button"
            onClick={() => selectRole('customer')}
            className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${
              role === 'customer' ? 'text-white font-semibold underline underline-offset-4' : ''
            }`}
          >
            Customer
          </button>
          <button
            type="button"
            onClick={() => selectRole('worker')}
            className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${
              role === 'worker' ? 'text-white font-semibold underline underline-offset-4' : ''
            }`}
          >
            Worker
          </button>
          <button
            type="button"
            onClick={() => selectRole('admin')}
            className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${
              role === 'admin' ? 'text-white font-semibold underline underline-offset-4' : ''
            }`}
          >
            Admin
          </button>
          <button
            type="button"
            onClick={handleCopyCustomerLink}
            className="inline-flex items-center gap-1.5 hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            {copiedLink ? (
              <Check className="h-3.5 w-3.5 text-emerald-300" />
            ) : (
              <Copy className="h-3.5 w-3.5 text-blue-200" />
            )}
            {copiedLink ? 'Customer Link Copied' : 'Copy Customer Link'}
          </button>
        </nav>

        <div className="flex items-center shrink-0">
          {role ? (
            <button
              type="button"
              onClick={() => selectRole(null)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/30 bg-white/15 px-3 py-1.5 text-xs md:text-sm font-semibold text-white hover:bg-white/25 active:bg-white/25 transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="h-3.5 w-3.5" />
              Switch Role
            </button>
          ) : (
            <button
              type="button"
              onClick={handleCopyCustomerLink}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-white px-3.5 py-2 text-xs md:text-sm font-semibold text-[#002B7F] hover:bg-blue-50 active:bg-blue-100 transition-colors whitespace-nowrap shrink-0"
            >
              {copiedLink ? <Check className="h-3.5 w-3.5 text-[#006E36]" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedLink ? 'Link Copied' : 'Share Link'}
            </button>
          )}
        </div>
      </header>
      <div aria-hidden="true" className="shrink-0">
        <div className="h-[3px] w-full bg-white" />
        <div className="h-[4px] w-full bg-[#006E36]" />
      </div>

      <main
        className={`flex-1 min-h-0 ${
          role === 'worker' || role === 'admin' ? 'overflow-hidden' : 'overflow-y-auto'
        }`}
      >
        {role === null && <RoleSelector onSelectRole={selectRole} />}
        {role === 'customer' && <CustomerPortal />}
        {role === 'worker' && (
          <WorkerWorkspace
            nodes={nodes}
            pipes={pipes}
            viewMode={viewMode}
            onChangeViewMode={setViewMode}
            onNetworkChanged={loadNetwork}
          />
        )}
        {role === 'admin' && (
          <AdminWorkspace
            nodes={nodes}
            pipes={pipes}
            viewMode={viewMode}
            onChangeViewMode={setViewMode}
            onNetworkChanged={loadNetwork}
          />
        )}
      </main>
    </div>
  );
}
