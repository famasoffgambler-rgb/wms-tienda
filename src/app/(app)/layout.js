import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';

const ROLE = { admin: 'Administrador', inbound: 'Bodega', outbound: 'Ventas' };
const LINKS = {
  admin: [['/admin/bodegas', 'Bodegas'], ['/admin/cuentas', 'Cuentas'], ['/admin/catalogo', 'Catálogo'], ['/bodega', 'Vista bodega'], ['/ventas', 'Vista ventas']],
  inbound: [['/bodega', 'Mi bodega']],
  outbound: [['/ventas', 'Ventas']],
};

export default async function AppLayout({ children }) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const { data: p } = await supabase.from('profiles').select('full_name, role').eq('id', user.id).single();
  if (!p) redirect('/login');
  return (
    <div className="min-h-screen">
      <header className="border-b bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-4 py-2">
          <span className="font-bold">WMS Tienda</span>
          <nav className="flex flex-wrap gap-1">
            {LINKS[p.role].map(([href, label]) => (<Link key={href} href={href} className="rounded px-2 py-1 text-sm hover:bg-gray-100">{label}</Link>))}
          </nav>
          <div className="ml-auto flex items-center gap-2 text-sm text-gray-600">
            <span>{p.full_name || user.email} · {ROLE[p.role]}</span>
            <form action="/auth/signout" method="post"><button className="btn-light">Salir</button></form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl p-4">{children}</main>
    </div>
  );
}
