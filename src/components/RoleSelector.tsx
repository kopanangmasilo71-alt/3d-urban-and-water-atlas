import { ArrowRight, HardHat, Lock, User } from 'lucide-react';

export type AppRole = 'customer' | 'worker' | 'admin';

interface RoleSelectorProps {
  onSelectRole: (role: AppRole) => void;
}

export function RoleSelector({ onSelectRole }: RoleSelectorProps) {
  return (
    <div className="flex min-h-full items-center justify-center bg-slate-100 px-4 py-10 sm:py-12">
      <div className="w-full max-w-4xl space-y-8">
        <div className="text-center space-y-2.5">
          <h1 className="text-2xl md:text-4xl font-bold tracking-tight text-slate-950 text-balance">
            WASCO 3D Water Infrastructure System
          </h1>
          <p className="mx-auto max-w-xl text-sm md:text-base text-slate-700 leading-relaxed">
            Select your access role to register a customer water pump, map field infrastructure on
            the 3D Maseru terrain, or inspect the network topology.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <button
            type="button"
            onClick={() => onSelectRole('customer')}
            className="group flex flex-col justify-between rounded-xl border border-slate-300 bg-white p-6 text-left shadow-sm hover:border-[#006E36] hover:bg-emerald-50/30 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#006E36]"
          >
            <div className="space-y-3">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-[#006E36]/12 text-[#006E36]">
                <User className="h-5 w-5" />
              </div>
              <h2 className="text-lg font-bold text-slate-950">Customer</h2>
              <p className="text-sm text-slate-700 leading-relaxed">
                Enter your name and share your device location to register your water pump
                (English &amp; Sesotho).
              </p>
            </div>
            <div className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-[#006E36] group-hover:translate-x-0.5 transition-transform">
              Open Customer Form
              <ArrowRight className="h-4 w-4" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => onSelectRole('worker')}
            className="group flex flex-col justify-between rounded-xl border border-slate-300 bg-white p-6 text-left shadow-sm hover:border-[#0038A8] hover:bg-blue-50/30 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0038A8]"
          >
            <div className="space-y-3">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-[#0038A8]/12 text-[#0038A8]">
                <HardHat className="h-5 w-5" />
              </div>
              <h2 className="text-lg font-bold text-slate-950">WASCO Worker</h2>
              <p className="text-sm text-slate-700 leading-relaxed">
                Register taps, pipes, joints, and water sources using the 3D Maseru terrain atlas.
              </p>
            </div>
            <div className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-[#0038A8] group-hover:translate-x-0.5 transition-transform">
              Open Field Atlas
              <ArrowRight className="h-4 w-4" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => onSelectRole('admin')}
            className="group flex flex-col justify-between rounded-xl border border-slate-300 bg-white p-6 text-left shadow-sm hover:border-slate-900 hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
          >
            <div className="space-y-3">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-slate-900/10 text-slate-950">
                <Lock className="h-5 w-5" />
              </div>
              <h2 className="text-lg font-bold text-slate-950">Admin</h2>
              <p className="text-sm text-slate-700 leading-relaxed">
                Sign in to view the complete 3D water network on terrain or in topology mode.
              </p>
            </div>
            <div className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-slate-950 group-hover:translate-x-0.5 transition-transform">
              Admin Sign In
              <ArrowRight className="h-4 w-4" />
            </div>
          </button>
        </div>
      </div>
    </div>
  );
}
