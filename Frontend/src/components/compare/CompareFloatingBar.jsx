import React from 'react';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import Container from '@mui/material/Container';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import IconButton from '@mui/material/IconButton';
import Button from '@mui/material/Button';
import Badge from '@mui/material/Badge';
import CompareArrowsIcon from '@mui/icons-material/CompareArrows';
import CloseIcon from '@mui/icons-material/Close';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';

import { useCompare } from '../../context/CompareContext';
import { formatPrice } from '../../utils/formatters';

export const CompareFloatingBar = ({ currentRoute, onNavigate }) => {
  const {
    compareItems,
    compareCount,
    maxCompareItems,
    isBarMinimized,
    setIsBarMinimized,
    removeFromCompare,
    clearCompare,
  } = useCompare();

  if (compareCount === 0 || currentRoute === 'compare' || currentRoute?.startsWith('admin')) {
    return null;
  }

  const idsParam = compareItems.map((i) => i.product_id).join(',');

  if (isBarMinimized) {
    return (
      <Box
        sx={{
          position: 'fixed',
          bottom: { xs: 16, sm: 24 },
          right: { xs: 16, sm: 24 },
          zIndex: 1250,
        }}
      >
        <Button
          variant="contained"
          color="primary"
          onClick={() => setIsBarMinimized(false)}
          startIcon={
            <Badge badgeContent={compareCount} color="warning">
              <CompareArrowsIcon />
            </Badge>
          }
          sx={{
            borderRadius: 99,
            px: 2.5,
            py: 1.1,
            fontWeight: 800,
            boxShadow: '0 8px 24px rgba(227, 0, 25, 0.35)',
          }}
        >
          So sánh Gear
        </Button>
      </Box>
    );
  }

  const slots = Array.from({ length: maxCompareItems }).map((_, idx) => compareItems[idx] || null);

  return (
    <Paper
      elevation={8}
      sx={{
        position: 'fixed',
        bottom: 0,
        left: 0,
        right: 0,
        zIndex: 1250,
        bgcolor: '#FFFFFF',
        borderTop: '2px solid #E30019',
        boxShadow: '0 -8px 30px rgba(15, 23, 42, 0.14)',
        py: 1.5,
      }}
    >
      <Container maxWidth="lg">
        <Stack
          direction={{ xs: 'column', md: 'row' }}
          spacing={1.5}
          sx={{
            alignItems: { xs: 'stretch', md: 'center' },
            justifyContent: 'space-between',
          }}
        >
          {/* Left: Title + Product Slots */}
          <Stack
            direction="row"
            spacing={1.25}
            sx={{ flex: 1, overflowX: 'auto', alignItems: 'center', pb: { xs: 0.5, md: 0 } }}
          >
            <Box sx={{ minWidth: 110, display: { xs: 'none', lg: 'block' } }}>
              <Typography sx={{ fontWeight: 900, fontSize: '0.85rem', color: 'primary.main', display: 'flex', alignItems: 'center', gap: 0.5 }}>
                <CompareArrowsIcon sx={{ fontSize: 18 }} /> SO SÁNH
              </Typography>
              <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                Đã chọn {compareCount}/{maxCompareItems}
              </Typography>
            </Box>

            {slots.map((item, index) =>
              item ? (
                <Paper
                  key={item.product_id}
                  variant="outlined"
                  sx={{
                    p: 0.75,
                    pr: 1,
                    borderRadius: 2,
                    minWidth: 195,
                    maxWidth: 215,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 1,
                    position: 'relative',
                    bgcolor: '#F8FAFC',
                    borderColor: '#E2E8F0',
                  }}
                >
                  <Box
                    component="img"
                    src={item.thumbnail_url}
                    alt={item.product_name}
                    sx={{ width: 38, height: 38, objectFit: 'contain', bgcolor: '#FFF', borderRadius: 1, p: 0.25, border: '1px solid #EEF2F6' }}
                  />
                  <Box sx={{ minWidth: 0, flex: 1 }}>
                    <Typography
                      sx={{
                        fontSize: '0.75rem',
                        fontWeight: 700,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {item.product_name}
                    </Typography>
                    <Typography sx={{ fontSize: '0.72rem', fontWeight: 800, color: 'primary.main' }}>
                      {formatPrice(item.min_sale_price || item.sale_price || item.min_price || item.price)}
                    </Typography>
                  </Box>
                  <IconButton
                    size="small"
                    onClick={() => removeFromCompare(item.product_id)}
                    sx={{ p: 0.25, color: 'text.disabled', '&:hover': { color: 'error.main' } }}
                  >
                    <CloseIcon sx={{ fontSize: 15 }} />
                  </IconButton>
                </Paper>
              ) : (
                <Box
                  key={`empty-${index}`}
                  onClick={() => onNavigate('products')}
                  sx={{
                    minWidth: 155,
                    height: 54,
                    borderRadius: 2,
                    border: '1.5px dashed #CBD5E1',
                    display: { xs: 'none', sm: 'flex' },
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'text.disabled',
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                    '&:hover': { borderColor: 'primary.main', color: 'primary.main', bgcolor: '#FEF2F2' },
                  }}
                >
                  + Chọn thêm SP
                </Box>
              )
            )}
          </Stack>

          {/* Right: Actions */}
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center', justifyContent: 'flex-end' }}>
            <Button
              size="small"
              color="inherit"
              onClick={clearCompare}
              sx={{ fontSize: '0.78rem', color: 'text.secondary', fontWeight: 700 }}
            >
              Xóa hết
            </Button>

            <Button
              variant="contained"
              color="primary"
              onClick={() => onNavigate(`compare?ids=${idsParam}`)}
              startIcon={<CompareArrowsIcon />}
              sx={{
                fontWeight: 800,
                px: 2.25,
                py: 0.85,
                borderRadius: 2,
                whiteSpace: 'nowrap',
              }}
            >
              So sánh ngay ({compareCount})
            </Button>

            <IconButton
              size="small"
              title="Thu gọn thanh so sánh"
              onClick={() => setIsBarMinimized(true)}
              sx={{ border: '1px solid #E2E8F0', borderRadius: 1.5 }}
            >
              <ExpandMoreIcon fontSize="small" />
            </IconButton>
          </Stack>
        </Stack>
      </Container>
    </Paper>
  );
};

export default CompareFloatingBar;
