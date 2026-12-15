import React, { useEffect, useState } from 'react';
import { Alert, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { pcBuilderApi } from '../../api/pcBuilderApi';
export default function PcProfileEditor({ variant, onClose, onSaved }) {
  const [schema, setSchema] = useState(null);
  const [type, setType] = useState('cpu');
  const [verified, setVerified] = useState(false);
  const [source, setSource] = useState('');
  const [facts, setFacts] = useState('{}');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true; setSchema(null); setError('');
    pcBuilderApi.profile(variant.variant_id).then(({ data }) => {
      if (!active) return;
      setSchema(data); setType(data.profile?.type || 'cpu'); setVerified(data.profile?.verified || false); setSource(data.profile?.source || '');
      setFacts(JSON.stringify(data.profile?.facts || Object.fromEntries(Object.keys(data.fields.cpu).map(k => [k, null])), null, 2));
    }).catch(e => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [variant.variant_id]);
  const save = async (remove = false) => {
    setError(''); setBusy(true);
    try {
      await pcBuilderApi.saveProfile(variant.variant_id, remove ? null : { schema_version: 1, type, verified, source, facts: JSON.parse(facts) });
      onSaved(); onClose();
    } catch (e) { setError(e instanceof SyntaxError ? 'Thông số phải là JSON hợp lệ.' : e.message); }
    finally { setBusy(false); }
  };
  return <Dialog open onClose={busy ? undefined : onClose} fullWidth maxWidth="md">
    <DialogTitle>Thông số Build PC · {variant.variant_name}</DialogTitle>
    <DialogContent>
      <Stack spacing={2} sx={{ pt: 1 }}>
        <Alert severity="info">Chỉ nhập dữ liệu đã đối chiếu với đúng model/revision. Để null nếu chưa biết. Dữ liệu này tách khỏi bảng thông số hiển thị thông thường.</Alert>
        {error && <Alert severity="error">{error}</Alert>}
        {schema && <>
          <TextField select label="Loại linh kiện" disabled={busy} value={type} onChange={e => { setType(e.target.value); setVerified(false); setFacts(JSON.stringify(Object.fromEntries(Object.keys(schema.fields[e.target.value]).map(k => [k, null])), null, 2)); }}>{schema.slots.map(s => <MenuItem key={s.id} value={s.id}>{s.label}</MenuItem>)}</TextField>
          <TextField label="Nguồn thông số / hồ sơ kiểm chứng" disabled={busy} value={source} onChange={e => setSource(e.target.value)} helperText="Ghi URL tài liệu hãng hoặc mã hồ sơ kiểm chứng, revision và ngày kiểm tra." />
          <Typography variant="body2">Kiểu trường: {Object.entries(schema.fields[type]).map(([k, t]) => `${k}: ${t}`).join(' · ')}</Typography>
          <Alert severity="warning">capacity_gb là dung lượng cả kit RAM; modules là số thanh trong một kit. bios_cpu_skus là SKU CPU đã xác minh với BIOS của hàng bán. power_connectors là object như {JSON.stringify({ atx_24: 1, eps_8: 1 })}; không dùng cáp chưa được xác minh. Luật nguồn ×1,3 chỉ là ước tính.</Alert>
          <TextField label="Thông số có cấu trúc (JSON)" multiline minRows={12} disabled={busy} value={facts} onChange={e => { setFacts(e.target.value); setVerified(false); }} slotProps={{ input: { sx: { fontFamily: 'monospace', fontSize: 13 } } }} />
          <FormControlLabel control={<Checkbox checked={verified} disabled={busy} onChange={e => setVerified(e.target.checked)} />} label="Tôi đã xác minh các thông số được nhập; các trường chưa biết vẫn để null." />
        </>}
      </Stack>
    </DialogContent>
    <DialogActions><Button disabled={busy} onClick={onClose}>Đóng</Button><Button color="warning" disabled={!schema || busy} onClick={() => save(true)}>Gỡ hồ sơ PC</Button><Button variant="contained" disabled={!schema || busy} onClick={() => save(false)}>Lưu hồ sơ</Button></DialogActions>
  </Dialog>;
}
