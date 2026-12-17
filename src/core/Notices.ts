// Vite includes these local license texts in the single-file build too.
import three from '../../node_modules/three/LICENSE?raw';
import rapier from '../../node_modules/@dimforge/rapier3d-compat/LICENSE?raw';

export const notices = [
  'Three.js · MIT',
  three,
  'MeshoptDecoder · MIT',
  three.replace(/Copyright[^\n]+/, 'Copyright (C) 2016-2022, by Arseny Kapoulkine (arseny.kapoulkine@gmail.com)'),
  'Rapier · Apache-2.0',
  rapier,
].join('\n');
