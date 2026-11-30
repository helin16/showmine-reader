import { iWebsiteSection } from '@/types/iWebsite';

// SMN-102: style per device. A block's style keys are its desktop values; `tablet` and `mobile` override them below
// 1024 and 768 px of site width (container queries, as /website.css, so the admin canvas shows them too). Inline styles
// cannot change with width, so these rules go in one style tag, each block named by a class from its id. Every value
// is checked again here and only known properties with numbers or colours are written, so the CSS holds nothing a
// page author typed. !important lets an override win over the block's inline desktop style (SMN-97).

type iStyle = { [key: string]: unknown };

const HEX = /^#[0-9a-fA-F]{6}$/;
const intIn = (value: unknown, min: number, max: number) =>
  typeof value === 'number' &&
  Number.isInteger(value) &&
  value >= min &&
  value <= max
    ? value
    : undefined;
const isObject = (value: unknown): value is iStyle =>
  !!value && typeof value === 'object' && !Array.isArray(value);

const TEXT =
  ':is(h1, h2, h3, h4, h5, h6, p, li, span, strong, em, small, blockquote, td, th, figcaption, label, div, a):not(.site-button)';
export const TABLET = '@container (max-width: 1023.98px)';
export const MOBILE = '@container (max-width: 767.98px)';

// The class a block's rules use, or none for an id that would not make a plain class name.
export const getBlockClass = (section: iWebsiteSection) =>
  /^[A-Za-z0-9_-]{1,64}$/.test(`${section.id}`)
    ? `sb-${section.id}`
    : undefined;

// The rules for one set of values. `isDevice`: a tablet or mobile override, which also writes the SMN-97 keys (on
// desktop those are inline) and may lift a maximum width with 0.
const getRules = (
  type: string,
  style: iStyle,
  selector: string,
  isDevice: boolean
): string[] => {
  const declarations: string[] = [];
  const px = (key: string, property: string, min: number, max: number) => {
    const value = intIn(style[key], min, max);
    if (value !== undefined) declarations.push(`${property}: ${value}px`);
  };
  if (isDevice) {
    if (type !== 'row' && HEX.test(`${style.background}`))
      declarations.push(`background-color: ${style.background}`);
    if (['left', 'center', 'right'].includes(`${style.align}`))
      declarations.push(`text-align: ${style.align}`);
    px('padding', 'padding', 0, 64);
    px('cornerRadius', 'border-radius', 0, 24);
    px('spaceAbove', 'margin-top', 0, 96);
    px('spaceBelow', 'margin-bottom', 0, 96);
    if (style.maxWidth === 0) declarations.push('max-width: none');
    else if (intIn(style.maxWidth, 320, 1200) !== undefined)
      declarations.push(
        `max-width: ${style.maxWidth}px`,
        'margin-inline: auto',
        'box-sizing: border-box'
      );
  }
  const width = intIn(style.width, 10, 100);
  if (width !== undefined)
    declarations.push(
      `width: ${width}%`,
      'margin-inline: auto',
      'box-sizing: border-box'
    );
  px('minWidth', 'min-width', 0, 1200);
  px('minHeight', 'min-height', 0, 1200);
  px('maxHeight', 'max-height', 0, 1200);
  // A height limit counts the block's padding too (browser check: airy padding made a 120 px block 200 px tall).
  if (
    (intIn(style.minHeight, 0, 1200) ?? intIn(style.maxHeight, 0, 1200)) !==
      undefined &&
    width === undefined
  )
    declarations.push('box-sizing: border-box');
  // Content taller than the limit is cut at it instead of running over the next block (review).
  if (intIn(style.maxHeight, 0, 1200) !== undefined)
    declarations.push('overflow: hidden');
  const rules: string[] = [];
  const important = (list: string[]) =>
    list.map(declaration => `${declaration} !important`).join('; ');
  if (declarations.length > 0)
    rules.push(`${selector} { ${important(declarations)} }`);
  // A picture keeps its proportions inside a height limit.
  const maxHeight = intIn(style.maxHeight, 0, 1200);
  if (maxHeight !== undefined)
    rules.push(
      `${selector} img { ${important([`max-height: ${maxHeight}px`, 'width: auto', 'max-width: 100%'])} }`
    );
  if (isDevice && HEX.test(`${style.textColor}`))
    rules.push(
      `${selector}, ${selector} ${TEXT} { ${important([`color: ${style.textColor}`])} }`
    );
  const fontSize = intIn(style.fontSize, 12, 96);
  if (isDevice && type === 'heading' && fontSize !== undefined)
    rules.push(
      `${selector} > h2.site-heading-title { ${important([`font-size: ${fontSize}px`])} }`
    );
  return rules;
};

// One block's rules: desktop (no query), then tablet, then mobile, so a phone takes the tablet values it does not
// override itself.
export const getBlockRules = (section: iWebsiteSection): string => {
  const style = section.style;
  const name = getBlockClass(section);
  if (!isObject(style) || !name) return '';
  const selector = `.site .${name}`;
  const type = `${section.type}`;
  const desktop = getRules(type, style, selector, false);
  const tablet = isObject(style.tablet)
    ? getRules(type, style.tablet, selector, true)
    : [];
  const mobile = isObject(style.mobile)
    ? getRules(type, style.mobile, selector, true)
    : [];
  // Hidden is worked out per device (a device that does not say takes the wider one's), then written for that width
  // range only, so a block shown again keeps its own display (a row stays flex).
  const isHidden = (value: unknown, inherited: boolean) =>
    typeof value === 'boolean' ? value : inherited;
  const onDesktop = style.hidden === true;
  const onTablet = isHidden(
    isObject(style.tablet) ? style.tablet.hidden : undefined,
    onDesktop
  );
  const onMobile = isHidden(
    isObject(style.mobile) ? style.mobile.hidden : undefined,
    onTablet
  );
  // In a row the block's cell goes too, so the row keeps no empty gap for it (review).
  const hide = (query: string) =>
    `${query} { ${selector}, .site .site-flex-item:has(> .${name}) { display: none !important } }`;
  return [
    ...desktop,
    ...(tablet.length ? [`${TABLET} { ${tablet.join(' ')} }`] : []),
    ...(mobile.length ? [`${MOBILE} { ${mobile.join(' ')} }`] : []),
    ...(onDesktop ? [hide('@container (min-width: 1024px)')] : []),
    ...(onTablet
      ? [hide('@container (min-width: 768px) and (max-width: 1023.98px)')]
      : []),
    ...(onMobile ? [hide(MOBILE)] : [])
  ].join('\n');
};

// Every block's rules, those inside rows too.
export const getBlockCss = (sections: iWebsiteSection[]): string =>
  sections
    .flatMap(section => [
      getBlockRules(section),
      ...(Array.isArray(section.blocks)
        ? [getBlockCss(section.blocks as iWebsiteSection[])]
        : [])
    ])
    .filter(Boolean)
    .join('\n');
