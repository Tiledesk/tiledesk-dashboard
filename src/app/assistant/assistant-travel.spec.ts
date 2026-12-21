import { ASSISTANT_OFFSET_VAR } from './assistant-layout';
import { AssistantTravel, TRAVEL_CLASS, TRAVEL_SAFETY_MS, travelTarget } from './assistant-travel';

describe('travelTarget', () => {
  it('lands right-aligned in the side column, above its composer', () => {
    const t = travelTarget('420px', { width: 1600, height: 900 }, 600);
    // Card from 1188 to 1592 (the column is at the right edge); the bubble ends 16px inside it and is at most 85% of the card wide.
    expect(t.left + t.width).toBe(1600 - 8 - 16);
    expect(t.width).toBeLessThanOrEqual(Math.round(404 * 0.85));
    expect(t.top + t.height).toBeLessThanOrEqual(900 - 8);
    expect(t.top).toBeGreaterThan(900 / 2);
  });

  it('follows a full-width panel, and a missing offset falls back to the default column', () => {
    expect(travelTarget('100vw', { width: 1000, height: 800 }, 300).left + 300).toBe(1000 - 8 - 16);
    const fallback = travelTarget('', { width: 1600, height: 900 }, 200);
    expect(fallback.left + fallback.width).toBe(1600 - 8 - 16);
  });

  it('never grows a short message', () => {
    expect(travelTarget('420px', { width: 1600, height: 900 }, 120).width).toBe(120);
  });
});

describe('AssistantTravel', () => {
  let travel: AssistantTravel;
  let source: HTMLElement;

  beforeEach(() => {
    travel = new AssistantTravel();
    source = document.createElement('div');
    source.style.cssText = 'position:fixed;left:500px;top:300px;width:600px;height:107px';
    document.body.appendChild(source);
    document.documentElement.style.setProperty(ASSISTANT_OFFSET_VAR, '420px');
  });

  afterEach(() => {
    source.remove();
    document.documentElement.style.removeProperty(ASSISTANT_OFFSET_VAR);
    document.querySelectorAll('.' + TRAVEL_CLASS).forEach(el => el.remove());
  });

  it('flies a copy of the message from the box into the panel, then removes it', async () => {
    const done = travel.play(source, 'Build an agent for refunds');
    const clone = document.querySelector<HTMLElement>('.' + TRAVEL_CLASS);
    expect(clone).not.toBeNull();
    expect(clone.textContent).toContain('Build an agent for refunds');
    // It starts where the box is.
    expect(clone.style.left).toBe('500px');
    expect(clone.style.top).toBe('300px');
    expect(clone.getAttribute('aria-hidden')).toBe('true');
    await done;
    expect(document.querySelector('.' + TRAVEL_CLASS)).toBeNull();
  });

  it('takes the theme colours, border and radius of the box', () => {
    source.style.background = 'rgb(20, 30, 40)';
    source.style.color = 'rgb(200, 210, 220)';
    source.style.border = '2px solid rgb(1, 2, 3)';
    source.style.borderRadius = '10px';
    void travel.play(source, 'dark');
    const clone = document.querySelector<HTMLElement>('.' + TRAVEL_CLASS);
    const cs = getComputedStyle(clone);
    expect(cs.backgroundColor).toBe('rgb(20, 30, 40)');
    expect(cs.color).toBe('rgb(200, 210, 220)');
    expect(cs.borderTopColor).toBe('rgb(1, 2, 3)');
    expect(cs.borderTopWidth).toBe('2px');
    expect(cs.borderTopLeftRadius).toBe('10px');
  });

  it('removes the copy after the safety delay when the animation never finishes', async () => {
    const stuck = { onfinish: null, oncancel: null, cancel: () => {} } as any;
    spyOn(Element.prototype, 'animate').and.returnValue(stuck);
    const started = Date.now();
    await travel.play(source, 'stuck');
    expect(Date.now() - started).toBeGreaterThanOrEqual(TRAVEL_SAFETY_MS - 50);
    expect(document.querySelector('.' + TRAVEL_CLASS)).toBeNull();
  });

  it('does nothing under prefers-reduced-motion', async () => {
    spyOn(travel, 'reducedMotion').and.returnValue(true);
    await travel.play(source, 'hello');
    expect(document.querySelector('.' + TRAVEL_CLASS)).toBeNull();
  });

  it('does nothing without a box to start from', async () => {
    await travel.play(null, 'hello');
    expect(document.querySelector('.' + TRAVEL_CLASS)).toBeNull();
  });
});
