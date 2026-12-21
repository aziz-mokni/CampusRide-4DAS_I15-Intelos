import { POLYGON_TO_CELLS_FLAGS, cellToParent, gridDisk, polygonToCellsExperimental } from 'h3-js';

import type { LocationResponse } from '../../core/api.models';

// Tunisia boundary, GeoJSON order [lng, lat]: mainland + Kerkennah + Djerba.
// Source: Natural Earth 1:50m admin-0 (public domain), Douglas-Peucker simplified (eps 0.05°, 68 vertices).
export const TUNISIA: [number, number][][] =
  [
    [[11.505, 33.182], [11.454, 32.643], [11.534, 32.525], [11.505, 32.414], [10.826, 32.081], [10.476, 31.736], [10.275, 31.685], [10.115, 31.464], [10.257, 30.941], [10.216, 30.783], [9.895, 30.387], [9.519, 30.229], [9.044, 32.072], [8.333, 32.544], [8.113, 33.055], [7.731, 33.269], [7.5, 33.832], [7.514, 34.081], [8.246, 34.734], [8.394, 35.204], [8.247, 35.802], [8.307, 36.189], [8.334, 36.418], [8.208, 36.519], [8.601, 36.834], [8.577, 36.937], [9.142, 37.195], [9.688, 37.34], [9.838, 37.309], [9.83, 37.135], [9.876, 37.254], [10.087, 37.251], [10.196, 37.206], [10.189, 37.034], [10.334, 36.865], [10.293, 36.781], [10.412, 36.732], [10.571, 36.879], [11.054, 37.073], [11.127, 36.874], [10.798, 36.493], [10.526, 36.323], [10.477, 36.175], [10.591, 35.887], [11.004, 35.634], [11.12, 35.24], [10.691, 34.678], [10.118, 34.28], [10.049, 34.056], [10.305, 33.728], [10.454, 33.663], [10.713, 33.689], [10.723, 33.514], [10.898, 33.534], [10.958, 33.626], [11.257, 33.309], [11.203, 33.249], [11.505, 33.182]],
    [[11.278, 34.754], [11.124, 34.682], [11.255, 34.82], [11.278, 34.754]],
    [[10.958, 33.722], [10.757, 33.717], [10.734, 33.856], [10.922, 33.893], [11.034, 33.805], [10.958, 33.722]],
  ];

/** Rough bbox, used for maxBounds: [[south, west], [north, east]]. */
export const TUNISIA_BOUNDS: [[number, number], [number, number]] = [[30.2, 7.5], [37.6, 11.6]];

const touching = (res: number) =>
  TUNISIA.flatMap((ring) => polygonToCellsExperimental([ring], res, POLYGON_TO_CELLS_FLAGS.containmentOverlapping, true));

// Geofence: res-6 cells touching the boundary + one ring (~7 km tolerance). Plain point-in-polygon
// puts Sfax, Monastir, Mahdia... in the sea, because coastal cities sit right on a simplified shoreline.
let fence: Set<string> | undefined;
export function inTunisia(cell: string): boolean {
  fence ??= new Set(touching(6).flatMap((c) => gridDisk(c, 1)));
  return fence.has(cellToParent(cell, 6));
}

// City centres [lat, lng]: fallback for places created before Location carried coordinates.
const CITIES: Record<string, [number, number]> = {
  tunis: [36.8065, 10.1815], ariana: [36.8625, 10.1956], 'ben arous': [36.7531, 10.2189], manouba: [36.8101, 10.0956],
  carthage: [36.8528, 10.3233], 'la marsa': [36.8782, 10.3247], ghazela: [36.8987, 10.1866], bizerte: [37.2744, 9.8739],
  nabeul: [36.4561, 10.7376], hammamet: [36.4, 10.6167], zaghouan: [36.4029, 10.1429], beja: [36.7256, 9.1817],
  jendouba: [36.5011, 8.7802], 'le kef': [36.1742, 8.7049], kef: [36.1742, 8.7049], siliana: [36.0849, 9.3708],
  sousse: [35.8256, 10.6084], monastir: [35.7643, 10.8113], mahdia: [35.5047, 11.0622], kairouan: [35.6781, 10.0963],
  kasserine: [35.1676, 8.8365], 'sidi bouzid': [35.0382, 9.4849], sfax: [34.7406, 10.7603], gafsa: [34.425, 8.7842],
  tozeur: [33.9197, 8.1335], kebili: [33.7044, 8.969], gabes: [33.8815, 10.0982], medenine: [33.3549, 10.5055],
  tataouine: [32.9297, 10.4518], djerba: [33.8756, 10.8575], 'houmt souk': [33.8756, 10.8575], zarzis: [33.5036, 11.1122],
};
const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().toLowerCase();
export const cityCoords = (ville: string): [number, number] | undefined => CITIES[norm(ville)];

/** Exact point of the place when it has one, else its city centre; undefined if the city is unknown. */
export function placeCoords(l: LocationResponse): { at: [number, number]; exact: boolean } | undefined {
  if (l.latitude != null && l.longitude != null) return { at: [l.latitude, l.longitude], exact: true };
  const c = cityCoords(l.ville);
  return c && { at: c, exact: false };
}
