'use client';
import { useCallback, useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';

const ROLE = { admin: 'Administrador', inbound: 'Bodega', outbound: 'Ventas' };
const code = (w) => `${w.floor}-B${String(w.number).padStart(2, '0')}`;

export default function Cuentas() {
  const sb = createClient();
  const [users, setUsers] = useState([]);
  const [whs, setWhs] = useState([]);
  const [assign, setAssign] = useState([]);
  const [msg, setMsg] = useState({ t: '', ok: false });
  const [f, setF] = useState({ email: '', password: '', full_name: '', role: 'inbound' });

  const load = useCallback(async () => {
    const r = await fetch('/api/admin/users'); const j = await r.json();
    if (!r.ok) return setMsg({ t: j.error });
    setUsers(j.users);
    const { data: w } = await sb.from('warehouses').select('id,floor,number,name').eq('active', true);
    setWhs((w || []).sort((a, b) => a.floor.localeCompare(b.floor) || a.number - b.number));
    const { data: a } = await sb.from('inbound_warehouse_assignments').select('user_id,warehouse_id,active');
    setAssign(a || []);
  }, []);
  useEffect(() => { load(); }, [load]);

  async function call(method, body) {
    const r = await fetch('/api/admin/users', { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json(); if (!r.ok) setMsg({ t: j.error }); return r.ok;
  }
  async function create(e) {
    e.preventDefault(); setMsg({ t: '' });
    if (await call('POST', f)) { setF({ email: '', password: '', full_name: '', role: f.role }); setMsg({ t: 'Cuenta creada', ok: true }); load(); }
  }
  async function patch(id, body) { if (await call('PATCH', { id, ...body })) load(); }
  const has = (u, w) => assign.some((a) => a.user_id === u && a.warehouse_id === w && a.active);
  async function toggleWh(u, w) {
    const { error } = await sb.from('inbound_warehouse_assignments').upsert({ user_id: u, warehouse_id: w, active: !has(u, w) }, { onConflict: 'user_id,warehouse_id' });
    if (error) setMsg({ t: error.message }); else load();
  }

  return (
    <div className="space-y-4">
      <form onSubmit={create} className="card grid gap-2 sm:grid-cols-5">
        <input className="input" placeholder="Nombre" value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} />
        <input className="input" type="email" placeholder="Correo" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required />
        <input className="input" type="text" placeholder="Contraseña (mín. 8)" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required minLength={8} />
        <select className="input" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}>
          <option value="inbound">Bodega</option><option value="outbound">Ventas</option><option value="admin">Administrador</option>
        </select>
        <button className="btn justify-center">Crear cuenta</button>
      </form>
      {msg.t && <p className={`text-sm ${msg.ok ? 'text-green-700' : 'text-red-600'}`}>{msg.t}</p>}
      <div className="space-y-3">
        {users.map((u) => (
          <div key={u.id} className={`card ${u.active ? '' : 'opacity-60'}`}>
            <div className="flex flex-wrap items-center gap-2">
              <div className="min-w-0 flex-1"><div className="font-medium">{u.full_name || u.email}</div><div className="text-sm text-gray-500">{u.email}</div></div>
              <select className="input w-40" value={u.role} onChange={(e) => patch(u.id, { role: e.target.value })}>
                {Object.entries(ROLE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              <button className="btn-light" onClick={() => patch(u.id, { active: !u.active })}>{u.active ? 'Suspender' : 'Reactivar'}</button>
            </div>
            {u.role === 'inbound' && (
              <div className="mt-3">
                <div className="mb-1 text-xs font-semibold uppercase text-gray-500">Bodegas asignadas</div>
                <div className="flex flex-wrap gap-2">
                  {whs.map((w) => (
                    <label key={w.id} className={`flex cursor-pointer items-center gap-1 rounded-md border px-2 py-1 text-sm ${has(u.id, w.id) ? 'border-gray-900 bg-gray-900 text-white' : 'bg-white'}`}>
                      <input type="checkbox" className="hidden" checked={has(u.id, w.id)} onChange={() => toggleWh(u.id, w.id)} />{code(w)} {w.name}
                    </label>
                  ))}
                  {!whs.length && <span className="text-sm text-gray-500">Primero crea bodegas.</span>}
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
