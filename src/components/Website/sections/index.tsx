import { cloneElement, isValidElement, useEffect, useState } from 'react';
import iItem from '@/types/iItem';
import { iWebsite, iWebsiteSection } from '@/types/iWebsite';
import WebsiteService from '@/serivices/WebsiteService';
import ItemService from '@/serivices/ItemService';
import MessageForm from '@/components/Website/MessageForm';
import { getBlockClass, getBlockRules } from '@/components/Website/blockCss';

type iSection = {
  section: iWebsiteSection;
  website: iWebsite;
  preview?: string;
  articles?: iItem[];
  // The page shown, which a message form names (specs/006).
  pageSlug?: string;
  // Every articles section's items by id, for the blocks inside a row.
  articlesById?: { [sectionId: string]: iItem[] };
};

// A band's buttons (specs/005-website-blocks, slice 88a): the first in the main colour, a second in the second colour,
// and a small note under them. A button shows only with both its text and its link.
export const Buttons = ({ section, website, preview }: iSection) => {
  const first = WebsiteService.getHref(website, section.buttonUrl, preview);
  const second = WebsiteService.getHref(website, section.button2Url, preview);
  const hasFirst = !!(first && section.buttonText);
  const hasSecond = !!(second && section.button2Text);
  if (!hasFirst && !hasSecond && !section.note) return null;
  return (
    <div className={'site-buttons'}>
      {hasFirst ? (
        <a className={'site-button'} href={first}>
          {section.buttonText}
        </a>
      ) : null}
      {hasSecond ? (
        <a className={'site-button second'} href={second}>
          {section.button2Text}
        </a>
      ) : null}
      {section.note ? <p className={'site-note'}>{section.note}</p> : null}
    </div>
  );
};

// SMN-102: "show the whole picture" keeps the banner at least as tall as its picture is at that width.
const getHeroRatio = (section: iWebsiteSection) => {
  const width = intIn(section.imageWidth, 1, 20000);
  const height = intIn(section.imageHeight, 1, 20000);
  return section.fitImage === true && section.imageUrl && width && height
    ? `${width} / ${height}`
    : undefined;
};
export const Hero = ({ section, website, preview }: iSection) => (
  <section
    className={`site-hero${section.imageUrl ? ' with-image' : ''}${section.fullWidth === true ? ' site-full' : ''}${section.darkText === true ? ' dark-text' : ''}${getHeroRatio(section) ? ' site-hero-fit' : ''}`}
    style={
      section.imageUrl
        ? {
            backgroundImage: `url("${encodeURI(section.imageUrl)}")`,
            ...(getHeroRatio(section)
              ? { aspectRatio: getHeroRatio(section) }
              : {})
          }
        : undefined
    }
  >
    {section.heading ? <h1>{section.heading}</h1> : null}
    {section.subheading ? <p>{section.subheading}</p> : null}
    <Buttons section={section} website={website} preview={preview} />
  </section>
);

// Image beside text (spec 005, slice 88a): the image on the left or right from 768px of page width, above the text
// when narrower. The text is plain; its line breaks show.
export const Split = ({ section, website, preview }: iSection) => (
  <section
    className={`site-split image-${section.imageSide === 'right' ? 'right' : 'left'}${section.imageBelow === true ? ' image-below' : ''}`}
  >
    {section.imageUrl ? (
      <img src={section.imageUrl} alt={section.imageAlt || ''} />
    ) : null}
    <div className={'site-split-text'}>
      {section.heading ? <h2>{section.heading}</h2> : null}
      {section.text ? <p>{section.text}</p> : null}
      <Buttons section={section} website={website} preview={preview} />
    </div>
  </section>
);

// Card grid (spec 005, slice 88b): 2, 3 or 4 columns on a wide site, 2 on a tablet, 1 on a phone. A card with a
// usable link is a link as a whole.
export const Cards = ({ section, website, preview }: iSection) => {
  const columns = ['2', '3', '4'].includes(`${section.columns}`)
    ? section.columns
    : '3';
  const items: any[] = Array.isArray(section.items) ? section.items : [];
  return (
    <section
      className={`site-cards columns-${columns}${section.boxed === true ? ' boxed' : ''}`}
    >
      {section.heading ? <h2>{section.heading}</h2> : null}
      {section.intro ? (
        <p className={'site-cards-intro'}>{section.intro}</p>
      ) : null}
      <ul>
        {items.map((item, index) => {
          const href = WebsiteService.getHref(website, item?.link, preview);
          const card = (
            <>
              {item?.imageUrl ? <img src={item.imageUrl} alt={''} /> : null}
              <div>
                {item?.title ? <h3>{item.title}</h3> : null}
                {item?.text ? <p>{item.text}</p> : null}
              </div>
            </>
          );
          return (
            <li key={index}>
              {href ? (
                <a className={'site-card'} href={href}>
                  {card}
                </a>
              ) : (
                <div className={'site-card'}>{card}</div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
};

// Pricing plans (spec 005, slice 88c): side by side as the site's width allows, one under another on a phone; a
// highlighted plan stands out. A plan's button shows with both its text and a usable link.
export const Pricing = ({ section, website, preview }: iSection) => {
  const plans: any[] = Array.isArray(section.plans) ? section.plans : [];
  return (
    <section className={'site-pricing'}>
      {section.heading ? <h2>{section.heading}</h2> : null}
      {section.intro ? (
        <p className={'site-cards-intro'}>{section.intro}</p>
      ) : null}
      <ul>
        {plans.map((plan, index) => {
          const href = WebsiteService.getHref(
            website,
            plan?.buttonUrl,
            preview
          );
          const features: string[] = Array.isArray(plan?.features)
            ? plan.features.filter(
                (line: unknown) => typeof line === 'string' && line.trim()
              )
            : [];
          return (
            <li
              key={index}
              className={`site-plan${plan?.highlight === true ? ' highlight' : ''}`}
            >
              {plan?.name ? <h3>{plan.name}</h3> : null}
              <p className={'site-price'}>
                <strong>{plan?.price}</strong>
                {plan?.period ? <span> {plan.period}</span> : null}
              </p>
              {features.length > 0 ? (
                <ul>
                  {features.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
              ) : null}
              {href && plan?.buttonText ? (
                <a className={'site-button'} href={href}>
                  {plan.buttonText}
                </a>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
};

const MAP_HEIGHTS = ['small', 'medium', 'large'];

// Mainland China's time zones, with their old names (specs/007-website-hubspot-map). Hong Kong and Macau load
// Google Maps.
const CHINA_TIME_ZONES = [
  'Asia/Shanghai',
  'Asia/Urumqi',
  'Asia/Chongqing',
  'Asia/Chungking',
  'Asia/Harbin',
  'Asia/Kashgar',
  'PRC'
];

// In WeChat, or in a browser set to a mainland China time zone, the China map (Amap) is the one that loads. No IP
// lookup: these two cover most visitors in China, and the switch link covers the rest.
export const prefersChinaMap = () => {
  if (/MicroMessenger/i.test(navigator.userAgent)) return true;
  try {
    return CHINA_TIME_ZONES.includes(
      Intl.DateTimeFormat().resolvedOptions().timeZone
    );
  } catch {
    return false;
  }
};

const isHttps = (value: unknown) => /^https:\/\//.test(`${value || ''}`);

// A map on its own (spec 005, slice 88c): the content's full width, sandboxed as the Contact block's map. With a China
// map link too (spec 007), the visitor's browser picks one after loading; until then an empty box of the map's height,
// so no visitor loads both maps.
export const MapBlock = ({ section }: iSection) => {
  const china =
    isHttps(section.mapUrl) && isHttps(section.chinaMapUrl)
      ? section.chinaMapUrl
      : null;
  // SMN-94: without a China link, a picture can stand in for it (the map site's own picture of the place).
  const picture = !china && section.imageUrl ? `${section.imageUrl}` : null;
  const switchable = !!(china || picture);
  const [showChina, setShowChina] = useState<boolean | null>(
    switchable ? null : false
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the visitor's browser is only known after hydration
    if (switchable) setShowChina(prefersChinaMap());
  }, [switchable]);

  if (!isHttps(section.mapUrl)) return null;
  return (
    <section
      className={`site-map-block ${MAP_HEIGHTS.includes(`${section.height}`) ? section.height : 'medium'}${section.fullWidth === true ? ' site-full' : ''}`}
    >
      {showChina === null ? (
        <div className={'site-map'} aria-hidden={'true'} />
      ) : showChina && picture ? (
        <img
          className={'site-map site-map-picture'}
          src={picture}
          alt={section.imageAlt || ''}
        />
      ) : (
        <iframe
          className={'site-map'}
          src={showChina ? china : section.mapUrl}
          title={'Map'}
          loading={'lazy'}
          sandbox={'allow-scripts allow-same-origin allow-popups'}
          referrerPolicy={'no-referrer'}
        />
      )}
      {switchable && showChina !== null ? (
        <button
          type={'button'}
          className={'site-map-switch'}
          onClick={() => setShowChina(!showChina)}
        >
          {'Switch map 切换地图'}
        </button>
      ) : null}
    </section>
  );
};

// The API cleans this HTML when it is saved and again when published; the Reader's CSP also blocks inline script.
export const Text = ({ section }: iSection) => (
  <section
    className={'site-text'}
    dangerouslySetInnerHTML={{ __html: `${section.html || ''}` }}
  />
);

export const Image = ({ section }: iSection) =>
  section.url ? (
    <figure className={'site-image'}>
      <img src={section.url} alt={section.alt || ''} />
      {section.caption ? <figcaption>{section.caption}</figcaption> : null}
    </figure>
  ) : null;

export const Gallery = ({ section }: iSection) => (
  <section className={'site-gallery'}>
    {(section.images || [])
      .filter((image: { url?: string }) => image.url)
      .map(
        (
          image: { assetId: string; url: string; alt?: string },
          index: number
        ) => (
          <img
            key={`${image.assetId}-${index}`}
            src={image.url}
            alt={image.alt || ''}
          />
        )
      )}
  </section>
);

export const Contact = ({ section, website }: iSection) => {
  const { phone, email, address } = website.company;
  return (
    <section className={'site-contact'}>
      <h2>Contact 联系我们</h2>
      <ul>
        {section.showPhone && phone ? (
          <li>
            <a href={`tel:${phone.replace(/[^0-9+]/g, '')}`}>{phone}</a>
          </li>
        ) : null}
        {section.showEmail && email ? (
          <li>
            <a href={`mailto:${email}`}>{email}</a>
          </li>
        ) : null}
        {section.showAddress && address ? <li>{address}</li> : null}
      </ul>
      {/^https:\/\//.test(`${section.mapUrl || ''}`) ? (
        // Any https page can be set here, so it is sandboxed: it cannot navigate this page or submit forms.
        <iframe
          className={'site-map'}
          src={section.mapUrl}
          title={'Map'}
          loading={'lazy'}
          sandbox={'allow-scripts allow-same-origin allow-popups'}
          referrerPolicy={'no-referrer'}
        />
      ) : null}
    </section>
  );
};

// layout "featured" (SMN-94): the first post large, the others as a list of titles beside it.
export const Articles = ({ section, articles }: iSection) => {
  if (!articles || articles.length === 0) return null;
  const featured = section.layout === 'featured';
  const link = (item: iItem, withCover: boolean) => (
    <a href={`/item/${item.id}`}>
      {withCover ? (
        <img src={ItemService.getCoverImageUrl(item)} alt={''} />
      ) : null}
      <span>{item.title}</span>
    </a>
  );
  // layout "list" (SMN-104, as the original blog page): each post's title, excerpt and Read More, one under another,
  // and the titles again in a column beside them (under them on a narrow page).
  if (section.layout === 'list') {
    return (
      <section className={'site-articles list'}>
        <ul className={'site-articles-posts'}>
          {articles.map(item => {
            // As shared: the excerpt, or the text's start, without its HTML (review: tags showed as text).
            const excerpt = ItemService.getShareDescription(item);
            return (
              <li key={item.id}>
                {/* The cover picture above the post, as the original blog (SMN-105); a post without one shows none.
                    Part of the title link for a pointer, hidden from screen readers (the title says it). */}
                {item.CoverAsset?.url ? (
                  <a
                    href={`/item/${item.id}`}
                    tabIndex={-1}
                    aria-hidden={'true'}
                  >
                    {/* Full width of the column: the picture as uploaded, not the 300 px thumbnail. */}
                    <img
                      src={`${item.CoverAsset.url}`}
                      alt={''}
                      loading={'lazy'}
                    />
                  </a>
                ) : null}
                <a href={`/item/${item.id}`} className={'site-articles-title'}>
                  {item.title}
                </a>
                {excerpt ? <p>{excerpt}</p> : null}
                {/* Named by its post for screen readers (review); the visible words as the original's. */}
                <a
                  href={`/item/${item.id}`}
                  className={'site-read-more'}
                  aria-label={`Read More: ${item.title}`}
                >
                  {'Read More…'}
                </a>
              </li>
            );
          })}
        </ul>
        {/* The same posts again, so a reader can jump to one; one tab stop each is enough (review). */}
        <ul className={'site-articles-titles'} aria-hidden={'true'}>
          {articles.map(item => (
            <li key={item.id}>
              <a href={`/item/${item.id}`} tabIndex={-1}>
                <span>{item.title}</span>
              </a>
            </li>
          ))}
        </ul>
      </section>
    );
  }
  if (!featured) {
    return (
      <section className={'site-articles'}>
        <ul>
          {articles.map(item => (
            <li key={item.id}>{link(item, true)}</li>
          ))}
        </ul>
      </section>
    );
  }
  const [first, ...rest] = articles;
  return (
    <section className={'site-articles featured'}>
      <div className={'site-featured-post'}>{link(first, true)}</div>
      {rest.length > 0 ? (
        <ul>
          {rest.map(item => (
            <li key={item.id}>{link(item, false)}</li>
          ))}
        </ul>
      ) : null}
    </section>
  );
};

// Buttons on their own (SMN-96): the band's buttons as a block.
export const ButtonsBlock = (props: iSection) => {
  const buttons = Buttons(props);
  return buttons ? (
    <section className={'site-buttons-block'}>{buttons}</section>
  ) : null;
};

// A small card (SMN-96): an icon, a title and a line of text; a link makes the whole card a link.
export const Tile = ({ section, website, preview }: iSection) => {
  const href = WebsiteService.getHref(website, section.link, preview);
  const body = (
    <>
      {section.imageUrl ? (
        <img
          className={'site-tile-icon'}
          src={section.imageUrl}
          alt={section.imageAlt || ''}
        />
      ) : null}
      <div className={'site-tile-body'}>
        {section.title ? (
          <h3 className={'site-tile-title'}>{section.title}</h3>
        ) : null}
        {section.text ? (
          <p className={'site-tile-text'}>{section.text}</p>
        ) : null}
      </div>
    </>
  );
  return href ? (
    <a className={'site-tile'} href={href}>
      {body}
    </a>
  ) : (
    <section className={'site-tile'}>{body}</section>
  );
};

// Row (SMN-96): blocks side by side or stacked, drawn through the same SECTIONS map, so a row can hold a row.
// Values outside the lists fall back to the defaults.
const pick = (value: unknown, allowed: string[], fallback: string) =>
  allowed.includes(`${value}`) ? `${value}` : fallback;
const BASES = ['1/4', '1/3', '2/5', '1/2', '3/5', '2/3', '3/4', 'full'];

export const Row = (props: iSection) => {
  const { section } = props;
  const sizes = ['none', 'small', 'medium', 'large'];
  const blocks: iWebsiteSection[] = Array.isArray(section.blocks)
    ? section.blocks
    : [];
  const background = /^#[0-9a-fA-F]{6}$/.test(`${section.background}`)
    ? { '--flex-bg': section.background }
    : undefined;
  const justify = pick(
    section.justify,
    ['start', 'center', 'end', 'space-between', 'space-around'],
    'start'
  );
  const align = pick(
    section.align,
    ['start', 'center', 'end', 'stretch'],
    'stretch'
  );
  return (
    <section
      className={`site-flex site-flex-${pick(section.width, ['boxed', 'full'], 'boxed')} site-pad-${pick(section.padding, sizes, 'medium')}`}
      style={background as any}
    >
      <div
        className={`site-flex-inner site-dir-${pick(section.direction, ['row', 'column'], 'row')} site-justify-${justify} site-align-${align} site-gap-${pick(section.gap, sizes, 'medium')}${section.wrap === false ? ' site-nowrap' : ''}`}
      >
        {blocks.map(block => {
          const Block = SECTIONS[block.type];
          if (!Block) return null;
          const basis = BASES.includes(`${block.basis}`)
            ? ` site-basis-${block.basis.replace('/', '-')}`
            : '';
          return (
            <div key={block.id} className={`site-flex-item${basis}`}>
              <Block
                {...props}
                section={block}
                articles={props.articlesById?.[block.id]}
              />
            </div>
          );
        })}
      </div>
    </section>
  );
};

// Block style (SMN-97): the same values the API checks, re-checked here. Bad or absent values are left out.
const HEX = /^#[0-9a-fA-F]{6}$/;
const intIn = (value: unknown, min: number, max: number) =>
  typeof value === 'number' &&
  Number.isInteger(value) &&
  value >= min &&
  value <= max
    ? value
    : undefined;

const CLASS_NAMES = /^[A-Za-z_-][A-Za-z0-9_-]*( [A-Za-z_-][A-Za-z0-9_-]*)*$/;
// SMN-113: the block's id, for links such as #about. site-... is the Reader's own (site-menu).
export const ANCHOR = /^(?!site-)[a-z][a-z0-9-]{0,39}$/;

export const getBlockStyle = (
  section: iWebsiteSection
): {
  className?: string;
  style?: { [property: string]: string };
  id?: string;
} => {
  const raw = section.style;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const style: { [property: string]: string } = {};
  const px = (key: string, property: string, min: number, max: number) => {
    const value = intIn(raw[key], min, max);
    if (value !== undefined) style[property] = `${value}px`;
  };
  // backgroundColor, not the shorthand, which would wipe a hero's picture. A row has its own background.
  if (section.type !== 'row' && HEX.test(`${raw.background}`))
    style.backgroundColor = raw.background;
  if (['left', 'center', 'right'].includes(`${raw.align}`))
    style.textAlign = raw.align;
  px('padding', 'padding', 0, 64);
  px('cornerRadius', 'borderRadius', 0, 24);
  px('spaceAbove', 'marginTop', 0, 96);
  px('spaceBelow', 'marginBottom', 0, 96);
  if (intIn(raw.maxWidth, 320, 1200) !== undefined) {
    style.maxWidth = `${raw.maxWidth}px`;
    style.marginInline = 'auto';
    // The width includes the padding, so 600 means 600 wide.
    style.boxSizing = 'border-box';
  }
  const classes: string[] = [];
  if (HEX.test(`${raw.textColor}`)) {
    classes.push('site-has-color');
    style['--block-text'] = raw.textColor;
  }
  // Its per-device rules (SMN-102) name it by a class from its id.
  if (getBlockRules(section)) classes.push(getBlockClass(section) as string);
  // The site's own class names, for its custom CSS (SMN-99).
  if (
    typeof raw.className === 'string' &&
    raw.className.length <= 100 &&
    CLASS_NAMES.test(raw.className)
  )
    classes.push(raw.className);
  return {
    className: classes.length > 0 ? classes.join(' ') : undefined,
    style: Object.keys(style).length > 0 ? style : undefined,
    id:
      typeof raw.anchor === 'string' && ANCHOR.test(raw.anchor)
        ? raw.anchor
        : undefined
  };
};

// SMN-98: an empty block of a set height.
export const Space = ({ section }: iSection) => {
  const height =
    section.size === 'custom'
      ? (intIn(section.height, 1, 400) ?? 24)
      : ({ small: 24, medium: 48, large: 96 } as { [size: string]: number })[
          `${section.size}`
        ] || 24;
  return (
    <div
      className={'site-space'}
      style={{ height: `${height}px` }}
      aria-hidden={'true'}
    />
  );
};

// SMN-101: a title and an optional line under it. Sizes are classes in /website.css (large follows the page width);
// a custom size is a variable the same rule reads. The page's h1 is the hero's, so this is an h2.
const HEADING_SIZES = ['small', 'medium', 'large'];
export const Heading = ({ section }: iSection) => {
  // No empty heading for screen readers (review): a block saved without a title shows nothing.
  if (!`${section.title ?? ''}`.trim()) return null;
  const fontSize =
    section.size === 'custom' ? intIn(section.fontSize, 12, 96) : undefined;
  const size =
    fontSize !== undefined
      ? 'custom'
      : HEADING_SIZES.includes(`${section.size}`)
        ? section.size
        : 'medium';
  return (
    <section
      // Centred (unless the style aligns it left or right), the line is kept to a readable width in the middle.
      className={`site-heading site-heading-${size}${
        ['left', 'right'].includes(`${section.style?.align}`)
          ? ''
          : ' site-heading-centred'
      }`}
      style={
        fontSize !== undefined
          ? ({ '--heading-size': `${fontSize}px` } as any)
          : undefined
      }
    >
      <h2 className={'site-heading-title'}>{section.title}</h2>
      {section.text ? (
        <p className={'site-heading-text'}>{section.text}</p>
      ) : null}
    </section>
  );
};

// Every block gets its style on its outermost element, with no wrapper element, so selectors such as
// `.site-page > section` and `.site-flex-item > *` keep matching. An inline style already there is kept.
const withStyle = (Block: (props: iSection) => any) => {
  // Never call SECTIONS[type] as a plain function: a block's hooks live in this component.
  const Styled = (props: iSection) => {
    const element = Block(props);
    const { className, style, id } = getBlockStyle(props.section);
    if (!isValidElement<any>(element) || (!className && !style && !id))
      return element;
    return cloneElement(element, {
      className: [element.props.className, className].filter(Boolean).join(' '),
      style: { ...element.props.style, ...style },
      ...(id ? { id } : {})
    });
  };
  Styled.displayName = `Styled(${Block.name || 'Block'})`;
  return Styled;
};

const BLOCKS: { [type: string]: (props: iSection) => any } = {
  hero: Hero,
  split: Split,
  cards: Cards,
  pricing: Pricing,
  map: MapBlock,
  form: MessageForm,
  text: Text,
  image: Image,
  gallery: Gallery,
  contact: Contact,
  articles: Articles,
  row: Row,
  buttons: ButtonsBlock,
  tile: Tile,
  space: Space,
  heading: Heading
};

export const SECTIONS: { [type: string]: (props: iSection) => any } =
  Object.fromEntries(
    Object.entries(BLOCKS).map(([type, Block]) => [type, withStyle(Block)])
  );
