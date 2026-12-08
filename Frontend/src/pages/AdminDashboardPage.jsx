import React, { useState, useEffect, useCallback } from 'react';
import Box from '@mui/material/Box';
import Container from '@mui/material/Container';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import Badge from '@mui/material/Badge';
import Avatar from '@mui/material/Avatar';
import InputBase from '@mui/material/InputBase';
import Chip from '@mui/material/Chip';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import Collapse from '@mui/material/Collapse';
import Drawer from '@mui/material/Drawer';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';
import MenuIcon from '@mui/icons-material/Menu';

import HomeOutlinedIcon from '@mui/icons-material/HomeOutlined';
import ConfirmationNumberOutlinedIcon from '@mui/icons-material/ConfirmationNumberOutlined';
import PeopleOutlinedIcon from '@mui/icons-material/PeopleOutlined';
import CalendarTodayOutlinedIcon from '@mui/icons-material/CalendarTodayOutlined';
import GridViewOutlinedIcon from '@mui/icons-material/GridViewOutlined';
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined';
import CreditCardOutlinedIcon from '@mui/icons-material/CreditCardOutlined';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import NotificationsNoneOutlinedIcon from '@mui/icons-material/NotificationsNoneOutlined';
import SettingsOutlinedIcon from '@mui/icons-material/SettingsOutlined';
import SearchIcon from '@mui/icons-material/Search';
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown';
import SecurityOutlinedIcon from '@mui/icons-material/SecurityOutlined';
import FlagOutlinedIcon from '@mui/icons-material/FlagOutlined';
import RateReviewOutlinedIcon from '@mui/icons-material/RateReviewOutlined';
import VerifiedUserOutlinedIcon from '@mui/icons-material/VerifiedUserOutlined';
import SmartToyIcon from '@mui/icons-material/SmartToy';
import ViewCarouselOutlinedIcon from '@mui/icons-material/ViewCarouselOutlined';

import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { dashboardApi, couponApi } from '../api/extraApi';
import { orderApi } from '../api/cartApi';
import { productApi } from '../api/productApi';
import { categoryApi, brandApi } from '../api/categoryApi';
import { formatPrice, formatDate, getOrderStatusText, generateSku } from '../utils/formatters';
import Icons from '../components/common/Icons';

import StatsTab from './pageDashboard/StatsTab';
import OrdersTab from './pageDashboard/OrdersTab';
import ProductsTab from './pageDashboard/ProductsTab';
import CouponsTab from './pageDashboard/CouponsTab';
import CategoriesTab from './pageDashboard/CategoriesTab';
import BrandsTab from './pageDashboard/BrandsTab';
import VariantsTab from './pageDashboard/VariantsTab';
import InventoryTab from './pageDashboard/InventoryTab';
import UsersTab from './pageDashboard/UsersTab';
import ReviewsTab from './pageDashboard/ReviewsTab';
import WarrantyTab from './pageDashboard/WarrantyTab';
import ChatbotTab from './pageDashboard/ChatbotTab';
import SlidesTab from './pageDashboard/SlidesTab';
import AddProductModal from './pageDashboard/AddProductModal';
import EditProductModal from './pageDashboard/EditProductModal';

const PATH_TO_TAB = {
  '': 'stats',
  'dashboard': 'stats',
  'stats': 'stats',
  'order': 'orders',
  'orders': 'orders',
  'product': 'products',
  'products': 'products',
  'variant': 'variants',
  'variants': 'variants',
  'category': 'categories',
  'categories': 'categories',
  'brand': 'brands',
  'brands': 'brands',
  'coupon': 'coupons',
  'coupons': 'coupons',
  'inventory': 'inventory',
  'user': 'users',
  'users': 'users',
  'review': 'reviews',
  'reviews': 'reviews',
  'warranty': 'warranties',
  'warranties': 'warranties',
  'chatbot': 'chatbot',
  'ai-chatbot': 'chatbot',
  'slide': 'slides',
  'slides': 'slides',
  'banner': 'slides',
  'banners': 'slides',
};

const TAB_TO_PATH = {
  stats: 'admin/dashboard',
  orders: 'admin/order',
  products: 'admin/product',
  variants: 'admin/variants',
  categories: 'admin/category',
  brands: 'admin/brand',
  coupons: 'admin/coupon',
  inventory: 'admin/inventory',
  users: 'admin/user',
  reviews: 'admin/reviews',
  warranties: 'admin/warranties',
  chatbot: 'admin/chatbot',
  slides: 'admin/slides',
};

export const AdminDashboardPage = ({ onNavigate, currentTab }) => {
  const { user, isStaff, isAdmin } = useAuth();
  const toast = useToast();
  const theme = useTheme();
  const isMobileAdmin = useMediaQuery(theme.breakpoints.down('md'));
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  const initialTab = PATH_TO_TAB[currentTab?.toLowerCase()] || 'stats';
  const [activeTab, setActiveTab] = useState(initialTab);
  const [productsMenuOpen, setProductsMenuOpen] = useState(
    ['products', 'variants', 'categories', 'brands'].includes(initialTab)
  );

  // Dashboard UI Scale: mặc định 0.8 (giảm 20% kích thước hiển thị theo yêu cầu)
  const [uiScale, setUiScale] = useState(() => {
    return localStorage.getItem('geark_dashboard_scale') || '0.8';
  });

  const handleScaleChange = (scale) => {
    setUiScale(scale);
    localStorage.setItem('geark_dashboard_scale', scale);
  };

  useEffect(() => {
    const tabFromUrl = PATH_TO_TAB[currentTab?.toLowerCase()] || 'stats';
    if (tabFromUrl !== activeTab) {
      setActiveTab(tabFromUrl);
      if (['products', 'variants', 'categories', 'brands'].includes(tabFromUrl)) {
        setProductsMenuOpen(true);
      }
    }
  }, [currentTab]);

  const handleTabChange = (tabId) => {
    setActiveTab(tabId);
    setMobileSidebarOpen(false);
    if (['products', 'variants', 'categories', 'brands'].includes(tabId)) {
      setProductsMenuOpen(true);
    }
    const path = TAB_TO_PATH[tabId] || 'admin/dashboard';
    onNavigate(path);
  };

  const [stats, setStats] = useState(null);
  const [loadingStats, setLoadingStats] = useState(true);

  const [orders, setOrders] = useState([]);
  const [orderFilter, setOrderFilter] = useState('');
  const [products, setProducts] = useState([]);
  const [showAddProductModal, setShowAddProductModal] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [targetVariantProductId, setTargetVariantProductId] = useState(null);
  const [targetImportVariant, setTargetImportVariant] = useState(null);

  const [coupons, setCoupons] = useState([]);
  const [newCouponCode, setNewCouponCode] = useState('');
  const [newDiscountType, setNewDiscountType] = useState('percent');
  const [newDiscountVal, setNewDiscountVal] = useState('');
  const [newUsageLimit, setNewUsageLimit] = useState('');
  const [newStartDate, setNewStartDate] = useState('');
  const [newEndDate, setNewEndDate] = useState('');
  const [categories, setCategories] = useState([]);
  const [brands, setBrands] = useState([]);

  const [newProdName, setNewProdName] = useState('');
  const [newProdCatId, setNewProdCatId] = useState('');
  const [newProdBrandId, setNewProdBrandId] = useState('');
  const [newProdDesc, setNewProdDesc] = useState('');
  const [newProdThumb, setNewProdThumb] = useState('');
  const [newProdImages, setNewProdImages] = useState([]);
  const [newVariantSku, setNewVariantSku] = useState('');
  const [newVariantName, setNewVariantName] = useState('');
  const [newVariantPrice, setNewVariantPrice] = useState('');
  const [newVariantSalePrice, setNewVariantSalePrice] = useState('');
  const [newVariantWarranty, setNewVariantWarranty] = useState('24');
  const [newVariantStock, setNewVariantStock] = useState('0');
  const [newVariantImages, setNewVariantImages] = useState([]);
  const [submittingProduct, setSubmittingProduct] = useState(false);

  const fetchStats = useCallback(async () => {
    setLoadingStats(true);
    try {
      const res = await dashboardApi.getStats();
      if (res.success && res.data) setStats(res.data);
    } catch (err) {
      console.error('Lỗi lấy thống kê:', err);
    } finally {
      setLoadingStats(false);
    }
  }, []);

  const fetchOrders = useCallback(async (filterOverride) => {
    try {
      const target = filterOverride !== undefined ? filterOverride : orderFilter;
      const res = await orderApi.getAllOrdersAdmin({ limit: 100, ...(target && { order_status: target, status: target }) });
      if (res.success && res.data) setOrders(res.data.items || res.data || []);
    } catch (err) {
      console.error('Lỗi lấy danh sách đơn admin:', err);
    }
  }, [orderFilter]);

  const fetchProducts = useCallback(async () => {
    try {
      const res = await productApi.getProducts({ limit: 100, status: 'all' });
      if (res.success && res.data) setProducts(res.data.items || []);
    } catch (err) {
      console.error('Lỗi lấy sản phẩm admin:', err);
    }
  }, []);

  const fetchCoupons = useCallback(async () => {
    try {
      const res = await couponApi.getCoupons();
      if (res.success && res.data) setCoupons(res.data || []);
    } catch (err) {
      console.error('Lỗi lấy coupons:', err);
    }
  }, []);

  const fetchCategories = useCallback(async () => {
    try {
      const res = await categoryApi.getCategories();
      if (res.success && res.data) setCategories(res.data || []);
    } catch (err) {
      console.error('Lỗi lấy danh mục:', err);
    }
  }, []);

  const fetchBrands = useCallback(async () => {
    try {
      const res = await brandApi.getBrands();
      if (res.success && res.data) setBrands(res.data || []);
    } catch (err) {
      console.error('Lỗi lấy thương hiệu:', err);
    }
  }, []);

  useEffect(() => {
    if (!isStaff) return;

    if (activeTab === 'stats') {
      fetchStats();
    } else if (activeTab === 'orders') {
      fetchOrders();
    } else if (activeTab === 'products') {
      fetchProducts();
      if (categories.length === 0) fetchCategories();
      if (brands.length === 0) fetchBrands();
    } else if (activeTab === 'variants') {
      if (products.length === 0) fetchProducts();
    } else if (activeTab === 'categories') {
      fetchCategories();
    } else if (activeTab === 'brands') {
      fetchBrands();
    } else if (activeTab === 'coupons') {
      fetchCoupons();
    } else if (activeTab === 'slides') {
      if (products.length === 0) fetchProducts();
    }
  }, [activeTab, isStaff, fetchStats, fetchOrders, fetchProducts, fetchCategories, fetchBrands, fetchCoupons, categories.length, brands.length, products.length]);

  const handleUpdateStatus = async (orderId, newStatus, paymentStatus) => {
    try {
      const res = await orderApi.updateOrderStatus(orderId, newStatus, paymentStatus);
      if (res.success) {
        toast.success(paymentStatus === 'paid' ? 'Đã ghi nhận thu tiền COD' : `Đã cập nhật trạng thái đơn: ${getOrderStatusText(newStatus)?.label || newStatus}`);
        fetchOrders();
        fetchStats();
      }
    } catch (err) {
      toast.error(err.message || 'Lỗi cập nhật trạng thái');
    }
  };

  const handleDeleteProduct = async (id, hardDelete = false) => {
    const confirmMsg = hardDelete
      ? 'CẢNH BÁO NGUY HIỂM: Bạn có chắc chắn muốn XÓA VĨNH VIỄN sản phẩm này khỏi cơ sở dữ liệu không?\n\n- Thao tác này không thể hoàn tác.\n- Nếu sản phẩm đã phát sinh đơn hàng hoặc phiếu nhập kho, hệ thống sẽ chặn xóa để bảo vệ dữ liệu khóa ngoại.'
      : 'Bạn có chắc chắn muốn chuyển sản phẩm này sang trạng thái "Lưu trữ" (ẩn khỏi danh sách kinh doanh)?';

    if (!window.confirm(confirmMsg)) return;

    try {
      const res = await productApi.deleteProduct(id, hardDelete);
      if (res.success) {
        toast.success(
          hardDelete ? 'Đã xóa vĩnh viễn sản phẩm thành công!' : 'Đã chuyển sản phẩm vào Lưu trữ (archived)!'
        );
        fetchProducts();
        fetchStats();
      }
    } catch (err) {
      toast.error(err.message || (hardDelete ? 'Lỗi khi xóa vĩnh viễn sản phẩm' : 'Lỗi khi lưu trữ sản phẩm'));
    }
  };

  const handleCreateProduct = async (e) => {
    e.preventDefault();
    if (!newProdName || !newProdCatId || !newProdBrandId || !newVariantPrice) {
      return toast.warning('Vui lòng điền đủ các thông tin bắt buộc!');
    }
    setSubmittingProduct(true);
    try {
      const defaultThumb = 'https://images.unsplash.com/photo-1615663245857-ac93bb7c39e7?auto=format&fit=crop&w=800&q=80';
      const res = await productApi.createProduct({
        category_id: parseInt(newProdCatId),
        brand_id: parseInt(newProdBrandId),
        product_name: newProdName.trim(),
        description: newProdDesc.trim(),
        status: 'draft',
        thumbnail_url: newProdThumb.trim() || newProdImages[0] || newVariantImages[0] || defaultThumb,
        images: newProdImages,
        variants: [{
          sku: newVariantSku.trim() || generateSku(newProdName, newVariantName),
          variant_name: newVariantName.trim() || 'Bản Tiêu Chuẩn',
          price: parseFloat(newVariantPrice),
          sale_price: newVariantSalePrice ? parseFloat(newVariantSalePrice) : parseFloat(newVariantPrice),
          stock: 0,
          warranty_months: parseInt(newVariantWarranty) || 24,
          specifications: { 'Bảo hành': `${parseInt(newVariantWarranty) || 24} tháng`, 'Tình trạng': 'Mới 100% fullbox' },
          images: newVariantImages,
        }],
      });
      if (res.success) {
        toast.success('Thêm sản phẩm mới thành công!');
        setShowAddProductModal(false);
        setNewProdName(''); setNewProdDesc(''); setNewProdThumb(''); setNewProdImages([]);
        setNewVariantSku(''); setNewVariantName(''); setNewVariantPrice(''); setNewVariantSalePrice(''); setNewVariantImages([]);
        setNewVariantWarranty('24');
        fetchProducts();
      }
    } catch (err) {
      toast.error(err.message || 'Lỗi tạo sản phẩm mới');
    } finally {
      setSubmittingProduct(false);
    }
  };

  const handleUpdateProduct = async (id, payload) => {
    try {
      const res = await productApi.updateProduct(id, payload);
      if (res.success) {
        toast.success('Cập nhật sản phẩm thành công!');
        setEditingProduct(null);
        fetchProducts();
        return true;
      }
    } catch (err) {
      toast.error(err.message || 'Lỗi cập nhật sản phẩm');
      return false;
    }
  };

  const handleQuickUpdateStatus = async (productId, targetStatus) => {
    try {
      const res = await productApi.updateProduct(productId, { status: targetStatus });
      if (res.success) {
        const statusMap = {
          active: 'Đang kinh doanh',
          draft: 'Bản nháp',
          inactive: 'Tạm ngưng bán',
          archived: 'Lưu trữ',
        };
        toast.success(`Đã cập nhật trạng thái sang "${statusMap[targetStatus] || targetStatus}"!`);
        fetchProducts();
        return true;
      }
    } catch (err) {
      toast.error(err.message || 'Lỗi cập nhật trạng thái');
      return false;
    }
  };

  const handleManageVariants = (productId) => {
    setTargetVariantProductId(productId);
    handleTabChange('variants');
  };

  const handleGoToInventoryImport = (productOrVariant) => {
    setTargetImportVariant(productOrVariant);
    handleTabChange('inventory');
  };

  const handleCreateCoupon = async (e, conditions = {}) => {
    e.preventDefault();
    if (!newCouponCode || !newDiscountVal) return;
    if (newStartDate && newEndDate && new Date(newStartDate) > new Date(newEndDate)) {
      return toast.warning('Ngày kết thúc phải sau hoặc bằng ngày bắt đầu!');
    }
    try {
      const res = await couponApi.createCoupon({
        ...conditions,
        coupon_code: newCouponCode.trim().toUpperCase(),
        discount_type: newDiscountType,
        discount_value: parseFloat(newDiscountVal),
        usage_limit: newUsageLimit !== '' ? parseInt(newUsageLimit) : undefined,
        start_date: newStartDate || undefined,
        end_date: newEndDate || undefined,
      });
      if (res.success) {
        toast.success(`Đã tạo mã ${newCouponCode.toUpperCase()}!`);
        setNewCouponCode(''); setNewDiscountVal(''); setNewUsageLimit(''); setNewStartDate(''); setNewEndDate('');
        fetchCoupons();
        return true;
      }
    } catch (err) {
      toast.error(err.message || 'Lỗi tạo mã giảm giá');
    }
  };

  const handleUpdateCoupon = async (id, data) => {
    try {
      const res = await couponApi.updateCoupon(id, data);
      if (res.success) {
        toast.success('Cập nhật mã giảm giá thành công!');
        fetchCoupons();
        return true;
      }
    } catch (err) {
      toast.error(err.message || 'Lỗi cập nhật mã giảm giá');
      return false;
    }
  };

  const handleDeleteCoupon = async (id) => {
    if (!window.confirm('Bạn có chắc chắn muốn xóa mã giảm giá này?')) return;
    try {
      const res = await couponApi.deleteCoupon(id);
      if (res.success) {
        toast.success(res.message || 'Đã xóa mã voucher thành công');
        fetchCoupons();
      }
    } catch (err) {
      toast.error(err.message || 'Lỗi xóa voucher');
    }
  };

  if (!isStaff) {
    return (
      <Container maxWidth="sm" sx={{ py: 10, textAlign: 'center' }}>
        <SecurityOutlinedIcon sx={{ fontSize: 56, color: 'error.main', mb: 2 }} />
        <Typography variant="h4" fontWeight={900}>Quyền truy cập bị từ chối</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1, mb: 2.5 }}>
          Trang này chỉ dành cho Quản trị viên (Admin) và Nhân viên (Staff).
        </Typography>
        <Button variant="contained" onClick={() => onNavigate('home')}>Quay lại trang chủ</Button>
      </Container>
    );
  }

  const navBtnSx = (active) => ({
    flexGrow: 0,
    borderRadius: '8px',
    mb: 0.4,
    px: 1.25,
    py: 0.75,
    color: active ? '#FFFFFF' : '#64748B',
    background: active ? 'linear-gradient(135deg, #EF4444 0%, #DC2626 100%)' : 'transparent',
    boxShadow: active ? '0 4px 10px rgba(220, 38, 38, 0.25)' : 'none',
    '&:hover': {
      background: active ? 'linear-gradient(135deg, #EF4444 0%, #DC2626 100%)' : '#F8FAFC',
      color: active ? '#FFFFFF' : '#1E293B',
    },
    '& .MuiListItemIcon-root': { color: active ? '#FFFFFF' : 'inherit', minWidth: 26 },
  });

  const renderGroupTitle = (title) => (
    <Typography sx={{ fontSize: 10, fontWeight: 700, color: '#94A3B8', letterSpacing: '0.8px', textTransform: 'uppercase', mt: 1.5, mb: 0.5, px: 0.75 }}>
      {title}
    </Typography>
  );

  const renderNavBtn = (id, label, icon, onClickOverride, extra) => {
    const active = activeTab === id;
    return (
      <ListItemButton key={id} sx={navBtnSx(active)} onClick={onClickOverride || (() => handleTabChange(id))}>
        {icon && <ListItemIcon>{icon}</ListItemIcon>}
        <ListItemText
          primary={label}
          primaryTypographyProps={{ fontSize: 12.5, fontWeight: active ? 700 : 600, noWrap: true }}
        />
        {extra}
      </ListItemButton>
    );
  };

  const iconPillSx = { width: 34, height: 34, bgcolor: '#FFFFFF', border: '1px solid #EEF2F6', color: '#64748B' };

  const sidebarContent = (
    <>
      <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center', px: 0.75, pb: 2 }}>
        <Box
          sx={{
            width: 32,
            height: 32,
            borderRadius: '8px',
            background: 'linear-gradient(135deg, #EF4444 0%, #DC2626 100%)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#FFFFFF',
            boxShadow: '0 4px 12px rgba(220, 38, 38, 0.3)',
          }}
        >
          <FlagOutlinedIcon sx={{ fontSize: 18 }} />
        </Box>
        <Typography sx={{ fontSize: 17, fontWeight: 800, color: '#1E293B', letterSpacing: '-0.3px' }}>
          GearK DashBoard
        </Typography>
      </Stack>

      <Box sx={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
        {renderNavBtn('stats', 'Tổng quan (Dashboard)', <HomeOutlinedIcon sx={{ fontSize: 18 }} />)}

        {renderGroupTitle('BÁN HÀNG & ĐƠN HÀNG')}
        {renderNavBtn('orders', 'Đơn hàng (Orders)', <ConfirmationNumberOutlinedIcon sx={{ fontSize: 18 }} />)}
        {renderNavBtn('warranties', 'Quản lý Bảo hành', <VerifiedUserOutlinedIcon sx={{ fontSize: 18 }} />)}
        {renderNavBtn(
          'users',
          'Nhân sự & Khách hàng',
          <PeopleOutlinedIcon sx={{ fontSize: 18 }} />,
          () => isAdmin ? handleTabChange('users') : toast.warning('Chỉ Quản trị viên (Admin) mới có quyền truy cập mục quản lý nhân sự & phân quyền!'),
          !isAdmin && <Chip label="Admin" size="small" sx={{ height: 18, fontSize: 10, bgcolor: '#F1F5F9', color: '#94A3B8' }} />
        )}
        {renderNavBtn('reviews', 'Đánh giá sản phẩm', <RateReviewOutlinedIcon sx={{ fontSize: 18 }} />)}

        {renderGroupTitle('SẢN PHẨM & KHO HÀNG')}
        {renderNavBtn('inventory', 'Quản lý Tồn kho', <GridViewOutlinedIcon sx={{ fontSize: 18 }} />)}

        <ListItemButton
          sx={navBtnSx(['products', 'variants', 'categories', 'brands'].includes(activeTab))}
          onClick={() => {
            setProductsMenuOpen(!productsMenuOpen);
            if (!['products', 'variants', 'categories', 'brands'].includes(activeTab)) handleTabChange('products');
          }}
        >
          <ListItemIcon><DescriptionOutlinedIcon sx={{ fontSize: 18 }} /></ListItemIcon>
          <ListItemText primary="Quản lý Sản phẩm" primaryTypographyProps={{ fontSize: 12.5, fontWeight: 600, noWrap: true }} />
          {productsMenuOpen ? <ExpandLessIcon sx={{ fontSize: 16 }} /> : <ExpandMoreIcon sx={{ fontSize: 16 }} />}
        </ListItemButton>

        <Collapse in={productsMenuOpen} timeout="auto" unmountOnExit>
          <Stack sx={{ pl: 1.25, mb: 0.5, ml: 1.5, borderLeft: '2px solid #E2E8F0' }}>
            {[
              { id: 'products', label: 'Danh sách sản phẩm' },
              { id: 'variants', label: 'Phiên bản / Biến thể' },
              { id: 'categories', label: 'Danh mục sản phẩm' },
              { id: 'brands', label: 'Thương hiệu sản phẩm' },
            ].map((sub) => {
              const subActive = activeTab === sub.id;
              return (
                <ListItemButton
                  key={sub.id}
                  onClick={() => handleTabChange(sub.id)}
                  sx={{
                    flexGrow: 0,
                    py: 0.6,
                    px: 1.25,
                    borderRadius: '6px',
                    color: subActive ? '#DC2626' : '#64748B',
                    bgcolor: subActive ? '#FEE2E2' : 'transparent',
                    '&:hover': { color: '#DC2626', bgcolor: '#FEF2F2' },
                  }}
                >
                  <ListItemText primary={sub.label} primaryTypographyProps={{ fontSize: 12, fontWeight: subActive ? 700 : 600 }} />
                </ListItemButton>
              );
            })}
          </Stack>
        </Collapse>
        {renderNavBtn('coupons', 'Mã giảm giá (Coupons)', <CreditCardOutlinedIcon sx={{ fontSize: 18 }} />)}

        {renderGroupTitle('HỆ THỐNG')}
        {renderNavBtn('slides', 'Slide Banner Trang Chủ', <ViewCarouselOutlinedIcon sx={{ fontSize: 18 }} />)}
        {renderNavBtn(
          'chatbot',
          'AI Chatbot Tư Vấn',
          <SmartToyIcon sx={{ fontSize: 18 }} />,
          () => isAdmin ? handleTabChange('chatbot') : toast.warning('Chỉ Quản trị viên (Admin) mới có quyền bật/tắt và cấu hình AI Chatbot!'),
          !isAdmin && <Chip label="Admin" size="small" sx={{ height: 18, fontSize: 10, bgcolor: '#F1F5F9', color: '#94A3B8' }} />
        )}
        {renderNavBtn('login', 'Login', <LockOutlinedIcon sx={{ fontSize: 18 }} />, () => { setMobileSidebarOpen(false); onNavigate('home'); })}

        <ListItemButton
          onClick={() => { setMobileSidebarOpen(false); onNavigate('home'); }}
          sx={{ ...navBtnSx(false), mt: 'auto', color: '#DC2626', '&:hover': { bgcolor: '#FEF2F2', color: '#DC2626' } }}
        >
          <ListItemIcon sx={{ color: '#DC2626 !important', minWidth: 26 }}>
            <ChevronLeftIcon sx={{ fontSize: 18 }} />
          </ListItemIcon>
          <ListItemText primary="Về Storefront" primaryTypographyProps={{ fontSize: 12.5, fontWeight: 600 }} />
        </ListItemButton>
      </Box>
    </>
  );

  return (
    <Box
      sx={{
        display: 'flex',
        minHeight: '100vh',
        bgcolor: '#F4F7FD',
        color: '#1E293B',
        zoom: isMobileAdmin ? 1 : uiScale, // Khóa tỉ lệ về 100% trên mobile (< md) để không vỡ khung
      }}
    >
      {/* Mobile Temporary Sidebar Drawer (< md) */}
      <Drawer
        variant="temporary"
        open={mobileSidebarOpen}
        onClose={() => setMobileSidebarOpen(false)}
        ModalProps={{ keepMounted: true }}
        sx={{ display: { xs: 'block', md: 'none' } }}
        slotProps={{
          paper: {
            sx: {
              width: 250,
              p: '16px 12px',
              display: 'flex',
              flexDirection: 'column',
              bgcolor: '#FFFFFF',
            },
          },
        }}
      >
        {sidebarContent}
      </Drawer>

      {/* Desktop Fixed Sidebar (md+) */}
      <Box
        component="aside"
        sx={{
          width: 210,
          bgcolor: '#FFFFFF',
          borderRight: '1px solid #E2E8F0',
          display: { xs: 'none', md: 'flex' },
          flexDirection: 'column',
          p: '16px 12px',
          flexShrink: 0,
        }}
      >
        {sidebarContent}
      </Box>

      {/* Main Content */}
      <Box sx={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, overflowX: 'hidden', overflowY: 'auto' }}>
        <Stack component="header" direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', px: { xs: 1.5, sm: 2.5, md: 3 }, py: 1.5, gap: 1.5 }}>
          <Stack direction="row" sx={{ alignItems: 'center' }} spacing={1.25}>
            <IconButton
              onClick={() => setMobileSidebarOpen(true)}
              aria-label="Mở menu quản trị"
              sx={{
                display: { xs: 'inline-flex', md: 'none' },
                bgcolor: '#FFFFFF',
                border: '1px solid #E2E8F0',
                borderRadius: 2,
                p: 0.85,
              }}
            >
              <MenuIcon sx={{ fontSize: 20, color: '#1E293B' }} />
            </IconButton>

            {/* Điều khiển tỉ lệ hiển thị Dashboard (Chỉ hiển thị trên Desktop md+) */}
            <Paper
              elevation={0}
              sx={{
                px: 1.25,
                py: 0.35,
                borderRadius: 5,
                border: '1px solid #EEF2F6',
                display: { xs: 'none', md: 'flex' },
                alignItems: 'center',
                gap: 0.5,
                bgcolor: '#FFFFFF',
              }}
            >
              <Typography sx={{ fontSize: 11, fontWeight: 700, color: '#94A3B8', mr: 0.25 }}>
                Tỉ lệ:
              </Typography>
              {[
                { label: '80%', value: '0.8', title: 'Giảm 20% (Khuyên dùng)' },
                { label: '90%', value: '0.9', title: 'Giảm 10%' },
                { label: '100%', value: '1.0', title: 'Mặc định' },
              ].map((item) => (
                <Button
                  key={item.value}
                  size="small"
                  onClick={() => handleScaleChange(item.value)}
                  title={item.title}
                  sx={{
                    minWidth: 'auto',
                    px: 0.75,
                    py: 0.2,
                    fontSize: 10.5,
                    fontWeight: uiScale === item.value ? 800 : 600,
                    borderRadius: 3,
                    color: uiScale === item.value ? '#FFFFFF' : '#64748B',
                    bgcolor: uiScale === item.value ? '#DC2626' : 'transparent',
                    '&:hover': {
                      bgcolor: uiScale === item.value ? '#B91C1C' : '#F1F5F9',
                    },
                  }}
                >
                  {item.label}
                </Button>
              ))}
            </Paper>
          </Stack>
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center', ml: 'auto', cursor: 'pointer' }}>
            <Typography sx={{ fontSize: 12.5, fontWeight: 600, color: '#475569' }}>
              Hello, <strong>{user?.full_name || 'Jason Doe'}</strong>
            </Typography>
          </Stack>
        </Stack>

        <Box sx={{ px: { xs: 1.5, sm: 2.5, md: 3 }, pb: 4 }}>
          <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', mb: 2.5 }}>
            <Box>
              <Typography sx={{ fontSize: 20, fontWeight: 800, color: '#1E293B', letterSpacing: '-0.3px' }}>
                 {user?.full_name ? user.full_name.split(' ').slice(-1)[0] : 'Jason'}!
              </Typography>
              <Typography sx={{ fontSize: 12, fontWeight: 600, color: '#94A3B8', mt: 0.25 }}>Dashboard</Typography>
            </Box>
          </Stack>

          {activeTab === 'stats' && <StatsTab stats={stats} loadingStats={loadingStats} formatPrice={formatPrice} formatDate={formatDate} getOrderStatusText={getOrderStatusText} Icons={Icons} />}
          {activeTab === 'orders' && <OrdersTab orders={orders} orderFilter={orderFilter} setOrderFilter={setOrderFilter} fetchOrders={fetchOrders} handleUpdateStatus={handleUpdateStatus} formatPrice={formatPrice} getOrderStatusText={getOrderStatusText} />}
          {activeTab === 'products' && (
            <ProductsTab
              products={products}
              setShowAddProductModal={setShowAddProductModal}
              onNavigate={onNavigate}
              formatPrice={formatPrice}
              isAdmin={isAdmin}
              handleDeleteProduct={handleDeleteProduct}
              onEditProduct={setEditingProduct}
              onManageVariants={handleManageVariants}
              onUpdateStatus={handleQuickUpdateStatus}
              onGoToInventory={(prod) => handleGoToInventoryImport(prod)}
              Icons={Icons}
            />
          )}
          {activeTab === 'categories' && <CategoriesTab categories={categories} fetchCategories={fetchCategories} isAdmin={isAdmin} Icons={Icons} />}
          {activeTab === 'brands' && <BrandsTab brands={brands} fetchBrands={fetchBrands} isAdmin={isAdmin} Icons={Icons} />}
          {activeTab === 'variants' && <VariantsTab products={products} formatPrice={formatPrice} isAdmin={isAdmin} Icons={Icons} onNavigate={onNavigate} targetProductId={targetVariantProductId} />}
          {activeTab === 'coupons' && (
            <CouponsTab
              coupons={coupons} newCouponCode={newCouponCode} setNewCouponCode={setNewCouponCode}
              newDiscountType={newDiscountType} setNewDiscountType={setNewDiscountType}
              newDiscountVal={newDiscountVal} setNewDiscountVal={setNewDiscountVal}
              newUsageLimit={newUsageLimit} setNewUsageLimit={setNewUsageLimit}
              newStartDate={newStartDate} setNewStartDate={setNewStartDate}
              newEndDate={newEndDate} setNewEndDate={setNewEndDate}
              handleCreateCoupon={handleCreateCoupon} handleUpdateCoupon={handleUpdateCoupon}
              formatPrice={formatPrice} formatDate={formatDate} isAdmin={isAdmin}
              handleDeleteCoupon={handleDeleteCoupon} Icons={Icons}
            />
          )}
          {activeTab === 'inventory' && (
            <InventoryTab
              Icons={Icons}
              initialImportTarget={targetImportVariant}
              onClearImportTarget={() => setTargetImportVariant(null)}
            />
          )}
          {activeTab === 'users' && <UsersTab user={user} isAdmin={isAdmin} toast={toast} Icons={Icons} />}
          {activeTab === 'reviews' && <ReviewsTab isAdmin={isAdmin} formatPrice={formatPrice} />}
          {activeTab === 'warranties' && <WarrantyTab isAdmin={isAdmin} formatPrice={formatPrice} Icons={Icons} />}
          {activeTab === 'slides' && <SlidesTab products={products} onNavigate={onNavigate} />}
          {activeTab === 'chatbot' && isAdmin && <ChatbotTab toast={toast} onNavigate={onNavigate} />}
        </Box>
      </Box>

      <AddProductModal
        showAddProductModal={showAddProductModal} setShowAddProductModal={setShowAddProductModal}
        handleCreateProduct={handleCreateProduct} submittingProduct={submittingProduct}
        newProdName={newProdName} setNewProdName={setNewProdName}
        newProdCatId={newProdCatId} setNewProdCatId={setNewProdCatId} categories={categories}
        newProdBrandId={newProdBrandId} setNewProdBrandId={setNewProdBrandId} brands={brands}
        newProdDesc={newProdDesc} setNewProdDesc={setNewProdDesc}
        newProdThumb={newProdThumb} setNewProdThumb={setNewProdThumb}
        newProdImages={newProdImages} setNewProdImages={setNewProdImages}
        newVariantName={newVariantName} setNewVariantName={setNewVariantName}
        newVariantSku={newVariantSku} setNewVariantSku={setNewVariantSku}
        newVariantPrice={newVariantPrice} setNewVariantPrice={setNewVariantPrice}
        newVariantSalePrice={newVariantSalePrice} setNewVariantSalePrice={setNewVariantSalePrice}
        newVariantWarranty={newVariantWarranty} setNewVariantWarranty={setNewVariantWarranty}
        newVariantStock={newVariantStock} setNewVariantStock={setNewVariantStock}
        newVariantImages={newVariantImages} setNewVariantImages={setNewVariantImages}
        Icons={Icons}
      />

      <EditProductModal
        editingProduct={editingProduct} setEditingProduct={setEditingProduct}
        categories={categories} brands={brands}
        handleUpdateProduct={handleUpdateProduct} onManageVariants={handleManageVariants}
        Icons={Icons}
      />
    </Box>
  );
};

export default AdminDashboardPage;
