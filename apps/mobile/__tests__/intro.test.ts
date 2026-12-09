import { describe, expect, it } from 'vitest';
import { INTRO_SLIDES } from '@/lib/intro';
import { primitives } from '@/theme/tokens';

describe('BandTime App Intro Slides', () => {
  it('defines 6 section slides with distinct app-rule colors and valid routes', () => {
    expect(INTRO_SLIDES).toHaveLength(6);

    const byId = Object.fromEntries(INTRO_SLIDES.map((s) => [s.id, s]));
    expect(byId.events?.bgColor).toBe(primitives.yellow500);
    expect(byId.events?.route).toBe('/event/new');
    expect(byId.setlists?.bgColor).toBe(primitives.violet500);
    expect(byId.setlists?.route).toBe('/setlists');
    expect(byId.equipment?.bgColor).toBe(primitives.cyan500);
    expect(byId.equipment?.route).toBe('/equipment');

    for (const slide of INTRO_SLIDES) {
      expect(slide.headline.length).toBeGreaterThan(3);
      expect(slide.body.length).toBeGreaterThan(20);
      expect(slide.route.startsWith('/')).toBe(true);
    }
  });
});
