import { ArrowRight, HardHat, Lock, User } from 'lucide-react';

export type AppRole = 'customer' | 'worker' | 'admin';

interface RoleSelectorProps {
  onSelectRole: (role: AppRole) => void;
}

export function RoleSelector({ onSelectRole }: RoleSelectorProps) {
  return (
    <div className="flex min-h-full items-center justify-center bg-slate-950 px-4 py-12">
      <div className="w-full max-w-4xl space-y-8">
        <div className="text-center space-y-2">
          <h1 className="text-2xl md:text-4xl font-bold tracking-tight text-white">
            WASCO 3D Water Infrastructure System
          </h1>
          <p className="mx-auto max-w-xl text-sm md:text-base text-slate-400">
            Select your access role to register a customer water pump, map field infrastructure on
            the 3D Maseru terrain, or inspect the network topology.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <button
            type="button"
            onClick={() => onSelectRole('customer')}
            className="group flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-900 p-6 text-left hover:border-emerald-500/60 hover:bg-slate-900/90 transition-colors"
          >
            <div className="space-y-3">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
                <User className="h-5 w-5" />
              </div>
              <h2 className="text-lg font-semibold text-white">Customer</h2>
              <p className="text-sm text-slate-400 leading-relaxed">
                Enter your name and share your device location to register your water pump.
              </p>
            </div>
            <div className="mt-6 inline-flex items-center gap-1.5 text-sm font-medium text-emerald-400 group-hover:translate-x-0.5 transition-transform">
              Open Customer Form
              <ArrowRight className="h-4 w-4" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => onSelectRole('worker')}
            className="group flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-900 p-6 text-left hover:border-sky-500/60 hover:bg-slate-900/90 transition-colors"
          >
            <div className="space-y-3">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-sky-500/15 text-sky-400">
                <HardHat className="h-5 w-5" />
              </div>
              <h2 className="text-lg font-semibold text-white">WASCO Worker</h2>
              <p className="text-sm text-slate-400 leading-relaxed">
                Register taps, pipes, joints, and water sources using the 3D Maseru terrain atlas.
              </p>
            </div>
            <div className="mt-6 inline-flex items-center gap-1.5 text-sm font-medium text-sky-400 group-hover:translate-x-0.5 transition-transform">
              Open Field Atlas
              <ArrowRight className="h-4 w-4" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => onSelectRole('admin')}
            className="group flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-900 p-6 text-left hover:border-amber-500/60 hover:bg-slate-900/90 transition-colors"
          >
            <div className="space-y-3">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-amber-500/15 text-amber-400">
                <Lock className="h-5 w-5" />
              </div>
              <h2 className="text-lg font-semibold text-white">Admin</h2>
              <p className="text-sm text-slate-400 leading-relaxed">
                Sign in to view the complete 3D water network on terrain or in topology mode.
              </p>
            </div>
            <div className="mt-6 inline-flex items-center gap-1.5 text-sm font-medium text-amber-400 group-hover:translate-x-0.5 transition-transform">
              Admin Sign In
              <ArrowRight className="h-4 w-4" />
            </div>
          </button>
        </div>
      </div>
    </div>
  );
}
