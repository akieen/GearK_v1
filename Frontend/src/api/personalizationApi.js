import request from './client';

export const searchApi = {
  search: (params = {}) => {
    const sp = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') {
        sp.append(k, v);
      }
    });
    const qs = sp.toString();
    return request(`/search${qs ? `?${qs}` : ''}`);
  },

  suggest: (q = '', limit = 6) => {
    const sp = new URLSearchParams();
    if (q) sp.append('q', q);
    if (limit) sp.append('limit', limit);
    return request(`/search/suggest?${sp.toString()}`);
  },

  getAnalytics: (days = 30) => request(`/search/analytics?days=${days}`),
};

export const recommendationApi = {
  getForYou: (limit = 8) => request(`/recommendations/for-you?limit=${limit}`),
  getRecent: (limit = 8) => request(`/recommendations/recent?limit=${limit}`),
  getSimilar: (productId, limit = 8) =>
    request(`/recommendations/similar/${productId}?limit=${limit}`),
  getBoughtTogether: (productId, limit = 4) =>
    request(`/recommendations/bought-together/${productId}?limit=${limit}`),
};

export const trackingApi = {
  deleteKeyword: (keyword = null) =>
    request(`/tracking/keywords${keyword ? `?keyword=${encodeURIComponent(keyword)}` : ''}`, {
      method: 'DELETE',
    }),
  getProfile: () => request('/tracking/profile'),
};
