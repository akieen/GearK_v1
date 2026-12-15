import React, { useState, useEffect, Suspense, lazy } from 'react';
import Box from '@mui/material/Box';
import { ToastProvider } from './context/ToastContext';
import { AuthProvider } from './context/AuthContext';
import { CartProvider } from './context/CartContext';
import { CompareProvider } from './context/CompareContext';
import { Header } from './components/common/Header';
import { Footer } from './components/common/Footer';
import { CartDrawer } from './components/common/CartDrawer';
import { AuthModal } from './components/auth/AuthModal';
import { ToastContainer } from './components/common/ToastContainer';
import { CompareFloatingBar } from './components/compare/CompareFloatingBar';
import { GearAdvisorChatbot } from './components/chat/GearAdvisorChatbot';
import { SystemNoticeModal } from './components/common/SystemNoticeModal';
import { LoadingSpinner } from './components/ui/LoadingSpinner';

// Eagerly load HomePage for instant First Contentful Paint; lazy-load secondary & heavy Admin bundles
import { HomePage } from './pages/HomePage';

const ProductsPage = lazy(() => import('./pages/ProductsPage'));
const ProductDetailPage = lazy(() => import('./pages/ProductDetailPage'));
const ComparePage = lazy(() => import('./pages/ComparePage'));
const SetupBuilderPage = lazy(() => import('./pages/SetupBuilderPage'));
const PcBuilderPage = lazy(() => import('./pages/PcBuilderPage'));
const CartPage = lazy(() => import('./pages/CartPage'));
const CheckoutPage = lazy(() => import('./pages/CheckoutPage'));
const OrderSuccessPage = lazy(() => import('./pages/OrderSuccessPage'));
const MyOrdersPage = lazy(() => import('./pages/MyOrdersPage'));
const WishlistPage = lazy(() => import('./pages/WishlistPage'));
const ProfilePage = lazy(() => import('./pages/ProfilePage'));
const ChangePasswordPage = lazy(() => import('./pages/ChangePasswordPage'));
const AdminDashboardPage = lazy(() => import('./pages/AdminDashboardPage'));
const VNPayReturnPage = lazy(() => import('./pages/VNPayReturnPage'));

// APIs & SEO helper
import { productApi } from './api/productApi';
import { categoryApi, brandApi } from './api/categoryApi';
import { updatePageSeo } from './utils/seo';

// Chuẩn hóa đường dẫn thành Clean URL (vd: "product/abc" -> "/product/abc", "home" -> "/")
const normalizeToCleanUrl = (rawPath) => {
  let cleaned = String(rawPath || '').trim().replace(/^#\/?/, '').replace(/^\/+/, '');
  if (!cleaned || cleaned === 'home') return '/';
  if (cleaned.startsWith('home?')) return `/${cleaned.slice(4)}`;
  return `/${cleaned}`;
};

// Đọc URL hiện tại (hỗ trợ tự động nâng cấp link Hash cũ #/... sang Clean URL /...)
const getInitialRawUrl = () => {
  if (typeof window === 'undefined') return '/';
  if (window.location.hash && window.location.hash.length > 1) {
    const migrated = normalizeToCleanUrl(window.location.hash);
    window.history.replaceState({}, '', migrated);
    return migrated;
  }
  return `${window.location.pathname || '/'}${window.location.search || ''}`;
};

// Phân tích Clean URL hoặc chuỗi điều hướng thành { route, params }
const parseRoute = (pathInput) => {
  const target =
    pathInput !== undefined && pathInput !== null
      ? String(pathInput)
      : getInitialRawUrl();

  let cleanPath = target.replace(/^#\/?/, '').replace(/^\/+/, '').trim();
  let queryString = '';

  if (cleanPath.includes('?')) {
    const idx = cleanPath.indexOf('?');
    queryString = cleanPath.slice(idx + 1);
    cleanPath = cleanPath.slice(0, idx);
  } else if (
    pathInput === undefined &&
    typeof window !== 'undefined' &&
    window.location.search
  ) {
    queryString = window.location.search.replace(/^\?/, '');
  }

  cleanPath = cleanPath.replace(/\/+$/, '');

  const params = {};
  const sp = new URLSearchParams(queryString);
  sp.forEach((val, key) => {
    params[key] = val;
  });

  if (cleanPath.startsWith('product/')) {
    const slug = decodeURIComponent(cleanPath.replace(/^product\//, ''));
    return { route: 'product-detail', params: { slug, ...params } };
  } else if (cleanPath.startsWith('order-success/')) {
    const code = decodeURIComponent(cleanPath.replace(/^order-success\//, ''));
    return { route: 'order-success', params: { orderCode: code, ...params } };
  } else if (cleanPath.startsWith('vnpay_return') || cleanPath.startsWith('vnpay-return')) {
    return { route: 'vnpay-return', params };
  } else if (cleanPath === 'admin' || cleanPath.startsWith('admin/')) {
    const adminTab = cleanPath.replace(/^admin\/?/, '').trim();
    return { route: 'admin', params: { adminTab, ...params } };
  } else if (cleanPath === 'change-password' || cleanPath === 'doi-mat-khau') {
    return { route: 'change-password', params };
  } else if (cleanPath === 'compare') {
    return { route: 'compare', params };
  } else if (cleanPath === 'build-pc' && !params.build) {
    return { route: 'build-pc', params };
  } else if (cleanPath === 'setup-builder' || cleanPath === 'build-pc' || cleanPath === 'build-gear') {
    return { route: 'setup-builder', params };
  }

  return { route: cleanPath || 'home', params };
};

const ROUTE_SEO_DEFAULTS = {
  home: {
    title: 'GearK - Gaming E-Commerce | Hi-End PC & Gaming Gear Chính Hãng',
    description:
      'Hệ thống bán lẻ máy tính, linh kiện PC và Gaming Gear chính hãng hàng đầu Việt Nam. Giao nhanh 2h, trả góp 0%, bảo hành 1 đổi 1.',
  },
  products: {
    title: 'Danh Mục Sản Phẩm Gaming Gear & Linh Kiện | GearK',
    description: 'Khám phá trọn bộ bàn phím cơ, chuột gaming, tai nghe eSports, màn hình tần số quét cao chính hãng tại GearK.',
  },
  'build-pc': {
    title: 'Build PC · Kiểm tra tương thích linh kiện | GearK',
    description: 'Chọn linh kiện PC và kiểm tra tương thích theo thông số đã xác minh.',
  },
  cart: {
    title: 'Giỏ Hàng Của Bạn | GearK',
  },
  checkout: {
    title: 'Thanh Toán Đơn Hàng | GearK',
  },
  wishlist: {
    title: 'Danh Sách Sản Phẩm Yêu Thích | GearK',
  },
  'my-orders': {
    title: 'Lịch Sử Đơn Hàng & Bảo Hành | GearK',
  },
  profile: {
    title: 'Thông Tin Tài Khoản | GearK',
  },
  admin: {
    title: 'Hệ Thống Quản Trị GearK Admin',
  },
};

function AppContent() {
  const initialParsed = parseRoute();
  const [currentRoute, setCurrentRoute] = useState(initialParsed.route);
  const [routeParams, setRouteParams] = useState(initialParsed.params);
  const [lastOrderData, setLastOrderData] = useState(null);

  // Global store data
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [brands, setBrands] = useState([]);

  useEffect(() => {
    if ('scrollRestoration' in window.history) {
      window.history.scrollRestoration = 'manual';
    }
    window.scrollTo(0, 0);
  }, []);

  // Cập nhật cuộn trang & thẻ SEO mặc định cho các trang cấp cao (trang chi tiết sản phẩm/compare/setup-builder tự cập nhật chi tiết hơn)
  useEffect(() => {
    window.scrollTo(0, 0);
    if (!['product-detail', 'compare', 'setup-builder'].includes(currentRoute)) {
      const seoMeta = ROUTE_SEO_DEFAULTS[currentRoute] || ROUTE_SEO_DEFAULTS.home;
      updatePageSeo(seoMeta);
    }
  }, [currentRoute]);

  // Lắng nghe nút Back/Forward của trình duyệt (Clean URL popstate + fallback hashchange cho link cũ)
  useEffect(() => {
    const syncFromBrowserLocation = () => {
      const { route, params } = parseRoute();
      setCurrentRoute(route);
      setRouteParams(params);
    };

    window.addEventListener('popstate', syncFromBrowserLocation);
    window.addEventListener('hashchange', syncFromBrowserLocation);
    return () => {
      window.removeEventListener('popstate', syncFromBrowserLocation);
      window.removeEventListener('hashchange', syncFromBrowserLocation);
    };
  }, []);

  const isAdminRoute = currentRoute === 'admin' || currentRoute.startsWith('admin');

  // Fetch initial data for Storefront only
  useEffect(() => {
    const loadInitialData = async () => {
      try {
        const [prodRes, catRes, brandRes] = await Promise.all([
          productApi.getProducts({ limit: 12 }),
          categoryApi.getCategories(),
          brandApi.getBrands(),
        ]);
        if (prodRes.success && prodRes.data) {
          setProducts(prodRes.data.items || []);
        }
        if (catRes.success && catRes.data) {
          setCategories(catRes.data || []);
        }
        if (brandRes.success && brandRes.data) {
          setBrands(brandRes.data || []);
        }
      } catch (err) {
        console.error('Lỗi nạp dữ liệu ban đầu:', err);
      }
    };

    if (!isAdminRoute) {
      loadInitialData();
    }
  }, [isAdminRoute]);

  // Clean URL Navigation (HTML5 History pushState)
  const navigate = (path, updateHistory = true) => {
    window.scrollTo({ top: 0, behavior: 'smooth' });

    const { route, params } = parseRoute(path);
    setCurrentRoute(route);
    setRouteParams(params);

    if (updateHistory && typeof window !== 'undefined') {
      const cleanUrl = normalizeToCleanUrl(path);
      const currentUrl = `${window.location.pathname}${window.location.search}`;
      if (cleanUrl !== currentUrl) {
        window.history.pushState({}, '', cleanUrl);
      }
    }
  };

  return (
    <>
      {!isAdminRoute && (
        <Header
          onNavigate={navigate}
          currentRoute={currentRoute}
          categories={categories}
        />
      )}

      <Box component="main" sx={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
        <Suspense fallback={<LoadingSpinner message="Đang tải trang..." minHeight={380} />}>
          {currentRoute === 'home' && (
            <HomePage
              products={products}
              categories={categories}
              brands={brands}
              onNavigate={navigate}
            />
          )}

          {currentRoute === 'products' && (
            <ProductsPage
              initialCategory={routeParams.category || ''}
              initialBrand={routeParams.brand || ''}
              initialSearch={routeParams.search || ''}
              categories={categories}
              brands={brands}
              onNavigate={navigate}
            />
          )}

          {currentRoute === 'product-detail' && (
            <ProductDetailPage
              slug={routeParams.slug}
              onNavigate={navigate}
            />
          )}

          {currentRoute === 'compare' && (
            <ComparePage
              initialIds={routeParams.ids || ''}
              onNavigate={navigate}
            />
          )}

          {currentRoute === 'setup-builder' && (
            <SetupBuilderPage
              initialBuild={routeParams.build || ''}
              onNavigate={navigate}
            />
          )}

          {currentRoute === 'build-pc' && <PcBuilderPage initialBuild={routeParams.pc || ''} onNavigate={navigate} />}

          {currentRoute === 'cart' && (
            <CartPage onNavigate={navigate} />
          )}

          {currentRoute === 'checkout' && (
            <CheckoutPage
              onNavigate={navigate}
              onOrderCompleted={(data) => setLastOrderData(data)}
              initialCoupon={routeParams.coupon}
            />
          )}

          {currentRoute === 'order-success' && (
            <OrderSuccessPage
              orderCode={routeParams.orderCode}
              orderData={lastOrderData}
              onNavigate={navigate}
            />
          )}

          {currentRoute === 'vnpay-return' && (
            <VNPayReturnPage
              params={routeParams}
              onNavigate={navigate}
            />
          )}

          {currentRoute === 'my-orders' && (
            <MyOrdersPage onNavigate={navigate} />
          )}

          {currentRoute === 'wishlist' && (
            <WishlistPage onNavigate={navigate} />
          )}

          {currentRoute === 'profile' && (
            <ProfilePage onNavigate={navigate} />
          )}

          {currentRoute === 'change-password' && (
            <ChangePasswordPage onNavigate={navigate} />
          )}

          {currentRoute === 'admin' && (
            <AdminDashboardPage
              onNavigate={navigate}
              currentTab={routeParams.adminTab}
            />
          )}
        </Suspense>
      </Box>

      {!isAdminRoute && <Footer />}

      {/* Floating Gear Comparison Bar */}
      <CompareFloatingBar currentRoute={currentRoute} onNavigate={navigate} />

      {/* AI Gear Advisor Chatbot (chỉ hiển thị khi Admin bật) */}
      <GearAdvisorChatbot currentRoute={currentRoute} onNavigate={navigate} />

      {/* Global Modals & Drawers */}
      <CartDrawer onNavigate={navigate} />
      <AuthModal />
      <ToastContainer />
      <SystemNoticeModal />
    </>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <CartProvider>
          <CompareProvider>
            <AppContent />
          </CompareProvider>
        </CartProvider>
      </AuthProvider>
    </ToastProvider>
  );
}
