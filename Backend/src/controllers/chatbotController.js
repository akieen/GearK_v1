const { successResponse, errorResponse } = require('../utils/helpers');
const {
  getChatbotPublicConfig,
  getChatbotAdminSettings,
  updateChatbotAdminSettings,
  askGearAdvisor,
} = require('../services/chatbotService');

// [GET] /api/chatbot/config (Public - dùng cho Storefront kiểm tra bật/tắt)
async function getConfig(req, res, next) {
  try {
    const config = await getChatbotPublicConfig();
    return successResponse(res, config, 'Lấy cấu hình AI Chatbot thành công');
  } catch (error) {
    next(error);
  }
}

async function getDemoAccountsStatus(req, res, next) {
  try {
    const config = await getChatbotPublicConfig();
    return successResponse(res, { enabled: Boolean(config.demo_accounts_enabled) }, 'Lấy trạng thái tài khoản demo thành công');
  } catch (error) { next(error); }
}

// [POST] /api/chatbot/ask (Public + optionalToken cho cá nhân hóa; hỗ trợ admin_preview cho Admin)
async function askAdvisor(req, res, next) {
  try {
    const { message, history = [], admin_preview = false } = req.body || {};

    if (!message || typeof message !== 'string' || !message.trim()) {
      return errorResponse(res, 'Vui lòng nhập nội dung câu hỏi cần tư vấn', 400);
    }

    if (message.trim().length > 1000) {
      return errorResponse(res, 'Câu hỏi quá dài (tối đa 1000 ký tự)', 400);
    }

    const isAdminPreview = Boolean(admin_preview && req.user && req.user.role === 'admin');

    const result = await askGearAdvisor({
      message: message.trim(),
      history: Array.isArray(history) ? history : [],
      actorKey: req.actorKey || null,
      userName: req.user?.full_name || null,
      allowWhenDisabled: isAdminPreview,
    });

    if (result.disabled) {
      return errorResponse(res, result.message || 'Trợ lý AI tư vấn hiện đang tạm tắt', 403);
    }

    return successResponse(res, result, 'Tư vấn sản phẩm thành công');
  } catch (error) {
    next(error);
  }
}

// [GET] /api/chatbot/admin/settings (Admin Only)
async function getAdminSettings(req, res, next) {
  try {
    const settings = await getChatbotAdminSettings();
    return successResponse(res, settings, 'Lấy thiết lập quản trị AI Chatbot thành công');
  } catch (error) {
    next(error);
  }
}

// [PUT] /api/chatbot/admin/settings (Admin Only)
async function updateAdminSettings(req, res, next) {
  try {
    const { enabled, bot_name, greeting, model, gemini_api_key, demo_accounts_enabled } = req.body || {};
    const updated = await updateChatbotAdminSettings({
      enabled,
      bot_name,
      greeting,
      model,
      gemini_api_key,
      demo_accounts_enabled,
    });
    return successResponse(res, updated, 'Cập nhật thiết lập AI Chatbot thành công');
  } catch (error) {
    next(error);
  }
}

module.exports = {
  getConfig,
  getDemoAccountsStatus,
  askAdvisor,
  getAdminSettings,
  updateAdminSettings,
};
