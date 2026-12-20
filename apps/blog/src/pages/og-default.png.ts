import type { APIRoute } from 'astro';
import { OG_DEFAULT_IMAGE_PATH } from '../lib/site';

export const GET: APIRoute = ({ redirect }) => redirect(OG_DEFAULT_IMAGE_PATH, 307);
export const HEAD = GET;
