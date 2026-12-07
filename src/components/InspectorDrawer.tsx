import { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  MapPin,
  Navigation,
  Trash2,
  X,
} from 'lucide-react';
import {
  COORDINATE_CATEGORY_LABELS,
  MASERU_LANDMARKS,
  type CoordinateSubmission,
  type MaseruLandmark,
} from '../shared/maseruGis.ts';

export type DrawerViewMode =
  | { type: 'closed' }
  | { type: 'landmark'; landmark: MaseruLandmark }
  | { type: 'pin'; submission: CoordinateSubmission }
  | { type: 'landmarks_list' }
  | { type: 'submissions_list' };

interface InspectorDrawerProps {
  mode: DrawerViewMode;
  submissions: CoordinateSubmission[];
  onClose: () => void;
  onSelectLandmark: (landmark: MaseruLandmark) => void;
  onSelectPin: (submission: CoordinateSubmission) => void;
  onToggleVerify: (id: string, nextVerified: boolean) => Promise<void>;
  onDeleteSubmission: (id: string) => Promise<void>;
  onOpenUploadWithCoords: (lat: number, lng: number) => void;
}

export function InspectorDrawer({
  mode,
  submissions,
  onClose,
  onSelectLandmark,
  onSelectPin,
  onToggleVerify,
  onDeleteSubmission,
  onOpenUploadWithCoords,
}: InspectorDrawerProps) {
  const [filterStatus, setFilterStatus] = useState<'all' | 'verified' | 'pending'>('all');
  const [copiedUrl, setCopiedUrl] = useState(false);

  if (mode.type === 'closed') return null;

  const shareUrl = `${window.location.origin}/submit`;

  const copyShareUrl = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      setCopiedUrl(false);
    }
  };

  const filteredSubmissions = submissions.filter((s) => {
    if (filterStatus === 'verified') return s.verified;
    if (filterStatus === 'pending') return !s.verified;
    return true;
  });

  return (
    <aside className="fixed top-16 right-4 z-30 w-[min(390px,calc(100vw-2rem))] max-h-[calc(100vh-11rem)] flex flex-col rounded-xl border border-slate-700 bg-slate-900 shadow-2xl overflow-hidden">
      <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
        <h2 className="text-sm font-semibold text-white truncate">
          {mode.type === 'landmark' && mode.landmark.name}
          {mode.type === 'pin' && `${mode.submission.id} · ${COORDINATE_CATEGORY_LABELS[mode.submission.category]}`}
          {mode.type === 'landmarks_list' && 'Maseru City Landmarks'}
          {mode.type === 'submissions_list' && `Backend Coordinates (${submissions.length})`}
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close panel"
          className="rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-white transition-colors"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4 text-sm">
        {mode.type === 'landmark' && (
          <>
            <div className="text-xs text-slate-400">
              <span>{mode.landmark.district}</span>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span className="font-mono-tabular text-slate-300">
                {mode.landmark.elevationMeters} m ASL
              </span>
            </div>

            <p className="text-sm text-slate-200 leading-relaxed">{mode.landmark.summary}</p>

            <dl className="space-y-3 border-t border-slate-800 pt-3 text-xs">
              <div>
                <dt className="text-slate-400">WGS84 Coordinates</dt>
                <dd className="mt-0.5 font-mono-tabular text-sky-300">
                  {mode.landmark.lat.toFixed(5)}°, {mode.landmark.lng.toFixed(5)}°
                </dd>
              </div>
              <div>
                <dt className="text-slate-400">Urban Planning Role</dt>
                <dd className="mt-0.5 text-slate-200">{mode.landmark.planningRole}</dd>
              </div>
              <div>
                <dt className="text-slate-400">Water Distribution Zone</dt>
                <dd className="mt-0.5 text-emerald-300">{mode.landmark.waterZone}</dd>
              </div>
            </dl>

            <button
              type="button"
              onClick={() => onOpenUploadWithCoords(mode.landmark.lat, mode.landmark.lng)}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-500 transition-colors"
            >
              <MapPin className="h-3.5 w-3.5" />
              Log Field Coordinate at Landmark
            </button>
          </>
        )}

        {mode.type === 'pin' && (
          <>
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>
                {mode.submission.reporterRole === 'field_personnel'
                  ? 'WASCO Field Personnel'
                  : 'Customer Report'}
              </span>
              <span
                className={
                  mode.submission.verified ? 'font-medium text-emerald-400' : 'font-medium text-amber-400'
                }
              >
                {mode.submission.verified ? 'Field Verified' : 'Pending Review'}
              </span>
            </div>

            <div className="space-y-1">
              <div className="text-sm font-medium text-white">
                {mode.submission.streetOrLandmark}
              </div>
              <div className="text-xs text-slate-400">
                Submitted by {mode.submission.reporterName} ·{' '}
                {new Date(mode.submission.createdAt).toLocaleString()}
              </div>
            </div>

            {mode.submission.notes && (
              <p className="rounded-lg border border-slate-800 bg-slate-950 p-3 text-xs text-slate-200 leading-relaxed">
                {mode.submission.notes}
              </p>
            )}

            <dl className="grid grid-cols-2 gap-3 border-t border-slate-800 pt-3 text-xs">
              <div>
                <dt className="text-slate-400">Coordinates</dt>
                <dd className="mt-0.5 font-mono-tabular text-sky-300">
                  {mode.submission.lat.toFixed(5)}, {mode.submission.lng.toFixed(5)}
                </dd>
              </div>
              <div>
                <dt className="text-slate-400">Elevation / Accuracy</dt>
                <dd className="mt-0.5 font-mono-tabular text-slate-200">
                  {mode.submission.elevationMeters} m ASL
                  {mode.submission.accuracyMeters !== null
                    ? ` · ±${mode.submission.accuracyMeters} m`
                    : ''}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-slate-400">Topology Connection</dt>
                <dd className="mt-0.5 text-emerald-300">
                  {mode.submission.connectedMainName} ({mode.submission.distanceToMainMeters} m)
                </dd>
              </div>
            </dl>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => onToggleVerify(mode.submission.id, !mode.submission.verified)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25 transition-colors"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {mode.submission.verified ? 'Mark Pending' : 'Verify Record'}
              </button>
              <button
                type="button"
                onClick={() => onDeleteSubmission(mode.submission.id)}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-300 hover:bg-rose-500/20 transition-colors"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Remove
              </button>
            </div>
          </>
        )}

        {mode.type === 'landmarks_list' && (
          <div className="divide-y divide-slate-800">
            {MASERU_LANDMARKS.map((lm) => (
              <button
                key={lm.id}
                type="button"
                onClick={() => onSelectLandmark(lm)}
                className="w-full py-3 text-left hover:bg-slate-800/50 px-2 rounded-lg transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-white text-sm">{lm.name}</span>
                  <span className="font-mono-tabular text-xs text-sky-300 shrink-0">
                    {lm.elevationMeters} m
                  </span>
                </div>
                <div className="mt-0.5 text-xs text-slate-400">
                  {lm.district} · {lm.waterZone}
                </div>
              </button>
            ))}
          </div>
        )}

        {mode.type === 'submissions_list' && (
          <>
            <div className="rounded-lg border border-slate-800 bg-slate-950 p-3 space-y-2">
              <div className="text-xs font-medium text-slate-300">Shareable Upload Link</div>
              <div className="flex items-center gap-2">
                <span className="flex-1 truncate font-mono-tabular text-xs text-sky-300">
                  {shareUrl}
                </span>
                <button
                  type="button"
                  onClick={copyShareUrl}
                  className="inline-flex items-center gap-1 rounded bg-slate-800 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-700 transition-colors shrink-0"
                >
                  {copiedUrl ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                  {copiedUrl ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>

            <div className="flex items-center gap-1 rounded-lg bg-slate-950 p-1 border border-slate-800">
              {(['all', 'verified', 'pending'] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setFilterStatus(status)}
                  className={`flex-1 rounded px-2 py-1 text-xs font-medium capitalize transition-colors ${
                    filterStatus === status
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {status}
                </button>
              ))}
            </div>

            {filteredSubmissions.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400">
                No coordinate records match this filter.
              </p>
            ) : (
              <div className="divide-y divide-slate-800">
                {filteredSubmissions.map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => onSelectPin(sub)}
                    className="w-full py-2.5 px-2 text-left hover:bg-slate-800/50 rounded-lg transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-white truncate">
                        {COORDINATE_CATEGORY_LABELS[sub.category]}
                      </span>
                      <span className="font-mono-tabular text-[11px] text-slate-400 shrink-0">
                        {sub.id}
                      </span>
                    </div>
                    <div className="mt-0.5 text-xs text-slate-300 truncate">
                      {sub.streetOrLandmark}
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
                      <span className="font-mono-tabular">
                        {sub.lat.toFixed(4)}, {sub.lng.toFixed(4)} · {sub.elevationMeters}m
                      </span>
                      <span className="inline-flex items-center gap-1 text-sky-400">
                        <Navigation className="h-3 w-3" />
                        Fly
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </aside>
  );
}
