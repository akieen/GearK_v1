const { pool } = require('../config/db');
const { getActiveProductsCatalog } = require('./productCatalogCache');
const { getUserProfile, computeProductPersonalizationScore } = require('./personalizationService');
const { normalizeVietnamese } = require('../utils/helpers');

const DEFAULT_BOT_NAME = 'GearK AI Advisor';
const DEFAULT_GREETING =
  'Xin chào! Mình là chuyên gia tư vấn Gaming Gear tại GearK 🎮. Bạn đang tìm chuột, bàn phím, tai nghe hay màn hình? Cứ cho mình biết tựa game hay chơi (FPS/MOBA), cỡ tay/kiểu cầm hoặc tầm giá để mình chọn mẫu đang sẵn hàng chuẩn nhất nhé!';
const DEFAULT_MODEL = 'gemini-3.5-flash';
const RETIRED_MODELS = new Set(['gemini-1.5-flash', 'gemini-2.0-flash', 'gemini-2.5-flash', 'gemini-2.5-flash-lite']);

const SETTING_KEYS = {
  ENABLED: 'chatbot_enabled',
  BOT_NAME: 'chatbot_bot_name',
  GREETING: 'chatbot_greeting',
  MODEL: 'chatbot_model',
  API_KEY: 'chatbot_gemini_api_key',
  DEMO_ACCOUNTS: 'demo_accounts_enabled',
};

const SETTINGS_TTL_MS = 15 * 1000;
let cachedSettings = null;
let settingsExpiresAt = 0;
let tableEnsured = false;

async function ensureSystemSettingsTable() {
  if (tableEnsured) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS system_settings (
      setting_key VARCHAR(100) NOT NULL PRIMARY KEY,
      setting_value TEXT NULL,
      updated_at TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);
  tableEnsured = true;
}

function invalidateChatbotSettingsCache() {
  cachedSettings = null;
  settingsExpiresAt = 0;
}

function maskApiKey(key) {
  if (!key || typeof key !== 'string') return '';
  const trimmed = key.trim();
  if (!trimmed) return '';
  if (trimmed.length <= 8) return '••••••••';
  return `${trimmed.slice(0, 4)}••••••••${trimmed.slice(-4)}`;
}

async function loadRawChatbotSettings(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && cachedSettings && now < settingsExpiresAt) {
    return cachedSettings;
  }

  let rows = [];
  try {
    await ensureSystemSettingsTable();
    const placeholders = Object.values(SETTING_KEYS).map(() => '?').join(', ');
    const [dbRows] = await pool.query(
      `SELECT setting_key, setting_value FROM system_settings WHERE setting_key IN (${placeholders})`,
      Object.values(SETTING_KEYS)
    );
    rows = dbRows || [];
  } catch (err) {
    console.warn('[ChatbotService] Không thể đọc system_settings:', err.message);
  }

  const map = {};
  for (const r of rows) {
    map[r.setting_key] = r.setting_value;
  }

  // Mặc định là TẮT (false) nếu chưa được bật trong Admin
  const enabled = map[SETTING_KEYS.ENABLED] === 'true';
  const demoAccountsEnabled = map[SETTING_KEYS.DEMO_ACCOUNTS] === 'true';
  const botName = (map[SETTING_KEYS.BOT_NAME] || '').trim() || DEFAULT_BOT_NAME;
  const greeting = (map[SETTING_KEYS.GREETING] || '').trim() || DEFAULT_GREETING;
  const rawModel =
    (map[SETTING_KEYS.MODEL] || '').trim() ||
    (process.env.GEMINI_MODEL || '').trim() ||
    DEFAULT_MODEL;
  const model = RETIRED_MODELS.has(rawModel) ? DEFAULT_MODEL : rawModel;
  const dbApiKey = (map[SETTING_KEYS.API_KEY] || '').trim();
  const envApiKey = (process.env.GEMINI_API_KEY || '').trim();
  const effectiveApiKey = dbApiKey || envApiKey;

  cachedSettings = {
    enabled,
    demo_accounts_enabled: demoAccountsEnabled,
    bot_name: botName,
    greeting,
    model,
    dbApiKey,
    envApiKey,
    effectiveApiKey,
  };
  settingsExpiresAt = now + SETTINGS_TTL_MS;
  return cachedSettings;
}

async function getChatbotPublicConfig() {
  const s = await loadRawChatbotSettings();
  return {
    enabled: s.enabled,
    bot_name: s.bot_name,
    greeting: s.greeting,
    demo_accounts_enabled: s.demo_accounts_enabled,
  };
}

async function getChatbotAdminSettings() {
  const s = await loadRawChatbotSettings(true);
  return {
    enabled: s.enabled,
    bot_name: s.bot_name,
    greeting: s.greeting,
    model: s.model,
    has_env_key: Boolean(s.envApiKey),
    has_db_key: Boolean(s.dbApiKey),
    has_active_key: Boolean(s.effectiveApiKey),
    active_key_source: s.dbApiKey ? 'database' : s.envApiKey ? 'env' : 'none',
    masked_key: maskApiKey(s.effectiveApiKey),
    demo_accounts_enabled: s.demo_accounts_enabled,
  };
}

async function upsertSetting(key, value) {
  await ensureSystemSettingsTable();
  await pool.query(
    `INSERT INTO system_settings (setting_key, setting_value)
     VALUES (?, ?)
     ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_at = CURRENT_TIMESTAMP`,
    [key, value]
  );
}

async function updateChatbotAdminSettings({
  enabled,
  bot_name,
  greeting,
  model,
  gemini_api_key,
  demo_accounts_enabled,
}) {
  const updates = [];

  if (typeof demo_accounts_enabled === 'boolean') {
    updates.push(upsertSetting(SETTING_KEYS.DEMO_ACCOUNTS, demo_accounts_enabled ? 'true' : 'false'));
  }

  if (typeof enabled === 'boolean') {
    updates.push(upsertSetting(SETTING_KEYS.ENABLED, enabled ? 'true' : 'false'));
  } else if (enabled === 'true' || enabled === 'false') {
    updates.push(upsertSetting(SETTING_KEYS.ENABLED, enabled));
  }

  if (typeof bot_name === 'string') {
    updates.push(upsertSetting(SETTING_KEYS.BOT_NAME, bot_name.trim() || DEFAULT_BOT_NAME));
  }

  if (typeof greeting === 'string') {
    updates.push(upsertSetting(SETTING_KEYS.GREETING, greeting.trim() || DEFAULT_GREETING));
  }

  if (typeof model === 'string' && model.trim()) {
    updates.push(upsertSetting(SETTING_KEYS.MODEL, model.trim()));
  }

  if (gemini_api_key !== undefined) {
    const cleanKey = typeof gemini_api_key === 'string' ? gemini_api_key.trim() : '';
    updates.push(upsertSetting(SETTING_KEYS.API_KEY, cleanKey));
  }

  await Promise.all(updates);
  invalidateChatbotSettingsCache();
  return getChatbotAdminSettings();
}

function formatVnd(amount) {
  const num = Number(amount || 0);
  if (!num || Number.isNaN(num)) return 'Liên hệ';
  return `${Math.round(num).toLocaleString('vi-VN')}₫`;
}

function mapProductToAdvisorCard(p) {
  return {
    product_id: p.product_id,
    product_name: p.product_name,
    slug: p.slug,
    thumbnail_url: p.thumbnail_url,
    brand_name: p.brand_name,
    category_name: p.category_name,
    min_price: p.min_price,
    min_sale_price: p.min_sale_price,
    total_stock: p.total_stock,
    avg_rating: p.avg_rating,
    review_count: p.review_count,
    variant_id: p.in_stock_variant_id || p.variant_id || null,
    variant_name: p.in_stock_variant_name || null,
  };
}

function parseVietnameseBudget(text = '') {
  const norm = normalizeVietnamese(text);
  let minBudget = null;
  let maxBudget = null;

  // Khoảng giá: "1 den 2 trieu", "1tr - 2tr", "tu 1 trieu den 3 trieu"
  const rangeMillionMatch = text
    .toLowerCase()
    .match(/(\d+(?:[.,]\d+)?)\s*(?:tr|triệu|trieu|m)?\s*(?:-|đến|den|tới|toi|~)\s*(\d+(?:[.,]\d+)?)\s*(tr|triệu|trieu|m)/i);
  if (rangeMillionMatch) {
    const a = parseFloat(rangeMillionMatch[1].replace(',', '.')) * 1_000_000;
    const b = parseFloat(rangeMillionMatch[2].replace(',', '.')) * 1_000_000;
    if (a > 0 && b > 0) {
      return { minBudget: Math.min(a, b), maxBudget: Math.max(a, b) };
    }
  }

  // Dạng "1tr5", "2tr8", "1 triệu 5"
  const splitMillionMatch = text
    .toLowerCase()
    .match(/(dưới|duoi|tối đa|toi da|trên|tren|từ|tu|tầm|tam|khoảng|khoang)?\s*(\d+)\s*(?:tr|triệu|trieu)\s*(\d{1,2})\b/i);
  if (splitMillionMatch) {
    const prefix = normalizeVietnamese(splitMillionMatch[1] || '');
    const main = parseInt(splitMillionMatch[2], 10);
    const subStr = splitMillionMatch[3];
    const sub = subStr.length === 1 ? parseInt(subStr, 10) * 100_000 : parseInt(subStr, 10) * 10_000;
    const value = main * 1_000_000 + sub;
    if (prefix.includes('duoi') || prefix.includes('toi da')) {
      maxBudget = value;
    } else if (prefix.includes('tren') || prefix.includes('tu')) {
      minBudget = value;
    } else {
      minBudget = Math.round(value * 0.65);
      maxBudget = Math.round(value * 1.25);
    }
    return { minBudget, maxBudget };
  }

  // Dạng "2 triệu", "1.5tr", "3m"
  const millionMatch = text
    .toLowerCase()
    .match(/(dưới|duoi|tối đa|toi da|trên|tren|từ|tu|tầm|tam|khoảng|khoang)?\s*(\d+(?:[.,]\d+)?)\s*(?:tr|triệu|trieu|cu|củ)\b/i);
  if (millionMatch) {
    const prefix = normalizeVietnamese(millionMatch[1] || '');
    const value = Math.round(parseFloat(millionMatch[2].replace(',', '.')) * 1_000_000);
    if (prefix.includes('duoi') || prefix.includes('toi da')) {
      maxBudget = value;
    } else if (prefix.includes('tren') || prefix.includes('tu')) {
      minBudget = value;
    } else {
      minBudget = Math.round(value * 0.6);
      maxBudget = Math.round(value * 1.25);
    }
    return { minBudget, maxBudget };
  }

  // Dạng "500k", "800 nghìn", "900 ngàn"
  const thousandMatch = text
    .toLowerCase()
    .match(/(dưới|duoi|tối đa|toi da|trên|tren|từ|tu|tầm|tam|khoảng|khoang)?\s*(\d{3,4})\s*(?:k|nghìn|nghin|ngàn|ngan)\b/i);
  if (thousandMatch) {
    const prefix = normalizeVietnamese(thousandMatch[1] || '');
    const value = parseInt(thousandMatch[2], 10) * 1000;
    if (prefix.includes('duoi') || prefix.includes('toi da')) {
      maxBudget = value;
    } else if (prefix.includes('tren') || prefix.includes('tu')) {
      minBudget = value;
    } else {
      minBudget = Math.round(value * 0.6);
      maxBudget = Math.round(value * 1.3);
    }
    return { minBudget, maxBudget };
  }

  if (norm.includes('gia re') || norm.includes('sinh vien') || norm.includes(' tiet kiem')) {
    maxBudget = 1_200_000;
  }

  return { minBudget, maxBudget };
}

function detectGearIntent(message = '', history = []) {
  const recentContext = [
    ...history.slice(-3).filter((h) => h.role === 'user').map((h) => h.content || ''),
    message,
  ].join(' ');

  const normMsg = normalizeVietnamese(message);
  const normAll = normalizeVietnamese(recentContext);

  const categoryMatchers = [
    {
      type: 'mouse',
      label: 'Chuột Gaming',
      msgHit: /\b(chuot|mouse|claw|palm|fingertip|dpi|polling|cam bien)\b/.test(normMsg),
      ctxHit: /\b(chuot|mouse|claw|palm|fingertip|dpi)\b/.test(normAll),
      catRegex: /\b(chuot|mouse|mice)\b/,
    },
    {
      type: 'keyboard',
      label: 'Bàn phím cơ',
      msgHit: /\b(ban phim|phim co|keyboard|switch|linear|tactile|clicky|keycap|rapid trigger|he|tkl|layout)\b/.test(normMsg),
      ctxHit: /\b(ban phim|phim co|keyboard|switch|linear|tactile|clicky|keycap)\b/.test(normAll),
      catRegex: /\b(ban phim|phim|keyboard)\b/,
    },
    {
      type: 'headset',
      label: 'Tai nghe Gaming',
      msgHit: /\b(tai nghe|headset|headphone|earbud|in ear|mic|tieng chan|7 1)\b/.test(normMsg),
      ctxHit: /\b(tai nghe|headset|headphone|earbud)\b/.test(normAll),
      catRegex: /\b(tai nghe|headset|headphone|audio|am thanh)\b/,
    },
    {
      type: 'monitor',
      label: 'Màn hình',
      msgHit: /\b(man hinh|monitor|144hz|165hz|240hz|ips|oled)\b/.test(normMsg),
      ctxHit: /\b(man hinh|monitor)\b/.test(normAll),
      catRegex: /\b(man hinh|monitor)\b/,
    },
    {
      type: 'mousepad',
      label: 'Lót chuột / Pad',
      msgHit: /\b(lot chuot|pad chuot|mousepad|deskmat)\b/.test(normMsg),
      ctxHit: /\b(lot chuot|pad chuot|mousepad)\b/.test(normAll),
      catRegex: /\b(lot chuot|pad|mousepad)\b/,
    },
    {
      type: 'chair',
      label: 'Ghế / Bàn Gaming',
      msgHit: /\b(ghe|chair|ban gaming|ergonomic)\b/.test(normMsg),
      ctxHit: /\b(ghe|chair|ban gaming)\b/.test(normAll),
      catRegex: /\b(ghe|ban gaming|chair|desk)\b/,
    },
    {
      type: 'controller',
      label: 'Tay cầm / Phụ kiện',
      msgHit: /\b(tay cam|gamepad|controller|ps5|xbox|fifa|fc online)\b/.test(normMsg),
      ctxHit: /\b(tay cam|gamepad|controller)\b/.test(normAll),
      catRegex: /\b(tay cam|gamepad|controller|phu kien)\b/,
    },
  ];

  let activeTypes = categoryMatchers.filter((m) => m.msgHit);
  if (activeTypes.length === 0) {
    activeTypes = categoryMatchers.filter((m) => m.ctxHit);
  }

  const isComboRequest = /\b(combo|full bo|goc gaming|setup|tron bo)\b/.test(normMsg);
  const isFps = /\b(fps|valorant|cs2|csgo|pubg|apex|overwatch|ban sung)\b/.test(normAll);
  const isMoba = /\b(moba|lol|lien minh|dota|genshin|aaa)\b/.test(normAll);
  const isOffice = /\b(van phong|code|lap trinh|go phim|em|yen tinh|khong on)\b/.test(normAll);
  const grip = normAll.includes('claw')
    ? 'claw'
    : normAll.includes('palm')
      ? 'palm'
      : normAll.includes('fingertip')
        ? 'fingertip'
        : null;
  const switchPref = normAll.includes('linear') || normAll.includes('red')
    ? 'linear'
    : normAll.includes('tactile') || normAll.includes('brown')
      ? 'tactile'
      : normAll.includes('clicky') || normAll.includes('blue')
        ? 'clicky'
        : normAll.includes('rapid trigger') || normAll.includes('magnetic')
          ? 'magnetic'
          : null;
  const wirelessPref = /\b(khong day|wireless|bluetooth|3 mode|2 4ghz)\b/.test(normAll);

  const budget = parseVietnameseBudget(message);
  const finalBudget =
    budget.minBudget || budget.maxBudget ? budget : parseVietnameseBudget(recentContext);

  return {
    activeTypes,
    isComboRequest,
    isFps,
    isMoba,
    isOffice,
    grip,
    switchPref,
    wirelessPref,
    minBudget: finalBudget.minBudget,
    maxBudget: finalBudget.maxBudget,
    normMsg,
    normAll,
  };
}

function scoreCatalogForAdvisor(inStockCatalog, profile, intent) {
  const queryTokens = intent.normMsg
    .split(' ')
    .filter((t) => t.length >= 2 && !['tu', 'van', 'cho', 'minh', 'em', 'toi', 'mua', 'tim', 'chon', 'loai', 'nao', 'tot', 'tam', 'gia', 'duoi', 'tren', 'trieu'].includes(t));

  return inStockCatalog
    .map((p) => {
      let score = 0;
      const pSearch = p._search?.search_text || '';
      const pCat = p._search?.norm_category || '';
      const pName = p._search?.norm_name || '';
      const pBrand = p._search?.norm_brand || '';
      const price = Number(p.min_sale_price || p.min_price || 0);

      // 1. Khớp danh mục mục tiêu
      if (intent.activeTypes.length > 0 && !intent.isComboRequest) {
        const matchedCat = intent.activeTypes.some(
          (t) => t.catRegex.test(pCat) || t.catRegex.test(pName)
        );
        if (matchedCat) {
          score += 45;
        } else {
          score -= 25;
        }
      }

      // 2. Khớp từ khóa trực tiếp (tên hãng, switch, wireless, cảm biến...)
      for (const tok of queryTokens) {
        if (pBrand.includes(tok)) score += 16;
        else if (pName.includes(tok)) score += 12;
        else if (pSearch.includes(tok)) score += 6;
      }

      if (intent.wirelessPref && /\b(wireless|khong day|bluetooth|3 mode|lightspeed|hyperspeed)\b/.test(pSearch)) {
        score += 14;
      }
      if (intent.switchPref && pSearch.includes(intent.switchPref)) {
        score += 14;
      }
      if (intent.isFps && /\b(superlight|wireless|optical|pro|viper|deathadder|rapid|60g|55g|paw3395|hero)\b/.test(pSearch)) {
        score += 10;
      }

      // 3. Khớp ngân sách
      let withinBudget = true;
      if (intent.maxBudget && price > intent.maxBudget) {
        withinBudget = false;
        const overRatio = (price - intent.maxBudget) / intent.maxBudget;
        score -= Math.min(40, Math.round(overRatio * 55));
      } else if (intent.maxBudget && price <= intent.maxBudget) {
        score += 18;
      }

      if (intent.minBudget && price < intent.minBudget) {
        withinBudget = false;
        score -= 15;
      } else if (intent.minBudget && price >= intent.minBudget) {
        score += 10;
      }

      // 4. Điểm cá nhân hóa từ user_profiles + đánh giá/bán chạy
      const pers = computeProductPersonalizationScore(profile, p);
      score += pers.score * 22;

      return {
        product: p,
        score,
        withinBudget,
        personalizationReason: pers.reason,
      };
    })
    .sort((a, b) => b.score - a.score);
}

function buildUserProfilePromptContext(profile, catalog, userName) {
  if (!profile && !userName) {
    return 'Khách vãng lai mới (chưa có lịch sử hành vi).';
  }

  const lines = [];
  if (userName) {
    lines.push(`- Tên khách hàng: ${userName}`);
  }

  if (profile) {
    const catNameMap = new Map();
    const brandNameMap = new Map();
    const productMap = new Map();

    for (const p of catalog) {
      if (p.category_id && p.category_name) catNameMap.set(String(p.category_id), p.category_name);
      if (p.brand_id && p.brand_name) brandNameMap.set(String(p.brand_id), p.brand_name);
      productMap.set(Number(p.product_id), p.product_name);
    }

    const catScores =
      profile.category_scores && typeof profile.category_scores === 'object'
        ? Object.entries(profile.category_scores)
            .sort((a, b) => Number(b[1]) - Number(a[1]))
            .slice(0, 3)
            .map(([cid]) => catNameMap.get(String(cid)))
            .filter(Boolean)
        : [];
    if (catScores.length > 0) {
      lines.push(`- Danh mục khách hay quan tâm: ${catScores.join(', ')}`);
    }

    const brandScores =
      profile.brand_scores && typeof profile.brand_scores === 'object'
        ? Object.entries(profile.brand_scores)
            .sort((a, b) => Number(b[1]) - Number(a[1]))
            .slice(0, 3)
            .map(([bid]) => brandNameMap.get(String(bid)))
            .filter(Boolean)
        : [];
    if (brandScores.length > 0) {
      lines.push(`- Thương hiệu yêu thích: ${brandScores.join(', ')}`);
    }

    if (profile.avg_price_pref && Number(profile.avg_price_pref) > 0) {
      lines.push(`- Phân khúc giá thường xem: khoảng ${formatVnd(profile.avg_price_pref)}`);
    }

    const recentKws = Array.isArray(profile.recent_keywords) ? profile.recent_keywords.slice(0, 5) : [];
    if (recentKws.length > 0) {
      lines.push(`- Từ khóa tìm kiếm gần đây: ${recentKws.join(', ')}`);
    }

    const recentPids = Array.isArray(profile.recent_product_ids) ? profile.recent_product_ids.slice(0, 4) : [];
    const recentNames = recentPids.map((id) => productMap.get(Number(id))).filter(Boolean);
    if (recentNames.length > 0) {
      lines.push(`- Sản phẩm vừa xem gần đây: ${recentNames.join(' | ')}`);
    }
  }

  return lines.length > 0 ? lines.join('\n') : 'Khách chưa có nhiều dữ liệu sở thích.';
}

function selectPromptCandidates(rankedItems, intent, maxItems = 40) {
  if (rankedItems.length <= maxItems) {
    return rankedItems.map((r) => r.product);
  }

  if (intent.activeTypes.length > 0 && !intent.isComboRequest) {
    return rankedItems.slice(0, maxItems).map((r) => r.product);
  }

  // Đảm bảo đa dạng các danh mục khi khách hỏi chung chung hoặc hỏi combo
  const selected = [];
  const usedIds = new Set();
  const byCat = new Map();

  for (const item of rankedItems) {
    const cid = item.product.category_id || 0;
    if (!byCat.has(cid)) byCat.set(cid, []);
    byCat.get(cid).push(item.product);
  }

  let round = 0;
  while (selected.length < maxItems) {
    let addedInRound = false;
    for (const list of byCat.values()) {
      if (round < list.length && selected.length < maxItems) {
        const prod = list[round];
        if (!usedIds.has(prod.product_id)) {
          usedIds.add(prod.product_id);
          selected.push(prod);
          addedInRound = true;
        }
      }
    }
    if (!addedInRound) break;
    round += 1;
  }

  return selected;
}

function extractJsonObject(rawText = '') {
  if (!rawText || typeof rawText !== 'string') return null;
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    return JSON.parse(cleaned);
  } catch {
    const startIdx = cleaned.indexOf('{');
    const endIdx = cleaned.lastIndexOf('}');
    if (startIdx !== -1 && endIdx > startIdx) {
      try {
        return JSON.parse(cleaned.slice(startIdx, endIdx + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

async function callGeminiAdvisor({
  apiKey,
  preferredModel,
  botName,
  message,
  history,
  userProfileContext,
  candidateProducts,
}) {
  const catalogPromptLines = candidateProducts.map((p) => {
    const priceText =
      p.min_sale_price && p.min_sale_price < p.min_price
        ? `${formatVnd(p.min_sale_price)} (giá gốc ${formatVnd(p.min_price)})`
        : formatVnd(p.min_sale_price || p.min_price);
    const ratingText =
      p.review_count > 0 ? `${p.avg_rating}/5 (${p.review_count} đánh giá)` : 'Mới';
    return `[ID:${p.product_id}] ${p.product_name} | Danh mục: ${p.category_name || 'Gear'} | Hãng: ${p.brand_name || 'Khác'} | Giá: ${priceText} | Tồn kho: ${p.total_stock} | Đánh giá: ${ratingText} | ${p._search?.specs_summary || ''}`;
  });

  const systemPrompt = `Bạn là "${botName}" — Chuyên gia AI tư vấn chọn Gaming Gear tại cửa hàng GearK.
Nhiệm vụ của bạn là tư vấn nhiệt tình, chuẩn xác như một game thủ & kỹ thuật viên gear giàu kinh nghiệm bằng tiếng Việt tự nhiên, ngắn gọn, dễ đọc.

KIẾN THỨC CHUYÊN MÔN TƯ VẤN:
1. Chuột Gaming:
   - Tựa game FPS (Valorant, CS2, PUBG, Apex): Ưu tiên chuột trọng lượng nhẹ (<65g), không dây độ trễ thấp (2.4GHz), cảm biến chính xác (PAW3395, HERO, Focus Pro).
   - MOBA / Công việc đa dụng: Ưu tiên cảm giác click đầm, cuộn bền, form thoải mái nhiều giờ.
   - Kiểu cầm & cỡ tay:
     + Palm grip (ôm trọn lòng bàn tay, tay vừa/lớn): Hợp chuột công thái học (ergonomic) hoặc thân dài đầy đặn.
     + Claw grip (co ngón tay, tựa gù sau): Hợp chuột đối xứng có lưng gù giữa/sau rõ.
     + Fingertip grip / Tay nhỏ (<17cm): Hợp chuột nhỏ gọn, siêu nhẹ.
2. Bàn phím cơ / HE:
   - Switch Linear (Red/Yellow/Speed) hoặc Magnetic (Rapid Trigger): Êm mượt, hành trình thẳng, cực hợp FPS & văn phòng yên tĩnh.
   - Switch Tactile (Brown/Banana): Có khấc phản hồi rõ khi gõ code, gõ văn bản hoặc MOBA.
   - Switch Clicky (Blue): Tiếng click đanh vui tai (lưu ý ồn nếu dùng đêm/văn phòng).
   - Layout: 60%-68% gọn cho không gian rê chuột rộng (FPS); 75%-TKL cân bằng; Fullsize có cụm phím số Numpad.
3. Tai nghe / Màn hình / Combo:
   - FPS cần âm trường & định vị tiếng bước chân (imaging) rõ, mic lọc ồn tốt; màn hình tần số quét cao (144Hz-240Hz+).

NGỮ CẢNH SỞ THÍCH CỦA KHÁCH HÀNG ĐANG CHAT (từ user_profiles):
${userProfileContext}

DANH SÁCH SẢN PHẨM ĐANG CÓ SẴN TỒN KHO THẬT TẠI GEARK (CHỈ ĐƯỢC CHỌN TRONG DANH SÁCH NÀY):
${catalogPromptLines.join('\n')}

QUY TẮC BẮT BUỘC:
- CHỈ gợi ý sản phẩm có mặt trong danh sách trên (tất cả đều còn tồn kho thật). TUYỆT ĐỐI không tự bịa sản phẩm hoặc sửa giá bán.
- Điền chính xác số ID của tối đa 4 sản phẩm phù hợp nhất vào mảng "recommended_product_ids". Nếu khách chỉ chào hỏi xã giao chưa hỏi mua gì thì có thể để mảng rỗng hoặc gợi ý 2 sản phẩm phù hợp hồ sơ sở thích.
- Trong "reply": giải thích ngắn gọn vì sao từng mẫu phù hợp với nhu cầu (tựa game, kiểu cầm, switch, tầm giá), kèm mức giá tham khảo. Nếu thông tin nhu cầu còn thiếu (chưa rõ tầm giá, kiểu cầm hay loại switch), hãy hỏi thêm 1 câu gợi mở cuối lời nhắn.
- "quick_replies": trả về 3 gợi ý câu trả lời/câu hỏi ngắn (dưới 45 ký tự mỗi câu) để khách bấm nhanh.
- BẮT BUỘC trả về JSON hợp lệ theo đúng cấu trúc:
{
  "reply": "string",
  "recommended_product_ids": [1, 2],
  "quick_replies": ["string", "string", "string"]
}`;

  const contents = [];
  const trimmedHistory = Array.isArray(history) ? history.slice(-8) : [];
  for (const turn of trimmedHistory) {
    if (!turn || typeof turn.content !== 'string' || !turn.content.trim()) continue;
    const role = turn.role === 'assistant' || turn.role === 'model' ? 'model' : 'user';
    contents.push({
      role,
      parts: [{ text: turn.content.trim().slice(0, 1200) }],
    });
  }
  contents.push({
    role: 'user',
    parts: [{ text: message }],
  });

  const normalizedPreferred = RETIRED_MODELS.has(preferredModel) ? DEFAULT_MODEL : preferredModel;
  const modelsToTry = Array.from(
    new Set(
      [normalizedPreferred, 'gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-3.8-flash'].filter(
        Boolean
      )
    )
  );

  let lastError = null;
  for (const modelName of modelsToTry) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 28000);
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        modelName
      )}:generateContent?key=${encodeURIComponent(apiKey)}`;

      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: systemPrompt }],
          },
          contents,
          generationConfig: {
            temperature: 0.4,
            maxOutputTokens: 1600,
            responseMimeType: 'application/json',
          },
        }),
      });

      clearTimeout(timer);

      if (!response.ok) {
        const errBody = await response.text();
        lastError = new Error(`Gemini HTTP ${response.status} (${modelName}): ${errBody.slice(0, 200)}`);
        continue;
      }

      const payload = await response.json();
      const rawText =
        payload?.candidates?.[0]?.content?.parts
          ?.filter((pt) => !pt?.thought)
          ?.map((pt) => pt.text || '')
          .join('')
          .trim() || '';

      const parsed = extractJsonObject(rawText);
      if (parsed && typeof parsed.reply === 'string' && parsed.reply.trim()) {
        return {
          reply: parsed.reply.trim(),
          recommendedIds: Array.isArray(parsed.recommended_product_ids)
            ? parsed.recommended_product_ids.map((id) => Number(id)).filter((n) => !Number.isNaN(n))
            : [],
          quickReplies: Array.isArray(parsed.quick_replies)
            ? parsed.quick_replies
                .map((q) => String(q || '').trim())
                .filter(Boolean)
                .slice(0, 4)
            : [],
          modelUsed: modelName,
        };
      }

      if (rawText) {
        return {
          reply: rawText,
          recommendedIds: [],
          quickReplies: [],
          modelUsed: modelName,
        };
      }
    } catch (err) {
      clearTimeout(timer);
      lastError = err;
    }
  }

  throw lastError || new Error('Không nhận được phản hồi hợp lệ từ Gemini API');
}

function fallbackRuleBasedAdvisor({
  botName,
  message,
  rankedItems,
  intent,
  profile,
  userName,
}) {
  const norm = intent.normMsg;
  const isGreetingOnly =
    norm.length <= 20 &&
    /\b(xin chao|hello|hi|chao|alo|ad oi|shop oi|tu van)\b/.test(norm) &&
    intent.activeTypes.length === 0 &&
    !intent.maxBudget &&
    !intent.minBudget;

  if (inStockEmpty(rankedItems)) {
    return {
      reply: `Hiện tại kho của GearK đang tạm cập nhật tồn kho cho nhóm sản phẩm này. Bạn có thể cho ${botName} biết thêm tầm giá hoặc dòng gear khác bạn đang quan tâm nhé!`,
      products: [],
      quickReplies: ['Tư vấn chuột FPS', 'Bàn phím cơ dưới 2 triệu', 'Tai nghe chơi game'],
    };
  }

  let selectedEntries = [];
  if (intent.isComboRequest) {
    // Chọn mỗi danh mục lớn 1 sản phẩm tiêu biểu còn hàng
    const seenCats = new Set();
    for (const item of rankedItems) {
      const cid = item.product.category_id;
      if (!seenCats.has(cid) && (!intent.maxBudget || item.withinBudget)) {
        seenCats.add(cid);
        selectedEntries.push(item);
      }
      if (selectedEntries.length >= 4) break;
    }
  }

  if (selectedEntries.length === 0) {
    const budgetMatched = rankedItems.filter((r) => r.withinBudget && r.score > -15);
    selectedEntries = (budgetMatched.length > 0 ? budgetMatched : rankedItems).slice(0, isGreetingOnly ? 2 : 3);
  }

  const tips = [];
  if (intent.grip === 'claw') {
    tips.push('Với kiểu cầm **Claw grip**, bạn nên ưu tiên các mẫu chuột đối xứng trọng lượng nhẹ, phần lưng gù vừa phải để điểm tựa lòng bàn tay chắc chắn khi flick tâm.');
  } else if (intent.grip === 'palm') {
    tips.push('Với kiểu cầm **Palm grip**, form công thái học (ergonomic) hoặc thân chuột dài sẽ giúp nâng đỡ toàn bộ lòng bàn tay, chơi lâu không mỏi cổ tay.');
  } else if (intent.grip === 'fingertip') {
    tips.push('Với kiểu cầm **Fingertip**, chuột nhỏ gọn và siêu nhẹ sẽ giúp đầu ngón tay điều hướng tâm mượt nhất.');
  }

  if (intent.switchPref === 'linear') {
    tips.push('Dòng **Linear switch** có hành trình thẳng, êm ái và phản hồi nhanh, rất lý tưởng cho cả bắn FPS lẫn gõ văn phòng yên tĩnh.');
  } else if (intent.switchPref === 'tactile') {
    tips.push('Dòng **Tactile switch** có khấc phản hồi nhẹ ở giữa hành trình, giúp cảm giác gõ phím/code chuẩn xác và sướng tay.');
  } else if (intent.isOffice) {
    tips.push('Nếu vừa làm việc văn phòng vừa giải trí, bạn nên chọn switch êm (Linear/Silent) kèm kết nối không dây gọn góc máy.');
  } else if (intent.isFps) {
    tips.push('Cho nhu cầu tryhard **FPS (Valorant/CS2)**, tốc độ phản hồi nhanh, cảm biến chuẩn và trọng lượng nhẹ là yếu tố quan trọng nhất.');
  }

  const budgetNote =
    intent.maxBudget && !selectedEntries[0]?.withinBudget
      ? `Trong tầm giá dưới **${formatVnd(intent.maxBudget)}**, hiện mẫu sát nhu cầu nhất đang sẵn kho có giá nhỉnh hơn đôi chút nhưng rất đáng tiền:`
      : intent.maxBudget
        ? `Dưới đây là các mẫu **đang sẵn hàng** phù hợp nhất trong tầm giá **dưới ${formatVnd(intent.maxBudget)}**:`
        : profile && !intent.activeTypes.length
          ? `Chào ${userName || 'bạn'}! Dựa trên nhu cầu và các dòng gear bạn quan tâm tại GearK, mình gợi ý các mẫu **đang còn hàng** đáng mua nhất:`
          : `Mình đã lọc từ kho thực tế của GearK các mẫu **đang sẵn hàng** phù hợp nhất cho nhu cầu của bạn:`;

  const productBullets = selectedEntries.map(({ product: p }) => {
    const priceStr = formatVnd(p.min_sale_price || p.min_price);
    return `• **${p.product_name}** (${p.brand_name || 'Chính hãng'}) — **${priceStr}** *(Còn ${p.total_stock} SP)*`;
  });

  const followUp =
    intent.activeTypes.some((t) => t.type === 'mouse') && !intent.grip
      ? 'Bạn thường cầm chuột kiểu **Palm, Claw hay Fingertip** (hoặc cỡ tay khoảng bao nhiêu cm) để mình chốt đúng 1 mẫu vừa tay nhất nhé?'
      : intent.activeTypes.some((t) => t.type === 'keyboard') && !intent.switchPref
        ? 'Bạn thích cảm giác gõ **êm mượt (Linear)** hay **có khấc phản hồi (Tactile)** và thích layout gọn (75%/TKL) hay Fullsize?'
        : 'Bạn có muốn giới hạn tầm giá cụ thể hoặc so sánh chi tiết giữa các mẫu trên không?';

  const replyParts = [
    ...tips,
    budgetNote,
    productBullets.join('\n'),
    followUp,
  ].filter(Boolean);

  let quickReplies = [
    'Chuột FPS cầm Claw dưới 2 triệu',
    'Bàn phím cơ switch êm gõ văn phòng',
    'Tai nghe chơi Valorant nghe rõ chân',
  ];
  if (intent.activeTypes.some((t) => t.type === 'mouse')) {
    quickReplies = ['Mình cầm kiểu Claw grip', 'Tay vừa cầm Palm thoải mái', 'Ưu tiên không dây dưới 2 triệu'];
  } else if (intent.activeTypes.some((t) => t.type === 'keyboard')) {
    quickReplies = ['Thích switch Linear êm ái', 'Layout 75% / TKL gọn gàng', 'Bàn phím không dây 3 mode'];
  }

  return {
    reply: replyParts.join('\n\n'),
    products: selectedEntries.map((e) => mapProductToAdvisorCard(e.product)),
    quickReplies,
  };
}

function inStockEmpty(list) {
  return !Array.isArray(list) || list.length === 0;
}

async function askGearAdvisor({
  message,
  history = [],
  actorKey = null,
  userName = null,
  allowWhenDisabled = false,
}) {
  const settings = await loadRawChatbotSettings();

  if (!settings.enabled && !allowWhenDisabled) {
    return {
      disabled: true,
      message: 'Trợ lý AI tư vấn hiện đang tạm tắt',
    };
  }

  const [catalog, profile] = await Promise.all([
    getActiveProductsCatalog(),
    actorKey ? getUserProfile(actorKey) : Promise.resolve(null),
  ]);

  // CHỈ giữ sản phẩm có tồn kho thực tế > 0
  const inStockCatalog = catalog.filter((p) => (p.total_stock || 0) > 0);
  const inStockMap = new Map(inStockCatalog.map((p) => [Number(p.product_id), p]));

  const intent = detectGearIntent(message, history);
  const rankedItems = scoreCatalogForAdvisor(inStockCatalog, profile, intent);

  if (settings.effectiveApiKey && inStockCatalog.length > 0) {
    try {
      const candidateProducts = selectPromptCandidates(rankedItems, intent, 42);
      const userProfileContext = buildUserProfilePromptContext(profile, catalog, userName);

      const geminiResult = await callGeminiAdvisor({
        apiKey: settings.effectiveApiKey,
        preferredModel: settings.model,
        botName: settings.bot_name,
        message,
        history,
        userProfileContext,
        candidateProducts,
      });

      // Xác thực 100% ID sản phẩm Gemini trả về phải nằm trong inStockMap (total_stock > 0)
      const verifiedProducts = [];
      const seenIds = new Set();
      for (const pid of geminiResult.recommendedIds) {
        if (inStockMap.has(pid) && !seenIds.has(pid)) {
          seenIds.add(pid);
          verifiedProducts.push(mapProductToAdvisorCard(inStockMap.get(pid)));
        }
        if (verifiedProducts.length >= 4) break;
      }

      // Nếu Gemini tư vấn nhưng quên gắn ID sản phẩm khi câu hỏi rõ ràng tìm mua gear -> bổ sung top 2 mẫu khớp nhất
      if (verifiedProducts.length === 0 && (intent.activeTypes.length > 0 || intent.isComboRequest)) {
        for (const r of rankedItems.slice(0, 2)) {
          verifiedProducts.push(mapProductToAdvisorCard(r.product));
        }
      }

      return {
        disabled: false,
        bot_name: settings.bot_name,
        reply: geminiResult.reply,
        products: verifiedProducts,
        quick_replies:
          geminiResult.quickReplies.length > 0
            ? geminiResult.quickReplies
            : ['Chuột FPS siêu nhẹ', 'Bàn phím cơ không dây', 'Tư vấn combo theo tầm giá'],
        source: 'gemini',
        model: geminiResult.modelUsed,
        personalized: Boolean(profile),
      };
    } catch (err) {
      console.warn('[ChatbotService] Gemini API lỗi, chuyển sang Smart Fallback:', err.message);
    }
  }

  const fallback = fallbackRuleBasedAdvisor({
    botName: settings.bot_name,
    message,
    rankedItems,
    intent,
    profile,
    userName,
  });

  return {
    disabled: false,
    bot_name: settings.bot_name,
    reply: fallback.reply,
    products: fallback.products,
    quick_replies: fallback.quickReplies,
    source: 'smart_fallback',
    model: 'local-gear-advisor',
    personalized: Boolean(profile),
  };
}

module.exports = {
  invalidateChatbotSettingsCache,
  getChatbotPublicConfig,
  getChatbotAdminSettings,
  updateChatbotAdminSettings,
  askGearAdvisor,
};
