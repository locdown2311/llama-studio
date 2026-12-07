import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [vue(), tailwindcss()],
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  build: {
    outDir: fileURLToPath(new URL('../ui/components', import.meta.url)),
    emptyOutDir: true,
    license: { fileName: 'licenses.md' },
    lib: {
      entry: fileURLToPath(new URL('./src/chat.js', import.meta.url)),
      name: 'StudioChat',
      formats: ['iife'],
      fileName: () => 'chat.js',
      cssFileName: 'chat',
    },
  },
});
