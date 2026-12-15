import React, { useEffect, useState } from 'react';
import { Alert, Button, Paper, Stack, Typography } from '@mui/material';
import { pcBuilderApi } from '../../api/pcBuilderApi';
import { encodePcBuild } from '../../utils/pcBuildLink';
import CompatibilityPanel from './CompatibilityPanel';
export default function CartBuildReview({ cartKey, onNavigate }) {
  const [state, setState] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true; setState(null); setError('');
    pcBuilderApi.cartStatus().then(res => { if (active) setState({ key: cartKey, data: res.data }); }).catch(e => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [cartKey, retry]);
  if (error) return <Alert sx={{ mb: 2 }} severity="warning" action={<Button onClick={() => setRetry(r => r + 1)}>Thử lại</Button>}>Chưa đọc được trạng thái bộ PC: {error}. Máy chủ sẽ kiểm tra lại khi đặt hàng.</Alert>;
  if (!state || state.key !== cartKey) return <Alert severity="info" sx={{ mb: 2 }}>Đang kiểm tra bộ PC liên kết với giỏ…</Alert>;
  if (!state.data) return null;
  const detach = async () => {
    setBusy(true);
    try { await pcBuilderApi.detach(); setState({ key: cartKey, data: null }); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };
  return <Paper variant="outlined" sx={{ p: 2, mb: 3 }}>
    <Typography variant="h6" sx={{ mb: 1 }}>Bộ PC trong đơn hàng</Typography>
    <CompatibilityPanel result={state.data.result} />
    <Typography variant="body2" sx={{ mt: 2 }}>Bỏ liên kết nếu bạn muốn mua các món riêng lẻ; sản phẩm vẫn được giữ trong giỏ và đơn không được xem là bộ PC đã kiểm tra.</Typography>
    <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
      <Button onClick={() => onNavigate(`build-pc?pc=${encodeURIComponent(encodePcBuild(state.data.build))}`)}>Xem lại cấu hình</Button>
      <Button color="warning" disabled={busy} onClick={detach}>Bỏ liên kết, mua riêng từng món</Button>
    </Stack>
  </Paper>;
}
