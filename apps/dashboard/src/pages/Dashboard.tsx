import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';

interface QicRow {
  id: string;
  status: string;
  decision: string;
  engineer: string;
  district: string;
  manufacturer: string;
}

const metricIcons = [
  'M4 7.5 12 3l8 4.5v9L12 21l-8-4.5v-9ZM12 12l8-4.5M12 12v9m0-9L4 7.5',
  'M12 3.5 5 6v5.5c0 4.5 3 7.5 7 9 4-1.5 7-4.5 7-9V6l-7-2.5ZM8.5 12l2.2 2.2 4.8-4.8',
  'M12 7v5l3 2m5-2a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z',
  'M5 12.5 9.5 17 19 7.5M12 3.5 5 6v5.5c0 4.5 3 7.5 7 9 4-1.5 7-4.5 7-9V6l-7-2.5Z',
  'M12 3.5 20 18H4L12 3.5Zm0 5.2v4.2m0 2.3v.1',
];

export default function Dashboard() {
  const [rows, setRows] = useState<QicRow[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api<QicRow[]>('/qic')
      .then(setRows)
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  const metrics = useMemo(() => [
    { value: rows.length, label: 'Machines tracked', detail: 'Programme portfolio' },
    { value: rows.filter((r) => r.status === 'approved').length, label: 'QIC inspected', detail: 'Quality inspection' },
    { value: rows.filter((r) => r.status === 'submitted' || r.status === 'under_review').length, label: 'Awaiting delivery', detail: 'Inspection in progress' },
    { value: rows.filter((r) => r.status === 'approved').length, label: 'DIC approved', detail: 'Approved records' },
    { value: rows.filter((r) => r.status === 'flagged' || r.decision === 'defer').length, label: 'Open discrepancies', detail: 'Flagged or deferred' },
  ], [rows]);

  const districts = useMemo(() => {
    const counts = rows.reduce<Record<string, number>>((result, row) => {
      const district = row.district?.trim() || 'Unassigned';
      result[district] = (result[district] ?? 0) + 1;
      return result;
    }, {});
    return Object.entries(counts)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 8);
  }, [rows]);
  const maxDistrictCount = districts[0]?.[1] ?? 1;

  return (
    <div className="dashboard-page">
      <section className="dashboard-heading">
        <div>
          <p className="eyebrow">PCAP · FIELD OPERATIONS</p>
          <h1>Operations overview</h1>
          <p className="dashboard-description">A clear view of machinery inspections and programme activity.</p>
        </div>
        <Link to="/map" className="dashboard-map-cta">
          <svg aria-hidden="true" viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.7">
            <path d="M3 5.5 7.5 3l5 2 4.5-2v11.5L12.5 17l-5-2L3 17V5.5Z" />
            <path d="M7.5 3v12m5-10v12" />
          </svg>
          Explore map
          <span aria-hidden="true">↗</span>
        </Link>
      </section>

      {error && <p className="dashboard-error" role="alert">{error}</p>}

      <section className="metric-grid" aria-label="Dashboard summary">
        {metrics.map((metric, index) => (
          <article key={metric.label} className={`metric-card metric-card-${index + 1}`}>
            <div className="metric-card-top">
              <span className="metric-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
                  <path d={metricIcons[index]} />
                </svg>
              </span>
              <span className="metric-index">0{index + 1}</span>
            </div>
            <strong>{loading ? '—' : metric.value.toLocaleString()}</strong>
            <span className="metric-label">{metric.label}</span>
            <span className="metric-detail">{metric.detail}</span>
          </article>
        ))}
      </section>

      <section className="dashboard-content-grid">
        <article className="panel dashboard-records-panel">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">MONITORING</p>
              <h2>Machine lifecycle</h2>
              <p className="panel-description">Inspection status across registered machinery.</p>
            </div>
            <Link to="/qic" className="panel-link">All QIC records <span aria-hidden="true">→</span></Link>
          </div>
          <div className="table-scroll">
            <table className="dark-table dashboard-table">
              <thead>
                <tr><th>Machine</th><th>Farmer</th><th>District</th><th>Firm</th><th>QIC status</th><th>DIC</th></tr>
              </thead>
              <tbody>
                {rows.slice(0, 12).map((row) => (
                  <tr key={row.id}>
                    <td><Link className="record-link" to={`/records/${row.id}`}>{row.id.slice(0, 8).toUpperCase()}</Link></td>
                    <td>—</td>
                    <td>{row.district || '—'}</td>
                    <td>{row.manufacturer || '—'}</td>
                    <td><span className={`status-pill status-${row.status.replace(/_/g, '-')}`}>{row.status.replace(/_/g, ' ')}</span></td>
                    <td>—</td>
                  </tr>
                ))}
                {!loading && !rows.length && (
                  <tr>
                    <td colSpan={6} className="dashboard-empty">
                      <span className="empty-mark" aria-hidden="true">—</span>
                      <span>{error ? 'Records could not be loaded.' : 'No records uploaded yet.'}</span>
                    </td>
                  </tr>
                )}
                {loading && (
                  <tr><td colSpan={6} className="dashboard-empty">Loading inspection records…</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </article>

        <article className="panel district-panel">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">DISTRIBUTION</p>
              <h2>Machines by district</h2>
              <p className="panel-description">Registered units in the leading districts.</p>
            </div>
          </div>
          {districts.length ? (
            <div className="district-list">
              {districts.map(([district, count], index) => (
                <div className="district-row" key={district}>
                  <div className="district-label">
                    <span className="district-rank">0{index + 1}</span>
                    <span className="district-name">{district}</span>
                    <span className="district-count">{count}</span>
                  </div>
                  <div className="district-track" role="img" aria-label={`${district}: ${count} machines`}>
                    <span style={{ width: `${(count / maxDistrictCount) * 100}%` }} />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="district-empty">{loading ? 'Loading district data…' : 'No district data available yet.'}</div>
          )}
          <Link to="/reports" className="district-footer">View programme reports <span aria-hidden="true">→</span></Link>
        </article>
      </section>
    </div>
  );
}
