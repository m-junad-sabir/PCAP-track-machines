import { useEffect, useMemo, useState } from 'react';
import { Actions, Banner, Card, inputCls, Label, PrimaryBtn, SoftBtn } from '../../../components/ui';
import { useFiles } from '../useFiles';
import type { StepProps } from '../stepProps';
import { INTIMATION_METHODS, PHOTO_SLOTS } from '../../../lib/types';

interface ReviewProps extends StepProps {
  onEdit: (step: number) => void;
}

function Value({ label, value }: { label: string; value: string | number | boolean | undefined }) {
  return (
    <div className="flex justify-between gap-3 border-b border-slate-100 py-1.5 last:border-0">
      <span className="text-slate-500">{label}</span>
      <b className="text-right">{value === undefined || value === '' ? 'Not provided' : String(value)}</b>
    </div>
  );
}

function EditButton({ onClick }: { onClick: () => void }) {
  return <SoftBtn onClick={onClick} className="px-3! py-1! text-xs">Edit</SoftBtn>;
}

export default function ReviewReport({ draft, update, lookups, submit, back, onEdit }: ReviewProps) {
  const photos = useFiles(draft.id, 'photo').files;
  const worksheets = useFiles(draft.id, 'worksheet').files;
  const certificates = useFiles(draft.id, 'certificate').files;
  const allFiles = useMemo(() => [...photos, ...worksheets, ...certificates], [photos, worksheets, certificates]);
  const urls = useMemo(() => allFiles.map((file) => URL.createObjectURL(file.blob)), [allFiles]);
  const [busy, setBusy] = useState(false);
  const [editingIntimation, setEditingIntimation] = useState(false);
  useEffect(() => () => urls.forEach(URL.revokeObjectURL), [urls]);

  const district = lookups?.districts.find((item) => item.id === draft.districtId);
  const manufacturer = district?.manufacturers.find((item) => item.id === draft.manufacturerId);
  const selectedIntimationDistrict = lookups?.districts.find((item) => item.id === draft.districtId);
  const urlFor = (key: string) => {
    const index = allFiles.findIndex((file) => file.key === key);
    return index >= 0 ? urls[index] : '';
  };
  const signoff = draft.signoff;
  const letterDate = new Date(`${draft.intimation.letterDate}T00:00:00Z`).getTime();
  const meetingDate = new Date(`${draft.intimation.meetingDate}T00:00:00Z`).getTime();
  const intimationValid = !!draft.intimation.method.trim()
    && Number.isFinite(letterDate)
    && Number.isFinite(meetingDate)
    && meetingDate >= letterDate
    && !!draft.intimation.manufacturerName.trim()
    && draft.intimation.proofSent;
  const eligibleMachines = draft.eligibility.eligibleMachines ?? draft.lotSize;
  const ineligibleMachines = draft.eligibility.ineligibleMachines
    ?? Math.max((draft.lotSize ?? 0) - (eligibleMachines ?? 0), 0);
  const machineCountsValid = draft.lotSize == null
    ? signoff.decision === 'defer'
    : Number.isInteger(draft.lotSize) && draft.lotSize > 0
      && Number.isInteger(eligibleMachines) && (eligibleMachines ?? 0) >= 0
      && Number.isInteger(ineligibleMachines) && ineligibleMachines >= 0
      && (eligibleMachines ?? 0) + ineligibleMachines === draft.lotSize;
  const passValid = signoff.decision === 'pass'
    && machineCountsValid && (eligibleMachines ?? 0) > 0
    && draft.eligibility.uidPlate && draft.eligibility.punchedCode && draft.eligibility.tracker
    && !!signoff.certificateNo.trim()
    && certificates.length > 0 && photos.length === 8 && worksheets.length > 0
    && Object.values(signoff.checks).every(Boolean);
  const decisionValid = signoff.decision === 'pass'
    ? passValid
    : signoff.decision === 'defer' && !!signoff.deferReason.trim();
  const reportValid = !!draft.districtId && !!draft.manufacturerId && intimationValid && machineCountsValid && decisionValid;
  const checks = [
    ['Intimation notice attached', signoff.checks.intimation],
    ['Worksheet verified', signoff.checks.worksheet],
    ['Machines checked', signoff.checks.machines],
    ['UID plates signed', signoff.checks.uidSigned],
    ['Photos verified', signoff.checks.photos],
  ] as const;

  return (
    <>
      <Banner tone="warn">Review the complete report and its attachments. Use Edit in any section to make changes before submitting.</Banner>

      <Card>
        <div className="mb-2 flex items-center justify-between font-semibold">
          <span>Intimation details</span>
          <EditButton onClick={() => setEditingIntimation((editing) => !editing)} />
        </div>
        {editingIntimation ? (
          <>
            <div><Label>Notification received by</Label>
              <select className={inputCls} value={draft.intimation.method}
                onChange={(event) => update({ intimation: { ...draft.intimation, method: event.target.value } })}>
                <option value="">Select…</option>
                {INTIMATION_METHODS.map((method) => <option key={method}>{method}</option>)}
              </select>
            </div>
            <div><Label>District</Label>
              <select className={inputCls} value={draft.districtId ?? ''} disabled={!lookups?.districts.length}
                onChange={(event) => {
                  const districtId = Number(event.target.value) || undefined;
                  update({
                    districtId,
                    manufacturerId: undefined,
                    intimation: {
                      ...draft.intimation,
                      districtId,
                      manufacturerId: undefined,
                      manufacturerName: '',
                    },
                  });
                }}>
                <option value="">Select district…</option>
                {lookups?.districts.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </div>
            <div><Label>Pre-qualified manufacturer</Label>
              <select className={inputCls} value={draft.manufacturerId ?? ''} disabled={!selectedIntimationDistrict?.manufacturers.length}
                onChange={(event) => {
                  const manufacturerId = Number(event.target.value) || undefined;
                  const selectedManufacturer = selectedIntimationDistrict?.manufacturers.find((item) => item.id === manufacturerId);
                  update({
                    districtId: selectedIntimationDistrict?.id,
                    manufacturerId,
                    intimation: {
                      ...draft.intimation,
                      districtId: selectedIntimationDistrict?.id,
                      manufacturerId,
                      manufacturerName: selectedManufacturer?.name ?? '',
                    },
                  });
                }}>
                <option value="">Select manufacturer…</option>
                {selectedIntimationDistrict?.manufacturers.map((item) => (
                  <option key={item.id} value={item.id}>{item.name}</option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div><Label>Letter / notice date</Label>
                <input className={inputCls} type="date" value={draft.intimation.letterDate}
                  onChange={(event) => update({ intimation: { ...draft.intimation, letterDate: event.target.value } })} />
              </div>
              <div><Label>Meeting / inspection date</Label>
                <input className={inputCls} type="date" min={draft.intimation.letterDate || undefined} value={draft.intimation.meetingDate}
                  onChange={(event) => update({ intimation: { ...draft.intimation, meetingDate: event.target.value } })} />
              </div>
            </div>
            <label className="flex items-start gap-3 text-sm">
              <input type="checkbox" className="mt-0.5 h-4 w-4 accent-brand" checked={draft.intimation.proofSent}
                onChange={(event) => update({ intimation: { ...draft.intimation, proofSent: event.target.checked } })} />
              <span>Notice / proof sent to PM/TL</span>
            </label>
            <label className="flex items-start gap-3 text-sm">
              <input type="checkbox" className="mt-0.5 h-4 w-4 accent-brand" checked={draft.intimation.inConvenerDivision}
                onChange={(event) => update({ intimation: { ...draft.intimation, inConvenerDivision: event.target.checked } })} />
              <span>Manufacturer is in the convener's division</span>
            </label>
            <SoftBtn onClick={() => setEditingIntimation(false)} className="w-full">Done editing intimation</SoftBtn>
          </>
        ) : (
          <>
            <Value label="Notification received by" value={draft.intimation.method} />
            <Value label="Letter / notice date" value={draft.intimation.letterDate} />
            <Value label="Meeting / inspection date" value={draft.intimation.meetingDate} />
            <Value label="Manufacturer in notice" value={draft.intimation.manufacturerName} />
            <Value label="Notice / proof sent to PM/TL" value={draft.intimation.proofSent ? 'Yes' : 'No'} />
            <Value label="In convener's division" value={draft.intimation.inConvenerDivision ? 'Yes' : 'No'} />
          </>
        )}
      </Card>

      <Card>
        <div className="mb-2 flex items-center justify-between font-semibold">
          <span>Lot and firm</span><EditButton onClick={() => onEdit(0)} />
        </div>
        <Value label="District" value={district?.name} />
        <Value label="Division" value={district?.division} />
        <Value label="Convener" value={district?.convener} />
        <Value label="Manufacturer" value={manufacturer?.name ?? draft.intimation.manufacturerName} />
        <Value label="Lot size" value={draft.lotSize} />
        <Value label="Firm GPS" value={draft.firmLat == null ? undefined : `${draft.firmLat.toFixed(5)}, ${draft.firmLng?.toFixed(5)}`} />
      </Card>

      <Card>
        <div className="mb-2 flex items-center justify-between font-semibold">
          <span>Eligibility</span><EditButton onClick={() => onEdit(1)} />
        </div>
        <Value label="Total lot offered" value={draft.lotSize} />
        <Value label="Eligible machines" value={eligibleMachines} />
        <Value label="Ineligible machines" value={ineligibleMachines} />
        <Value label="UID plate with QR code" value={draft.eligibility.uidPlate ? 'Pass' : 'Fail'} />
        <Value label="7-digit punched code" value={draft.eligibility.punchedCode ? 'Pass' : 'Fail'} />
        <Value label="Tracking device installed" value={draft.eligibility.tracker ? 'Pass' : 'Fail'} />
      </Card>

      <Card>
        <div className="mb-2 flex items-center justify-between font-semibold">
          <span>Worksheet pages ({worksheets.length})</span><EditButton onClick={() => onEdit(2)} />
        </div>
        {worksheets.length ? worksheets.map((file, index) => (
          <div key={file.key} className="border-t py-2 first:border-0">
            <div className="mb-1 text-xs text-slate-500">Worksheet page {index + 1}</div>
            {file.blob.type === 'application/pdf'
              ? <a href={urlFor(file.key)} target="_blank" rel="noreferrer" className="text-brand underline">Open worksheet PDF</a>
              : <a href={urlFor(file.key)} target="_blank" rel="noreferrer"><img src={urlFor(file.key)} alt={`Worksheet page ${index + 1}`} className="max-h-64 w-full rounded border border-slate-200 object-contain" /></a>}
          </div>
        )) : <p className="text-slate-500">No worksheet pages attached.</p>}
      </Card>

      <Card>
        <div className="mb-2 flex items-center justify-between font-semibold">
          <span>QIC certificate</span><EditButton onClick={() => onEdit(3)} />
        </div>
        {certificates[0]
          ? <img src={urlFor(certificates[0].key)} alt="QIC certificate" className="max-h-80 w-full rounded border border-slate-200 object-contain" />
          : <p className="text-slate-500">No certificate image attached.</p>}
      </Card>

      <Card>
        <div className="mb-2 flex items-center justify-between font-semibold">
          <span>Geo-tagged photos ({photos.length}/8)</span><EditButton onClick={() => onEdit(4)} />
        </div>
        {photos.map((file) => (
          <div key={file.key} className="border-t py-2 first:border-0">
            <div className="mb-1 text-xs font-medium">{file.slot}. {PHOTO_SLOTS[file.slot - 1]}</div>
            <img src={urlFor(file.key)} alt={PHOTO_SLOTS[file.slot - 1]} className="max-h-64 w-full rounded border border-slate-200 object-contain" />
            <div className="mt-1 text-xs text-slate-500">
              GPS: {file.lat?.toFixed(5) ?? 'Unavailable'}, {file.lng?.toFixed(5) ?? 'Unavailable'} · {new Date(file.capturedAt).toLocaleString()}
            </div>
          </div>
        ))}
      </Card>

      <Card>
        <div className="mb-2 flex items-center justify-between font-semibold">
          <span>Sign-off</span><EditButton onClick={() => onEdit(5)} />
        </div>
        <Value label="Committee decision" value={signoff.decision} />
        {signoff.decision === 'pass'
          ? <>
            <Value label="QIC certificate number" value={signoff.certificateNo} />
            {checks.map(([label, checked]) => <Value key={label} label={label} value={checked ? 'Confirmed' : 'Not confirmed'} />)}
          </>
          : <Value label="Reason for deferring the lot" value={signoff.deferReason} />}
      </Card>

      <Actions onBack={back} onNext={() => onEdit(5)} canNext nextLabel="Edit sign-off" />
      {!reportValid && <Banner tone="danger">Some required information is missing or invalid. Edit the relevant sections before submitting.</Banner>}
      <PrimaryBtn disabled={busy || !reportValid} onClick={async () => { setBusy(true); await submit(); }}>
        {busy ? 'Submitting…' : 'Confirm and submit report'}
      </PrimaryBtn>
    </>
  );
}
