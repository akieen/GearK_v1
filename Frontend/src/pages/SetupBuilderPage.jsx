import React, { useState, useEffect, useMemo } from 'react';
import Box from '@mui/material/Box';
import Container from '@mui/material/Container';
import Grid from '@mui/material/Grid';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import Chip from '@mui/material/Chip';
import Divider from '@mui/material/Divider';
import Select from '@mui/material/Select';
import MenuItem from '@mui/material/MenuItem';
import LinearProgress from '@mui/material/LinearProgress';
import Dialog from '@mui/material/Dialog';
import DialogTitle from '@mui/material/DialogTitle';
import DialogContent from '@mui/material/DialogContent';
import TextField from '@mui/material/TextField';
import Breadcrumbs from '@mui/material/Breadcrumbs';
import Link from '@mui/material/Link';
import Alert from '@mui/material/Alert';

import BuildIcon from '@mui/icons-material/Build';
import KeyboardIcon from '@mui/icons-material/Keyboard';
import MouseIcon from '@mui/icons-material/Mouse';
import HeadsetIcon from '@mui/icons-material/Headset';
import TvIcon from '@mui/icons-material/Tv';
import DevicesIcon from '@mui/icons-material/Devices';
import AddIcon from '@mui/icons-material/Add';
import CloseIcon from '@mui/icons-material/Close';
import SearchIcon from '@mui/icons-material/Search';
import ShoppingCartIcon from '@mui/icons-material/ShoppingCart';
import FlashOnIcon from '@mui/icons-material/FlashOn';
import ShareIcon from '@mui/icons-material/Share';
import RestartAltIcon from '@mui/icons-material/RestartAlt';
import AutoFixHighIcon from '@mui/icons-material/AutoFixHigh';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import NavigateNextIcon from '@mui/icons-material/NavigateNext';

import { productApi } from '../api/productApi';
import { cartApi } from '../api/cartApi';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useToast } from '../context/ToastContext';
import { formatPrice } from '../utils/formatters';
import { updatePageSeo, shareOrCopyLink } from '../utils/seo';
import { LoadingSpinner } from '../components/ui/LoadingSpinner';

const BUDGET_PRESETS = [
  { label: 'Không giới hạn', value: 0 },
  { label: '3 Triệu', value: 3000000 },
  { label: '5 Triệu', value: 5000000 },
  { label: '10 Triệu', value: 10000000 },
  { label: '20 Triệu', value: 20000000 },
];

function getSlotIcon(nameOrSlug = '') {
  const s = nameOrSlug.toLowerCase();
  if (s.includes('phim') || s.includes('phím') || s.includes('key')) return <KeyboardIcon />;
  if (s.includes('chuot') || s.includes('chuột') || s.includes('mouse')) return <MouseIcon />;
  if (s.includes('tai') || s.includes('head') || s.includes('loa') || s.includes('mic')) return <HeadsetIcon />;
  if (s.includes('man') || s.includes('màn') || s.includes('monitor')) return <TvIcon />;
  return <DevicesIcon />;
}

export const SetupBuilderPage = ({ initialBuild = '', onNavigate }) => {
  const { token, openAuthModal } = useAuth();
  const { fetchCart, setIsCartDrawerOpen } = useCart();
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [catalog, setCatalog] = useState({
    categories: [],
    brands: [],
    products: [],
    combo_offer: { coupon_code: 'GEARKCOMBO', discount_percent: 5, min_slots: 3 },
  });

  // selections: { [slotKey]: { product, variantId, quantity } }
  const [selections, setSelections] = useState({});
  const [brandSyncId, setBrandSyncId] = useState('all');
  const [targetBudget, setTargetBudget] = useState(0);
  const [addingAll, setAddingAll] = useState(false);

  // Slot Picker Modal
  const [activeSlot, setActiveSlot] = useState(null);
  const [pickerSearch, setPickerSearch] = useState('');
  const [pickerBrand, setPickerBrand] = useState('all');
  const [pickerSort, setPickerSort] = useState('popular');

  useEffect(() => {
    updatePageSeo({
      title: 'Xây Dựng Góc Gaming & Build Combo Gear (-5%) | GearK',
      description:
        'Tự thiết kế trọn bộ Góc Gaming (Bàn phím, Chuột, Tai nghe, Màn hình, Phụ kiện) đồng bộ thương hiệu và nhận ngay ưu đãi Combo giảm 5% tại GearK.',
    });
  }, []);

  useEffect(() => {
    let active = true;
    const loadCatalog = async () => {
      setLoading(true);
      try {
        const res = await productApi.getSetupBuilderCatalog();
        if (!active) return;
        if (res?.success && res.data) {
          setCatalog(res.data);

          // Khôi phục cấu hình từ link chia sẻ ?build=catId:variantId:qty,...
          if (initialBuild) {
            const restored = {};
            const pairs = String(initialBuild).split(',').filter(Boolean);
            pairs.forEach((entry) => {
              const [catIdStr, varIdStr, qtyStr] = entry.split(':');
              const varId = Number(varIdStr);
              const qty = Math.max(1, Number(qtyStr) || 1);
              const foundProd = (res.data.products || []).find((p) =>
                p.variants?.some((v) => v.variant_id === varId)
              );
              if (foundProd) {
                const slotKey = String(catIdStr || foundProd.category_id);
                restored[slotKey] = {
                  product: foundProd,
                  variantId: varId,
                  quantity: qty,
                };
              }
            });
            if (Object.keys(restored).length > 0) {
              setSelections(restored);
            }
          }
        }
      } catch (err) {
        toast.error(err.message || 'Không thể tải dữ liệu Setup Builder');
      } finally {
        if (active) setLoading(false);
      }
    };

    loadCatalog();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialBuild]);

  // Build dynamic slots from categories that have active products (grouping child categories under parent if needed)
  const slots = useMemo(() => {
    const { categories = [], products = [] } = catalog;
    if (categories.length === 0) return [];

    const catById = new Map(categories.map((c) => [Number(c.category_id), c]));
    const getRootCat = (catId) => {
      let cur = catById.get(Number(catId));
      let guard = 0;
      while (cur?.parent_id && catById.has(Number(cur.parent_id)) && guard < 5) {
        cur = catById.get(Number(cur.parent_id));
        guard++;
      }
      return cur;
    };

    const slotMap = new Map();
    products.forEach((p) => {
      const root = getRootCat(p.category_id) || {
        category_id: p.category_id,
        category_name: p.category_name || 'Thiết bị Gear',
        slug: p.category_slug || `cat-${p.category_id}`,
      };
      const key = String(root.category_id);
      if (!slotMap.has(key)) {
        slotMap.set(key, {
          slotKey: key,
          category_id: Number(root.category_id),
          title: root.category_name,
          slug: root.slug,
          products: [],
        });
      }
      slotMap.get(key).products.push(p);
    });

    return Array.from(slotMap.values());
  }, [catalog]);

  // Products inside active modal picker
  const modalProducts = useMemo(() => {
    if (!activeSlot) return [];
    let list = [...(activeSlot.products || [])];

    const effectiveBrand = pickerBrand !== 'all' ? pickerBrand : brandSyncId;
    if (effectiveBrand !== 'all') {
      list = list.filter((p) => String(p.brand_id) === String(effectiveBrand));
    }

    if (pickerSearch.trim()) {
      const kw = pickerSearch.trim().toLowerCase();
      list = list.filter(
        (p) =>
          p.product_name.toLowerCase().includes(kw) ||
          (p.brand_name || '').toLowerCase().includes(kw)
      );
    }

    if (pickerSort === 'price_asc') {
      list.sort((a, b) => a.min_sale_price - b.min_sale_price);
    } else if (pickerSort === 'price_desc') {
      list.sort((a, b) => b.min_sale_price - a.min_sale_price);
    } else if (pickerSort === 'rating') {
      list.sort((a, b) => (b.avg_rating || 0) - (a.avg_rating || 0));
    }

    return list;
  }, [activeSlot, pickerBrand, brandSyncId, pickerSearch, pickerSort]);

  // Auto-build preset handler
  const handleAutoBuild = (mode = 'value') => {
    const next = {};
    slots.forEach((slot) => {
      let candidates = slot.products.filter((p) => (p.total_stock || 0) > 0);
      if (brandSyncId !== 'all') {
        const branded = candidates.filter((p) => String(p.brand_id) === String(brandSyncId));
        if (branded.length > 0) candidates = branded;
      }
      if (candidates.length === 0) return;

      if (mode === 'value') {
        candidates.sort((a, b) => a.min_sale_price - b.min_sale_price);
      } else {
        candidates.sort(
          (a, b) => (b.avg_rating || 0) * 1000000 + b.min_sale_price - ((a.avg_rating || 0) * 1000000 + a.min_sale_price)
        );
      }

      const chosen = candidates[0];
      const inStockVar = chosen.variants.find((v) => v.stock > 0) || chosen.variants[0];
      if (inStockVar) {
        next[slot.slotKey] = {
          product: chosen,
          variantId: inStockVar.variant_id,
          quantity: 1,
        };
      }
    });

    setSelections(next);
    toast.success(
      mode === 'value'
        ? 'Đã tự động phối cấu hình Góc Gaming Tối ưu Chi phí!'
        : 'Đã tự động phối cấu hình Góc Gaming Pro eSports!'
    );
  };

  const selectedEntries = Object.entries(selections).filter(([, val]) => val?.product);
  const selectedSlotCount = selectedEntries.length;
  const minComboSlots = catalog.combo_offer?.min_slots || 3;
  const comboPercent = catalog.combo_offer?.discount_percent || 5;
  const comboCode = catalog.combo_offer?.coupon_code || 'GEARKCOMBO';
  const isComboUnlocked = selectedSlotCount >= minComboSlots;

  const subtotal = useMemo(() => {
    return selectedEntries.reduce((sum, [, item]) => {
      const v =
        item.product.variants?.find((x) => x.variant_id === item.variantId) ||
        item.product.variants?.[0];
      const unitPrice = v ? v.effective_price : item.product.min_sale_price;
      return sum + unitPrice * (item.quantity || 1);
    }, 0);
  }, [selectedEntries]);

  const comboDiscount = isComboUnlocked ? Math.round((subtotal * comboPercent) / 100) : 0;
  const estimatedTotal = Math.max(0, subtotal - comboDiscount);

  // Detect brand synergy
  const brandCounts = useMemo(() => {
    const map = {};
    selectedEntries.forEach(([, item]) => {
      if (item.product.brand_name) {
        map[item.product.brand_name] = (map[item.product.brand_name] || 0) + 1;
      }
    });
    return Object.entries(map).sort((a, b) => b[1] - a[1]);
  }, [selectedEntries]);

  const handleSelectProductForSlot = (slotKey, prod) => {
    const defaultVar = prod.variants?.find((v) => v.stock > 0) || prod.variants?.[0];
    if (!defaultVar) return;
    setSelections((prev) => ({
      ...prev,
      [slotKey]: {
        product: prod,
        variantId: defaultVar.variant_id,
        quantity: 1,
      },
    }));
    setActiveSlot(null);
  };

  const handleShareBuild = () => {
    if (selectedEntries.length === 0) {
      return toast.warning('Hãy chọn ít nhất 1 thiết bị trước khi chia sẻ cấu hình!');
    }
    const tokenStr = selectedEntries
      .map(([slotKey, item]) => `${slotKey}:${item.variantId}:${item.quantity || 1}`)
      .join(',');
    const shareUrl = `${window.location.origin}/setup-builder?build=${encodeURIComponent(tokenStr)}`;
    shareOrCopyLink({
      title: 'Cấu hình Góc Gaming của tôi tại GearK',
      text: `Góc Gaming ${selectedEntries.length} món (${formatPrice(estimatedTotal)})`,
      url: shareUrl,
      toast,
    });
  };

  const handleBatchAddToCart = async (goToCheckout = false) => {
    if (selectedEntries.length === 0) {
      return toast.warning('Vui lòng chọn ít nhất 1 sản phẩm trong cấu hình!');
    }
    if (!token) {
      toast.info('Vui lòng đăng nhập để lưu trọn bộ Góc Gaming vào giỏ hàng!');
      openAuthModal('login');
      return;
    }

    setAddingAll(true);
    try {
      for (const [, item] of selectedEntries) {
        await cartApi.addToCart(item.variantId, item.quantity || 1);
      }
      await fetchCart();

      if (goToCheckout) {
        toast.success(
          isComboUnlocked
            ? `Đã thêm trọn bộ và tự động áp mã ${comboCode} (-${comboPercent}%)!`
            : 'Đã chuyển cấu hình tới trang thanh toán!'
        );
        onNavigate(isComboUnlocked ? `checkout?coupon=${comboCode}` : 'checkout');
      } else {
        toast.success(`Đã thêm ${selectedEntries.length} thiết bị vào giỏ hàng!`);
        setIsCartDrawerOpen(true);
      }
    } catch (err) {
      toast.error(err.message || 'Có lỗi khi thêm trọn bộ vào giỏ hàng');
    } finally {
      setAddingAll(false);
    }
  };

  if (loading) {
    return <LoadingSpinner message="Đang khởi tạo Xưởng Thiết Kế Góc Gaming..." minHeight={420} />;
  }

  const budgetPercent =
    targetBudget > 0 ? Math.min(100, Math.round((estimatedTotal / targetBudget) * 100)) : 0;
  const isOverBudget = targetBudget > 0 && estimatedTotal > targetBudget;

  return (
    <Box sx={{ py: 3, pb: 8 }}>
      <Container maxWidth="lg">
        <Breadcrumbs separator={<NavigateNextIcon fontSize="small" />} sx={{ mb: 2.5, fontSize: '0.8125rem' }}>
          <Link underline="hover" color="inherit" sx={{ cursor: 'pointer' }} onClick={() => onNavigate('home')}>
            Trang chủ
          </Link>
          <Typography color="text.primary" sx={{ fontSize: '0.8125rem', fontWeight: 700 }}>
            Build Combo Góc Gaming
          </Typography>
        </Breadcrumbs>

        {/* Hero Banner Header */}
        <Paper
          elevation={0}
          sx={{
            p: { xs: 2.5, md: 3.5 },
            mb: 3,
            borderRadius: 4,
            background: 'linear-gradient(135deg, #18181B 0%, #7F1D1D 100%)',
            color: '#FFFFFF',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 2.5,
          }}
        >
          <Box sx={{ maxWidth: 640 }}>
            <Chip
              icon={<BuildIcon sx={{ fontSize: '15px !important', color: '#FFF !important' }} />}
              label={`ƯU ĐÃI COMBO GIẢM THÊM ${comboPercent}% KHI CHỌN TỪ ${minComboSlots} HẠNG MỤC`}
              size="small"
              sx={{ bgcolor: 'primary.main', color: '#FFF', fontWeight: 800, mb: 1.25 }}
            />
            <Typography variant="h4" sx={{ fontWeight: 900, lineHeight: 1.2, mb: 0.75 }}>
              Xây Dựng Góc Gaming Chuẩn Cá Nhân
            </Typography>
            <Typography variant="body2" sx={{ color: '#E2E8F0' }}>
              Phối trọn bộ Bàn phím, Chuột, Tai nghe, Màn hình & Phụ kiện đồng bộ hệ sinh thái, kiểm soát ngân sách trực tiếp và nhận chiết khấu Combo tự động.
            </Typography>
          </Box>

          <Stack direction="row" spacing={1.25} flexWrap="wrap">
            <Button
              variant="contained"
              size="small"
              startIcon={<AutoFixHighIcon />}
              onClick={() => handleAutoBuild('value')}
              sx={{
                bgcolor: '#FFFFFF',
                color: '#18181B',
                fontWeight: 800,
                borderRadius: 2,
                '&:hover': { bgcolor: '#F1F5F9' },
              }}
            >
              Gợi ý Bộ Tiết Kiệm
            </Button>
            <Button
              variant="contained"
              color="primary"
              size="small"
              startIcon={<FlashOnIcon />}
              onClick={() => handleAutoBuild('pro')}
              sx={{ fontWeight: 800, borderRadius: 2 }}
            >
              Gợi ý Bộ Pro eSports
            </Button>
          </Stack>
        </Paper>

        {/* Control Bar: Brand Ecosystem Sync & Target Budget */}
        <Paper
          elevation={0}
          sx={{
            p: 2,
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
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
            <Typography sx={{ fontSize: '0.82rem', fontWeight: 800, color: 'text.secondary', mr: 0.5 }}>
              Đồng bộ thương hiệu:
            </Typography>
            <Chip
              label="Tất cả hãng"
              clickable
              size="small"
              color={brandSyncId === 'all' ? 'primary' : 'default'}
              onClick={() => setBrandSyncId('all')}
              sx={{ fontWeight: 700 }}
            />
            {catalog.brands.slice(0, 6).map((b) => (
              <Chip
                key={b.brand_id}
                label={b.brand_name}
                clickable
                size="small"
                color={String(brandSyncId) === String(b.brand_id) ? 'primary' : 'default'}
                onClick={() => setBrandSyncId(String(b.brand_id))}
                sx={{ fontWeight: 700 }}
              />
            ))}
          </Stack>

          <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
            <Typography sx={{ fontSize: '0.82rem', fontWeight: 800, color: 'text.secondary' }}>
              Ngân sách mục tiêu:
            </Typography>
            <Select
              size="small"
              value={targetBudget}
              onChange={(e) => setTargetBudget(Number(e.target.value))}
              sx={{ minWidth: 145, fontSize: '0.82rem', borderRadius: 2 }}
            >
              {BUDGET_PRESETS.map((bp) => (
                <MenuItem key={bp.value} value={bp.value} sx={{ fontSize: '0.82rem' }}>
                  {bp.label}
                </MenuItem>
              ))}
            </Select>
          </Stack>
        </Paper>

        <Grid container spacing={3}>
          {/* Left: Equipment Slots */}
          <Grid size={{ xs: 12, md: 8 }}>
            <Stack spacing={2}>
              {slots.map((slot) => {
                const current = selections[slot.slotKey];
                const selectedVar =
                  current?.product?.variants?.find((v) => v.variant_id === current.variantId) ||
                  current?.product?.variants?.[0];

                return (
                  <Paper
                    key={slot.slotKey}
                    elevation={0}
                    sx={{
                      p: 2.25,
                      borderRadius: 3,
                      border: current ? '1.5px solid #FECACA' : '1px solid #E2E8F0',
                      bgcolor: '#FFFFFF',
                      transition: 'all 0.2s ease',
                    }}
                  >
                    <Stack
                      direction={{ xs: 'column', sm: 'row' }}
                      spacing={2}
                      sx={{
                        alignItems: { xs: 'stretch', sm: 'center' },
                        justifyContent: 'space-between',
                      }}
                    >
                      {/* Slot Icon & Category Header */}
                      <Stack direction="row" spacing={1.75} sx={{ alignItems: 'center', flex: 1, minWidth: 0 }}>
                        <Box
                          sx={{
                            width: 52,
                            height: 52,
                            borderRadius: 2.5,
                            bgcolor: current ? '#FEF2F2' : '#F8FAFC',
                            color: current ? 'primary.main' : '#64748B',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                            border: '1px solid #E2E8F0',
                          }}
                        >
                          {current ? (
                            <Box
                              component="img"
                              src={current.product.thumbnail_url}
                              alt={current.product.product_name}
                              sx={{ width: 42, height: 42, objectFit: 'contain' }}
                            />
                          ) : (
                            getSlotIcon(slot.title)
                          )}
                        </Box>

                        <Box sx={{ flex: 1, minWidth: 0 }}>
                          <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                            <Typography sx={{ fontSize: '0.75rem', fontWeight: 800, color: 'text.secondary', textTransform: 'uppercase' }}>
                              {slot.title}
                            </Typography>
                            <Chip
                              label={`${slot.products.length} mẫu`}
                              size="small"
                              sx={{ height: 18, fontSize: '0.68rem', bgcolor: '#F1F5F9' }}
                            />
                          </Stack>

                          {current ? (
                            <>
                              <Typography
                                onClick={() => onNavigate(`product/${current.product.slug}`)}
                                sx={{
                                  fontWeight: 800,
                                  fontSize: '0.95rem',
                                  color: '#1E293B',
                                  cursor: 'pointer',
                                  mt: 0.25,
                                  '&:hover': { color: 'primary.main' },
                                }}
                              >
                                {current.product.product_name}
                              </Typography>

                              <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', flexWrap: 'wrap', mt: 0.75 }}>
                                {current.product.variants?.length > 1 && (
                                  <Select
                                    size="small"
                                    value={selectedVar?.variant_id || ''}
                                    onChange={(e) =>
                                      setSelections((prev) => ({
                                        ...prev,
                                        [slot.slotKey]: {
                                          ...prev[slot.slotKey],
                                          variantId: Number(e.target.value),
                                        },
                                      }))
                                    }
                                    sx={{ fontSize: '0.78rem', height: 30, borderRadius: 1.5 }}
                                  >
                                    {current.product.variants.map((v) => (
                                      <MenuItem key={v.variant_id} value={v.variant_id} sx={{ fontSize: '0.8rem' }}>
                                        {v.variant_name} ({formatPrice(v.effective_price)})
                                      </MenuItem>
                                    ))}
                                  </Select>
                                )}

                                <Typography sx={{ fontWeight: 900, fontSize: '0.95rem', color: 'primary.main' }}>
                                  {formatPrice((selectedVar?.effective_price || current.product.min_sale_price) * (current.quantity || 1))}
                                </Typography>
                              </Stack>
                            </>
                          ) : (
                            <Typography variant="body2" sx={{ color: 'text.disabled', mt: 0.25 }}>
                              Chưa chọn thiết bị cho hạng mục này
                            </Typography>
                          )}
                        </Box>
                      </Stack>

                      {/* Slot Right Buttons */}
                      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', justifyContent: 'flex-end' }}>
                        <Button
                          variant={current ? 'outlined' : 'contained'}
                          size="small"
                          startIcon={current ? null : <AddIcon />}
                          onClick={() => {
                            setPickerSearch('');
                            setPickerBrand('all');
                            setActiveSlot(slot);
                          }}
                          sx={{ borderRadius: 2, fontWeight: 800, px: 2, whiteSpace: 'nowrap' }}
                        >
                          {current ? 'Đổi mẫu' : 'Chọn thiết bị'}
                        </Button>

                        {current && (
                          <IconButton
                            size="small"
                            color="error"
                            title="Bỏ chọn hạng mục này"
                            onClick={() =>
                              setSelections((prev) => {
                                const copy = { ...prev };
                                delete copy[slot.slotKey];
                                return copy;
                              })
                            }
                            sx={{ bgcolor: '#FEF2F2' }}
                          >
                            <CloseIcon fontSize="small" />
                          </IconButton>
                        )}
                      </Stack>
                    </Stack>
                  </Paper>
                );
              })}
            </Stack>
          </Grid>

          {/* Right: Sticky Summary & Combo Discount Box */}
          <Grid size={{ xs: 12, md: 4 }}>
            <Paper
              elevation={0}
              sx={{
                p: 3,
                borderRadius: 3.5,
                border: '1.5px solid #E2E8F0',
                bgcolor: '#FFFFFF',
                position: { md: 'sticky' },
                top: { md: 100 },
              }}
            >
              <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', mb: 2 }}>
                <Typography variant="h6" sx={{ fontWeight: 900 }}>
                  TỔNG KẾT CẤU HÌNH
                </Typography>
                {selectedSlotCount > 0 && (
                  <Button
                    size="small"
                    color="inherit"
                    startIcon={<RestartAltIcon sx={{ fontSize: 16 }} />}
                    onClick={() => setSelections({})}
                    sx={{ fontSize: '0.75rem', color: 'text.secondary' }}
                  >
                    Làm mới
                  </Button>
                )}
              </Stack>

              {/* Combo Unlock Progress */}
              <Box
                sx={{
                  p: 1.5,
                  mb: 2,
                  borderRadius: 2.5,
                  bgcolor: isComboUnlocked ? '#ECFDF5' : '#FEF2F2',
                  border: '1px solid',
                  borderColor: isComboUnlocked ? '#A7F3D0' : '#FECACA',
                }}
              >
                <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                  <CheckCircleIcon
                    sx={{ fontSize: 18, color: isComboUnlocked ? '#059669' : '#DC2626' }}
                  />
                  <Typography
                    sx={{
                      fontSize: '0.8rem',
                      fontWeight: 800,
                      color: isComboUnlocked ? '#065F46' : '#991B1B',
                    }}
                  >
                    {isComboUnlocked
                      ? `Đã mở khóa Combo -${comboPercent}% (Mã: ${comboCode})`
                      : `Chọn thêm ${minComboSlots - selectedSlotCount} hạng mục để giảm thêm ${comboPercent}%!`}
                  </Typography>
                </Stack>
              </Box>

              {/* Target Budget Meter */}
              {targetBudget > 0 && (
                <Box sx={{ mb: 2 }}>
                  <Stack direction="row" sx={{ justifyContent: 'space-between', mb: 0.5 }}>
                    <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
                      Ngân sách sử dụng ({budgetPercent}%)
                    </Typography>
                    <Typography
                      variant="caption"
                      sx={{ fontWeight: 800, color: isOverBudget ? 'error.main' : 'success.main' }}
                    >
                      {isOverBudget
                        ? `Vượt ${formatPrice(estimatedTotal - targetBudget)}`
                        : `Còn dư ${formatPrice(targetBudget - estimatedTotal)}`}
                    </Typography>
                  </Stack>
                  <LinearProgress
                    variant="determinate"
                    value={budgetPercent}
                    color={isOverBudget ? 'error' : 'primary'}
                    sx={{ height: 8, borderRadius: 4 }}
                  />
                </Box>
              )}

              {/* Ecosystem Synergy Notice */}
              {brandCounts.length > 0 && brandCounts[0][1] >= 2 && (
                <Alert severity="info" sx={{ mb: 2, py: 0.5, fontSize: '0.78rem' }}>
                  Đồng bộ hệ sinh thái: <strong>{brandCounts[0][1]} thiết bị {brandCounts[0][0]}</strong> tương thích chung phần mềm điều khiển.
                </Alert>
              )}

              <Divider sx={{ my: 2 }} />

              <Stack spacing={1.25} sx={{ mb: 2.5 }}>
                <Stack direction="row" sx={{ justifyContent: 'space-between' }}>
                  <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                    Số hạng mục đã chọn:
                  </Typography>
                  <Typography variant="body2" sx={{ fontWeight: 800 }}>
                    {selectedSlotCount}/{slots.length} món
                  </Typography>
                </Stack>

                <Stack direction="row" sx={{ justifyContent: 'space-between' }}>
                  <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                    Tạm tính giá lẻ:
                  </Typography>
                  <Typography variant="body2" sx={{ fontWeight: 700 }}>
                    {formatPrice(subtotal)}
                  </Typography>
                </Stack>

                <Stack direction="row" sx={{ justifyContent: 'space-between' }}>
                  <Typography variant="body2" sx={{ color: '#059669', fontWeight: 700 }}>
                    Chiết khấu Combo ({comboPercent}%):
                  </Typography>
                  <Typography variant="body2" sx={{ color: '#059669', fontWeight: 800 }}>
                    -{formatPrice(comboDiscount)}
                  </Typography>
                </Stack>

                <Divider />

                <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
                  <Typography sx={{ fontWeight: 800, fontSize: '0.95rem' }}>
                    Tổng dự kiến:
                  </Typography>
                  <Typography sx={{ fontWeight: 900, fontSize: '1.35rem', color: 'primary.main' }}>
                    {formatPrice(estimatedTotal)}
                  </Typography>
                </Stack>
              </Stack>

              <Stack spacing={1.25}>
                <Button
                  variant="contained"
                  color="primary"
                  size="large"
                  fullWidth
                  disabled={selectedSlotCount === 0 || addingAll}
                  startIcon={<FlashOnIcon />}
                  onClick={() => handleBatchAddToCart(true)}
                  sx={{ borderRadius: 2.5, fontWeight: 900, py: 1.25 }}
                >
                  {isComboUnlocked
                    ? `Mua trọn bộ & Giảm ${comboPercent}%`
                    : 'Mua ngay cấu hình này'}
                </Button>

                <Button
                  variant="outlined"
                  color="primary"
                  fullWidth
                  disabled={selectedSlotCount === 0 || addingAll}
                  startIcon={<ShoppingCartIcon />}
                  onClick={() => handleBatchAddToCart(false)}
                  sx={{ borderRadius: 2.5, fontWeight: 800 }}
                >
                  Thêm tất cả vào giỏ hàng
                </Button>

                <Button
                  variant="text"
                  color="inherit"
                  fullWidth
                  disabled={selectedSlotCount === 0}
                  startIcon={<ShareIcon />}
                  onClick={handleShareBuild}
                  sx={{ fontWeight: 700, color: 'text.secondary' }}
                >
                  Chia sẻ link Góc Gaming
                </Button>
              </Stack>
            </Paper>
          </Grid>
        </Grid>

        {/* Modal Picker for Active Slot */}
        <Dialog
          open={Boolean(activeSlot)}
          onClose={() => setActiveSlot(null)}
          maxWidth="md"
          fullWidth
        >
          <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontWeight: 900 }}>
            Chọn {activeSlot?.title}
            <IconButton size="small" onClick={() => setActiveSlot(null)}>
              <CloseIcon fontSize="small" />
            </IconButton>
          </DialogTitle>
          <DialogContent dividers>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ mb: 2 }}>
              <TextField
                size="small"
                fullWidth
                placeholder="Tìm theo tên thiết bị hoặc hãng..."
                value={pickerSearch}
                onChange={(e) => setPickerSearch(e.target.value)}
                slotProps={{ input: { startAdornment: <SearchIcon sx={{ mr: 1, color: 'text.disabled' }} /> } }}
              />
              <Select
                size="small"
                value={pickerSort}
                onChange={(e) => setPickerSort(e.target.value)}
                sx={{ minWidth: 165, fontSize: '0.85rem' }}
              >
                <MenuItem value="popular">Phổ biến nhất</MenuItem>
                <MenuItem value="price_asc">Giá thấp → cao</MenuItem>
                <MenuItem value="price_desc">Giá cao → thấp</MenuItem>
                <MenuItem value="rating">Đánh giá cao</MenuItem>
              </Select>
            </Stack>

            <Stack spacing={1.25} sx={{ maxHeight: 440, overflowY: 'auto' }}>
              {modalProducts.length === 0 ? (
                <Typography sx={{ py: 4, textAlign: 'center', color: 'text.secondary' }}>
                  Không có sản phẩm nào khớp bộ lọc hiện tại. Hãy thử chọn "Tất cả hãng".
                </Typography>
              ) : (
                modalProducts.map((prod) => {
                  const outOfStock = (prod.total_stock || 0) <= 0;
                  return (
                    <Paper
                      key={prod.product_id}
                      variant="outlined"
                      sx={{
                        p: 1.5,
                        borderRadius: 2.5,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 2,
                        opacity: outOfStock ? 0.6 : 1,
                        '&:hover': { borderColor: 'primary.main', bgcolor: '#FAFAFA' },
                      }}
                    >
                      <Box
                        component="img"
                        src={prod.thumbnail_url}
                        alt={prod.product_name}
                        sx={{ width: 64, height: 64, objectFit: 'contain', borderRadius: 1.5, bgcolor: '#FFF', p: 0.5, border: '1px solid #EEF2F6' }}
                      />
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                          {prod.brand_name && (
                            <Chip label={prod.brand_name} size="small" sx={{ height: 20, fontSize: '0.68rem', fontWeight: 800 }} />
                          )}
                          <Typography variant="caption" sx={{ color: outOfStock ? 'error.main' : 'success.main', fontWeight: 700 }}>
                            {outOfStock ? 'Hết hàng' : `Còn ${prod.total_stock} SP`}
                          </Typography>
                        </Stack>
                        <Typography sx={{ fontWeight: 800, fontSize: '0.92rem', mt: 0.25 }} noWrap>
                          {prod.product_name}
                        </Typography>
                        <Typography sx={{ fontWeight: 900, color: 'primary.main', fontSize: '0.9rem' }}>
                          {formatPrice(prod.min_sale_price)}
                        </Typography>
                      </Box>

                      <Button
                        variant="contained"
                        size="small"
                        disabled={outOfStock}
                        onClick={() => handleSelectProductForSlot(activeSlot.slotKey, prod)}
                        sx={{ borderRadius: 2, fontWeight: 800, px: 2.25, whiteSpace: 'nowrap' }}
                      >
                        Chọn lắp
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

export default SetupBuilderPage;
