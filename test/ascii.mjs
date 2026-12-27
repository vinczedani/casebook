// A plan as text, so a failing comparison can be read by eye.
export function ascii({ cols, rows, out, wallV, wallH, seat, blocked }) {
  let s = '';
  for (let r = 0; r <= rows; r++) {
    for (let c = 0; c < cols; c++) s += '+' + (wallH[r * cols + c] ? '--' : '  ');
    s += '+\n'; if (r === rows) break;
    for (let c = 0; c <= cols; c++) { s += wallV[r * (cols + 1) + c] ? '|' : ' '; if (c < cols) { const i = r * cols + c; s += out[i] ? '  ' : blocked[i] ? '##' : seat[i] ? 'o ' : '. '; } }
    s += '\n';
  }
  return s;
}
