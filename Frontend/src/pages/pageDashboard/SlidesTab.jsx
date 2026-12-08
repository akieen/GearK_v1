import React, { useState, useEffect, useCallback } from 'react';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import TextField from '@mui/material/TextField';
import Switch from '@mui/material/Switch';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogTitle from '@mui/material/DialogTitle';
import DialogContent from '@mui/material/DialogContent';
import DialogActions from '@mui/material/DialogActions';
import Autocomplete from '@mui/material/Autocomplete';
import Avatar from '@mui/material/Avatar';
import Alert from '@mui/material/Alert';
import CircularProgress from '@mui/material/CircularProgress';
import Tooltip from '@mui/material/Tooltip';
import FormControlLabel from '@mui/material/FormControlLabel';

import AddIcon from '@mui/icons-material/Add';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import DeleteOutlineIcon from '@mui/icons-material/Delete';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import CloudUploadIcon from '@mui/icons-material/CloudUpload';
import ViewCarouselIcon from '@mui/icons-material/ViewCarousel';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import LinkIcon from '@mui/icons-material/Link';
import RefreshIcon from '@mui/icons-material/Refresh';
import AutoFixHighIcon from '@mui/icons-material/AutoFixHigh';

import { slideApi } from '../../api/slideApi';
import { uploadApi } from '../../api/productApi';
import { useToast } from '../../context/ToastContext';

const EMPTY_FORM = {
  id: null,
  tag: '',
  title: '',
  desc: '',
  image: '',
  btnText: 'Xem chi tiết ngay',
  product_id: null,
  is_active: true,
};

export default function SlidesTab({ products = [], onNavigate }) {
  const toast = useToast();
  const [slides, setSlides] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Dialog thêm / sửa slide
  const [modalOpen, setModalOpen] = useState(false);
  const [editingIndex, setEditingIndex] = useState(null); // null = thêm mới
  const [form, setForm] = useState(EMPTY_FORM);
  const [uploadingImage, setUploadingImage] = useState(false);

  const fetchSlides = useCallback(async () => {
    setLoading(true);
    try {
      const res = await slideApi.getAdminSlides();
      if (res?.success && Array.isArray(res.data)) {
        setSlides(res.data);
      }
    } catch (err) {
      toast.error(err?.message || 'Không thể tải danh sách slide');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchSlides();
  }, [fetchSlides]);

  const persistSlides = async (nextSlides, successMsg) => {
    setSaving(true);
    try {
      const payload = nextSlides.map((s, idx) => ({
        id: s.id || `slide_${Date.now()}_${idx}`,
        tag: s.tag || '',
        title: s.title || '',
        desc: s.desc || '',
        image: s.image || '',
        btnText: s.btnText || 'Xem chi tiết ngay',
        product_id: s.product_id ? String(s.product_id) : null,
        is_active: s.is_active !== false,
        sort_order: idx,
      }));
      const res = await slideApi.updateAdminSlides(payload);
      if (res?.success && Array.isArray(res.data)) {
        setSlides(res.data);
        if (successMsg) toast.success(successMsg);
        return true;
      }
      return false;
    } catch (err) {
      toast.error(err?.message || 'Lỗi khi lưu danh sách slide');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleOpenAdd = () => {
    setEditingIndex(null);
    setForm({ ...EMPTY_FORM, id: `slide_${Date.now()}` });
    setModalOpen(true);
  };

  const handleOpenEdit = (slide, index) => {
    setEditingIndex(index);
    setForm({
      id: slide.id,
      tag: slide.tag || '',
      title: slide.title || '',
      desc: slide.desc || '',
      image: slide.image || '',
      btnText: slide.btnText || 'Xem chi tiết ngay',
      product_id: slide.product_id ? String(slide.product_id) : null,
      is_active: slide.is_active !== false,
    });
    setModalOpen(true);
  };

  const handleImageFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImage(true);
    try {
      const res = await uploadApi.uploadFile(file);
      const uploadedUrl = res?.data?.url || res?.data?.urls?.[0];
      if (uploadedUrl) {
        setForm((prev) => ({ ...prev, image: uploadedUrl }));
        toast.success('Tải ảnh slide lên thành công!');
      } else {
        toast.error('Không nhận được đường dẫn ảnh sau khi tải lên');
      }
    } catch (err) {
      toast.error(err?.message || 'Tải ảnh lên thất bại');
    } finally {
      setUploadingImage(false);
      e.target.value = '';
    }
  };

  const handleSaveModal = async (e) => {
    e.preventDefault();
    if (!form.image.trim()) {
      return toast.warning('Vui lòng tải ảnh lên hoặc nhập URL ảnh cho slide!');
    }

    const updatedList = [...slides];
    if (editingIndex === null) {
      updatedList.push({ ...form, image: form.image.trim() });
    } else {
      updatedList[editingIndex] = { ...updatedList[editingIndex], ...form, image: form.image.trim() };
    }

    const ok = await persistSlides(
      updatedList,
      editingIndex === null ? 'Đã thêm slide mới lên trang chủ!' : 'Đã cập nhật slide thành công!'
    );
    if (ok) {
      setModalOpen(false);
    }
  };

  const handleDeleteSlide = async (index) => {
    const target = slides[index];
    if (!window.confirm(`Bạn có chắc chắn muốn xóa slide "${target?.title || `#${index + 1}`}"?`)) {
      return;
    }
    const updatedList = slides.filter((_, idx) => idx !== index);
    await persistSlides(updatedList, 'Đã xóa slide thành công!');
  };

  const handleToggleActive = async (index) => {
    const updatedList = slides.map((s, idx) =>
      idx === index ? { ...s, is_active: !(s.is_active !== false) } : s
    );
    const isNowActive = updatedList[index].is_active;
    await persistSlides(
      updatedList,
      isNowActive ? 'Đã bật hiển thị slide trên trang chủ' : 'Đã ẩn slide khỏi trang chủ'
    );
  };

  const handleMove = async (index, direction) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= slides.length) return;
    const updatedList = [...slides];
    const [moved] = updatedList.splice(index, 1);
    updatedList.splice(targetIndex, 0, moved);
    await persistSlides(updatedList, 'Đã cập nhật thứ tự hiển thị slide!');
  };

  const selectedProductOption =
    products.find((p) => String(p.product_id) === String(form.product_id)) || null;

  const handleFillFromProduct = () => {
    if (!selectedProductOption) return;
    setForm((prev) => ({
      ...prev,
      title: prev.title || selectedProductOption.product_name || '',
      image: prev.image || selectedProductOption.thumbnail_url || '',
      tag: prev.tag || 'SẢN PHẨM NỔI BẬT',
    }));
    toast.info('Đã điền nhanh thông tin từ sản phẩm đã chọn');
  };

  return (
    <Box>
      {/* Header card */}
      <Paper elevation={0} sx={{ p: 2.5, mb: 2.5, borderRadius: 2.5, border: '1px solid #E2E8F0' }}>
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          justifyContent="space-between"
          alignItems={{ xs: 'flex-start', sm: 'center' }}
          spacing={1.5}
        >
          <Box>
            <Stack direction="row" alignItems="center" spacing={1}>
              <ViewCarouselIcon sx={{ fontSize: 22, color: 'primary.main' }} />
              <Typography sx={{ fontSize: 16, fontWeight: 800, color: '#1E293B' }}>
                Quản lý Slide Banner Trang Chủ ({slides.length})
              </Typography>
            </Stack>
            <Typography sx={{ fontSize: 12.5, color: '#64748B', mt: 0.5 }}>
              Chỉnh sửa ảnh slide hiển thị trên trang chủ khách hàng. Khi gắn sản phẩm cho slide, khách hàng bấm vào slide sẽ chuyển trực tiếp tới trang chi tiết sản phẩm đó.
            </Typography>
          </Box>

          <Stack direction="row" spacing={1}>
            <Button
              variant="outlined"
              size="small"
              startIcon={<RefreshIcon />}
              onClick={fetchSlides}
              disabled={loading || saving}
              sx={{ textTransform: 'none', fontWeight: 700 }}
            >
              Làm mới
            </Button>
            <Button
              variant="contained"
              size="small"
              startIcon={<AddIcon />}
              onClick={handleOpenAdd}
              disabled={saving}
              sx={{ textTransform: 'none', fontWeight: 700, px: 2 }}
            >
              Thêm slide mới
            </Button>
          </Stack>
        </Stack>
      </Paper>

      {/* Danh sách Slide */}
      {loading ? (
        <Paper elevation={0} sx={{ p: 5, textAlign: 'center', borderRadius: 2.5, border: '1px solid #E2E8F0' }}>
          <CircularProgress size={32} />
          <Typography sx={{ mt: 1.5, fontSize: 13, color: '#64748B' }}>
            Đang tải danh sách slide...
          </Typography>
        </Paper>
      ) : slides.length === 0 ? (
        <Paper elevation={0} sx={{ p: 5, textAlign: 'center', borderRadius: 2.5, border: '1px solid #E2E8F0' }}>
          <ViewCarouselIcon sx={{ fontSize: 44, color: '#CBD5E1', mb: 1 }} />
          <Typography sx={{ fontWeight: 700, fontSize: 15, color: '#475569' }}>
            Chưa có slide nào được cấu hình
          </Typography>
          <Typography sx={{ fontSize: 13, color: '#94A3B8', mb: 2 }}>
            Hãy bấm nút &quot;Thêm slide mới&quot; để tạo banner hiển thị ngoài trang chủ.
          </Typography>
          <Button variant="contained" startIcon={<AddIcon />} onClick={handleOpenAdd} sx={{ textTransform: 'none', fontWeight: 700 }}>
            Thêm slide đầu tiên
          </Button>
        </Paper>
      ) : (
        <Stack spacing={2}>
          {slides.map((slide, idx) => {
            const isActive = slide.is_active !== false;
            return (
              <Paper
                key={slide.id || idx}
                elevation={0}
                sx={{
                  p: 2,
                  borderRadius: 2.5,
                  border: '1px solid',
                  borderColor: isActive ? '#E2E8F0' : '#F1F5F9',
                  bgcolor: isActive ? '#FFFFFF' : '#F8FAFC',
                  opacity: isActive ? 1 : 0.78,
                  transition: 'all 0.2s',
                }}
              >
                <Stack
                  direction={{ xs: 'column', md: 'row' }}
                  spacing={2}
                  alignItems={{ xs: 'stretch', md: 'center' }}
                >
                  {/* Ảnh preview */}
                  <Box
                    sx={{
                      width: { xs: '100%', md: 240 },
                      height: { xs: 150, md: 130 },
                      borderRadius: 2,
                      overflow: 'hidden',
                      flexShrink: 0,
                      position: 'relative',
                      border: '1px solid #E2E8F0',
                      bgcolor: '#0F172A',
                      backgroundImage: `url(${slide.image})`,
                      backgroundSize: 'cover',
                      backgroundPosition: 'center',
                    }}
                  >
                    <Chip
                      label={`#${idx + 1}`}
                      size="small"
                      sx={{
                        position: 'absolute',
                        top: 8,
                        left: 8,
                        height: 22,
                        fontWeight: 800,
                        fontSize: 11,
                        bgcolor: 'rgba(15, 23, 42, 0.8)',
                        color: '#FFFFFF',
                      }}
                    />
                    <Chip
                      label={isActive ? 'Đang hiện' : 'Đang ẩn'}
                      size="small"
                      sx={{
                        position: 'absolute',
                        top: 8,
                        right: 8,
                        height: 22,
                        fontWeight: 700,
                        fontSize: 11,
                        bgcolor: isActive ? '#DCFCE7' : '#E2E8F0',
                        color: isActive ? '#15803D' : '#475569',
                      }}
                    />
                  </Box>

                  {/* Nội dung slide */}
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    {slide.tag && (
                      <Chip
                        label={slide.tag}
                        size="small"
                        sx={{
                          height: 20,
                          fontSize: 10.5,
                          fontWeight: 800,
                          bgcolor: '#FEE2E2',
                          color: '#DC2626',
                          mb: 0.75,
                        }}
                      />
                    )}
                    <Typography sx={{ fontWeight: 800, fontSize: 15, color: '#1E293B' }} noWrap>
                      {slide.title || '(Slide chỉ hiển thị ảnh, không tiêu đề)'}
                    </Typography>
                    {slide.desc && (
                      <Typography
                        sx={{
                          fontSize: 12.5,
                          color: '#64748B',
                          mt: 0.35,
                          display: '-webkit-box',
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden',
                        }}
                      >
                        {slide.desc}
                      </Typography>
                    )}

                    {/* Sản phẩm liên kết */}
                    <Stack direction="row" alignItems="center" spacing={1} sx={{ mt: 1.25, flexWrap: 'wrap', gap: 0.75 }}>
                      {slide.product ? (
                        <>
                          <Chip
                            avatar={
                              <Avatar
                                src={slide.product.thumbnail_url || ''}
                                alt={slide.product.product_name}
                                sx={{ width: 20, height: 20 }}
                              />
                            }
                            label={`Sản phẩm: ${slide.product.product_name}`}
                            size="small"
                            sx={{
                              bgcolor: '#EFF6FF',
                              color: '#1D4ED8',
                              fontWeight: 700,
                              fontSize: 11.5,
                              maxWidth: '100%',
                            }}
                          />
                          {slide.product.slug && onNavigate && (
                            <Button
                              size="small"
                              variant="text"
                              endIcon={<OpenInNewIcon sx={{ fontSize: 14 }} />}
                              onClick={() => onNavigate(`product/${slide.product.slug}`)}
                              sx={{ fontSize: 11.5, fontWeight: 700, textTransform: 'none', py: 0, minHeight: 24 }}
                            >
                              Xem trang SP
                            </Button>
                          )}
                        </>
                      ) : (
                        <Chip
                          icon={<LinkIcon sx={{ fontSize: 14 }} />}
                          label="Chưa gắn sản phẩm (chỉ hiển thị banner)"
                          size="small"
                          sx={{ bgcolor: '#F1F5F9', color: '#64748B', fontSize: 11.5, fontWeight: 600 }}
                        />
                      )}
                    </Stack>
                  </Box>

                  {/* Công cụ thao tác */}
                  <Stack
                    direction={{ xs: 'row', md: 'column' }}
                    alignItems="center"
                    justifyContent="space-between"
                    spacing={0.5}
                    sx={{ flexShrink: 0 }}
                  >
                    <Stack direction="row" alignItems="center" spacing={0.5}>
                      <Tooltip title="Đưa lên trước">
                        <span>
                          <IconButton
                            size="small"
                            disabled={idx === 0 || saving}
                            onClick={() => handleMove(idx, -1)}
                          >
                            <ArrowUpwardIcon fontSize="small" />
                          </IconButton>
                        </span>
                      </Tooltip>
                      <Tooltip title="Đưa xuống sau">
                        <span>
                          <IconButton
                            size="small"
                            disabled={idx === slides.length - 1 || saving}
                            onClick={() => handleMove(idx, 1)}
                          >
                            <ArrowDownwardIcon fontSize="small" />
                          </IconButton>
                        </span>
                      </Tooltip>
                      <Tooltip title={isActive ? 'Ẩn slide' : 'Hiện slide'}>
                        <Switch
                          size="small"
                          checked={isActive}
                          disabled={saving}
                          onChange={() => handleToggleActive(idx)}
                          color="success"
                        />
                      </Tooltip>
                    </Stack>

                    <Stack direction="row" spacing={0.75}>
                      <Button
                        size="small"
                        variant="outlined"
                        startIcon={<EditOutlinedIcon fontSize="small" />}
                        onClick={() => handleOpenEdit(slide, idx)}
                        disabled={saving}
                        sx={{ textTransform: 'none', fontWeight: 700, fontSize: 12 }}
                      >
                        Sửa
                      </Button>
                      <IconButton
                        size="small"
                        color="error"
                        onClick={() => handleDeleteSlide(idx)}
                        disabled={saving}
                        title="Xóa slide"
                      >
                        <DeleteOutlineIcon fontSize="small" />
                      </IconButton>
                    </Stack>
                  </Stack>
                </Stack>
              </Paper>
            );
          })}
        </Stack>
      )}

      {/* Dialog Thêm / Sửa Slide */}
      <Dialog
        open={modalOpen}
        onClose={() => !saving && setModalOpen(false)}
        maxWidth="md"
        fullWidth
      >
        <DialogTitle sx={{ fontWeight: 800, display: 'flex', alignItems: 'center', gap: 1 }}>
          <ViewCarouselIcon color="primary" />
          {editingIndex === null ? 'Thêm Slide Banner Mới' : `Chỉnh Sửa Slide #${editingIndex + 1}`}
        </DialogTitle>

        <Box component="form" onSubmit={handleSaveModal}>
          <DialogContent dividers>
            <Stack spacing={2.25}>
              {/* Live Preview như ngoài trang chủ */}
              <Box>
                <Typography sx={{ fontSize: 12.5, fontWeight: 700, color: '#475569', mb: 0.75 }}>
                  Xem trước hiển thị ngoài trang chủ:
                </Typography>
                <Box
                  sx={{
                    position: 'relative',
                    borderRadius: 2.5,
                    overflow: 'hidden',
                    height: { xs: 170, sm: 220 },
                    border: '1px solid #CBD5E1',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'flex-end',
                    p: 2.5,
                    bgcolor: '#0F172A',
                    backgroundImage: form.image
                      ? (form.tag || form.title || form.desc || form.product_id)
                        ? `linear-gradient(180deg, rgba(15, 23, 42, 0.12) 0%, rgba(15, 23, 42, 0.86) 100%), url(${form.image})`
                        : `url(${form.image})`
                      : 'none',
                    backgroundSize: 'cover',
                    backgroundPosition: 'center',
                  }}
                >
                  {!form.image && (
                    <Typography sx={{ color: '#94A3B8', textAlign: 'center', m: 'auto', fontSize: 13 }}>
                      Chưa có ảnh slide — hãy tải ảnh lên hoặc dán URL ảnh bên dưới
                    </Typography>
                  )}
                  {form.image && (form.tag || form.title || form.desc || form.product_id) && (
                    <Box sx={{ maxWidth: 480 }}>
                      {form.tag && (
                        <Chip
                          label={form.tag}
                          size="small"
                          sx={{ bgcolor: '#E30019', color: '#FFF', fontWeight: 800, fontSize: 10.5, height: 20, mb: 0.75 }}
                        />
                      )}
                      {form.title && (
                        <Typography sx={{ color: '#FFF', fontWeight: 900, fontSize: 18, lineHeight: 1.25 }}>
                          {form.title}
                        </Typography>
                      )}
                      {form.desc && (
                        <Typography sx={{ color: '#E2E8F0', fontSize: 12, mt: 0.5 }} noWrap>
                          {form.desc}
                        </Typography>
                      )}
                      {form.product_id && (
                        <Button
                          size="small"
                          variant="contained"
                          sx={{ mt: 1.25, pointerEvents: 'none', fontWeight: 700, textTransform: 'none', fontSize: 12 }}
                        >
                          {form.btnText || 'Xem chi tiết ngay'}
                        </Button>
                      )}
                    </Box>
                  )}
                </Box>
              </Box>

              {/* Upload ảnh hoặc nhập URL */}
              <Box>
                <Typography sx={{ fontSize: 13, fontWeight: 700, mb: 0.75 }}>
                  Ảnh Slide Banner *
                </Typography>
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.25} alignItems={{ xs: 'stretch', sm: 'center' }}>
                  <Button
                    component="label"
                    variant="contained"
                    color="secondary"
                    startIcon={uploadingImage ? <CircularProgress size={16} color="inherit" /> : <CloudUploadIcon />}
                    disabled={uploadingImage || saving}
                    sx={{ textTransform: 'none', fontWeight: 700, whiteSpace: 'nowrap', height: 40 }}
                  >
                    {uploadingImage ? 'Đang tải lên...' : 'Tải ảnh từ máy'}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      hidden
                      onChange={handleImageFileUpload}
                    />
                  </Button>

                  <TextField
                    fullWidth
                    size="small"
                    required
                    placeholder="Hoặc dán trực tiếp URL ảnh (https://...)"
                    value={form.image}
                    onChange={(e) => setForm((prev) => ({ ...prev, image: e.target.value }))}
                  />
                </Stack>
              </Box>

              {/* Chọn sản phẩm liên kết */}
              <Box>
                <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 0.75 }}>
                  <Typography sx={{ fontSize: 13, fontWeight: 700 }}>
                    Liên kết sản phẩm (Tùy chọn)
                  </Typography>
                  {selectedProductOption && (
                    <Button
                      size="small"
                      startIcon={<AutoFixHighIcon sx={{ fontSize: 14 }} />}
                      onClick={handleFillFromProduct}
                      sx={{ fontSize: 11.5, textTransform: 'none', fontWeight: 700, py: 0 }}
                    >
                      Điền nhanh tên & ảnh từ SP
                    </Button>
                  )}
                </Stack>

                <Autocomplete
                  size="small"
                  options={products}
                  value={selectedProductOption}
                  onChange={(e, newVal) => {
                    setForm((prev) => ({
                      ...prev,
                      product_id: newVal ? String(newVal.product_id) : null,
                    }));
                  }}
                  getOptionLabel={(opt) => opt.product_name || ''}
                  isOptionEqualToValue={(opt, val) => String(opt.product_id) === String(val.product_id)}
                  renderOption={(props, opt) => {
                    const { key, ...rest } = props;
                    return (
                      <Box component="li" key={key} {...rest} sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
                        <Avatar
                          src={opt.thumbnail_url || ''}
                          variant="rounded"
                          sx={{ width: 32, height: 32, bgcolor: '#F1F5F9' }}
                        />
                        <Box sx={{ minWidth: 0 }}>
                          <Typography sx={{ fontSize: 13, fontWeight: 700 }} noWrap>
                            {opt.product_name}
                          </Typography>
                          <Typography sx={{ fontSize: 11, color: '#64748B' }}>
                            ID: #{opt.product_id} • {opt.status === 'active' ? 'Đang bán' : opt.status}
                          </Typography>
                        </Box>
                      </Box>
                    );
                  }}
                  renderInput={(params) => (
                    <TextField
                      {...params}
                      placeholder="Tìm và chọn sản phẩm... (Để trống nếu chỉ hiển thị ảnh)"
                    />
                  )}
                />
                <Alert severity="info" sx={{ mt: 1, py: 0.25, fontSize: 12 }}>
                  Khi chọn sản phẩm, khách hàng bấm vào ảnh slide hoặc nút trên slide sẽ tự động chuyển đến trang chi tiết sản phẩm đó.
                </Alert>
              </Box>

              {/* Tag & Button text */}
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
                <TextField
                  fullWidth
                  size="small"
                  label="Nhãn nổi bật (Tag - tùy chọn)"
                  placeholder="VD: SIÊU PHẨM ESPORTS 2026"
                  value={form.tag}
                  onChange={(e) => setForm((prev) => ({ ...prev, tag: e.target.value }))}
                />
                <TextField
                  fullWidth
                  size="small"
                  label="Chữ trên nút bấm (khi có SP)"
                  placeholder="VD: Xem chi tiết ngay"
                  value={form.btnText}
                  onChange={(e) => setForm((prev) => ({ ...prev, btnText: e.target.value }))}
                />
              </Stack>

              {/* Tiêu đề */}
              <TextField
                fullWidth
                size="small"
                label="Tiêu đề Slide (tùy chọn - để trống nếu muốn ảnh sạch không chữ)"
                placeholder="VD: Chuột Siêu Nhẹ Razer Viper V3 Pro"
                value={form.title}
                onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
              />

              {/* Mô tả */}
              <TextField
                fullWidth
                size="small"
                multiline
                rows={2}
                label="Mô tả ngắn (tùy chọn)"
                placeholder="Mô tả ngắn gọn điểm nổi bật của sản phẩm hoặc chương trình..."
                value={form.desc}
                onChange={(e) => setForm((prev) => ({ ...prev, desc: e.target.value }))}
              />

              {/* Bật/tắt */}
              <FormControlLabel
                control={
                  <Switch
                    checked={form.is_active}
                    onChange={(e) => setForm((prev) => ({ ...prev, is_active: e.target.checked }))}
                    color="success"
                  />
                }
                label={
                  <Typography sx={{ fontSize: 13, fontWeight: 700 }}>
                    Hiển thị slide này trên trang chủ khách hàng
                  </Typography>
                }
              />
            </Stack>
          </DialogContent>

          <DialogActions sx={{ p: 2 }}>
            <Button disabled={saving} onClick={() => setModalOpen(false)} sx={{ textTransform: 'none' }}>
              Hủy
            </Button>
            <Button
              type="submit"
              variant="contained"
              disabled={saving || uploadingImage}
              sx={{ textTransform: 'none', fontWeight: 700, px: 3 }}
            >
              {saving ? 'Đang lưu...' : editingIndex === null ? 'Thêm slide' : 'Lưu thay đổi'}
            </Button>
          </DialogActions>
        </Box>
      </Dialog>
    </Box>
  );
}
