/** Every place, in the order of the drop-down. Each loads when first chosen. */
export const PLACES = [
  { id: 'snow', name: 'Snow mountain', load: () => import('./snow/index.js') },
  { id: 'rain', name: 'Rain and paper boats', load: () => import('./rain/index.js') },
  { id: 'beach', name: 'Beach', load: () => import('./beach/index.js') },
  { id: 'leaves', name: 'Autumn leaves', load: () => import('./leaves/index.js') },
  { id: 'lanterns', name: 'Lantern lake', load: () => import('./lanterns/index.js') },
  { id: 'garden', name: 'Zen garden', load: () => import('./garden/index.js') },
  { id: 'window', name: 'Misty window', load: () => import('./window/index.js') },
  { id: 'dandelions', name: 'Dandelion field', load: () => import('./dandelions/index.js') },
  { id: 'pottery', name: 'Pottery wheel', load: () => import('./pottery/index.js') },
];
