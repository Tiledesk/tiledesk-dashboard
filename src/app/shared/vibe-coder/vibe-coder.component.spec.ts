import { VibeCoderComponent } from './vibe-coder.component';

describe('VibeCoderComponent Enter to send', () => {
  let box: any;
  const key = (init: KeyboardEventInit) => new KeyboardEvent('keydown', { key: 'Enter', cancelable: true, ...init });

  beforeEach(() => {
    box = Object.create(VibeCoderComponent.prototype);
    box.submitOnEnter = true;
    box.attachments = [];
    spyOn(box, 'onStart');
  });

  it('sends on Enter when asked to', () => {
    const event = key({});
    box.onTextareaKeydown(event);
    expect(box.onStart).toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(true);
  });

  it('keeps Shift+Enter (new line) and an IME composition alone', () => {
    box.onTextareaKeydown(key({ shiftKey: true }));
    box.onTextareaKeydown(key({ isComposing: true }));
    expect(box.onStart).not.toHaveBeenCalled();
  });

  it('keeps the old behaviour with files attached (Start button only)', () => {
    box.attachments = [{ id: 'a', name: 'a.pdf' }];
    const event = key({});
    box.onTextareaKeydown(event);
    expect(box.onStart).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });

  it('never sends on Enter by default', () => {
    box.submitOnEnter = false;
    const event = key({});
    box.onTextareaKeydown(event);
    expect(box.onStart).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });
});
