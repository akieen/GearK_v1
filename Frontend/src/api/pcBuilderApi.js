import request from './client';
export const pcBuilderApi = {
  catalog: (page = 1) => request(`/pc-builder/catalog?page=${page}`),
  suggest: (build) => request('/pc-builder/suggest', { method: 'POST', body: JSON.stringify(build) }),
  validate: (build, signal) => request('/pc-builder/validate', { method: 'POST', body: JSON.stringify(build), signal }),
  addToCart: (build) => request('/pc-builder/cart', { method: 'POST', body: JSON.stringify(build) }),
  cartStatus: () => request('/pc-builder/cart'),
  detach: () => request('/pc-builder/cart', { method: 'DELETE' }),
  profile: (id) => request(`/pc-builder/profiles/${id}`),
  saveProfile: (id, profile) => request(`/pc-builder/profiles/${id}`, { method: 'PUT', body: JSON.stringify({ profile }) }),
};
