'use client';
import { useRef, useState } from 'react';
import { Search, Lock } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { normalizeScan } from '@/lib/scan';

const sb = createClient();
const REASONS = [
  { v: 'venta', t: 'Venta' },
  { v: 'picking', t: 'Picking' },
  { v: 'display', t: 'Display' },
];

function beep(ok) {
  try {
    const c = new (window.AudioContext || window.webkitAudioContext)();
    const o = c.createOscillator(); o.frequency.value = ok ? 880 : 220; o.connect(c.destination); o.start(); o.stop(c.currentTime + (ok ? 0.08 : 0.25));
  } catch {}
  try { navigator.vibrate && navigator.vibrate(ok ? 40 : [120, 60, 120]); } catch {}
}

export default function Ventas() {
  const ref = useRef(null);
  const [rows, setRows] = useState([]);
  const [msg, setMsg] = useState({ t: 'Escanea un SKU o escribe una descripción y Enter', k: 'info' });
  const [open, setOpen] = useState(null); // clave producto|bodega
  const [form, setForm] = useState({ reason: 'venta', qty: 1, note: '' });
  const [busy, setBusy] = useState(false);
  const opKey = useRef(null);
  const last = useRef('');

  const say = (t, k = 'info') => { setMsg({ t, k }); if (k !== 'info') beep(k === 'ok'); };

  async function search(q) {
    const v = normalizeScan(q); if (!v) return;
    last.current = v;
    const { data, error } = await sb.rpc('find_stock', { p_q: v, p_limit: 40 });
    if (error) return say(error.message, 'err');
    const withStock = (data || []).filter((r) => r.warehouse_id);
    setRows(withStock); setOpen(null);
    if (!data?.length) say('No se encontró nada en el catálogo', 'err');
    else if (!withStock.length) say(`${data[0].sku} · ${data[0].description}: sin stock mapeado`, 'err');
    else say(`${withStock.length} ubicación(es) encontradas`, 'ok');
  }

  function openRow(r) {
    const key = r.product_id + r.warehouse_id;
    setOpen(key); opKey.current = crypto.randomUUID();
    setForm({ reason: 'venta', qty: 1, note: '' });
  }

  async function confirm(r) {
    if (form.reason === 'display' && !form.note.trim()) return say('Display exige una nota (para qué / dónde)', 'err');
    if (!(form.qty >= 1) || form.qty > r.available) return say(`Cantidad inválida (disponibles: ${r.available})`, 'err');
    setBusy(true);
    const { error } = await sb.rpc('withdraw', {
      p_product: r.product_id, p_warehouse: r.warehouse_id, p_qty: Number(form.qty),
      p_reason: form.reason, p_note: form.note.trim() || null, p_op_key: opKey.current,
    });
    setBusy(false);
    if (error) return say(error.message, 'err');
    say(`Baja registrada: ${form.qty} × ${r.sku} (${form.reason})`, 'ok');
    setOpen(null);
    await search(last.current);
    ref.current?.focus();
  }

  const bg = { ok: 'bg-green-100 text-green-900', err: 'bg-red-100 text-red-900', info: 'bg-gray-200 text-gray-800' }[msg.k];

  return (
    <div className="space-y-3">
      <div className="sticky top-0 z-10 space-y-2 bg-gray-100 pb-2">
        <div className="relative">
          <Search className="absolute left-3 top-2.5 text-gray-400" size={18} />
          <input ref={ref} autoFocus autoComplete="off" className="input pl-9 text-base" placeholder="SKU, descripción, marca o ubicación"
            onKeyDown={(e) => { if (e.key === 'Enter') { search(e.target.value); e.target.select(); } }} />
        </div>
        <div className={`rounded-md px-3 py-2 text-sm font-medium ${bg}`}>{msg.t}</div>
      </div>

      <div className="space-y-2">
        {rows.map((r) => {
          const key = r.product_id + r.warehouse_id;
          return (
            <div key={key} className="card space-y-2">
              <div className="flex flex-wrap items-start gap-2">
                <div>
                  <div className="font-mono text-sm text-gray-500">{r.sku}{r.brand ? ` · ${r.brand}` : ''}</div>
                  <div className="font-medium">{r.description}</div>
                  <div className="text-sm">{r.warehouse_name} · <b className="font-mono">{r.location_code}</b></div>
                </div>
                <div className="ml-auto text-right">
                  <div className="text-2xl font-bold">{r.available}</div>
                  <div className="text-xs text-gray-500">disponibles ({r.quantity} en total)</div>
                  {r.is_controlled && <div className="mt-1 flex items-center justify-end gap-1 text-xs text-yellow-800"><Lock size={12} /> Bodega controlada</div>}
                </div>
              </div>
              {r.is_controlled ? (
                <div className="rounded bg-yellow-50 p-2 text-sm text-yellow-900">Esta bodega es controlada: la salida se solicita al bodeguero (solicitud de salida).</div>
              ) : open === key ? (
                <div className="flex flex-wrap items-end gap-2">
                  <select className="input w-auto" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })}>
                    {REASONS.map((x) => <option key={x.v} value={x.v}>{x.t}</option>)}
                  </select>
                  <input type="number" min="1" max={r.available} className="input w-24" value={form.qty} onChange={(e) => setForm({ ...form, qty: e.target.value })} />
                  <input className="input min-w-[10rem] flex-1" placeholder={form.reason === 'display' ? 'Nota obligatoria (dónde / para qué)' : 'Nota (opcional)'} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
                  <button className="btn" disabled={busy} onClick={() => confirm(r)}>Confirmar baja</button>
                  <button className="btn-light" onClick={() => setOpen(null)}>Cancelar</button>
                </div>
              ) : (
                <button className="btn" disabled={r.available < 1} onClick={() => openRow(r)}>Dar de baja</button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
