import React, { useEffect, useState } from 'react';
import { Alert, Autocomplete, Box, MenuItem, TextField, Typography } from '@mui/material';
import { couponApi } from '../../api/extraApi';

export const emptyCouponConditions = () => ({ min_order_amount: '', max_discount_amount: '', per_user_limit: '', scope_type: 'all', scope_ids: [] });

export function CouponConditionsFields({ value, onChange }) {
  const [search, setSearch] = useState('');
  const [options, setOptions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const idsKey = JSON.stringify(value.scope_ids || []);
  useEffect(() => {
    let active = true;
    setOptions([]);
    setError('');
    if (value.scope_type === 'all') { setLoading(false); return; }
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const res = await couponApi.getScopeOptions(value.scope_type, search, JSON.parse(idsKey));
        if (active) setOptions(res.data || []);
      } catch (err) {
        if (active) setError(err.message || 'Không tải được danh sách. Hãy thử tìm lại.');
      } finally { if (active) setLoading(false); }
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [value.scope_type, search, idsKey]);
  const set = (field, next) => onChange({ ...value, [field]: next });
  const selected = (value.scope_ids || []).map((id) => options.find((option) => option.id === String(id)) || { id: String(id), label: `Mục #${id}` });

  return (
    <Box sx={{ mb: 2 }}>
      <Typography sx={{ fontWeight: 700, mb: 1.5 }}>Điều kiện áp dụng</Typography>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))' }, gap: 2 }}>
        <TextField label="Đơn hàng tối thiểu (₫)" size="small" type="number" value={value.min_order_amount} onChange={(e) => set('min_order_amount', e.target.value)} inputProps={{ min: 0, max: 9999999999999.99, step: '0.01' }} helperText="Tổng tiền hàng trước giảm giá. Trống = 0 ₫." />
        <TextField label="Giảm tối đa (₫)" size="small" type="number" value={value.max_discount_amount} onChange={(e) => set('max_discount_amount', e.target.value)} inputProps={{ min: 0.01, max: 9999999999999.99, step: '0.01' }} helperText="Để trống nếu không giới hạn mức giảm." />
        <TextField label="Số lượt mỗi khách" size="small" type="number" value={value.per_user_limit} onChange={(e) => set('per_user_limit', e.target.value)} inputProps={{ min: 1, max: 2147483647, step: 1 }} helperText="Theo tài khoản; đơn hủy được trả lượt. Trống = không giới hạn." />
        <TextField select label="Phạm vi áp dụng" size="small" value={value.scope_type} onChange={(e) => { setSearch(''); onChange({ ...value, scope_type: e.target.value, scope_ids: [] }); }}>
          <MenuItem value="all">Toàn bộ sản phẩm</MenuItem>
          <MenuItem value="products">Sản phẩm được chọn</MenuItem>
          <MenuItem value="categories">Danh mục được chọn</MenuItem>
        </TextField>
      </Box>
      {value.scope_type !== 'all' && (
        <Autocomplete multiple size="small" sx={{ mt: 2 }} options={options} value={selected} loading={loading}
          filterOptions={(items) => items} getOptionLabel={(option) => option.label} isOptionEqualToValue={(a, b) => a.id === b.id}
          inputValue={search} onInputChange={(_, text, reason) => { if (reason === 'input' || reason === 'clear') setSearch(text); }}
          onChange={(_, items) => set('scope_ids', items.map((item) => item.id))}
          loadingText="Đang tải..." noOptionsText="Không tìm thấy. Thử tên khác."
          renderInput={(params) => <TextField {...params} label={value.scope_type === 'products' ? 'Tìm và chọn sản phẩm' : 'Tìm và chọn danh mục'}
            helperText={value.scope_type === 'products' ? 'Áp dụng cho mọi biến thể của sản phẩm đã chọn. Chỉ giảm trên tiền hàng phù hợp.' : 'Chỉ áp dụng đúng danh mục đã chọn, không tự bao gồm danh mục con.'} />}
        />
      )}
      {error && <Alert severity="error" sx={{ mt: 1 }}>{error}</Alert>}
    </Box>
  );
}
