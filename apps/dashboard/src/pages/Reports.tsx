import { useEffect, useState } from 'react';
import { api, download } from '../lib/api';

type ReportTab = 'QIC summary' | 'DIC summary' | 'QIC progress' | 'DIC progress';
type ReportPeriod = 'weekly' | 'monthly' | 'quarterly';

interface ReportRow {
  periodStart: string;
  division: string;
  district: string;
  records: number;
  inspected: number;
  approved: number;
  submitted: number;
  underReview: number;
  flagged: number;
  deferred: number;
  reason: string;
}

function periodLabel(start: string, period: ReportPeriod) {
  const date = new Date(`${start}T00:00:00`);
  if (period === 'weekly') {
    return `Week of ${date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`;
  }
  if (period === 'monthly') {
    return date.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  }
  return `Q${Math.floor(date.getMonth() / 3) + 1} ${date.getFullYear()}`;
}

export default function Reports() {
  const [active, setActive] = useState<ReportTab>('QIC summary');
  const [period, setPeriod] = useState<ReportPeriod>('monthly');
  const [rows, setRows] = useState<ReportRow[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const tabs: ReportTab[] = ['QIC summary', 'DIC summary', 'QIC progress', 'DIC progress'];
  const isDic = active.startsWith('DIC');
  const isProgress = active.endsWith('progress');

  useEffect(() => {
    setLoading(true);
    setError('');
    api<ReportRow[]>(`/reports/summary?period=${period}&kind=${isDic ? 'dic' : 'qic'}`)
      .then(setRows)
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  }, [period, isDic]);

  const exportExcel = isDic ? '/dic/reports/dic.xlsx' : '/reports/qic.xlsx';
  const exportPdf = isDic ? '/dic/reports/dic.pdf' : '/reports/qic.pdf';
  const headers = isProgress || isDic
    ? ['Period', 'Division', 'District', 'Records', 'Submitted', 'Under review', 'Approved', 'Flagged']
    : ['Period', 'Division', 'District', 'Records', 'Inspected', 'Approved', 'Deferred', 'Reason'];

  return (
    <section className="panel">
      <div className="tabs">
        {tabs.map((tab) => <button key={tab} className={`tab ${active === tab ? 'active' : ''}`} onClick={() => setActive(tab)}>{tab}</button>)}
      </div>
      <div className="toolbar">
        <select className="select" value={period} onChange={(e) => setPeriod(e.target.value as ReportPeriod)}>
          <option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="quarterly">Quarterly</option>
        </select>
        <button className="action-button" onClick={() => download(exportExcel, `pcap-${isDic ? 'dic' : 'qic'}-report.xlsx`).catch((e: Error) => setError(e.message))}>Export Excel</button>
        <button className="secondary-button" onClick={() => download(exportPdf, `pcap-${isDic ? 'dic' : 'qic'}-report.pdf`).catch((e: Error) => setError(e.message))}>Export PDF</button>
      </div>
      {error && <p className="text-sm text-red-300" role="alert">{error}</p>}
      <p className="muted text-sm">{active} · {period[0].toUpperCase() + period.slice(1)}</p>
      <div className="table-scroll">
        <table className="dark-table mt-3">
          <thead><tr>{headers.map((header) => <th key={header}>{header}</th>)}</tr></thead>
          <tbody>
            {rows.map((row) => (
              <tr key={`${row.periodStart}-${row.division}-${row.district}`}>
                <td>{periodLabel(row.periodStart, period)}</td>
                <td>{row.division}</td>
                <td>{row.district}</td>
                <td>{row.records}</td>
                {isProgress || isDic ? (
                  <>
                    <td>{row.submitted}</td>
                    <td>{row.underReview}</td>
                    <td>{row.approved}</td>
                    <td>{row.flagged}</td>
                  </>
                ) : (
                  <>
                    <td>{row.inspected}</td>
                    <td>{row.approved}</td>
                    <td>{row.deferred}</td>
                    <td>{row.reason || '—'}</td>
                  </>
                )}
              </tr>
            ))}
            {!loading && !error && !rows.length && (
              <tr><td colSpan={headers.length} className="muted py-8 text-center">No records available for this report.</td></tr>
            )}
            {loading && (
              <tr><td colSpan={headers.length} className="muted py-8 text-center">Loading report…</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
