import { Actions, Banner, Check, inputCls, Label } from '../../../components/ui';
import type { StepProps } from '../stepProps';
import { districtCertificatesComplete, getDistrictCertificates, getPhotoSetCount, photoSetsComplete } from '../../../lib/types';
import { useFiles } from '../useFiles';

const CHECKS: [keyof StepProps['draft']['signoff']['checks'], string][] = [
  ['intimation', 'Intimation notice attached'],
  ['worksheet', 'Handwritten technical sheets uploaded and are correct'],
  ['machines', 'All eligible machines have UID plates, tracker devices, and 7-digit punch codes'],
  ['uidSigned', "All eligible machines' UID plates are signed by the FE"],
  ['photos', '8 inspection photos uploaded for every inspected machine'],
];

export default function SignOff({ draft, update, back, submit, lookups }: StepProps) {
  const s = draft.signoff;
  const set = (p: Partial<typeof s>) => update({ signoff: { ...s, ...p } });
  const districtCertificates = getDistrictCertificates(s.districtCertificates, draft.districtId, s.certificateNo);
  const setDistrictCertificates = (entries: typeof districtCertificates) => set({
    districtCertificates: entries,
    certificateNo: entries[0]?.certificateNo ?? '',
  });
  const availableDistricts = lookups?.certificateDistricts ?? lookups?.districts ?? [];
  const photoFiles = useFiles(draft.id, 'photo').files;
  const photos = photoFiles.length;
  const photoSetCount = getPhotoSetCount(draft.photoSets, photoFiles);
  const sheets = useFiles(draft.id, 'worksheet').files.length;

  const pass = s.decision === 'pass';
  const complete = photoSetsComplete(photoSetCount, photoFiles) && sheets > 0;
  const certificateImage = useFiles(draft.id, 'certificate').files.length > 0;
  const totalMachines = draft.lotSize ?? 0;
  const eligibleMachines = draft.eligibility.eligibleMachines ?? totalMachines;
  const ineligibleMachines = draft.eligibility.ineligibleMachines ?? Math.max(totalMachines - eligibleMachines, 0);
  const canSubmit = pass
    ? complete && certificateImage && districtCertificatesComplete(districtCertificates) && Object.values(s.checks).every(Boolean)
    : s.decision === 'defer' && !!s.deferReason.trim();
  const canAddDistrict = districtCertificates.length < availableDistricts.length
    && districtCertificates.every((entry) => entry.districtId != null && !!entry.certificateNo.trim());

  return (
    <>
      <div><Label>Committee decision</Label>
        <div className="grid grid-cols-2 gap-2">
          {(['pass', 'defer'] as const).map((d) => (
            <button key={d} onClick={() => set({ decision: d })}
              className={`min-h-12 rounded-xl border text-sm capitalize ${s.decision === d ? 'border-brand/40 bg-brand-light font-bold text-brand' : 'border-line bg-white'}`}>{d}</button>
          ))}
        </div>
      </div>
      {pass && (
        <>
          <div className="rounded-xl border border-line bg-page p-3 text-sm">
            Inspection covers <b>{eligibleMachines} of {totalMachines}</b> machines.
            {ineligibleMachines > 0 && <> The other <b>{ineligibleMachines}</b> machine(s) are ineligible and deferred.</>}
          </div>
          <div className="space-y-3">
            <div>
              <Label>QIC certificate number for each district</Label>
              <p className="text-xs text-slate-500">Enter one QIC number for every district where machines in this lot are allocated.</p>
            </div>
            {districtCertificates.map((entry, index) => (
              <div key={index} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-2">
                <div>
                  <Label>District</Label>
                  <select
                    className={inputCls}
                    value={entry.districtId ?? ''}
                    onChange={(event) => {
                      const districtId = Number(event.target.value) || undefined;
                      setDistrictCertificates(districtCertificates.map((item, itemIndex) => itemIndex === index ? { ...item, districtId } : item));
                    }}
                  >
                    <option value="">Select district…</option>
                    {availableDistricts.filter((district) => !districtCertificates.some((other, otherIndex) => otherIndex !== index && other.districtId === district.id))
                      .map((district) => <option key={district.id} value={district.id}>{district.name}</option>)}
                  </select>
                </div>
                <div>
                  <Label>QIC certificate #</Label>
                  <input
                    className={inputCls}
                    inputMode="numeric"
                    placeholder="e.g. 305"
                    value={entry.certificateNo}
                    onChange={(event) => setDistrictCertificates(districtCertificates.map((item, itemIndex) => itemIndex === index ? { ...item, certificateNo: event.target.value } : item))}
                  />
                </div>
                {districtCertificates.length > 1 && (
                  <button
                    type="button"
                    className="min-h-11 px-2 text-sm font-semibold text-red-700"
                    onClick={() => setDistrictCertificates(districtCertificates.filter((_, itemIndex) => itemIndex !== index))}
                    aria-label={`Remove district certificate ${index + 1}`}
                  >
                    Remove
                  </button>
                )}
              </div>
            ))}
            <button
              type="button"
              disabled={!canAddDistrict}
              onClick={() => setDistrictCertificates([...districtCertificates, { certificateNo: '' }])}
              className="min-h-11 w-full rounded-xl border border-dashed border-brand px-3 py-2 text-sm font-semibold text-brand disabled:border-line disabled:text-slate-400"
            >
              Add another district
            </button>
            {!districtCertificatesComplete(districtCertificates) && (
              <Banner tone="warn">Select a district and enter its QIC number for every row.</Banner>
            )}
          </div>
          {CHECKS.map(([k, label]) => <Check key={k} checked={s.checks[k]} onChange={(v) => set({ checks: { ...s.checks, [k]: v } })}>{label}</Check>)}
          {!complete && <Banner tone="danger">Missing evidence: {photos}/{photoSetCount * 8} photos across {photoSetCount} machine set(s), {sheets} worksheet page(s). Complete all 8 photos for every inspected machine.</Banner>}
          {!certificateImage && <Banner tone="danger">QIC certificate image is required to pass.</Banner>}
          <p className="text-xs text-slate-500">Summary and progress reports are generated automatically (Excel only).</p>
        </>
      )}
      {s.decision === 'defer' && (
        <div><Label>Reason for deferring the lot</Label>
          <textarea className={inputCls} rows={3} value={s.deferReason} onChange={(e) => set({ deferReason: e.target.value })} /></div>
      )}
      <Actions onBack={back} onNext={() => { void submit(); }} canNext={canSubmit} nextLabel="Review report" />
    </>
  );
}
