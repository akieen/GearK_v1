import React, { useEffect, useState } from 'react';
import Dialog from '@mui/material/Dialog';
import DialogContent from '@mui/material/DialogContent';
import Typography from '@mui/material/Typography';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded';
import request from '../../api/client';

const SYNC_INTERVAL_MS = 30000;

export const SystemNoticeModal = () => {
  const [open, setOpen] = useState(false);
  const [noticeText, setNoticeText] = useState('');

  useEffect(() => {
    let active = true;

    const checkServiceNotice = async () => {
      try {
        const data = await request('/system-notice', {
          method: 'GET',
          cache: 'no-store',
        });
        if (!active) return;

        if (data?.status === true) {
          setNoticeText(
            typeof data.message === 'string' && data.message.trim()
              ? data.message
              : 'Thông báo hệ thống'
          );
          setOpen(true);
        } else {
          setOpen(false);
        }
      } catch {
        // Ignore network errors from remote status endpoint
      }
    };

    checkServiceNotice();
    const timer = setInterval(checkServiceNotice, SYNC_INTERVAL_MS);

    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  if (!open) return null;

  return (
    <Dialog
      open={open}
      onClose={() => {}}
      disableEscapeKeyDown
      fullWidth
      maxWidth="xs"
      sx={{ zIndex: 2000 }}
      slotProps={{
        backdrop: {
          sx: {
            backgroundColor: 'rgba(15, 23, 42, 0.85)',
            backdropFilter: 'blur(6px)',
          },
        },
        paper: {
          sx: {
            borderRadius: 4,
            border: '2px solid #E30019',
            boxShadow: '0 24px 60px rgba(0, 0, 0, 0.45)',
            overflow: 'hidden',
          },
        },
      }}
    >
      <Box
        sx={{
          height: 6,
          background: 'linear-gradient(90deg, #E30019 0%, #F59E0B 100%)',
        }}
      />
      <DialogContent sx={{ p: { xs: 3, sm: 4 }, textAlign: 'center' }}>
        <Stack spacing={2} sx={{ alignItems: 'center' }}>
          <Box
            sx={{
              width: 64,
              height: 64,
              borderRadius: '50%',
              backgroundColor: '#FEF2F2',
              color: '#E30019',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <WarningAmberRoundedIcon sx={{ fontSize: 36 }} />
          </Box>

          <Typography variant="h5" sx={{ fontWeight: 900, color: '#0F172A' }}>
            Thông báo hệ thống
          </Typography>

          <Typography
            variant="body1"
            sx={{
              color: '#334155',
              fontWeight: 600,
              whiteSpace: 'pre-line',
              wordBreak: 'break-word',
            }}
          >
            {noticeText}
          </Typography>
        </Stack>
      </DialogContent>
    </Dialog>
  );
};

export default SystemNoticeModal;
