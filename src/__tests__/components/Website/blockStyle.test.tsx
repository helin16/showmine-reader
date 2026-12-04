import { readFileSync } from 'node:fs';
import { render } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import Site, { getCustomCss } from '@/components/Website/Site';
import { getBlockStyle } from '@/components/Website/sections';
import { iWebsite, iWebsiteSection } from '@/types/iWebsite';

// SMN-97 style on every block, SMN-98 space block.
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
const text = (id: string, extra: Partial<iWebsiteSection> = {}) => ({
  id,
  type: 'text',
  html: `<p>${id}</p>`,
  ...extra
});
const full = {
  background: '#112233',
  textColor: '#aabbcc',
  align: 'center',
  padding: 10,
  cornerRadius: 8,
  spaceAbove: 5,
  spaceBelow: 6,
  maxWidth: 600
};

describe('block style', () => {
  test('every key is rendered on the block itself', () => {
    const el = show([text('a', { style: full })]).querySelector(
      '.site-page > section'
    ) as HTMLElement;
    expect(el.className).toBe('site-text site-has-color');
    expect(el.style.backgroundColor).toBe('rgb(17, 34, 51)');
    expect(el.style.getPropertyValue('--block-text')).toBe('#aabbcc');
    expect(el.style.textAlign).toBe('center');
    expect(el.style.padding).toBe('10px');
    expect(el.style.borderRadius).toBe('8px');
    expect(el.style.marginTop).toBe('5px');
    expect(el.style.marginBottom).toBe('6px');
    expect(el.style.maxWidth).toBe('600px');
    expect(el.style.marginInline).toBe('auto');
    expect(el.style.boxSizing).toBe('border-box');
  });

  test('bad values are dropped', () => {
    const bad = {
      background: 'red',
      textColor: '#fff',
      align: 'justify',
      padding: 65,
      cornerRadius: -1,
      spaceAbove: 1.5,
      spaceBelow: '6',
      maxWidth: 319
    };
    expect(getBlockStyle({ id: 'a', type: 'text', style: bad })).toEqual({
      className: undefined,
      style: undefined
    });
    expect(getBlockStyle({ id: 'a', type: 'text', style: 'x' })).toEqual({});
    expect(
      getBlockStyle({ id: 'a', type: 'text', style: { maxWidth: 1201 } }).style
    ).toBeUndefined();
    expect(
      getBlockStyle({
        id: 'a',
        type: 'text',
        style: { padding: 0, maxWidth: 320 }
      }).style
    ).toMatchObject({ padding: '0px', maxWidth: '320px' });
  });

  test('no style leaves the markup unchanged', () => {
    const el = show([text('a'), text('b', { style: {} })]);
    const blocks = el.querySelectorAll('.site-page > section');
    expect(blocks[0].outerHTML).toBe(blocks[1].outerHTML.replace('>b<', '>a<'));
    expect(blocks[0].getAttribute('style')).toBeNull();
  });

  test('text colour class only with a colour', () => {
    const el = show([text('a', { style: { padding: 4 } })]);
    expect(el.querySelector('.site-has-color')).toBeNull();
  });

  test('on a row the row keeps --flex-bg; nested blocks get their own', () => {
    const el = show([
      {
        id: 'r',
        type: 'row',
        background: '#010203',
        style: { padding: 7, textColor: '#222222' },
        blocks: [text('n', { style: { align: 'right' } }), text('m')]
      }
    ]);
    const row = el.querySelector(
      '.site-page > section.site-flex'
    ) as HTMLElement;
    expect(row.style.getPropertyValue('--flex-bg')).toBe('#010203');
    expect(row.style.padding).toBe('7px');
    expect(row.className).toContain('site-has-color');
    const items = row.querySelectorAll('.site-flex-item > section');
    expect((items[0] as HTMLElement).style.textAlign).toBe('right');
    expect(items[1].getAttribute('style')).toBeNull();
  });

  test('other block types take it on their outer element', () => {
    const el = show([
      {
        id: 'h',
        type: 'hero',
        heading: 'Hi',
        imageUrl: 'https://x/y.png',
        style: { padding: 3 }
      },
      { id: 'i', type: 'image', url: 'https://x/y.png', style: { padding: 3 } },
      { id: 't', type: 'tile', title: 'T', style: { padding: 3 } }
    ]);
    const hero = el.querySelector('.site-hero') as HTMLElement;
    expect(hero.style.padding).toBe('3px');
    expect(hero.style.backgroundImage).toContain('y.png');
    expect((el.querySelector('figure') as HTMLElement).style.padding).toBe(
      '3px'
    );
    expect((el.querySelector('.site-tile') as HTMLElement).style.padding).toBe(
      '3px'
    );
  });
});

describe('review fixes', () => {
  test('hero keeps its picture with a style background', () => {
    const el = show([
      {
        id: 'h',
        type: 'hero',
        imageUrl: 'https://x/y.png',
        style: { background: '#112233' }
      }
    ]).querySelector('.site-hero') as HTMLElement;
    expect(el.style.backgroundImage).toContain('y.png');
    expect(el.style.backgroundColor).toBe('rgb(17, 34, 51)');
  });

  test('a row ignores style.background', () => {
    const row = show([
      {
        id: 'r',
        type: 'row',
        blocks: [],
        style: { background: '#112233', padding: 2 }
      }
    ]).querySelector('.site-flex') as HTMLElement;
    expect(row.style.backgroundColor).toBe('');
    expect(row.style.padding).toBe('2px');
  });

  test('the text colour rule covers the pricing price', () => {
    const css = readFileSync('public/website.css', 'utf8');
    const rule = css.slice(css.indexOf('.site .site-has-color'));
    expect(rule).toMatch(/:is\([^)]*\bstrong\b[^)]*\):not\(\.site-button\)/);
    expect(rule).toContain('var(--block-text)');
  });

  test('the text of a tile fills it, so its alignment shows', () => {
    const css = readFileSync('public/website.css', 'utf8');
    expect(css).toMatch(/\.site-tile-body \{\s*flex: 1;/);
  });

  test('links take the text colour too, buttons do not', () => {
    const css = readFileSync('public/website.css', 'utf8');
    const rule = css.slice(css.indexOf('.site .site-has-color'));
    expect(rule).toMatch(/:is\([^)]*\ba\)[^{]*:not\(\.site-button\)/);
  });
});

describe('space block', () => {
  const space = (extra: Partial<iWebsiteSection>) =>
    show([{ id: 's', type: 'space', ...extra }]).querySelector(
      '.site-page > .site-space'
    ) as HTMLElement;

  test.each([
    [{}, '24px'],
    [{ size: 'small' }, '24px'],
    [{ size: 'medium' }, '48px'],
    [{ size: 'large' }, '96px'],
    [{ size: 'custom', height: 1 }, '1px'],
    [{ size: 'custom', height: 400 }, '400px'],
    [{ size: 'custom', height: 401 }, '24px'],
    [{ size: 'custom', height: 0 }, '24px'],
    [{ size: 'custom' }, '24px'],
    [{ size: 'huge', height: 100 }, '24px'],
    [{ size: 'medium', height: 100 }, '48px']
  ])('%j -> %s', (extra, height) => {
    const el = space(extra);
    expect(el.tagName).toBe('DIV');
    expect(el.style.height).toBe(height);
    expect(el.getAttribute('aria-hidden')).toBe('true');
  });

  test('takes style and works in a row', () => {
    const el = space({ style: { background: '#000000' } });
    expect(el.className).toBe('site-space');
    expect(el.style.height).toBe('24px');
    expect(el.style.backgroundColor).toBe('rgb(0, 0, 0)');
    const row = show([
      {
        id: 'r',
        type: 'row',
        blocks: [{ id: 's', type: 'space', size: 'large' }]
      }
    ]);
    expect(
      (row.querySelector('.site-flex-item > .site-space') as HTMLElement).style
        .height
    ).toBe('96px');
  });
});

// SMN-99: the site's class names on the block, and its custom CSS after /website.css.
describe('class names and custom CSS', () => {
  test('class names go on the block itself, after its own classes', () => {
    const el = show([
      text('a', { style: { className: 'promo _dark-1', textColor: '#000000' } })
    ]).querySelector('.site-page > section') as HTMLElement;
    expect(el.className).toBe('site-text site-has-color promo _dark-1');
  });

  test.each([
    ['1st'],
    ['a  b'],
    [' a'],
    ['a.b'],
    ['a" onclick="x'],
    ['x'.repeat(101)],
    [['a']]
  ])('class names %p are left out', className => {
    expect(
      getBlockStyle({ id: 'a', type: 'text', style: { className } })
    ).toEqual({ className: undefined, style: undefined });
  });

  test('a class name alone is kept', () => {
    expect(
      getBlockStyle({
        id: 'a',
        type: 'text',
        style: { className: 'x'.repeat(100) }
      })
    ).toEqual({ className: 'x'.repeat(100), style: undefined });
  });

  const site = (customCss: unknown) => {
    const website = {
      version: 1,
      slug: 'shop',
      companyId: 'c',
      company: { name: 'Shop' },
      theme: { customCss },
      pages: [{ slug: 'home', title: 'Home', sections: [] }]
    } as unknown as iWebsite;
    return render(
      <Site website={website} page={website.pages[0]} articles={{}} />
    ).container;
  };

  test('custom CSS is one style tag, as written, child selectors kept', () => {
    const css =
      '.promo > p { color: red } a[href^="https"]::after { content: "&" }';
    const tags = site(css).querySelectorAll('style');
    expect(tags).toHaveLength(1);
    expect(tags[0].textContent).toBe(css);
  });

  test.each([
    [undefined],
    [''],
    ['  \n'],
    ['p{}</style><script>x</script>'],
    ['x'.repeat(20001)],
    [12]
  ])('no style tag for %p', customCss => {
    expect(site(customCss).querySelector('style')).toBeNull();
  });

  test('20000 characters is the most', () => {
    expect(getCustomCss({ customCss: 'p'.repeat(20000) })).toHaveLength(20000);
    expect(getCustomCss()).toBeUndefined();
  });
});

// SMN-113: a block's anchor is its id, for links such as #about.
describe('anchors', () => {
  test('the anchor is the id of the block itself, with or without other style', () => {
    const page = show([
      text('a', { style: { anchor: 'about' } }),
      text('b', { style: { anchor: 'classes', className: 'x', padding: 4 } }),
      text('c')
    ]);
    const blocks = page.querySelectorAll('.site-page > section');
    expect(blocks[0].id).toBe('about');
    expect(blocks[1].id).toBe('classes');
    expect(blocks[1].className).toBe('site-text x');
    expect(blocks[2].hasAttribute('id')).toBe(false);
  });

  test.each([
    ['About'],
    ['1st'],
    ['a b'],
    ['a"x'],
    ['a'.repeat(41)],
    [['a']],
    ['site-menu']
  ])('the anchor %p is left out', anchor => {
    expect(
      getBlockStyle({ id: 'a', type: 'text', style: { anchor } }).id
    ).toBeUndefined();
  });
});
