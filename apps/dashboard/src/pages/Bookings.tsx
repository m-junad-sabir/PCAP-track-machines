import { FormEvent, useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';

type BookingStatus = 'booked' | 'allocated' | 'delivered' | 'cancelled';
interface District { id: number; name: string }
interface Manufacturer { id: number; name: string; districtId: number }
interface Booking {
  id: number; districtId: number; district: string; manufacturerId: number; manufacturer: string;
  farmerName: string; farmerCnic: string; machineQuantity: number; status: BookingStatus;
}

const STATUSES: BookingStatus[] = ['booked', 'allocated', 'delivered', 'cancelled'];
const EMPTY_FORM = {
  districtId: '', manufacturerId: '', farmerName: '', farmerCnic: '', machineQuantity: '1', status: 'booked' as BookingStatus,
};

export default function Bookings() {
  const [districts, setDistricts] = useState<District[]>([]);
  const [manufacturers, setManufacturers] = useState<Manufacturer[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [filterDistrict, setFilterDistrict] = useState('');
  const [editing, setEditing] = useState<Booking | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  async function load() {
    setError('');
    try {
      const [districtRows, manufacturerRows, bookingRows] = await Promise.all([
        api<District[]>('/meta/districts'),
        api<Manufacturer[]>('/meta/manufacturers'),
        api<Booking[]>('/bookings'),
      ]);
      setDistricts(districtRows);
      setManufacturers(manufacturerRows);
      setBookings(bookingRows);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, []);

  function reset() {
    setEditing(null);
    setForm(EMPTY_FORM);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    const body = {
      districtId: Number(form.districtId),
      manufacturerId: Number(form.manufacturerId),
      farmerName: form.farmerName.trim(),
      farmerCnic: form.farmerCnic.trim(),
      machineQuantity: Number(form.machineQuantity),
      status: form.status,
    };
    try {
      await api(editing ? `/bookings/${editing.id}` : '/bookings', {
        method: editing ? 'PATCH' : 'POST',
        json: body,
      });
      reset();
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  function edit(row: Booking) {
    setEditing(row);
    setForm({
      districtId: String(row.districtId),
      manufacturerId: String(row.manufacturerId),
      farmerName: row.farmerName,
      farmerCnic: row.farmerCnic,
      machineQuantity: String(row.machineQuantity),
      status: row.status,
    });
  }

  async function remove(row: Booking) {
    if (!window.confirm(`Delete the booking for ${row.farmerName}?`)) return;
    setError('');
    try {
      await api(`/bookings/${row.id}`, { method: 'DELETE' });
      if (editing?.id === row.id) reset();
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const visible = useMemo(
    () => bookings.filter((booking) => !filterDistrict || String(booking.districtId) === filterDistrict),
    [bookings, filterDistrict],
  );
  const activeMachineCount = visible.reduce(
    (sum, booking) => sum + (booking.status === 'cancelled' ? 0 : booking.machineQuantity),
    0,
  );
  const groups = useMemo(() => {
    const result = new Map<string, { district: string; manufacturer: string; machines: number; bookings: Booking[] }>();
    if (filterDistrict) {
      const districtName = districts.find((district) => String(district.id) === filterDistrict)?.name ?? '';
      for (const manufacturer of manufacturers.filter((row) => String(row.districtId) === filterDistrict)) {
        result.set(`${manufacturer.districtId}:${manufacturer.id}`, {
          district: districtName, manufacturer: manufacturer.name, machines: 0, bookings: [],
        });
      }
    }
    for (const booking of visible) {
      const key = `${booking.districtId}:${booking.manufacturerId}`;
      const group = result.get(key) ?? { district: booking.district, manufacturer: booking.manufacturer, machines: 0, bookings: [] };
      if (booking.status !== 'cancelled') group.machines += booking.machineQuantity;
      group.bookings.push(booking);
      result.set(key, group);
    }
    return [...result.entries()];
  }, [visible, filterDistrict, districts, manufacturers]);

  const availableManufacturers = manufacturers.filter((manufacturer) => String(manufacturer.districtId) === form.districtId);

  return (
    <div className="space-y-4">
      <section className="panel">
        <h2>Machine bookings</h2>
        <p className="muted mt-1 text-sm">Track booked machines and farmer allocations by district and manufacturer. Cancelled records remain visible but are excluded from machine totals.</p>
        {error && <p className="mt-3 text-sm text-red-700">{error}</p>}
      </section>
      <div className="two-column">
        <section className="panel">
          <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
            <div>
              <h3>District and manufacturer bookings</h3>
              <p className="muted text-sm">{visible.length} farmer booking records · {activeMachineCount} booked machines</p>
            </div>
            <select className="input" value={filterDistrict} onChange={(e) => setFilterDistrict(e.target.value)}>
              <option value="">All districts</option>
              {[...districts].sort((a, b) => a.name.localeCompare(b.name)).map((district) => (
                <option key={district.id} value={district.id}>{district.name}</option>
              ))}
            </select>
          </div>
          {loading && <p className="muted py-6 text-center">Loading bookings…</p>}
          {!loading && !groups.length && <p className="muted py-8 text-center">No machine bookings have been added.</p>}
          <div className="space-y-2">
            {groups.map(([key, group]) => (
              <details key={key} className="rounded-lg border border-slate-200 bg-white">
                <summary className="cursor-pointer px-3 py-2 font-semibold">
                  {group.district} · {group.manufacturer}
                  <span className="ml-2 text-sm font-normal text-slate-500">
                    {group.machines} booked machines · {group.bookings.length} booking records
                  </span>
                </summary>
                <div className="table-scroll px-2 pb-2">
                  <table className="dark-table">
                    <thead><tr><th>Farmer</th><th>CNIC</th><th>Machines</th><th>Status</th><th>Actions</th></tr></thead>
                    <tbody>{!group.bookings.length ? (
                      <tr><td colSpan={5} className="muted py-4 text-center">No farmer booking records for this manufacturer</td></tr>
                    ) : group.bookings.map((row) => (
                      <tr key={row.id}>
                        <td>{row.farmerName}</td><td>{row.farmerCnic}</td><td>{row.machineQuantity}</td>
                        <td className="capitalize">{row.status}</td>
                        <td className="flex gap-1">
                          <button className="secondary-button" onClick={() => edit(row)}>Edit</button>
                          <button className="danger-button" onClick={() => void remove(row)}>Delete</button>
                        </td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              </details>
            ))}
          </div>
        </section>
        <section className="panel">
          <h3>{editing ? 'Edit booking' : 'Add machine booking'}</h3>
          <form className="mt-3 space-y-3" onSubmit={(e) => void submit(e)}>
            <select
              className="input w-full"
              value={form.districtId}
              onChange={(e) => setForm({ ...form, districtId: e.target.value, manufacturerId: '' })}
              required
            >
              <option value="">District</option>
              {[...districts].sort((a, b) => a.name.localeCompare(b.name)).map((district) => (
                <option key={district.id} value={district.id}>{district.name}</option>
              ))}
            </select>
            <select
              className="input w-full"
              value={form.manufacturerId}
              onChange={(e) => setForm({ ...form, manufacturerId: e.target.value })}
              required
              disabled={!form.districtId}
            >
              <option value="">Manufacturer</option>
              {availableManufacturers.map((manufacturer) => (
                <option key={manufacturer.id} value={manufacturer.id}>{manufacturer.name}</option>
              ))}
            </select>
            <input className="input w-full" placeholder="Farmer name" value={form.farmerName} onChange={(e) => setForm({ ...form, farmerName: e.target.value })} required />
            <input className="input w-full" placeholder="Farmer CNIC" value={form.farmerCnic} onChange={(e) => setForm({ ...form, farmerCnic: e.target.value })} required />
            <label className="block text-sm">
              <span className="muted mb-1 block">Machine quantity</span>
              <input className="input w-full" type="number" min="1" step="1" value={form.machineQuantity} onChange={(e) => setForm({ ...form, machineQuantity: e.target.value })} required />
            </label>
            <label className="block text-sm">
              <span className="muted mb-1 block">Booking status</span>
              <select className="input w-full" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as BookingStatus })}>
                {STATUSES.map((status) => <option key={status} value={status}>{status[0].toUpperCase() + status.slice(1)}</option>)}
              </select>
            </label>
            <div className="flex gap-2">
              <button className="action-button" type="submit">{editing ? 'Save booking' : 'Add booking'}</button>
              {editing && <button className="secondary-button" type="button" onClick={reset}>Cancel</button>}
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}
