// Copies the version from package.json into the app, then writes the
// fingerprint of the app's files into sw.js.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const root = new URL('..', import.meta.url);
const read = (f) => readFileSync(new URL(f, root));

export function listed() {
  const [, body] = /const FILES = (\[[\s\S]*?\n\]);/.exec(read('sw.js'));
  return new Function(`return ${body}`)();
}
export function fingerprint() {
  const hash = createHash('sha256');
  for (const f of listed()) hash.update(f).update(read(f));
  // The worker's own logic counts too, except for the stamp itself.
  return hash.update(read('sw.js').toString().replace(/VERSION = '.*'/, '')).digest('hex').slice(0, 12);
}
// The browser never gets package.json, so the app carries this copy.
export const versionFile = () => `// Written by \`npm run stamp\` from package.json.\nexport const VERSION = '${JSON.parse(read('package.json')).version}';\n`;
export const stamped = () => /VERSION = '(.*)'/.exec(read('sw.js'))[1];

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  writeFileSync(new URL('js/version.js', root), versionFile());
  writeFileSync(new URL('sw.js', root), read('sw.js').toString().replace(/VERSION = '.*'/, `VERSION = '${fingerprint()}'`));
  console.log('sw.js', stamped());
}
