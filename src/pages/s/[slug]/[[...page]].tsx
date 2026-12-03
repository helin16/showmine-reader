import Head from 'next/head';
import Header from '@/components/Header';
import Page404 from '@/components/Page404';
import Site, { getAllBlocks, getSections } from '@/components/Website/Site';
import WebsiteService from '@/serivices/WebsiteService';
import ItemService from '@/serivices/ItemService';
import { OP_GTE, OP_LT } from '@/helper/ServiceHelper';
import iItem from '@/types/iItem';
import { iWebsite, iWebsitePage, iWebsiteSection } from '@/types/iWebsite';

// A company's website (showmine-admin specs/001-website-builder, contracts/reader-routes.md).
// At /s/_host on a website's own host (SMN-79): next.config.js rewrites its pages here.
export const HOST_SLUG = '_host';
// ShowMine's automated checks, which are not counted as views (as on the item page).
const E2E_USER_AGENT = 'ShowMine-E2E';
type iWebsitePageProps = {
  website?: iWebsite;
  page?: iWebsitePage;
  preview?: string;
  articles?: { [sectionId: string]: iItem[] };
  isRateLimited?: boolean;
};

const WebsitePage = ({
  website,
  page,
  preview,
  articles,
  isRateLimited
}: iWebsitePageProps) => {
  if (isRateLimited === true) {
    return (
      <Page404
        title={'Too Many Requests 访问过于频繁'}
        description={
          'Please wait a few minutes and try again. 请等待几分钟后重试。'
        }
      />
    );
  }
  if (!website || !page) {
    return <Page404 />;
  }
  // The page's own, then the site's, then the company's (FR-021).
  const title =
    page.seo?.title ||
    (page.slug === website.pages[0]?.slug ? website.seo?.title : '') ||
    page.title;
  // After "|": the site's name (SMN-100), else the company's.
  const siteName = website.seo?.siteName?.trim() || website.company.name;
  // One address for search engines wherever the page is opened (SMN-79): own domain, subdomain, else the Reader's.
  const siteUrl =
    website.siteUrl ||
    `${process.env.NEXT_PUBLIC_READER_BASE_URL || ''}/s/${website.slug}`;
  const isHome = page.slug === website.pages[0]?.slug;
  return (
    <>
      <Header
        title={title === siteName ? title : `${title} | ${siteName}`}
        description={page.seo?.description || website.seo?.description || ''}
        image={
          page.seo?.imageUrl || website.seo?.imageUrl || website.company.logoUrl
        }
        icon={website.seo?.faviconUrl}
        url={
          preview || website.isPreview
            ? undefined
            : isHome
              ? siteUrl
              : `${siteUrl}/${page.slug}`
        }
      />
      {preview || website.isPreview ? (
        <Head>
          <meta name={'robots'} content={'noindex'} />
        </Head>
      ) : null}
      <Site
        website={website}
        page={page}
        preview={preview}
        articles={articles || {}}
      />
    </>
  );
};

// Minutes Melbourne is ahead of UTC at a moment.
const melbourneOffset = (at: Date) => {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: 'Australia/Melbourne',
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    })
      .formatToParts(at)
      .map(({ type, value }) => [type, Number(value)])
  );
  return (
    (Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day,
      parts.hour,
      parts.minute
    ) -
      at.getTime()) /
    60000
  );
};

// The start of a day (YYYY-MM-DD) in Melbourne. The offset is read again at the first guess, so the days summer time
// starts or ends come out right.
// ponytail: Melbourne for every website; a website time zone setting if sites outside it ask for one.
const startOfDay = (day: string, addDays = 0) => {
  const utc = Date.UTC(
    Number(day.slice(0, 4)),
    Number(day.slice(5, 7)) - 1,
    Number(day.slice(8, 10)) + addDays
  );
  const guess = new Date(utc - melbourneOffset(new Date(utc)) * 60000);
  return new Date(utc - melbourneOffset(guess) * 60000);
};

// SMN-112 (showmine-admin specs/020-website-articles-source): the block's source company, tags (tagName as saved
// before), days and order.
const articleQuery = (website: iWebsite, section: iWebsiteSection) => {
  const now = new Date();
  const end = section.to ? startOfDay(section.to, 1) : now;
  const tags = (
    Array.isArray(section.tagNames) ? section.tagNames : [section.tagName]
  ).filter((tag: unknown) => typeof tag === 'string' && tag.trim() !== '');
  return {
    companyId: section.companyId || website.companyId,
    params: {
      perPage: section.count || 3,
      currentPage: 1,
      include: 'CoverAsset',
      sort: section.sort === 'oldest' ? 'publishedAt:ASC' : 'publishedAt:DESC',
      where: JSON.stringify({
        isActive: true,
        publishedAt: {
          [OP_LT]: (end < now ? end : now).toISOString(),
          ...(section.from
            ? { [OP_GTE]: startOfDay(section.from).toISOString() }
            : {})
        }
      }),
      ...(tags.length > 0 ? { tagNames: tags.join(',') } : {})
    }
  };
};

// An articles section that fails to load is left empty; it never takes the page down.
const loadArticles = async (website: iWebsite, page: iWebsitePage) => {
  const sections = getAllBlocks(getSections(website, page)).filter(
    section => section.type === 'articles'
  );
  const lists = await Promise.all(
    sections.map(section =>
      // Inside the promise, so a bad day in a copy empties only its block.
      Promise.resolve()
        .then(() => {
          const { companyId, params } = articleQuery(website, section);
          return ItemService.getAllItemsUnderCompany(companyId, params);
        })
        .then(resp => resp.data || [])
        .catch((err: Error) => {
          console.error(err.message);
          return [];
        })
    )
  );
  return Object.fromEntries(
    sections.map((section, index) => [section.id, lists[index]])
  );
};

// The visitor's query string, without the route's own slug and page.
const toSearch = (query: Record<string, unknown> = {}) => {
  const search = new URLSearchParams(
    Object.entries(query)
      .filter(([key]) => key !== 'slug' && key !== 'page')
      .flatMap(([key, value]) =>
        (Array.isArray(value) ? value : [value]).map(item => [key, `${item}`])
      )
  ).toString();
  return search ? `?${search}` : '';
};

// Errors are logged by message only: an axios error carries its request headers, including the server key.
export const getServerSideProps = async ({ params, query, req, res }: any) => {
  // Drafts only at the Reader's own /s/ address.
  const preview =
    params.slug !== HOST_SLUG && typeof query?.preview === 'string'
      ? query.preview
      : undefined;
  if (preview !== undefined) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex');
    res.setHeader('Referrer-Policy', 'no-referrer');
  }
  try {
    const pageSlug = Array.isArray(params.page)
      ? params.page.join('/')
      : undefined;
    // On a website's own host (SMN-79, src/proxy.ts): the host names the website, and its pages are at the root.
    const isOwnHost = params.slug === HOST_SLUG;
    let slug = `${params.slug}`;
    if (isOwnHost) {
      const found = await WebsiteService.lookupHost(
        `${req?.headers?.host || ''}`
      );
      if (!found) {
        res.statusCode = 404;
        return { props: {} };
      }
      if (found.redirectTo) {
        return {
          // Temporary: the owner may later prefer the other name, and browsers keep a permanent one for good.
          redirect: {
            destination: `${found.redirectTo}/${pageSlug || ''}${toSearch(query)}`,
            permanent: false
          }
        };
      }
      slug = found.slug;
    }
    const website = await WebsiteService.getPublicWebsite(slug, preview);
    if (isOwnHost) {
      website.basePath = '';
    }
    const page =
      pageSlug === undefined
        ? website.pages[0]
        : website.pages.find(p => p.slug === pageSlug);
    if (!page) {
      res.statusCode = 404;
      return { props: {} };
    }
    // A page view is counted beside the articles load; a failure is only logged, never shown. A HEAD request
    // (uptime checks) shows nobody the page.
    const isCounted =
      req?.method !== 'HEAD' &&
      preview === undefined &&
      !website.isPreview &&
      req?.headers?.['user-agent'] !== E2E_USER_AGENT;
    const [articles] = await Promise.all([
      loadArticles(website, page),
      isCounted
        ? WebsiteService.countPageView(slug, page.slug).catch((err: Error) =>
            console.error(err?.message)
          )
        : undefined
    ]);
    return {
      props: {
        website,
        page,
        articles,
        ...(preview ? { preview } : {})
      }
    };
  } catch (err: any) {
    console.error(err.message);
    // Never a stale copy: every failure but a rate limit shows not-found.
    res.statusCode = err.response?.status === 429 ? 429 : 404;
    return {
      props: err.response?.status === 429 ? { isRateLimited: true } : {}
    };
  }
};

export default WebsitePage;
