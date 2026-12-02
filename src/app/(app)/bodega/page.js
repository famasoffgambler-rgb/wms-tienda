'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Lock, ScanLine, Plus, Minus, Trash2, ClipboardCheck, PackagePlus, X } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { normalizeScan } from '@/lib/scan';

const sb = createClient();
const SHELF_RE = /^(PB|P1|P2)-B(0[1-9]|1[0-3])-R(\d{2})-([A-H])$/;
const RACK_RE = /^(PB|P1|P2)-B(0[1-9]|1[0-3])-R(\d{2})$/;
const ORDER = ['PB', 'P1', 'P2'];
const pad = (n) => String(n).padStart(2, '0');
const wcode = (w) => `${w.floor}-B${pad(w.number)}`;

function beep(ok) {
  try {
    const c = new (window.AudioContext || window.webkitAudioContext)();
    const o = c.createOscillator(); o.frequency.value = ok ? 880 : 220; o.connect(c.destination); o.start(); o.stop(c.currentTime + (ok ? 0.08 : 0.25));
  } catch {}
  try { navigator.vibrate && navigator.vibrate(ok ? 40 : [120, 60, 120]); } catch {}
}

export default function Bodega() {
  const scanRef = useRef(null);
  const [role, setRole] = useState(null);
  const [assigned, setAssigned] = useState(new Set());
  const [whs, setWhs] = useState([]);
  const [wid, setWid] = useState('');
  const [racks, setRacks] = useState([]);
  const [shelves, setShelves] = useState([]);
  const [inv, setInv] = useState([]);
  const [sel, setSel] = useState(null);
  const [selRack, setSelRack] = useState(null);
  const [pending, setPending] = useState(null);
  const [mode, setMode] = useState('ver');
  const [draft, setDraft] = useState([]);
  const [diffs, setDiffs] = useState(null);
  const [reason, setReason] = useState('');
  const [msg, setMsg] = useState({ t: 'Escanea una charola, un rack o un producto', k: 'info' });
  const [found, setFound] = useState(null);
  const [newShelves, setNewShelves] = useState(3);
  const opKey = useRef(null);
  const modeRef = useRef('ver');
  const selRef = useRef(null);
  modeRef.current = mode; selRef.current = sel;

  const say = (t, k = 'info') => { setMsg({ t, k }); if (k === 'ok') beep(true); if (k === 'err') beep(false); };
  const canEdit = role === 'admin' || assigned.has(wid);
  const wh = whs.find((w) => w.id === wid);
  const shelf = shelves.find((s) => s.id === sel);

  useEffect(() => {
    (async () => {
      const { data: { user } } = await sb.auth.getUser();
      const { data: p } = await sb.from('profiles').select('role').eq('id', user.id).single();
      setRole(p?.role);
      const { data: a } = await sb.from('inbound_warehouse_assignments').select('warehouse_id').eq('user_id', user.id).eq('active', true);
      setAssigned(new Set((a || []).map((x) => x.warehouse_id)));
      const { data: w } = await sb.from('warehouses').select('*').eq('active', true);
      const sorted = (w || []).sort((x, y) => ORDER.indexOf(x.floor) - ORDER.indexOf(y.floor) || x.number - y.number);
      setWhs(sorted);
      const mine = sorted.find((x) => (a || []).some((y) => y.warehouse_id === x.id)) || sorted[0];
      if (mine) setWid(mine.id);
    })();
  }, []);

  const load = useCallback(async (id) => {
    if (!id) return;
    const [r, s, i] = await Promise.all([
      sb.from('racks').select('*').eq('warehouse_id', id).eq('active', true).order('rack_number'),
      sb.from('shelves').select('*').eq('warehouse_id', id).eq('active', true).order('shelf_letter'),
      sb.from('inventory_locations').select('id,shelf_id,product_id,quantity,reserved_qty,products(sku,description)').eq('warehouse_id', id),
    ]);
    const err = r.error || s.error || i.error;
    if (err) { setMsg({ t: err.message, k: 'err' }); return; }
    setRacks(r.data); setShelves(s.data); setInv(i.data);
  }, []);

  useEffect(() => {
    if (!wid) return;
    setSel(null); setSelRack(null); setMode('ver'); setDraft([]); setDiffs(null);
    load(wid);
    const f = { schema: 'public', filter: `warehouse_id=eq.${wid}`, event: '*' };
    const ch = sb.channel('w-' + wid)
      .on('postgres_changes', { ...f, table: 'inventory_locations' }, () => load(wid))
      .on('postgres_changes', { ...f, table: 'shelves' }, () => load(wid))
      .on('postgres_changes', { ...f, table: 'racks' }, () => load(wid))
      .subscribe();
    return () => { sb.removeChannel(ch); };
  }, [wid, load]);

  useEffect(() => {
    if (!pending || (!racks.length && !shelves.length)) return;
    const rk = racks.find((r) => r.rack_number === pending.rack);
    if (!rk) { say(`El rack R${pad(pending.rack)} no existe en esta bodega`, 'err'); setPending(null); return; }
    setSelRack(rk.id);
    if (pending.letter) {
      const sh = shelves.find((s) => s.rack_id === rk.id && s.shelf_letter === pending.letter);
      if (!sh) say(`La charola ${pending.letter} no existe en ese rack`, 'err');
      else { setSel(sh.id); say(`Charola ${pending.code} abierta`, 'ok'); }
    } else say(`Rack ${pending.code}: elige una charola`, 'ok');
    setPending(null);
  }, [pending, racks, shelves]);

  const total = (id) => inv.filter((x) => x.shelf_id === id).reduce((n, x) => n + x.quantity, 0);
  const shelfCode = (s) => { const r = racks.find((x) => x.id === s.rack_id); return `${wcode(wh)}-R${pad(r?.rack_number ?? 0)}-${s.shelf_letter}`; };

  function goTo(floor, num, rack, letter, code) {
    const w = whs.find((x) => x.floor === floor && x.number === num);
    if (!w) return say('Esa bodega no existe en el sistema', 'err');
    setMode('ver'); setDraft([]); setDiffs(null); setFound(null);
    if (w.id === wid) { setSel(null); setPending({ rack, letter, code }); load(wid); }
    else { setWid(w.id); setPending({ rack, letter, code }); }
  }
  async function lookup(v) {
    const { data, error } = await sb.rpc('find_stock', { p_q: v, p_limit: 20 });
    if (error) return say(error.message, 'err');
    const rows = (data || []).filter((r) => r.sku === v);
    if (!rows.length) return say(`SKU ${v} no encontrado en el catálogo`, 'err');
    setFound({ sku: v, description: rows[0].description, rows: rows.filter((r) => r.warehouse_id) });
    say(`${v} · ${rows[0].description}`, 'ok');
  }
  async function addToDraft(v, original = v) {
    const { data: p } = await sb.from('products').select('sku,description').eq('sku', v).maybeSingle();
    if (!p) return say(`SKU ${v}${original !== v ? ` (etiqueta ${original})` : ''} no existe en el catálogo. Si es el código de la marca, escanea la etiqueta del Palacio (empieza con 200).`, 'err');
    if (!opKey.current) opKey.current = crypto.randomUUID();
    setDraft((d) => d.some((x) => x.sku === p.sku) ? d.map((x) => x.sku === p.sku ? { ...x, qty: x.qty + 1 } : x) : [...d, { sku: p.sku, desc: p.description, qty: 1 }]);
    setDiffs(null); say(`+1 ${p.sku} · ${p.description}`, 'ok');
  }
  async function onScan(raw) {
    const v = raw.trim(); if (!v) return;
    const up = v.toUpperCase();
    let m = up.match(SHELF_RE);
    if (m) return goTo(m[1], Number(m[2]), Number(m[3]), m[4], up);
    m = up.match(RACK_RE);
    if (m) return goTo(m[1], Number(m[2]), Number(m[3]), null, up);
    const sku = normalizeScan(v);
    if (selRef.current && canEdit && (modeRef.current === 'alta' || modeRef.current === 'reconteo')) return addToDraft(sku, v);
    return lookup(sku);
  }

  async function run(fn, okText) {
    const { data, error } = await fn();
    if (error) { say(error.message, 'err'); return null; }
    say(okText, 'ok'); await load(wid); return data ?? true;
  }
  const items = () => draft.map((d) => ({ sku: d.sku, qty: d.qty }));
  async function confirmAlta() {
    if (!draft.length) return;
    const r = await run(() => sb.rpc('map_products', { p_shelf: sel, p_items: items(), p_op_key: opKey.current }), 'Alta registrada');
    if (r) { setDraft([]); opKey.current = null; setMode('ver'); }
  }
  async function previewRecount() {
    const { data, error } = await sb.rpc('recount_shelf', { p_shelf: sel, p_items: items(), p_apply: false });
    if (error) return say(error.message, 'err');
    setDiffs(data.diffs); say(data.diffs.length ? `${data.diffs.length} diferencias` : 'Sin diferencias', data.diffs.length ? 'info' : 'ok');
  }
  async function confirmRecount() {
    if (!reason.trim()) return say('Escribe el motivo del reconteo', 'err');
    const r = await run(() => sb.rpc('recount_shelf', { p_shelf: sel, p_items: items(), p_reason: reason, p_op_key: opKey.current || crypto.randomUUID(), p_apply: true }), 'Reconteo aplicado');
    if (r) { setDraft([]); setDiffs(null); setReason(''); opKey.current = null; setMode('ver'); }
  }
  const startMode = (m) => { setMode(m); setDraft([]); setDiffs(null); setReason(''); opKey.current = null; scanRef.current?.focus(); };
  const move = (row, to) => to && run(() => sb.rpc('move_product', { p_product: row.product_id, p_to_shelf: to }), 'Producto movido');
  const adjust = (row) => {
    const n = window.prompt(`Nueva cantidad de ${row.products.sku} (ahora ${row.quantity})`); if (n === null) return;
    const why = window.prompt('Motivo del ajuste'); if (!why) return;
    run(() => sb.rpc('adjust_stock', { p_shelf: sel, p_product: row.product_id, p_new_qty: Number(n), p_reason: why }), 'Ajuste registrado');
  };

  const bg = { ok: 'bg-green-100 text-green-900', err: 'bg-red-100 text-red-900', info: 'bg-gray-200 text-gray-800' }[msg.k];
  const rows = inv.filter((x) => x.shelf_id === sel);
  const pendingShelves = shelves.filter((s) => s.needs_recount);

  return (
    <div className="space-y-3">
      <div className="sticky top-0 z-10 space-y-2 bg-gray-100 pb-2">
        <div className="flex flex-wrap items-center gap-2">
          <select className="input w-auto" value={wid} onChange={(e) => setWid(e.target.value)}>
            {whs.map((w) => <option key={w.id} value={w.id}>{assigned.has(w.id) || role === 'admin' ? '' : '🔒 '}{wcode(w)} {w.name}{w.is_controlled ? ' (controlada)' : ''}</option>)}
          </select>
          {wh && !canEdit && <span className="flex items-center gap-1 rounded bg-yellow-100 px-2 py-1 text-sm text-yellow-900"><Lock size={14} /> Solo lectura</span>}
        </div>
        <div className="relative">
          <ScanLine className="absolute left-3 top-2.5 text-gray-400" size={18} />
          <input ref={scanRef} autoFocus inputMode="none" autoComplete="off" className="input pl-9 text-base" placeholder="Escanea charola, rack o SKU y Enter"
            onKeyDown={(e) => { if (e.key === 'Enter') { onScan(e.target.value); e.target.value = ''; } }}
            onBlur={() => setTimeout(() => { if (!document.activeElement || document.activeElement === document.body) scanRef.current?.focus(); }, 60)} />
        </div>
        <div className={`rounded-md px-3 py-2 text-sm font-medium ${bg}`}>{msg.t}</div>
      </div>

      {found && (
        <div className="card text-sm">
          <div className="flex justify-between"><b>{found.sku} · {found.description}</b><button onClick={() => setFound(null)}><X size={16} /></button></div>
          {found.rows.length ? found.rows.map((r, i) => <div key={i}>{r.warehouse_name}: <b>{r.location_code}</b> · {r.quantity} pzas ({r.available} disponibles)</div>) : <div className="text-gray-500">Sin stock mapeado en ninguna bodega.</div>}
        </div>
      )}

      {pendingShelves.length > 0 && (
        <div className="card text-sm">
          <b className="text-red-600">Reconteos pendientes:</b>{' '}
          {pendingShelves.map((s) => (
            <button key={s.id} className="mr-2 font-mono underline" onClick={() => { setSel(s.id); setSelRack(s.rack_id); setMode('ver'); }}>{shelfCode(s)}</button>
          ))}
        </div>
      )}

      {wh && canEdit && (
        <div className="card flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium">Nuevo rack con</span>
          <select className="input w-20" value={newShelves} onChange={(e) => setNewShelves(Number(e.target.value))}>{[1, 2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n}>{n}</option>)}</select>
          <span className="text-sm">charolas</span>
          <button className="btn" onClick={() => run(() => sb.rpc('create_rack', { p_warehouse: wid, p_shelves: newShelves }), 'Rack creado')}><Plus size={14} /> Crear rack</button>
        </div>
      )}

      <div className="grid gap-3 lg:grid-cols-2">
        <div className="space-y-2">
          {racks.map((r) => {
            const rs = shelves.filter((s) => s.rack_id === r.id);
            const code = `${wcode(wh)}-R${pad(r.rack_number)}`;
            return (
              <div key={r.id} className={`card ${selRack === r.id ? 'ring-2 ring-gray-900' : ''}`}>
                <div className="mb-2 flex items-center gap-2">
                  <b className="font-mono">{code}</b>
                  {canEdit && <div className="ml-auto flex gap-1">
                    <button className="btn-light" title="Agregar charola" onClick={() => run(() => sb.rpc('add_shelf', { p_rack: r.id }), 'Charola agregada')}><Plus size={14} /></button>
                    <button className="btn-light" title="Quitar última charola" onClick={() => run(() => sb.rpc('remove_last_shelf', { p_rack: r.id }), 'Charola eliminada')}><Minus size={14} /></button>
                    <button className="btn-light" title="Eliminar rack" onClick={() => window.confirm(`¿Eliminar el rack ${code}?`) && run(() => sb.rpc('delete_rack', { p_rack: r.id }), 'Rack eliminado')}><Trash2 size={14} /></button>
                  </div>}
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {rs.map((s) => (
                    <button key={s.id} onClick={() => { setSel(s.id); setSelRack(r.id); setMode('ver'); setDraft([]); setDiffs(null); }}
                      className={`rounded-md border p-2 text-left ${sel === s.id ? 'border-gray-900 bg-gray-900 text-white' : 'bg-white'}`}>
                      <div className="text-lg font-bold">{s.shelf_letter}</div>
                      <div className="text-xs">{total(s.id)} pzas</div>
                      {s.needs_recount && <div className="text-[10px] font-semibold text-red-500">RECONTEO</div>}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
          {!racks.length && <div className="card text-sm text-gray-500">{wh ? 'Esta bodega no tiene racks todavía.' : 'Selecciona una bodega.'}</div>}
        </div>

        {shelf && (
          <div className="card space-y-3 self-start">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-mono text-lg font-bold">{shelfCode(shelf)}</h2>
              <span className="text-sm text-gray-500">{total(shelf.id)} pzas · {rows.length} SKU</span>
              <button className="ml-auto" onClick={() => { setSel(null); setMode('ver'); }}><X size={18} /></button>
            </div>
            {shelf.needs_recount && <div className="rounded bg-red-50 p-2 text-sm text-red-700">Reconteo pendiente{shelf.needs_recount_reason ? `: ${shelf.needs_recount_reason}` : ''}</div>}
            {canEdit && (
              <div className="flex flex-wrap gap-2">
                <button className={mode === 'alta' ? 'btn' : 'btn-light'} onClick={() => startMode('alta')}><PackagePlus size={14} /> Alta</button>
                <button className={mode === 'reconteo' ? 'btn' : 'btn-light'} onClick={() => startMode('reconteo')}><ClipboardCheck size={14} /> Reconteo</button>
                {mode !== 'ver' && <button className="btn-light" onClick={() => startMode('ver')}>Cancelar</button>}
              </div>
            )}

            {mode === 'ver' && (
              <table className="w-full text-sm">
                <thead><tr><th className="th">SKU</th><th className="th">Producto</th><th className="th">Pzas</th>{canEdit && <th className="th">Acciones</th>}</tr></thead>
                <tbody className="divide-y">
                  {rows.map((x) => (
                    <tr key={x.id}>
                      <td className="td font-mono">{x.products.sku}</td>
                      <td className="td">{x.products.description}</td>
                      <td className="td">{x.quantity}{x.reserved_qty > 0 && <span className="text-xs text-gray-500"> ({x.reserved_qty} res.)</span>}</td>
                      {canEdit && <td className="td"><div className="flex gap-1">
                        <select className="input w-28 py-1" value="" onChange={(e) => move(x, e.target.value)} title="Mover a">
                          <option value="">Mover…</option>
                          {shelves.filter((s) => s.id !== sel).map((s) => <option key={s.id} value={s.id}>{shelfCode(s)}</option>)}
                        </select>
                        <button className="btn-light py-1" onClick={() => adjust(x)}>Ajustar</button>
                      </div></td>}
                    </tr>
                  ))}
                  {!rows.length && <tr><td className="td text-gray-500" colSpan={4}>Charola vacía.</td></tr>}
                </tbody>
              </table>
            )}

            {(mode === 'alta' || mode === 'reconteo') && (
              <div className="space-y-2">
                <p className="text-sm text-gray-600">{mode === 'alta' ? 'Escanea los productos a dar de alta (+1 por lectura). Se registran todos juntos al confirmar.' : 'Escanea TODO lo que hay físicamente en la charola. Al confirmar solo se aplican las diferencias.'}</p>
                <table className="w-full text-sm"><tbody className="divide-y">
                  {draft.map((d) => (
                    <tr key={d.sku}>
                      <td className="td font-mono">{d.sku}</td><td className="td">{d.desc}</td>
                      <td className="td"><input type="number" min="0" className="input w-20 py-1" value={d.qty} onChange={(e) => { setDiffs(null); setDraft(draft.map((x) => x.sku === d.sku ? { ...x, qty: Number(e.target.value) } : x)); }} /></td>
                      <td className="td"><button onClick={() => { setDiffs(null); setDraft(draft.filter((x) => x.sku !== d.sku)); }}><X size={16} /></button></td>
                    </tr>
                  ))}
                  {!draft.length && <tr><td className="td text-gray-500">Borrador vacío. Escanea un producto.</td></tr>}
                </tbody></table>
                {mode === 'alta' && <button className="btn" disabled={!draft.length} onClick={confirmAlta}>Confirmar alta ({draft.reduce((n, d) => n + d.qty, 0)} pzas)</button>}
                {mode === 'reconteo' && (
                  <div className="space-y-2">
                    <button className="btn" onClick={previewRecount}>Ver diferencias</button>
                    {diffs && (
                      <div className="space-y-2">
                        <table className="w-full text-sm">
                          <thead><tr><th className="th">SKU</th><th className="th">Sistema</th><th className="th">Contado</th><th className="th">Dif.</th></tr></thead>
                          <tbody className="divide-y">{diffs.map((d) => <tr key={d.sku}><td className="td font-mono">{d.sku}</td><td className="td">{d.current}</td><td className="td">{d.counted}</td><td className={`td font-bold ${d.diff < 0 ? 'text-red-600' : 'text-green-700'}`}>{d.diff > 0 ? '+' : ''}{d.diff}</td></tr>)}</tbody>
                        </table>
                        <input className="input" placeholder="Motivo del reconteo (obligatorio)" value={reason} onChange={(e) => setReason(e.target.value)} />
                        <button className="btn" onClick={confirmRecount}>Aplicar reconteo</button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
