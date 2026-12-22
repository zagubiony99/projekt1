// /api/ai-check on Netlify: same handler as the Cloudflare Pages Function.
import { onRequestGet } from '../../functions/api/ai-check';
import { useFetch } from '../../src/lib/ai-ready-fetch';
import { publicFetch } from '../lib/public-fetch';

useFetch(publicFetch);
export default (request: Request) => onRequestGet({ request });
export const config = { path: '/api/ai-check', method: 'GET' };
