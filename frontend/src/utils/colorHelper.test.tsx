import { afterEach, describe, expect, it } from 'vitest';
import { applyThemeColor, contrastRatio } from './colorHelper';

afterEach(() => {
  document.documentElement.removeAttribute('style');
  localStorage.clear();
});
describe('custom paper ink', () => {
  it('keeps dark colors and retains the selected color separately from readable ink', () => {
    applyThemeColor('#0b5f74');
    expect(document.documentElement.style.getPropertyValue('--accent-primary')).toBe('#0b5f74');
    applyThemeColor('#ffffff');
    expect(localStorage.getItem('loopdeck_custom_color')).toBe('#ffffff');
    const channel =
      parseInt(
        document.documentElement.style.getPropertyValue('--accent-primary').slice(1, 3),
        16,
      ) / 255;
    const luminance = ((channel + 0.055) / 1.055) ** 2.4;
    expect((0.84 + 0.05) / (luminance + 0.05)).toBeGreaterThanOrEqual(4.5);
  });
  it('ignores malformed persisted colors', () => {
    applyThemeColor('broken');
    expect(document.documentElement.style.getPropertyValue('--accent-primary')).toBe('');
  });
  it.each(['#0085FF', '#E11D48', '#FF5E00', '#8B5CF6', '#10B981', '#000000', '#ffffff'])(
    'gives %s its own readable ink in the dark theme',
    (color) => {
      applyThemeColor(color);
      const ink = document.documentElement.style.getPropertyValue('--accent-on-dark');
      expect(ink).toMatch(/^#[\da-f]{6}$/);
      const rgb = [1, 3, 5].map((i) => parseInt(ink.slice(i, i + 2), 16)) as [
        number,
        number,
        number,
      ];
      expect(contrastRatio(rgb, [0x22, 0x26, 0x2e])).toBeGreaterThanOrEqual(4.5);
    },
  );
  it('returns the dark theme to its own accent when the original color is chosen', () => {
    applyThemeColor('#E11D48');
    applyThemeColor('#0b5f74');
    expect(document.documentElement.style.getPropertyValue('--accent-on-dark')).toBe('');
  });
});
