// Quellenangaben der Daten-Dienste im vorgeschriebenen Wortlaut (A19, bericht-A17 §3) – an einer Stelle.
// Gleicher Wortlaut in THIRD-PARTY-NOTICES (tools/notices.mjs) und in der Anleitung (Kap. 13).

export const BASEMAP_URL = 'https://basemap.at';
/** basemap.at (CC BY 4.0): „Datenquelle: basemap.at“, wobei „basemap.at“ als Link auf basemap.at auszuführen ist */
export const BASEMAP_TEXT = 'Datenquelle: basemap.at';
export const BASEMAP_HTML = `Datenquelle: <a href="${BASEMAP_URL}" target="_blank" rel="noopener">basemap.at</a>`;

export const GEOSPHERE_URL = 'https://data.hub.geosphere.at';
/** GeoSphere Austria (CC BY 4.0, Data Hub): „Datenquelle: GeoSphere Austria – https://data.hub.geosphere.at“ */
export const GEOSPHERE_TEXT = `Datenquelle: GeoSphere Austria – ${GEOSPHERE_URL}`;
export const GEOSPHERE_HTML = `Datenquelle: GeoSphere Austria – <a href="${GEOSPHERE_URL}" target="_blank" rel="noopener">${GEOSPHERE_URL}</a>`;

/** MET Norway (CC BY 4.0 / NLOD 2.0) – Angabe laut Bericht unverändert */
export const MET_TEXT = 'MET Norway (CC BY 4.0)';

/** AMA INVEKOS (CC BY 4.0) – Angabe laut Bericht unverändert */
export const AMA_TEXT = '© Agrarmarkt Austria, CC BY 4.0';
// Copernicus Sentinel-2: satHinweis() in core/satellit.ts („Contains modified Copernicus Sentinel data <Jahr>“)
