import React, { useEffect, useRef, useState } from 'react';
import Box from '@mui/material/Box';
import Alert from '@mui/material/Alert';
import CircularProgress from '@mui/material/CircularProgress';

export default function GoogleLoginButton({ onGoogleSuccess, disabled = false }) {
  const container = useRef(null);
  const callback = useRef(onGoogleSuccess);
  const unavailable = useRef(disabled);
  callback.current = onGoogleSuccess;
  unavailable.current = disabled;
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;

  useEffect(() => {
    if (!clientId) return;
    let cancelled = false;
    const init = () => {
      if (cancelled || !container.current || !window.google?.accounts?.id) return;
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: async (response) => {
          if (cancelled || unavailable.current || !response?.credential) return;
          setLoading(true);
          try { await callback.current(response.credential); }
          catch { if (!cancelled) setFailed(true); }
          finally { if (!cancelled) setLoading(false); }
        },
      });
      container.current.replaceChildren();
      window.google.accounts.id.renderButton(container.current, {
        theme: 'outline', size: 'large', text: 'continue_with', shape: 'rectangular',
      });
    };
    const onError = () => { if (!cancelled) setFailed(true); };
    let script = document.querySelector('script[src="https://accounts.google.com/gsi/client"]');
    if (window.google?.accounts?.id) init();
    else {
      if (!script) {
        script = document.createElement('script');
        script.src = 'https://accounts.google.com/gsi/client';
        script.async = true;
        document.head.appendChild(script);
      }
      script.addEventListener('load', init);
      script.addEventListener('error', onError);
    }
    return () => {
      cancelled = true;
      script?.removeEventListener('load', init);
      script?.removeEventListener('error', onError);
    };
  }, [clientId]);

  if (!clientId) return <Alert severity="info">Đăng nhập Google hiện chưa khả dụng. Vui lòng dùng email và mật khẩu.</Alert>;
  if (failed) return <Alert severity="warning">Không thể đăng nhập Google. Vui lòng thử lại hoặc dùng email và mật khẩu.</Alert>;
  return (
    <Box sx={{ width: '100%', my: 1 }} aria-busy={loading}>
      <Box ref={container} inert={disabled || loading ? '' : undefined}
        sx={{ display: 'flex', justifyContent: 'center', minHeight: 44, pointerEvents: disabled || loading ? 'none' : 'auto' }} />
      {loading && <CircularProgress size={18} aria-label="Đang xác thực Google" />}
    </Box>
  );
}
