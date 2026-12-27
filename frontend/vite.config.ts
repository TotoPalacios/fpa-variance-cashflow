import os from 'node:os';
import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  // keep vite dep cache outside onedrive to avoid file-locking slowdowns during hmr
  cacheDir: path.join(os.tmpdir(), 'fpa-cockpit-vite-cache'),
  plugins: [react(), tailwindcss()],
  optimizeDeps: {
    include: [
      'react',
      'react-dom',
      'framer-motion',
      'recharts',
      'lucide-react',
      'd3-geo',
      'topojson-client',
    ],
  },
  server: {
    port: 5173,
    warmup: {
      clientFiles: [
        './src/main.tsx',
        './src/App.tsx',
        './src/components/HeroShowcase.tsx',
        './src/components/HeroWorldGlobe.tsx',
        './src/components/ExecutiveCockpitView.tsx',
      ],
    },
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom'],
          'vendor-motion': ['framer-motion'],
          'vendor-charts': ['recharts'],
          'vendor-geo': ['d3-geo', 'topojson-client'],
        },
      },
    },
  },
});
