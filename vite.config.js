import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import svgr from 'vite-plugin-svgr';
import editor from '@animatorkit/editor/vite';

export default defineConfig({
  // svgr: `import Icon from './x.svg?react'` gives an inline <svg> component,
  // so the weather icons can use currentColor and CSS variables.
  plugins: [editor(), react(), svgr()],
  // CRA served on 3000 and wrote to build/; keep both so habits and hosting still work.
  server: { port: 3000 },
  preview: { port: 3000 },
  build: {
    outDir: 'build',
    rolldownOptions: {
      output: {
        // The framework (React, the router, Redux) changes far less often than
        // the app and every page needs it: in its own file, browsers keep it
        // cached across deploys. Other libraries (ui-sdk) are left to split
        // with the code that uses them, so the sheet's parts load with the sheet.
        codeSplitting: {
          groups: [{
            name: 'framework',
            test: /node_modules[\\/](react|react-dom|scheduler|react-router|react-router-dom|@remix-run|react-redux|@reduxjs|redux|redux-thunk|immer|reselect|use-sync-external-store)[\\/]/,
          }],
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
