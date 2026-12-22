// /mcp on Netlify: same handler as the Cloudflare Pages Function.
import { onRequest } from '../../functions/mcp';
import { useFetch } from '../../src/lib/ai-ready-fetch';
import { publicFetch } from '../lib/public-fetch';

useFetch(publicFetch);
export default (request: Request) => onRequest({ request, env: {} });
export const config = { path: '/mcp' };
