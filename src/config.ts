// Personal and contact settings live in content/site.json and are edited in the CMS.
// The CMS drops empty fields on save, so every optional setting has a default here.
// The domain stays in code: it is used for canonicals, hreflang and the sitemap.
import settings from '../content/site.json';

type Settings = {
  name: string;
  email: string;
  company?: string;
  linkedin?: string;
  photo?: string;
  formEndpoint?: string;
  formAccessKey?: string;
  bookingUrl?: string;
  gtmId?: string;
  ga4Id?: string;
};

const merged = {
  linkedin: '',
  company: '',
  photo: '',
  formEndpoint: '',
  formAccessKey: '',
  bookingUrl: '',
  gtmId: '',
  ga4Id: '',
  ...(settings as Settings),
  domain: 'maciejzieciak.com',
  url: 'https://maciejzieciak.com',
};

// With only a Web3Forms key set, the form posts to Web3Forms.
export const site = {
  ...merged,
  // GA4 can also run without Tag Manager; when both are set, Tag Manager wins (no double counting)
  ga4Id: merged.gtmId ? '' : merged.ga4Id,
  formEndpoint: merged.formEndpoint || (merged.formAccessKey ? 'https://api.web3forms.com/submit' : ''),
};
