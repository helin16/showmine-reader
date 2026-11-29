import { readFileSync } from 'node:fs';
import { render } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import Site from '@/components/Website/Site';
import { iWebsite, iWebsiteSection } from '@/types/iWebsite';

// SMN-101: the Header block.
const show = (sections: iWebsiteSection[]) => {
  const website: iWebsite = {
    version: 1,
    slug: 'shop',
    companyId: 'c',
    company: { name: 'Shop' },
    pages: [{ slug: 'home', title: 'Home', sections }]
  };
  return render(
    <Site website={website} page={website.pages[0]} articles={{}} />
  ).container;
};
const heading = (extra: Partial<iWebsiteSection> = {}) => ({
  id: 'h',
  type: 'heading',
  title: 'Perfect Integration',
  ...extra
});
const block = (container: HTMLElement) =>
  container.querySelector('.site-page > section') as HTMLElement;

describe('Header block', () => {
  test('a title as an h2 and the line under it, medium and centred by default', () => {
    const el = block(
      show([heading({ text: 'With your data holding in one place' })])
    );
    expect(el.className).toBe(
      'site-heading site-heading-medium site-heading-centred'
    );
    expect(el.querySelector('h2.site-heading-title')).toHaveTextContent(
      'Perfect Integration'
    );
    expect(el.querySelector('p.site-heading-text')).toHaveTextContent(
      'With your data holding in one place'
    );
    expect(el.getAttribute('style')).toBeNull();
  });

  test.each([[undefined], [''], ['   ']])(
    'a title of %p shows nothing',
    title => {
      expect(block(show([heading({ title })]))).toBeNull();
    }
  );

  test('a long word breaks', () => {
    expect(readFileSync('public/website.css', 'utf8')).toMatch(
      /h2\.site-heading-title \{\s*margin: 0;[^}]*overflow-wrap: anywhere/
    );
  });

  test('no line, no paragraph', () => {
    expect(block(show([heading()])).querySelector('p')).toBeNull();
  });

  test.each([['small'], ['medium'], ['large']])('size %s is a class', size => {
    expect(block(show([heading({ size, fontSize: 50 })]))).toHaveClass(
      `site-heading-${size}`
    );
  });

  test('custom sets the size variable', () => {
    const el = block(show([heading({ size: 'custom', fontSize: 60 })]));
    expect(el).toHaveClass('site-heading-custom');
    expect(el.style.getPropertyValue('--heading-size')).toBe('60px');
  });

  test.each([
    [{ size: 'custom' }],
    [{ size: 'custom', fontSize: 11 }],
    [{ size: 'custom', fontSize: 97 }],
    [{ size: 'custom', fontSize: 20.5 }],
    [{ size: 'huge' }]
  ])('%p falls back to medium', extra => {
    const el = block(show([heading(extra)]));
    expect(el).toHaveClass('site-heading-medium');
    expect(el.style.getPropertyValue('--heading-size')).toBe('');
  });

  test('aligned left or right by its style, the line is not centred', () => {
    const left = block(show([heading({ style: { align: 'left' } })]));
    expect(left).not.toHaveClass('site-heading-centred');
    expect(left.style.textAlign).toBe('left');
    expect(block(show([heading({ style: { align: 'center' } })]))).toHaveClass(
      'site-heading-centred'
    );
  });

  test('works inside a row, with the style of other blocks', () => {
    const container = show([
      {
        id: 'r',
        type: 'row',
        blocks: [heading({ basis: '1/2', style: { className: 'promo' } })]
      }
    ]);
    expect(
      container.querySelector('.site-flex-item > .site-heading')
    ).toHaveClass('promo');
  });

  test('the CSS has each size, large growing from 1024 px', () => {
    const css = readFileSync('public/website.css', 'utf8');
    expect(css).toContain('font-size: var(--heading-size, 32px)');
    expect(css).toMatch(
      /\.site-heading-small > h2\.site-heading-title \{\s*font-size: 24px/
    );
    expect(css).toMatch(
      /\.site-heading-large > h2\.site-heading-title \{\s*font-size: 36px/
    );
    expect(css).toMatch(
      /@container \(min-width: 1024px\) \{\s*\.site \.site-heading-large > h2\.site-heading-title \{\s*font-size: 45px/
    );
  });
});
