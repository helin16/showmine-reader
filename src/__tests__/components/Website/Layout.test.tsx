import { readFileSync } from 'node:fs';
import { fireEvent, render, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, test, vi } from 'vitest';
import Site, { groupSideBySide } from '@/components/Website/Site';
import { iWebsite, iWebsiteSection } from '@/types/iWebsite';

// SMN-94 Reader: side-by-side rows, full width, dark text, China map picture, featured articles, form placeholders.
const site = (sections: iWebsiteSection[]): iWebsite => ({
  version: 1,
  slug: 'shop',
  companyId: 'c',
  company: { name: 'Shop' },
  pages: [{ slug: 'home', title: 'Home', sections }]
});
const show = (sections: iWebsiteSection[], articles = {}) => {
  const website = site(sections);
  return render(
    <Site website={website} page={website.pages[0]} articles={articles} />
  );
};
const text = (id: string, sideBySide?: boolean): iWebsiteSection => ({
  id,
  type: 'text',
  html: `<p>${id}</p>`,
  ...(sideBySide ? { sideBySide } : {})
});

describe('groupSideBySide()', () => {
  const ids = (sections: iWebsiteSection[]) =>
    groupSideBySide(sections).map(g => g.map(s => s.id));
  test('pairs, lone ones, and three in a row', () => {
    expect(ids([text('a', true), text('b', true)])).toStrictEqual([['a', 'b']]);
    expect(ids([text('a', true), text('b')])).toStrictEqual([['a'], ['b']]);
    expect(ids([text('a'), text('b', true), text('c')])).toStrictEqual([
      ['a'],
      ['b'],
      ['c']
    ]);
    expect(
      ids([text('a', true), text('b', true), text('c', true)])
    ).toStrictEqual([['a', 'b'], ['c']]);
    expect(
      ids([text('a', true), text('b', true), text('c', true), text('d', true)])
    ).toStrictEqual([
      ['a', 'b'],
      ['c', 'd']
    ]);
    expect(ids([])).toStrictEqual([]);
  });
  test('a pair renders in one site-row, a lone one as usual', () => {
    const { container } = show([
      text('a', true),
      text('b', true),
      text('c', true)
    ]);
    const main = container.querySelector('main') as HTMLElement;
    expect(main.children).toHaveLength(2);
    expect(main.children[0]).toHaveClass('site-row');
    expect(main.children[0].querySelectorAll(':scope > section')).toHaveLength(
      2
    );
    expect(main.children[1].tagName).toBe('SECTION');
  });

  test('shared blocks pair only among themselves, as the admin canvas draws them', () => {
    const website = {
      ...site([text('p1', true), text('p2', true)]),
      layout: { sharedAbove: [text('s1', true)], sharedBelow: [] }
    } as iWebsite;
    const { container } = render(
      <Site website={website} page={website.pages[0]} articles={{}} />
    );
    const main = container.querySelector('main') as HTMLElement;
    expect(main.children).toHaveLength(2);
    expect(main.children[0].tagName).toBe('SECTION');
    expect(main.children[1]).toHaveClass('site-row');
    expect(main.children[1].textContent).toBe('p1p2');
  });
});

describe('sites without the new fields', () => {
  test('render as before', () => {
    const { container } = show([
      {
        id: 'h',
        type: 'hero',
        heading: 'Hi',
        imageUrl: 'https://x.test/a.jpg'
      },
      { id: 'm', type: 'map', mapUrl: 'https://maps.test/a' },
      text('t')
    ]);
    expect(container.querySelector('.site-row')).toBeNull();
    expect(container.querySelector('.site-hero')?.className).toBe(
      'site-hero with-image'
    );
    expect(container.querySelector('.site-map-block')?.className).toBe(
      'site-map-block medium'
    );
  });
  test('articles without a layout keep the grid markup', () => {
    const { container } = show([{ id: 'a', type: 'articles', count: 2 }], {
      a: [
        { id: '1', title: 'One' },
        { id: '2', title: 'Two' }
      ]
    });
    expect(container.querySelector('.site-articles')?.className).toBe(
      'site-articles'
    );
    expect(container.querySelectorAll('.site-articles > ul > li')).toHaveLength(
      2
    );
    expect(container.querySelectorAll('.site-articles img')).toHaveLength(2);
  });
});

describe('hero and map options', () => {
  test('fullWidth and darkText add classes', () => {
    const { container } = show([
      {
        id: 'h',
        type: 'hero',
        imageUrl: 'https://x.test/a.jpg',
        fullWidth: true,
        darkText: true
      },
      { id: 'm', type: 'map', mapUrl: 'https://maps.test/a', fullWidth: true },
      { id: 'h2', type: 'hero', fullWidth: false, darkText: false }
    ]);
    const [hero, plain] = Array.from(container.querySelectorAll('.site-hero'));
    expect(hero.className).toBe('site-hero with-image site-full dark-text');
    expect(plain.className).toBe('site-hero');
    expect(container.querySelector('.site-map-block')?.className).toBe(
      'site-map-block medium site-full'
    );
  });
});

describe('a map with a picture for China', () => {
  const GOOGLE = 'https://www.google.com/maps/embed?pb=x';
  const PICTURE = 'https://x.test/map.png';
  const picture: iWebsiteSection = {
    id: 'm',
    type: 'map',
    mapUrl: GOOGLE,
    imageUrl: PICTURE,
    imageAlt: 'Our street'
  };
  const browser = (userAgent: string, timeZone: string) => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(userAgent);
    vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({
      timeZone
    } as Intl.ResolvedDateTimeFormatOptions);
  };
  const DESKTOP = 'Mozilla/5.0 (Macintosh) Chrome/140';
  const WECHAT = 'Mozilla/5.0 (iPhone) MicroMessenger/8.0.50';
  afterEach(() => vi.restoreAllMocks());

  test.each([
    ['WeChat', WECHAT, 'Australia/Melbourne', true],
    ['Shanghai time', DESKTOP, 'Asia/Shanghai', true],
    ['Melbourne', DESKTOP, 'Australia/Melbourne', false]
  ])('%s: picture %s', (_name, userAgent, timeZone, china) => {
    browser(userAgent, timeZone);
    const { container } = show([picture]);
    const img = container.querySelector('img.site-map.site-map-picture');
    expect(!!img).toBe(china);
    expect(container.querySelector('iframe')?.getAttribute('src') ?? null).toBe(
      china ? null : GOOGLE
    );
    if (img) {
      expect(img).toHaveAttribute('src', PICTURE);
      expect(img).toHaveAttribute('alt', 'Our street');
    }
  });

  test('the switch toggles between picture and map', () => {
    browser(WECHAT, 'Australia/Melbourne');
    const { container } = show([picture]);
    const button = screen.getByRole('button', { name: 'Switch map 切换地图' });
    expect(container.querySelector('.site-map-picture')).not.toBeNull();
    fireEvent.click(button);
    expect(container.querySelector('.site-map-picture')).toBeNull();
    expect(container.querySelector('iframe')).toHaveAttribute('src', GOOGLE);
    fireEvent.click(button);
    expect(container.querySelector('.site-map-picture')).not.toBeNull();
  });

  test('the server page shows the empty placeholder, no map, no picture', () => {
    const website = site([picture]);
    const html = renderToString(
      <Site website={website} page={website.pages[0]} articles={{}} />
    );
    expect(html).not.toContain('<iframe');
    expect(html).not.toContain('<img');
    expect(html).toContain('class="site-map" aria-hidden="true"');
    expect(html).not.toContain('Switch map');
  });

  test('with a China link the picture is not used', () => {
    browser(WECHAT, 'Australia/Melbourne');
    const AMAP = 'https://uri.amap.com/marker?position=1,2';
    const { container } = show([{ ...picture, chinaMapUrl: AMAP }]);
    expect(container.querySelector('.site-map-picture')).toBeNull();
    expect(container.querySelector('iframe')).toHaveAttribute('src', AMAP);
  });
});

describe('featured articles', () => {
  test('first post large, the others as title links', () => {
    const { container } = show(
      [{ id: 'a', type: 'articles', layout: 'featured' }],
      {
        a: [
          { id: '1', title: 'One' },
          { id: '2', title: 'Two' },
          { id: '3', title: 'Three' }
        ]
      }
    );
    const root = container.querySelector('section') as HTMLElement;
    expect(root.className).toBe('site-articles featured');
    const first = root.querySelector('.site-featured-post') as HTMLElement;
    expect(first.querySelector('a')).toHaveAttribute('href', '/item/1');
    expect(first.querySelector('img')).not.toBeNull();
    expect(first.textContent).toBe('One');
    const rest = Array.from(root.querySelectorAll('ul a'));
    expect(rest.map(a => a.getAttribute('href'))).toStrictEqual([
      '/item/2',
      '/item/3'
    ]);
    expect(root.querySelectorAll('ul img')).toHaveLength(0);
  });
  test('one post has no list; none shows nothing', () => {
    const { container } = show(
      [{ id: 'a', type: 'articles', layout: 'featured' }],
      {
        a: [{ id: '1', title: 'One' }]
      }
    );
    expect(container.querySelector('.site-featured-post')).not.toBeNull();
    expect(container.querySelector('.site-articles ul')).toBeNull();
    const none = show([{ id: 'a', type: 'articles', layout: 'featured' }]);
    expect(none.container.querySelector('.site-articles')).toBeNull();
  });
});

// SMN-104: the list layout, as the original blog page.
describe('articles as a list', () => {
  const posts = [
    { id: '1', title: 'One', excerpt: 'First words' },
    { id: '2', title: 'Two', excerpt: null }
  ];
  test('each post with its title, excerpt and Read More, and the titles beside them; no pictures', () => {
    const { container } = show(
      [{ id: 'a', type: 'articles', layout: 'list' }],
      {
        a: posts
      }
    );
    const root = container.querySelector('section') as HTMLElement;
    expect(root.className).toBe('site-articles list');
    const items = root.querySelectorAll('.site-articles-posts > li');
    expect(items).toHaveLength(2);
    expect(items[0].querySelector('.site-articles-title')).toHaveAttribute(
      'href',
      '/item/1'
    );
    expect(items[0].querySelector('.site-articles-title')).toHaveTextContent(
      'One'
    );
    expect(items[0].querySelector('p')).toHaveTextContent('First words');
    expect(items[0].querySelector('.site-read-more')).toHaveAttribute(
      'href',
      '/item/1'
    );
    expect(items[0].querySelector('.site-read-more')).toHaveTextContent(
      'Read More…'
    );
    // No excerpt, no empty paragraph.
    expect(items[1].querySelector('p')).toBeNull();
    expect(
      Array.from(root.querySelectorAll('.site-articles-titles a')).map(
        a => a.textContent
      )
    ).toStrictEqual(['One', 'Two']);
    // No cover, no picture.
    expect(root.querySelectorAll('img')).toHaveLength(0);
  });

  // SMN-105: the cover picture above each post, as the original blog.
  test('a post with a cover shows it above its title, full size, out of the reading order', () => {
    const { container } = show(
      [{ id: 'a', type: 'articles', layout: 'list' }],
      {
        a: [
          {
            id: '1',
            title: 'One',
            CoverAsset: { url: 'https://res.test/image/upload/a.png' }
          },
          { id: '2', title: 'Two' }
        ]
      }
    );
    const items = container.querySelectorAll('.site-articles-posts > li');
    const first = items[0].firstElementChild as HTMLElement;
    expect(first.tagName).toBe('A');
    expect(first).toHaveAttribute('aria-hidden', 'true');
    expect(first).toHaveAttribute('tabindex', '-1');
    expect(first.querySelector('img')).toHaveAttribute(
      'src',
      'https://res.test/image/upload/a.png'
    );
    expect(first.querySelector('img')).toHaveAttribute('loading', 'lazy');
    expect(items[1].querySelector('img')).toBeNull();
    expect(
      container.querySelectorAll('.site-articles-titles img')
    ).toHaveLength(0);
  });
  test('an excerpt shows without HTML, falls back to the text, and none shows no paragraph', () => {
    const { container } = show(
      [{ id: 'a', type: 'articles', layout: 'list' }],
      {
        a: [
          { id: '1', title: 'One', excerpt: '<p>Hi&nbsp;<b>there</b></p>' },
          {
            id: '2',
            title: 'Two',
            excerpt: '  ',
            content: '<p>From the text</p>'
          },
          { id: '3', title: 'Three', excerpt: ' ', content: '' }
        ]
      }
    );
    const items = container.querySelectorAll('.site-articles-posts > li');
    expect(items[0].querySelector('p')?.textContent).toBe('Hi there');
    expect(items[1].querySelector('p')?.textContent).toBe('From the text');
    expect(items[2].querySelector('p')).toBeNull();
  });

  test('Read More names its post; the title column is one tab stop less', () => {
    const { container } = show(
      [{ id: 'a', type: 'articles', layout: 'list' }],
      {
        a: posts
      }
    );
    expect(container.querySelector('.site-read-more')).toHaveAttribute(
      'aria-label',
      'Read More: One'
    );
    const titles = container.querySelector(
      '.site-articles-titles'
    ) as HTMLElement;
    expect(titles).toHaveAttribute('aria-hidden', 'true');
    expect(titles.querySelector('a')).toHaveAttribute('tabindex', '-1');
  });

  test('no posts, nothing', () => {
    const { container } = show([{ id: 'a', type: 'articles', layout: 'list' }]);
    expect(container.querySelector('.site-articles')).toBeNull();
  });

  test('the CSS puts the titles beside the posts from 1024px', () => {
    const css = readFileSync('public/website.css', 'utf8');
    expect(css).toMatch(
      /@container \(min-width: 1024px\) \{\s*\.site-articles\.list \{\s*grid-template-columns: minmax\(0, 2fr\) minmax\(0, 1fr\);/
    );
  });
});

// SMN-104: a linked card keeps its colours; footer pictures sit side by side.
describe('second comparison fixes', () => {
  const css = () => readFileSync('public/website.css', 'utf8');
  test('a card with a link is not the link colour', () => {
    expect(css()).toMatch(/\.site a\.site-card \{[^}]*color: inherit;/);
  });
  test('footer pictures are inline, at most 140 px in airy', () => {
    expect(css()).toMatch(/\.site-footer-image \{\s*display: inline-block;/);
    expect(css()).toMatch(
      /\.site-style-airy \.site-footer-image img \{\s*max-width: 140px;/
    );
  });
});

// SMN-105: phone layout.
describe('phone layout', () => {
  const css = () => readFileSync('public/website.css', 'utf8');
  test('picture under the text on a phone is a class, and the CSS orders it below 768 px', () => {
    const { container } = show([
      {
        id: 's',
        type: 'split',
        heading: 'H',
        imageUrl: 'p.png',
        imageBelow: true
      },
      { id: 't', type: 'split', heading: 'H', imageUrl: 'p.png' }
    ]);
    const [below, normal] = Array.from(
      container.querySelectorAll('.site-split')
    );
    expect(below).toHaveClass('image-below');
    expect(normal).not.toHaveClass('image-below');
    expect(css()).toMatch(
      /@container \(max-width: 767\.98px\) \{\s*\.site-split\.image-below > img \{\s*order: 2;/
    );
  });
  test('airy big headings are 45 px at every width; plan cards keep two columns', () => {
    expect(css()).toMatch(
      /\.site-style-airy \.site-page h1,\n\.site-style-airy \.site-page h2 \{[^}]*font-size: 45px;/
    );
    expect(css()).not.toMatch(
      /font-size: 36px;\n\}\n\.site-style-airy \.site-page p/
    );
    expect(css()).toMatch(
      /\n\.site-style-airy \.site-plan \{\n  grid-template-columns: auto minmax\(0, 1fr\);/
    );
    // Review: long words break; the narrowest pages put the price above; the list cover is not cropped.
    expect(css()).toMatch(/font-size: 45px;\n  overflow-wrap: anywhere;/);
    expect(css()).toMatch(
      /@container \(max-width: 359\.98px\) \{\s*\.site-style-airy \.site-plan \{\s*grid-template-columns: minmax\(0, 1fr\);/
    );
    expect(css()).toMatch(
      /\.site-articles-posts img \{[^}]*aspect-ratio: auto;[^}]*object-fit: initial;/
    );
  });
});

describe('the message form', () => {
  test('inputs show their label and * as placeholder', () => {
    const { container } = show([{ id: 'f', type: 'form' }]);
    const placeholders = Array.from(
      container.querySelectorAll('.site-form-field input, textarea')
    ).map(e => e.getAttribute('placeholder'));
    expect(placeholders).toStrictEqual([
      'First name 名*',
      'Last name 姓*',
      'Email 邮箱*',
      'Message 留言*'
    ]);
  });
});
