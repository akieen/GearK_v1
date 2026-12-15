import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Box, Button, Checkbox, Chip, Container, Dialog, DialogContent, DialogTitle, FormControlLabel, MenuItem, Paper, Stack, TextField, Typography } from '@mui/material';
import { pcBuilderApi } from '../api/pcBuilderApi';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useToast } from '../context/ToastContext';
import { formatPrice } from '../utils/formatters';
import { updatePageSeo, shareOrCopyLink } from '../utils/seo';
import { decodePcBuild, encodePcBuild } from '../utils/pcBuildLink';
import CompatibilityPanel from '../components/builder/CompatibilityPanel';

export default function PcBuilderPage({ initialBuild = '', onNavigate }) {
  const [build, setBuild] = useState({ mode: 'new', budget: 0, items: [] });
  const [catalog, setCatalog] = useState([]);
  const [slots, setSlots] = useState([]);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [catalogError, setCatalogError] = useState('');
  const [linkError, setLinkError] = useState('');
  const [picker, setPicker] = useState(null);
  const [search, setSearch] = useState('');
  const [evaluation, setEvaluation] = useState(null);
  const [validationError, setValidationError] = useState(null);
  const [acknowledgedKey, setAcknowledgedKey] = useState('');
  const [saving, setSaving] = useState(false);
  const [reload, setReload] = useState(0);
  const [suggestion, setSuggestion] = useState('');
  const { token, openAuthModal } = useAuth();
  const { fetchCart } = useCart();
  const toast = useToast();
  const key = JSON.stringify(build);
  const result = evaluation?.key === key ? evaluation.result : null;
  const error = validationError?.key === key ? validationError.message : '';
  const loading = !result && !error;
  const byId = useMemo(() => new Map(catalog.map(i => [i.variant_id, i])), [catalog]);
  useEffect(() => {
    updatePageSeo({ title: 'Build PC · Kiểm tra tương thích linh kiện | GearK', description: 'Chọn linh kiện PC, xem ngân sách và kiểm tra tương thích theo thông số đã xác minh.' });
  }, []);
  useEffect(() => {
    try { setBuild(decodePcBuild(initialBuild)); setLinkError(''); }
    catch { setLinkError('Link cấu hình không hợp lệ. Hãy chọn lại linh kiện hoặc mở bản đã lưu.'); setBuild({ mode: 'new', budget: 0, items: [] }); }
  }, [initialBuild]);
  useEffect(() => {
    let active = true;
    setLoadingCatalog(true); setCatalogError('');
    (async () => {
      const items = []; let page = 1;
      do {
        const { data } = await pcBuilderApi.catalog(page);
        if (!active) return;
        items.push(...data.items); setSlots(data.slots); page = data.next_page;
      } while (page);
      setCatalog(items);
    })().catch(e => { if (active) setCatalogError(e.message); }).finally(() => { if (active) setLoadingCatalog(false); });
    return () => { active = false; };
  }, [reload]);
  useEffect(() => {
    const abort = new AbortController();
    setEvaluation(null); setValidationError(null); setAcknowledgedKey('');
    const timer = setTimeout(() => {
      pcBuilderApi.validate(build, abort.signal).then(({ data }) => {
        if (!abort.signal.aborted) setEvaluation({ key, result: data });
      }).catch(e => { if (!abort.signal.aborted) setValidationError({ key, message: e.message }); });
    }, 250);
    return () => { clearTimeout(timer); abort.abort(); };
  }, [key, reload]);
  const changeItem = (id, patch) => setBuild(b => ({ ...b, items: b.items.map(i => i.variant_id === id ? { ...i, ...patch } : i) }));
  const remove = id => setBuild(b => ({ ...b, items: b.items.filter(i => i.variant_id !== id) }));
  const select = item => {
    setBuild(b => ({ ...b, items: [
      ...b.items.filter(i => i.variant_id !== item.variant_id && (picker.max_quantity > 1 || byId.get(i.variant_id)?.type !== picker.id)),
      { variant_id: item.variant_id, quantity: 1, source: 'catalog' },
    ] }));
    setPicker(null);
  };
  const saveLocal = () => {
    try { localStorage.setItem('geark_pc_build_v1', encodePcBuild(build)); toast.success('Đã lưu cấu hình trên thiết bị này.'); }
    catch { toast.error('Trình duyệt không cho phép lưu cấu hình.'); }
  };
  const restore = () => {
    try {
      const raw = localStorage.getItem('geark_pc_build_v1');
      if (!raw) return toast.info('Chưa có cấu hình đã lưu.');
      setBuild(decodePcBuild(raw)); setLinkError('');
    } catch { toast.error('Không đọc được cấu hình đã lưu.'); }
  };
  const add = async () => {
    if (!token) return openAuthModal('login');
    setSaving(true);
    try {
      await pcBuilderApi.addToCart({ ...build, acknowledge_unknown: acknowledgedKey === key });
      await fetchCart(); toast.success('Đã thêm bộ PC vào giỏ.'); onNavigate('checkout');
    } catch (e) { toast.error(e.message); setEvaluation(null); setValidationError(null); setReload(r => r + 1); }
    finally { setSaving(false); }
  };
  const suggest = async () => {
    setSaving(true); setSuggestion('');
    try {
      const { data } = await pcBuilderApi.suggest(build);
      setSuggestion(data.message);
      if (data.found) { setBuild(data.build); setAcknowledgedKey(''); }
    } catch (e) { toast.error(e.message); }
    finally { setSaving(false); }
  };
  const subtotal = result?.subtotal ?? build.items.reduce((n, i) => n + (i.source === 'owned' ? 0 : (byId.get(i.variant_id)?.price || 0) * i.quantity), 0);
  const missingCatalog = build.items.filter(i => !byId.has(i.variant_id));
  return <Container maxWidth="lg" sx={{ py: 4 }}>
    <Paper sx={{ p: { xs: 2, md: 4 }, mb: 3, bgcolor: '#171923', color: 'white', borderRadius: 3 }}>
      <Chip label="BUILD PC · KIỂM TRA THEO LUẬT" color="primary" size="small" />
      <Typography component="h1" variant="h4" sx={{ fontWeight: 900, mt: 2 }}>Tự chọn linh kiện. Hiểu rõ cấu hình.</Typography>
      <Typography sx={{ mt: 1, color: '#CBD5E1' }}>Lắp máy mới hoặc nâng cấp máy đang có. Xem các điểm phù hợp, xung đột và thông tin cần kỹ thuật xác minh.</Typography>
      <Button sx={{ mt: 2, color: 'white' }} onClick={() => onNavigate('setup-builder')}>Chuyển sang phối góc gaming →</Button>
    </Paper>
    {linkError && <Alert severity="error" sx={{ mb: 2 }}>{linkError}</Alert>}
    {catalogError && <Alert severity="error" action={<Button onClick={() => setReload(r => r + 1)}>Thử lại</Button>}>{catalogError}</Alert>}
    <Stack direction={{ xs: 'column', md: 'row' }} spacing={3} alignItems="flex-start">
      <Box sx={{ flex: 1, width: '100%', minWidth: 0 }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ mb: 2 }}>
          <TextField select fullWidth label="Nhu cầu" value={build.mode} disabled={saving} onChange={e => setBuild(b => ({ ...b, mode: e.target.value, items: b.items.map(i => ({ ...i, source: e.target.value === 'new' ? 'catalog' : i.source })) }))}>
            <MenuItem value="new">Lắp máy mới</MenuItem><MenuItem value="upgrade">Nâng cấp máy đang có</MenuItem>
          </TextField>
          <TextField fullWidth label="Ngân sách tiền hàng (₫)" type="number" value={build.budget || ''} disabled={saving} helperText="Để trống nếu chưa giới hạn; chưa gồm vận chuyển" onChange={e => { const n = Number(e.target.value); if (Number.isSafeInteger(n) && n >= 0 && n <= 1e10) setBuild(b => ({ ...b, budget: n })); }} />
        </Stack>
        {build.mode === 'upgrade' && <Alert severity="info" sx={{ mb: 2 }}>Chọn model trong catalog và đánh dấu “Đã có”. Model chưa có trong catalog cần kỹ thuật bổ sung; không tự suy đoán thông số.</Alert>}
        <Button variant="outlined" disabled={saving || loadingCatalog || !!catalogError} onClick={suggest} sx={{ mb: 2 }}>Gợi ý các slot còn trống theo ngân sách</Button>
        {suggestion && <Alert severity="info" sx={{ mb: 2 }}>{suggestion}</Alert>}
        {loadingCatalog ? <Alert severity="info">Đang tải linh kiện…</Alert> : slots.map(slot => {
          const lines = build.items.filter(i => byId.get(i.variant_id)?.type === slot.id);
          const available = catalog.filter(i => i.type === slot.id).length;
          return <Paper key={slot.id} variant="outlined" sx={{ p: 2, mb: 1.5, borderRadius: 2 }}>
            <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1}>
              <Typography component="h2" variant="subtitle1" fontWeight={800}>{slot.label}</Typography>
              <Button disabled={saving || !available} onClick={() => { setPicker(slot); setSearch(''); }}>Chọn {slot.label}</Button>
            </Stack>
            {!available && <Typography color="text.secondary" variant="body2">Chưa có linh kiện thuộc nhóm này trong catalog.</Typography>}
            {available > 0 && !lines.length && <Typography color="text.secondary" variant="body2">{slot.id === 'gpu' || slot.id === 'cooler' ? 'Tùy cấu hình, hệ thống sẽ kiểm tra có cần chọn thêm.' : 'Chưa chọn linh kiện.'}</Typography>}
            {lines.map(line => {
              const item = byId.get(line.variant_id);
              return <Box key={line.variant_id} sx={{ mt: 1.5, pt: 1.5, borderTop: '1px solid', borderColor: 'divider' }}>
                <Typography fontWeight={700}>{item.product_name} · {item.variant_name}</Typography>
                <Typography variant="body2" color="text.secondary">{item.sku} · {line.source === 'owned' ? 'Không tính vào giá mua' : formatPrice(item.price)}</Typography>
                <Stack direction="row" spacing={1} sx={{ mt: 1, flexWrap: 'wrap', gap: 1 }} alignItems="center">
                  {slot.max_quantity > 1 && <TextField select size="small" label="Số lượng" value={line.quantity} disabled={saving} sx={{ width: 105 }} onChange={e => changeItem(line.variant_id, { quantity: Number(e.target.value) })}>{Array.from({ length: slot.max_quantity }, (_, i) => <MenuItem key={i} value={i + 1}>{i + 1}</MenuItem>)}</TextField>}
                  {build.mode === 'upgrade' && <FormControlLabel control={<Checkbox disabled={saving} checked={line.source === 'owned'} onChange={e => changeItem(line.variant_id, { source: e.target.checked ? 'owned' : 'catalog' })} />} label="Đã có" />}
                  <Chip size="small" color={item.verified ? 'success' : 'default'} label={item.verified ? 'Có thông số đã xác minh' : 'Thiếu thông số xác minh'} />
                  <Button color="error" disabled={saving} onClick={() => remove(line.variant_id)}>Bỏ chọn</Button>
                </Stack>
              </Box>;
            })}
          </Paper>;
        })}
        {!loadingCatalog && missingCatalog.map(i => <Alert key={i.variant_id} severity="warning" sx={{ mb: 1 }} action={<Button disabled={saving} onClick={() => remove(i.variant_id)}>Bỏ chọn</Button>}>Biến thể #{i.variant_id} không còn trong catalog đang bán. Kết quả backend vẫn kiểm tra cấu hình này.</Alert>)}
        <Stack direction="row" flexWrap="wrap" gap={1} sx={{ mt: 2 }}>
          <Button onClick={saveLocal}>Lưu trên thiết bị</Button><Button disabled={saving} onClick={restore}>Mở bản đã lưu</Button>
          <Button onClick={() => shareOrCopyLink({ title: 'Cấu hình PC GearK', text: 'Xem cấu hình PC và các kiểm tra tương thích', url: `${window.location.origin}/build-pc?pc=${encodeURIComponent(encodePcBuild(build))}`, toast })}>Chia sẻ</Button>
          <Button color="error" disabled={saving} onClick={() => setBuild(b => ({ ...b, items: [] }))}>Chọn lại</Button>
        </Stack>
      </Box>
      <Paper variant="outlined" sx={{ p: 2.5, width: { xs: '100%', md: 360 }, flexShrink: 0, position: { md: 'sticky' }, top: 100, borderRadius: 3 }}>
        <Typography variant="overline">Tiền linh kiện mua mới</Typography>
        <Typography variant="h5" fontWeight={900} sx={{ mb: 2 }}>{formatPrice(subtotal)}</Typography>
        <CompatibilityPanel result={result} loading={loading} error={error} />
        {error && <Button onClick={() => { setValidationError(null); setReload(r => r + 1); }}>Kiểm tra lại</Button>}
        {result?.requires_acknowledgement && <FormControlLabel sx={{ mt: 2 }} control={<Checkbox disabled={saving} checked={acknowledgedKey === key} onChange={e => setAcknowledgedKey(e.target.checked ? key : '')} />} label={<Typography variant="body2">Tôi đã đọc các mục chưa xác minh và hiểu đây chưa phải bộ PC được bảo đảm tương thích.</Typography>} />}
        <Button fullWidth variant="contained" sx={{ mt: 2 }} disabled={saving || loading || !result?.can_add || (result?.requires_acknowledgement && acknowledgedKey !== key)} onClick={add}>{saving ? 'Đang xác nhận…' : 'Thêm bộ PC và thanh toán'}</Button>
      </Paper>
    </Stack>
    <Dialog open={!!picker} onClose={() => setPicker(null)} fullWidth maxWidth="sm">
      <DialogTitle>Chọn {picker?.label}</DialogTitle>
      <DialogContent>
        <TextField autoFocus fullWidth label="Tìm tên hoặc SKU" value={search} onChange={e => setSearch(e.target.value)} sx={{ mt: 1, mb: 2 }} />
        {catalog.filter(i => i.type === picker?.id && `${i.product_name} ${i.variant_name} ${i.sku}`.toLowerCase().includes(search.toLowerCase())).map(item => <Paper variant="outlined" key={item.variant_id} sx={{ p: 2, mb: 1 }}>
          <Typography fontWeight={700}>{item.product_name} · {item.variant_name}</Typography>
          <Typography variant="body2">{item.sku} · {formatPrice(item.price)} · Còn {item.stock}</Typography>
          <Typography color="text.secondary" variant="caption">{item.verified ? 'Có thông số; kiểm tra cả bộ sau khi chọn.' : 'Chưa đủ thông số để xác nhận tương thích.'}</Typography>
          <Button fullWidth sx={{ mt: 1 }} disabled={build.mode === 'new' && item.stock < 1} onClick={() => select(item)}>Chọn biến thể này</Button>
        </Paper>)}
        <Button onClick={() => setPicker(null)}>Đóng</Button>
      </DialogContent>
    </Dialog>
  </Container>;
}
