import { NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';

const HOME = { admin: '/admin/bodegas', inbound: '/bodega', outbound: '/ventas' };

export async function middleware(request) {
  let response = NextResponse.next({ request });
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });
  const go = (to, search = '') => {
    const url = request.nextUrl.clone(); url.pathname = to; url.search = search;
    const r = NextResponse.redirect(url);
    response.cookies.getAll().forEach((c) => r.cookies.set(c));
    return r;
  };
  const path = request.nextUrl.pathname;
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return path === '/login' ? response : go('/login');

  const { data: profile } = await supabase.from('profiles').select('role, active').eq('id', user.id).maybeSingle();
  if (!profile || !profile.active) { await supabase.auth.signOut(); return go('/login', '?e=suspendido'); }

  const home = HOME[profile.role];
  if (path === '/' || path === '/login') return go(home);
  if (path.startsWith('/admin') && profile.role !== 'admin') return go(home);
  if (path.startsWith('/bodega') && !['inbound', 'admin'].includes(profile.role)) return go(home);
  if (path.startsWith('/ventas') && !['outbound', 'admin'].includes(profile.role)) return go(home);
  return response;
}

export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico|api|auth).*)'] };
