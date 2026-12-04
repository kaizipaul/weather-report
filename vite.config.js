import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // CRA served on 3000 and wrote to build/; keep both so habits and hosting still work.
  server: { port: 3000 },
  preview: { port: 3000 },
  build: {
    outDir: 'build',
    rolldownOptions: {
      output: {
        // Libraries change far less often than the app: in their own file,
        // browsers keep them cached across deploys.
        codeSplitting: {
          groups: [{ name: 'vendor', test: /node_modules/ }],
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './src/setupTests.js',
    // ui-sdk ships ESM with package "exports"; let Vite transform it.
    server: { deps: { inline: [/@ui-sdk/] } },
  },
});
