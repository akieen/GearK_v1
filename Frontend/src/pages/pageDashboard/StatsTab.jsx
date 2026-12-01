import React, { useState, useEffect } from 'react';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import Chip from '@mui/material/Chip';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';

import PersonOutlineIcon from '@mui/icons-material/PersonOutlined';
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined';
import Inventory2Icon from '@mui/icons-material/Inventory2';
import SearchIcon from '@mui/icons-material/Search';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';

import { searchApi } from '../../api/personalizationApi';

export default function StatsTab({ stats, formatPrice, formatDate, getOrderStatusText }) {
  const [behaviorAnalytics, setBehaviorAnalytics] = useState(null);

  useEffect(() => {
    let active = true;
    searchApi
      .getAnalytics(30)
      .then((res) => {
        if (active && res?.success && res.data) {
          setBehaviorAnalytics(res.data);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const totalRevenue = stats?.summary?.total_revenue ?? stats?.total_revenue ?? 18306000;
  const totalOrders = stats?.summary?.total_orders ?? stats?.total_orders ?? 1538;
  const totalCustomers = stats?.summary?.total_users ?? stats?.total_customers ?? 236;
  const totalProducts = stats?.total_products ?? 864;

  const metrics = [
    { label: 'Khách hàng mới (Clients)', value: totalCustomers, badge: '+18.33%', up: true, icon: <PersonOutlineIcon sx={{ fontSize: 28 }} /> },
    { label: 'Doanh thu tháng (Earnings)', value: formatPrice(totalRevenue) },
    { label: 'Tổng đơn hàng (Orders)', value: totalOrders, badge: '-5.2%', up: false, icon: <DescriptionOutlinedIcon sx={{ fontSize: 28 }} /> },
    { label: 'Sản phẩm trong kho (Catalog)', value: totalProducts, icon: <Inventory2Icon sx={{ fontSize: 28 }} /> },
  ];

  return (
    <Box>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', lg: 'repeat(4, 1fr)' }, gap: 2.5, mb: 3 }}>
        {metrics.map((m, idx) => (
          <Paper key={idx} elevation={0} sx={{ p: 2.75, borderRadius: 4, border: '1px solid #EEF2F6', position: 'relative', minHeight: 115, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
            <Stack direction="row" alignItems="baseline" spacing={1.25}>
              <Typography sx={{ fontSize: 26, fontWeight: 800, color: '#1E293B', lineHeight: 1.1 }}>{m.value}</Typography>
              {m.badge && (
                <Chip
                  label={m.badge}
                  size="small"
                  sx={{
                    height: 20,
                    fontSize: 11,
                    fontWeight: 800,
                    bgcolor: m.up ? '#E0E7FF' : '#FEE2E2',
                    color: m.up ? '#4F46E5' : '#EF4444',
                  }}
                />
              )}
            </Stack>
            <Typography sx={{ fontSize: 13, fontWeight: 600, color: '#94A3B8', mt: 0.75 }}>{m.label}</Typography>
            <Box sx={{ position: 'absolute', top: 20, right: 20, color: '#CBD5E1', opacity: 0.7 }}>{m.icon}</Box>
          </Paper>
        ))}
      </Box>

      {/* Đơn hàng gần đây */}
      <Paper elevation={0} sx={{ borderRadius: 4, border: '1px solid #EEF2F6', overflow: 'hidden', mb: 3 }}>
        <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1, px: { xs: 2, sm: 3 }, py: 2, borderBottom: '1px solid #EEF2F6' }}>
          <Typography sx={{ fontSize: 16, fontWeight: 800, color: '#1E293B' }}>Đơn hàng gần đây (Recent Orders)</Typography>
          <Typography sx={{ fontSize: 12.5, fontWeight: 700, color: 'primary.main' }}>Dữ liệu hệ thống GearK</Typography>
        </Stack>

        <TableContainer sx={{ width: '100%', overflowX: 'auto' }}>
          <Table size="small" sx={{ minWidth: 650 }}>
            <TableHead>
              <TableRow>
                <TableCell>Mã đơn</TableCell>
                <TableCell>Khách hàng</TableCell>
                <TableCell>Ngày đặt</TableCell>
                <TableCell>Tổng tiền</TableCell>
                <TableCell>Trạng thái</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {!stats?.recent_orders?.length ? (
                <TableRow>
                  <TableCell colSpan={5} align="center" sx={{ py: 4.5, color: 'text.secondary' }}>Chưa có đơn hàng nào</TableCell>
                </TableRow>
              ) : (
                stats.recent_orders.map((ord) => {
                  const statusInfo = getOrderStatusText(ord.order_status);
                  return (
                    <TableRow key={ord.order_id} hover>
                      <TableCell sx={{ fontWeight: 800, color: 'primary.main', py: 1.75 }}>{ord.order_code}</TableCell>
                      <TableCell sx={{ fontWeight: 600 }}>{ord.customer_name || ord.full_name || ord.recipient_name || 'Khách hàng'}</TableCell>
                      <TableCell sx={{ color: 'text.secondary' }}>{formatDate(ord.created_at)}</TableCell>
                      <TableCell sx={{ fontWeight: 700 }}>{formatPrice(ord.total_amount)}</TableCell>
                      <TableCell>
                        <Chip label={statusInfo.label} size="small" sx={{ bgcolor: statusInfo.bg, color: statusInfo.color, fontWeight: 700, fontSize: 12 }} />
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>

      {/* Phân tích Cá nhân hóa & Tìm kiếm (30 ngày gần nhất) */}
      {behaviorAnalytics && (
        <Box>
          <Stack direction="row" alignItems="center" justifyContent="space-between" flexWrap="wrap" gap={1} sx={{ mb: 2 }}>
            <Stack direction="row" alignItems="center" spacing={1}>
              <AutoAwesomeIcon sx={{ color: 'primary.main', fontSize: 22 }} />
              <Typography sx={{ fontSize: 17, fontWeight: 800, color: '#1E293B' }}>
                Phân Tích Hành Vi & Cá Nhân Hóa (30 ngày qua)
              </Typography>
            </Stack>
            <Stack direction="row" spacing={1} flexWrap="wrap">
              <Chip label={`${behaviorAnalytics.summary?.active_profiles || 0} hồ sơ sở thích`} size="small" sx={{ bgcolor: '#EEF2FF', color: '#4F46E5', fontWeight: 700 }} />
              <Chip label={`${behaviorAnalytics.summary?.total_behaviors || 0} lượt tương tác`} size="small" sx={{ bgcolor: '#ECFDF5', color: '#059669', fontWeight: 700 }} />
              <Chip label={`${behaviorAnalytics.summary?.total_searches || 0} lượt tìm kiếm`} size="small" sx={{ bgcolor: '#FEF2F2', color: '#DC2626', fontWeight: 700 }} />
            </Stack>
          </Stack>

          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: 'repeat(3, 1fr)' }, gap: 2.5 }}>
            {/* Top từ khóa tìm kiếm */}
            <Paper elevation={0} sx={{ p: 2.5, borderRadius: 4, border: '1px solid #EEF2F6' }}>
              <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 1.5 }}>
                <SearchIcon sx={{ fontSize: 18, color: '#0284C7' }} />
                <Typography sx={{ fontSize: 14.5, fontWeight: 800, color: '#1E293B' }}>
                  Top từ khóa được tìm nhiều nhất
                </Typography>
              </Stack>
              {!behaviorAnalytics.top_keywords?.length ? (
                <Typography sx={{ fontSize: 13, color: 'text.secondary', py: 2 }}>Chưa có dữ liệu tìm kiếm.</Typography>
              ) : (
                <Stack spacing={1}>
                  {behaviorAnalytics.top_keywords.map((item, idx) => (
                    <Stack key={idx} direction="row" justifyContent="space-between" alignItems="center" sx={{ py: 0.75, px: 1.25, bgcolor: '#F8FAFC', borderRadius: 2 }}>
                      <Typography sx={{ fontSize: 13, fontWeight: 700, color: '#1E293B' }}>{item.keyword}</Typography>
                      <Typography sx={{ fontSize: 12, color: 'text.secondary' }}>
                        <strong>{item.search_count}</strong> lượt · {item.avg_results} SP
                      </Typography>
                    </Stack>
                  ))}
                </Stack>
              )}
            </Paper>

            {/* Từ khóa 0 kết quả */}
            <Paper elevation={0} sx={{ p: 2.5, borderRadius: 4, border: '1px solid #EEF2F6' }}>
              <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 1.5 }}>
                <Typography sx={{ fontSize: 14.5, fontWeight: 800, color: '#DC2626' }}>
                  Từ khóa không có kết quả
                </Typography>
                <Chip
                  label={`${behaviorAnalytics.summary?.zero_result_rate || 0}%`}
                  size="small"
                  sx={{ height: 20, fontSize: 11, fontWeight: 800, bgcolor: '#FEE2E2', color: '#DC2626' }}
                />
              </Stack>
              {!behaviorAnalytics.zero_result_keywords?.length ? (
                <Typography sx={{ fontSize: 13, color: '#059669', py: 2 }}>
                  Tuyệt vời! Mọi từ khóa gần đây đều có sản phẩm phù hợp.
                </Typography>
              ) : (
                <Stack spacing={1}>
                  {behaviorAnalytics.zero_result_keywords.map((item, idx) => (
                    <Stack key={idx} direction="row" justifyContent="space-between" alignItems="center" sx={{ py: 0.75, px: 1.25, bgcolor: '#FEF2F2', borderRadius: 2 }}>
                      <Typography sx={{ fontSize: 13, fontWeight: 700, color: '#991B1B' }}>{item.keyword}</Typography>
                      <Typography sx={{ fontSize: 12, fontWeight: 700, color: '#DC2626' }}>{item.search_count} lượt</Typography>
                    </Stack>
                  ))}
                </Stack>
              )}
            </Paper>

            {/* Sản phẩm được xem nhiều nhất */}
            <Paper elevation={0} sx={{ p: 2.5, borderRadius: 4, border: '1px solid #EEF2F6' }}>
              <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 1.5 }}>
                <VisibilityOutlinedIcon sx={{ fontSize: 18, color: '#059669' }} />
                <Typography sx={{ fontSize: 14.5, fontWeight: 800, color: '#1E293B' }}>
                  Sản phẩm được xem nhiều nhất
                </Typography>
              </Stack>
              {!behaviorAnalytics.top_viewed_products?.length ? (
                <Typography sx={{ fontSize: 13, color: 'text.secondary', py: 2 }}>Chưa có lượt xem chi tiết nào.</Typography>
              ) : (
                <Stack spacing={1}>
                  {behaviorAnalytics.top_viewed_products.map((item) => (
                    <Stack key={item.product_id} direction="row" alignItems="center" justifyContent="space-between" spacing={1.25} sx={{ py: 0.75, px: 1.25, bgcolor: '#F8FAFC', borderRadius: 2 }}>
                      <Box sx={{ minWidth: 0, flex: 1 }}>
                        <Typography sx={{ fontSize: 12.5, fontWeight: 700, color: '#1E293B', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {item.product_name}
                        </Typography>
                        <Typography sx={{ fontSize: 11, color: 'text.secondary' }}>
                          {item.brand_name || item.category_name || 'GearK'}
                        </Typography>
                      </Box>
                      <Chip label={`${item.view_count} xem`} size="small" sx={{ height: 22, fontSize: 11, fontWeight: 700, bgcolor: '#ECFDF5', color: '#059669' }} />
                    </Stack>
                  ))}
                </Stack>
              )}
            </Paper>
          </Box>
        </Box>
      )}
    </Box>
  );
}
