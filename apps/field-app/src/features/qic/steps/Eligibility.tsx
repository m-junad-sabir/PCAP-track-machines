import { Actions, Banner, Card, Check, inputCls, Label } from '../../../components/ui';
import type { StepProps } from '../stepProps';

export default function Eligibility({ draft, update, next, back }: StepProps) {
  const e = draft.eligibility;
  const set = (p: Partial<typeof e>) => update({ eligibility: { ...e, ...p } });
  const totalMachines = draft.lotSize ?? 0;
  const eligibleMachines = e.eligibleMachines ?? totalMachines;
  const ineligibleMachines = e.ineligibleMachines ?? Math.max(totalMachines - eligibleMachines, 0);
  const validCount = Number.isInteger(eligibleMachines) && eligibleMachines > 0 && eligibleMachines <= totalMachines
    && Number.isInteger(ineligibleMachines) && ineligibleMachines >= 0 && ineligibleMachines <= totalMachines
    && eligibleMachines + ineligibleMachines === totalMachines;
  const checksPassed = e.uidPlate && e.punchedCode && e.tracker;
  const ok = validCount && checksPassed;
  return (
    <>
      <p className="text-sm text-slate-500">
        Count machines that pass all three checks as eligible. Machines that fail are deferred; only eligible machines continue to inspection.
      </p>
      <Card>
        <div className="flex items-center justify-between">
          <span>Total lot offered</span><b>{totalMachines || 'Select lot size first'}</b>
        </div>
        <div className="mt-3">
          <Label>Machines eligible for inspection</Label>
          <input
            className={inputCls}
            type="number"
            min={totalMachines ? 1 : undefined}
            max={totalMachines || undefined}
            step={1}
            disabled={!totalMachines}
            value={eligibleMachines}
            onChange={(event) => {
              const count = Number(event.target.value);
              set({ eligibleMachines: count, ineligibleMachines: totalMachines - count });
            }}
          />
        </div>
        <div className="mt-3">
          <Label>Machines ineligible for inspection</Label>
          <input
            className={inputCls}
            type="number"
            min={0}
            max={totalMachines || undefined}
            step={1}
            disabled={!totalMachines}
            value={ineligibleMachines}
            onChange={(event) => {
              const count = Number(event.target.value);
              set({ ineligibleMachines: count, eligibleMachines: totalMachines - count });
            }}
          />
        </div>
      </Card>
      <p className="text-sm font-semibold">Confirm that all machines counted as eligible pass these checks:</p>
      <Check checked={e.uidPlate} onChange={(v) => set({ uidPlate: v })}>UID plate with QR code is installed</Check>
      <Check checked={e.punchedCode} onChange={(v) => set({ punchedCode: v })}>7-digit punched code is present and matches the UID plate (after Y01, before SS1/1)</Check>
      <Check checked={e.tracker} onChange={(v) => set({ tracker: v })}>Tracking device is installed under the mast frame</Check>
      {ok ? (
        <Banner tone="ok">
          Total lot: {totalMachines} · Eligible: {eligibleMachines} · Ineligible: {ineligibleMachines}.
        </Banner>
      ) : (
        <Banner tone="danger">
          {!validCount
            ? 'Enter whole-number eligible and ineligible counts that add up to the total lot. At least one machine must be eligible.'
            : 'Complete all eligibility checks for the machines counted as eligible.'}
        </Banner>
      )}
      <Actions onBack={back} onNext={next} canNext={ok} />
    </>
  );
}
