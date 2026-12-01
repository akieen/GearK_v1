import React, { useState, useEffect, useCallback } from 'react';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import Switch from '@mui/material/Switch';
import Button from '@mui/material/Button';
import TextField from '@mui/material/TextField';
import MenuItem from '@mui/material/MenuItem';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import InputBase from '@mui/material/InputBase';
import CircularProgress from '@mui/material/CircularProgress';
import Divider from '@mui/material/Divider';

import SmartToyIcon from '@mui/icons-material/SmartToy';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import VisibilityOffIcon from '@mui/icons-material/VisibilityOff';
import KeyIcon from '@mui/icons-material/Key';
import SaveIcon from '@mui/icons-material/Save';
import SendIcon from '@mui/icons-material/Send';
import RefreshIcon from '@mui/icons-material/Refresh';

import chatbotApi from '../../api/chatbotApi';
import { formatPrice } from '../../utils/formatters';

const MODEL_OPTIONS = [
  { value: 'gemini-3.5-flash', label: 'Gemini 3.5 Flash (Khuyên dùng - Nhanh & Chính xác)' },
  { value: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash Lite (Phản hồi siêu tốc, tiết kiệm quota)' },
  { value: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash (Thế hệ mới nhất)' },
];

const TEST_PROMPTS = [
  'Tư vấn chuột FPS cầm Claw dưới 2 triệu',
  'Bàn phím cơ switch Linear êm làm văn phòng',
  'Tai nghe chơi Valorant nghe rõ tiếng chân',
];

export default function ChatbotTab({ toast, onNavigate }) {
  const [loading, setLoading] = useState(true);
  const [toggling, setToggling] = useState(false);
  const [saving, setSaving] = useState(false);

  const [enabled, setEnabled] = useState(false);
  const [botName, setBotName] = useState('GearK AI Advisor');
  const [greeting, setGreeting] = useState('');
  const [model, setModel] = useState('gemini-3.5-flash');
  const [newApiKey, setNewApiKey] = useState('');
  const [keyMeta, setKeyMeta] = useState({
    has_env_key: false,
    has_db_key: false,
    has_active_key: false,
    active_key_source: 'none',
    masked_key: '',
  });

  // Live Preview Chat state (dành cho Admin test ngay cả khi đang tắt ngoài Storefront)
  const [previewMessages, setPreviewMessages] = useState([
    {
      id: 'p_init',
      role: 'assistant',
      content:
        'Khung dùng thử dành cho Admin: Bạn có thể test tư vấn AI ngay tại đây kể cả khi Chatbot đang TẮT trên trang khách hàng.',
      products: [],
      meta: null,
    },
  ]);
  const [previewInput, setPreviewInput] = useState('');
  const [previewSending, setPreviewSending] = useState(false);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const res = await chatbotApi.getAdminSettings();
      const s = res?.data || {};
      setEnabled(Boolean(s.enabled));
      setBotName(s.bot_name || 'GearK AI Advisor');
      setGreeting(s.greeting || '');
      setModel(s.model || 'gemini-3.5-flash');
      setKeyMeta({
        has_env_key: Boolean(s.has_env_key),
        has_db_key: Boolean(s.has_db_key),
        has_active_key: Boolean(s.has_active_key),
        active_key_source: s.active_key_source || 'none',
        masked_key: s.masked_key || '',
      });
    } catch (err) {
      toast?.error(err?.message || 'Không thể tải cấu hình AI Chatbot');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const notifyConfigChanged = () => {
    window.dispatchEvent(new CustomEvent('geark:chatbot-config-changed'));
  };

  const handleQuickToggle = async (event) => {
    const nextEnabled = event.target.checked;
    setToggling(true);
    try {
      const res = await chatbotApi.updateAdminSettings({ enabled: nextEnabled });
      const updated = res?.data || {};
      setEnabled(Boolean(updated.enabled));
      notifyConfigChanged();
      if (updated.enabled) {
        toast?.success('Đã BẬT AI Chatbot! Khách hàng đã có thể thấy trợ lý tư vấn trên Storefront.');
      } else {
        toast?.info('Đã TẮT AI Chatbot! Nút chat đã được ẩn hoàn toàn trên trang khách hàng.');
      }
    } catch (err) {
      toast?.error(err?.message || 'Không thể cập nhật trạng thái bật/tắt');
    } finally {
      setToggling(false);
    }
  };

  const handleSaveConfig = async (e) => {
    e?.preventDefault?.();
    setSaving(true);
    try {
      const payload = {
        enabled,
        bot_name: botName,
        greeting,
        model,
      };
      if (newApiKey.trim()) {
        payload.gemini_api_key = newApiKey.trim();
      }
      const res = await chatbotApi.updateAdminSettings(payload);
      const s = res?.data || {};
      setEnabled(Boolean(s.enabled));
      setBotName(s.bot_name || 'GearK AI Advisor');
      setGreeting(s.greeting || '');
      setModel(s.model || 'gemini-3.5-flash');
      setKeyMeta({
        has_env_key: Boolean(s.has_env_key),
        has_db_key: Boolean(s.has_db_key),
        has_active_key: Boolean(s.has_active_key),
        active_key_source: s.active_key_source || 'none',
        masked_key: s.masked_key || '',
      });
      setNewApiKey('');
      notifyConfigChanged();
      toast?.success('Đã lưu cấu hình AI Gear Advisor thành công!');
    } catch (err) {
      toast?.error(err?.message || 'Lưu cấu hình thất bại');
    } finally {
      setSaving(false);
    }
  };

  const handleClearDbApiKey = async () => {
    setSaving(true);
    try {
      const res = await chatbotApi.updateAdminSettings({ gemini_api_key: '' });
      const s = res?.data || {};
      setKeyMeta({
        has_env_key: Boolean(s.has_env_key),
        has_db_key: Boolean(s.has_db_key),
        has_active_key: Boolean(s.has_active_key),
        active_key_source: s.active_key_source || 'none',
        masked_key: s.masked_key || '',
      });
      toast?.info('Đã xóa Gemini API Key lưu trong DB (sẽ dùng key từ .env nếu có).');
    } catch (err) {
      toast?.error(err?.message || 'Không thể xóa API key');
    } finally {
      setSaving(false);
    }
  };

  const handleSendPreview = async (presetText = null) => {
    const text = (presetText !== null ? presetText : previewInput).trim();
    if (!text || previewSending) return;

    const history = previewMessages
      .filter((m) => m.id !== 'p_init')
      .slice(-6)
      .map((m) => ({ role: m.role, content: m.content }));

    setPreviewMessages((prev) => [
      ...prev,
      { id: `pu_${Date.now()}`, role: 'user', content: text },
    ]);
    if (presetText === null) setPreviewInput('');
    setPreviewSending(true);

    try {
      const res = await chatbotApi.ask({
        message: text,
        history,
        admin_preview: true,
      });
      const data = res?.data || {};
      setPreviewMessages((prev) => [
        ...prev,
        {
          id: `pa_${Date.now()}`,
          role: 'assistant',
          content: data.reply || 'Không có nội dung phản hồi.',
          products: Array.isArray(data.products) ? data.products : [],
          meta: {
            source: data.source,
            model: data.model,
            personalized: data.personalized,
          },
        },
      ]);
    } catch (err) {
      setPreviewMessages((prev) => [
        ...prev,
        {
          id: `pe_${Date.now()}`,
          role: 'assistant',
          content: `Lỗi kiểm thử: ${err?.message || 'Không xác định'}`,
          products: [],
          meta: null,
        },
      ]);
    } finally {
      setPreviewSending(false);
    }
  };

  if (loading) {
    return (
      <Paper
        elevation={0}
        sx={{
          p: 5,
          borderRadius: 3,
          border: '1px solid #E2E8F0',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 1.5,
        }}
      >
        <CircularProgress size={24} sx={{ color: '#DC2626' }} />
        <Typography sx={{ fontWeight: 600, color: '#64748B' }}>
          Đang tải cấu hình AI Gear Advisor...
        </Typography>
      </Paper>
    );
  }

  return (
    <Stack spacing={2.5}>
      {/* Banner Bật / Tắt hiển thị trên Storefront */}
      <Paper
        elevation={0}
        sx={{
          p: { xs: 2, sm: 2.75 },
          borderRadius: 3,
          border: enabled ? '1.5px solid #22C55E' : '1.5px solid #CBD5E1',
          background: enabled
            ? 'linear-gradient(135deg, #F0FDF4 0%, #FFFFFF 100%)'
            : 'linear-gradient(135deg, #F8FAFC 0%, #FFFFFF 100%)',
        }}
      >
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          spacing={2}
          sx={{ alignItems: { xs: 'flex-start', sm: 'center' }, justifyContent: 'space-between' }}
        >
          <Stack direction="row" spacing={1.75} sx={{ alignItems: 'center' }}>
            <Box
              sx={{
                width: 48,
                height: 48,
                borderRadius: 2.5,
                backgroundColor: enabled ? '#DCFCE7' : '#F1F5F9',
                color: enabled ? '#15803D' : '#64748B',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <SmartToyIcon sx={{ fontSize: 26 }} />
            </Box>
            <Box>
              <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap', gap: 0.75 }}>
                <Typography sx={{ fontSize: 16, fontWeight: 800, color: '#0F172A' }}>
                  AI Gear Advisor — Trợ lý Tư vấn Chọn Gear
                </Typography>
                <Chip
                  size="small"
                  icon={
                    enabled ? (
                      <CheckCircleIcon sx={{ fontSize: '15px !important' }} />
                    ) : (
                      <VisibilityOffIcon sx={{ fontSize: '15px !important' }} />
                    )
                  }
                  label={enabled ? 'ĐANG BẬT TRÊN TRANG USER' : 'ĐANG TẮT (MẶC ĐỊNH)'}
                  sx={{
                    fontWeight: 800,
                    fontSize: 11,
                    backgroundColor: enabled ? '#DCFCE7' : '#E2E8F0',
                    color: enabled ? '#15803D' : '#475569',
                  }}
                />
              </Stack>
              <Typography sx={{ fontSize: 13, color: '#475569', mt: 0.5 }}>
                {enabled
                  ? 'Khách hàng đang nhìn thấy nút "Tư vấn Gear AI" ở góc dưới bên phải Storefront và có thể nhận gợi ý sản phẩm tồn kho thực tế.'
                  : 'Chatbot đang được ẩn hoàn toàn trên giao diện khách hàng. Chỉ khi bạn gạt nút BẬT thì bên trang User mới hiển thị.'}
              </Typography>
            </Box>
          </Stack>

          <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
            <Typography
              sx={{
                fontSize: 13,
                fontWeight: 700,
                color: enabled ? '#15803D' : '#64748B',
              }}
            >
              {enabled ? 'Đang bật' : 'Đang tắt'}
            </Typography>
            <Switch
              checked={enabled}
              onChange={handleQuickToggle}
              disabled={toggling}
              color="success"
            />
          </Stack>
        </Stack>
      </Paper>

      {/* Lưới 2 cột: Cấu hình bên trái + Dùng thử trực tiếp bên phải */}
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', lg: '1.08fr 0.92fr' },
          gap: 2.5,
          alignItems: 'start',
        }}
      >
        {/* Cột Trái: Thiết lập Gemini API & Lời chào */}
        <Paper
          component="form"
          onSubmit={handleSaveConfig}
          elevation={0}
          sx={{
            p: { xs: 2, sm: 2.75 },
            borderRadius: 3,
            border: '1px solid #E2E8F0',
            backgroundColor: '#FFFFFF',
          }}
        >
          <Typography sx={{ fontSize: 15, fontWeight: 800, color: '#0F172A', mb: 2 }}>
            Cấu hình Gemini API & Ngữ cảnh Tư vấn
          </Typography>

          {/* Trạng thái API Key */}
          <Box
            sx={{
              p: 1.75,
              mb: 2.5,
              borderRadius: 2.5,
              backgroundColor: keyMeta.has_active_key ? '#F0FDF4' : '#FFFBEB',
              border: keyMeta.has_active_key ? '1px solid #BBF7D0' : '1px solid #FDE68A',
            }}
          >
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 0.5 }}>
              <KeyIcon
                sx={{
                  fontSize: 18,
                  color: keyMeta.has_active_key ? '#15803D' : '#D97706',
                }}
              />
              <Typography
                sx={{
                  fontSize: 13,
                  fontWeight: 700,
                  color: keyMeta.has_active_key ? '#166534' : '#92400E',
                }}
              >
                {keyMeta.active_key_source === 'database'
                  ? `Đang kết nối Gemini API Key lưu trong Hệ thống (${keyMeta.masked_key})`
                  : keyMeta.active_key_source === 'env'
                    ? `Đang kết nối GEMINI_API_KEY từ biến môi trường VPS .env (${keyMeta.masked_key})`
                    : 'Chưa cấu hình GEMINI_API_KEY — Đang chạy chế độ Tư vấn Thông minh Nội bộ (Fallback)'}
              </Typography>
            </Stack>
            <Typography sx={{ fontSize: 12, color: '#475569' }}>
              Trợ lý tự động đồng bộ danh sách sản phẩm còn hàng từ <code>productCatalogCache.js</code> và sở thích cá nhân từ <code>user_profiles</code>.
            </Typography>
            {keyMeta.has_db_key && (
              <Button
                size="small"
                color="error"
                onClick={handleClearDbApiKey}
                disabled={saving}
                sx={{ mt: 1, textTransform: 'none', fontWeight: 700, p: 0 }}
              >
                Xóa API Key lưu trong DB
              </Button>
            )}
          </Box>

          <Stack spacing={2}>
            <TextField
              label="Tên hiển thị của Trợ lý AI"
              size="small"
              fullWidth
              value={botName}
              onChange={(e) => setBotName(e.target.value)}
              placeholder="VD: GearK AI Advisor"
            />

            <TextField
              select
              label="Mô hình Gemini AI"
              size="small"
              fullWidth
              value={model}
              onChange={(e) => setModel(e.target.value)}
            >
              {MODEL_OPTIONS.map((opt) => (
                <MenuItem key={opt.value} value={opt.value}>
                  {opt.label}
                </MenuItem>
              ))}
            </TextField>

            <TextField
              label="Cập nhật Gemini API Key mới (Để trống nếu giữ nguyên hoặc dùng .env)"
              size="small"
              type="password"
              fullWidth
              value={newApiKey}
              onChange={(e) => setNewApiKey(e.target.value)}
              placeholder="AIzaSy..."
              helperText="Lấy miễn phí tại Google AI Studio (aistudio.google.com). Key được mã hóa che mặt nạ khi hiển thị."
            />

            <TextField
              label="Câu chào mở đầu khi khách bật khung chat"
              multiline
              minRows={3}
              fullWidth
              value={greeting}
              onChange={(e) => setGreeting(e.target.value)}
            />

            <Divider />

            <Stack direction="row" sx={{ justifyContent: 'flex-end' }}>
              <Button
                type="submit"
                variant="contained"
                disabled={saving}
                startIcon={saving ? <CircularProgress size={16} color="inherit" /> : <SaveIcon />}
                sx={{
                  backgroundColor: '#DC2626',
                  fontWeight: 700,
                  textTransform: 'none',
                  px: 3,
                  borderRadius: 2,
                  '&:hover': { backgroundColor: '#B91C1C' },
                }}
              >
                Lưu cấu hình AI Chatbot
              </Button>
            </Stack>
          </Stack>
        </Paper>

        {/* Cột Phải: Dùng thử Trợ lý AI trực tiếp */}
        <Paper
          elevation={0}
          sx={{
            borderRadius: 3,
            border: '1px solid #E2E8F0',
            backgroundColor: '#FFFFFF',
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
            height: 540,
          }}
        >
          <Box
            sx={{
              px: 2,
              py: 1.5,
              backgroundColor: '#0F172A',
              color: '#FFFFFF',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
              <AutoAwesomeIcon sx={{ fontSize: 19, color: '#F87171' }} />
              <Box>
                <Typography sx={{ fontSize: 13.5, fontWeight: 800 }}>
                  Dùng thử AI Tư vấn (Admin Preview)
                </Typography>
                <Typography sx={{ fontSize: 11, color: '#94A3B8' }}>
                  Hoạt động ngay cả khi đang TẮT với khách hàng
                </Typography>
              </Box>
            </Stack>

            <IconButton
              size="small"
              onClick={() => setPreviewMessages((prev) => prev.slice(0, 1))}
              sx={{ color: '#CBD5E1' }}
              title="Làm mới khung test"
            >
              <RefreshIcon fontSize="small" />
            </IconButton>
          </Box>

          {/* Tin nhắn test */}
          <Box
            sx={{
              flex: 1,
              overflowY: 'auto',
              p: 2,
              backgroundColor: '#F8FAFC',
              display: 'flex',
              flexDirection: 'column',
              gap: 1.5,
            }}
          >
            {previewMessages.map((m) => {
              const isUser = m.role === 'user';
              return (
                <Box
                  key={m.id}
                  sx={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: isUser ? 'flex-end' : 'flex-start',
                  }}
                >
                  <Box
                    sx={{
                      maxWidth: '90%',
                      px: 1.5,
                      py: 1.1,
                      borderRadius: 2.5,
                      backgroundColor: isUser ? '#DC2626' : '#FFFFFF',
                      color: isUser ? '#FFFFFF' : '#1E293B',
                      border: isUser ? 'none' : '1px solid #E2E8F0',
                      fontSize: 12.5,
                      whiteSpace: 'pre-line',
                      lineHeight: 1.5,
                    }}
                  >
                    {m.content}
                  </Box>

                  {m.meta && (
                    <Typography sx={{ fontSize: 10.5, color: '#64748B', mt: 0.4, pl: 0.5 }}>
                      Nguồn trả lời:{' '}
                      <strong>
                        {m.meta.source === 'gemini'
                          ? `Gemini API (${m.meta.model})`
                          : 'Smart Catalog Advisor (Nội bộ)'}
                      </strong>
                    </Typography>
                  )}

                  {!isUser && Array.isArray(m.products) && m.products.length > 0 && (
                    <Stack spacing={0.75} sx={{ mt: 0.75, width: '92%' }}>
                      {m.products.map((p) => (
                        <Paper
                          key={p.product_id}
                          elevation={0}
                          onClick={() => onNavigate?.(`product/${p.slug}`)}
                          sx={{
                            p: 1,
                            borderRadius: 2,
                            border: '1px solid #E2E8F0',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 1,
                            cursor: 'pointer',
                            '&:hover': { borderColor: '#DC2626' },
                          }}
                        >
                          <Box sx={{ minWidth: 0 }}>
                            <Typography
                              sx={{
                                fontSize: 12,
                                fontWeight: 700,
                                color: '#0F172A',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {p.product_name}
                            </Typography>
                            <Typography sx={{ fontSize: 11.5, fontWeight: 800, color: '#DC2626' }}>
                              {formatPrice(p.min_sale_price || p.min_price)} • Còn {p.total_stock} SP
                            </Typography>
                          </Box>
                          <Chip
                            size="small"
                            label="Xem SP"
                            sx={{ height: 22, fontSize: 10.5, fontWeight: 700 }}
                          />
                        </Paper>
                      ))}
                    </Stack>
                  )}
                </Box>
              );
            })}

            {previewSending && (
              <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                <CircularProgress size={14} sx={{ color: '#DC2626' }} />
                <Typography sx={{ fontSize: 12, color: '#64748B' }}>
                  AI đang phân tích tồn kho & trả lời...
                </Typography>
              </Stack>
            )}
          </Box>

          {/* Gợi ý câu test nhanh */}
          <Box
            sx={{
              px: 1.5,
              py: 0.85,
              backgroundColor: '#FFFFFF',
              borderTop: '1px solid #F1F5F9',
              display: 'flex',
              flexWrap: 'wrap',
              gap: 0.6,
            }}
          >
            {TEST_PROMPTS.map((tp, idx) => (
              <Chip
                key={idx}
                size="small"
                label={tp}
                onClick={() => handleSendPreview(tp)}
                sx={{ fontSize: 11, cursor: 'pointer' }}
              />
            ))}
          </Box>

          {/* Input gửi câu hỏi test */}
          <Box
            component="form"
            onSubmit={(e) => {
              e.preventDefault();
              handleSendPreview();
            }}
            sx={{
              p: 1.25,
              borderTop: '1px solid #E2E8F0',
              display: 'flex',
              alignItems: 'center',
              gap: 1,
            }}
          >
            <InputBase
              value={previewInput}
              onChange={(e) => setPreviewInput(e.target.value)}
              placeholder="Nhập câu hỏi test tư vấn gear..."
              disabled={previewSending}
              sx={{
                flex: 1,
                px: 1.5,
                py: 0.65,
                borderRadius: 99,
                backgroundColor: '#F1F5F9',
                fontSize: 12.5,
              }}
            />
            <IconButton
              type="submit"
              disabled={!previewInput.trim() || previewSending}
              sx={{
                backgroundColor: '#DC2626',
                color: '#FFFFFF',
                width: 34,
                height: 34,
                '&:hover': { backgroundColor: '#B91C1C' },
              }}
            >
              <SendIcon sx={{ fontSize: 16 }} />
            </IconButton>
          </Box>
        </Paper>
      </Box>
    </Stack>
  );
}
