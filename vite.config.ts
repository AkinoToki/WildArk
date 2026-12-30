import { releaseManifest } from './scripts/release-check.mjs';
import { propAssets } from './scripts/prop-assets.mjs';
import { shaderSources } from './scripts/shader-sources';
import { rapierAsset } from './scripts/rapier-asset.mjs';
import { defineConfig } from 'vite';
import { characterAssets } from './scripts/character-assets.mjs';

export default defineConfig(({ mode }) => ({
  base: './',
  // Keep asset URLs under src/assets even when that directory is a junction.
  resolve: { preserveSymlinks: true },
  plugins: [shaderSources(), characterAssets(), propAssets(), mode !== 'offline' && rapierAsset(), mode !== 'offline' && releaseManifest()],
  build: {
    target: 'es2022',
    sourcemap: false,
    assetsInlineLimit: (file) => {
      if (!file.endsWith('.webp')) return;
      if (mode === 'offline') return true;
      if (file.includes('/assets/vfx/')) return false;
    },
    // The file:// packer needs a single module. Pages reuses both engine
    // chunks across releases that only change the game.
    rollupOptions: mode === 'offline' ? { output: { inlineDynamicImports: true } } : {
      output: {
        manualChunks(id) {
          if (id.endsWith('/LICENSE?raw')) return 'license-text';
          if (id.endsWith('/three/build/three.core.js')) return 'three-core';
          // The boss gauge and its CSS follow the rig, not the title preview.
          if (id.endsWith('/ui/AstraGauge.ts') || id.endsWith('/ui/astra.css')) return;
          if (id.endsWith('/ui/AstraArtsHud.ts') || id.endsWith('/ui/astraArts.css')) return;
          // Keep shared physics rules with the simulation. HUD also reads these values.
          if (id.endsWith('/data/chemistry_rules.json')) return 'simulation';
          if (id.includes('/src/recovery/sim/') || id.includes('/data/recovery/')) return 'simulation';
          if (id.includes('/src/ui/')) return 'hud';
          if (id.includes('/node_modules/three/')) return 'three';
          if (id.includes('/node_modules/@dimforge/rapier3d-compat/')) return 'rapier';
        },
      },
    },
  },
  server: {
    ...(mode === 'review' ? {hmr:false as const, watch:null} : {}),
    port: 5173,
    host: true,
  },
}));
