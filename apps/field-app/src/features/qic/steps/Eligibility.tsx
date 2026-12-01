import { Actions, Banner, Card, Check, inputCls, Label } from '../../../components/ui';
import type { StepProps } from '../stepProps';

export default function Eligibility({ draft, update, next, back }: StepProps) {
  const e = draft.eligibility;
  const set = (p: Partial<typeof e>) => update({ eligibility: { ...e, ...p } });
  const totalMachines = draft.lotSize ?? 0;
  const eligibleMachines = e.eligibleMachines ?? totalMachines;
  const deferredMachines = totalMachines - eligibleMachines;
  const validCount = Number.isInteger(eligibleMachines) && eligibleMachines > 0 && eligibleMachines <= totalMachines;
  const checksPassed = e.uidPlate && e.punchedCode && e.tracker;
  const ok = validCount && checksPassed;
  return (
    <>
      <p className="text-sm text-slate-500">
        Count machines that pass all three checks as eligible. Machines that fail are deferred; only eligible machines continue to inspection.
      </p>
      <Card>
        <div className="flex items-center justify-between">
          <span>Total machines in lot</span><b>{totalMachines || 'Select lot size first'}</b>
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
            onChange={(event) => set({ eligibleMachines: Number(event.target.value) })}
          />
        </div>
        <div className="mt-2 text-sm text-slate-600">
          {Math.max(deferredMachines, 0)} machine(s) will be deferred.
        </div>
      </Card>
      <p className="text-sm font-semibold">Confirm that all machines counted as eligible pass these checks:</p>
      <Check checked={e.uidPlate} onChange={(v) => set({ uidPlate: v })}>UID plate with QR code is installed</Check>
      <Check checked={e.punchedCode} onChange={(v) => set({ punchedCode: v })}>7-digit punched code is present and matches the UID plate (after Y01, before SS1/1)</Check>
      <Check checked={e.tracker} onChange={(v) => set({ tracker: v })}>Tracking device is installed under the mast frame</Check>
      {ok ? (
        <Banner tone="ok">
          {eligibleMachines} of {totalMachines} machines are eligible.
          {deferredMachines > 0 ? ` ${deferredMachines} machine(s) are deferred; continue inspection with the eligible machines.` : ' All machines are eligible.'}
        </Banner>
      ) : (
        <Banner tone="danger">
          {!validCount
            ? 'Enter an eligible machine count greater than zero and no more than the lot size.'
            : 'Complete all eligibility checks for the machines counted as eligible.'}
        </Banner>
      )}
      <Actions onBack={back} onNext={next} canNext={ok} />
    </>
  );
}
