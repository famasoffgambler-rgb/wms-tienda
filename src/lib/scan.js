// Etiquetas del Palacio: UPC-A de 12 dígitos = "200" + SKU (8 dígitos) + dígito verificador.
// Si el código cumple ese formato y el verificador es válido, devuelve el SKU; si no, el mismo texto.
export function normalizeScan(raw) {
  const v = String(raw).trim();
  if (!/^200\d{9}$/.test(v)) return v;
  const d = v.split('').map(Number);
  const odd = d[0] + d[2] + d[4] + d[6] + d[8] + d[10];
  const even = d[1] + d[3] + d[5] + d[7] + d[9];
  const check = (10 - ((odd * 3 + even) % 10)) % 10;
  return check === d[11] ? v.slice(3, 11) : v;
}
