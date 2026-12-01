const DEFAULT_TITLE = 'GearK - Gaming E-Commerce | Hi-End PC & Gaming Gear Chính Hãng';
const DEFAULT_DESC =
  'Hệ thống bán lẻ máy tính, linh kiện PC và Gaming Gear chính hãng hàng đầu Việt Nam. Giao nhanh 2h, bảo hành 1 đổi 1.';

function setOrCreateMeta(attrName, attrValue, content) {
  if (typeof document === 'undefined' || !content) return;
  let el = document.head.querySelector(`meta[${attrName}="${attrValue}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attrName, attrValue);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function setOrCreateCanonical(href) {
  if (typeof document === 'undefined' || !href) return;
  let link = document.head.querySelector('link[rel="canonical"]');
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', href);
}

export function updatePageSeo({
  title = DEFAULT_TITLE,
  description = DEFAULT_DESC,
  image = '',
  url = '',
  type = 'website',
} = {}) {
  if (typeof document === 'undefined') return;

  const finalTitle = title ? `${title}` : DEFAULT_TITLE;
  const finalDesc = description || DEFAULT_DESC;
  const finalUrl = url || (typeof window !== 'undefined' ? window.location.href : '');
  const finalImg =
    image ||
    (typeof window !== 'undefined' ? `${window.location.origin}/og-geark-default.png` : '');

  document.title = finalTitle;
  setOrCreateMeta('name', 'description', finalDesc);
  setOrCreateMeta('property', 'og:type', type);
  setOrCreateMeta('property', 'og:site_name', 'GearK Gaming Pro Store');
  setOrCreateMeta('property', 'og:title', finalTitle);
  setOrCreateMeta('property', 'og:description', finalDesc);
  if (finalImg) setOrCreateMeta('property', 'og:image', finalImg);
  if (finalUrl) setOrCreateMeta('property', 'og:url', finalUrl);

  setOrCreateMeta('name', 'twitter:card', 'summary_large_image');
  setOrCreateMeta('name', 'twitter:title', finalTitle);
  setOrCreateMeta('name', 'twitter:description', finalDesc);
  if (finalImg) setOrCreateMeta('name', 'twitter:image', finalImg);
  if (finalUrl) setOrCreateCanonical(finalUrl);
}

export async function shareOrCopyLink({ title, text, url, toast }) {
  const shareUrl = url || window.location.href;
  try {
    if (navigator.share) {
      await navigator.share({ title, text, url: shareUrl });
      return true;
    }
  } catch (err) {
    if (err?.name === 'AbortError') return false;
  }

  try {
    await navigator.clipboard.writeText(shareUrl);
    toast?.success?.('Đã sao chép đường dẫn chia sẻ vào bộ nhớ tạm!');
    return true;
  } catch {
    toast?.info?.(`Đường dẫn chia sẻ: ${shareUrl}`);
    return false;
  }
}
