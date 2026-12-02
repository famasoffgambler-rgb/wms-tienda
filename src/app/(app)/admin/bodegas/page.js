'use client';
import { useCallback, useEffect, useState } from 'react';
import { Lock, LockOpen } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

const ORDER = ['PB', 'P1', 'P2'];
const code = (w) => `${w.floor}-B${String(w.number).padStart(2, '0')}`;

export default function Bodegas() {
  const sb = createClient();
  const [rows, setRows] = useState([]);
  const [msg, setMsg] = useState({ t: '', ok: false });
  const [f, setF] = useState({ floor: 'P1', number: 1, name: '', division: '' });
  const [filter, setFilter] = useState('');

  const load = useCallback(async () => {
    const { data, error } = await sb.from('warehouses').select('*').eq('active', true);
    if (error) return setMsg({ t: error.message });
    setRows(data.sort((a, b) => ORDER.indexOf(a.floor) - ORDER.indexOf(b.floor) || a.number - b.number));
  }, []);
  useEffect(() => { load(); }, [load]);

  async function create(e) {
    e.preventDefault(); setMsg({ t: '' });
    const { error } = await sb.rpc('create_warehouse', { p_floor: f.floor, p_number: Number(f.number), p_name: f.name, p_division: f.division === '' ? null : Number(f.division) });
    if (error) return setMsg({ t: error.message.includes('warehouses_floor_number_uq') ? 'Ya existe una bodega con ese piso y número' : error.message });
    setF({ ...f, name: '', division: '' }); setMsg({ t: 'Bodega creada', ok: true }); load();
  }
  async function toggle(w) {
    const { data, error } = await sb.rpc('set_warehouse_controlled', { p_wh: w.id, p_value: !w.is_controlled });
    if (error) return setMsg({ t: error.message });
    if (data && data.warning_no_inbound) setMsg({ t: 'Aviso: esta bodega controlada no tiene bodegueros asignados; solo el administrador podrá resolver sus solicitudes.' });
    load();
  }
  async function save(w, patch) {
    const { error } = await sb.from('warehouses').update(patch).eq('id', w.id);
    if (error) setMsg({ t: error.message }); else load();
  }
  const shown = rows.filter((w) => !filter || w.floor === filter);

  return (
    <div className="space-y-4">
      <form onSubmit={create} className="card grid gap-2 sm:grid-cols-5">
        <select className="input" value={f.floor} onChange={(e) => setF({ ...f, floor: e.target.value })}>{ORDER.map((p) => <option key={p}>{p}</option>)}</select>
        <select className="input" value={f.number} onChange={(e) => setF({ ...f, number: e.target.value })}>{Array.from({ length: 13 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>B{String(n).padStart(2, '0')}</option>)}</select>
        <input className="input" placeholder="Nombre (ej. Calzado dama)" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required />
        <input className="input" type="number" placeholder="División (ej. 505)" value={f.division} onChange={(e) => setF({ ...f, division: e.target.value })} />
        <button className="btn justify-center">Crear bodega</button>
      </form>
      {msg.t && <p className={`text-sm ${msg.ok ? 'text-green-700' : 'text-red-600'}`}>{msg.t}</p>}
      <div className="card overflow-x-auto p-0">
        <div className="flex items-center gap-2 p-3">
          <span className="text-sm text-gray-500">Piso:</span>
          {['', ...ORDER].map((p) => <button key={p} onClick={() => setFilter(p)} className={filter === p ? 'btn' : 'btn-light'}>{p || 'Todos'}</button>)}
          <span className="ml-auto text-sm text-gray-500">{shown.length} bodegas</span>
        </div>
        <table className="w-full">
          <thead><tr><th className="th">Código</th><th className="th">Nombre</th><th className="th">División</th><th className="th">Controlada</th></tr></thead>
          <tbody className="divide-y">
            {shown.map((w) => (
              <tr key={w.id}>
                <td className="td font-mono">{code(w)}</td>
                <td className="td"><input className="input" defaultValue={w.name} onBlur={(e) => e.target.value.trim() && e.target.value !== w.name && save(w, { name: e.target.value.trim() })} /></td>
                <td className="td"><input className="input w-28" type="number" defaultValue={w.division_code ?? ''} onBlur={(e) => String(w.division_code ?? '') !== e.target.value && save(w, { division_code: e.target.value === '' ? null : Number(e.target.value) })} /></td>
                <td className="td"><button className={w.is_controlled ? 'btn' : 'btn-light'} onClick={() => toggle(w)}>{w.is_controlled ? <><Lock size={14} /> Controlada</> : <><LockOpen size={14} /> Libre</>}</button></td>
              </tr>
            ))}
            {!shown.length && <tr><td className="td text-gray-500" colSpan={4}>No hay bodegas. Crea la primera arriba.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
