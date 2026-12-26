import { build } from 'esbuild';
import { lessLoader } from 'esbuild-plugin-less';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Compile the same source and Less as the plugin. No dev server or files in the vault.
export async function bundle(codeMirror = false) {
  const { outputFiles } = await build({
    entryPoints: ['tests/visual/board.jsx', 'src/styles.less'],
    bundle: true,
    write: false,
    outdir: 'memory',
    platform: 'browser',
    format: 'iife',
    jsx: 'automatic',
    jsxImportSource: 'preact',
    define: { global: 'window' },
    alias: { obsidian: resolve('tests/visual/obsidian.js') },
    plugins: [
      lessLoader(),
      {
        name: 'obsidian-editor',
        setup(b) {
          b.onResolve(
            {
              filter: codeMirror
                ? /\/MarkdownRenderer\/MarkdownRenderer$/
                : /\/(MarkdownRenderer\/MarkdownRenderer|Editor\/MarkdownEditor)$/,
            },
            () => ({ path: resolve('tests/visual/editor.jsx') })
          );
        },
      },
    ],
  });
  return {
    js: outputFiles.find((f) => f.path.endsWith('board.js')).text,
    css:
      readFileSync('tests/visual/theme.css', 'utf8') +
      '\n' +
      outputFiles.find((f) => f.path.endsWith('styles.css')).text,
  };
}
