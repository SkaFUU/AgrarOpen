// Update-Hinweis für Hof-Server im Docker-Betrieb (fertiges Image ghcr.io/skafuu/agraropen seit 0.1.31).
// Im Container wird nie etwas ersetzt (canInstall ist dort immer false): neues Image holen, Daten bleiben im Volume.

export const DOCKER_UPDATE = 'docker compose pull && docker compose up -d';
/** Erste Version mit fertigem Image; davor wurde der Hof-Server mit „build: .“ aus dem Quellcode gebaut. */
export const DOCKER_IMAGE_SEIT = '0.1.31';

/** a < b für Versionen wie 0.1.30 (Teile als Zahlen; Zusatz nach „-“ wird ignoriert) */
export function versionKleiner(a: string, b: string): boolean {
  const t = (v: string) => v.split('-')[0].split('.').map(n => Number.parseInt(n, 10) || 0);
  const x = t(a), y = t(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) < (y[i] ?? 0);
  return false;
}

/** Docker-Hof-Server aus der Zeit vor dem fertigen Image: die docker-compose.yml muss erst getauscht werden */
export const dockerVorImage = (aktuell: string | null | undefined) => !!aktuell && versionKleiner(aktuell, DOCKER_IMAGE_SEIT);
