// API Client with JWT authorization & Guest Personalization ID support

const API_BASE_URL = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '');

function getOrCreateGuestId() {
  try {
    let guestId = localStorage.getItem('geark_guest_id');
    if (!guestId) {
      const rand = Math.random().toString(36).substring(2, 10);
      const ts = Date.now().toString(36);
      guestId = `g_${ts}_${rand}`;
      localStorage.setItem('geark_guest_id', guestId);
    }
    return guestId;
  } catch {
    return null;
  }
}

export async function request(endpoint, options = {}) {
  if (typeof endpoint !== 'string' || !endpoint.startsWith('/') || endpoint.startsWith('//')) {
    throw new Error('Đường dẫn API không hợp lệ');
  }
  const base = new URL(API_BASE_URL, window.location.origin);
  if (!['http:', 'https:'].includes(base.protocol) || base.username || base.password ||
      (window.location.protocol === 'https:' && base.protocol !== 'https:')) {
    throw new Error('Cấu hình địa chỉ API không hợp lệ');
  }
  const token = localStorage.getItem('geark_token');
  const guestId = getOrCreateGuestId();
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  const headers = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(guestId ? { 'X-Guest-Id': guestId } : {}),
    ...options.headers,
  };

  const url = `${API_BASE_URL}${endpoint}`;

  try {
    const res = await fetch(url, {
      ...options,
      headers,
      redirect: 'error',
    });

    if (res.status === 204) return null;
    let data;
    try {
      if (!res.headers.get('content-type')?.includes('application/json')) throw new Error();
      data = await res.json();
    } catch {
      const error = new Error('Máy chủ trả về dữ liệu không hợp lệ. Vui lòng thử lại sau.');
      error.status = res.ok ? 502 : res.status;
      throw error;
    }

    if (!res.ok) {
      const errorMsg = data?.message || data?.error || `Lỗi máy chủ (${res.status})`;
      const error = new Error(errorMsg);
      error.status = res.status;
      error.data = data;
      throw error;
    }

    return data;
  } catch (err) {
    if (err.name === 'TypeError') {
      const error = new Error('Không thể kết nối máy chủ. Vui lòng thử lại.');
      error.status = 0;
      throw error;
    }
    throw err;
  }
}

export default request;
