/** The sizes to step through, in per cent. */
export const ZOOM_LEVELS = [50, 67, 75, 80, 90, 100, 110, 125, 150, 175, 200];

export const DEFAULT_ZOOM = 100;

/** Checks a size from the interface or the database. Null if it isn't one of the steps. */
export function readZoom(value: unknown): number | null {
  return typeof value === 'number' && ZOOM_LEVELS.includes(value) ? value : null;
}

/** The next size up (1) or down (-1), or the same size at either end. */
export function stepZoom(zoom: number, direction: 1 | -1): number {
  return ZOOM_LEVELS[ZOOM_LEVELS.indexOf(zoom) + direction] ?? zoom;
}
