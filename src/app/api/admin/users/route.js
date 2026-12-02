import { NextResponse } from 'next/server';
import { createClient as createAdmin } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';

const ROLES = ['admin', 'inbound', 'outbound'];
const admin = () => createAdmin(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

async function guard() {
  const sb = createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return null;
  const { data: p } = await sb.from('profiles').select('role, active').eq('id', user.id).single();
  return p && p.role === 'admin' && p.active ? user : null;
}
const deny = () => NextResponse.json({ error: 'No autorizado' }, { status: 403 });

export async function GET() {
  if (!(await guard())) return deny();
  const a = admin();
  const { data: list, error } = await a.auth.admin.listUsers({ page: 1, perPage: 200 });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const { data: profiles } = await a.from('profiles').select('*');
  const byId = new Map((profiles || []).map((p) => [p.id, p]));
  const users = list.users.filter((u) => byId.has(u.id)).map((u) => ({ id: u.id, email: u.email, ...byId.get(u.id) }));
  return NextResponse.json({ users });
}

export async function POST(req) {
  if (!(await guard())) return deny();
  const { email, password, full_name, role } = await req.json();
  if (!email || !password || password.length < 8 || !ROLES.includes(role))
    return NextResponse.json({ error: 'Correo, contraseña (mínimo 8 caracteres) y rol son obligatorios' }, { status: 400 });
  const a = admin();
  const { data, error } = await a.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  const { error: e2 } = await a.from('profiles').upsert({ id: data.user.id, full_name: full_name || '', role, active: true });
  if (e2) { await a.auth.admin.deleteUser(data.user.id); return NextResponse.json({ error: e2.message }, { status: 500 }); }
  return NextResponse.json({ id: data.user.id });
}

export async function PATCH(req) {
  const me = await guard();
  if (!me) return deny();
  const { id, role, active, full_name } = await req.json();
  if (!id) return NextResponse.json({ error: 'Falta el usuario' }, { status: 400 });
  if (id === me.id && ((active !== undefined && !active) || (role && role !== 'admin')))
    return NextResponse.json({ error: 'No puedes suspenderte ni quitarte el rol de administrador' }, { status: 400 });
  const patch = {};
  if (role) { if (!ROLES.includes(role)) return NextResponse.json({ error: 'Rol inválido' }, { status: 400 }); patch.role = role; }
  if (active !== undefined) patch.active = !!active;
  if (full_name !== undefined) patch.full_name = full_name;
  const a = admin();
  const { error } = await a.from('profiles').update(patch).eq('id', id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (active !== undefined) await a.auth.admin.updateUserById(id, { ban_duration: active ? 'none' : '876000h' });
  return NextResponse.json({ ok: true });
}
