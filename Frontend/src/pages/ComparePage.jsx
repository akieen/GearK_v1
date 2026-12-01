import React, { useState, useEffect, useMemo } from 'react';
import Box from '@mui/material/Box';
import Container from '@mui/material/Container';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import Chip from '@mui/material/Chip';
import Switch from '@mui/material/Switch';
import FormControlLabel from '@mui/material/FormControlLabel';
import Select from '@mui/material/Select';
import MenuItem from '@mui/material/MenuItem';
import Rating from '@mui/material/Rating';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Dialog from '@mui/material/Dialog';
import DialogTitle from '@mui/material/DialogTitle';
import DialogContent from '@mui/material/DialogContent';
import TextField from '@mui/material/TextField';
import Breadcrumbs from '@mui/material/Breadcrumbs';
import Link from '@mui/material/Link';

import CompareArrowsIcon from '@mui/icons-material/CompareArrows';
import ShareIcon from '@mui/icons-material/Share';
import ShoppingCartIcon from '@mui/icons-material/ShoppingCart';
import CloseIcon from '@mui/icons-material/Close';
import AddIcon from '@mui/icons-material/Add';
import SearchIcon from '@mui/icons-material/Search';
import NavigateNextIcon from '@mui/icons-material/NavigateNext';

import { useCompare } from '../context/CompareContext';
import { useCart } from '../context/CartContext';
import { useToast } from '../context/ToastContext';
import { productApi } from '../api/productApi';
import { searchApi } from '../api/personalizationApi';
import { formatPrice } from '../utils/formatters';
import { updatePageSeo, shareOrCopyLink } from '../utils/seo';
import { LoadingSpinner } from '../components/ui/LoadingSpinner';
import { EmptyState } from '../components/ui/EmptyState';

export const ComparePage = ({ initialIds = '', onNavigate }) => {
  const {
    compareItems,
    maxCompareItems,
    toggleCompare,
    removeFromCompare,
    clearCompare,
    setCompareFromProducts,
  } = useCompare();
  const { addToCart } = useCart();
  const toast = useToast();

  const [detailedProducts, setDetailedProducts] = useState([]);
  const [selectedVariantMap, setSelectedVariantMap] = useState({});
  const [onlyDifferences, setOnlyDifferences] = useState(false);
  const [loading, setLoading] = useState(true);

  // Quick Add Product Modal
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerQuery, setPickerQuery] = useState('');
  const [pickerResults, setPickerResults] = useState([]);
  const [pickerLoading, setPickerLoading] = useState(false);

  const effectiveIds = useMemo(() => {
    const urlIds = String(initialIds || '')
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => n > 0);
    if (urlIds.length > 0 && compareItems.length === 0) {
      return urlIds.slice(0, maxCompareItems);
    }
    return compareItems.map((i) => Number(i.product_id));
  }, [initialIds, compareItems, maxCompareItems]);

  useEffect(() => {
    let active = true;
    const loadComparison = async () => {
      if (effectiveIds.length === 0) {
        setDetailedProducts([]);
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const res = await productApi.compareProducts(effectiveIds);
        if (!active) return;
        if (res?.success && res.data) {
          const items = res.data.items || [];
          setDetailedProducts(items);
          if (compareItems.length === 0 && items.length > 0) {
            setCompareFromProducts(items);
          }
          setSelectedVariantMap((prev) => {
            const next = { ...prev };
            items.forEach((p) => {
              if (!next[p.product_id] && p.variants?.length > 0) {
                next[p.product_id] = p.variants[0].variant_id;
              }
            });
            return next;
          });
        }
      } catch (err) {
        toast.error(err.message || 'Không thể tải dữ liệu so sánh');
      } finally {
        if (active) setLoading(false);
      }
    };

    loadComparison();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveIds.join(',')]);

  // Dynamic SEO update
  useEffect(() => {
    const names = detailedProducts.map((p) => p.product_name).join(' vs ');
    updatePageSeo({
      title: names
        ? `So sánh: ${names} | GearK`
        : 'So Sánh Thông Số Gaming Gear | GearK',
      description:
        'Đối chiếu chi tiết thông số kỹ thuật, cảm biến, switch, trọng lượng, giá bán và chế độ bảo hành giữa các thiết bị Gaming Gear tại GearK.',
      image: detailedProducts[0]?.thumbnail_url || '',
    });
  }, [detailedProducts]);

  // Search products inside picker dialog
  useEffect(() => {
    if (!pickerOpen) return;
    let active = true;
    setPickerLoading(true);
    const preferredCatSlug = detailedProducts[0]?.category_slug || '';
    const timer = setTimeout(async () => {
      try {
        const res = await searchApi.search({
          q: pickerQuery.trim(),
          category_slug: !pickerQuery.trim() && preferredCatSlug ? preferredCatSlug : undefined,
          limit: 12,
        });
        if (active && res?.success && res.data) {
          setPickerResults(res.data.items || []);
        }
      } catch {
        // ignore
      } finally {
        if (active) setPickerLoading(false);
      }
    }, 220);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [pickerOpen, pickerQuery, detailedProducts]);

  const activeVariantFor = (prod) => {
    const chosenId = selectedVariantMap[prod.product_id];
    return prod.variants?.find((v) => v.variant_id === chosenId) || prod.variants?.[0] || null;
  };

  // Build unified specification rows
  const allSpecKeys = useMemo(() => {
    const set = new Set();
    detailedProducts.forEach((p) => {
      const v = activeVariantFor(p);
      if (v?.specifications && typeof v.specifications === 'object') {
        Object.keys(v.specifications).forEach((k) => set.add(k));
      }
    });
    return Array.from(set);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detailedProducts, selectedVariantMap]);

  const baseRows = useMemo(() => {
    if (detailedProducts.length === 0) return [];
    const rows = [
      {
        label: 'Thương hiệu',
        getValue: (p) => p.brand_name || '—',
      },
      {
        label: 'Danh mục',
        getValue: (p) => p.category_name || '—',
      },
      {
        label: 'Giá bán phiên bản',
        getValue: (p) => {
          const v = activeVariantFor(p);
          const price = v ? (v.sale_price !== null ? v.sale_price : v.price) : p.min_sale_price;
          return formatPrice(price);
        },
        highlightPrice: true,
      },
      {
        label: 'Mã SKU',
        getValue: (p) => activeVariantFor(p)?.sku || '—',
      },
      {
        label: 'Đánh giá người mua',
        getValue: (p) =>
          p.review_count > 0 ? `${p.avg_rating}/5 (${p.review_count} đánh giá)` : 'Chưa có đánh giá',
        renderCustom: (p) =>
          p.review_count > 0 ? (
            <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center' }}>
              <Rating value={Number(p.avg_rating)} precision={0.5} size="small" readOnly />
              <Typography variant="caption" sx={{ fontWeight: 700 }}>
                ({p.review_count})
              </Typography>
            </Stack>
          ) : (
            <Typography variant="caption" sx={{ color: 'text.disabled', fontStyle: 'italic' }}>
              Chưa có đánh giá
            </Typography>
          ),
      },
      {
        label: 'Tình trạng kho',
        getValue: (p) => {
          const stock = activeVariantFor(p)?.stock ?? p.total_stock ?? 0;
          return stock > 0 ? `Còn hàng (${stock})` : 'Hết hàng';
        },
        renderCustom: (p) => {
          const stock = activeVariantFor(p)?.stock ?? p.total_stock ?? 0;
          return (
            <Chip
              size="small"
              label={stock > 0 ? `Còn hàng (${stock})` : 'Hết hàng'}
              sx={{
                fontWeight: 700,
                fontSize: '0.72rem',
                bgcolor: stock > 0 ? '#DCFCE7' : '#FEE2E2',
                color: stock > 0 ? '#166534' : '#991B1B',
              }}
            />
          );
        },
      },
      {
        label: 'Thời hạn bảo hành',
        getValue: (p) => {
          const months = activeVariantFor(p)?.warranty_months ?? p.max_warranty_months ?? 0;
          return months > 0 ? `${months} tháng chính hãng` : 'Theo tiêu chuẩn hãng';
        },
      },
    ];

    allSpecKeys.forEach((specKey) => {
      rows.push({
        label: specKey,
        getValue: (p) => {
          const v = activeVariantFor(p);
          return v?.specifications?.[specKey] || '—';
        },
      });
    });

    return rows.map((row) => {
      const vals = detailedProducts.map((p) => String(row.getValue(p)).trim().toLowerCase());
      const uniqueVals = new Set(vals);
      const isDifferent = detailedProducts.length > 1 && uniqueVals.size > 1;
      return { ...row, isDifferent };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detailedProducts, selectedVariantMap, allSpecKeys]);

  const displayedRows = onlyDifferences
    ? baseRows.filter((r) => r.isDifferent)
    : baseRows;

  const handleShareComparison = () => {
    const ids = detailedProducts.map((p) => p.product_id).join(',');
    const url = `${window.location.origin}/compare?ids=${ids}`;
    shareOrCopyLink({
      title: 'Bảng so sánh Gaming Gear tại GearK',
      text: detailedProducts.map((p) => p.product_name).join(' vs '),
      url,
      toast,
    });
  };

  return (
    <Box sx={{ py: 3, pb: 8 }}>
      <Container maxWidth="lg">
        <Breadcrumbs separator={<NavigateNextIcon fontSize="small" />} sx={{ mb: 2.5, fontSize: '0.8125rem' }}>
          <Link underline="hover" color="inherit" sx={{ cursor: 'pointer' }} onClick={() => onNavigate('home')}>
            Trang chủ
          </Link>
          <Typography color="text.primary" sx={{ fontSize: '0.8125rem', fontWeight: 700 }}>
            So sánh thông số sản phẩm
          </Typography>
        </Breadcrumbs>

        {/* Header Toolbar */}
        <Paper
          elevation={0}
          sx={{
            p: 2.5,
            mb: 3,
            borderRadius: 3,
            border: '1px solid #E2E8F0',
            bgcolor: '#FFFFFF',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 2,
          }}
        >
          <Box>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
              <CompareArrowsIcon sx={{ color: 'primary.main', fontSize: 28 }} />
              <Typography variant="h5" sx={{ fontWeight: 900, textTransform: 'uppercase' }}>
                So Sánh Thông Số Gear
              </Typography>
            </Stack>
            <Typography variant="body2" sx={{ color: 'text.secondary', mt: 0.5 }}>
              Đặt tối đa {maxCompareItems} thiết bị cạnh nhau để đối chiếu trực tiếp cấu hình, switch, mắt đọc và giá bán
            </Typography>
          </Box>

          {detailedProducts.length > 0 && (
            <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
              <FormControlLabel
                control={
                  <Switch
                    color="primary"
                    size="small"
                    checked={onlyDifferences}
                    onChange={(e) => setOnlyDifferences(e.target.checked)}
                  />
                }
                label={<Typography sx={{ fontSize: '0.82rem', fontWeight: 700 }}>Chỉ hiện điểm khác biệt</Typography>}
              />

              {detailedProducts.length < maxCompareItems && (
                <Button
                  variant="outlined"
                  size="small"
                  startIcon={<AddIcon />}
                  onClick={() => setPickerOpen(true)}
                  sx={{ borderRadius: 2, fontWeight: 700 }}
                >
                  Thêm SP ({detailedProducts.length}/{maxCompareItems})
                </Button>
              )}

              <Button
                variant="outlined"
                size="small"
                startIcon={<ShareIcon />}
                onClick={handleShareComparison}
                sx={{ borderRadius: 2, fontWeight: 700 }}
              >
                Chia sẻ bảng
              </Button>

              <Button
                variant="text"
                color="error"
                size="small"
                onClick={() => {
                  clearCompare();
                  onNavigate('compare');
                }}
                sx={{ fontWeight: 700 }}
              >
                Xóa tất cả
              </Button>
            </Stack>
          )}
        </Paper>

        {loading ? (
          <LoadingSpinner message="Đang đối chiếu thông số kỹ thuật..." minHeight={320} />
        ) : detailedProducts.length === 0 ? (
          <EmptyState
            icon={<CompareArrowsIcon sx={{ fontSize: 48 }} />}
            title="Chưa có sản phẩm nào trong bảng so sánh"
            description="Hãy chọn từ 2 đến 4 sản phẩm chuột, bàn phím, tai nghe hoặc màn hình để xem bảng đối chiếu chi tiết."
            actionText="Chọn sản phẩm để so sánh"
            onAction={() => setPickerOpen(true)}
          />
        ) : (
          <TableContainer
            component={Paper}
            elevation={0}
            sx={{ borderRadius: 3, border: '1px solid #E2E8F0', overflowX: 'auto', bgcolor: '#FFF' }}
          >
            <Table sx={{ minWidth: 760, tableLayout: 'fixed' }}>
              <TableHead>
                <TableRow>
                  <TableCell
                    sx={{
                      width: 200,
                      bgcolor: '#F8FAFC',
                      verticalAlign: 'middle',
                      borderRight: '1px solid #E2E8F0',
                    }}
                  >
                    <Typography sx={{ fontWeight: 900, fontSize: '0.9rem', color: '#1E293B' }}>
                      THÔNG SỐ ĐỐI CHIẾU
                    </Typography>
                    <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 0.5 }}>
                      Các dòng tô đỏ nhạt là thông số có sự khác biệt giữa các mẫu.
                    </Typography>
                  </TableCell>

                  {detailedProducts.map((prod) => {
                    const activeVar = activeVariantFor(prod);
                    const price = activeVar
                      ? activeVar.sale_price !== null
                        ? activeVar.sale_price
                        : activeVar.price
                      : prod.min_sale_price;

                    return (
                      <TableCell
                        key={prod.product_id}
                        align="center"
                        sx={{
                          p: 2,
                          verticalAlign: 'top',
                          borderRight: '1px solid #F1F5F9',
                          position: 'relative',
                        }}
                      >
                        <IconButton
                          size="small"
                          title="Bỏ sản phẩm này"
                          onClick={() => removeFromCompare(prod.product_id)}
                          sx={{ position: 'absolute', top: 8, right: 8, bgcolor: '#F8FAFC' }}
                        >
                          <CloseIcon fontSize="small" />
                        </IconButton>

                        <Box
                          component="img"
                          src={prod.thumbnail_url}
                          alt={prod.product_name}
                          onClick={() => onNavigate(`product/${prod.slug}`)}
                          sx={{
                            width: 120,
                            height: 120,
                            objectFit: 'contain',
                            cursor: 'pointer',
                            mb: 1,
                          }}
                        />

                        <Typography
                          onClick={() => onNavigate(`product/${prod.slug}`)}
                          sx={{
                            fontWeight: 800,
                            fontSize: '0.88rem',
                            color: '#1E293B',
                            cursor: 'pointer',
                            minHeight: 40,
                            display: '-webkit-box',
                            WebkitLineClamp: 2,
                            WebkitBoxOrient: 'vertical',
                            overflow: 'hidden',
                            '&:hover': { color: 'primary.main' },
                          }}
                        >
                          {prod.product_name}
                        </Typography>

                        <Typography sx={{ fontWeight: 900, fontSize: '1.05rem', color: 'primary.main', my: 1 }}>
                          {formatPrice(price)}
                        </Typography>

                        {prod.variants?.length > 1 && (
                          <Select
                            size="small"
                            fullWidth
                            value={activeVar?.variant_id || ''}
                            onChange={(e) =>
                              setSelectedVariantMap((prev) => ({
                                ...prev,
                                [prod.product_id]: e.target.value,
                              }))
                            }
                            sx={{ mb: 1.25, fontSize: '0.78rem', borderRadius: 1.5, textAlign: 'left' }}
                          >
                            {prod.variants.map((v) => (
                              <MenuItem key={v.variant_id} value={v.variant_id} sx={{ fontSize: '0.8rem' }}>
                                {v.variant_name}
                              </MenuItem>
                            ))}
                          </Select>
                        )}

                        <Button
                          variant="contained"
                          size="small"
                          fullWidth
                          disabled={(activeVar?.stock ?? prod.total_stock ?? 0) <= 0}
                          startIcon={<ShoppingCartIcon sx={{ fontSize: 16 }} />}
                          onClick={() => activeVar && addToCart(activeVar.variant_id, 1)}
                          sx={{ borderRadius: 2, fontWeight: 800, py: 0.75 }}
                        >
                          Thêm vào giỏ
                        </Button>
                      </TableCell>
                    );
                  })}

                  {/* Empty Add Column if < max */}
                  {detailedProducts.length < maxCompareItems && (
                    <TableCell align="center" sx={{ verticalAlign: 'middle', bgcolor: '#FAFAFA' }}>
                      <Box
                        onClick={() => setPickerOpen(true)}
                        sx={{
                          p: 3,
                          border: '2px dashed #CBD5E1',
                          borderRadius: 3,
                          cursor: 'pointer',
                          color: 'text.secondary',
                          '&:hover': { borderColor: 'primary.main', color: 'primary.main', bgcolor: '#FEF2F2' },
                        }}
                      >
                        <AddIcon sx={{ fontSize: 34, mb: 0.5 }} />
                        <Typography sx={{ fontWeight: 800, fontSize: '0.85rem' }}>
                          Thêm sản phẩm so sánh
                        </Typography>
                      </Box>
                    </TableCell>
                  )}
                </TableRow>
              </TableHead>

              <TableBody>
                {displayedRows.map((row) => (
                  <TableRow
                    key={row.label}
                    sx={{
                      bgcolor: row.isDifferent ? 'rgba(254, 242, 242, 0.55)' : 'inherit',
                      '&:hover': { bgcolor: row.isDifferent ? '#FEF2F2' : '#F8FAFC' },
                    }}
                  >
                    <TableCell
                      sx={{
                        fontWeight: 700,
                        fontSize: '0.82rem',
                        color: '#334155',
                        bgcolor: row.isDifferent ? 'rgba(254, 226, 226, 0.45)' : '#F8FAFC',
                        borderRight: '1px solid #E2E8F0',
                      }}
                    >
                      {row.label}
                    </TableCell>

                    {detailedProducts.map((prod) => (
                      <TableCell
                        key={`${row.label}-${prod.product_id}`}
                        align="center"
                        sx={{
                          fontSize: '0.84rem',
                          fontWeight: row.highlightPrice ? 900 : row.isDifferent ? 700 : 500,
                          color: row.highlightPrice ? 'primary.main' : '#1E293B',
                          borderRight: '1px solid #F1F5F9',
                        }}
                      >
                        {row.renderCustom ? row.renderCustom(prod) : row.getValue(prod)}
                      </TableCell>
                    ))}

                    {detailedProducts.length < maxCompareItems && <TableCell sx={{ bgcolor: '#FAFAFA' }} />}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}

        {/* Quick Picker Dialog */}
        <Dialog open={pickerOpen} onClose={() => setPickerOpen(false)} maxWidth="sm" fullWidth>
          <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontWeight: 800 }}>
            Chọn sản phẩm đưa vào bảng so sánh
            <IconButton size="small" onClick={() => setPickerOpen(false)}>
              <CloseIcon fontSize="small" />
            </IconButton>
          </DialogTitle>
          <DialogContent dividers>
            <TextField
              fullWidth
              size="small"
              autoFocus
              placeholder="Gõ tên sản phẩm hoặc thương hiệu (hỗ trợ không dấu)..."
              value={pickerQuery}
              onChange={(e) => setPickerQuery(e.target.value)}
              slotProps={{ input: { startAdornment: <SearchIcon sx={{ mr: 1, color: 'text.disabled' }} /> } }}
              sx={{ mb: 2 }}
            />

            <Stack spacing={1} sx={{ maxHeight: 380, overflowY: 'auto' }}>
              {pickerLoading ? (
                <Typography sx={{ py: 3, textAlign: 'center', color: 'text.secondary', fontSize: 13 }}>
                  Đang tìm sản phẩm...
                </Typography>
              ) : pickerResults.length === 0 ? (
                <Typography sx={{ py: 3, textAlign: 'center', color: 'text.secondary', fontSize: 13 }}>
                  Không tìm thấy sản phẩm phù hợp.
                </Typography>
              ) : (
                pickerResults.map((item) => {
                  const alreadySelected = detailedProducts.some((d) => d.product_id === item.product_id);
                  return (
                    <Paper
                      key={item.product_id}
                      variant="outlined"
                      sx={{
                        p: 1.25,
                        borderRadius: 2,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 1.5,
                      }}
                    >
                      <Box
                        component="img"
                        src={item.thumbnail_url}
                        alt={item.product_name}
                        sx={{ width: 48, height: 48, objectFit: 'contain', borderRadius: 1 }}
                      />
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Typography sx={{ fontWeight: 700, fontSize: '0.85rem' }} noWrap>
                          {item.product_name}
                        </Typography>
                        <Typography sx={{ fontSize: '0.78rem', color: 'primary.main', fontWeight: 800 }}>
                          {formatPrice(item.min_sale_price || item.min_price)}
                        </Typography>
                      </Box>
                      <Button
                        size="small"
                        variant={alreadySelected ? 'outlined' : 'contained'}
                        disabled={alreadySelected}
                        onClick={() => {
                          const added = toggleCompare(item);
                          if (added && detailedProducts.length + 1 >= maxCompareItems) {
                            setPickerOpen(false);
                          }
                        }}
                        sx={{ borderRadius: 2, fontWeight: 700, whiteSpace: 'nowrap' }}
                      >
                        {alreadySelected ? 'Đã chọn' : '+ Chọn'}
                      </Button>
                    </Paper>
                  );
                })
              )}
            </Stack>
          </DialogContent>
        </Dialog>
      </Container>
    </Box>
  );
};

export default ComparePage;
