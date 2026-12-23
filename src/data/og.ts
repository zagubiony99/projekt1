import { getDict, type Lang } from '../i18n';
import { services } from './services';
import { about, guides, robotsTool, robotsGen, hreflangTool, mcpServer, aiReady } from './pages';

// One share card per page: /og/<lang>/<key>.png (rendered by src/pages/og/[lang]/[key].png.ts).
// `accent` is an optional second line of the title, in the gradient (the home page headline).
export type OgCard = { lang: Lang; key: string; eyebrow: string; title: string; accent?: string };

export const ogCards: OgCard[] = (['pl', 'en'] as const).flatMap((lang) => {
  const t = getDict(lang);
  return [
    { lang, key: 'home', eyebrow: t.hero.pill, title: t.hero.titleA, accent: t.hero.titleB },
    ...services.map((s) => ({ lang, key: `service-${s.key}`, eyebrow: s[lang].eyebrow, title: s[lang].title })),
    ...guides.map((g) => ({ lang, key: `guide-${g.key}`, eyebrow: t.guidesUi.eyebrow, title: g[lang].title })),
    { lang, key: 'guides', eyebrow: t.guidesUi.eyebrow, title: t.guidesUi.title },
    { lang, key: 'about', eyebrow: about[lang].eyebrow, title: about[lang].title },
    { lang, key: 'tool-robots', eyebrow: robotsTool[lang].eyebrow, title: robotsTool[lang].title },
    { lang, key: 'tool-robots-gen', eyebrow: robotsGen[lang].eyebrow, title: robotsGen[lang].title },
    { lang, key: 'tool-hreflang', eyebrow: hreflangTool[lang].eyebrow, title: hreflangTool[lang].title },
    { lang, key: 'tool-mcp', eyebrow: mcpServer[lang].eyebrow, title: mcpServer[lang].title },
    { lang, key: 'tool-ai-ready', eyebrow: aiReady[lang].eyebrow, title: aiReady[lang].title },
  ];
});

export const ogPath = (lang: Lang, key: string) => `/og/${lang}/${key}.png`;
