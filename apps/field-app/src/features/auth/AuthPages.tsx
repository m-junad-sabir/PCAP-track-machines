import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Shell, inputCls, Label, PrimaryBtn, SoftBtn, Banner } from '../../components/ui';
import { ActivityThumb, PhotoMosaic, PhotoStrip } from '../../components/art';
import { api, session } from '../../lib/api';

export const ACTIVITIES = [
  { code: 'QIC', title: 'QIC', sub: "Quality inspection at manufacturer's premises", path: '/qic' },
  { code: 'DIC', title: 'DIC', sub: "Delivery verification at farmer's premises", path: '/dic' },
  { code: 'SURVEY', title: 'Socio Economic Survey', sub: 'Baseline · Midline · Endline', path: '/survey' },
  { code: 'TPV', title: 'Rental Subsidy TPV', sub: 'Third-party verification of rental subsidy', path: '/tpv' },
];

export function ActivityPage() {
  const nav = useNavigate();
  return (
    <Shell title="PCAP Field App" variant="public">
      <div className="-mx-4 welcome-layout grid min-h-0 flex-1">
        <section className="welcome-hero flex min-h-0 flex-col gap-3 px-4 pt-1.5">
          <div>
            <h2 className="text-2xl font-extrabold tracking-tight">PCAP Field App</h2>
            <p className="mt-1 text-xs leading-4 text-slate-500">Super Seeder inspection and delivery monitoring</p>
          </div>
          <PhotoMosaic />
        </section>
        <section className="welcome-activity flex min-h-0 flex-col rounded-t-[28px] bg-page px-3 pb-4 pt-8">
          <div className="mb-2">
            <h3 className="text-xl font-extrabold tracking-tight">Select activity</h3>
            <div className="mt-1.5 flex gap-1">
              <span className="h-1 w-6 rounded-full bg-brand" />
              <span className="h-1 w-3 rounded-full bg-brand-blue" />
            </div>
            <p className="mt-1.5 text-sm text-slate-500">Choose your assignment, then sign in.</p>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto rounded-2xl border border-line bg-white shadow-[0_3px_12px_rgba(21,62,43,0.06)]">
            {ACTIVITIES.map((a) => (
              <button key={a.code} onClick={() => nav(`/login/${a.code}`)}
                className="activity-row flex min-h-[78px] w-full items-center gap-3 border-b border-line px-3 py-2 text-left last:border-b-0 hover:bg-brand-light/50">
                <ActivityThumb code={a.code} title={a.title} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold">{a.title}</span>
                  <span className="mt-0.5 block text-[11px] leading-tight text-slate-500">{a.sub}</span>
                </span>
                <span aria-hidden="true" className="text-xl font-medium text-brand-blue">›</span>
              </button>
            ))}
          </div>
        </section>
      </div>
    </Shell>
  );
}

export function LoginPage() {
  const { activity = 'QIC' } = useParams();
  const info = ACTIVITIES.find((a) => a.code === activity) ?? ACTIVITIES[0];
  const nav = useNavigate();
  const [username, setU] = useState('');
  const [engineers, setEngineers] = useState<{ username: string; fullName: string; activities: string[] }[]>([]);
  const [rosterError, setRosterError] = useState('');
  const [loadingEngineers, setLoadingEngineers] = useState(true);
  const [password, setP] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ username: string; fullName: string; activities: string[] }[]>('/auth/field-engineers')
      .then(setEngineers)
      .catch((e: Error) => setRosterError(e.message))
      .finally(() => setLoadingEngineers(false));
  }, []);

  const activityEngineers = engineers.filter((engineer) => engineer.activities.includes(info.code));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr('');
    try {
      const r = await api('/auth/login', { method: 'POST', json: { username, password, activity: info.code } });
      session.set(r.token, r.user);
      session.setActivity(info.code);
      nav(info.path, { replace: true });
    } catch (e) { setErr((e as Error).message === 'No connection' ? 'You must be online to sign in.' : (e as Error).message); }
    finally { setBusy(false); }
  }

  return (
    <Shell title="Sign in" variant="public">
      <div className="-mx-4 flex min-h-0 flex-1 flex-col">
        <section className="space-y-2.5 px-3 pb-3.5 pt-1.5">
          <div>
            <h2 className="text-2xl font-extrabold tracking-tight">Sign in</h2>
            <p className="mt-1 text-xs leading-4 text-slate-500">{info.title} · {info.sub}</p>
          </div>
          <PhotoStrip />
        </section>
        <section className="flex-1 rounded-t-[28px] border-t border-line bg-page px-3 pt-5">
          <form onSubmit={submit} className="space-y-2.5 rounded-2xl border border-line bg-white p-4 shadow-[0_3px_12px_rgba(21,62,43,0.06)]">
            <div>
              <label htmlFor="field-engineer" className="mb-1.5 block text-xs font-semibold text-slate-600">Field engineer</label>
              <div className="relative">
                <select id="field-engineer" className={`${inputCls} pl-10`} value={username} onChange={(e) => setU(e.target.value)} required disabled={loadingEngineers || !!rosterError}>
                  <option value="">{loadingEngineers ? 'Loading field engineers…' : 'Select your name'}</option>
                  {activityEngineers.map((engineer) => (
                    <option key={engineer.username} value={engineer.username}>{engineer.fullName} ({engineer.username})</option>
                  ))}
                </select>
                <svg aria-hidden="true" viewBox="0 0 24 24" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 fill-none stroke-brand stroke-2">
                  <circle cx="12" cy="8" r="3.25" />
                  <path d="M5.5 20v-1.5a6.5 6.5 0 0113 0V20" />
                </svg>
              </div>
            </div>
            {rosterError && <Banner tone="danger">Unable to load field engineers: {rosterError}</Banner>}
            {!loadingEngineers && !rosterError && activityEngineers.length === 0 && <Banner tone="warn">No field engineers are assigned to this activity.</Banner>}
            <div>
              <Label>Password</Label>
              <div className="relative">
                <input className={`${inputCls} pl-10 pr-12`} type={showPassword ? 'text' : 'password'} value={password} autoComplete="current-password" onChange={(e) => setP(e.target.value)} />
                <svg aria-hidden="true" viewBox="0 0 24 24" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 fill-none stroke-brand stroke-2">
                  <rect x="5.5" y="10" width="13" height="10" rx="2" />
                  <path d="M8.5 10V7a3.5 3.5 0 017 0v3" />
                </svg>
                <button
                  type="button"
                  onClick={() => setShowPassword((visible) => !visible)}
                  className="absolute inset-y-0 right-0 flex w-12 items-center justify-center text-slate-500"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                >
                  {showPassword ? (
                    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5 fill-none stroke-current stroke-2">
                      <path d="M3 3l18 18M10.6 10.6a2 2 0 002.8 2.8M9.9 4.2A10.8 10.8 0 0112 4c5 0 9 5 9 8a9 9 0 01-2.1 3.6M6.1 6.1A10.8 10.8 0 003 12c0 3 4 8 9 8a9.8 9.8 0 004-.9" />
                    </svg>
                  ) : (
                    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5 fill-none stroke-current stroke-2">
                      <path d="M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6z" />
                      <circle cx="12" cy="12" r="2.5" />
                    </svg>
                  )}
                </button>
              </div>
            </div>
            {err && <Banner tone="danger">{err}</Banner>}
            <div className="flex gap-2">
              <SoftBtn onClick={() => nav('/')}>Back</SoftBtn>
              <PrimaryBtn type="submit" disabled={busy || !username || !password} className="flex-1">{busy ? 'Signing in…' : 'Sign in'}</PrimaryBtn>
            </div>
          </form>
          <div className="mt-3">
            <Banner tone="warn">Sign in requires an internet connection. Use your assigned PCAP account.</Banner>
          </div>
        </section>
      </div>
    </Shell>
  );
}
