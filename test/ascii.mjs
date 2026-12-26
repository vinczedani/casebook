// A plan as text, so a failing comparison can be read by eye.
export function ascii({ N, out, wallV, wallH, seat, blocked }) {
  let s = '';
  for (let r = 0; r <= N; r++) {
    for (let c = 0; c < N; c++) s += '+' + (wallH[r * N + c] ? '--' : '  ');
    s += '+\n'; if (r === N) break;
    for (let c = 0; c <= N; c++) { s += wallV[r * (N + 1) + c] ? '|' : ' '; if (c < N) { const i = r * N + c; s += out[i] ? '  ' : blocked[i] ? '##' : seat[i] ? 'o ' : '. '; } }
    s += '\n';
  }
  return s;
}
