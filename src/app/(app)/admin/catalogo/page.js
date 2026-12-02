'use client';
import { useEffect, useState } from 'react';
import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import { createClient } from '@/lib/supabase/client';

const BATCH = 500;
// Posiciones fijas del archivo de la tienda: 0 División, 1 Descrip, 2 Depto, 3 Descrip, 4 Marca, 5 Descrip, 6 Artículo (SKU), 7 Descrip, 8 Art.genérico, 9 Temporada, 10 Año
const toItem = (r) => {
  const s = (i) => String(r[i] ?? '').trim();
  const num = (i) => (s(i) === '' ? NaN : Number(s(i)));
  return { div: num(0), divName: s(1), dept: num(2), deptName: s(3), brand: num(4), brandName: s(5), sku: s(6), desc: s(7), generic: s(8) || null, season: s(9) || null, year: Number(s(10)) || null };
};

export default function Catalogo() {
  const sb = createClient();
  const [total, setTotal] = useState(null);
  const [enc, setEnc] = useState('UTF-8');
  const [st, setSt] = useState({ phase: '', done: 0, all: 0, err: '' });
  const busy = st.phase === 'leyendo' || st.phase === 'cargando';

  const count = async () => { const { count } = await sb.from('products').select('id', { count: 'exact', head: true }); setTotal(count); };
  useEffect(() => { count(); }, []);

  async function pushBatch(items) {
    const brands = new Map(), prods = new Map(), divs = new Map();
    for (const it of items) {
      const okBrand = Number.isFinite(it.brand);
      if (okBrand) brands.set(it.brand, { code: it.brand, name: it.brandName || String(it.brand) });
      if (!prods.has(it.sku)) prods.set(it.sku, { sku: it.sku, description: it.desc || '(sin descripción)', brand_code: okBrand ? it.brand : null, generic_sku: it.generic, season: it.season, year: it.year });
    }
    if (brands.size) { const { error } = await sb.from('brands').upsert([...brands.values()], { onConflict: 'code' }); if (error) throw error; }
    const { data, error } = await sb.from('products').upsert([...prods.values()], { onConflict: 'sku' }).select('id,sku');
    if (error) throw error;
    const ids = new Map(data.map((d) => [d.sku, d.id]));
    for (const it of items) {
      const pid = ids.get(it.sku);
      if (!pid || !Number.isFinite(it.div) || !Number.isFinite(it.dept)) continue;
      divs.set(`${pid}|${it.div}|${it.dept}`, { product_id: pid, division_code: it.div, division_name: it.divName, dept_code: it.dept, dept_name: it.deptName });
    }
    if (divs.size) { const { error: e2 } = await sb.from('product_divisions').upsert([...divs.values()], { onConflict: 'product_id,division_code,dept_code' }); if (e2) throw e2; }
  }

  async function readRows(file) {
    if (/\.xlsx?$/i.test(file.name)) {
      const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
      const ws = wb.Sheets[wb.SheetNames[0]];
      return XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: '' });
    }
    return new Promise((res, rej) => Papa.parse(file, { header: false, skipEmptyLines: true, encoding: enc, complete: (r) => res(r.data), error: rej }));
  }

  async function onFile(e) {
    const file = e.target.files[0]; if (!file) return;
    setSt({ phase: 'leyendo', done: 0, all: 0, err: '' });
    try {
      let rows = await readRows(file);
      if (rows.length && !Number.isFinite(Number(String(rows[0][6] ?? '').trim()))) rows = rows.slice(1); // quita encabezado
      const items = rows.map(toItem).filter((i) => i.sku);
      setSt({ phase: 'cargando', done: 0, all: items.length, err: '' });
      for (let i = 0; i < items.length; i += BATCH) {
        await pushBatch(items.slice(i, i + BATCH));
        setSt({ phase: 'cargando', done: Math.min(i + BATCH, items.length), all: items.length, err: '' });
      }
      setSt((s) => ({ ...s, phase: 'listo' })); count();
    } catch (err) {
      setSt((s) => ({ ...s, phase: 'error', err: err.message || String(err) }));
    }
    e.target.value = '';
  }
  const pct = st.all ? Math.round((st.done / st.all) * 100) : 0;

  return (
    <div className="space-y-4">
      <div className="card space-y-3">
        <h1 className="text-lg font-bold">Carga del catálogo</h1>
        <p className="text-sm text-gray-600">Productos en el catálogo: <b>{total ?? '…'}</b>. Sube el archivo de la tienda (CSV o Excel). Se actualiza por SKU: los nuevos se crean y los existentes se actualizan. Las columnas de stock y precios se ignoran.</p>
        <div className="flex flex-wrap items-center gap-3">
          <label className="text-sm">Codificación del CSV:
            <select className="input ml-2 inline-block w-auto" value={enc} onChange={(e) => setEnc(e.target.value)}>
              <option value="UTF-8">UTF-8 (recomendada)</option><option value="windows-1252">Windows-1252 (Excel normal)</option>
            </select>
          </label>
          <input type="file" accept=".csv,.xlsx,.xls" onChange={onFile} disabled={busy} className="text-sm" />
        </div>
        <p className="text-xs text-gray-500">Para 167 mil filas conviene guardar el Excel como «CSV UTF-8». Tarda varios minutos: no cierres la pestaña. Si se corta, vuelve a subir el mismo archivo; no duplica nada.</p>
        {st.phase === 'leyendo' && <p className="text-sm">Leyendo archivo…</p>}
        {(st.phase === 'cargando' || st.phase === 'listo') && (
          <div>
            <div className="h-3 w-full overflow-hidden rounded bg-gray-200"><div className="h-3 bg-gray-900" style={{ width: `${pct}%` }} /></div>
            <p className="mt-1 text-sm">{st.done.toLocaleString()} de {st.all.toLocaleString()} filas ({pct}%) {st.phase === 'listo' && '· Terminado'}</p>
          </div>
        )}
        {st.phase === 'error' && <p className="text-sm text-red-600">Error: {st.err}. Puedes volver a subir el archivo para reintentar.</p>}
      </div>
    </div>
  );
}
