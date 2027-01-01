import { useRef, useState } from 'react';
import { Actions, Banner } from '../../../components/ui';
import { putFile } from '../../../lib/db';
import { compressImage } from '../../../lib/gps';
import { getPhotoSetCount, PHOTO_SLOTS, photoSetsComplete, PHOTOS_PER_MACHINE } from '../../../lib/types';
import type { StepProps } from '../stepProps';
import { useFiles } from '../useFiles';

export default function Photos({ draft, update, next, back }: StepProps) {
  const { files, reload } = useFiles(draft.id, 'photo');
  const input = useRef<HTMLInputElement>(null);
  const [slot, setSlot] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const hasFirmLocation = draft.firmLat != null && draft.firmLng != null
    && Number.isFinite(draft.firmLat) && draft.firmLat >= -90 && draft.firmLat <= 90
    && Number.isFinite(draft.firmLng) && draft.firmLng >= -180 && draft.firmLng <= 180;
  const setCount = getPhotoSetCount(draft.photoSets, files);
  const complete = photoSetsComplete(setCount, files);

  async function onFile(f?: File) {
    if (!f || !slot) return;
    if (!hasFirmLocation) {
      setErr('Enter a valid firm location in Step 1 before adding photos.');
      return;
    }
    setBusy(true); setErr('');
    try {
      await putFile({
        inspectionId: draft.id,
        kind: 'photo',
        slot,
        blob: await compressImage(f),
        lat: draft.firmLat,
        lng: draft.firmLng,
        capturedAt: new Date().toISOString(),
      });
      await reload();
    } catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); if (input.current) input.current.value = ''; }
  }

  return (
    <>
      <p className="text-sm text-slate-500">Upload all 8 photos for each inspected machine. {files.length} photos across {setCount} machine set{setCount === 1 ? '' : 's'}.</p>
      {!hasFirmLocation && <Banner tone="danger">Enter a valid firm location in Step 1 before adding photos.</Banner>}
      <input ref={input} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
      {Array.from({ length: setCount }, (_, machineIndex) => (
        <section key={machineIndex} className="space-y-2">
          <h3 className="text-sm font-bold">Machine {machineIndex + 1} · 8 inspection photos</h3>
          <div className="grid grid-cols-2 gap-2">
            {PHOTO_SLOTS.map((label, photoIndex) => {
              const photoSlot = machineIndex * PHOTOS_PER_MACHINE + photoIndex + 1;
              const f = files.find((file) => file.slot === photoSlot);
              return (
                <button key={photoSlot} disabled={busy || !hasFirmLocation} onClick={() => { setSlot(photoSlot); setTimeout(() => input.current?.click(), 0); }}
                  className={`min-h-12 rounded-xl border p-3 text-left text-xs ${f ? 'border-brand/40 bg-brand-light' : 'border-dashed border-line bg-page'}`}>
                  <b>{photoIndex + 1}.</b> {label}
                  {f && <div className="mt-1 text-[10px] text-brand">✓ {draft.firmLat?.toFixed(5)}, {draft.firmLng?.toFixed(5)}</div>}
                </button>
              );
            })}
          </div>
        </section>
      ))}
      <button
        type="button"
        disabled={!complete || busy || !hasFirmLocation}
        onClick={() => update({ photoSets: setCount + 1 })}
        className="min-h-12 w-full rounded-xl border border-dashed border-brand px-4 py-3 text-sm font-semibold text-brand disabled:cursor-not-allowed disabled:border-line disabled:text-slate-400"
      >
        Add another machine · 8 more photos
      </button>
      {busy && <Banner tone="warn">Saving photo with Step 1 firm location…</Banner>}
      {err && <Banner tone="danger">{err}</Banner>}
      <Actions onBack={back} onNext={next} canNext={complete && hasFirmLocation} />
    </>
  );
}
