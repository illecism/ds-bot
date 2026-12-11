// Usage: node tools/build.js src/dsbot-v4.js 4.1.0 [commit]
// Writes dist/v<version>/dsbot.min.js, dist/v<version>/bookmarklet.txt (self-contained fallback)
// and loaders/v<version>.txt (short loader pinned to a commit, or to the v<version> tag if no commit is given).
const fs = require('fs'), path = require('path');
const [src, version, ref] = process.argv.slice(2);
if (!src || !version) { console.error('usage: node tools/build.js <source.js> <version>'); process.exit(1); }
let code = fs.readFileSync(src, 'utf8');
code = code.replace(/^\/\*[\s\S]*?\*\/\s*/, '')
  .split('\n').map(l => l.replace(/^\s+/, '')).filter(l => l && !/^\/\//.test(l))
  .map(l => l.replace(/;\s+\/\/ [^'"`]*$/, ';').replace(/\{\s+\/\/ [^'"`]*$/, '{').replace(/\)\s+\/\/ [^'"`]*$/, ')')).join('\n');
new Function(code); // syntax check
const dir = path.join('dist', 'v' + version); fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, 'dsbot.min.js'), code);
const inline = 'javascript:' + code.replace(/%/g, '%25').replace(/#/g, '%23').replace(/\n/g, '%0A');
if (decodeURIComponent(inline.slice(11)) !== code) throw new Error('bookmarklet encoding failed');
fs.writeFileSync(path.join(dir, 'bookmarklet.txt'), inline);
fs.mkdirSync('loaders', { recursive: true });
const url = `https://cdn.jsdelivr.net/gh/illecism/ds-bot@${ref || "v" + version}/dist/v${version}/dsbot.min.js`;
fs.writeFileSync(path.join('loaders', 'v' + version + '.txt'),
  `javascript:(function(){var s=document.createElement('script');s.src='${url}';s.onerror=function(){alert('DS Bot v${version} could not load. Check your connection.')};document.head.appendChild(s)})()`);
console.log('built v' + version, code.length, 'bytes');
