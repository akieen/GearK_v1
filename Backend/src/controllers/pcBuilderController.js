const prisma = require('../config/prisma');
const { parseId } = require('../utils/parseId');
const { successResponse } = require('../utils/helpers');
const { runTransaction } = require('../services/transactionService');
const { SLOTS, FIELDS, parseSpecs, validateProfile } = require('../services/pcBuilderSchema');
const { include, validateBuild, saveBuildToCart, checkCartBuild, catalogItem } = require('../services/pcBuilderService');
const { invalidateCatalogCache } = require('../services/productCatalogCache');
async function catalog(req, res, next) {
  try {
    const page = Number(req.query.page || 1);
    if (!Number.isSafeInteger(page) || page < 1 || page > 10000) throw Object.assign(new Error('Trang không hợp lệ'), { status: 400 });
    // Bounded paging over variants, including legacy categories without a profile.
    const variants = await prisma.productVariant.findMany({ where: { product: { status: 'active' } }, include, orderBy: { variant_id: 'asc' }, skip: (page - 1) * 100, take: 101 });
    return successResponse(res, { slots: SLOTS, items: variants.slice(0, 100).map(catalogItem).filter(i => i.type), next_page: variants.length > 100 ? page + 1 : null });
  } catch (e) { next(e); }
}
async function validate(req, res, next) {
  try { return successResponse(res, (await validateBuild(prisma, req.body)).result); } catch (e) { next(e); }
}
async function suggest(req, res, next) {
  try {
    const { normalizeBuild } = require('../services/pcBuilderSchema');
    const { suggestBuild } = require('../services/pcBuilderSuggest');
    const build = normalizeBuild(req.body);
    const variants = await prisma.productVariant.findMany({ where: { OR: [{ product: { status: 'active' } }, { variant_id: { in: build.items.map(i => parseId(i.variant_id)) } }] }, include, orderBy: { variant_id: 'asc' }, take: 1200 });
    return successResponse(res, suggestBuild(build, variants));
  } catch (e) { next(e); }
}
async function addToCart(req, res, next) {
  try { return successResponse(res, await runTransaction(prisma, tx => saveBuildToCart(tx, req.user.user_id, req.body))); } catch (e) { next(e); }
}
async function cartStatus(req, res, next) {
  try { return successResponse(res, await checkCartBuild(prisma, req.user.user_id)); } catch (e) { next(e); }
}
async function detach(req, res, next) {
  try {
    await prisma.cart.updateMany({ where: { user_id: parseId(req.user.user_id) }, data: { pc_build: null } });
    return successResponse(res, null, 'Đã bỏ liên kết bộ PC; các sản phẩm vẫn ở giỏ để mua riêng.');
  } catch (e) { next(e); }
}
async function profile(req, res, next) {
  try {
    const variant = await prisma.productVariant.findUnique({ where: { variant_id: parseId(req.params.id) } });
    if (!variant) throw Object.assign(new Error('Không tìm thấy biến thể'), { status: 404 });
    return successResponse(res, { profile: parseSpecs(variant.specifications).pc_compatibility || null, fields: FIELDS, slots: SLOTS });
  } catch (e) { next(e); }
}
async function saveProfile(req, res, next) {
  try {
    const normalized = req.body.profile === null ? null : validateProfile(req.body.profile);
    await runTransaction(prisma, async tx => {
      const variant_id = parseId(req.params.id);
      // Lock the row before merging, preserving legacy display specifications.
      await tx.$queryRaw`SELECT variant_id FROM product_variants WHERE variant_id = ${variant_id} FOR UPDATE`;
      const variant = await tx.productVariant.findUnique({ where: { variant_id } });
      if (!variant) throw Object.assign(new Error('Không tìm thấy biến thể'), { status: 404 });
      const specifications = parseSpecs(variant.specifications);
      if (normalized) specifications.pc_compatibility = normalized;
      else delete specifications.pc_compatibility;
      await tx.productVariant.update({ where: { variant_id }, data: { specifications: JSON.stringify(specifications) } });
    });
    invalidateCatalogCache();
    return successResponse(res, normalized, 'Đã lưu thông số Build PC');
  } catch (e) { next(e); }
}
module.exports = { catalog, validate, suggest, addToCart, cartStatus, detach, profile, saveProfile };
