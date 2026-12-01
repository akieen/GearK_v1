const assert = require('assert');
const prisma = require('../src/config/prisma');
const { normalizeVietnamese, levenshteinDistance } = require('../src/utils/helpers');
const {
  calculateTimeDecay,
  trackEvent,
  getUserProfile,
  mergeGuestToUser,
} = require('../src/services/personalizationService');
const {
  getForYouRecommendations,
  getRecentlyViewedProducts,
  getSimilarProducts,
  getFrequentlyBoughtTogether,
} = require('../src/services/recommendationService');
const {
  searchProducts,
  getSearchSuggestions,
  getSearchAndBehaviorAnalytics,
} = require('../src/services/smartSearchService');

async function runTests() {
  const testGuestId = `test_guest_${Date.now()}`;
  const testActorKey = `guest_${testGuestId}`;

  try {
    console.log('=== 1. Unit Tests: Vietnamese Normalization & Fuzzy Matching ===');
    assert.strictEqual(normalizeVietnamese('Bàn Phím Cơ Không Dấu Đẹp'), 'ban phim co khong dau dep');
    assert.strictEqual(levenshteinDistance('logitec', 'logitech'), 1);
    assert.strictEqual(levenshteinDistance('razer', 'razer'), 0);

    const now = Date.now();
    const decayToday = calculateTimeDecay(new Date(now), now);
    const decay30Days = calculateTimeDecay(new Date(now - 30 * 24 * 60 * 60 * 1000), now);
    assert(Math.abs(decayToday - 1) < 0.01, 'Today decay should be ~1');
    assert(Math.abs(decay30Days - 0.5) < 0.01, '30-day decay should be ~0.5');
    console.log('✔ Unit tests passed!');

    console.log('=== 2. Integration Tests: Tracking, Dedupe & Profile Recompute ===');
    const sampleProduct = await prisma.product.findFirst({
      where: { status: 'active' },
      include: { category: true, brand: true },
    });
    assert(sampleProduct, 'Database must have at least 1 active product');

    const firstView = await trackEvent({
      guestId: testGuestId,
      eventType: 'view',
      productId: sampleProduct.product_id,
    });
    assert.strictEqual(firstView.tracked, true, 'First view should be tracked');

    const dupView = await trackEvent({
      guestId: testGuestId,
      eventType: 'view',
      productId: sampleProduct.product_id,
    });
    assert.strictEqual(dupView.deduplicated, true, 'Duplicate view within 10 mins should be deduplicated');

    const profile = await getUserProfile(testActorKey);
    assert(profile, 'Guest profile should exist after view');
    assert(
      Array.isArray(profile.recent_product_ids) &&
        profile.recent_product_ids.includes(Number(sampleProduct.product_id)),
      'recent_product_ids should include viewed product'
    );
    console.log('✔ Tracking, deduplication & user profile computation passed!');

    console.log('=== 3. Integration Tests: Recommendations (For You, Recent, Similar, Bought Together) ===');
    const forYou = await getForYouRecommendations(testActorKey, 4);
    assert(Array.isArray(forYou.items) && forYou.items.length > 0, 'For-You should return products');
    assert.strictEqual(forYou.is_personalized, true, 'Guest with views should receive personalized results');

    const recent = await getRecentlyViewedProducts(testActorKey, 4);
    assert(
      recent.items.length >= 1 && recent.items[0].product_id === Number(sampleProduct.product_id),
      'Recently viewed should return the exact viewed product first'
    );

    const similar = await getSimilarProducts(Number(sampleProduct.product_id), 4);
    assert(Array.isArray(similar.items), 'Similar products should return an array');

    const boughtTogether = await getFrequentlyBoughtTogether(Number(sampleProduct.product_id), 4);
    assert(Array.isArray(boughtTogether.items), 'Bought together should return an array');
    console.log('✔ All 4 recommendation engines passed!');

    console.log('=== 4. Integration Tests: Vietnamese Accent-Free & Typo Smart Search ===');
    const normFirstWord = normalizeVietnamese(sampleProduct.product_name).split(' ').slice(0, 2).join(' ');
    const searchRes = await searchProducts(
      { q: normFirstWord, limit: 10 },
      { actorKey: testActorKey, guestId: testGuestId }
    );
    assert(
      searchRes.items.some((p) => p.product_id === Number(sampleProduct.product_id)),
      `Accent-free search for "${normFirstWord}" should find "${sampleProduct.product_name}"`
    );

    const suggestRes = await getSearchSuggestions(normFirstWord, testActorKey, 5);
    assert(Array.isArray(suggestRes.products) && suggestRes.products.length > 0, 'Suggestions should return products');

    const analyticsRes = await getSearchAndBehaviorAnalytics(30);
    assert(analyticsRes.summary && typeof analyticsRes.summary.active_profiles === 'number');
    console.log('✔ Smart search, autocomplete & admin analytics passed!');

    console.log('\n🎉 ALL PERSONALIZATION & SMART SEARCH TESTS PASSED!');
  } finally {
    // Dọn dẹp dữ liệu test tạm để giữ DB sạch
    await prisma.userBehavior.deleteMany({ where: { guest_id: testGuestId } });
    await prisma.userProfile.deleteMany({ where: { actor_key: testActorKey } });
    await prisma.$disconnect();
  }
}

runTests().catch((err) => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
