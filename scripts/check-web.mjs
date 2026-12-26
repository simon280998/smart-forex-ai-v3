import { readFile } from 'node:fs/promises';
import { Script } from 'node:vm';

const html = await readFile('index.html', 'utf8');
const engine = await readFile('ai-engine.js', 'utf8');
const backtest = await readFile('backtest-engine.js', 'utf8');
new Script(engine, { filename: 'ai-engine.js' });
new Script(backtest, { filename: 'backtest-engine.js' });
const inline = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)];
if (!inline.length) throw new Error('No inline application scripts found.');
inline.forEach((match, index) => new Script(match[1], { filename: 'index.html:inline-' + (index + 1) }));
console.log('JavaScript syntax validation passed: AI engine and ' + inline.length + ' inline script(s).');
