import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  build: {
    outDir: '.private',
    emptyOutDir: true,
    sourcemap: false,
    minify: true,
    lib: {
      entry: 'private/entry.tsx',
      formats: ['es'],
      fileName: () => 'admin.js',
    },
    rolldownOptions: {
      output: { codeSplitting: false },
    },
  },
})
