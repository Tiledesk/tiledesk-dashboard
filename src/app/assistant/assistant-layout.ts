/** The assistant is a column on the far left of the window; the whole dashboard (sidebar, navbar,
 *  main panel, ...) moves right by its width and shrinks to the rest. The shell's CSS reads one
 *  custom property and a few classes on <html> (see "Dashboard assistant" in assets/css/demo.scss). */

export const ASSISTANT_WIDTH_KEY = 'dashboard.assistant.width';
export const ASSISTANT_DEFAULT_WIDTH = 420;
export const ASSISTANT_MIN_WIDTH = 360;
export const ASSISTANT_MAX_WIDTH = 720;
/** Below this viewport width the open column takes the whole window. */
export const ASSISTANT_NARROW_BELOW = 1024;
/** The dashboard beside the column never gets less than this (rail included): the compact navbar's need. */
export const DASHBOARD_MIN_BESIDE = 900;
export const ASSISTANT_KEY_STEP = 16;

export const ASSISTANT_OFFSET_VAR = '--td-assistant-offset';
/** The assistant exists here (only transitions hang off it, never layout). */
export const ASSISTANT_ENABLED_CLASS = 'td-assistant-enabled';
/** Open: the dashboard is shifted by the offset. */
export const ASSISTANT_OPEN_CLASS = 'td-assistant-open';
/** Open full width (expanded, or a window too narrow for a side column): the dashboard is hidden underneath. */
export const ASSISTANT_FULL_CLASS = 'td-assistant-full';
/** A resize drag is in progress: no transitions. */
export const ASSISTANT_RESIZING_CLASS = 'td-assistant-resizing';
/** Open and the dashboard beside it is narrower than its navbar needs: the navbar drops labels. */
export const ASSISTANT_COMPACT_CLASS = 'td-assistant-compact';
/** The sidebar rail plus its gutter (.main-panel is calc(100% - 70px)). */
export const DASHBOARD_RAIL_WIDTH = 70;
/** Below this main-panel width the full navbar no longer fits on one line. */
export const DASHBOARD_COMPACT_BELOW = 1000;

/** min(720, 50vw, viewport - 900): may be under the 360 minimum, and then there is no room for a side column. */
function rawMaxWidth(viewportWidth: number): number {
  return Math.min(ASSISTANT_MAX_WIDTH, Math.floor(viewportWidth / 2), viewportWidth - DASHBOARD_MIN_BESIDE);
}

/** The widest side column this window allows (never under the minimum). */
export function assistantMaxWidth(viewportWidth: number): number {
  return Math.max(ASSISTANT_MIN_WIDTH, rawMaxWidth(viewportWidth));
}

/** [360, min(720, 50vw, viewport - 900)]; anything unreadable falls back to the default. */
export function clampAssistantWidth(width: number, viewportWidth: number): number {
  const w = Number.isFinite(width) ? Math.round(width) : ASSISTANT_DEFAULT_WIDTH;
  return Math.min(Math.max(w, ASSISTANT_MIN_WIDTH), assistantMaxWidth(viewportWidth));
}

/** No room for a side column (under 1024px, or a max under the 360 minimum): the column goes full width. */
export function isNarrowViewport(viewportWidth: number): boolean {
  return viewportWidth < ASSISTANT_NARROW_BELOW || rawMaxWidth(viewportWidth) < ASSISTANT_MIN_WIDTH;
}

export function readStoredAssistantWidth(): number {
  try {
    const raw = localStorage.getItem(ASSISTANT_WIDTH_KEY);
    const n = raw === null ? NaN : Number(raw);
    return Number.isFinite(n) ? n : ASSISTANT_DEFAULT_WIDTH;
  } catch { return ASSISTANT_DEFAULT_WIDTH; }
}

export function storeAssistantWidth(width: number): void {
  try { localStorage.setItem(ASSISTANT_WIDTH_KEY, String(width)); } catch { /* storage blocked */ }
}

export interface AssistantLayout {
  enabled: boolean;
  open: boolean;
  /** Full window width: no room for a side column, or the user expanded it. */
  full: boolean;
  width: number;
  /** window.innerWidth */
  viewport: number;
}

/** The offset the dashboard is shifted by, or null when it is not shifted at all. */
export function assistantOffset(layout: AssistantLayout): string | null {
  if (!layout.enabled || !layout.open) { return null; }
  return layout.full ? '100vw' : `${layout.width}px`;
}

/** Writes the layout onto <html>. Closed or disabled leaves nothing behind but the enabled class. */
export function applyAssistantLayout(layout: AssistantLayout | null, root: HTMLElement = document.documentElement): void {
  const offset = layout ? assistantOffset(layout) : null;
  root.classList.toggle(ASSISTANT_ENABLED_CLASS, !!layout?.enabled);
  root.classList.toggle(ASSISTANT_OPEN_CLASS, offset !== null);
  root.classList.toggle(ASSISTANT_FULL_CLASS, offset !== null && !!layout?.full);
  const beside = offset !== null && layout && !layout.full ? layout.viewport - layout.width - DASHBOARD_RAIL_WIDTH : null;
  root.classList.toggle(ASSISTANT_COMPACT_CLASS, beside !== null && beside < DASHBOARD_COMPACT_BELOW);
  if (offset === null) {
    root.style.removeProperty(ASSISTANT_OFFSET_VAR);
    root.classList.remove(ASSISTANT_RESIZING_CLASS);
  } else {
    root.style.setProperty(ASSISTANT_OFFSET_VAR, offset);
  }
}
