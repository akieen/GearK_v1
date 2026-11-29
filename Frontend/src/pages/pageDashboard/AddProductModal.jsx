import React, { useState, useEffect } from 'react';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import TextField from '@mui/material/TextField';
import Select from '@mui/material/Select';
import MenuItem from '@mui/material/MenuItem';
import Dialog from '@mui/material/Dialog';
import DialogTitle from '@mui/material/DialogTitle';
import DialogContent from '@mui/material/DialogContent';
import DialogActions from '@mui/material/DialogActions';
import Chip from '@mui/material/Chip';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';

import AddIcon from '@mui/icons-material/Add';
import CloseIcon from '@mui/icons-material/Close';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import Inventory2OutlinedIcon from '@mui/icons-material/Inventory2Outlined';

import ImageUploadField from '../../components/common/ImageUploadField';
import { generateSku } from '../../utils/formatters';

export default function AddProductModal({
  showAddProductModal,
  setShowAddProductModal,
  handleCreateProduct,
  submittingProduct,
  newProdName,
  setNewProdName,
  newProdCatId,
  setNewProdCatId,
  categories,
  newProdBrandId,
  setNewProdBrandId,
  brands,
  newProdDesc,
  setNewProdDesc,
  newProdThumb,
  setNewProdThumb,
  newProdImages = [],
  setNewProdImages = () => {},
  newVariantName,
  setNewVariantName,
  newVariantSku,
  setNewVariantSku,
  newVariantPrice,
  setNewVariantPrice,
  newVariantSalePrice,
  setNewVariantSalePrice,
  newVariantWarranty = '24',
  setNewVariantWarranty = () => {},
  newVariantStock = '0',
  setNewVariantStock = () => {},
  newVariantImages = [],
  setNewVariantImages = () => {},
  Icons,
}) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const [skuTouched, setSkuTouched] = useState(false);

  useEffect(() => {
    if (!skuTouched && (newProdName || newVariantName)) {
      setNewVariantSku(generateSku(newProdName, newVariantName));
    }
  }, [newProdName, newVariantName, skuTouched, setNewVariantSku]);

  const handleRegenerateSku = () => {
    setSkuTouched(false);
    setNewVariantSku(generateSku(newProdName, newVariantName));
  };

  return (
    <Dialog open={showAddProductModal} onClose={() => setShowAddProductModal(false)} fullScreen={isMobile} maxWidth="md" fullWidth>
      <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', py: 2 }}>
        <Stack direction="row" alignItems="center" spacing={1.25}>
          <Box sx={{ width: 34, height: 34, borderRadius: 2, bgcolor: '#FEF2F2', color: '#E30019', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <AddIcon />
          </Box>
          <Box>
            <Typography sx={{ fontSize: 16, fontWeight: 800 }}>Thêm sản phẩm mới vào hệ thống</Typography>
            <Typography sx={{ fontSize: 12, color: 'text.secondary' }}>
              Sản phẩm sẽ được tạo mặc định ở trạng thái Bản nháp (draft) và tồn kho = 0
            </Typography>
          </Box>
        </Stack>
        <IconButton size="small" onClick={() => setShowAddProductModal(false)}><CloseIcon /></IconButton>
      </DialogTitle>

      <Box component="form" onSubmit={handleCreateProduct}>
        <DialogContent dividers sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {/* Thông báo trạng thái khởi tạo */}
          <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: '#EFF6FF', border: '1px solid #BFDBFE' }}>
            <Stack direction="row" alignItems="center" justifyContent="space-between">
              <Stack direction="row" alignItems="center" spacing={1}>
                <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: '#2563EB' }} />
                <Typography sx={{ fontSize: 13, fontWeight: 700, color: '#1E40AF' }}>
                  Trạng thái khởi tạo: Bản nháp (draft)
                </Typography>
              </Stack>
              <Chip
                label="Bản nháp (draft)"
                size="small"
                sx={{ bgcolor: '#DBEAFE', color: '#1D4ED8', fontWeight: 700, fontSize: 11, height: 22 }}
              />
            </Stack>
            <Typography sx={{ fontSize: 12, color: '#3B82F6', mt: 0.5 }}>
              Sản phẩm mới thêm sẽ ở trạng thái Bản nháp để bạn kiểm tra thông tin và tạo phiếu nhập kho trước khi mở bán công khai.
            </Typography>
          </Box>

          <Box>
            <Typography sx={{ fontSize: 13, fontWeight: 700, mb: 0.75 }}>Tên sản phẩm *</Typography>
            <TextField
              fullWidth size="small" required
              placeholder="VD: Chuột Razer DeathAdder V3 Pro Wireless"
              value={newProdName} onChange={(e) => setNewProdName(e.target.value)}
            />
          </Box>

          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1.5 }}>
            <Box>
              <Typography sx={{ fontSize: 13, fontWeight: 700, mb: 0.75 }}>Danh mục *</Typography>
              <Select fullWidth size="small" required displayEmpty value={newProdCatId} onChange={(e) => setNewProdCatId(e.target.value)}>
                <MenuItem value="">-- Chọn danh mục --</MenuItem>
                {categories.map((c) => <MenuItem key={c.category_id} value={c.category_id}>{c.category_name}</MenuItem>)}
              </Select>
            </Box>
            <Box>
              <Typography sx={{ fontSize: 13, fontWeight: 700, mb: 0.75 }}>Thương hiệu *</Typography>
              <Select fullWidth size="small" required displayEmpty value={newProdBrandId} onChange={(e) => setNewProdBrandId(e.target.value)}>
                <MenuItem value="">-- Chọn thương hiệu --</MenuItem>
                {brands.map((b) => <MenuItem key={b.brand_id} value={b.brand_id}>{b.brand_name}</MenuItem>)}
              </Select>
            </Box>
          </Box>

          <Box>
            <Typography sx={{ fontSize: 13, fontWeight: 700, mb: 0.75 }}>Mô tả sản phẩm</Typography>
            <TextField
              fullWidth size="small" multiline rows={3}
              placeholder="Tính năng nổi bật, switch, cảm biến, tần số..."
              value={newProdDesc} onChange={(e) => setNewProdDesc(e.target.value)}
            />
          </Box>

          <ImageUploadField
            label="Ảnh đại diện chính (Thumbnail - Cloudinary Upload)"
            value={newProdThumb}
            onChange={setNewProdThumb}
            multiple={false}
            hint="Chọn tệp ảnh từ máy tính (Lưu trữ đám mây Cloudinary: JPG, JPEG, PNG, WEBP)"
          />

          <ImageUploadField
            label="Danh sách ảnh bổ sung sản phẩm (Gallery Images)"
            value={newProdImages}
            onChange={setNewProdImages}
            multiple={true}
            hint="Tải lên nhiều góc chụp của sản phẩm lên Cloudinary"
          />

          <Box sx={{ p: 2, borderRadius: 2, bgcolor: '#FAFAFA', border: '1px solid #E5E7EB' }}>
            <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 1.5 }}>
              {Icons?.Layers && <Icons.Layers size={18} style={{ color: '#E30019' }} />}
              <Typography sx={{ fontSize: 14, fontWeight: 800 }}>
                Cấu hình phiên bản mặc định & Danh sách ảnh biến thể
              </Typography>
            </Stack>

            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1.5 }}>
              <Box>
                <Typography sx={{ fontSize: 13, fontWeight: 700, mb: 0.5 }}>Tên phiên bản</Typography>
                <TextField fullWidth size="small" placeholder="VD: Màu Đen Nhám / Red Switch" value={newVariantName} onChange={(e) => setNewVariantName(e.target.value)} />
              </Box>

              <Box>
                <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 0.5 }}>
                  <Typography sx={{ fontSize: 13, fontWeight: 700 }}>
                    Mã SKU <Box component="span" sx={{ fontSize: '0.72rem', color: 'success.main' }}>(Tự sinh)</Box>
                  </Typography>
                  <Button size="small" onClick={handleRegenerateSku} startIcon={<AutoAwesomeIcon sx={{ fontSize: 14 }} />} sx={{ py: 0, px: 0.5, fontSize: 12, color: '#6366F1' }}>
                    Tự sinh mã
                  </Button>
                </Stack>
                <TextField
                  fullWidth size="small" placeholder="VD: RZ-VIPER-TRANG-8K2A" value={newVariantSku}
                  onChange={(e) => {
                    setSkuTouched(true);
                    setNewVariantSku(e.target.value.toUpperCase());
                  }}
                  sx={{ '& input': { fontFamily: 'monospace', fontWeight: 600 } }}
                />
              </Box>

              <Box>
                <Typography sx={{ fontSize: 13, fontWeight: 700, mb: 0.5 }}>Giá gốc (₫) *</Typography>
                <TextField fullWidth size="small" type="number" required placeholder="VD: 3990000" value={newVariantPrice} onChange={(e) => setNewVariantPrice(e.target.value)} />
              </Box>

              <Box>
                <Typography sx={{ fontSize: 13, fontWeight: 700, mb: 0.5 }}>Giá khuyến mãi (₫)</Typography>
                <TextField fullWidth size="small" type="number" placeholder="VD: 3590000" value={newVariantSalePrice} onChange={(e) => setNewVariantSalePrice(e.target.value)} />
              </Box>

              <Box sx={{ gridColumn: { xs: 'span 1', sm: 'span 2' } }}>
                <Typography sx={{ fontSize: 13, fontWeight: 700, mb: 0.5 }}>Thời hạn bảo hành chính hãng (tháng) *</Typography>
                <TextField
                  fullWidth
                  size="small"
                  type="number"
                  required
                  placeholder="VD: 24"
                  value={newVariantWarranty}
                  onChange={(e) => setNewVariantWarranty(e.target.value)}
                  helperText="Thời hạn bảo hành điện tử theo serial được cam kết với khách hàng."
                />
              </Box>

              <Box sx={{ gridColumn: { xs: 'span 1', sm: 'span 2' } }}>
                <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 0.5 }}>
                  <Inventory2OutlinedIcon sx={{ fontSize: 16, color: '#64748B' }} />
                  <Typography sx={{ fontSize: 13, fontWeight: 700 }}>
                    Số lượng tồn kho ban đầu (Khởi tạo = 0)
                  </Typography>
                </Stack>
                <TextField
                  fullWidth
                  size="small"
                  type="number"
                  value={0}
                  disabled
                  helperText="Tồn kho khởi tạo mặc định là 0. Để tăng tồn kho, vui lòng tạo Phiếu Nhập Kho tại Quản lý tồn kho."
                  sx={{
                    bgcolor: '#F1F5F9',
                    '& input': { fontWeight: 700, color: '#334155' },
                    '& .MuiFormHelperText-root': { color: '#64748B', fontSize: 11.5, mt: 0.5 }
                  }}
                />
              </Box>
            </Box>

            <Box sx={{ mt: 1.5 }}>
              <ImageUploadField
                label="Danh sách ảnh cho biến thể này (Variant Images)"
                value={newVariantImages}
                onChange={setNewVariantImages}
                multiple={true}
                hint="Tải lên danh sách ảnh riêng của màu sắc/phiên bản này lên Cloudinary"
              />
            </Box>
          </Box>
        </DialogContent>

        <DialogActions sx={{ p: 2 }}>
          <Button variant="outlined" color="inherit" onClick={() => setShowAddProductModal(false)}>Hủy</Button>
          <Button type="submit" variant="contained" disabled={submittingProduct}>
            {submittingProduct ? 'Đang lưu sản phẩm...' : 'Lưu sản phẩm (Bản nháp)'}
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
}
