import React, { useState, useEffect } from 'react';
import Box from '@mui/material/Box';
import Container from '@mui/material/Container';
import Typography from '@mui/material/Typography';
import Skeleton from '@mui/material/Skeleton';
import HistoryIcon from '@mui/icons-material/History';

import { useAuth } from '../../context/AuthContext';
import { recommendationApi } from '../../api/personalizationApi';
import ProductCard from '../common/ProductCard';
import { SectionTitle } from '../ui/SectionTitle';

export const PersonalizedSection = ({ onNavigate }) => {
  const { user } = useAuth();
  const [forYou, setForYou] = useState([]);
  const [isPersonalized, setIsPersonalized] = useState(false);
  const [recentItems, setRecentItems] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const loadPersonalization = async () => {
      setLoading(true);
      try {
        const [forYouRes, recentRes] = await Promise.all([
          recommendationApi.getForYou(8),
          recommendationApi.getRecent(4),
        ]);
        if (!active) return;
        if (forYouRes?.success && forYouRes.data) {
          setForYou(forYouRes.data.items || []);
          setIsPersonalized(Boolean(forYouRes.data.is_personalized));
        }
        if (recentRes?.success && recentRes.data) {
          setRecentItems(recentRes.data.items || []);
        }
      } catch (err) {
        console.warn('Không tải được gợi ý cá nhân hóa:', err.message);
      } finally {
        if (active) setLoading(false);
      }
    };

    loadPersonalization();
    return () => {
      active = false;
    };
  }, [user?.user_id]);

  if (!loading && forYou.length === 0 && recentItems.length === 0) {
    return null;
  }

  return (
    <>
      {/* Section 1: Gợi ý Dành riêng cho bạn */}
      {(loading || forYou.length > 0) && (
        <Box component="section" sx={{ mb: 6 }}>
          <Container maxWidth="lg">
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1, mb: 0.5 }}>
              <SectionTitle
                title={isPersonalized ? 'DÀNH RIÊNG CHO BẠN' : 'GỢI Ý NỔI BẬT CHO BẠN'}
                subtitle={
                  isPersonalized
                    ? 'Được tuyển chọn tự động theo danh mục, thương hiệu và tầm giá bạn quan tâm'
                    : 'Những sản phẩm Gaming Gear được cộng đồng đánh giá cao và lựa chọn nhiều nhất'
                }
                actionText="Khám phá thêm"
                onAction={() => onNavigate('products')}
              />
            </Box>

            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: {
                  xs: 'repeat(2, minmax(0, 1fr))',
                  sm: 'repeat(2, minmax(0, 1fr))',
                  md: 'repeat(4, minmax(0, 1fr))',
                },
                gap: { xs: 1.25, sm: 2.5 },
              }}
            >
              {loading
                ? Array.from({ length: 4 }).map((_, i) => (
                    <Skeleton key={i} variant="rounded" height={340} sx={{ borderRadius: 2.5 }} />
                  ))
                : forYou.map((prod) => (
                    <Box key={prod.product_id} sx={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
                      <ProductCard product={prod} onNavigate={onNavigate} />
                      {isPersonalized && prod.personalization_reason && (
                        <Typography
                          variant="caption"
                          sx={{
                            mt: 0.5,
                            px: 1,
                            color: '#64748B',
                            fontSize: '0.7rem',
                            fontWeight: 600,
                            display: 'flex',
                            alignItems: 'center',
                            gap: 0.5,
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          ✦ {prod.personalization_reason}
                        </Typography>
                      )}
                    </Box>
                  ))}
            </Box>
          </Container>
        </Box>
      )}

      {/* Section 2: Sản phẩm bạn vừa xem */}
      {!loading && recentItems.length > 0 && (
        <Box component="section" sx={{ mb: 6 }}>
          <Container maxWidth="lg">
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
              <HistoryIcon sx={{ color: 'primary.main', fontSize: 22 }} />
              <Typography variant="h6" sx={{ fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.02em' }}>
                SẢN PHẨM BẠN VỪA XEM
              </Typography>
            </Box>

            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: {
                  xs: 'repeat(2, minmax(0, 1fr))',
                  sm: 'repeat(2, minmax(0, 1fr))',
                  md: 'repeat(4, minmax(0, 1fr))',
                },
                gap: { xs: 1.25, sm: 2.5 },
              }}
            >
              {recentItems.map((prod) => (
                <ProductCard key={prod.product_id} product={prod} onNavigate={onNavigate} />
              ))}
            </Box>
          </Container>
        </Box>
      )}
    </>
  );
};

export default PersonalizedSection;
