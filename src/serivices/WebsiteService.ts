import AppService from '@/serivices/AppService';
import { iWebsite } from '@/types/iWebsite';

const PAGE_VIEW_TIMEOUT_MS = 1000;

const getPublicWebsite = (slug: string, preview?: string): Promise<iWebsite> =>
  AppService.get(
    `/publicWebsite/${encodeURIComponent(slug)}`,
    preview === undefined ? undefined : { preview }
  ).then(resp => resp.data);

// One view of a published page (US7). From the server only, where AppService adds the server key; 1 second at most.
const countPageView = (slug: string, pageSlug: string) =>
  AppService.post(
    `/publicWebsite/${encodeURIComponent(slug)}/pageView`,
    { pageSlug },
    { timeout: PAGE_VIEW_TIMEOUT_MS }
  );

// A visitor's message from a page's message form (showmine-admin specs/006). From the browser, so the API's
// per-address limit counts the visitor.
const sendMessage = (
  slug: string,
  message: {
    pageSlug?: string;
    firstName: string;
    lastName: string;
    email: string;
    message: string;
    hpNote: string;
  }
) =>
  AppService.post(
    `/publicWebsite/${encodeURIComponent(slug)}/message`,
    message
  );

// A template with sample content (GET /publicTemplate/:id).
// Which website a host shows (SMN-79): its address, and where to send a visitor on the other name of a www./bare
// pair; null when none. From the server only (server key). Kept a minute per host, found or not, for every page and
// for Caddy's certificate question; an API failure is not kept.
const HOST_KEEP_MS = 60000;
const HOST_KEEP_MAX = 10000;
type iHost = { slug: string; redirectTo: string | null } | null;
const hosts = new Map<string, { at: number; found: iHost }>();

const lookupHost = async (
  rawHost: string,
  now = Date.now()
): Promise<iHost> => {
  const host = rawHost.toLowerCase().replace(/:\d+$/, '').replace(/\.$/, '');
  const kept = hosts.get(host);
  if (kept && now - kept.at < HOST_KEEP_MS) {
    return kept.found;
  }
  const found: iHost = await AppService.get(
    `/publicWebsite/host/${encodeURIComponent(host)}`
  )
    .then(resp => resp.data)
    .catch(err => {
      if (err?.response?.status === 404) {
        return null;
      }
      throw err;
    });
  // ponytail: made-up names could fill it, so it starts again past 10,000; a real cache if that ever shows in memory.
  if (hosts.size >= HOST_KEEP_MAX) {
    hosts.clear();
  }
  hosts.set(host, { at: now, found });
  return found;
};

export const forgetHosts = () => hosts.clear();

const getPublicTemplate = (
  id: string
): Promise<{
  template: { id: string; theme?: iWebsite['theme'] };
  company: iWebsite['company'];
  pages: iWebsite['pages'];
}> =>
  AppService.get(`/publicTemplate/${encodeURIComponent(id)}`).then(
    resp => resp.data
  );

// Empty on the website's own host (SMN-79), where its pages are at the root.
const getBasePath = (website: Pick<iWebsite, 'slug' | 'basePath'>) =>
  website.basePath ?? `/s/${website.slug}`;

// Where a section link goes: a page of the same site, or a web, email or phone address. Anything else is dropped.
const getHref = (
  website: Pick<iWebsite, 'slug' | 'basePath'>,
  link: unknown,
  preview?: string
) => {
  if (typeof link !== 'string') {
    return undefined;
  }
  if (/^\/[a-z0-9-]{1,40}$/.test(link)) {
    const href = `${getBasePath(website)}${link}`;
    return preview ? `${href}?preview=${encodeURIComponent(preview)}` : href;
  }
  return /^(https?:\/\/|mailto:|tel:)/i.test(link) ? link : undefined;
};

// A page of the site; the first is the home page, at the base path itself.
const getPageHref = (website: iWebsite, index: number, preview?: string) => {
  const href = getHref(website, `/${website.pages[index]?.slug}`, preview);
  return index === 0 && href
    ? href.replace(
        `${getBasePath(website)}/${website.pages[0].slug}`,
        getBasePath(website)
      ) || '/'
    : href;
};

const WebsiteService = {
  getPublicWebsite,
  countPageView,
  lookupHost,
  sendMessage,
  getPublicTemplate,
  getHref,
  getPageHref
};

export default WebsiteService;
