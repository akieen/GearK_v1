import React, { useEffect, useState } from 'react';
import Box from '@mui/material/Box';
import Container from '@mui/material/Container';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import Chip from '@mui/material/Chip';
import Divider from '@mui/material/Divider';
import Stack from '@mui/material/Stack';
import CircularProgress from '@mui/material/CircularProgress';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import HighlightOffIcon from '@mui/icons-material/HighlightOff';
import PaymentIcon from '@mui/icons-material/Payment';
import ShoppingBagIcon from '@mui/icons-material/ShoppingBag';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';

import { useCart } from '../context/CartContext';
import { paymentApi } from '../api/paymentApi';
import { formatPrice } from '../utils/formatters';
import { AppButton } from '../components/ui/AppButton';

// Map VNPay response codes to human-friendly Vietnamese messages
const getVNPayErrorMessage = (code, defaultMsg) => {
  switch (code) {
    case '00':
      return 'Giao dịch thành công';
    case '07':
      return 'Trừ tiền thành công. Giao dịch bị nghi ngờ (liên quan tới lừa đảo, giao dịch bất thường).';
    case '09':
      return 'Thẻ/Tài khoản chưa đăng ký dịch vụ InternetBanking tại ngân hàng.';
    case '10':
      return 'Khách hàng xác thực thông tin thẻ/tài khoản không đúng quá 3 lần.';
    case '11':
      return 'Đã hết hạn chờ thanh toán. Xin vui lòng thực hiện lại giao dịch.';
    case '12':
      return 'Thẻ/Tài khoản của bạn đang bị khóa.';
    case '13':
      return 'Quý khách nhập sai mật khẩu xác thực giao dịch (OTP).';
    case '24':
      return 'Khách hàng đã hủy giao dịch thanh toán.';
    case '51':
      return 'Tài khoản của quý khách không đủ số dư để thực hiện giao dịch.';
    case '65':
      return 'Tài khoản của quý khách đã vượt quá hạn mức giao dịch trong ngày.';
    case '75':
      return 'Ngân hàng thanh toán đang bảo trì.';
    case '79':
      return 'Khách hàng nhập sai mật khẩu thanh toán quá số lần quy định.';
    case '97':
      return 'Chữ ký không hợp lệ (Dữ liệu giao dịch có thể bị can thiệp).';
    default:
      return defaultMsg || `Giao dịch không thành công (Mã lỗi: ${code || 'Unknown'})`;
  }
};

export const VNPayReturnPage = ({ params = {}, onNavigate }) => {
  const { fetchCart } = useCart();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [transactionData, setTransactionData] = useState(null);

  // Extract query parameters from URL Search & Hash if not fully present in params
  const urlSearch = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams();
  const hashSearch = typeof window !== 'undefined' && window.location.hash.includes('?') 
    ? new URLSearchParams(window.location.hash.split('?')[1]) 
    : new URLSearchParams();

  const txnRef = params.vnp_TxnRef || urlSearch.get('vnp_TxnRef') || hashSearch.get('vnp_TxnRef') || '';
  const isSuccess = transactionData?.status === 'success' && transactionData?.payment_status === 'paid';
  const isFailed = ['failed', 'expired'].includes(transactionData?.status);
  const needsReview = transactionData?.status === 'reconciliation_required';
  const responseCode = transactionData?.vnp_response_code;
  const displayOrderCode = transactionData?.order_code || '';
  const displayAmount = Number(transactionData?.amount || 0);
  const statusMessage = error || (needsReview
    ? 'Hệ thống đã nhận xác nhận thanh toán nhưng đơn cần được đối soát. Vui lòng liên hệ hỗ trợ kèm mã giao dịch; không thanh toán lại.'
    : isFailed ? (transactionData.status === 'expired' ? 'Phiên thanh toán đã hết hạn và hàng giữ chỗ đã được giải phóng. Nếu tài khoản đã bị trừ tiền, hãy liên hệ hỗ trợ trước khi đặt lại.' : getVNPayErrorMessage(responseCode))
    : 'Đang chờ xác nhận từ cổng thanh toán. Bạn có thể kiểm tra lại; không cần thanh toán thêm lần nữa.');

  useEffect(() => {
    if (isSuccess) fetchCart();
  }, [isSuccess, fetchCart]);

  useEffect(() => {
    const controller = new AbortController();
    let timer;
    let checks = 0;
    setLoading(true);
    setError('');
    setTransactionData(null);
    const check = async () => {
      try {
        if (!txnRef) throw new Error('Thiếu mã giao dịch. Vui lòng xem đơn hàng của bạn hoặc liên hệ hỗ trợ.');
        const res = await paymentApi.checkTransactionStatus(txnRef, { signal: controller.signal });
        if (!res.success || !res.data) throw new Error('Không đọc được trạng thái giao dịch. Vui lòng kiểm tra lại.');
        if (controller.signal.aborted) return;
        setTransactionData(res.data);
        if (res.data.status === 'pending' && ++checks < 6) timer = setTimeout(check, 5000);
      } catch (err) {
        if (!controller.signal.aborted) setError(err.status === 401 ? 'Vui lòng đăng nhập vào tài khoản đã thanh toán để xem kết quả.' : (err.message || 'Không kết nối được máy chủ. Vui lòng kiểm tra lại.'));
      } finally { if (!controller.signal.aborted) setLoading(false); }
    };
    void check();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [txnRef, attempt]);
  if (loading) {
    return (
      <Container maxWidth="sm" sx={{ py: 12, textAlign: 'center' }}>
        <CircularProgress color="primary" size={48} sx={{ mb: 2 }} />
        <Typography variant="h6" sx={{ fontWeight: 800 }}>
          Đang kiểm tra kết quả giao dịch VNPAY...
        </Typography>
      </Container>
    );
  }

  return (
    <Box sx={{ py: 6, pb: 10, minHeight: '70vh', display: 'flex', alignItems: 'center' }}>
      <Container maxWidth="sm">
        <Paper
          elevation={3}
          sx={{
            p: { xs: 3, sm: 5 },
            borderRadius: 4,
            border: '1px solid',
            borderColor: isSuccess ? '#BBF7D0' : '#FECACA',
            textAlign: 'center',
            backgroundColor: '#FFFFFF',
            position: 'relative',
            overflow: 'hidden',
          }}
        >
          {/* Top highlight bar */}
          <Box
            sx={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              height: 6,
              backgroundColor: isSuccess ? '#10B981' : '#EF4444',
            }}
          />

          {/* Status Icon */}
          <Box
            sx={{
              width: 84,
              height: 84,
              borderRadius: '50%',
              backgroundColor: isSuccess ? '#DCFCE7' : '#FEE2E2',
              color: isSuccess ? '#15803D' : '#DC2626',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 20px auto',
              boxShadow: isSuccess ? '0 0 20px rgba(16, 185, 129, 0.25)' : '0 0 20px rgba(239, 68, 68, 0.25)',
            }}
          >
            {isSuccess ? (
              <CheckCircleIcon sx={{ fontSize: 52 }} />
            ) : (
              <HighlightOffIcon sx={{ fontSize: 52 }} />
            )}
          </Box>

          {/* Badge */}
          <Chip
            icon={<PaymentIcon sx={{ fontSize: '1rem !important' }} />}
            label={isSuccess ? 'THANH TOÁN VNPAY THÀNH CÔNG' : 'GIAO DỊCH CHƯA HOÀN TẤT'}
            size="small"
            sx={{
              backgroundColor: isSuccess ? '#ECFDF5' : '#FEF2F2',
              color: isSuccess ? '#065F46' : '#991B1B',
              border: '1px solid',
              borderColor: isSuccess ? '#A7F3D0' : '#FECACA',
              fontWeight: 900,
              fontSize: '0.75rem',
              letterSpacing: '0.04em',
              mb: 2,
              px: 1,
            }}
          />

          <Typography variant="h4" sx={{ fontWeight: 900, mb: 1.5, color: '#111827' }}>
            {isSuccess ? 'Thanh toán thành công!' : 'Thanh toán chưa hoàn tất'}
          </Typography>

          <Typography variant="body2" sx={{ color: 'text.secondary', mb: 3.5, lineHeight: 1.6 }}>
            {isSuccess
              ? 'Cảm ơn bạn! Đơn hàng của bạn đã được thanh toán an toàn qua cổng VNPAY và hệ thống đã tự động tạo đơn hàng.'
              : statusMessage}
          </Typography>

          {/* Transaction Summary Card */}
          <Paper
            variant="outlined"
            sx={{
              p: 2.5,
              mb: 3.5,
              borderRadius: 3,
              backgroundColor: '#F8FAFC',
              textAlign: 'left',
              border: '1px solid #E5E7EB',
            }}
          >
            <Stack spacing={1.5} divider={<Divider />}>
              {displayOrderCode && (
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Typography variant="body2" sx={{ color: 'text.secondary', fontWeight: 600 }}>
                    Mã đơn hàng:
                  </Typography>
                  <Typography variant="subtitle2" sx={{ fontWeight: 900, color: 'primary.main' }}>
                    #{displayOrderCode}
                  </Typography>
                </Box>
              )}

              {txnRef && (
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                    Mã GD VNPAY:
                  </Typography>
                  <Typography variant="body2" sx={{ fontWeight: 800, fontFamily: 'monospace' }}>
                    {txnRef}
                  </Typography>
                </Box>
              )}

              {displayAmount > 0 && (
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Typography variant="body2" sx={{ color: 'text.secondary', fontWeight: 600 }}>
                    Số tiền thanh toán:
                  </Typography>
                  <Typography variant="subtitle1" sx={{ fontWeight: 900, color: isSuccess ? 'success.main' : 'text.primary' }}>
                    {formatPrice(displayAmount)}
                  </Typography>
                </Box>
              )}

              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                  Phương thức:
                </Typography>
                <Typography variant="body2" sx={{ fontWeight: 700 }}>
                  VNPAY Online
                </Typography>
              </Box>

              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                  Trạng thái:
                </Typography>
                {isSuccess ? (
                  <Chip
                    label="Đã thanh toán"
                    size="small"
                    sx={{
                      height: 22,
                      fontSize: '0.6875rem',
                      fontWeight: 800,
                      backgroundColor: '#DEF7EC',
                      color: '#03543F',
                    }}
                  />
                ) : (
                  <Chip
                    label={needsReview ? 'Cần đối soát' : isFailed ? 'Chưa thanh toán' : 'Chưa xác nhận'}
                    size="small"
                    sx={{
                      height: 22,
                      fontSize: '0.6875rem',
                      fontWeight: 800,
                      backgroundColor: '#FDE8E8',
                      color: '#9B1C1C',
                    }}
                  />
                )}
              </Box>
            </Stack>
          </Paper>

          {/* Action buttons */}
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} justifyContent="center">
            {isSuccess ? (
              <>
                <AppButton
                  variant="primary"
                  size="large"
                  glow
                  startIcon={<ShoppingBagIcon />}
                  onClick={() => onNavigate('my-orders')}
                >
                  Xem đơn hàng của tôi
                </AppButton>
                <AppButton
                  variant="outline"
                  size="large"
                  onClick={() => onNavigate('home')}
                >
                  Về trang chủ
                </AppButton>
              </>
            ) : (
              <>
                <AppButton
                  variant="primary"
                  size="large"
                  glow
                  startIcon={<PaymentIcon />}
                  onClick={() => setAttempt((value) => value + 1)}
                >
                  Kiểm tra lại trạng thái
                </AppButton>
                <AppButton
                  variant="outline"
                  size="large"
                  startIcon={<ArrowBackIcon />}
                  onClick={() => onNavigate('my-orders')}
                >
                  Xem đơn hàng của tôi
                </AppButton>
              </>
            )}
          </Stack>
        </Paper>
      </Container>
    </Box>
  );
};

export default VNPayReturnPage;
