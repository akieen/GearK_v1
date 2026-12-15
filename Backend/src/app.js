const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
const path = require('path');
const fs = require('fs');
const prisma = require('./config/prisma');
const routes = require('./routes');
const { notFoundHandler, errorHandler } = require('./middlewares/errorHandler');

const app = express();
const { securityHeaders, corsOptions } = require('./middlewares/security');
app.disable('x-powered-by');
// Explicit trusted proxy addresses/subnets only. Never blindly trust forwarded IPs.
if (process.env.TRUST_PROXY) app.set('trust proxy', process.env.TRUST_PROXY.split(',').map((v) => v.trim()));
app.use(securityHeaders);

// Tắt hoàn toàn ETag để ngăn Express tự động trả về 304 Not Modified
app.set('etag', false);

// Every browser Origin must be listed, including same-origin/proxy deployments.
app.use(cors(corsOptions(process.env.CORS_ORIGINS)));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
morgan.token('safe-path', (req) => req.path);
morgan.token('request-id', (req) => req.requestId);
app.use(morgan(':request-id :method :safe-path :status :response-time ms'));

// Vô hiệu hóa cache cho toàn bộ API để mọi request GET luôn trả về 200 OK với dữ liệu mới nhất
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');
  next();
});

// Static files for uploaded images
const uploadsDir = path.join(__dirname, '../public/uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}
app.use('/uploads', express.static(uploadsDir));

// Main API routes
app.use('/api', routes);

// API Documentation / Info endpoint
app.get('/api-info', (req, res) => {
  res.json({
    name: 'GearK E-Commerce REST API',
    version: '1.0.0',
    description: 'Node.js Express API kết nối MySQL geark_db trên localhost:3306',
    health_check: '/api/health',
    endpoints: {
      auth: '/api/auth (register, login, profile, users)',
      categories: '/api/categories',
      brands: '/api/brands',
      products: '/api/products',
      cart: '/api/cart',
      orders: '/api/orders',
      reviews: '/api/reviews',
      coupons: '/api/coupons',
      addresses: '/api/addresses',
      wishlist: '/api/wishlist',
      dashboard: '/api/dashboard/stats'
    }
  });
});

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function resolveRouteSeoMeta(req) {
  const host = `${req.protocol}://${req.get('host')}`;
  const fullUrl = `${host}${req.originalUrl}`;
  const cleanPath = req.path.replace(/^\/+|\/+$/g, '');

  const defaultMeta = {
    title: 'GearK - Gaming E-Commerce | Hi-End PC & Gaming Gear Chính Hãng',
    description:
      'Hệ thống bán lẻ máy tính, linh kiện PC và Gaming Gear chính hãng hàng đầu Việt Nam. Giao nhanh 2h, bảo hành 1 đổi 1.',
    image: `${host}/og-geark-default.png`,
    url: fullUrl,
    type: 'website',
  };

  try {
    if (cleanPath.startsWith('product/')) {
      const slug = decodeURIComponent(cleanPath.slice('product/'.length));
      if (slug) {
        const prod = await prisma.product.findUnique({
          where: { slug },
          select: {
            product_name: true,
            description: true,
            thumbnail_url: true,
            brand: { select: { brand_name: true } },
            variants: { select: { price: true, sale_price: true }, orderBy: { price: 'asc' }, take: 3 },
          },
        });
        if (prod) {
          const minPrice = prod.variants.length
            ? Math.min(
                ...prod.variants.map((v) =>
                  v.sale_price !== null ? Number(v.sale_price) : Number(v.price)
                )
              )
            : 0;
          const priceLabel = minPrice > 0 ? `${minPrice.toLocaleString('vi-VN')}₫` : 'Liên hệ';
          const rawDesc = (prod.description || '').replace(/\s+/g, ' ').trim().slice(0, 150);
          return {
            title: `${prod.product_name} (${priceLabel}) | GearK Gaming Store`,
            description:
              rawDesc ||
              `Mua chính hãng ${prod.product_name} ${prod.brand?.brand_name ? `từ ${prod.brand.brand_name}` : ''} giá chỉ ${priceLabel} tại GearK.`,
            image: prod.thumbnail_url?.startsWith('http')
              ? prod.thumbnail_url
              : prod.thumbnail_url
              ? `${host}${prod.thumbnail_url}`
              : defaultMeta.image,
            url: fullUrl,
            type: 'product',
          };
        }
      }
    } else if (cleanPath === 'build-pc' && !req.query.build) {
      return { ...defaultMeta, title: 'Build PC · Kiểm tra tương thích linh kiện | GearK', description: 'Chọn linh kiện PC, xem ngân sách và kiểm tra tương thích theo thông số đã xác minh.' };
    } else if (cleanPath === 'setup-builder') {
      return {
        ...defaultMeta,
        title: 'Xây Dựng Góc Gaming & Build Combo Gear (-5%) | GearK',
        description:
          'Tự tay thiết kế trọn bộ Góc Gaming đồng bộ thương hiệu, kiểm soát ngân sách và nhận ngay ưu đãi giảm 5% Combo tại GearK.',
      };
    } else if (cleanPath === 'compare') {
      return {
        ...defaultMeta,
        title: 'So Sánh Thông Số Kỹ Thuật Gaming Gear | GearK',
        description:
          'Đối chiếu trực tiếp cảm biến, switch, trọng lượng, giá bán và thời hạn bảo hành giữa các mẫu Gaming Gear chính hãng.',
      };
    }
  } catch {
    // Fallback an toàn về defaultMeta nếu DB bận
  }

  return defaultMeta;
}

// Serve frontend static build if available (hỗ trợ cả Frontend/dist trên Linux case-sensitive và frontend/dist)
const candidateDistPaths = [
  path.join(__dirname, '../../Frontend/dist'),
  path.join(__dirname, '../../frontend/dist'),
];
const frontendDistPath = candidateDistPaths.find((p) => fs.existsSync(p));

if (frontendDistPath) {
  app.use(express.static(frontendDistPath, { index: false }));

  // SPA fallback cho Clean URL + Bơm động thẻ SEO / OpenGraph khi chia sẻ link Zalo, Facebook, Discord
  app.use(async (req, res, next) => {
    if (req.method === 'GET' && !req.path.startsWith('/api') && !req.path.startsWith('/uploads')) {
      const indexHtmlPath = path.join(frontendDistPath, 'index.html');
      if (!fs.existsSync(indexHtmlPath)) return next();

      try {
        let html = fs.readFileSync(indexHtmlPath, 'utf8');
        const meta = await resolveRouteSeoMeta(req);
        const ogTags = [
          `<meta property="og:type" content="${escapeHtml(meta.type)}" />`,
          `<meta property="og:site_name" content="GearK Gaming Pro Store" />`,
          `<meta property="og:title" content="${escapeHtml(meta.title)}" />`,
          `<meta property="og:description" content="${escapeHtml(meta.description)}" />`,
          `<meta property="og:image" content="${escapeHtml(meta.image)}" />`,
          `<meta property="og:url" content="${escapeHtml(meta.url)}" />`,
          `<meta name="twitter:card" content="summary_large_image" />`,
          `<meta name="twitter:title" content="${escapeHtml(meta.title)}" />`,
          `<meta name="twitter:description" content="${escapeHtml(meta.description)}" />`,
          `<meta name="twitter:image" content="${escapeHtml(meta.image)}" />`,
          `<link rel="canonical" href="${escapeHtml(meta.url)}" />`,
        ].join('\n    ');

        html = html
          .replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(meta.title)}</title>`)
          .replace(
            /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
            `<meta name="description" content="${escapeHtml(meta.description)}" />`
          )
          .replace('<!-- __GEARK_OG_META__ -->', ogTags);

        res.set('Content-Type', 'text/html; charset=utf-8');
        return res.status(200).send(html);
      } catch {
        return res.sendFile(indexHtmlPath);
      }
    }
    next();
  });
} else {
  // If frontend not built yet, redirect to Vite dev server
  app.get('/', (req, res) => {
    res.redirect('http://localhost:5173');
  });
}

// 404 & Centralized Error Handlers
app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;

