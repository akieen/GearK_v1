import request from './client';

export const chatbotApi = {
  // Storefront kiểm tra trạng thái bật/tắt của Chatbot
  getConfig: () => request('/chatbot/config'),
  getDemoAccountsStatus: () => request('/chatbot/demo-accounts/status'),

  // Khách hàng (hoặc Admin preview) gửi câu hỏi tư vấn
  ask: ({ message, history = [], admin_preview = false }) =>
    request('/chatbot/ask', {
      method: 'POST',
      body: JSON.stringify({ message, history, admin_preview }),
    }),

  // Admin: lấy cấu hình chi tiết
  getAdminSettings: () => request('/chatbot/admin/settings'),

  // Admin: cập nhật bật/tắt & cấu hình Gemini API
  updateAdminSettings: (payload) =>
    request('/chatbot/admin/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
};

export default chatbotApi;
