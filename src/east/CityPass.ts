// Only offline art review can bypass a layer. Public builds always use the complete city.
const stage = import.meta.env.MODE === 'review' ? new URLSearchParams(location.search).get('city') : null;
export const urbanPass: 'mass'|'grid'|'paint' = stage === 'mass' || stage === 'grid' ? stage : 'paint';
