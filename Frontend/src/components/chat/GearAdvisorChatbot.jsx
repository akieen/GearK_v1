import React, { useState, useEffect, useRef, useCallback } from 'react';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import IconButton from '@mui/material/IconButton';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Tooltip from '@mui/material/Tooltip';
import InputBase from '@mui/material/InputBase';
import CircularProgress from '@mui/material/CircularProgress';
import SmartToyIcon from '@mui/icons-material/SmartToy';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import CloseIcon from '@mui/icons-material/Close';
import SendIcon from '@mui/icons-material/Send';
import RefreshIcon from '@mui/icons-material/Refresh';
import ShoppingCartIcon from '@mui/icons-material/ShoppingCart';

import chatbotApi from '../../api/chatbotApi';
import { useCart } from '../../context/CartContext';
import { useCompare } from '../../context/CompareContext';
import { formatPrice } from '../../utils/formatters';

const SESSION_STORAGE_KEY = 'geark_ai_advisor_messages_v1';

const INITIAL_QUICK_PROMPTS = [
  'Chuột bắn FPS cầm Claw dưới 2 triệu',
  'Bàn phím cơ switch Linear êm gõ văn phòng',
  'Tai nghe chơi Valorant nghe rõ tiếng chân',
  'Gợi ý gear phù hợp sở thích của mình',
];

function renderFormattedText(text = '') {
  if (!text) return null;
  const lines = String(text).split('\n');
  return lines.map((line, lineIdx) => {
    const parts = line.split(/(\*\*[^*]+\*\*)/g);
    return (
      <React.Fragment key={lineIdx}>
        {parts.map((part, partIdx) => {
          if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
            return (
              <Box component="strong" key={partIdx} sx={{ fontWeight: 700 }}>
                {part.slice(2, -2)}
              </Box>
            );
          }
          return <React.Fragment key={partIdx}>{part}</React.Fragment>;
        })}
        {lineIdx < lines.length - 1 && <br />}
      </React.Fragment>
    );
  });
}

export const GearAdvisorChatbot = ({ currentRoute, onNavigate }) => {
  const { addToCart } = useCart();
  const { compareCount, isBarMinimized } = useCompare();

  const [config, setConfig] = useState({
    loaded: false,
    enabled: false,
    bot_name: 'GearK AI Advisor',
    greeting: '',
  });
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [inputValue, setInputValue] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [addingProductId, setAddingProductId] = useState(null);

  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);

  const isAdminRoute = currentRoute === 'admin' || currentRoute?.startsWith('admin');

  const fetchChatbotConfig = useCallback(async () => {
    try {
      const res = await chatbotApi.getConfig();
      const data = res?.data || {};
      const enabled = Boolean(data.enabled);
      const botName = data.bot_name || 'GearK AI Advisor';
      const greeting =
        data.greeting ||
        'Xin chào! Mình là chuyên gia tư vấn Gaming Gear tại GearK 🎮. Bạn đang tìm chuột, bàn phím, tai nghe hay màn hình theo tầm giá nào?';

      setConfig({
        loaded: true,
        enabled,
        bot_name: botName,
        greeting,
      });

      if (!enabled) {
        setIsOpen(false);
      }
    } catch {
      setConfig((prev) => ({ ...prev, loaded: true, enabled: false }));
    }
  }, []);

  useEffect(() => {
    if (!isAdminRoute) {
      fetchChatbotConfig();
    }
  }, [isAdminRoute, fetchChatbotConfig]);

  useEffect(() => {
    const handleConfigChange = () => {
      fetchChatbotConfig();
    };
    window.addEventListener('geark:chatbot-config-changed', handleConfigChange);
    return () => {
      window.removeEventListener('geark:chatbot-config-changed', handleConfigChange);
    };
  }, [fetchChatbotConfig]);

  // Khởi tạo lịch sử chat từ sessionStorage hoặc câu chào mặc định
  useEffect(() => {
    if (!config.loaded || !config.enabled) return;
    try {
      const saved = sessionStorage.getItem(SESSION_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setMessages(parsed);
          return;
        }
      }
    } catch {
      // ignore storage errors
    }

    setMessages([
      {
        id: 'welcome',
        role: 'assistant',
        content: config.greeting,
        products: [],
        quick_replies: INITIAL_QUICK_PROMPTS,
      },
    ]);
  }, [config.loaded, config.enabled, config.greeting]);

  useEffect(() => {
    if (messages.length > 0) {
      try {
        sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(messages.slice(-20)));
      } catch {
        // ignore quota errors
      }
    }
  }, [messages]);

  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      setTimeout(() => inputRef.current?.focus(), 120);
    }
  }, [isOpen, messages, isSending]);

  const handleResetChat = () => {
    const fresh = [
      {
        id: `welcome_${Date.now()}`,
        role: 'assistant',
        content: config.greeting,
        products: [],
        quick_replies: INITIAL_QUICK_PROMPTS,
      },
    ];
    setMessages(fresh);
    try {
      sessionStorage.removeItem(SESSION_STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  const handleSendMessage = async (presetText = null) => {
    const text = (presetText !== null ? presetText : inputValue).trim();
    if (!text || isSending) return;

    const userMsg = {
      id: `u_${Date.now()}`,
      role: 'user',
      content: text,
    };

    const historyForApi = messages
      .filter((m) => m.id !== 'welcome' && (m.role === 'user' || m.role === 'assistant'))
      .slice(-8)
      .map((m) => ({
        role: m.role,
        content: m.content,
      }));

    setMessages((prev) => [...prev, userMsg]);
    if (presetText === null) {
      setInputValue('');
    }
    setIsSending(true);

    try {
      const res = await chatbotApi.ask({
        message: text,
        history: historyForApi,
      });

      const payload = res?.data || {};
      const assistantMsg = {
        id: `a_${Date.now()}`,
        role: 'assistant',
        content:
          payload.reply ||
          'Mình đã tìm được một số mẫu gear phù hợp cho bạn, bạn xem chi tiết bên dưới nhé!',
        products: Array.isArray(payload.products) ? payload.products : [],
        quick_replies: Array.isArray(payload.quick_replies) ? payload.quick_replies : [],
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      if (err?.status === 403) {
        setConfig((prev) => ({ ...prev, enabled: false }));
        setIsOpen(false);
        return;
      }
      setMessages((prev) => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          role: 'assistant',
          content:
            err?.message ||
            'Kết nối tới trợ lý AI đang bận trong giây lát. Bạn vui lòng thử gửi lại câu hỏi nhé!',
          products: [],
          quick_replies: INITIAL_QUICK_PROMPTS.slice(0, 2),
        },
      ]);
    } finally {
      setIsSending(false);
    }
  };

  const handleProductClick = (slug) => {
    if (!slug || !onNavigate) return;
    onNavigate(`product/${slug}`);
  };

  const handleQuickAddCart = async (e, product) => {
    e.stopPropagation();
    if (!product?.variant_id) {
      handleProductClick(product?.slug);
      return;
    }
    setAddingProductId(product.product_id);
    try {
      await addToCart(product.variant_id, 1);
    } finally {
      setAddingProductId(null);
    }
  };

  // Nếu đang ở trang Admin hoặc Chatbot đang TẮT thì ẩn hoàn toàn
  if (isAdminRoute || !config.loaded || !config.enabled) {
    return null;
  }

  const hasCompareBar = compareCount > 0 && currentRoute !== 'compare';
  const bottomOffset = hasCompareBar
    ? isBarMinimized
      ? { xs: 78, sm: 86 }
      : { xs: 118, sm: 124 }
    : { xs: 20, sm: 24 };

  const lastMessage = messages[messages.length - 1];
  const activeQuickReplies =
    !isSending && lastMessage?.role === 'assistant' && Array.isArray(lastMessage.quick_replies)
      ? lastMessage.quick_replies
      : [];

  return (
    <>
      {/* Nút mở Chatbot nổi góc phải */}
      {!isOpen && (
        <Box
          sx={{
            position: 'fixed',
            bottom: bottomOffset,
            right: { xs: 16, sm: 24 },
            zIndex: 1260,
            transition: 'bottom 0.25s ease',
          }}
        >
          <Button
            onClick={() => setIsOpen(true)}
            variant="contained"
            sx={{
              borderRadius: 99,
              px: { xs: 2, sm: 2.5 },
              py: 1.25,
              background: 'linear-gradient(135deg, #E30019 0%, #991B1B 100%)',
              color: '#FFFFFF',
              fontWeight: 800,
              textTransform: 'none',
              boxShadow: '0 10px 28px rgba(227, 0, 25, 0.38)',
              border: '1px solid rgba(255,255,255,0.22)',
              display: 'flex',
              alignItems: 'center',
              gap: 1,
              '&:hover': {
                background: 'linear-gradient(135deg, #C80016 0%, #7F1D1D 100%)',
                transform: 'translateY(-2px)',
                boxShadow: '0 14px 32px rgba(227, 0, 25, 0.48)',
              },
            }}
          >
            <SmartToyIcon sx={{ fontSize: 22 }} />
            <Box component="span" sx={{ fontSize: '0.92rem' }}>
              Tư vấn Gear AI
            </Box>
          </Button>
        </Box>
      )}

      {/* Khung Chat AI Gear Advisor */}
      {isOpen && (
        <Paper
          elevation={12}
          sx={{
            position: 'fixed',
            bottom: bottomOffset,
            right: { xs: 10, sm: 24 },
            width: { xs: 'calc(100vw - 20px)', sm: 410 },
            height: { xs: '76vh', sm: 590 },
            maxHeight: 'calc(100vh - 96px)',
            zIndex: 1300,
            borderRadius: 3.5,
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
            border: '1px solid rgba(227, 0, 25, 0.2)',
            boxShadow: '0 20px 50px rgba(15, 23, 42, 0.24)',
            backgroundColor: '#F8FAFC',
          }}
        >
          {/* Header */}
          <Box
            sx={{
              px: 2,
              py: 1.5,
              background: 'linear-gradient(135deg, #111827 0%, #1F2937 60%, #991B1B 100%)',
              color: '#FFFFFF',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexShrink: 0,
            }}
          >
            <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center' }}>
              <Box
                sx={{
                  width: 38,
                  height: 38,
                  borderRadius: 2,
                  backgroundColor: 'rgba(227, 0, 25, 0.9)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  boxShadow: '0 4px 12px rgba(227, 0, 25, 0.4)',
                }}
              >
                <AutoAwesomeIcon sx={{ fontSize: 20, color: '#FFFFFF' }} />
              </Box>
              <Box>
                <Typography sx={{ fontWeight: 800, fontSize: '0.96rem', lineHeight: 1.2 }}>
                  {config.bot_name}
                </Typography>
                <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', mt: 0.25 }}>
                  <Box
                    sx={{
                      width: 7,
                      height: 7,
                      borderRadius: '50%',
                      backgroundColor: '#22C55E',
                    }}
                  />
                  <Typography sx={{ fontSize: '0.73rem', color: 'rgba(255,255,255,0.82)' }}>
                    Tồn kho thực tế • Cá nhân hóa
                  </Typography>
                </Stack>
              </Box>
            </Stack>

            <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center' }}>
              <Tooltip title="Làm mới cuộc trò chuyện">
                <IconButton
                  size="small"
                  onClick={handleResetChat}
                  sx={{ color: 'rgba(255,255,255,0.8)', '&:hover': { color: '#FFFFFF' } }}
                >
                  <RefreshIcon fontSize="small" />
                </IconButton>
              </Tooltip>
              <Tooltip title="Thu gọn">
                <IconButton
                  size="small"
                  onClick={() => setIsOpen(false)}
                  sx={{ color: 'rgba(255,255,255,0.8)', '&:hover': { color: '#FFFFFF' } }}
                >
                  <CloseIcon fontSize="small" />
                </IconButton>
              </Tooltip>
            </Stack>
          </Box>

          {/* Danh sách tin nhắn */}
          <Box
            sx={{
              flex: 1,
              overflowY: 'auto',
              p: 2,
              display: 'flex',
              flexDirection: 'column',
              gap: 1.75,
            }}
          >
            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <Box
                  key={msg.id}
                  sx={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: isUser ? 'flex-end' : 'flex-start',
                  }}
                >
                  <Box
                    sx={{
                      maxWidth: '88%',
                      px: 1.75,
                      py: 1.25,
                      borderRadius: isUser ? '16px 16px 4px 16px' : '16px 16px 16px 4px',
                      backgroundColor: isUser ? '#E30019' : '#FFFFFF',
                      color: isUser ? '#FFFFFF' : '#1E293B',
                      border: isUser ? 'none' : '1px solid #E2E8F0',
                      boxShadow: isUser
                        ? '0 4px 12px rgba(227, 0, 25, 0.22)'
                        : '0 2px 8px rgba(15, 23, 42, 0.04)',
                      fontSize: '0.88rem',
                      lineHeight: 1.55,
                      wordBreak: 'break-word',
                    }}
                  >
                    {renderFormattedText(msg.content)}
                  </Box>

                  {/* Thẻ sản phẩm gợi ý có tồn kho thật */}
                  {!isUser && Array.isArray(msg.products) && msg.products.length > 0 && (
                    <Stack spacing={1} sx={{ mt: 1, width: '94%' }}>
                      {msg.products.map((prod) => {
                        const salePrice = Number(prod.min_sale_price || prod.min_price || 0);
                        const origPrice = Number(prod.min_price || salePrice);
                        const hasDiscount = origPrice > salePrice;

                        return (
                          <Paper
                            key={prod.product_id}
                            elevation={0}
                            onClick={() => handleProductClick(prod.slug)}
                            sx={{
                              p: 1.1,
                              borderRadius: 2.5,
                              border: '1px solid #E2E8F0',
                              backgroundColor: '#FFFFFF',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: 1.25,
                              transition: 'all 0.2s ease',
                              '&:hover': {
                                borderColor: '#E30019',
                                boxShadow: '0 6px 16px rgba(227, 0, 25, 0.1)',
                              },
                            }}
                          >
                            <Box
                              component="img"
                              src={
                                prod.thumbnail_url ||
                                'https://images.unsplash.com/photo-1615663245857-ac93bb7c39e7?auto=format&fit=crop&w=200&q=80'
                              }
                              alt={prod.product_name}
                              sx={{
                                width: 58,
                                height: 58,
                                borderRadius: 1.5,
                                objectFit: 'contain',
                                backgroundColor: '#F8FAFC',
                                border: '1px solid #F1F5F9',
                                p: 0.4,
                                flexShrink: 0,
                              }}
                            />

                            <Box sx={{ flex: 1, minWidth: 0 }}>
                              <Stack
                                direction="row"
                                spacing={0.75}
                                sx={{ alignItems: 'center', mb: 0.25 }}
                              >
                                {prod.brand_name && (
                                  <Typography
                                    sx={{
                                      fontSize: '0.68rem',
                                      fontWeight: 700,
                                      color: '#64748B',
                                      textTransform: 'uppercase',
                                    }}
                                  >
                                    {prod.brand_name}
                                  </Typography>
                                )}
                                <Box
                                  sx={{
                                    px: 0.75,
                                    py: 0.1,
                                    borderRadius: 1,
                                    backgroundColor: '#DCFCE7',
                                    color: '#15803D',
                                    fontSize: '0.66rem',
                                    fontWeight: 700,
                                  }}
                                >
                                  Còn {prod.total_stock} SP
                                </Box>
                              </Stack>

                              <Typography
                                sx={{
                                  fontSize: '0.82rem',
                                  fontWeight: 700,
                                  color: '#0F172A',
                                  lineHeight: 1.3,
                                  display: '-webkit-box',
                                  WebkitLineClamp: 2,
                                  WebkitBoxOrient: 'vertical',
                                  overflow: 'hidden',
                                }}
                              >
                                {prod.product_name}
                              </Typography>

                              <Stack
                                direction="row"
                                spacing={0.75}
                                sx={{ alignItems: 'baseline', mt: 0.35 }}
                              >
                                <Typography
                                  sx={{
                                    fontSize: '0.85rem',
                                    fontWeight: 800,
                                    color: '#E30019',
                                  }}
                                >
                                  {formatPrice(salePrice)}
                                </Typography>
                                {hasDiscount && (
                                  <Typography
                                    sx={{
                                      fontSize: '0.72rem',
                                      color: '#94A3B8',
                                      textDecoration: 'line-through',
                                    }}
                                  >
                                    {formatPrice(origPrice)}
                                  </Typography>
                                )}
                              </Stack>
                            </Box>

                            <Tooltip title="Thêm vào giỏ hàng">
                              <IconButton
                                size="small"
                                onClick={(e) => handleQuickAddCart(e, prod)}
                                disabled={addingProductId === prod.product_id}
                                sx={{
                                  backgroundColor: '#FEF2F2',
                                  color: '#E30019',
                                  border: '1px solid #FECACA',
                                  flexShrink: 0,
                                  '&:hover': {
                                    backgroundColor: '#E30019',
                                    color: '#FFFFFF',
                                  },
                                }}
                              >
                                {addingProductId === prod.product_id ? (
                                  <CircularProgress size={16} color="inherit" />
                                ) : (
                                  <ShoppingCartIcon sx={{ fontSize: 17 }} />
                                )}
                              </IconButton>
                            </Tooltip>
                          </Paper>
                        );
                      })}
                    </Stack>
                  )}
                </Box>
              );
            })}

            {isSending && (
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, pl: 0.5 }}>
                <CircularProgress size={16} sx={{ color: '#E30019' }} />
                <Typography sx={{ fontSize: '0.8rem', color: '#64748B', fontStyle: 'italic' }}>
                  Đang kiểm tra thông số & tồn kho...
                </Typography>
              </Box>
            )}

            {/* Gợi ý câu hỏi nhanh */}
            {activeQuickReplies.length > 0 && (
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, pt: 0.5 }}>
                {activeQuickReplies.map((qr, idx) => (
                  <Chip
                    key={idx}
                    label={qr}
                    size="small"
                    onClick={() => handleSendMessage(qr)}
                    sx={{
                      backgroundColor: '#FFFFFF',
                      border: '1px solid #FECACA',
                      color: '#B91C1C',
                      fontWeight: 600,
                      fontSize: '0.75rem',
                      height: 'auto',
                      py: 0.5,
                      '& .MuiChip-label': {
                        whiteSpace: 'normal',
                      },
                      '&:hover': {
                        backgroundColor: '#FEF2F2',
                        borderColor: '#E30019',
                      },
                    }}
                  />
                ))}
              </Box>
            )}

            <Box ref={messagesEndRef} />
          </Box>

          {/* Ô nhập câu hỏi */}
          <Box
            component="form"
            onSubmit={(e) => {
              e.preventDefault();
              handleSendMessage();
            }}
            sx={{
              p: 1.25,
              backgroundColor: '#FFFFFF',
              borderTop: '1px solid #E2E8F0',
              display: 'flex',
              alignItems: 'center',
              gap: 1,
              flexShrink: 0,
            }}
          >
            <InputBase
              inputRef={inputRef}
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              placeholder="Nhập nhu cầu (VD: chuột FPS claw dưới 2tr)..."
              disabled={isSending}
              sx={{
                flex: 1,
                px: 1.5,
                py: 0.75,
                borderRadius: 99,
                backgroundColor: '#F1F5F9',
                fontSize: '0.86rem',
              }}
            />
            <IconButton
              type="submit"
              disabled={!inputValue.trim() || isSending}
              sx={{
                backgroundColor: '#E30019',
                color: '#FFFFFF',
                width: 38,
                height: 38,
                '&:hover': { backgroundColor: '#B91C1C' },
                '&.Mui-disabled': {
                  backgroundColor: '#E2E8F0',
                  color: '#94A3B8',
                },
              }}
            >
              <SendIcon sx={{ fontSize: 18 }} />
            </IconButton>
          </Box>
        </Paper>
      )}
    </>
  );
};

export default GearAdvisorChatbot;
