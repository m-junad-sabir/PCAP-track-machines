import { useState } from 'react';
import { Actions, Banner, Card, inputCls, Label, SoftBtn } from '../../../components/ui';
import { getPosition } from '../../../lib/gps';
import { LOT_SIZES } from '../../../lib/types';
import type { Booking } from '../../../lib/types';
import type { StepProps } from '../stepProps';

export default function LotFirm({ draft, update, next, back, lookups }: StepProps) {
  const [gpsErr, setGpsErr] = useState('');
  const [busy, setBusy] = useState(false);
  if (!lookups?.districts.length) return <Banner tone="danger">Reference data is not loaded. Connect to the internet once, then reopen the app.</Banner>;

  const district = lookups.districts.find((d) => d.id === draft.districtId) ?? (lookups.districts.length === 1 ? lookups.districts[0] : undefined);
  const bookings = (lookups.bookings ?? []).filter((booking) => booking.districtId === district?.id);
  const bookingGroups = (district?.manufacturers ?? []).map((manufacturer) => {
    const manufacturerBookings = bookings.filter((booking) => booking.manufacturerId === manufacturer.id);
    return {
      manufacturer: manufacturer.name,
      bookings: manufacturerBookings,
      machines: manufacturerBookings.reduce(
        (total, booking) => total + (booking.status === 'cancelled' ? 0 : booking.machineQuantity),
        0,
      ),
    };
  });
  const ready = !!district && !!draft.manufacturerId && !!draft.lotSize && draft.firmLat != null;

  async function capture() {
    setBusy(true); setGpsErr('');
    try { const p = await getPosition(); update({ firmLat: p.lat, firmLng: p.lng }); }
    catch (e) { setGpsErr((e as Error).message); }
    finally { setBusy(false); }
  }

  return (
    <>
      {lookups.districts.length > 1 && (
        <div><Label>District</Label>
          <select className={inputCls} value={district?.id ?? ''} onChange={(e) => {
            const districtId = Number(e.target.value) || undefined;
            update({
              districtId,
              manufacturerId: undefined,
              intimation: { ...draft.intimation, districtId, manufacturerId: undefined, manufacturerName: '' },
            });
          }}>
            <option value="">Select…</option>
            {lookups.districts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </div>
      )}
      {district && (
        <Card>
          <div className="mb-1 font-semibold">Pre-qualified manufacturers by district</div>
          <table className="w-full text-xs"><thead><tr className="text-left text-slate-500"><th>District</th><th>No.</th><th>Manufacturers</th></tr></thead>
            <tbody><tr><td>{district.name}</td><td>{district.manufacturers.length}</td><td>{district.manufacturers.map((m) => m.name).join('; ')}</td></tr></tbody></table>
        </Card>
      )}
      {district && (
        <Card>
          <div className="mb-2 font-semibold">Machine bookings · {district.name}</div>
          {!bookings.length && <p className="mb-2 text-sm text-slate-500">No machine bookings are recorded for this district.</p>}
          {bookingGroups.map((group) => (
            <details key={group.manufacturer} className="border-t border-line py-2 first:border-0">
              <summary className="cursor-pointer text-sm font-semibold">
                {group.manufacturer} · {group.machines} booked machines · {group.bookings.length} booking records
              </summary>
              <div className="mt-2 overflow-x-auto">
                {!group.bookings.length && <p className="text-xs text-slate-500">No farmer bookings for this manufacturer.</p>}
                <table className="w-full text-xs">
                  <thead><tr className="text-left text-slate-500"><th className="pr-2">Farmer</th><th className="pr-2">CNIC</th><th className="pr-2">Machines</th><th>Status</th></tr></thead>
                  <tbody>{group.bookings.map((booking) => (
                    <tr key={booking.id} className="border-t border-line">
                      <td className="pr-2 py-1">{booking.farmerName}</td>
                      <td className="pr-2 py-1">{booking.farmerCnic}</td>
                      <td className="pr-2 py-1">{booking.machineQuantity}</td>
                      <td className="py-1 capitalize">{booking.status}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            </details>
          ))}
        </Card>
      )}
      <div><Label>Manufacturer (pre-qualified)</Label>
        <select className={inputCls} disabled={!district} value={draft.manufacturerId ?? ''} onChange={(e) => {
          const manufacturerId = Number(e.target.value) || undefined;
          const manufacturer = district?.manufacturers.find((item) => item.id === manufacturerId);
          update({
            districtId: district?.id,
            manufacturerId,
            intimation: {
              ...draft.intimation,
              districtId: district?.id,
              manufacturerId,
              manufacturerName: manufacturer?.name ?? '',
            },
          });
        }}>
          <option value="">Select…</option>
          {district?.manufacturers.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
      </div>
      {district && draft.manufacturerId && (
        <Card><div className="text-xs text-slate-500">Auto-filled</div><b>{district.name}</b>
          <div className="text-xs text-slate-500">{district.name} district · {district.division} division</div>
          <div className="text-xs text-slate-500">Convener: {district.convener}</div></Card>
      )}
      <div><Label>Size of lot offered</Label>
        <select className={inputCls} value={draft.lotSize ?? ''} onChange={(e) => {
          const lotSize = Number(e.target.value) || undefined;
          update({
            districtId: district?.id,
            lotSize,
            eligibility: { ...draft.eligibility, eligibleMachines: lotSize, ineligibleMachines: lotSize == null ? undefined : 0 },
          });
        }}>
          <option value="">Select…</option>
          {LOT_SIZES.map((n) => <option key={n}>{n}</option>)}
        </select>
      </div>
      <SoftBtn onClick={capture} disabled={busy} className="w-full">{busy ? 'Getting GPS…' : 'Capture GPS location of Firm'}</SoftBtn>
      {draft.firmLat != null && <div className="text-xs text-slate-500">GPS: {draft.firmLat.toFixed(5)}, {draft.firmLng!.toFixed(5)}</div>}
      {gpsErr && <Banner tone="danger">{gpsErr}</Banner>}
      <Actions onBack={back} onNext={() => {
        const manufacturer = district?.manufacturers.find((item) => item.id === draft.manufacturerId);
        update({
          districtId: district?.id,
          intimation: {
            ...draft.intimation,
            districtId: district?.id,
            manufacturerId: draft.manufacturerId,
            manufacturerName: manufacturer?.name ?? draft.intimation.manufacturerName,
          },
        });
        next();
      }} canNext={ready} />
    </>
  );
}
