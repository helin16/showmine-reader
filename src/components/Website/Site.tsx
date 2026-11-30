import iItem from '@/types/iItem';
import { iWebsite, iWebsitePage, iWebsiteSection } from '@/types/iWebsite';
import Nav from '@/components/Website/Nav';
import { SECTIONS } from '@/components/Website/sections';
import Footer from '@/components/Website/Footer';
import { getBlockCss } from '@/components/Website/blockCss';

type iSite = {
  website: iWebsite;
  page: iWebsitePage;
  preview?: string;
  // Each articles section's items, by section id.
  articles: { [sectionId: string]: iItem[] };
};

const FONT_PAIRS = ['modern', 'classic', 'friendly'];
const COLOR = /^#[0-9a-fA-F]{6}$/;
// Theme colours as the variables /website.css reads (slice 4a adds all but the main colour).
const COLOR_VARS = {
  primaryColor: '--site-primary',
  backgroundColor: '--site-bg',
  headingColor: '--site-heading',
  secondaryColor: '--site-secondary',
  // The first button's colour (spec 005, slice 88b); absent, /website.css uses the main colour.
  buttonColor: '--site-button'
} as const;
const CONTENT_WIDTHS = [960, 1140, 1280];
const DARK_TEXT = '#212529';

// The text colour for a button of a colour: white when white has a WCAG contrast of 3 or more on it (large or bold
// text), as on most blues and greens; dark on light colours such as yellow.
export const getTextColor = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map(i => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return 1.05 / (luminance + 0.05) >= 3 ? '#ffffff' : DARK_TEXT;
};

// Only values the API allows reach the page's style.
export const getThemeStyle = (theme: iWebsite['theme'] = {}) => {
  const style: { [name: string]: string } = {};
  (Object.keys(COLOR_VARS) as (keyof typeof COLOR_VARS)[]).forEach(key => {
    if (COLOR.test(`${theme[key]}`)) {
      style[COLOR_VARS[key]] = `${theme[key]}`;
    }
  });
  // The second button's text (specs/005-website-blocks).
  if (style['--site-button']) {
    style['--site-button-text'] = getTextColor(style['--site-button']);
  }
  if (style['--site-secondary']) {
    style['--site-secondary-text'] = getTextColor(style['--site-secondary']);
  }
  if (CONTENT_WIDTHS.includes(Number(theme.contentWidth))) {
    style['--site-width'] = `${theme.contentWidth}px`;
  }
  return Object.keys(style).length > 0 ? (style as any) : undefined;
};

// A shared block leaves out the pages named in its hiddenSlugs (SMN-95).
const getShared = (list: iWebsiteSection[] = [], page: iWebsitePage) =>
  list.filter(section => !section.hiddenSlugs?.includes(page.slug));

// The page's own blocks with the layout's shared blocks above and below (slice 4b).
export const getSections = (website: iWebsite, page: iWebsitePage) => [
  ...getShared(website.layout?.sharedAbove, page),
  ...page.sections,
  ...getShared(website.layout?.sharedBelow, page)
];

// The blocks and those inside rows, for what loads data by block id (SMN-96).
export const getAllBlocks = (sections: iWebsiteSection[]): iWebsiteSection[] =>
  sections.flatMap(section => [
    section,
    ...(Array.isArray(section.blocks) ? getAllBlocks(section.blocks) : [])
  ]);

// The site's classes: its font pair, and the airy style (SMN-93) when chosen; unknown values fall back to the plain look.
export const getSiteClass = (theme: iWebsite['theme'] = {}) =>
  `site site-font-${FONT_PAIRS.includes(`${theme.fontPair}`) ? theme.fontPair : 'modern'}${
    theme.style === 'airy' ? ' site-style-airy' : ''
  }`;

// Side by side (SMN-94): two blocks in a row that both have sideBySide form one pair; a lone one, or the third of three,
// renders as usual. Reading left to right, so three in a row pair the first two. Shared blocks above and below pair
// only among themselves, as the admin canvas draws them apart from the page's blocks.
export const groupSideBySide = (
  sections: iWebsiteSection[]
): iWebsiteSection[][] => {
  const groups: iWebsiteSection[][] = [];
  for (let i = 0; i < sections.length; i++) {
    if (
      sections[i].sideBySide === true &&
      sections[i + 1]?.sideBySide === true
    ) {
      groups.push([sections[i], sections[i + 1]]);
      i++;
    } else {
      groups.push([sections[i]]);
    }
  }
  return groups;
};

// The site's own CSS (SMN-99), as the API allows it: no `<`, so it cannot end the style tag. Set as HTML because React
// would escape `>` in child selectors.
export const getCustomCss = (theme: iWebsite['theme'] = {}) =>
  typeof theme.customCss === 'string' &&
  theme.customCss.length <= 20000 &&
  !theme.customCss.includes('<') &&
  theme.customCss.trim()
    ? theme.customCss
    : undefined;

const Site = ({ website, page, preview, articles }: iSite) => {
  const customCss = getCustomCss(website.theme);
  // Style per device (SMN-102), before the site's own CSS so that still has the last word.
  const blockCss = getBlockCss(getSections(website, page));
  return (
    <div
      className={getSiteClass(website.theme)}
      style={getThemeStyle(website.theme)}
    >
      {/* In the body, so it comes after /website.css and wins at the same specificity. */}
      {blockCss ? (
        <style
          data-block-css={''}
          dangerouslySetInnerHTML={{ __html: blockCss }}
        />
      ) : null}
      {customCss ? (
        <style
          data-site-css={''}
          dangerouslySetInnerHTML={{ __html: customCss }}
        />
      ) : null}
      {preview || website.isPreview ? (
        <p className={'site-preview-note'}>Preview 预览</p>
      ) : null}
      <Nav website={website} currentSlug={page.slug} preview={preview} />
      <main className={'site-page'}>
        {[
          ...groupSideBySide(getShared(website.layout?.sharedAbove, page)),
          ...groupSideBySide(page.sections),
          ...groupSideBySide(getShared(website.layout?.sharedBelow, page))
        ].map(group => {
          const blocks = group.map(section => {
            const Section = SECTIONS[section.type];
            return Section ? (
              <Section
                key={section.id}
                section={section}
                website={website}
                preview={preview}
                articles={articles[section.id]}
                articlesById={articles}
                pageSlug={page.slug}
              />
            ) : null;
          });
          return group.length === 2 ? (
            <div key={group[0].id} className={'site-row'}>
              {blocks}
            </div>
          ) : (
            blocks
          );
        })}
      </main>
      <Footer website={website} preview={preview} />
    </div>
  );
};

export default Site;
