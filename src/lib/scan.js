// Etiquetas del Palacio: "200" + SKU de 8 dígitos (+ dígito verificador opcional, según como lo mande la Zebra).
// Acepta 11 o 12 dígitos y devuelve el SKU de 8; cualquier otro código se devuelve igual.
export function normalizeScan(raw) {
  const v = String(raw).trim();
  return /^200\d{8,9}$/.test(v) ? v.slice(3, 11) : v;
}
