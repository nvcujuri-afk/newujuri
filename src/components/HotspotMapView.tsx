import React, { useEffect, useMemo, useState } from 'react';
import { MapPin, Minus, Plus, RefreshCw, RotateCcw, X } from 'lucide-react';
import {
  DISTRICT_COORDINATES,
  DISTRICTS_BY_PROVINCE,
  getCanonicalProvinceName,
  getDistrictId,
  normalizeDistrictName,
  PROVINCES,
} from '../data/nepalData';
import type { Complaint } from '../types/nvc';
import { formatBSDateDisplay, latinToDevanagari } from '../utils/nepaliCalendar';
import { Modal, StatusLabel } from './ui/Primitives';

const GEOJSON_URL =
  'https://raw.githubusercontent.com/Acesmndr/nepal-geojson/master/generated-geojson/nepal-with-districts-acesmndr.geojson';

const MIN_LON = 80.02;
const MAX_LON = 88.25;
const MIN_LAT = 26.32;
const MAX_LAT = 30.48;
const SVG_W = 1000;
const SVG_H = 540;

function projectPoint(lon: number, lat: number): [number, number] {
  const x = ((lon - MIN_LON) / (MAX_LON - MIN_LON)) * (SVG_W - 40) + 20;
  const y = ((MAX_LAT - lat) / (MAX_LAT - MIN_LAT)) * (SVG_H - 40) + 20;
  return [Number(x.toFixed(1)), Number(y.toFixed(1))];
}

function ringToPath(ring: number[][]): string {
  if (!ring || ring.length === 0) return '';
  return (
    ring
      .map((pt, i) => {
        const [x, y] = projectPoint(pt[0], pt[1]);
        return `${i === 0 ? 'M' : 'L'}${x},${y}`;
      })
      .join(' ') + ' Z'
  );
}

export interface NepalDistrictFeature {
  districtName: string;
  rawName: string;
  path: string;
  centroid: [number, number];
}

export function useNepalDistrictFeatures() {
  const [features, setFeatures] = useState<NepalDistrictFeature[]>([]);
  const [geoStatus, setGeoStatus] = useState<'loading' | 'loaded' | 'fallback'>('loading');

  const loadGeoJson = async () => {
    setGeoStatus('loading');
    try {
      const resp = await fetch(GEOJSON_URL);
      if (!resp.ok) throw new Error('GeoJSON unavailable');
      const json = (await resp.json()) as {
        features?: Array<{
          properties?: Record<string, unknown>;
          geometry?: { type: string; coordinates: unknown };
        }>;
      };
      const parsed: NepalDistrictFeature[] = [];
      for (const feat of json.features || []) {
        const props = feat.properties || {};
        const rawNames = [props.DISTRICT, props.DIST_EN, props.District, props.name]
          .filter((name) => name !== null && name !== undefined && String(name).trim())
          .map(String);
        const mappedName = rawNames
          .map(normalizeDistrictName)
          .find((name) => getDistrictId(name));
        if (!mappedName) continue;
        const rawName =
          rawNames.find((name) => normalizeDistrictName(name) === mappedName) || rawNames[0] || '';
        const districtName = mappedName;
        const geom = feat.geometry;
        if (!geom) continue;

        const paths: string[] = [];
        let sumX = 0;
        let sumY = 0;
        let count = 0;

        const collectRing = (ring: number[][]) => {
          paths.push(ringToPath(ring));
          ring.forEach((pt) => {
            const [x, y] = projectPoint(pt[0], pt[1]);
            sumX += x;
            sumY += y;
            count++;
          });
        };

        if (geom.type === 'Polygon') {
          const coords = geom.coordinates as number[][][];
          coords.forEach(collectRing);
        } else if (geom.type === 'MultiPolygon') {
          const polys = geom.coordinates as number[][][][];
          polys.forEach((poly) => poly.forEach(collectRing));
        }

        if (paths.length > 0) {
          parsed.push({
            districtName,
            rawName,
            path: paths.join(' '),
            centroid: count > 0 ? [sumX / count, sumY / count] : [SVG_W / 2, SVG_H / 2],
          });
        }
      }
      if (parsed.length === 0) throw new Error('Empty GeoJSON');
      setFeatures(parsed);
      setGeoStatus('loaded');
    } catch {
      setGeoStatus('fallback');
    }
  };

  useEffect(() => {
    void loadGeoJson();
  }, []);

  return { features, geoStatus, loadGeoJson };
}

export function HotspotMapView({ complaints }: { complaints: Complaint[] }) {
  const { features, geoStatus, loadGeoJson } = useNepalDistrictFeatures();
  const [provinceFilter, setProvinceFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [hoveredDistrict, setHoveredDistrict] = useState<string | null>(null);
  const [selectedDistrict, setSelectedDistrict] = useState<string | null>(null);

  const scopedComplaints = useMemo(() => {
    return complaints.filter((c) => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (provinceFilter !== 'all') {
        const p = getCanonicalProvinceName(c.province, c.district);
        if (p !== provinceFilter) return false;
      }
      return true;
    });
  }, [complaints, provinceFilter, statusFilter]);

  const districtStats = useMemo(() => {
    const map = new Map<
      string,
      { total: number; pending: number; progress: number; resolved: number; items: Complaint[] }
    >();
    scopedComplaints.forEach((c) => {
      const dist = normalizeDistrictName(c.district) || c.district || '';
      if (!dist) return;
      const entry = map.get(dist) || {
        total: 0,
        pending: 0,
        progress: 0,
        resolved: 0,
        items: [],
      };
      entry.total += 1;
      if (c.status === 'pending') entry.pending += 1;
      else if (c.status === 'progress') entry.progress += 1;
      else if (c.status === 'resolved') entry.resolved += 1;
      entry.items.push(c);
      map.set(dist, entry);
    });
    return map;
  }, [scopedComplaints]);

  const maxCount = useMemo(() => {
    let m = 1;
    districtStats.forEach((v) => {
      if (v.total > m) m = v.total;
    });
    return m;
  }, [districtStats]);

  const rankedDistricts = useMemo(() => {
    return Array.from(districtStats.entries())
      .sort((a, b) => b[1].total - a[1].total)
      .slice(0, 12);
  }, [districtStats]);

  const allowedProvinceDistricts = useMemo(() => {
    if (provinceFilter === 'all') return null;
    const pEntry = Object.entries(PROVINCES).find(([, name]) => name === provinceFilter);
    if (!pEntry) return null;
    return new Set(DISTRICTS_BY_PROVINCE[Number(pEntry[0])] || []);
  }, [provinceFilter]);

  const getFillColor = (districtName: string, isHovered: boolean) => {
    if (allowedProvinceDistricts && !allowedProvinceDistricts.has(districtName)) {
      return 'fill-slate-100 dark:fill-slate-900/50 opacity-40';
    }
    const stat = districtStats.get(districtName);
    if (!stat || stat.total === 0) {
      return isHovered
        ? 'fill-slate-200 dark:fill-slate-700'
        : 'fill-slate-100 dark:fill-slate-800/80';
    }
    const ratio = stat.total / maxCount;
    if (ratio >= 0.75) return 'fill-red-600 dark:fill-red-600';
    if (ratio >= 0.45) return 'fill-orange-500 dark:fill-orange-500';
    if (ratio >= 0.2) return 'fill-amber-400 dark:fill-amber-500';
    return 'fill-blue-400 dark:fill-blue-500';
  };

  const activeHoverStat = hoveredDistrict ? districtStats.get(hoveredDistrict) : null;
  const selectedStat = selectedDistrict ? districtStats.get(selectedDistrict) : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            नेपाल जिल्लागत उजुरी हटस्पट नक्सा
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            जिल्लामा क्लिक गरी उक्त जिल्लाका उजुरीहरूको विवरण हेर्नुहोस्
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={provinceFilter}
            onChange={(e) => setProvinceFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="all">सबै प्रदेश</option>
            {Object.values(PROVINCES).map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="all">सबै अवस्था</option>
            <option value="pending">काम बाँकी</option>
            <option value="progress">चालु</option>
            <option value="resolved">फर्छ्यौट</option>
          </select>
          {geoStatus === 'fallback' && (
            <button
              type="button"
              onClick={loadGeoJson}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs hover:bg-slate-50 dark:border-slate-700"
            >
              <RefreshCw className="h-3.5 w-3.5" /> नक्सा पुन: लोड
            </button>
          )}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Map SVG */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 lg:col-span-8 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600 dark:text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-slate-200 dark:bg-slate-800" /> ०
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-blue-400" /> न्यून
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-amber-400" /> मध्यम
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-orange-500" /> उच्च
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-red-600" /> अति उच्च
              </span>
            </div>

            {hoveredDistrict && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium tabular-nums dark:border-slate-700 dark:bg-slate-950">
                {hoveredDistrict}: {latinToDevanagari(activeHoverStat?.total || 0)} उजुरी
              </div>
            )}
          </div>

          <div className="relative overflow-hidden rounded-lg border border-slate-100 bg-slate-50/60 dark:border-slate-800 dark:bg-slate-950/60">
            {geoStatus === 'loading' ? (
              <div className="flex h-80 items-center justify-center text-xs text-slate-500">
                नेपालको ७७ जिल्लाको नक्सा लोड हुँदैछ...
              </div>
            ) : geoStatus === 'loaded' ? (
              <svg
                viewBox={`0 0 ${SVG_W} ${SVG_H}`}
                className="h-auto w-full select-none"
                role="img"
                aria-label="नेपाल जिल्लागत उजुरी नक्सा"
              >
                {features.map((feat) => {
                  const isHovered = hoveredDistrict === feat.districtName;
                  const stat = districtStats.get(feat.districtName);
                  return (
                    <g
                      key={feat.rawName}
                      className="cursor-pointer transition-opacity"
                      onMouseEnter={() => setHoveredDistrict(feat.districtName)}
                      onMouseLeave={() => setHoveredDistrict(null)}
                      onClick={() => setSelectedDistrict(feat.districtName)}
                    >
                      <path
                        d={feat.path}
                        className={`${getFillColor(
                          feat.districtName,
                          isHovered
                        )} stroke-white transition-colors duration-150 dark:stroke-slate-900`}
                        strokeWidth={isHovered ? 1.8 : 0.8}
                      />
                      {stat && stat.total > 0 && (
                        <text
                          x={feat.centroid[0]}
                          y={feat.centroid[1]}
                          textAnchor="middle"
                          dominantBaseline="central"
                          className="pointer-events-none fill-slate-950 text-[10px] font-bold dark:fill-white"
                          style={{ textShadow: '0 1px 2px rgba(255,255,255,0.85)' }}
                        >
                          {latinToDevanagari(stat.total)}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>
            ) : (
              /* Offline / GeoJSON-blocked coordinate bubble fallback */
              <svg
                viewBox={`0 0 ${SVG_W} ${SVG_H}`}
                className="h-auto w-full select-none"
                role="img"
                aria-label="नेपाल जिल्लागत निर्देशांक नक्सा"
              >
                {Object.entries(DISTRICT_COORDINATES).map(([dist, [lat, lon]]) => {
                  const [x, y] = projectPoint(lon, lat);
                  const count = districtStats.get(dist)?.total || 0;
                  const r = count > 0 ? Math.min(24, 6 + Math.sqrt(count) * 5) : 4;
                  const active = !allowedProvinceDistricts || allowedProvinceDistricts.has(dist);
                  return (
                    <g
                      key={dist}
                      className="cursor-pointer"
                      opacity={active ? 1 : 0.2}
                      onMouseEnter={() => setHoveredDistrict(dist)}
                      onMouseLeave={() => setHoveredDistrict(null)}
                      onClick={() => setSelectedDistrict(dist)}
                    >
                      <circle
                        cx={x}
                        cy={y}
                        r={r}
                        className={
                          count > 0
                            ? 'fill-red-600/80 stroke-white dark:stroke-slate-900'
                            : 'fill-slate-300 dark:fill-slate-700'
                        }
                        strokeWidth={1.2}
                      />
                      {count > 0 && (
                        <text
                          x={x}
                          y={y + 3}
                          textAnchor="middle"
                          className="pointer-events-none fill-white text-[9px] font-bold"
                        >
                          {latinToDevanagari(count)}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>
            )}
          </div>
        </div>

        {/* District Leaderboard */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 lg:col-span-4 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            प्रमुख हटस्पट जिल्लाहरू
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            उजुरी सङ्ख्याका आधारमा शीर्ष जिल्लाहरू
          </p>

          <div className="mt-3 space-y-2">
            {rankedDistricts.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">जिल्लागत उजुरी डाटा उपलब्ध छैन।</p>
            ) : (
              rankedDistricts.map(([dist, stat]) => {
                const pct = Math.round((stat.total / maxCount) * 100);
                return (
                  <button
                    key={dist}
                    type="button"
                    onClick={() => setSelectedDistrict(dist)}
                    className="w-full rounded-lg border border-slate-100 p-2.5 text-left transition hover:border-blue-300 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50"
                  >
                    <div className="flex items-center justify-between text-xs font-medium">
                      <span className="inline-flex items-center gap-1.5 text-slate-800 dark:text-slate-200">
                        <MapPin className="h-3.5 w-3.5 text-red-600" />
                        {dist}
                      </span>
                      <span className="font-semibold tabular-nums text-slate-900 dark:text-white">
                        {latinToDevanagari(stat.total)}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className="h-full rounded-full bg-blue-700 dark:bg-blue-500"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <p className="mt-1 text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                      बाँकी {latinToDevanagari(stat.pending)} · चालु {latinToDevanagari(stat.progress)} ·
                      फर्छ्यौट {latinToDevanagari(stat.resolved)}
                    </p>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>

      <Modal
        open={Boolean(selectedDistrict)}
        onClose={() => setSelectedDistrict(null)}
        title={`${selectedDistrict || ''} जिल्लाका उजुरीहरू`}
        subtitle={`जम्मा ${latinToDevanagari(selectedStat?.total || 0)} उजुरी फेला परेको`}
        maxWidth="max-w-3xl"
      >
        {!selectedStat || selectedStat.items.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500">
            यस जिल्लामा हालको फिल्टर अनुसार कुनै उजुरी छैन।
          </p>
        ) : (
          <div className="space-y-2.5">
            {selectedStat.items.map((c) => (
              <div
                key={c.id}
                className="rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-800"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold tabular-nums text-blue-700 dark:text-blue-400">
                    {c.id} · {formatBSDateDisplay(c.date)}
                  </span>
                  <StatusLabel status={c.status} />
                </div>
                <p className="mt-1 font-medium text-slate-900 dark:text-slate-100">
                  विपक्षी: {c.accused || '-'}
                </p>
                <p className="mt-1 text-slate-600 dark:text-slate-300">{c.description}</p>
                <p className="mt-1 text-[11px] text-slate-500">शाखा: {c.shakha || '-'}</p>
              </div>
            ))}
          </div>
        )}
      </Modal>
    </div>
  );
}

export interface EmployeeMonitoringDistrictStats {
  inspectionCount: number;
  timeCount: number;
  previousAbsenceCount: number;
  notFoundCount: number;
  uniformCount: number;
  nonComplianceCount: number;
  affectedPersonInspections: number | null;
  checkedPersonInspections: number | null;
  rate: number | null;
  rateUnavailableReason?: string;
}

export function EmployeeMonitoringChoroplethMap({
  districtStats,
  selectedDistrict,
  onSelectDistrict,
}: {
  districtStats: Record<string, EmployeeMonitoringDistrictStats>;
  selectedDistrict: string;
  onSelectDistrict: (district: string | null) => void;
}) {
  const { features, geoStatus, loadGeoJson } = useNepalDistrictFeatures();
  const [hoveredDistrict, setHoveredDistrict] = useState('');
  const [threshold, setThreshold] = useState(10);
  const [zoom, setZoom] = useState(1);
  const districtCount = new Set(
    features
      .filter((feature) => getDistrictId(feature.districtName))
      .map((feature) => normalizeDistrictName(feature.districtName))
  ).size;
  const mappedDistrictCount = features.filter((feature) =>
    Boolean(getDistrictId(feature.districtName))
  ).length;
  const mapReady =
    geoStatus === 'loaded' &&
    features.length === 77 &&
    districtCount === 77 &&
    mappedDistrictCount === 77;
  const activeDistrict = hoveredDistrict || selectedDistrict;
  const activeStats = activeDistrict ? districtStats[activeDistrict] : undefined;
  const allInspections = Object.values(districtStats).reduce(
    (total, stats) => total + stats.inspectionCount,
    0
  );
  const viewBox = `${(SVG_W - SVG_W / zoom) / 2} ${(SVG_H - SVG_H / zoom) / 2} ${SVG_W / zoom} ${SVG_H / zoom}`;

  const fillColor = (districtName: string) => {
    const stats = districtStats[districtName];
    if (!stats || stats.inspectionCount === 0 || stats.rate === null) return '#9CA3AF';
    return stats.rate >= threshold ? '#DC2626' : '#16A34A';
  };

  const selectDistrict = (district: string) => {
    setHoveredDistrict('');
    onSelectDistrict(selectedDistrict === district ? null : district);
  };

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      <div className="relative overflow-hidden rounded-lg border border-slate-100 bg-slate-50/60 p-2 dark:border-slate-800 dark:bg-slate-950/50 lg:col-span-8 lg:self-start">
        <div className="relative min-h-[360px] overflow-hidden rounded-md border border-slate-100 bg-white dark:border-slate-800 dark:bg-slate-900">
          {geoStatus === 'loading' ? (
            <div className="flex h-[420px] items-center justify-center px-6 text-center text-sm text-slate-500">
              नेपालको ७७ जिल्लाको GeoJSON नक्सा लोड हुँदैछ...
            </div>
          ) : !mapReady ? (
            <div className="flex h-[420px] flex-col items-center justify-center gap-3 px-6 text-center">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                {geoStatus === 'fallback'
                  ? 'GeoJSON नक्सा लोड हुन सकेन।'
                  : `GeoJSON जिल्ला पहिचान अपूरो छ (${latinToDevanagari(districtCount)} मध्ये ${latinToDevanagari(mappedDistrictCount)} जिल्ला मिलान भयो)।`}
              </p>
              <button
                type="button"
                onClick={() => void loadGeoJson()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
              >
                <RefreshCw className="h-3.5 w-3.5" /> नक्सा पुनः प्रयास
              </button>
            </div>
          ) : (
            <>
              <div className="absolute right-3 top-3 z-10 flex items-center gap-1 rounded-lg border border-slate-200 bg-white/95 p-1 shadow-sm dark:border-slate-700 dark:bg-slate-900/95">
                <button
                  type="button"
                  aria-label="नक्सा जुम घटाउनुहोस्"
                  disabled={zoom <= 1}
                  onClick={() => setZoom((value) => Math.max(1, Number((value - 0.25).toFixed(2))))}
                  className="rounded p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label="नक्सा जुम बढाउनुहोस्"
                  disabled={zoom >= 3}
                  onClick={() => setZoom((value) => Math.min(3, Number((value + 0.25).toFixed(2))))}
                  className="rounded p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <Plus className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label="नक्सा जुम रिसेट गर्नुहोस्"
                  onClick={() => setZoom(1)}
                  className="rounded p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <RotateCcw className="h-4 w-4" />
                </button>
              </div>
              <div className="h-[420px] overflow-auto touch-pan-x touch-pan-y">
                <svg
                  viewBox={viewBox}
                  className="h-full min-w-[560px] w-full select-none md:min-w-0"
                  role="img"
                  aria-label="वास्तविक अनुगमन अनुपालन दरअनुसार नेपालको ७७ जिल्लाको नक्सा"
                >
                  {features.map((feature) => {
                    const district = normalizeDistrictName(feature.districtName) || feature.districtName;
                    const active = selectedDistrict === district;
                    return (
                      <g
                        key={feature.rawName}
                        role="button"
                        tabIndex={0}
                        aria-pressed={active}
                        aria-label={`${district} जिल्ला, ${districtStats[district]?.inspectionCount || 0} अनुगमन`}
                        className="cursor-pointer"
                        onMouseEnter={() => setHoveredDistrict(district)}
                        onMouseLeave={() => setHoveredDistrict('')}
                        onFocus={() => setHoveredDistrict(district)}
                        onBlur={() => setHoveredDistrict('')}
                        onClick={() => selectDistrict(district)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            selectDistrict(district);
                          }
                        }}
                      >
                        <path
                          d={feature.path}
                          fill={fillColor(district)}
                          stroke={active ? '#1D4ED8' : undefined}
                          strokeWidth={active ? 2.8 : 0.9}
                          className={active ? '' : 'stroke-white dark:stroke-slate-900'}
                        />
                      </g>
                    );
                  })}
                </svg>
              </div>
            </>
          )}
        </div>
      </div>
      <aside className="flex flex-col gap-4 rounded-lg border border-slate-100 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 lg:col-span-4">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">अनुपालन दरको नक्सा</h3>
          <p className="mt-1 text-xs leading-5 text-slate-500 dark:text-slate-400">
            {latinToDevanagari(allInspections)} अनुगमन अभिलेखको फिल्टर गरिएको तथ्याङ्क।
            अनुपालन दरमा एउटै अनुगमनभित्र दोहोरिएका कर्मचारीलाई एकपटक मात्र गनिन्छ।
          </p>
        </div>
        <label className="space-y-2 text-xs font-medium text-slate-700 dark:text-slate-300">
          <span className="flex items-center justify-between gap-2">
            <span>उच्च अपरिपालना दरको सीमा</span>
            <span className="tabular-nums text-blue-700 dark:text-blue-400">{latinToDevanagari(threshold)}%</span>
          </span>
          <input
            type="range"
            min="1"
            max="100"
            step="1"
            value={threshold}
            onChange={(event) => setThreshold(Number(event.target.value))}
            className="w-full accent-blue-700"
            aria-label="उच्च अपरिपालना दरको सीमा प्रतिशत"
          />
        </label>
        <div className="space-y-2 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
          <div className="flex items-center gap-2">
            <span className="h-3 w-3 rounded-sm bg-[#DC2626]" />
            <span className="text-slate-700 dark:text-slate-300">उच्च दर: ≥ {latinToDevanagari(threshold)}%</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="h-3 w-3 rounded-sm bg-[#16A34A]" />
            <span className="text-slate-700 dark:text-slate-300">न्यून दर: &lt; {latinToDevanagari(threshold)}%</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="h-3 w-3 rounded-sm bg-[#9CA3AF]" />
            <span className="text-slate-700 dark:text-slate-300">अनुगमन नभएको वा पर्याप्त तथ्याङ्क नभएको</span>
          </div>
        </div>
        <p className="border-t border-slate-100 pt-3 text-[11px] leading-5 text-slate-500 dark:border-slate-800 dark:text-slate-400">
          गणना: प्रभावित कर्मचारी-अनुगमन ÷ कार्यरत कर्मचारी-अनुगमन × १००। कार्यरत संख्या वा कर्मचारी पहिचान अपूरो भए जिल्ला खैरो देखिन्छ।
        </p>
        {activeDistrict && (
          <section
            aria-label={`${activeDistrict} जिल्लाको अनुगमन विवरण`}
            aria-live="polite"
            className="rounded-lg border border-blue-200 bg-blue-50/70 p-3 text-xs dark:border-blue-900 dark:bg-blue-950/30"
          >
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <h4 className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">{activeDistrict}</h4>
                {selectedDistrict === activeDistrict && (
                  <span className="shrink-0 rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-semibold text-blue-800 dark:bg-blue-900 dark:text-blue-200">छानिएको</span>
                )}
              </div>
              {selectedDistrict && (
                <button
                  type="button"
                  aria-label="जिल्ला विवरण बन्द गर्नुहोस्"
                  onClick={() => {
                    setHoveredDistrict('');
                    onSelectDistrict(null);
                  }}
                  className="shrink-0 rounded-md p-1 text-slate-500 hover:bg-blue-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-blue-900 dark:hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-slate-600 dark:text-slate-300">
              <span>जम्मा अनुगमन</span><strong className="text-right tabular-nums">{latinToDevanagari(activeStats?.inspectionCount || 0)}</strong>
              <span>अनुपस्थित/ढिला</span><strong className="text-right tabular-nums">{latinToDevanagari(activeStats?.timeCount || 0)}</strong>
              <span>अघिल्लो मितिमा अनुपस्थित</span><strong className="text-right tabular-nums">{latinToDevanagari(activeStats?.previousAbsenceCount || 0)}</strong>
              <span>कार्यकक्षमा नभेटिएको</span><strong className="text-right tabular-nums">{latinToDevanagari(activeStats?.notFoundCount || 0)}</strong>
              <span>तोकिएको पोशाक नलगाएको</span><strong className="text-right tabular-nums">{latinToDevanagari(activeStats?.uniformCount || 0)}</strong>
              <span>जम्मा अपरिपालना घटना</span><strong className="text-right tabular-nums">{latinToDevanagari(activeStats?.nonComplianceCount || 0)}</strong>
              <span>अपरिपालना दर</span>
              <strong className="text-right tabular-nums">
                {activeStats?.rate === null || activeStats?.rate === undefined
                  ? 'गणना उपलब्ध छैन'
                  : `${latinToDevanagari(activeStats.rate.toFixed(1))}%`}
              </strong>
            </div>
            <p className="mt-2 border-t border-blue-200 pt-2 text-[10px] leading-4 text-slate-500 dark:border-blue-900 dark:text-slate-400">
              दर = कुनै पनि विवरणमा परेका फरक कर्मचारी-अनुगमन ÷ कार्यरत कर्मचारी-अनुगमन।
              {activeStats?.rate === null && activeStats.rateUnavailableReason
                ? ` ${activeStats.rateUnavailableReason}`
                : activeStats?.rate !== null && activeStats?.rate !== undefined
                  ? ` (${latinToDevanagari(activeStats.affectedPersonInspections || 0)} / ${latinToDevanagari(activeStats.checkedPersonInspections || 0)})`
                  : ''}
            </p>
          </section>
        )}
        {selectedDistrict && (
          <button
            type="button"
            onClick={() => onSelectDistrict(null)}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            <RotateCcw className="h-3.5 w-3.5" /> {selectedDistrict} जिल्ला फिल्टर हटाउनुहोस्
          </button>
        )}
      </aside>
    </div>
  );
}
