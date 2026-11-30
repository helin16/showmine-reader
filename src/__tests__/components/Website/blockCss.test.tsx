import { render } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import Site from '@/components/Website/Site';
import {
  getBlockClass,
  getBlockCss,
  getBlockRules
} from '@/components/Website/blockCss';
import { iWebsite, iWebsiteSection } from '@/types/iWebsite';

// SMN-102: style per device, and the banner showing its whole picture.
const block = (style: unknown, extra: Partial<iWebsiteSection> = {}) =>
  ({
    id: 'b1',
    type: 'text',
    html: '<p>x</p>',
    style,
    ...extra
  }) as iWebsiteSection;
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

describe('per-device rules', () => {
  test('desktop new keys go in a plain rule; the SMN-97 keys stay inline', () => {
    expect(
      getBlockRules(
        block({
          width: 50,
          minWidth: 0,
          minHeight: 200,
          maxHeight: 300,
          padding: 8
        })
      )
    ).toBe(
      [
        '.site .sb-b1 { width: 50% !important; margin-inline: auto !important; box-sizing: border-box !important; min-width: 0px !important; min-height: 200px !important; max-height: 300px !important; overflow: hidden !important }',
        '.site .sb-b1 img { max-height: 300px !important; width: auto !important; max-width: 100% !important }'
      ].join('\n')
    );
  });

  test('a height limit counts the padding', () => {
    expect(
      getBlockRules(block({ maxHeight: 300, hidden: true })).split('\n')[0]
    ).toBe(
      '.site .sb-b1 { max-height: 300px !important; box-sizing: border-box !important; overflow: hidden !important }'
    );
    expect(getBlockRules(block({ minHeight: 100 }))).toBe(
      '.site .sb-b1 { min-height: 100px !important; box-sizing: border-box !important }'
    );
  });

  test('tablet and mobile override every key, in that order', () => {
    const css = getBlockRules(
      block({
        padding: 40,
        tablet: {
          padding: 16,
          maxWidth: 0,
          align: 'left',
          background: '#112233'
        },
        mobile: {
          padding: 8,
          maxWidth: 400,
          textColor: '#aabbcc',
          spaceAbove: 0
        }
      })
    );
    expect(css).toBe(
      [
        '@container (max-width: 1023.98px) { .site .sb-b1 { background-color: #112233 !important; text-align: left !important; padding: 16px !important; max-width: none !important } }',
        '@container (max-width: 767.98px) { .site .sb-b1 { padding: 8px !important; margin-top: 0px !important; max-width: 400px !important; margin-inline: auto !important; box-sizing: border-box !important } .site .sb-b1, .site .sb-b1 :is(h1, h2, h3, h4, h5, h6, p, li, span, strong, em, small, blockquote, td, th, figcaption, label, div, a):not(.site-button) { color: #aabbcc !important } }'
      ].join('\n')
    );
  });

  test('hidden: worked out per device and written for its own width range', () => {
    const rules = (style: object) =>
      getBlockRules(block(style))
        .split('\n')
        .map(rule => rule.replace(/ \{ \.site.*$/, ''));
    expect(rules({ hidden: true })).toStrictEqual([
      '@container (min-width: 1024px)',
      '@container (min-width: 768px) and (max-width: 1023.98px)',
      '@container (max-width: 767.98px)'
    ]);
    expect(rules({ hidden: true, tablet: { hidden: false } })).toStrictEqual([
      '@container (min-width: 1024px)'
    ]);
    expect(rules({ mobile: { hidden: true } })).toStrictEqual([
      '@container (max-width: 767.98px)'
    ]);
    expect(
      rules({ tablet: { hidden: true }, mobile: { hidden: false } })
    ).toStrictEqual([
      '@container (min-width: 768px) and (max-width: 1023.98px)'
    ]);
    expect(getBlockRules(block({ hidden: true }))).toContain(
      '{ .site .sb-b1, .site .site-flex-item:has(> .sb-b1) { display: none !important } }'
    );
  });

  test('a Header title size per device; not on other blocks or on desktop', () => {
    expect(
      getBlockRules(
        block(
          { fontSize: 40, mobile: { fontSize: 24 } },
          { type: 'heading', title: 'T' }
        )
      )
    ).toBe(
      '@container (max-width: 767.98px) { .site .sb-b1 > h2.site-heading-title { font-size: 24px !important } }'
    );
    expect(getBlockRules(block({ mobile: { fontSize: 24 } }))).toBe('');
  });

  test('a row takes no background from its style on a device', () => {
    expect(
      getBlockRules(
        block(
          { tablet: { background: '#ffffff' } },
          { type: 'row', blocks: [] }
        )
      )
    ).toBe('');
  });

  test.each([
    [{ width: 9 }],
    [{ width: 101 }],
    [{ minHeight: -1 }],
    [{ maxHeight: 1201 }],
    [{ minWidth: 1.5 }],
    [{ hidden: 'yes' }],
    [{ padding: 8 }],
    [
      {
        tablet: {
          padding: 65,
          maxWidth: 319,
          textColor: 'red',
          background: 'url(x)'
        }
      }
    ],
    [{ tablet: 'x', mobile: [] }],
    [{ width: '50%; background: url(evil)' }]
  ])('nothing for %p', style => {
    expect(getBlockRules(block(style))).toBe('');
  });

  test('no rules for an id that is not a plain name, or no style', () => {
    expect(getBlockClass({ id: 'a b', type: 'text' })).toBeUndefined();
    expect(getBlockRules(block({ width: 50 }, { id: '}x{' }))).toBe('');
    expect(getBlockRules({ id: 'b1', type: 'text' })).toBe('');
  });

  test('blocks inside rows are included', () => {
    expect(
      getBlockCss([
        block({ width: 50 }),
        {
          id: 'r',
          type: 'row',
          blocks: [block({ mobile: { hidden: true } }, { id: 'b2' })]
        }
      ])
    ).toContain('.sb-b2');
  });
});

describe('on the page', () => {
  test('the block gets its class, and one style tag holds the rules', () => {
    const container = show([block({ width: 60, textColor: '#000000' })]);
    const el = container.querySelector('.site-page > section') as HTMLElement;
    expect(el.className).toBe('site-text site-has-color sb-b1');
    const tags = container.querySelectorAll('style[data-block-css]');
    expect(tags).toHaveLength(1);
    expect(tags[0].textContent).toContain('.site .sb-b1 { width: 60%');
  });

  test('no class and no tag without per-device values', () => {
    const container = show([block({ padding: 8 })]);
    expect(
      (container.querySelector('.site-page > section') as HTMLElement).className
    ).toBe('site-text');
    expect(container.querySelector('style[data-block-css]')).toBeNull();
  });
});

describe('banner showing its whole picture', () => {
  const hero = (extra: object) =>
    ({
      id: 'h',
      type: 'hero',
      heading: 'Pricing',
      imageUrl: 'https://cdn.test/b.png',
      ...extra
    }) as iWebsiteSection;
  const banner = (extra: object) =>
    show([hero(extra)]).querySelector('.site-hero') as HTMLElement;

  test('keeps the picture ratio and centres its content', () => {
    const el = banner({ fitImage: true, imageWidth: 1920, imageHeight: 550 });
    expect(el).toHaveClass('site-hero-fit');
    expect(el.style.aspectRatio).toBe('1920 / 550');
  });

  test.each([
    [{ fitImage: false, imageWidth: 1920, imageHeight: 550 }],
    [{ fitImage: true }],
    [{ fitImage: true, imageWidth: 0, imageHeight: 550 }],
    [{ fitImage: true, imageWidth: 1920, imageHeight: 1.5 }],
    [
      {
        fitImage: true,
        imageWidth: 1920,
        imageHeight: 550,
        imageUrl: undefined
      }
    ]
  ])('not for %p', extra => {
    const el = banner(extra);
    expect(el).not.toHaveClass('site-hero-fit');
    expect(el.style.aspectRatio).toBe('');
  });
});
