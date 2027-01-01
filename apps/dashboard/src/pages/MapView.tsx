/**
 * ============================================================================
 *  PCAP Map View (Web GIS)
 * ============================================================================
 *  A single-file React component showing where machines were inspected.
 *
 *  What it does
 *    - Draws QIC (and later DIC) inspection points on a Leaflet map
 *    - Filters by district, tehsil, status, type and date; searches by text
 *    - Shows a status pie chart and a stacked "status by district" bar chart
 *    - Opens a side panel with the full record, photos and worksheet pages
 *
 *  Data sources (all through the authenticated API)
 *    GET /api/gis/locations   -> one GeoJSON point per QIC inspection
 *    GET /api/qic/:id         -> full record shown in the side panel
 *    GET /api/files/:id       -> photo / worksheet image (as a blob)
 *
 *  Libraries (install inside apps/dashboard)
 *    npm install leaflet chart.js
 *    npm install -D @types/leaflet
 *
 *  File layout (top to bottom)
 *    1. Configuration      4. Small helper functions
 *    2. Types              5. Sub-components (Thumb, DetailsPanel)
 *    3. Constants          6. MapView (state, effects, actions, render)
 *                          7. Styles (scoped to the .pg wrapper)
 * ============================================================================
 */
import Chart from 'chart.js/auto';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, apiBlob } from '../lib/api';

/* ============================================================================
 * 1. CONFIGURATION  - the only place you should need to edit for a new setup
 * ========================================================================== */
const CONFIG = {
  // GeoJSON boundary layers. Set a URL to "" to skip that layer.
  PROVINCE_URL: 'https://www.arcgis.com/sharing/rest/content/items/1d46e9fd0f204a3e807b6fe590b8b9c3/data',
  DISTRICT_URL: 'https://www.arcgis.com/sharing/rest/content/items/ad5ee4c2b3204f9782cb120a42189b5e/data',
  TEHSIL_URL: 'https://www.arcgis.com/sharing/rest/content/items/1d7abd98714741ff9b996c7f79415da3/data',

  // Property names inside those boundary files (used to match a district / tehsil by name)
  DISTRICT_NAME_FIELD: 'District',
  TEHSIL_NAME_FIELD: 'TEHSIL',
  TEHSIL_DISTRICT_FIELD: 'DISTRICT', // the district a tehsil belongs to

  // Default map view (Punjab)
  CENTER: [31.1, 72.7] as [number, number],
  ZOOM: 7,
};

/* ============================================================================
 * 2. TYPES
 * ========================================================================== */

/** The three statuses shown on the map, with their pin / chart colours. */
const STATUS = { Approved: '#208644', Deferred: '#c0392b', Pending: '#e0a020' } as const;
type Status = keyof typeof STATUS;
const STATUS_KEYS = Object.keys(STATUS) as Status[];

/** One point on the map (one inspection at one location). */
interface Pt {
  id: string;                    // inspection id (UUID)
  type: 'QIC' | 'DIC';           // QIC = at the firm, DIC = at the farmer
  status: Status;
  date: string;                  // YYYY-MM-DD, used by the date filter
  ll: [number, number];          // [latitude, longitude]
  district: string;
  tehsil: string;
  manufacturer: string;
  engineer: string;
  lotSize: number | null;
  certificateNo: string;
  inside: boolean | null;        // inside its district boundary? null = unknown (no boundary loaded)
}

/** Values of the filter bar. An empty string means "no filter". */
interface Filters {
  dist: string;
  teh: string;
  st: string;                    // status
  ty: string;                    // QIC / DIC
  from: string;                  // date range start (YYYY-MM-DD)
  to: string;                    // date range end   (YYYY-MM-DD)
}
const EMPTY_FILTERS: Filters = { dist: '', teh: '', st: '', ty: '', from: '', to: '' };

/* ============================================================================
 * 3. CONSTANTS
 * ========================================================================== */

/** Names of the 8 mandatory QIC photos, in slot order (slot 1 = first name). */
const PHOTO_LABELS = [
  'Sign board of firm',
  'Machine with tracker under mast frame',
  'UID plate with FE signature',
  'Punched 7-digit code',
  'Decoded UID-plate QR',
  'Decoded tracker QR (farmer, CNIC, implement)',
  'Decoded tracker QR (location)',
  'QIC members with manufacturer',
];

/* ============================================================================
 * 4. SMALL HELPER FUNCTIONS (pure - no React, no map)
 * ========================================================================== */

/** Unique key for a point. The same inspection id could exist as both a QIC and a DIC point. */
const keyOf = (p: Pt) => `${p.type}:${p.id}`;

/** Compare two names ignoring case and surrounding spaces ("FAISALABAD " == "Faisalabad"). */
const same = (a: unknown, b: unknown) =>
  String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();

/** Escape text before putting it inside HTML (used for Leaflet popups, which take an HTML string). */
const escapeHtml = (v: unknown) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/**
 * Convert the API's record state into one of the three map statuses.
 *   Deferred -> the lot was deferred, or the Lead flagged it for re-inspection
 *   Approved -> the Lead approved it
 *   Pending  -> everything else (submitted / under review)
 */
function toStatus(recordStatus: string, decision: string): Status {
  if (decision === 'defer' || recordStatus === 'flagged') return 'Deferred';
  if (recordStatus === 'approved') return 'Approved';
  return 'Pending';
}

/** Build the teardrop pin: coloured by status, with a Q or D letter inside. */
function pinIcon(status: Status, type: string, selected = false) {
  const color = STATUS[status] || '#888';
  return L.divIcon({
    className: 'pg-pin' + (selected ? ' sel' : ''), // 'sel' adds a glow (see styles)
    iconSize: [28, 38],
    iconAnchor: [14, 37],   // the tip of the pin sits exactly on the coordinate
    popupAnchor: [0, -32],
    html:
      `<svg width="28" height="38" viewBox="0 0 28 38">` +
      `<path d="M14 1C6.8 1 1 6.7 1 13.8 1 23.5 14 37 14 37s13-13.5 13-23.2C27 6.7 21.2 1 14 1z" fill="${color}" stroke="#fff" stroke-width="2"/>` +
      `<circle cx="14" cy="14" r="8" fill="#fff"/>` +
      `<text x="14" y="18.5" text-anchor="middle" font-size="12" font-weight="700" font-family="sans-serif" fill="${color}">${type[0]}</text>` +
      `</svg>`,
  });
}

/** Return only the points that match every active filter. */
function applyFilters(points: Pt[], f: Filters): Pt[] {
  return points.filter(
    (p) =>
      (!f.dist || same(p.district, f.dist)) &&
      (!f.teh || same(p.tehsil, f.teh)) &&
      (!f.st || p.status === f.st) &&
      (!f.ty || p.type === f.ty) &&
      (!f.from || (p.date && p.date >= f.from)) &&
      (!f.to || (p.date && p.date <= f.to)),
  );
}

/* ============================================================================
 * 5. SUB-COMPONENTS
 * ========================================================================== */

/** One row of a details table. Shows an em dash when the value is missing. */
const Row = ({ k, v }: { k: string; v: unknown }) => (
  <tr>
    <td>{k}</td>
    <td>{(v as React.ReactNode) ?? '—'}</td>
  </tr>
);

/**
 * Thumbnail button for a photo or worksheet page.
 * Images are protected by login, so a plain <img src="/api/files/.."> would be refused.
 * Instead we fetch the file with the auth header and show it from a temporary blob URL.
 */
function Thumb({ id, caption, onOpen }: { id: string; caption: string; onOpen: (src: string, caption: string) => void }) {
  const [src, setSrc] = useState('');

  useEffect(() => {
    let blobUrl = '';
    let cancelled = false;
    apiBlob(`/files/${id}`)
      .then((blob) => {
        if (cancelled) return;
        blobUrl = URL.createObjectURL(blob);
        setSrc(blobUrl);
      })
      .catch(() => {}); // a missing image just leaves an empty tile
    return () => {
      cancelled = true;
      if (blobUrl) URL.revokeObjectURL(blobUrl); // free the memory when the tile disappears
    };
  }, [id]);

  return (
    <button title={caption} onClick={() => src && onOpen(src, caption)}>
      {src && <img src={src} alt={caption} />}
    </button>
  );
}

/** The slide-out panel content for the selected point. */
function DetailsPanel({
  sel,
  detail,
  onOpenImage,
}: {
  sel?: Pt;                                         // the selected map point (summary data)
  detail: any;                                      // the full record from /api/qic/:id (null while loading)
  onOpenImage: (src: string, caption: string) => void;
}) {
  if (!sel) return <p className="note">Click a machine pin or search to see its attributes and photos.</p>;

  // Split attachments by evidence type, and list any certificate mismatches
  const photos = detail?.attachments?.filter((a: any) => a.kind === 'photo') ?? [];
  const sheets = detail?.attachments?.filter((a: any) => a.kind === 'worksheet') ?? [];
  const certificateImages = detail?.attachments?.filter((a: any) => a.kind === 'certificate') ?? [];
  const mismatches = Object.entries(detail?.certCheck ?? {}).filter(([, v]) => v !== 'match');

  return (
    <>
      <h4 style={{ marginTop: 0 }}>
        {sel.manufacturer} <span className={`tag ${sel.status}`}>{sel.status}</span>
      </h4>

      {sel.inside === false && <div className="flag">Location is OUTSIDE the {sel.district} district boundary.</div>}
      {!detail && <p className="note">Loading record…</p>}

      {detail && (
        <>
          {/* ---- Inspection summary ---- */}
          <table>
            <tbody>
              <Row k="Engineer" v={detail.engineer} />
              <Row k="District" v={detail.district} />
              <Row k="Division" v={detail.division} />
              <Row k="Tehsil" v={detail.certificate?.tehsil} />
              <Row k="Lot size" v={detail.lotSize} />
              <Row k="Committee decision" v={detail.decision} />
              {detail.districtCertificates?.length
                ? detail.districtCertificates.map((entry: any) => (
                  <Row key={entry.districtId} k={`QIC certificate · ${entry.district}`} v={entry.certificateNo} />
                ))
                : <Row k="QIC certificate #" v={detail.certificateNo} />}
              <Row k="Intimation" v={detail.intimation?.method} />
              <Row k="Letter / notice date" v={detail.intimation?.letterDate} />
              <Row k="Meeting / inspection date" v={detail.intimation?.meetingDate} />
              <Row k="Intimation manufacturer" v={detail.intimation?.manufacturerName} />
              <Row k="Firm GPS" v={detail.lat != null ? `${detail.lat.toFixed(5)}, ${detail.lng.toFixed(5)}` : null} />
              <Row k="Submitted" v={new Date(detail.submittedAt).toLocaleString('en-GB')} />
              <Row k="Record status" v={detail.status} />
              {detail.signoff?.deferReason && <Row k="Defer reason" v={detail.signoff.deferReason} />}
              {detail.reviewRemarks && <Row k="Review remarks" v={detail.reviewRemarks} />}
            </tbody>
          </table>

          {/* ---- Certificate that the engineer cross-checked ---- */}
          {detail.certificate && (
            <>
              <h4>Certificate</h4>
              <table>
                <tbody>
                  <Row k="Allottee" v={detail.certificate.allottee_name} />
                  <Row k="CNIC" v={detail.certificate.cnic} />
                  <Row
                    k="Unique ID"
                    v={detail.certificate.uniqueId ?? detail.certificate.unique_id ?? detail.certificate.machine_id}
                  />
                  <Row k="Tracker IMEI" v={detail.certificate.imei} />
                </tbody>
              </table>
              <p className={mismatches.length ? 'flag' : 'note'}>
                {mismatches.length ? `${mismatches.length} certificate mismatch(es)` : 'All certificate sources matched'}
              </p>
            </>
          )}

          {/* ---- Evidence ---- */}
          <h4>QIC inspection photos ({photos.length} across {Math.ceil(photos.length / 8)} machine set(s))</h4>
          {photos.length ? (
            <div className="photos">
              {photos.map((a: any) => {
                const photoIndex = (a.slot - 1) % PHOTO_LABELS.length;
                const machineNumber = Math.floor((a.slot - 1) / PHOTO_LABELS.length) + 1;
                return (
                  <Thumb key={a.id} id={a.id} caption={`Machine ${machineNumber} · photo ${photoIndex + 1}: ${PHOTO_LABELS[photoIndex]}`} onOpen={onOpenImage} />
                );
              })}
            </div>
          ) : (
            <p className="note">No QIC photos yet.</p>
          )}

          <h4>Worksheet ({sheets.length} page{sheets.length === 1 ? '' : 's'})</h4>
          {sheets.length ? (
            <div className="photos">
              {sheets.map((a: any) => (
                <Thumb key={a.id} id={a.id} caption={`Worksheet page ${a.slot}`} onOpen={onOpenImage} />
              ))}
            </div>
          ) : (
            <p className="note">No worksheet uploaded yet.</p>
          )}

          <h4>Uploaded QIC certificate image ({certificateImages.length})</h4>
          {certificateImages.length ? (
            <div className="photos">
              {certificateImages.map((a: any) => (
                <Thumb key={a.id} id={a.id} caption="Uploaded QIC certificate" onOpen={onOpenImage} />
              ))}
            </div>
          ) : (
            <p className="note">No certificate image uploaded.</p>
          )}

          <h4>Delivery (DIC)</h4>
          <p className="note">DIC inspections are added in the next phase.</p>

          <p style={{ marginTop: 12 }}>
            <Link to={`/records/${sel.id}`} className="lnk">Open full record to review →</Link>
          </p>
        </>
      )}
    </>
  );
}

/* ============================================================================
 * 6. MAPVIEW - the page component
 * ========================================================================== */
export default function MapView() {
  /* --------------------------------------------------------------------------
   * 6.1  REFS - things that must survive re-renders but don't trigger one
   *      (the Leaflet map, its layer groups and the two Chart.js charts)
   * ------------------------------------------------------------------------ */
  const mapEl = useRef<HTMLDivElement>(null);          // <div> that Leaflet draws into
  const pieEl = useRef<HTMLCanvasElement>(null);       // <canvas> for the pie chart
  const barEl = useRef<HTMLCanvasElement>(null);       // <canvas> for the bar chart

  const mapRef = useRef<L.Map | null>(null);
  const qicGroup = useRef<L.LayerGroup | null>(null);  // holds the QIC pins currently shown
  const dicGroup = useRef<L.LayerGroup | null>(null);  // holds the DIC pins currently shown
  const boundaries = useRef<{ province?: L.GeoJSON; district?: L.GeoJSON; tehsil?: L.GeoJSON }>({});

  const pieChart = useRef<Chart | null>(null);
  const barChart = useRef<Chart | null>(null);
  const needsFirstFit = useRef(true);                  // zoom to the data only once, on first load

  /* --------------------------------------------------------------------------
   * 6.2  STATE
   * ------------------------------------------------------------------------ */
  // Counters that change when something asynchronous finishes, so effects can re-run
  const [mapReady, setMapReady] = useState(0);         // +1 each time the Leaflet map is created
  const [boundaryVersion, setBoundaryVersion] = useState(0); // +1 each time a boundary file finishes loading

  // Data
  const [points, setPoints] = useState<Pt[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Filter bar + search box
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [query, setQuery] = useState('');
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);

  // Selection / side panel
  const [selectedKey, setSelectedKey] = useState('');
  const [panelOpen, setPanelOpen] = useState(false);
  const [detail, setDetail] = useState<any>(null);     // full record of the selected point
  const [lightbox, setLightbox] = useState<{ src: string; caption: string } | null>(null);
  const [fullscreen, setFullscreen] = useState(false);

  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const root = document.getElementById('root');
    const previous = {
      htmlOverflow: html.style.overflow,
      bodyOverflow: body.style.overflow,
      rootOverflow: root?.style.overflow ?? '',
      bodyWidth: body.style.width,
      rootWidth: root?.style.width ?? '',
      bodyHeight: body.style.height,
      rootHeight: root?.style.height ?? '',
    };

    html.style.overflow = 'hidden';
    body.style.overflow = 'hidden';
    body.style.width = '100vw';
    body.style.height = '100vh';
    if (root) {
      root.style.overflow = 'hidden';
      root.style.width = '100vw';
      root.style.height = '100vh';
    }

    return () => {
      html.style.overflow = previous.htmlOverflow;
      body.style.overflow = previous.bodyOverflow;
      body.style.width = previous.bodyWidth;
      body.style.height = previous.bodyHeight;
      if (root) {
        root.style.overflow = previous.rootOverflow;
        root.style.width = previous.rootWidth;
        root.style.height = previous.rootHeight;
      }
    };
  }, []);

  useEffect(() => {
    const syncFullscreen = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', syncFullscreen);
    return () => document.removeEventListener('fullscreenchange', syncFullscreen);
  }, []);

  async function toggleFullscreen() {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
    } else {
      await document.documentElement.requestFullscreen();
    }
  }

  /* --------------------------------------------------------------------------
   * 6.3  DATA LOADING
   * ------------------------------------------------------------------------ */

  /** Fetch all inspection locations and convert the GeoJSON features into our Pt objects. */
  async function loadPoints() {
    setLoading(true);
    setError('');
    try {
      const geo = await api('/gis/locations');
      setPoints(
        geo.features.map((feature: any): Pt => {
          const p = feature.properties;
          const [lng, lat] = feature.geometry.coordinates; // GeoJSON order is [lng, lat]
          return {
            id: p.id,
            type: 'QIC', // only QIC exists today; DIC points will be added in the DIC phase
            status: toStatus(p.status, p.decision),
            date: p.date ?? '',
            ll: [lat, lng],
            district: p.district ?? '',
            tehsil: p.tehsil ?? '',
            manufacturer: p.manufacturer ?? '',
            engineer: p.engineer ?? '',
            lotSize: p.lotSize ?? null,
            certificateNo: p.certificateNo ?? '',
            inside: p.insideDistrict ?? null,
          };
        }),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { void loadPoints(); }, []);

  /* --------------------------------------------------------------------------
   * 6.4  DERIVED DATA - recalculated from state, never stored
   * ------------------------------------------------------------------------ */

  /** One Leaflet marker per point. Built in memory here; added to the map in effect E4. */
  const markers = useMemo(() => {
    const byKey = new Map<string, L.Marker>();
    points.forEach((p) => {
      const marker = L.marker(p.ll, { icon: pinIcon(p.status, p.type), title: p.manufacturer });

      // Small popup on the map pin
      marker.bindPopup(
        () =>
          `<b>${escapeHtml(p.manufacturer)}</b><br>${escapeHtml(p.engineer)} · ${escapeHtml(p.district)}<br>` +
          `${p.type}: <span class="tag ${p.status}">${p.status}</span>` +
          (p.inside === false ? '<br><span style="color:#c0392b">Outside district boundary</span>' : ''),
      );
      // Clicking a pin also opens the details panel
      marker.on('click', () => { setSelectedKey(keyOf(p)); setPanelOpen(true); });

      byKey.set(keyOf(p), marker);
    });
    return byKey;
  }, [points]);

  const filtered = useMemo(() => applyFilters(points, filters), [points, filters]);

  // Dropdown options come from the data itself
  const districtOptions = useMemo(
    () => [...new Set(points.map((p) => p.district).filter(Boolean))].sort(),
    [points],
  );
  const tehsilOptions = useMemo(
    () => (filters.dist
      ? [...new Set(points.filter((p) => same(p.district, filters.dist)).map((p) => p.tehsil).filter(Boolean))].sort()
      : []),
    [points, filters.dist],
  );

  const selected = points.find((p) => keyOf(p) === selectedKey);

  /** Search-box suggestions: at least 2 characters, up to 12 matches. */
  const suggestions = useMemo(() => {
    const text = query.trim().toLowerCase();
    if (text.length < 2) return [];
    return points
      .filter((p) => [p.id, p.manufacturer, p.engineer, p.certificateNo, p.district, p.tehsil].some((v) => String(v).toLowerCase().includes(text)))
      .slice(0, 12);
  }, [query, points]);

  /* --------------------------------------------------------------------------
   * 6.5  EFFECTS
   *      E1  create the map (once)             E5  highlight the selected pin
   *      E2  load boundary layers (inside E1)  E6  zoom to the data on first load
   *      E3  create the charts (once)          E7  show tehsil boundaries of a district
   *      E4  show only filtered pins           E8  update the charts
   *                                            E9  load the selected record
   *                                            E10 resize the map after panel toggle
   * ------------------------------------------------------------------------ */

  // E1 + E2: create the Leaflet map once, and load the boundary files into it.
  useEffect(() => {
    // React dev-mode mounts, unmounts and re-mounts components. "cancelled" stops a slow
    // download from touching a map that has already been removed.
    let cancelled = false;

    const map = L.map(mapEl.current!, { zoomControl: true }).setView(CONFIG.CENTER, CONFIG.ZOOM);

    // Base maps
    const osm = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);
    const satellite = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
      maxZoom: 19, attribution: 'Imagery &copy; Esri',
    });
    L.control.scale({ imperial: false }).addTo(map);

    // Layer groups that hold the pins; the layer switcher can show / hide them
    const qic = L.layerGroup().addTo(map);
    const dic = L.layerGroup().addTo(map);
    const layerSwitcher = L.control.layers(
      { OpenStreetMap: osm, 'Satellite (Esri)': satellite },
      { 'QIC points (at firm)': qic, 'DIC points (at farmer)': dic },
      { collapsed: false, position: 'topright' },
    ).addTo(map);

    // Legend (bottom right)
    const legend = new L.Control({ position: 'bottomright' });
    legend.onAdd = () => {
      const box = L.DomUtil.create('div', 'pg-legend');
      box.innerHTML =
        '<b>Machine status</b>' +
        Object.entries(STATUS).map(([name, color]) => `<div><i style="background:${color}"></i>${name}</div>`).join('') +
        '<b>Pin label</b><div>Q = QIC · D = DIC</div>' +
        '<b>Boundaries</b>' +
        '<div><span class="ln" style="border-color:#e00"></span>Province</div>' +
        '<div><span class="ln" style="border-color:#000"></span>District / Tehsil</div>';
      return box;
    };
    legend.addTo(map);

    // Publish the map to the rest of the component
    mapRef.current = map;
    qicGroup.current = qic;
    dicGroup.current = dic;
    boundaries.current = {};
    setMapReady((n) => n + 1);

    /** Download one boundary GeoJSON file and add it as an outline-only overlay. */
    async function loadBoundary(key: 'province' | 'district' | 'tehsil', url: string, style: L.PathOptions, label: string) {
      if (!url) return;
      try {
        const response = await fetch(url);
        if (!response.ok) throw new Error(String(response.status));
        const geojson = await response.json();
        if (cancelled) return;

        const layer = L.geoJSON(geojson, { style: { ...style, fill: false }, interactive: false });
        boundaries.current[key] = layer;
        if (key !== 'tehsil') layer.addTo(map);  // tehsils stay hidden until a district is chosen
        layerSwitcher.addOverlay(layer, label);
        layer.bringToBack();                      // keep outlines underneath the pins
        setBoundaryVersion((n) => n + 1);
      } catch (e) {
        console.warn(`[MapView] ${label} failed to load`, e); // the map still works without boundaries
      }
    }
    void loadBoundary('province', CONFIG.PROVINCE_URL, { color: '#e00000', weight: 2.5 }, 'Province boundary');
    void loadBoundary('district', CONFIG.DISTRICT_URL, { color: '#000', weight: 1.2 }, 'District boundaries');
    void loadBoundary('tehsil', CONFIG.TEHSIL_URL, { color: '#000', weight: 0.8 }, 'Tehsil boundaries');

    // Cleanup when the page is left
    return () => {
      cancelled = true;
      map.remove();
      mapRef.current = null;
      qicGroup.current = null;
      dicGroup.current = null;
      boundaries.current = {};
    };
  }, []);

  // E3: create the two charts once (empty); E8 fills them with data.
  useEffect(() => {
    pieChart.current = new Chart(pieEl.current!, {
      type: 'pie',
      data: {
        labels: STATUS_KEYS,
        datasets: [{ data: [0, 0, 0], backgroundColor: STATUS_KEYS.map((s) => STATUS[s]), borderColor: '#fff' }],
      },
      options: { maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } } },
    });
    barChart.current = new Chart(barEl.current!, {
      type: 'bar',
      data: { labels: [], datasets: [] },
      options: {
        maintainAspectRatio: false,
        scales: { x: { stacked: true }, y: { stacked: true, beginAtZero: true, ticks: { precision: 0 } } },
        plugins: { legend: { position: 'bottom' } },
      },
    });
    return () => {
      pieChart.current?.destroy();
      barChart.current?.destroy();
      pieChart.current = null;
      barChart.current = null;
    };
  }, []);

  // E4: put only the pins that pass the filters onto the map.
  useEffect(() => {
    if (!qicGroup.current || !dicGroup.current) return;
    qicGroup.current.clearLayers();
    dicGroup.current.clearLayers();
    filtered.forEach((p) => {
      const group = p.type === 'QIC' ? qicGroup.current! : dicGroup.current!;
      group.addLayer(markers.get(keyOf(p))!);
    });
  }, [mapReady, filtered, markers]);

  // E5: give the selected pin a glow, and remove it from the previous one.
  useEffect(() => {
    points.forEach((p) => markers.get(keyOf(p))?.setIcon(pinIcon(p.status, p.type, keyOf(p) === selectedKey)));
  }, [selectedKey, markers, points]);

  // E6: the first time data arrives, zoom the map so that every pin is visible.
  useEffect(() => {
    if (!mapRef.current || !points.length || !needsFirstFit.current) return;
    needsFirstFit.current = false;
    mapRef.current.fitBounds(points.map((p) => p.ll), { padding: [40, 40], maxZoom: 11 });
  }, [mapReady, points]);

  // E7: when a district is chosen, show only that district's tehsil outlines.
  useEffect(() => {
    const tehsilLayer = boundaries.current.tehsil;
    const map = mapRef.current;
    if (!tehsilLayer || !map || !filters.dist) return;
    map.addLayer(tehsilLayer);
    tehsilLayer.setStyle((feature?: any) => ({
      opacity: same(feature?.properties?.[CONFIG.TEHSIL_DISTRICT_FIELD], filters.dist) ? 1 : 0, // hide other districts' tehsils
    }));
  }, [filters.dist, boundaryVersion, mapReady]);

  // E8: refresh both charts whenever the filtered list changes.
  useEffect(() => {
    if (!pieChart.current || !barChart.current) return;

    // Pie: total count per status
    pieChart.current.data.datasets[0].data = STATUS_KEYS.map((s) => filtered.filter((p) => p.status === s).length);
    pieChart.current.update();

    // Bar: one stacked column per district, one colour per status
    const districts = [...new Set(filtered.map((p) => p.district))].sort();
    barChart.current.data.labels = districts;
    barChart.current.data.datasets = STATUS_KEYS.map((s) => ({
      label: s,
      backgroundColor: STATUS[s],
      data: districts.map((d) => filtered.filter((p) => p.district === d && p.status === s).length),
    }));
    barChart.current.update();
  }, [filtered, mapReady]);

  // E9: when a pin is selected, fetch its full record for the side panel.
  useEffect(() => {
    setDetail(null);
    if (!selected || selected.type !== 'QIC') return;
    let cancelled = false;
    api('/qic/' + selected.id)
      .then((record) => { if (!cancelled) setDetail(record); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [selectedKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // E10: after the side panel slides open / closed, tell Leaflet its container changed size.
  useEffect(() => {
    const timer = setTimeout(() => mapRef.current?.invalidateSize(), 220);
    return () => clearTimeout(timer);
  }, [panelOpen]);

  /* --------------------------------------------------------------------------
   * 6.6  ACTIONS - called by the buttons and dropdowns
   * ------------------------------------------------------------------------ */

  /**
   * Move the map to the chosen tehsil / district.
   * Prefers the real boundary polygon; falls back to the pins; with no district it resets the view.
   */
  function zoomToFilters(next: Filters) {
    const map = mapRef.current;
    if (!map) return;

    let polygons: L.Layer[] | null = null;
    if (next.teh && boundaries.current.tehsil) {
      polygons = boundaries.current.tehsil.getLayers().filter((layer: any) =>
        same(layer.feature?.properties?.[CONFIG.TEHSIL_NAME_FIELD], next.teh) &&
        same(layer.feature?.properties?.[CONFIG.TEHSIL_DISTRICT_FIELD], next.dist));
    } else if (next.dist && boundaries.current.district) {
      polygons = boundaries.current.district.getLayers().filter((layer: any) =>
        same(layer.feature?.properties?.[CONFIG.DISTRICT_NAME_FIELD], next.dist));
    }
    if (polygons?.length) {
      map.fitBounds(L.featureGroup(polygons).getBounds(), { padding: [20, 20] });
      return;
    }

    // No polygon available: fit to the pins instead
    const coordinates = applyFilters(points, next).map((p) => p.ll);
    if (next.dist && coordinates.length) map.fitBounds(coordinates, { padding: [40, 40], maxZoom: 11 });
    else if (!next.dist) map.setView(CONFIG.CENTER, CONFIG.ZOOM);
  }

  const chooseDistrict = (value: string) => {
    const next = { ...filters, dist: value, teh: '' }; // changing the district clears the tehsil
    setFilters(next);
    zoomToFilters(next);
  };
  const chooseTehsil = (value: string) => {
    const next = { ...filters, teh: value };
    setFilters(next);
    zoomToFilters(next);
  };
  /** Handler factory for the simple filters (status, type, dates). */
  const onFilterChange = (key: keyof Filters) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setFilters({ ...filters, [key]: e.target.value });

  /** Clear everything, return to the default view, and reload fresh data. */
  function resetAll() {
    setQuery('');
    setFilters(EMPTY_FILTERS);
    setSelectedKey('');
    zoomToFilters(EMPTY_FILTERS);
    void loadPoints();
  }

  /** Jump to a search result: clear filters if it is hidden, fly there, open its popup and panel. */
  function goTo(p: Pt) {
    setSuggestionsOpen(false);
    setQuery(p.manufacturer);
    if (!filtered.includes(p)) setFilters(EMPTY_FILTERS);
    setSelectedKey(keyOf(p));
    setPanelOpen(true);

    const map = mapRef.current;
    if (!map) return;
    map.flyTo(p.ll, 13);
    map.once('moveend', () => markers.get(keyOf(p))?.openPopup()); // open the popup once the flight ends
  }

  /* --------------------------------------------------------------------------
   * 6.7  RENDER
   * ------------------------------------------------------------------------ */
  return (
    <div className="pg">
      <style>{CSS}</style>

      {/* ---------- Top bar: title + search + filters ---------- */}
      <header className="top">
        <div className="brand">
          <b>PCAP Farm Machinery · Map View</b>
          <span>Super Seeder · live data{loading ? ' · loading…' : ''}</span>
        </div>

        <div className="bar">
          {/* Search box with suggestion list */}
          <div className="search">
            <input
              type="search"
              placeholder="Search firm, engineer, certificate #, district"
              autoComplete="off"
              value={query}
              onChange={(e) => { setQuery(e.target.value); setSuggestionsOpen(true); }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && suggestions[0]) goTo(suggestions[0]);
                if (e.key === 'Escape') setSuggestionsOpen(false);
              }}
              onBlur={() => setTimeout(() => setSuggestionsOpen(false), 150)} // delay so a click on a suggestion still registers
            />
            {suggestionsOpen && query.trim().length >= 2 && (
              <ul className="sug">
                {suggestions.map((p) => (
                  <li key={keyOf(p)} onMouseDown={() => goTo(p)}>
                    <b>{p.manufacturer}</b> · {p.engineer}
                    <br />
                    <small>{p.district}{p.certificateNo && ` · Cert #${p.certificateNo}`}</small>
                  </li>
                ))}
                {!suggestions.length && <li><small>No match</small></li>}
              </ul>
            )}
          </div>

          {/* Filters */}
          <select title="District" value={filters.dist} onChange={(e) => chooseDistrict(e.target.value)}>
            <option value="">All districts</option>
            {districtOptions.map((d) => <option key={d}>{d}</option>)}
          </select>

          <select title="Tehsil" value={filters.teh} disabled={!filters.dist || !tehsilOptions.length} onChange={(e) => chooseTehsil(e.target.value)}>
            <option value="">All tehsils</option>
            {tehsilOptions.map((t) => <option key={t}>{t}</option>)}
          </select>

          <select title="Status" value={filters.st} onChange={onFilterChange('st')}>
            <option value="">All statuses</option>
            {STATUS_KEYS.map((s) => <option key={s}>{s}</option>)}
          </select>

          <select title="Inspection type" value={filters.ty} onChange={onFilterChange('ty')}>
            <option value="">QIC + DIC</option>
            <option>QIC</option>
            <option>DIC</option>
          </select>

          <label>From <input type="date" value={filters.from} onChange={onFilterChange('from')} /></label>
          <label>To <input type="date" value={filters.to} onChange={onFilterChange('to')} /></label>

          <button className="btn alt" onClick={resetAll}>Reset</button>
          <button className="btn alt" onClick={toggleFullscreen}>
            {fullscreen ? 'Exit full screen' : 'Full screen'}
          </button>
        </div>
      </header>

      <div className="wrap">
        {/* ---------- Left: map + charts ---------- */}
        <main>
          {error && <div className="flag">Could not load locations: {error}</div>}
          {!loading && !error && !points.length && (
            <div className="note">No inspections with a GPS location yet. Submit a QIC from the field app first.</div>
          )}

          <div className="pgmap" ref={mapEl} />

          <div className="charts">
            <div className="card">
              <h3>Overall status <small>({filtered.length} records)</small></h3>
              <div className="cv"><canvas ref={pieEl} /></div>
            </div>
            <div className="card">
              <h3>Status by district</h3>
              <div className="cv"><canvas ref={barEl} /></div>
            </div>
          </div>
        </main>

        {/* ---------- Right: details panel (slides in and out) ---------- */}
        <aside className={panelOpen ? '' : 'closed'}>
          <button className="tgl" title="Toggle details panel" onClick={() => setPanelOpen(!panelOpen)}>‹</button>
          <div className="ph">
            <b>Feature details</b>
            <button className="x" title="Close" onClick={() => setPanelOpen(false)}>×</button>
          </div>
          <div className="det">
            <DetailsPanel sel={selected} detail={detail} onOpenImage={(src, caption) => setLightbox({ src, caption })} />
          </div>
        </aside>
      </div>

      {/* ---------- Full-screen photo viewer ---------- */}
      {lightbox && (
        <div className="lb" onClick={(e) => { if ((e.target as HTMLElement).tagName !== 'IMG') setLightbox(null); }}>
          <button className="x" title="Close" onClick={() => setLightbox(null)}>×</button>
          <img src={lightbox.src} alt={lightbox.caption} />
          <p>{lightbox.caption}</p>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
 * 7. STYLES
 *    Every rule starts with ".pg" so nothing here can affect the rest of the
 *    dashboard (which uses Tailwind). Colours are CSS variables set on .pg.
 * ========================================================================== */
const CSS = `
/* ---- Wrapper + colour variables ---- */
.pg {
  --p: #10478f;      /* primary blue (header) */
  --s: #208644;      /* success green */
  --pl: #e6eef8;     /* light blue (hover) */
  --bg: #f4f6f9;     /* page background */
  --card: #fff;
  --ink: #1d2733;    /* main text */
  --mut: #647181;    /* muted text */
  --line: #d9dee6;   /* borders */
  --def: #c0392b;    /* deferred red */
  --pen: #e0a020;    /* pending amber */
  --pw: 380px;       /* side panel width */

  display: flex;
  flex-direction: column;
  width: 100vw;
  height: 100vh;
  min-height: 0;
  border: 0;
  border-radius: 0;
  overflow: hidden;
  background: var(--bg);
  color: var(--ink);
  font-size: 14px;
  line-height: 1.45;
}
.pg * { box-sizing: border-box; }
.pg button, .pg input, .pg select { font: inherit; color: inherit; }
.pg { scrollbar-width: none; }
.pg ::-webkit-scrollbar { width: 0; height: 0; }

/* ---- Top bar ---- */
.pg .top   { background: var(--p); color: #fff; padding: 8px 14px; display: flex; gap: 14px; align-items: center; flex-wrap: wrap; }
.pg .brand { display: flex; flex-direction: column; line-height: 1.2; }
.pg .brand b    { font-size: 16px; }
.pg .brand span { font-size: 12px; opacity: .8; }
.pg .bar   { display: flex; gap: 6px; align-items: center; flex: 1; flex-wrap: wrap; }
.pg .bar select,
.pg .bar input { border: 1px solid transparent; border-radius: 6px; padding: 5px 7px; background: #fff; color: var(--ink); max-width: 170px; }
.pg .bar select:disabled { background: #c9d6ea; }
.pg .bar label { font-size: 12.5px; display: flex; gap: 4px; align-items: center; }

/* ---- Search box + suggestion list ---- */
.pg .search { position: relative; flex: 1; min-width: 220px; }
.pg .search input { width: 100%; max-width: none; }
.pg .sug {
  position: absolute; top: 100%; left: 0; right: 0; margin: 2px 0 0; padding: 0; list-style: none;
  background: #fff; color: var(--ink); border: 1px solid var(--line); border-radius: 6px;
  z-index: 1001; max-height: 280px; overflow: auto; box-shadow: 0 6px 18px #0002;
}
.pg .sug li { padding: 6px 9px; cursor: pointer; border-bottom: 1px solid var(--line); }
.pg .sug li:hover { background: var(--pl); }
.pg .sug small { color: var(--mut); }

/* ---- Buttons ---- */
.pg .btn     { background: var(--s); color: #fff; border: 0; border-radius: 6px; padding: 5px 12px; cursor: pointer; font-weight: 600; }
.pg .btn.alt { background: #fff; color: var(--p); }

/* ---- Main area: map + charts ---- */
.pg .wrap  { flex: 1; display: flex; width: 100%; min-height: 0; position: relative; overflow: hidden; }
.pg main   { flex: 1; display: flex; flex-direction: column; gap: 10px; padding: 10px; min-width: 0; min-height: 0; overflow: hidden; }
.pg .pgmap { flex: 1; min-height: 0; border-radius: 10px; border: 1px solid var(--line); z-index: 0; }
.pg .charts { display: grid; grid-template-columns: 1fr 2fr; gap: 10px; }
.pg .card   { background: var(--card); border: 1px solid var(--line); border-radius: 10px; padding: 10px 12px; }
.pg .card h3       { margin: 0 0 6px; font-size: 14px; font-weight: 600; color: var(--p); }
.pg .card h3 small { color: var(--mut); font-weight: 400; }
.pg .cv { position: relative; height: 220px; }  /* Chart.js needs a fixed-height parent */

/* ---- Side panel (slides by changing its right margin) ---- */
.pg aside { width: var(--pw); background: var(--card); border-left: 1px solid var(--line); display: flex; flex-direction: column; position: relative; transition: margin-right .2s; }
.pg aside.closed { margin-right: calc(-1 * var(--pw)); }
.pg .tgl {
  position: absolute; left: -26px; top: 12px; width: 26px; height: 44px;
  border: 1px solid var(--line); border-right: 0; border-radius: 8px 0 0 8px;
  background: var(--p); color: #fff; cursor: pointer; z-index: 500;
}
.pg aside.closed .tgl { transform: scaleX(-1); border-radius: 0 8px 8px 0; }  /* flips the arrow when closed */
.pg .ph  { display: flex; justify-content: space-between; align-items: center; padding: 10px 12px; border-bottom: 1px solid var(--line); color: var(--p); }
.pg .x   { border: 0; background: none; font-size: 22px; line-height: 1; cursor: pointer; color: inherit; }
.pg .det { overflow: auto; padding: 10px 12px; flex: 1; }
.pg .det h4 { margin: 12px 0 6px; color: var(--p); font-size: 13.5px; font-weight: 600; display: flex; gap: 6px; align-items: center; }
.pg .det table { border-collapse: collapse; width: 100%; font-size: 13px; }
.pg .det td { padding: 4px 6px; border-bottom: 1px solid var(--line); vertical-align: top; }
.pg .det td:first-child { color: var(--mut); width: 40%; }

/* ---- Status tags, notes, warnings ---- */
.pg .tag { font-size: 12px; padding: 1px 8px; border-radius: 10px; color: #fff; white-space: nowrap; }
.pg .tag.Approved { background: var(--s); }
.pg .tag.Deferred { background: var(--def); }
.pg .tag.Pending  { background: var(--pen); }
.pg .flag { background: #fbe5e2; color: var(--def); padding: 6px 8px; border-radius: 6px; font-size: 12.5px; margin: 4px 0; }
.pg .note { color: var(--mut); font-size: 13px; margin: 4px 0; }
.pg .lnk  { color: var(--p); font-weight: 600; text-decoration: underline; }

/* ---- Photo thumbnails ---- */
.pg .photos { display: grid; grid-template-columns: repeat(4, 1fr); gap: 5px; }
.pg .photos button { padding: 0; border: 1px solid var(--line); border-radius: 6px; overflow: hidden; cursor: pointer; background: var(--bg); aspect-ratio: 1; }
.pg .photos img { width: 100%; height: 100%; object-fit: cover; display: block; }

/* ---- Map pins and legend ---- */
.pg .pg-pin { background: none; border: 0; }
.pg .pg-pin.sel svg { filter: drop-shadow(0 0 4px #10478f) drop-shadow(0 0 2px #fff); }  /* glow on the selected pin */
.pg .pg-legend { background: #fff; padding: 8px 10px; border-radius: 8px; box-shadow: 0 1px 6px #0003; font-size: 12.5px; line-height: 1.7; }
.pg .pg-legend b { display: block; color: var(--p); }
.pg .pg-legend i { display: inline-block; width: 12px; height: 12px; border-radius: 50%; margin-right: 6px; vertical-align: -1px; }
.pg .pg-legend .ln { display: inline-block; width: 18px; height: 0; border-top: 2px solid; margin-right: 6px; vertical-align: 3px; }

/* Tailwind's reset sets max-width on images, which can distort Leaflet's map tiles. Undo it here. */
.pg .leaflet-container .leaflet-tile,
.pg .leaflet-container .leaflet-marker-icon { max-width: none !important; max-height: none !important; }

/* ---- Full-screen photo viewer ---- */
.pg .lb { position: fixed; inset: 0; background: #000c; z-index: 2000; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 20px; }
.pg .lb img { max-width: 92vw; max-height: 80vh; border-radius: 6px; background: #fff; }
.pg .lb p   { color: #fff; margin: 10px 0 0; text-align: center; }
.pg .lb .x  { position: absolute; top: 10px; right: 16px; color: #fff; font-size: 32px; }

/* ---- Small screens: charts stack, panel floats over the map ---- */
@media (max-width: 900px) {
  .pg .charts { grid-template-columns: 1fr; }
  .pg aside   { position: absolute; right: 0; top: 0; bottom: 0; z-index: 1000; box-shadow: -4px 0 14px #0002; }
}
`;