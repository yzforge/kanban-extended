import fs from 'fs';
import path from 'path';
import process from 'process';

const targetDir = process.env.OBSIDIAN_PLUGIN_DIR;

if (!targetDir) {
  console.error(
    'Missing OBSIDIAN_PLUGIN_DIR environment variable.\n' +
      'Example:\n' +
      '  OBSIDIAN_PLUGIN_DIR="/path/to/vault/.obsidian/plugins/kanban-extended" npm run deploy'
  );
  process.exit(1);
}

const files = ['main.js', 'manifest.json', 'styles.css'];
const rootDir = process.cwd();

fs.mkdirSync(targetDir, { recursive: true });

for (const file of files) {
  const src = path.join(rootDir, file);
  const dest = path.join(targetDir, file);

  if (!fs.existsSync(src)) {
    console.error(`Build artifact not found: ${src}. Run "npm run build" first.`);
    process.exit(1);
  }

  fs.copyFileSync(src, dest);
  console.log(`Copied ${file} -> ${dest}`);
}

console.log('Deploy complete.');
