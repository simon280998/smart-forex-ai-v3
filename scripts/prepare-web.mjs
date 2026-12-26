import { mkdir, copyFile } from 'node:fs/promises';

await mkdir('www', { recursive: true });
for (const file of ['index.html', 'manifest.webmanifest', 'ai-engine.js', 'backtest-engine.js', 'news-intel.js']) {
  await copyFile(file, `www/${file}`);
}
console.log('Web assets copied into www/ for the Android app.');
