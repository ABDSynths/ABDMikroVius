import { defineConfig } from 'vitest/config';
import path from 'node:path';

const root = path.resolve(__dirname);
const bankManagerWorkspaceRoot = path.resolve(root, '..', 'ABDBankManager', 'packages', 'workspace', 'src');

export default defineConfig({
  test: {
    environment: 'jsdom',
    include: ['WebUI/src/**/*.test.js', 'Tests/**/*.test.js'],
    // jsdom ships no canvas backend. The stub keeps the panels that draw a
    // Mod Matrix graph from failing (and from logging "Not implemented").
    setupFiles: ['Tests/setup/jsdomCanvas.js'],
  },
  resolve: {
    alias: {
      '@abdsynths/bank-manager-workspace': path.join(bankManagerWorkspaceRoot, 'index.js'),
    },
  },
});
