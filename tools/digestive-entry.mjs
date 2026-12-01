import { readFile, writeFile, mkdir } from 'node:fs/promises';

// Keep the short static entry on the same document and assets as the main lab.
// A top-level page preserves Quest Browser's WebXR session permissions.
const source = new URL('../docs/digestive/index.html', import.meta.url);
const target = new URL('../docs/digestive/3.0/index.html', import.meta.url);
const html = (await readFile(source, 'utf8'))
  .replace('<head>', '<head>\n    <base href="../" />')
  .replace('<body>', '<body data-entry="inside">');
await mkdir(new URL('./', target), { recursive: true });
await writeFile(target, html);
console.log('Short journey entry: docs/digestive/3.0/index.html');
