import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Banner, Card, inputCls, Label, PrimaryBtn, Shell, SoftBtn } from '../../components/ui';
import { session } from '../../lib/api';
import { deleteInspection, InspectionRec, listInspections, saveInspection } from '../../lib/db';
import { retryFailed, syncAll, SYNC_EVENT } from '../../lib/sync';
import { uuid } from '../../lib/uuid';
import { useFieldData } from './useData';
import { INTIMATION_METHODS, newDraft } from '../../lib/types';

export function logout(nav: (p: string) => void) { session.clear(); nav('/'); }

export function HomePage() {
  const nav = useNavigate();
  const { home, lookups, offline, loading } = useFieldData();
  const [recs, setRecs] = useState<InspectionRec[]>([]);
  const [intimation, setIntimation] = useState(newDraft(uuid()).intimation);
  const refresh = useCallback(async () => setRecs(session.user ? await listInspections(session.user.id) : []), []);

  useEffect(() => {
    void refresh();
    window.addEventListener(SYNC_EVENT, refresh);
    void syncAll();
    return () => window.removeEventListener(SYNC_EVENT, refresh);
  }, [refresh]);

  const count = (s: string) => recs.filter((r) => r.syncStatus === s).length;
  const drafts = recs.filter((r) => r.syncStatus === 'draft');
  const intimationDistrict = lookups?.districts.find((district) => district.id === intimation.districtId);

  const inspectionDateValid = !!intimation.letterDate && !!intimation.meetingDate
    && (() => {
      const letter = new Date(`${intimation.letterDate}T00:00:00Z`).getTime();
      const meeting = new Date(`${intimation.meetingDate}T00:00:00Z`).getTime();
      return meeting >= letter;
    })();
  const intimationReady = !!intimation.method
    && inspectionDateValid
    && !!intimation.districtId
    && !!intimation.manufacturerId
    && !!intimation.manufacturerName.trim()
    && intimation.proofSent;

  async function startQic() {
    if (!session.user || !intimationReady) return;
    const id = uuid();
    const draft = newDraft(id);
    draft.intimation = intimation;
    draft.districtId = intimation.districtId;
    draft.manufacturerId = intimation.manufacturerId;
    await saveInspection({
      id,
      ownerId: session.user.id,
      data: draft,
      step: 0,
      syncStatus: 'draft',
      updatedAt: new Date().toISOString(),
    });
    nav(`/qic/new/${id}`);
  }

  return (
    <Shell title="QIC · Quality Inspection" right={<SoftBtn onClick={() => logout(nav)} className="px-3! py-1! text-xs">Logout</SoftBtn>}>
      {offline && <Banner tone="warn">Offline: showing saved data. Inspections will upload when you are back online.</Banner>}
      <Card>
        <div className="text-xs text-slate-500">Signed in as</div>
        <b>{home?.user.fullName ?? session.user?.fullName}</b> · {session.user?.username}
      </Card>
      <Card>
        <div className="mb-3 font-semibold">QIC intimation details</div>
        <div className="space-y-3">
          <div>
            <Label>Form in which meeting notification was received</Label>
            <select className={inputCls} value={intimation.method}
              onChange={(e) => setIntimation((v) => ({ ...v, method: e.target.value }))}>
              <option value="">Select…</option>
              {INTIMATION_METHODS.map((method) => <option key={method}>{method}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label>Letter / notice date</Label>
              <input className={inputCls} type="date" value={intimation.letterDate}
                onChange={(e) => setIntimation((v) => ({ ...v, letterDate: e.target.value }))} />
            </div>
            <div>
              <Label>Meeting / inspection date</Label>
              <input className={inputCls} type="date" value={intimation.meetingDate}
                min={intimation.letterDate || undefined}
                onChange={(e) => setIntimation((v) => ({ ...v, meetingDate: e.target.value }))} />
            </div>
          </div>
          <div>
            <Label>District</Label>
            <select className={inputCls} value={intimation.districtId ?? ''}
              disabled={!lookups?.districts.length}
              onChange={(e) => setIntimation((v) => ({
                ...v,
                districtId: Number(e.target.value) || undefined,
                manufacturerId: undefined,
                manufacturerName: '',
              }))}>
              <option value="">Select district…</option>
              {lookups?.districts.map((district) => (
                <option key={district.id} value={district.id}>{district.name}</option>
              ))}
            </select>
          </div>
          <div>
            <Label>Pre-qualified manufacturer</Label>
            <select className={inputCls} value={intimation.manufacturerId ?? ''}
              disabled={!intimationDistrict?.manufacturers.length}
              onChange={(e) => {
                const manufacturerId = Number(e.target.value) || undefined;
                const manufacturer = intimationDistrict?.manufacturers.find((item) => item.id === manufacturerId);
                setIntimation((v) => ({
                  ...v,
                  manufacturerId,
                  manufacturerName: manufacturer?.name ?? '',
                }));
              }}>
              <option value="">Select manufacturer…</option>
              {intimationDistrict?.manufacturers.map((manufacturer) => (
                <option key={manufacturer.id} value={manufacturer.id}>{manufacturer.name}</option>
              ))}
            </select>
          </div>
          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" className="mt-0.5 h-4 w-4 accent-brand"
              checked={intimation.proofSent}
              onChange={(e) => setIntimation((v) => ({ ...v, proofSent: e.target.checked }))} />
            <span>Notice / proof sent to PM/TL</span>
          </label>
          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" className="mt-0.5 h-4 w-4 accent-brand"
              checked={intimation.inConvenerDivision}
              onChange={(e) => setIntimation((v) => ({ ...v, inConvenerDivision: e.target.checked }))} />
            <span>Manufacturer is in the convener's division</span>
          </label>
          {!!intimation.letterDate && !!intimation.meetingDate && !inspectionDateValid && (
            <p className="text-sm font-semibold text-red-700">The meeting / inspection date cannot be before the letter / notice date.</p>
          )}
        </div>
      </Card>
      <PrimaryBtn onClick={() => void startQic()} disabled={(loading && !home) || !intimationReady}>Start new QIC inspection</PrimaryBtn>

      {drafts.map((d) => (
        <Card key={d.id}>
          <div className="flex items-center justify-between">
            <span>Unfinished inspection · step {d.step + 1}/6</span>
            <span className="flex gap-2">
              <SoftBtn onClick={() => nav(`/qic/new/${d.id}`)} className="px-3! py-1! text-xs">Resume</SoftBtn>
              <SoftBtn onClick={async () => { if (confirm('Discard this draft?')) { await deleteInspection(d.id); void refresh(); } }} className="px-3! py-1! text-xs">Discard</SoftBtn>
            </span>
          </div>
        </Card>
      ))}

      <div className="text-xs font-semibold text-slate-500">Upload status</div>
      <Card>
        <div className="flex items-center justify-between">
          <span>Synced {count('synced')} · Pending {count('pending')} · Failed {count('failed')}</span>
          <SoftBtn onClick={async () => { await retryFailed(); void refresh(); }} className="px-3! py-1! text-xs">Sync now</SoftBtn>
        </div>
        {recs.filter((r) => r.syncStatus === 'failed').map((r) => (
          <div key={r.id} className="mt-2 text-xs text-red-700">Failed: {r.error}</div>
        ))}
      </Card>
    </Shell>
  );
}

export function ComingSoon({ name }: { name: string }) {
  const nav = useNavigate();
  return (
    <Shell title={name} right={<SoftBtn onClick={() => logout(nav)} className="px-3! py-1! text-xs">Logout</SoftBtn>}>
      <Banner tone="warn">{name} is built in the next phase. QIC is complete.</Banner>
    </Shell>
  );
}
