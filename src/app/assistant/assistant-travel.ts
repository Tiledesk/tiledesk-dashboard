import { Injectable } from '@angular/core';
import { ASSISTANT_CARD_GAP, ASSISTANT_DEFAULT_WIDTH, ASSISTANT_OFFSET_VAR } from './assistant-layout';

/** The copy of the message that flies from Home's prompt box into the assistant panel. */
export const TRAVEL_CLASS = 'td-assistant-travel';
export const TRAVEL_DURATION_MS = 450;
/** The copy is removed by then however the animation went (never started in a background tab, never finished). */
export const TRAVEL_SAFETY_MS = 1500;
/** Above the assistant panel (1040), below .cdk-overlay-container (1050). */
const TRAVEL_Z_INDEX = 1045;
/** Where the message lands: right-aligned like the chat's own bubble, above its composer. */
const BUBBLE_INSET = 16;
const BUBBLE_HEIGHT = 48;
const COMPOSER_ALLOWANCE = 132;

const TRANSPARENT = /^(transparent|rgba\(\s*0\s*,\s*0\s*,\s*0\s*,\s*0\s*\))$/i;

/** The copy looks like the box it leaves: its colours, border and radius as the page's theme computed them,
 *  with the system's Canvas colours when the box has none of its own. */
export function travelLook(source: HTMLElement): { background: string; color: string; border: string; radius: string } {
  const cs = getComputedStyle(source);
  const background = cs.backgroundColor && !TRANSPARENT.test(cs.backgroundColor.trim()) ? cs.backgroundColor : 'Canvas';
  const borderWidth = parseFloat(cs.borderTopWidth) || 0;
  return {
    background,
    color: cs.color || 'CanvasText',
    border: borderWidth > 0 ? `${cs.borderTopWidth} ${cs.borderTopStyle} ${cs.borderTopColor}` : '1px solid currentColor',
    radius: cs.borderTopLeftRadius && cs.borderTopLeftRadius !== '0px' ? cs.borderTopLeftRadius : '16px'
  };
}

export interface TravelRect { left: number; top: number; width: number; height: number; }

/** Where the message lands in the open panel, from the offset the layout put on <html> (`420px`, or
 *  `100vw` when the panel takes the whole window). Computed rather than measured: the panel is still
 *  sliding in when the travel starts. */
export function travelTarget(offset: string, viewport: { width: number; height: number }, sourceWidth: number): TravelRect {
  const raw = (offset || '').trim();
  const column = raw === '100vw' ? viewport.width
    : Number.isFinite(parseFloat(raw)) && raw.endsWith('px') ? parseFloat(raw) : ASSISTANT_DEFAULT_WIDTH;
  // The column is at the right edge of the window.
  const cardLeft = viewport.width - column + ASSISTANT_CARD_GAP;
  const cardRight = viewport.width - ASSISTANT_CARD_GAP;
  const width = Math.max(0, Math.min(sourceWidth, Math.round((cardRight - cardLeft) * 0.85)));
  const right = cardRight - BUBBLE_INSET;
  const bottom = viewport.height - ASSISTANT_CARD_GAP - COMPOSER_ALLOWANCE;
  return { left: right - width, top: bottom - BUBBLE_HEIGHT, width, height: BUBBLE_HEIGHT };
}

/** The "extrapolation" from Home's box into the assistant: a copy of the message leaves the box and
 *  lands in the panel on the right while the dashboard stays on the left. Purely decorative: the message
 *  itself goes through the chat protocol, and under prefers-reduced-motion nothing moves. */
@Injectable({ providedIn: 'root' })
export class AssistantTravel {
  public reducedMotion(): boolean {
    try {
      return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch { return false; }
  }

  /** Call it BEFORE opening the panel: the copy is drawn over the box at once, so the message stays in
   *  view when the box hides; it flies once the open layout is applied. Resolves when it is gone. */
  public play(source: HTMLElement | null, text: string): Promise<void> {
    if (!source || this.reducedMotion()) { return Promise.resolve(); }
    const from = source.getBoundingClientRect();
    if (!from.width || !from.height) { return Promise.resolve(); }

    const look = travelLook(source);
    const clone = document.createElement('div');
    clone.className = TRAVEL_CLASS;
    clone.setAttribute('aria-hidden', 'true');
    clone.textContent = text;
    Object.assign(clone.style, {
      position: 'fixed', left: `${from.left}px`, top: `${from.top}px`,
      width: `${from.width}px`, height: `${from.height}px`, boxSizing: 'border-box',
      padding: '12px 16px', margin: '0', zIndex: String(TRAVEL_Z_INDEX), pointerEvents: 'none',
      background: look.background, color: look.color, border: look.border, borderRadius: look.radius,
      boxShadow: '0 8px 24px rgba(16, 24, 40, 0.12)', fontFamily: 'inherit', fontSize: '14px', lineHeight: '20px',
      overflow: 'hidden', whiteSpace: 'pre-wrap', wordBreak: 'break-word', willChange: 'transform, width, height, opacity'
    });
    document.body.appendChild(clone);

    return new Promise<void>(resolve => {
      let done = false;
      const finish = () => {
        if (done) { return; }
        done = true;
        clearTimeout(safety);
        clone.remove();
        resolve();
      };
      const safety = setTimeout(finish, TRAVEL_SAFETY_MS);
      // One frame: the panel's open class and offset are applied by then.
      const next = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : (cb: () => void) => setTimeout(cb, 16);
      next(() => {
        if (done) { return; }
        const offset = getComputedStyle(document.documentElement).getPropertyValue(ASSISTANT_OFFSET_VAR);
        const to = travelTarget(offset, { width: window.innerWidth, height: window.innerHeight }, from.width);
        if (typeof clone.animate !== 'function') { finish(); return; }
        const dx = to.left - from.left;
        const dy = to.top - from.top;
        const animation = clone.animate([
          { transform: 'translate(0, 0)', width: `${from.width}px`, height: `${from.height}px`, opacity: 1 },
          { offset: 0.75, opacity: 1 },
          { transform: `translate(${dx}px, ${dy}px)`, width: `${to.width}px`, height: `${to.height}px`, opacity: 0 }
        ], { duration: TRAVEL_DURATION_MS, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' });
        animation.onfinish = finish;
        animation.oncancel = finish;
      });
    });
  }
}
