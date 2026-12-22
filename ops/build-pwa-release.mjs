// Publish one immutable module graph per PWA release. Older service workers
// cannot intercept the new filenames and substitute their cached modules.
import { readdir, readFile, writeFile, copyFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const release = process.argv[2];
if (!/^\d+$/.test(release ?? '')) throw new Error('Usage: node ops/build-pwa-release.mjs RELEASE');
const publicDir = join(dirname(fileURLToPath(import.meta.url)),'..','public');
const files = (await readdir(publicDir)).filter(name =>
    name.endsWith('.js') && !/-v\d+\.js$/.test(name) && !['sw.js','emoji-data.js'].includes(name));
const names = new Set(files);
const entry = await readFile(join(publicDir,'app.js'),'utf8');
if (!entry.includes('const appVersion = '+release+';')) throw new Error('App version does not match the release.');
for (const name of files) {
    const source = await readFile(join(publicDir,name),'utf8');
    const bundled = source.replace(/((?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(['"]))\.\/([^/'"]+\.js)(?:\?[^'"]*)?\2/g,
        (reference, prefix, quote, imported) => names.has(imported)
            ? prefix+'./'+imported.replace(/\.js$/,'-v'+release+'.js')+quote
            : reference);
    await writeFile(join(publicDir,name.replace(/\.js$/,'-v'+release+'.js')),bundled);
}
// Keep the same worker type so existing classic registrations can update offline shells.
const cryptoSource = await readFile(join(publicDir,'crypto.js'),'utf8');
await writeFile(join(publicDir,'push-crypto-v'+release+'.js'),
    "self.pushCrypto = (() => {\n'use strict';\n"+cryptoSource.replace(/^export /gm,'')+
    "\nreturn {localRead,verifyDevices,decrypt};\n})();\n");
await copyFile(join(publicDir,'afterglow.css'),join(publicDir,'afterglow-v'+release+'.css'));
console.log('Built '+files.length+' immutable modules and the Afterglow stylesheet for release '+release+'.');
