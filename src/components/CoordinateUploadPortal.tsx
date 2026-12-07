import { useState, type FormEvent } from 'react';
import {
  Check,
  Compass,
  Copy,
  Crosshair,
  ExternalLink,
  MapPin,
  Navigation,
  Send,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import {
  COORDINATE_CATEGORY_LABELS,
  MASERU_BOUNDS,
  type CoordinateCategory,
  type CoordinateSubmission,
  type ReporterRole,
} from '../shared/maseruGis.ts';

interface CoordinateUploadPortalProps {
  initialLat?: number;
  initialLng?: number;
  onSubmitted: (submission: CoordinateSubmission, insideMaseruBounds: boolean) => void;
  onViewOnMap: (submission?: CoordinateSubmission) => void;
}

const FIELD_CATEGORIES: CoordinateCategory[] = [
  'valve',
  'junction',
  'tank',
  'water_source',
  'pipeline_node',
];

const CUSTOMER_CATEGORIES: CoordinateCategory[] = [
  'leak',
  'low_pressure',
  'blockage',
  'broken_cover',
  'pollution',
  'sewer_flooding',
];

const MASERU_PRESETS = [
  { label: 'Basotho Hat (Kingsway)', lat: -29.3145, lng: 27.4828 },
  { label: 'Moshoeshoe Rd Corridor', lat: -29.3215, lng: 27.4844 },
  { label: 'Pioneer Mall / CBD', lat: -29.3168, lng: 27.4848 },
  { label: 'Setsoto Stadium', lat: -29.3118, lng: 27.4988 },
  { label: 'Mejametalana Reservoirs', lat: -29.3025, lng: 27.5085 },
  { label: 'Maseru Bridge Border', lat: -29.2985, lng: 27.4545 },
];

export function CoordinateUploadPortal({
  initialLat,
  initialLng,
  onSubmitted,
  onViewOnMap,
}: CoordinateUploadPortalProps) {
  const [reporterRole, setReporterRole] = useState<ReporterRole>('field_personnel');
  const [category, setCategory] = useState<CoordinateCategory>('valve');
  const [reporterName, setReporterName] = useState('');
  const [latInput, setLatInput] = useState(
    initialLat !== undefined ? initialLat.toFixed(6) : '-29.314500',
  );
  const [lngInput, setLngInput] = useState(
    initialLng !== undefined ? initialLng.toFixed(6) : '27.482800',
  );
  const [accuracyInput, setAccuracyInput] = useState('4.5');
  const [streetOrLandmark, setStreetOrLandmark] = useState('Kingsway & Moshoeshoe Rd, Maseru');
  const [notes, setNotes] = useState('');
  const [consentChecked, setConsentChecked] = useState(true);

  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{
    submission: CoordinateSubmission;
    insideMaseruBounds: boolean;
  } | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const shareableUrl = `${window.location.origin}/submit`;

  const handleRoleChange = (role: ReporterRole) => {
    setReporterRole(role);
    setCategory(role === 'field_personnel' ? 'valve' : 'leak');
  };

  const handleCaptureGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus('Device GPS is not supported in this browser. Enter coordinates manually or choose a Maseru preset.');
      return;
    }
    setGpsLoading(true);
    setGpsStatus(null);
    setErrorMsg(null);

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsLoading(false);
        const { latitude, longitude, accuracy } = pos.coords;
        setLatInput(latitude.toFixed(6));
        setLngInput(longitude.toFixed(6));
        setAccuracyInput(accuracy ? accuracy.toFixed(1) : '5.0');

        const inMaseru =
          latitude >= MASERU_BOUNDS.minLat &&
          latitude <= MASERU_BOUNDS.maxLat &&
          longitude >= MASERU_BOUNDS.minLng &&
          longitude <= MASERU_BOUNDS.maxLng;

        setGpsStatus(
          inMaseru
            ? `GPS locked inside Maseru boundary (±${Math.round(accuracy)} m).`
            : `GPS locked (±${Math.round(accuracy)} m). Coordinates lie outside the Maseru 3D tile and will be logged verbatim in the backend.`,
        );
      },
      (err) => {
        setGpsLoading(false);
        setGpsStatus(`Location request declined or unavailable (${err.message}). You can enter coordinates manually or select a Maseru preset.`);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
    );
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareableUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      setCopiedLink(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!consentChecked) {
      setErrorMsg('Please confirm consent to transmit geographical coordinates to the backend.');
      return;
    }

    const lat = Number(latInput);
    const lng = Number(lngInput);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
      setErrorMsg('Enter a valid WGS84 Latitude between -90 and 90.');
      return;
    }
    if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
      setErrorMsg('Enter a valid WGS84 Longitude between -180 and 180.');
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch('/api/coordinates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reporterRole,
          reporterName: reporterName.trim() || (reporterRole === 'field_personnel' ? 'WASCO Field Officer' : 'Maseru Resident'),
          category,
          lat,
          lng,
          accuracyMeters: accuracyInput ? Number(accuracyInput) : null,
          streetOrLandmark: streetOrLandmark.trim() || 'Maseru Urban Area',
          notes: notes.trim(),
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        setErrorMsg(data?.error || 'Failed to upload coordinates to backend.');
        return;
      }

      setReceipt({
        submission: data.item,
        insideMaseruBounds: Boolean(data.insideMaseruBounds),
      });
      onSubmitted(data.item, Boolean(data.insideMaseruBounds));
    } catch {
      setErrorMsg('Network error reaching the Maseru backend server.');
    } finally {
      setSubmitting(false);
    }
  };

  const activeCategories =
    reporterRole === 'field_personnel' ? FIELD_CATEGORIES : CUSTOMER_CATEGORIES;

  return (
    <div className="min-h-full bg-slate-950 text-slate-100 px-4 py-8 md:px-8">
      <div className="mx-auto max-w-5xl space-y-6">
        {/* Top Shareable Cloud Upload Link Card */}
        <section className="rounded-xl border border-slate-800 bg-slate-900 p-5 md:p-6">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div className="space-y-1">
              <h1 className="text-xl md:text-2xl font-bold tracking-tight text-white">
                Field & Customer Coordinate Upload Portal
              </h1>
              <p className="text-sm text-slate-400">
                Share this cloud link with WASCO field teams or residents to capture WGS84
                coordinates and transmit them directly to the Maseru 3D backend.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onViewOnMap(receipt?.submission)}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-sm font-medium text-slate-100 hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
            >
              <Compass className="h-4 w-4 text-sky-400" />
              Open 3D Maseru Map
            </button>
          </div>

          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="flex-1 rounded-lg border border-slate-800 bg-slate-950 px-3.5 py-2.5 font-mono-tabular text-xs md:text-sm text-sky-300 truncate">
              {shareableUrl}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopyLink}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-sky-500 transition-colors whitespace-nowrap"
              >
                {copiedLink ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                {copiedLink ? 'Link Copied' : 'Copy Upload Link'}
              </button>
              <a
                href={shareableUrl}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2.5 text-sm font-medium text-slate-200 hover:bg-slate-700 transition-colors whitespace-nowrap"
              >
                <ExternalLink className="h-4 w-4" />
                Direct Link
              </a>
            </div>
          </div>
        </section>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
          {/* Left Form Column */}
          <form
            onSubmit={handleSubmit}
            className="lg:col-span-7 rounded-xl border border-slate-800 bg-slate-900 p-5 md:p-6 space-y-5"
          >
            {/* Role Toggle */}
            <div className="space-y-2">
              <label className="block text-sm font-medium text-slate-200">
                Submission Source
              </label>
              <div className="grid grid-cols-2 gap-2 p-1 rounded-lg bg-slate-950 border border-slate-800">
                <button
                  type="button"
                  onClick={() => handleRoleChange('field_personnel')}
                  className={`flex items-center justify-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                    reporterRole === 'field_personnel'
                      ? 'bg-sky-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <ShieldCheck className="h-4 w-4 shrink-0" />
                  WASCO Field App
                </button>
                <button
                  type="button"
                  onClick={() => handleRoleChange('customer')}
                  className={`flex items-center justify-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                    reporterRole === 'customer'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <UserCheck className="h-4 w-4 shrink-0" />
                  Customer Report
                </button>
              </div>
            </div>

            {/* GPS Capture + Coordinates */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-sm font-medium text-slate-200">
                  WGS84 Geographical Coordinates
                </label>
                <button
                  type="button"
                  onClick={handleCaptureGps}
                  disabled={gpsLoading}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 py-1.5 text-xs font-medium text-sky-300 hover:bg-sky-500/20 transition-colors whitespace-nowrap"
                >
                  <Crosshair className="h-3.5 w-3.5" />
                  {gpsLoading ? 'Acquiring GPS...' : 'Use Device GPS'}
                </button>
              </div>

              {gpsStatus && (
                <p className="rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-slate-300">
                  {gpsStatus}
                </p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="coord-lat" className="block text-xs text-slate-400 mb-1">
                    Latitude (°S)
                  </label>
                  <input
                    id="coord-lat"
                    type="number"
                    step="0.000001"
                    required
                    value={latInput}
                    onChange={(e) => setLatInput(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono-tabular text-sm text-white focus:border-sky-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="coord-lng" className="block text-xs text-slate-400 mb-1">
                    Longitude (°E)
                  </label>
                  <input
                    id="coord-lng"
                    type="number"
                    step="0.000001"
                    required
                    value={lngInput}
                    onChange={(e) => setLngInput(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono-tabular text-sm text-white focus:border-sky-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="coord-acc" className="block text-xs text-slate-400 mb-1">
                    Accuracy (m)
                  </label>
                  <input
                    id="coord-acc"
                    type="number"
                    step="0.1"
                    min="0"
                    value={accuracyInput}
                    onChange={(e) => setAccuracyInput(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono-tabular text-sm text-white focus:border-sky-500 focus:outline-none"
                  />
                </div>
              </div>

              {/* Quick Maseru Corridor Presets */}
              <div className="space-y-1.5">
                <span className="block text-xs text-slate-400">
                  Maseru Quick Coordinates
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {MASERU_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setLatInput(preset.lat.toFixed(6));
                        setLngInput(preset.lng.toFixed(6));
                        setStreetOrLandmark(preset.label);
                      }}
                      className="rounded-md border border-slate-800 bg-slate-950 px-2.5 py-1 text-xs text-slate-300 hover:border-slate-600 hover:text-white transition-colors"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Category Selector */}
            <div className="space-y-2">
              <label className="block text-sm font-medium text-slate-200">
                {reporterRole === 'field_personnel'
                  ? 'Infrastructure Asset Type'
                  : 'Service or Issue Type'}
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {activeCategories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors ${
                      category === cat
                        ? 'border-sky-500 bg-sky-500/15 text-sky-200'
                        : 'border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    {COORDINATE_CATEGORY_LABELS[cat]}
                  </button>
                ))}
              </div>
            </div>

            {/* Street / Name / Notes */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="street-ref" className="block text-xs text-slate-400 mb-1">
                  Street or Nearby Landmark
                </label>
                <input
                  id="street-ref"
                  type="text"
                  maxLength={120}
                  value={streetOrLandmark}
                  onChange={(e) => setStreetOrLandmark(e.target.value)}
                  placeholder="e.g. Moshoeshoe Road, Maseru"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-sky-500 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="reporter-name" className="block text-xs text-slate-400 mb-1">
                  {reporterRole === 'field_personnel' ? 'Personnel Name / ID' : 'Your Name'}
                </label>
                <input
                  id="reporter-name"
                  type="text"
                  maxLength={80}
                  value={reporterName}
                  onChange={(e) => setReporterName(e.target.value)}
                  placeholder={
                    reporterRole === 'field_personnel' ? 'e.g. K. Masilo (WASCO)' : 'e.g. M. Letsoela'
                  }
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-sky-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="coord-notes" className="block text-xs text-slate-400 mb-1">
                Technical Notes or Condition Details
              </label>
              <textarea
                id="coord-notes"
                rows={3}
                maxLength={400}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Pipe diameter, valve state, pressure reading, or surface leak details..."
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-sky-500 focus:outline-none"
              />
            </div>

            <label className="flex items-start gap-2.5 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={consentChecked}
                onChange={(e) => setConsentChecked(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-700 bg-slate-950 text-sky-500"
              />
              <span>
                I consent to transmitting these geographical coordinates and inspection metadata to
                the central Maseru 3D backend for infrastructure mapping and review.
              </span>
            </label>

            {errorMsg && (
              <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
                {errorMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-sky-600 px-5 py-3 text-sm font-semibold text-white hover:bg-sky-500 disabled:opacity-60 transition-colors"
            >
              <Send className="h-4 w-4" />
              {submitting ? 'Transmitting to Backend...' : 'Upload Coordinates to Backend'}
            </button>
          </form>

          {/* Right Column: Live Transmission Receipt & Guidance */}
          <div className="lg:col-span-5 space-y-5">
            {receipt ? (
              <div className="rounded-xl border border-emerald-500/40 bg-slate-900 p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-emerald-400">
                    Backend Record Persisted
                  </span>
                  <span className="font-mono-tabular text-xs font-semibold text-white">
                    {receipt.submission.id}
                  </span>
                </div>

                <h2 className="text-lg font-semibold text-white">
                  {COORDINATE_CATEGORY_LABELS[receipt.submission.category]}
                </h2>

                <dl className="grid grid-cols-2 gap-3 text-xs border-t border-slate-800 pt-3">
                  <div>
                    <dt className="text-slate-400">Latitude / Longitude</dt>
                    <dd className="mt-0.5 font-mono-tabular text-slate-100">
                      {receipt.submission.lat.toFixed(5)}, {receipt.submission.lng.toFixed(5)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-400">Terrain Elevation</dt>
                    <dd className="mt-0.5 font-mono-tabular text-slate-100">
                      {receipt.submission.elevationMeters} m ASL
                    </dd>
                  </div>
                  <div className="col-span-2">
                    <dt className="text-slate-400">Reconstructed Network Link</dt>
                    <dd className="mt-0.5 text-sky-300 font-medium">
                      {receipt.submission.connectedMainName} ({receipt.submission.distanceToMainMeters} m lateral)
                    </dd>
                  </div>
                </dl>

                {!receipt.insideMaseruBounds && (
                  <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                    Exact GPS coordinates were stored on the backend. Because they are outside the
                    Maseru 3D tile extent, the 3D marker is clamped to the nearest Maseru boundary.
                  </p>
                )}

                <button
                  type="button"
                  onClick={() => onViewOnMap(receipt.submission)}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 transition-colors"
                >
                  <Navigation className="h-4 w-4" />
                  Fly to Pin on 3D Maseru Map
                </button>
              </div>
            ) : (
              <div className="rounded-xl border border-slate-800 bg-slate-900 p-5 space-y-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <MapPin className="h-4 w-4 text-sky-400" />
                  How Coordinate Reconstruction Works
                </div>
                <ol className="space-y-2.5 text-xs text-slate-300 leading-relaxed">
                  <li>
                    1. Capture device GPS or specify WGS84 coordinates inside Maseru (-29.355° to
                    -29.275° S, 27.445° to 27.535° E).
                  </li>
                  <li>
                    2. The Express backend validates the record, assigns a unique{' '}
                    <span className="font-mono-tabular text-sky-300">WSC-XXXX</span> identifier, and
                    calculates Maseru ground elevation (m ASL).
                  </li>
                  <li>
                    3. The topology engine links the coordinate to the nearest WASCO trunk pipeline
                    and plots it directly onto the 3D topographical terrain.
                  </li>
                </ol>
              </div>
            )}

            <div className="rounded-xl border border-slate-800 bg-slate-900 p-5 space-y-2">
              <h3 className="text-sm font-semibold text-white">Maseru Extent Reference</h3>
              <div className="grid grid-cols-2 gap-2 text-xs font-mono-tabular text-slate-300 pt-1">
                <div>
                  <span className="text-slate-500 block">North Edge</span>
                  {MASERU_BOUNDS.maxLat.toFixed(4)}°
                </div>
                <div>
                  <span className="text-slate-500 block">South Edge</span>
                  {MASERU_BOUNDS.minLat.toFixed(4)}°
                </div>
                <div>
                  <span className="text-slate-500 block">West (Mohokare)</span>
                  {MASERU_BOUNDS.minLng.toFixed(4)}°
                </div>
                <div>
                  <span className="text-slate-500 block">East (Berea Rim)</span>
                  {MASERU_BOUNDS.maxLng.toFixed(4)}°
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
