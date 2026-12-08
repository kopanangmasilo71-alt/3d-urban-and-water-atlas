import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Crosshair, Info, Send } from 'lucide-react';

export function CustomerPortal() {
  const [name, setName] = useState('');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [locLoading, setLocLoading] = useState(false);
  const [locError, setLocError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    alreadyRegistered: boolean;
    message: string;
    recordId: string;
  } | null>(null);

  const retrieveLocation = () => {
    if (!navigator.geolocation) {
      setLocError('Location service is unavailable in this browser. Enter coordinates below.');
      return;
    }
    setLocLoading(true);
    setLocError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocLoading(false);
        setLat(pos.coords.latitude.toFixed(6));
        setLng(pos.coords.longitude.toFixed(6));
        setAccuracy(pos.coords.accuracy ? Math.round(pos.coords.accuracy * 10) / 10 : null);
      },
      (err) => {
        setLocLoading(false);
        setLocError(`Could not retrieve device location (${err.message}).`);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
    );
  };

  useEffect(() => {
    retrieveLocation();
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    setResult(null);

    if (!name.trim()) {
      setSubmitError('Please enter your full name.');
      return;
    }

    const parsedLat = Number(lat);
    const parsedLng = Number(lng);
    if (!lat || !lng || !Number.isFinite(parsedLat) || !Number.isFinite(parsedLng)) {
      setSubmitError('Device location coordinates are required before sending.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/customer/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          lat: parsedLat,
          lng: parsedLng,
          accuracyMeters: accuracy,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSubmitError(data?.error || 'Unable to register water pump.');
        return;
      }
      setResult({
        alreadyRegistered: Boolean(data.alreadyRegistered),
        message: data.message,
        recordId: data.recordId,
      });
    } catch {
      setSubmitError('Network error connecting to the server.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-full items-center justify-center bg-slate-950 px-4 py-10">
      <div className="w-full max-w-md rounded-xl border border-slate-800 bg-slate-900 p-6 space-y-5">
        <div className="space-y-1">
          <h1 className="text-xl font-bold text-white">Customer Water Pump Registration</h1>
          <p className="text-sm text-slate-400">
            Enter your name and allow location access to register your water pump.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="customer-name" className="block text-xs font-medium text-slate-300 mb-1.5">
              Your Full Name
            </label>
            <input
              id="customer-name"
              type="text"
              required
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Enter your name"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-300">Device Location</span>
              <button
                type="button"
                onClick={retrieveLocation}
                disabled={locLoading}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-700 transition-colors"
              >
                <Crosshair className="h-3.5 w-3.5 text-emerald-400" />
                {locLoading ? 'Retrieving...' : 'Get Location'}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="cust-lat" className="block text-[11px] text-slate-400 mb-1">
                  Latitude
                </label>
                <input
                  id="cust-lat"
                  type="number"
                  step="0.000001"
                  required
                  value={lat}
                  onChange={(e) => setLat(e.target.value)}
                  placeholder="-29.315000"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono-tabular text-xs text-white focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="cust-lng" className="block text-[11px] text-slate-400 mb-1">
                  Longitude
                </label>
                <input
                  id="cust-lng"
                  type="number"
                  step="0.000001"
                  required
                  value={lng}
                  onChange={(e) => setLng(e.target.value)}
                  placeholder="27.490000"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono-tabular text-xs text-white focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>

            {accuracy !== null && (
              <p className="text-[11px] font-mono-tabular text-slate-400">
                GPS accuracy: ±{accuracy} m
              </p>
            )}
            {locError && <p className="text-xs text-amber-300">{locError}</p>}
          </div>

          {submitError && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              {submitError}
            </div>
          )}

          {result && (
            <div
              className={`rounded-lg border px-3.5 py-3 text-sm flex items-start gap-2.5 ${
                result.alreadyRegistered
                  ? 'border-amber-500/40 bg-amber-500/10 text-amber-200'
                  : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
              }`}
            >
              {result.alreadyRegistered ? (
                <Info className="h-4 w-4 shrink-0 mt-0.5" />
              ) : (
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
              )}
              <div className="space-y-0.5">
                <div className="font-medium">{result.message}</div>
                <div className="text-xs font-mono-tabular opacity-85">
                  Reference: {result.recordId}
                </div>
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-60 transition-colors"
          >
            <Send className="h-4 w-4" />
            {submitting ? 'Sending...' : 'Send'}
          </button>
        </form>
      </div>
    </div>
  );
}
