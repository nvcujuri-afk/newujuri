import {
  DISTRICTS_BY_PROVINCE,
  getCanonicalProvinceName,
  getDistrictId,
  normalizeDistrictName,
  PROVINCES,
} from '../data/nepalData';
import type {
  CitizenCharterMonitoringRecord,
  Complaint,
  EmployeeMonitoringRecord,
  SurveyRecord,
} from '../types/nvc';

export type GisMapLayer =
  | 'complaints'
  | 'charters'
  | 'employee_monitoring'
  | 'surveys'
  | 'all_monitoring';

export interface DistrictLayerStats {
  district: string;
  province: string;
  total: number;
  complaints: number;
  pending: number;
  progress: number;
  resolved: number;
  charters: number;
  employeeMonitoring: number;
  surveys: number;
}

export function computeMultiLayerDistrictStats(params: {
  complaints: Complaint[];
  charters?: CitizenCharterMonitoringRecord[];
  empMonitoring?: EmployeeMonitoringRecord[];
  surveys?: SurveyRecord[];
  layer: GisMapLayer;
  provinceFilter?: string;
  statusFilter?: string;
}): Map<string, DistrictLayerStats> {
  const {
    complaints,
    charters = [],
    empMonitoring = [],
    surveys = [],
    layer,
    provinceFilter = 'all',
    statusFilter = 'all',
  } = params;

  const map = new Map<string, DistrictLayerStats>();

  const ensure = (rawDistrict: string | undefined, rawProvince?: string) => {
    const dist = normalizeDistrictName(rawDistrict || '') || (rawDistrict || '').trim();
    if (!dist) return null;
    const prov = getCanonicalProvinceName(rawProvince, dist) || '';
    if (provinceFilter !== 'all' && prov !== provinceFilter) return null;
    let entry = map.get(dist);
    if (!entry) {
      entry = {
        district: dist,
        province: prov,
        total: 0,
        complaints: 0,
        pending: 0,
        progress: 0,
        resolved: 0,
        charters: 0,
        employeeMonitoring: 0,
        surveys: 0,
      };
      map.set(dist, entry);
    }
    return entry;
  };

  if (layer === 'complaints') {
    complaints.forEach((c) => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return;
      const entry = ensure(c.district, c.province);
      if (!entry) return;
      entry.complaints += 1;
      entry.total += 1;
      if (c.status === 'pending') entry.pending += 1;
      else if (c.status === 'process') entry.progress += 1;
      else if (c.status === 'resolved') entry.resolved += 1;
    });
    return map;
  }

  if (layer === 'charters' || layer === 'all_monitoring') {
    charters.forEach((c) => {
      const entry = ensure(c.m_jilla, c.m_pradesh);
      if (!entry) return;
      entry.charters += 1;
      entry.total += 1;
    });
  }

  if (layer === 'employee_monitoring' || layer === 'all_monitoring') {
    empMonitoring.forEach((e) => {
      const entry = ensure(e.district, e.province);
      if (!entry) return;
      entry.employeeMonitoring += 1;
      entry.total += 1;
    });
  }

  if (layer === 'surveys' || layer === 'all_monitoring') {
    surveys.forEach((s) => {
      const entry = ensure(s.jilla, s.pradesh);
      if (!entry) return;
      entry.surveys += 1;
      entry.total += 1;
    });
  }

  return map;
}

export function findUncoveredDistricts(
  statsMap: Map<string, DistrictLayerStats>,
  provinceFilter = 'all'
): string[] {
  const targetDistricts: string[] = [];
  if (provinceFilter !== 'all') {
    const pEntry = Object.entries(PROVINCES).find(([, name]) => name === provinceFilter);
    if (pEntry) {
      targetDistricts.push(...(DISTRICTS_BY_PROVINCE[Number(pEntry[0])] || []));
    }
  } else {
    Object.values(DISTRICTS_BY_PROVINCE).forEach((list) => targetDistricts.push(...list));
  }

  return targetDistricts.filter((dist) => {
    const stat = statsMap.get(dist);
    return !stat || stat.total === 0;
  });
}

interface DistrictJoinDebugOptions {
  debug?: boolean;
}

export function joinDistrictStatsById<T>(
  districtStats: Readonly<Record<string, T>>,
  options: DistrictJoinDebugOptions = {}
): Map<string, T> {
  const joined = new Map<string, T>();

  Object.entries(districtStats).forEach(([district, stats]) => {
    const districtId = getDistrictId(district);
    if (districtId) {
      joined.set(districtId, stats);
      return;
    }
    if (options.debug) {
      console.warn('[district-map] dashboard district join failed', {
        rawDistrict: district,
        normalizedDistrict: normalizeDistrictName(district),
      });
    }
  });

  return joined;
}
