import React from 'react';
import { Alert, Box, Chip, Stack, Typography } from '@mui/material';
const STATUS = { incompatible: ['error', 'Có xung đột'], incomplete: ['info', 'Chưa đủ linh kiện'], needs_information: ['warning', 'Cần xác minh thêm'], compatible_with_warnings: ['warning', 'Đạt kiểm tra, có lưu ý'], compatible: ['success', 'Đạt các kiểm tra hiện có'] };
export default function CompatibilityPanel({ result, loading, error }) {
  if (loading) return <Alert severity="info">Đang kiểm tra lại cấu hình…</Alert>;
  if (error) return <Alert severity="error">{error}</Alert>;
  if (!result) return <Alert severity="info">Chọn linh kiện để xem kết quả kiểm tra.</Alert>;
  const [severity, title] = STATUS[result.status] || STATUS.needs_information;
  const issues = result.checks.filter(c => c.result !== 'pass');
  return <Stack spacing={1.5} aria-live="polite">
    <Alert severity={severity}><strong>{title}</strong><br />{result.scope}</Alert>
    <Chip size="small" sx={{ alignSelf: 'flex-start' }} label={`${result.checks.filter(c => c.result === 'pass').length}/${result.checks.length} kiểm tra đạt`} />
    {issues.map((c, i) => <Box key={`${c.rule_id}-${i}`} sx={{ borderLeft: '3px solid', borderColor: c.result === 'fail' && c.severity === 'error' ? 'error.main' : 'warning.main', pl: 1.5 }}>
      <Typography variant="body2">{c.message}</Typography>
      <Typography variant="caption" color="text.secondary">{c.result === 'unknown' ? 'Chưa xác minh' : 'Cần điều chỉnh'} · {c.rule_id}</Typography>
    </Box>)}
    <details><summary>Các kiểm tra đã đạt</summary>{result.checks.filter(c => c.result === 'pass').map((c, i) => <Typography key={i} variant="body2" sx={{ mt: 1 }}>{c.message}</Typography>)}</details>
    <Typography variant="caption" color="text.secondary">Bộ luật {result.ruleset_version}. Giá và tồn kho được kiểm tra lại khi đặt hàng.</Typography>
  </Stack>;
}
