import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { useToast } from './ToastContext';

const CompareContext = createContext(null);
const STORAGE_KEY = 'geark_compare_items';
const MAX_COMPARE_ITEMS = 4;

export const CompareProvider = ({ children }) => {
  const toast = useToast();

  const [compareItems, setCompareItems] = useState(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.slice(0, MAX_COMPARE_ITEMS) : [];
    } catch {
      return [];
    }
  });

  const [isBarMinimized, setIsBarMinimized] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(compareItems));
    } catch {
      // ignore storage quota errors
    }
  }, [compareItems]);

  const isInCompare = useCallback(
    (productId) => {
      const pid = Number(productId);
      return compareItems.some((item) => Number(item.product_id) === pid);
    },
    [compareItems]
  );

  const toggleCompare = useCallback(
    (product) => {
      if (!product?.product_id) return;
      const pid = Number(product.product_id);
      const exists = compareItems.some((item) => Number(item.product_id) === pid);

      if (exists) {
        setCompareItems((prev) => prev.filter((item) => Number(item.product_id) !== pid));
        toast.info(`Đã bỏ "${product.product_name}" khỏi danh sách so sánh`);
        return false;
      }

      if (compareItems.length >= MAX_COMPARE_ITEMS) {
        toast.warning(`Chỉ có thể so sánh tối đa ${MAX_COMPARE_ITEMS} sản phẩm cùng lúc!`);
        return false;
      }

      const compact = {
        product_id: pid,
        product_name: product.product_name,
        slug: product.slug,
        thumbnail_url: product.thumbnail_url,
        category_id: product.category_id || null,
        category_name: product.category_name || null,
        brand_name: product.brand_name || null,
        min_price: product.min_price || 0,
        min_sale_price: product.min_sale_price || product.min_price || 0,
      };

      setCompareItems((prev) => [...prev, compact]);
      setIsBarMinimized(false);
      toast.success(`Đã thêm "${product.product_name}" vào bảng so sánh!`);
      return true;
    },
    [compareItems, toast]
  );

  const removeFromCompare = useCallback((productId) => {
    const pid = Number(productId);
    setCompareItems((prev) => prev.filter((item) => Number(item.product_id) !== pid));
  }, []);

  const clearCompare = useCallback(() => {
    setCompareItems([]);
  }, []);

  const setCompareFromProducts = useCallback((products = []) => {
    const mapped = products.slice(0, MAX_COMPARE_ITEMS).map((p) => ({
      product_id: Number(p.product_id),
      product_name: p.product_name,
      slug: p.slug,
      thumbnail_url: p.thumbnail_url,
      category_id: p.category_id || null,
      category_name: p.category_name || null,
      brand_name: p.brand_name || null,
      min_price: p.min_price || 0,
      min_sale_price: p.min_sale_price || p.min_price || 0,
    }));
    setCompareItems(mapped);
  }, []);

  return (
    <CompareContext.Provider
      value={{
        compareItems,
        compareCount: compareItems.length,
        maxCompareItems: MAX_COMPARE_ITEMS,
        isBarMinimized,
        setIsBarMinimized,
        isInCompare,
        toggleCompare,
        removeFromCompare,
        clearCompare,
        setCompareFromProducts,
      }}
    >
      {children}
    </CompareContext.Provider>
  );
};

export const useCompare = () => {
  const ctx = useContext(CompareContext);
  if (!ctx) throw new Error('useCompare must be used within CompareProvider');
  return ctx;
};
