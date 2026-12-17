import { shaderSources } from './scripts/shader-sources';
import { rapierAsset } from './scripts/rapier-asset.mjs';
import { defineConfig } from 'vite';
import { characterAssets } from './scripts/character-assets.mjs';

export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [shaderSources(), characterAssets(), mode !== 'offline' && rapierAsset()],
  build: {
    target: 'es2022',
    sourcemap: false,
    assetsInlineLimit: (file) => mode === 'offline' && file.endsWith('.webp') ? true : undefined,
    // The file:// packer needs a single module. Pages reuses both engine
    // chunks across releases that only change the game.
    rollupOptions: mode === 'offline' ? {} : {
      output: {
        manualChunks(id) {
          if (id.endsWith('/three/build/three.core.js')) return 'three-core';
          if (id.includes('/src/ui/')) return 'hud';
          if (id.includes('/node_modules/three/')) return 'three';
          if (id.includes('/node_modules/@dimforge/rapier3d-compat/')) return 'rapier';
        },
      },
    },
  },
  server: {
    port: 5173,
    host: true,
  },
}));
