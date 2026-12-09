import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Crosshair, Info, Languages, Send } from 'lucide-react';

type CustomerLang = 'en' | 'st';

const LANG_STORAGE_KEY = 'wasco_customer_lang';

const COPY: Record<
  CustomerLang,
  {
    title: string;
    subtitle: string;
    fullNameLabel: string;
    fullNamePlaceholder: string;
    deviceLocation: string;
    getLocation: string;
    retrieving: string;
    latitude: string;
    longitude: string;
    gpsAccuracy: (meters: number) => string;
    locUnavailable: string;
    locFailed: (detail: string) => string;
    errEnterName: string;
    errCoordsRequired: string;
    errUnableRegister: string;
    errNetwork: string;
    errValidLat: string;
    errValidLng: string;
    msgAlreadyRegistered: string;
    msgRegisteredSuccess: string;
    referenceLabel: string;
    send: string;
    sending: string;
  }
> = {
  en: {
    title: 'Customer Water Pump Registration',
    subtitle: 'Enter your name and allow location access to register your water pump.',
    fullNameLabel: 'Your Full Name',
    fullNamePlaceholder: 'Enter your name',
    deviceLocation: 'Device Location',
    getLocation: 'Get Location',
    retrieving: 'Retrieving...',
    latitude: 'Latitude',
    longitude: 'Longitude',
    gpsAccuracy: (meters) => `GPS accuracy: ±${meters} m`,
    locUnavailable: 'Location service is unavailable in this browser. Enter coordinates below.',
    locFailed: (detail) => `Could not retrieve device location (${detail}).`,
    errEnterName: 'Please enter your full name.',
    errCoordsRequired: 'Device location coordinates are required before sending.',
    errUnableRegister: 'Unable to register water pump.',
    errNetwork: 'Network error connecting to the server.',
    errValidLat: 'Valid latitude is required.',
    errValidLng: 'Valid longitude is required.',
    msgAlreadyRegistered: 'This water pump is already registered.',
    msgRegisteredSuccess: 'Water pump registered successfully.',
    referenceLabel: 'Reference',
    send: 'Send',
    sending: 'Sending...',
  },
  st: {
    title: 'Ngoliso ea Pompo ea Metsi ea Moreki',
    subtitle: "Kenya lebitso la hao 'me u lumelle tšebeliso ea sebaka ho ngolisa pompo ea hao ea metsi.",
    fullNameLabel: 'Lebitso la Hao le Felletseng',
    fullNamePlaceholder: 'Kenya lebitso la hao',
    deviceLocation: 'Sebaka sa Sesebelisoa',
    getLocation: 'Fumana Sebaka',
    retrieving: 'E ntse e batla...',
    latitude: 'Latitude',
    longitude: 'Longitude',
    gpsAccuracy: (meters) => `Nepahalo ea GPS: ±${meters} m`,
    locUnavailable: 'Tšebeletso ea sebaka ha e fumanehe ho browser ena. Kenya linomoro tsa sebaka ka tlase.',
    locFailed: (detail) => `Ha ho a khonahala ho fumana sebaka sa sesebelisoa (${detail}).`,
    errEnterName: 'Ka kopo kenya lebitso la hao le felletseng.',
    errCoordsRequired: 'Linomoro tsa sebaka sa sesebelisoa lia hlokahala pele u romela.',
    errUnableRegister: 'Ha ho a khonahala ho ngolisa pompo ea metsi.',
    errNetwork: 'Phoso ea marang-rang ha ho hokeloa le seva.',
    errValidLat: 'Ho hlokahala latitude e nepahetseng.',
    errValidLng: 'Ho hlokahala longitude e nepahetseng.',
    msgAlreadyRegistered: 'Pompo ena ea metsi e se e ngolisitsoe.',
    msgRegisteredSuccess: 'Pompo ea metsi e ngolisitsoe ka katleho.',
    referenceLabel: 'Nomoro ea Ngoliso',
    send: 'Romela',
    sending: 'E ntse e romela...',
  },
};

type LocErrorState =
  | { kind: 'unavailable' }
  | { kind: 'failed'; detail: string }
  | null;

type SubmitErrorState =
  | { kind: 'name' }
  | { kind: 'coords' }
  | { kind: 'network' }
  | { kind: 'server'; message: string }
  | null;

function getInitialLang(): CustomerLang {
  const params = new URLSearchParams(window.location.search);
  const queryLang = params.get('lang')?.toLowerCase();
  if (queryLang === 'st' || queryLang === 'sesotho') return 'st';
  if (queryLang === 'en' || queryLang === 'english') return 'en';
  try {
    const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
    if (saved === 'st' || saved === 'en') return saved;
  } catch {
    // Ignore storage errors
  }
  return 'en';
}

export function CustomerPortal() {
  const [lang, setLang] = useState<CustomerLang>(getInitialLang);
  const [name, setName] = useState('');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [locLoading, setLocLoading] = useState(false);
  const [locError, setLocError] = useState<LocErrorState>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<SubmitErrorState>(null);
  const [result, setResult] = useState<{
    alreadyRegistered: boolean;
    message: string;
    recordId: string;
  } | null>(null);

  const t = COPY[lang];

  const handleSelectLang = (nextLang: CustomerLang) => {
    setLang(nextLang);
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, nextLang);
    } catch {
      // Ignore storage errors
    }
  };

  const retrieveLocation = () => {
    if (!navigator.geolocation) {
      setLocError({ kind: 'unavailable' });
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
        setLocError({ kind: 'failed', detail: err.message });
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
      setSubmitError({ kind: 'name' });
      return;
    }

    const parsedLat = Number(lat);
    const parsedLng = Number(lng);
    if (!lat || !lng || !Number.isFinite(parsedLat) || !Number.isFinite(parsedLng)) {
      setSubmitError({ kind: 'coords' });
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
        setSubmitError({
          kind: 'server',
          message: typeof data?.error === 'string' ? data.error : '',
        });
        return;
      }
      setResult({
        alreadyRegistered: Boolean(data.alreadyRegistered),
        message: data.message,
        recordId: data.recordId,
      });
    } catch {
      setSubmitError({ kind: 'network' });
    } finally {
      setSubmitting(false);
    }
  };

  const renderedLocError =
    locError?.kind === 'unavailable'
      ? t.locUnavailable
      : locError?.kind === 'failed'
        ? t.locFailed(locError.detail)
        : null;

  const translateServerError = (msg: string): string => {
    if (!msg) return t.errUnableRegister;
    if (lang === 'en') return msg;
    if (msg === 'Please enter your full name.') return t.errEnterName;
    if (msg === 'Valid latitude is required.') return t.errValidLat;
    if (msg === 'Valid longitude is required.') return t.errValidLng;
    return t.errUnableRegister;
  };

  const renderedSubmitError =
    submitError?.kind === 'name'
      ? t.errEnterName
      : submitError?.kind === 'coords'
        ? t.errCoordsRequired
        : submitError?.kind === 'network'
          ? t.errNetwork
          : submitError?.kind === 'server'
            ? translateServerError(submitError.message)
            : null;

  const renderedResultMessage = result
    ? result.alreadyRegistered
      ? t.msgAlreadyRegistered
      : t.msgRegisteredSuccess
    : '';

  return (
    <div className="flex min-h-full items-start sm:items-center justify-center bg-slate-100 px-3 py-5 sm:px-4 sm:py-10">
      <div className="w-full max-w-md rounded-xl border border-slate-300 bg-white p-4 sm:p-6 shadow-sm space-y-4 sm:space-y-5">
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
            <Languages className="h-4 w-4 text-[#0038A8]" />
            {lang === 'st' ? 'Puo' : 'Language'}
          </span>
          <div
            role="group"
            aria-label="Language selection"
            className="inline-flex rounded-lg border border-slate-300 bg-slate-100 p-0.5"
          >
            <button
              type="button"
              onClick={() => handleSelectLang('en')}
              aria-pressed={lang === 'en'}
              className={`min-h-[36px] rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                lang === 'en'
                  ? 'bg-[#0038A8] text-white shadow-xs'
                  : 'text-slate-700 hover:text-slate-950'
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => handleSelectLang('st')}
              aria-pressed={lang === 'st'}
              className={`min-h-[36px] rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                lang === 'st'
                  ? 'bg-[#006E36] text-white shadow-xs'
                  : 'text-slate-700 hover:text-slate-950'
              }`}
            >
              Sesotho
            </button>
          </div>
        </div>

        <div className="space-y-1">
          <h1 className="text-lg sm:text-xl font-bold text-slate-950">{t.title}</h1>
          <p className="text-sm text-slate-700 leading-relaxed">{t.subtitle}</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="customer-name" className="block text-xs font-semibold text-slate-800 mb-1.5">
              {t.fullNameLabel}
            </label>
            <input
              id="customer-name"
              type="text"
              autoComplete="name"
              required
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t.fullNamePlaceholder}
              className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-base sm:text-sm text-slate-950 placeholder:text-slate-500 focus:border-[#0038A8] focus:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0038A8]/25"
            />
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-800">{t.deviceLocation}</span>
              <button
                type="button"
                onClick={retrieveLocation}
                disabled={locLoading}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-100 px-3 py-1.5 text-xs font-semibold text-[#0038A8] hover:bg-blue-50 active:bg-blue-100 transition-colors"
              >
                <Crosshair className="h-3.5 w-3.5 text-[#0038A8]" />
                {locLoading ? t.retrieving : t.getLocation}
              </button>
            </div>

            <div className="grid grid-cols-1 min-[380px]:grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="cust-lat" className="block text-xs font-medium text-slate-700 mb-1">
                  {t.latitude}
                </label>
                <input
                  id="cust-lat"
                  type="number"
                  inputMode="decimal"
                  step="0.000001"
                  required
                  value={lat}
                  onChange={(e) => setLat(e.target.value)}
                  placeholder="-29.315000"
                  className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 font-mono-tabular text-base sm:text-xs text-slate-950 placeholder:text-slate-500 focus:border-[#0038A8] focus:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0038A8]/25"
                />
              </div>
              <div>
                <label htmlFor="cust-lng" className="block text-xs font-medium text-slate-700 mb-1">
                  {t.longitude}
                </label>
                <input
                  id="cust-lng"
                  type="number"
                  inputMode="decimal"
                  step="0.000001"
                  required
                  value={lng}
                  onChange={(e) => setLng(e.target.value)}
                  placeholder="27.490000"
                  className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 font-mono-tabular text-base sm:text-xs text-slate-950 placeholder:text-slate-500 focus:border-[#0038A8] focus:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0038A8]/25"
                />
              </div>
            </div>

            {accuracy !== null && (
              <p className="text-xs font-mono-tabular text-slate-700">
                {t.gpsAccuracy(accuracy)}
              </p>
            )}
            {renderedLocError && (
              <p className="text-xs font-medium text-amber-900 bg-amber-50 border border-amber-300 rounded-lg px-3 py-2">
                {renderedLocError}
              </p>
            )}
          </div>

          {renderedSubmitError && (
            <div className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2.5 text-xs font-medium text-rose-950">
              {renderedSubmitError}
            </div>
          )}

          {result && (
            <div
              className={`rounded-lg border px-3.5 py-3 text-sm flex items-start gap-2.5 ${
                result.alreadyRegistered
                  ? 'border-amber-300 bg-amber-50 text-amber-950'
                  : 'border-emerald-300 bg-emerald-50 text-emerald-950'
              }`}
            >
              {result.alreadyRegistered ? (
                <Info className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" />
              ) : (
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-[#006E36]" />
              )}
              <div className="space-y-0.5">
                <div className="font-semibold">{renderedResultMessage}</div>
                <div className="text-xs font-mono-tabular text-slate-800">
                  {t.referenceLabel}: {result.recordId}
                </div>
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-lg bg-[#006E36] px-4 py-3 text-base sm:text-sm font-semibold text-white hover:bg-[#00572B] active:bg-[#00572B] disabled:opacity-60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#006E36] focus-visible:ring-offset-2"
          >
            <Send className="h-4 w-4" />
            {submitting ? t.sending : t.send}
          </button>
        </form>
      </div>
    </div>
  );
}
