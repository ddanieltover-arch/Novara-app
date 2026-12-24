import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
        '@prisma/client': path.resolve(import.meta.dirname, 'packages/database/src/prisma-browser-mock.ts'),
        '@novara/financial-engine': path.resolve(import.meta.dirname, 'packages/financial-engine/src'),
        '@novara/shared': path.resolve(import.meta.dirname, 'packages/shared/src'),
        '@novara/validation': path.resolve(import.meta.dirname, 'packages/validation/src'),
        '@novara/config': path.resolve(import.meta.dirname, 'packages/config/src'),
        '@novara/database': path.resolve(import.meta.dirname, 'packages/database/src'),
        '@novara/api-client': path.resolve(import.meta.dirname, 'packages/api-client/src'),
        '@novara/ui': path.resolve(import.meta.dirname, 'packages/ui/src'),
      },
    },
    server: {
      host: '0.0.0.0',
      port: 3000,
      allowedHosts: true,
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
