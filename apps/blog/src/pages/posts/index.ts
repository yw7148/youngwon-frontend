import type { APIRoute } from 'astro';

export const GET: APIRoute = ({ request, redirect, rewrite }) => {
  const { pathname } = new URL(request.url);
  return pathname === '/posts' || pathname === '/posts/' ? redirect('/', 308) : rewrite('/404');
};
export const HEAD = GET;
