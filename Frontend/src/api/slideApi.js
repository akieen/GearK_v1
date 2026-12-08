import request from './client';

export const slideApi = {
  getPublicSlides: () => request('/slides'),

  getAdminSlides: () => request('/slides/admin'),

  updateAdminSlides: (slides) =>
    request('/slides/admin', {
      method: 'PUT',
      body: JSON.stringify({ slides }),
    }),
};

export default slideApi;
