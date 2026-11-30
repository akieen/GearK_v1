import React, { useState, useEffect, useCallback } from 'react';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import Avatar from '@mui/material/Avatar';
import Chip from '@mui/material/Chip';
import TextField from '@mui/material/TextField';
import Select from '@mui/material/Select';
import MenuItem from '@mui/material/MenuItem';
import Radio from '@mui/material/Radio';
import Tooltip from '@mui/material/Tooltip';
import Drawer from '@mui/material/Drawer';
import Tabs from '@mui/material/Tabs';
import Tab from '@mui/material/Tab';
import Divider from '@mui/material/Divider';
import CircularProgress from '@mui/material/CircularProgress';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';
import Dialog from '@mui/material/Dialog';
import DialogTitle from '@mui/material/DialogTitle';
import DialogContent from '@mui/material/DialogContent';
import DialogActions from '@mui/material/DialogActions';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Rating from '@mui/material/Rating';

import AddIcon from '@mui/icons-material/Add';
import CloseIcon from '@mui/icons-material/Close';
import ManageAccountsOutlinedIcon from '@mui/icons-material/SecurityOutlined';
import SearchIcon from '@mui/icons-material/Search';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import LockOpenOutlinedIcon from '@mui/icons-material/LockOpenOutlined';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import PersonOutlineIcon from '@mui/icons-material/PersonOutlined';
import ShoppingBagOutlinedIcon from '@mui/icons-material/ShoppingBagOutlined';
import LocationOnOutlinedIcon from '@mui/icons-material/LocationOnOutlined';
import StarBorderOutlinedIcon from '@mui/icons-material/StarBorderOutlined';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';

import { authApi } from '../../api/authApi';
import { formatDate, formatPrice } from '../../utils/formatters';
import AdminPagination from '../../components/common/AdminPagination';

const ROLE_OPTIONS = [
  { value: 'staff', title: '👔 Nhân viên (Staff)', desc: 'Quản lý đơn hàng, thêm sửa sản phẩm, kiểm kho; không có quyền xóa và quản lý nhân sự.', color: '#4F46E5', bg: '#EEF2FF' },
  { value: 'customer', title: '🛒 Khách hàng (Customer)', desc: 'Tài khoản người dùng thông thường, mua sắm và theo dõi đơn cá nhân.', color: '#059669', bg: '#ECFDF5' },
  { value: 'admin', title: '👑 Quản trị viên (Admin)', desc: 'Toàn quyền tối cao với hệ thống, xóa dữ liệu và phân quyền nhân sự.', color: '#DC2626', bg: '#FEF2F2' },
];

export default function UsersTab({ user, isAdmin = true, toast }) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const canManage = isAdmin ?? true;

  const [users, setUsers] = useState([]);
  const [summary, setSummary] = useState({ total_users: 0, total_admins: 0, total_staff: 0, total_customers: 0 });
  const [loading, setLoading] = useState(false);
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [page, setPage] = useState(0);
  const [limit, setLimit] = useState(10);
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total_pages: 1, total_items: 0 });

  // Modal: Thêm Nhân viên
  const [showAddModal, setShowAddModal] = useState(false);
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [staffPhone, setStaffPhone] = useState('');
  const [submittingStaff, setSubmittingStaff] = useState(false);

  // Modal: Phân quyền
  const [editingUser, setEditingUser] = useState(null);
  const [selectedRole, setSelectedRole] = useState('staff');
  const [submittingRole, setSubmittingRole] = useState(false);

  // Drawer: Chi tiết khách hàng
  const [detailUser, setDetailUser] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailTab, setDetailTab] = useState('overview'); // 'overview' | 'orders' | 'addresses' | 'reviews'

  // Fetch danh sách người dùng
  const fetchUsers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authApi.getUsers({
        page: page + 1,
        limit,
        role: roleFilter !== 'all' ? roleFilter : undefined,
        status: statusFilter !== 'all' ? statusFilter : undefined,
        search: searchTerm.trim() || undefined,
      });
      if (res.success && res.data) {
        setUsers(res.data.items || []);
        if (res.data.pagination) setPagination(res.data.pagination);
        if (res.data.summary) setSummary(res.data.summary);
      }
    } catch (err) {
      toast?.error?.(err.message || 'Lỗi nạp danh sách người dùng');
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, limit, roleFilter, statusFilter, searchTerm]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  // Tạo tài khoản nhân viên
  const handleCreateStaff = async (e) => {
    e.preventDefault();
    if (!staffName.trim() || !staffEmail.trim() || !staffPassword.trim()) {
      return toast.warning('Vui lòng nhập đầy đủ thông tin nhân viên');
    }

    const pwd = staffPassword.trim();
    if (pwd.length < 9) {
      return toast.warning('Mật khẩu nhân viên phải có ít nhất 9 ký tự');
    }
    if (!/[A-Z]/.test(pwd)) {
      return toast.warning('Mật khẩu phải chứa ít nhất 1 chữ hoa');
    }
    if (!/[a-z]/.test(pwd)) {
      return toast.warning('Mật khẩu phải chứa ít nhất 1 chữ thường');
    }
    if (!/[0-9]/.test(pwd)) {
      return toast.warning('Mật khẩu phải chứa ít nhất 1 số');
    }
    if (!/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?`~]/.test(pwd)) {
      return toast.warning('Mật khẩu phải chứa ít nhất 1 ký tự đặc biệt (!@#$%...)');
    }

    const cleanPhone = staffPhone.trim();
    if (cleanPhone && !/^[0-9]{10,11}$/.test(cleanPhone)) {
      return toast.warning('Số điện thoại phải từ 10-11 số và không chứa chữ cái');
    }

    try {
      setSubmittingStaff(true);
      const res = await authApi.createStaff({
        full_name: staffName.trim(),
        email: staffEmail.trim(),
        password: pwd,
        phone: cleanPhone || undefined,
      });
      if (res.success) {
        toast.success(`Đã tạo tài khoản nhân viên cho "${staffName.trim()}" thành công!`);
        setStaffName(''); setStaffEmail(''); setStaffPassword(''); setStaffPhone('');
        setShowAddModal(false);
        fetchUsers();
      }
    } catch (err) {
      toast.error(err.message || 'Lỗi tạo nhân viên');
    } finally {
      setSubmittingStaff(false);
    }
  };

  // Cập nhật phân quyền vai trò
  const handleUpdateRole = async (e) => {
    e.preventDefault();
    if (!editingUser) return;
    try {
      setSubmittingRole(true);
      const res = await authApi.updateUserRole(editingUser.user_id, selectedRole);
      if (res.success) {
        toast.success(`Đã cập nhật vai trò cho "${editingUser.full_name}" sang ${selectedRole.toUpperCase()}`);
        setEditingUser(null);
        fetchUsers();
      }
    } catch (err) {
      toast.error(err.message || 'Lỗi cập nhật vai trò');
    } finally {
      setSubmittingRole(false);
    }
  };

  // Khóa / Mở khóa tài khoản (Thay thế hoàn toàn nút Xóa khách hàng)
  const handleToggleStatus = async (targetUser) => {
    if (targetUser.user_id === user?.user_id) {
      return toast.warning('Bạn không thể tự khóa tài khoản của chính mình!');
    }
    const nextStatus = targetUser.status === 'blocked' ? 'active' : 'blocked';
    const actionText = nextStatus === 'blocked' ? 'khóa tài khoản' : 'mở khóa tài khoản';

    if (!window.confirm(`Bạn có chắc chắn muốn ${actionText} của "${targetUser.full_name}" (${targetUser.email})?`)) {
      return;
    }

    try {
      const res = await authApi.updateUserStatus(targetUser.user_id, nextStatus);
      if (res.success) {
        toast.success(res.message || `Cập nhật trạng thái thành công`);
        fetchUsers();
        if (detailUser && detailUser.user_id === targetUser.user_id) {
          setDetailUser((prev) => prev ? { ...prev, status: nextStatus } : null);
        }
      }
    } catch (err) {
      toast.error(err.message || 'Lỗi cập nhật trạng thái tài khoản');
    }
  };

  // Mở Drawer xem chi tiết khách hàng
  const handleOpenDetail = async (targetUser) => {
    setLoadingDetail(true);
    setDetailTab('overview');
    try {
      const res = await authApi.getUserDetail(targetUser.user_id);
      if (res.success && res.data) {
        setDetailUser(res.data);
      } else {
        setDetailUser(targetUser);
      }
    } catch (err) {
      toast?.error?.(err.message || 'Lỗi tải chi tiết người dùng');
      setDetailUser(targetUser);
    } finally {
      setLoadingDetail(false);
    }
  };

  const getRoleBadge = (role) => {
    switch (role) {
      case 'admin':
        return { label: '👑 Admin', bg: '#FEE2E2', color: '#DC2626' };
      case 'staff':
        return { label: '👔 Nhân viên', bg: '#E0E7FF', color: '#4F46E5' };
      default:
        return { label: '🛒 Khách hàng', bg: '#ECFDF5', color: '#059669' };
    }
  };

  const getStatusBadge = (status) => {
    if (status === 'blocked') {
      return { label: 'Đã khóa', bg: '#FEF2F2', color: '#DC2626', icon: <LockOutlinedIcon sx={{ fontSize: 13 }} /> };
    }
    return { label: 'Hoạt động', bg: '#ECFDF5', color: '#059669', icon: <CheckCircleIcon sx={{ fontSize: 13 }} /> };
  };

  const kpis = [
    { label: 'Tổng khách hàng', val: summary.total_customers, color: '#059669', desc: 'Thành viên GearK' },
    { label: 'Nhân viên vận hành', val: summary.total_staff, color: '#4F46E5', desc: 'Xử lý đơn & kho' },
    { label: 'Quản trị viên (Admin)', val: summary.total_admins, color: '#DC2626', desc: 'Toàn quyền hệ thống' },
    { label: 'Tổng tài khoản', val: summary.total_users, color: '#1E293B', desc: 'Toàn bộ tài khoản' },
  ];

  return (
    <Box>
      {/* Header */}
      <Stack direction={{ xs: 'column', sm: 'row' }} sx={{ justifyContent: 'space-between', alignItems: { xs: 'stretch', sm: 'center' }, gap: 1.5, mb: 2.5 }}>
        <Box>
          <Typography sx={{ fontSize: 20, fontWeight: 800 }}>Quản Lý Khách Hàng & Người Dùng</Typography>
          <Typography sx={{ fontSize: 13, color: 'text.secondary', mt: 0.5 }}>
            Theo dõi thông tin khách hàng, lịch sử mua hàng, chi tiêu và quản lý trạng thái tài khoản
          </Typography>
        </Box>
        {canManage && (
          <Button
            variant="contained"
            startIcon={<AddIcon />}
            onClick={() => setShowAddModal(true)}
            sx={{ width: { xs: '100%', sm: 'auto' }, whiteSpace: 'nowrap' }}
          >
            Thêm Nhân Viên (Staff)
          </Button>
        )}
      </Stack>

      {/* KPI Cards */}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', lg: 'repeat(4, 1fr)' }, gap: 2, mb: 2.5 }}>
        {kpis.map((k, i) => (
          <Paper key={i} elevation={0} sx={{ p: 2.25, borderRadius: 3, border: '1px solid #EEF2F6', bgcolor: '#FFF' }}>
            <Typography sx={{ fontSize: 26, fontWeight: 800, color: k.color }}>{k.val}</Typography>
            <Typography sx={{ fontSize: 13.5, fontWeight: 700, color: '#1E293B', mt: 0.5 }}>{k.label}</Typography>
            <Typography sx={{ fontSize: 12, color: '#94A3B8', mt: 0.25 }}>{k.desc}</Typography>
          </Paper>
        ))}
      </Box>

      {/* Filter Bar */}
      <Paper elevation={0} sx={{ p: 2, mb: 2.5, borderRadius: 3, border: '1px solid #EEF2F6', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1.5 }}>
        {/* Role tabs */}
        <Stack direction="row" spacing={1} flexWrap="wrap">
          {[
            { id: 'all', label: 'Tất cả' },
            { id: 'customer', label: `Khách hàng (${summary.total_customers})` },
            { id: 'staff', label: `Nhân viên (${summary.total_staff})` },
            { id: 'admin', label: `Admin (${summary.total_admins})` },
          ].map((tab) => {
            const active = roleFilter === tab.id;
            return (
              <Button
                key={tab.id}
                size="small"
                variant={active ? 'contained' : 'outlined'}
                onClick={() => { setRoleFilter(tab.id); setPage(0); }}
                sx={{
                  borderRadius: 5,
                  px: 2,
                  py: 0.5,
                  fontSize: 13,
                  fontWeight: active ? 700 : 500,
                  borderColor: active ? 'primary.main' : '#E2E8F0',
                  color: active ? '#FFF' : 'text.secondary',
                }}
              >
                {tab.label}
              </Button>
            );
          })}
        </Stack>

        {/* Status Filter & Search */}
        <Stack direction="row" spacing={1.5} alignItems="center" sx={{ width: { xs: '100%', md: 'auto' } }}>
          <Select
            size="small"
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); setPage(0); }}
            sx={{ minWidth: 140, borderRadius: 5, fontSize: 13, bgcolor: '#F8FAFC' }}
          >
            <MenuItem value="all">Tất cả trạng thái</MenuItem>
            <MenuItem value="active">Hoạt động</MenuItem>
            <MenuItem value="blocked">Đã bị khóa</MenuItem>
          </Select>

          <TextField
            size="small"
            placeholder="Tìm tên, email, SĐT..."
            value={searchTerm}
            onChange={(e) => { setSearchTerm(e.target.value); setPage(0); }}
            InputProps={{ endAdornment: <SearchIcon sx={{ fontSize: 18, color: 'text.disabled' }} /> }}
            sx={{
              width: { xs: '100%', sm: 240 },
              '& .MuiOutlinedInput-root': { borderRadius: 5, bgcolor: '#F8FAFC' },
              '& input': { fontSize: 13, py: 0.85 },
            }}
          />
        </Stack>
      </Paper>

      {/* Users Table */}
      <Paper elevation={0} sx={{ borderRadius: 4, border: '1px solid #EEF2F6', overflow: 'hidden', mb: 4 }}>
        <TableContainer sx={{ width: '100%', overflowX: 'auto' }}>
          <Table size="small" sx={{ minWidth: 1100, tableLayout: 'auto' }}>
            <TableHead>
              <TableRow sx={{ bgcolor: '#F8FAFC' }}>
                <TableCell sx={{ fontWeight: 700, fontSize: 13, width: '20%' }}>Khách hàng / Người dùng</TableCell>
                <TableCell sx={{ fontWeight: 700, fontSize: 13, width: '11%' }}>Số điện thoại</TableCell>
                <TableCell sx={{ fontWeight: 700, fontSize: 13, width: '10%' }}>Vai trò</TableCell>
                <TableCell sx={{ fontWeight: 700, fontSize: 13, width: '15%' }}>Phạm vi quyền hạn</TableCell>
                <TableCell sx={{ fontWeight: 700, fontSize: 13, width: '13%' }}>Mua hàng & Chi tiêu</TableCell>
                <TableCell sx={{ fontWeight: 700, fontSize: 13, width: '9%' }}>Trạng thái</TableCell>
                <TableCell sx={{ fontWeight: 700, fontSize: 13, width: '10%' }}>Ngày tạo</TableCell>
                <TableCell align="center" sx={{ fontWeight: 700, fontSize: 13, width: '12%', minWidth: 230 }}>Thao tác</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {loading ? (
                <TableRow><TableCell colSpan={8} align="center" sx={{ py: 5, color: 'text.secondary' }}>Đang tải danh sách người dùng...</TableCell></TableRow>
              ) : users.length === 0 ? (
                <TableRow><TableCell colSpan={8} align="center" sx={{ py: 5, color: 'text.secondary' }}>Không tìm thấy người dùng nào phù hợp</TableCell></TableRow>
              ) : (
                users.map((u) => {
                  const roleBadge = getRoleBadge(u.role);
                  const statusBadge = getStatusBadge(u.status);
                  const isCurrentUser = u.user_id === user?.user_id;
                  const isBlocked = u.status === 'blocked';
                  const permissionText = u.role === 'admin' ? 'Toàn quyền quản trị & nhân sự' : u.role === 'staff' ? 'Xử lý đơn, kho hàng, sản phẩm' : 'Mua hàng & Đánh giá';

                  return (
                    <TableRow key={u.user_id} hover sx={{ bgcolor: isBlocked ? '#FFF5F5' : 'inherit' }}>
                      {/* Name & Email */}
                      <TableCell sx={{ py: 1.5 }}>
                        <Stack direction="row" alignItems="center" spacing={1.25}>
                          <Avatar sx={{ width: 36, height: 36, fontSize: 13.5, fontWeight: 800, bgcolor: roleBadge.bg, color: roleBadge.color }}>
                            {u.full_name?.charAt(0).toUpperCase() || 'U'}
                          </Avatar>
                          <Box sx={{ minWidth: 0 }}>
                            <Typography
                              sx={{
                                fontWeight: 700,
                                fontSize: 13.5,
                                color: '#1E293B',
                                cursor: 'pointer',
                                '&:hover': { color: 'primary.main', textDecoration: 'underline' },
                              }}
                              onClick={() => handleOpenDetail(u)}
                            >
                              {u.full_name}{' '}
                              {isCurrentUser && <Box component="span" sx={{ fontSize: 11, fontWeight: 800, color: 'primary.main' }}>(Bạn)</Box>}
                            </Typography>
                            <Typography sx={{ fontSize: 12, color: 'text.secondary' }}>{u.email}</Typography>
                          </Box>
                        </Stack>
                      </TableCell>

                      {/* Phone */}
                      <TableCell sx={{ fontSize: 12.5, color: u.phone ? '#1E293B' : 'text.disabled', whiteSpace: 'nowrap' }}>
                        {u.phone || 'Chưa cập nhật'}
                      </TableCell>

                      {/* Role */}
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>
                        <Chip label={roleBadge.label} size="small" sx={{ bgcolor: roleBadge.bg, color: roleBadge.color, fontWeight: 700, fontSize: 11.5 }} />
                      </TableCell>

                      {/* Permission text (Phạm vi phân quyền) */}
                      <TableCell>
                        <Typography sx={{ fontSize: 12, color: '#475569', fontWeight: 500, lineHeight: 1.4 }}>
                          {permissionText}
                        </Typography>
                      </TableCell>

                      {/* Orders & Spending */}
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>
                        <Typography sx={{ fontSize: 12.5, fontWeight: 700, color: '#1E293B' }}>
                          {u.order_count || 0} đơn hàng
                        </Typography>
                        <Typography sx={{ fontSize: 12, color: u.total_spent > 0 ? '#059669' : 'text.secondary', fontWeight: 600 }}>
                          · {formatPrice(u.total_spent || 0)}
                        </Typography>
                      </TableCell>

                      {/* Status */}
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>
                        <Chip
                          icon={statusBadge.icon}
                          label={statusBadge.label}
                          size="small"
                          sx={{
                            bgcolor: statusBadge.bg,
                            color: statusBadge.color,
                            fontWeight: 700,
                            fontSize: 11.5,
                            '& .MuiChip-icon': { color: 'inherit' },
                          }}
                        />
                      </TableCell>

                      {/* Registered Date */}
                      <TableCell sx={{ color: 'text.secondary', fontSize: 12.5, whiteSpace: 'nowrap' }}>
                        {formatDate(u.created_at)}
                      </TableCell>

                      {/* Action buttons (Xem chi tiết, Phân quyền, Khóa/Mở khóa - KHÔNG CÓ NÚT XÓA) */}
                      <TableCell align="center" sx={{ whiteSpace: 'nowrap' }}>
                        <Stack direction="row" justifyContent="center" alignItems="center" spacing={0.75}>
                          {/* Xem chi tiết */}
                          <Tooltip title="Xem chi tiết khách hàng & lịch sử mua">
                            <Button
                              size="small"
                              variant="outlined"
                              onClick={() => handleOpenDetail(u)}
                              startIcon={<VisibilityOutlinedIcon sx={{ fontSize: 15 }} />}
                              sx={{
                                py: 0.4,
                                px: 1,
                                fontSize: 11.5,
                                fontWeight: 700,
                                color: '#0284C7',
                                borderColor: '#BAE6FD',
                                bgcolor: '#F0F9FF',
                                '&:hover': { bgcolor: '#E0F2FE', borderColor: '#38BDF8' },
                              }}
                            >
                              Chi tiết
                            </Button>
                          </Tooltip>

                          {/* Phân quyền */}
                          <Tooltip title="Phân quyền vai trò">
                            <Button
                              size="small"
                              variant="outlined"
                              onClick={() => { setEditingUser(u); setSelectedRole(u.role); }}
                              startIcon={<ManageAccountsOutlinedIcon sx={{ fontSize: 15 }} />}
                              sx={{
                                py: 0.4,
                                px: 1,
                                fontSize: 11.5,
                                fontWeight: 700,
                                color: '#4F46E5',
                                borderColor: '#C7D2FE',
                                bgcolor: '#EEF2FF',
                                '&:hover': { bgcolor: '#E0E7FF', borderColor: '#818CF8' },
                              }}
                            >
                              Phân quyền
                            </Button>
                          </Tooltip>

                          {/* Khóa / Mở khóa tài khoản (thay cho nút Xóa) */}
                          <Tooltip title={isBlocked ? "Mở khóa cho phép tài khoản hoạt động" : "Khóa tài khoản (ngăn đăng nhập)"}>
                            <span>
                              <Button
                                size="small"
                                variant="outlined"
                                disabled={isCurrentUser}
                                onClick={() => handleToggleStatus(u)}
                                startIcon={isBlocked ? <LockOpenOutlinedIcon sx={{ fontSize: 15 }} /> : <LockOutlinedIcon sx={{ fontSize: 15 }} />}
                                sx={{
                                  py: 0.4,
                                  px: 1,
                                  fontSize: 11.5,
                                  fontWeight: 700,
                                  color: isBlocked ? '#059669' : '#DC2626',
                                  borderColor: isBlocked ? '#A7F3D0' : '#FECACA',
                                  bgcolor: isBlocked ? '#ECFDF5' : '#FEF2F2',
                                  '&:hover': {
                                    bgcolor: isBlocked ? '#D1FAE5' : '#FEE2E2',
                                    borderColor: isBlocked ? '#34D399' : '#F87171',
                                  },
                                }}
                              >
                                {isBlocked ? 'Mở khóa' : 'Khóa'}
                              </Button>
                            </span>
                          </Tooltip>
                        </Stack>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </TableContainer>

        <AdminPagination
          count={pagination.total_items || 0}
          page={page}
          rowsPerPage={limit}
          onPageChange={(e, newPage) => setPage(newPage)}
          onRowsPerPageChange={(e) => {
            setLimit(parseInt(e.target.value, 10));
            setPage(0);
          }}
          rowsPerPageOptions={[5, 10, 20, 50]}
        />
      </Paper>

      {/* Bảng Ma trận Phân quyền Vai trò Hệ thống */}
      <Paper elevation={0} sx={{ p: 3, borderRadius: 4, border: '1px solid #EEF2F6', mb: 4, bgcolor: '#FFFFFF' }}>
        <Typography sx={{ fontSize: 16, fontWeight: 800, mb: 0.5, color: '#1E293B' }}>
          Bảng Phân Quyền Vai Trò Hệ Thống (Permissions Matrix)
        </Typography>
        <Typography sx={{ fontSize: 13, color: 'text.secondary', mb: 2 }}>
          Quy định rõ ràng quyền hạn của từng cấp tài khoản nhằm bảo đảm tính toàn vẹn và bảo mật dữ liệu của GearK
        </Typography>
        <TableContainer sx={{ width: '100%', overflowX: 'auto' }}>
          <Table size="small" sx={{ minWidth: 680 }}>
            <TableHead>
              <TableRow sx={{ bgcolor: '#F8FAFC' }}>
                <TableCell sx={{ fontWeight: 700, fontSize: 13 }}>Hành động / Phân hệ chức năng</TableCell>
                <TableCell sx={{ fontWeight: 700, fontSize: 13, color: '#DC2626 !important' }}>👑 Admin (Quản trị viên)</TableCell>
                <TableCell sx={{ fontWeight: 700, fontSize: 13, color: '#4F46E5 !important' }}>👔 Staff (Nhân viên)</TableCell>
                <TableCell sx={{ fontWeight: 700, fontSize: 13, color: '#059669 !important' }}>🛒 Customer (Khách hàng)</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {[
                ['Xem Dashboard thống kê & KPI doanh thu', '✔ Toàn quyền xem', '✔ Được xem', '✖ Không có quyền'],
                ['Quản lý Đơn hàng & Cập nhật giao hàng', '✔ Toàn quyền', '✔ Được xem & cập nhật trạng thái', 'Chỉ xem đơn của mình'],
                ['Thêm mới & Chỉnh sửa sản phẩm, Tồn kho', '✔ Toàn quyền', '✔ Được thêm & sửa', '✖ Không có quyền'],
                ['Xóa sản phẩm, xóa biến thể, xóa voucher', '✔ Có quyền xóa', '✖ BỊ CHẶN (Không được xóa)', '✖ Không có quyền'],
                ['Quản lý Nhân sự, Thêm Staff, Phân quyền', '✔ Độc quyền Admin', '✖ BỊ CHẶN (Ẩn menu)', '✖ Không có quyền'],
                ['Khóa / Mở khóa tài khoản khách hàng & nhân viên', '✔ Độc quyền Admin', '✖ BỊ CHẶN (Không có quyền)', '✖ Không có quyền'],
              ].map(([act, adm, stf, cus], i) => (
                <TableRow key={i} hover>
                  <TableCell sx={{ fontWeight: 600, fontSize: 13 }}>{act}</TableCell>
                  <TableCell sx={{ color: '#059669', fontSize: 12.5, fontWeight: 700 }}>{adm}</TableCell>
                  <TableCell sx={{ color: stf.startsWith('✖') ? '#DC2626' : '#059669', fontWeight: stf.startsWith('✖') ? 700 : 600, fontSize: 12.5 }}>{stf}</TableCell>
                  <TableCell sx={{ color: cus.startsWith('✖') ? '#DC2626' : 'text.secondary', fontSize: 12.5 }}>{cus}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>

      {/* Drawer: Xem Chi Tiết Khách Hàng */}
      <Drawer
        anchor="right"
        open={Boolean(detailUser)}
        onClose={() => setDetailUser(null)}
        PaperProps={{
          sx: { width: { xs: '100%', sm: 540 }, p: 0, bgcolor: '#F8FAFC' },
        }}
      >
        {detailUser && (
          <Box sx={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
            {/* Drawer Header */}
            <Box sx={{ p: 2.5, bgcolor: '#FFF', borderBottom: '1px solid #E2E8F0', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <Box>
                <Typography sx={{ fontWeight: 800, fontSize: 17, color: '#1E293B' }}>
                  {detailUser.full_name}
                </Typography>
                <Typography sx={{ fontSize: 12, color: 'text.secondary' }}>
                  ID: KH{String(detailUser.user_id).padStart(6, '0')} · Đăng ký: {formatDate(detailUser.created_at)}
                </Typography>
              </Box>
              <IconButton size="small" onClick={() => setDetailUser(null)}>
                <CloseIcon fontSize="small" />
              </IconButton>
            </Box>

            {/* Quick Status Bar */}
            <Box sx={{ px: 2.5, py: 1.5, bgcolor: '#FFF', borderBottom: '1px solid #E2E8F0', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <Stack direction="row" spacing={1} alignItems="center">
                <Chip
                  size="small"
                  label={detailUser.status === 'blocked' ? 'Đã bị khóa' : 'Đang hoạt động'}
                  sx={{
                    bgcolor: detailUser.status === 'blocked' ? '#FEE2E2' : '#DCFCE7',
                    color: detailUser.status === 'blocked' ? '#DC2626' : '#15803D',
                    fontWeight: 700,
                    fontSize: 12,
                  }}
                />
                <Chip
                  size="small"
                  label={getRoleBadge(detailUser.role).label}
                  sx={{
                    bgcolor: getRoleBadge(detailUser.role).bg,
                    color: getRoleBadge(detailUser.role).color,
                    fontWeight: 700,
                    fontSize: 12,
                  }}
                />
              </Stack>
              <Button
                size="small"
                variant="outlined"
                color={detailUser.status === 'blocked' ? 'success' : 'error'}
                disabled={detailUser.user_id === user?.user_id}
                onClick={() => handleToggleStatus(detailUser)}
                sx={{ fontSize: 12, fontWeight: 700, py: 0.25 }}
              >
                {detailUser.status === 'blocked' ? 'Mở khóa tài khoản' : 'Khóa tài khoản'}
              </Button>
            </Box>

            {/* Tab Navigation */}
            <Box sx={{ bgcolor: '#FFF', borderBottom: '1px solid #E2E8F0', px: 2.5 }}>
              <Tabs
                value={detailTab}
                onChange={(_, v) => setDetailTab(v)}
                sx={{
                  minHeight: 42,
                  '& .MuiTab-root': { minHeight: 42, textTransform: 'none', fontSize: 13, fontWeight: 700, px: 1.5 },
                }}
              >
                <Tab value="overview" label="Tổng quan" icon={<PersonOutlineIcon sx={{ fontSize: 16 }} />} iconPosition="start" />
                <Tab value="orders" label={`Đơn hàng (${detailUser.orders?.length || 0})`} icon={<ShoppingBagOutlinedIcon sx={{ fontSize: 16 }} />} iconPosition="start" />
                <Tab value="addresses" label={`Địa chỉ (${detailUser.addresses?.length || 0})`} icon={<LocationOnOutlinedIcon sx={{ fontSize: 16 }} />} iconPosition="start" />
                <Tab value="reviews" label={`Đánh giá (${detailUser.reviews?.length || 0})`} icon={<StarBorderOutlinedIcon sx={{ fontSize: 16 }} />} iconPosition="start" />
              </Tabs>
            </Box>

            {/* Tab Content */}
            <Box sx={{ p: 2.5, flex: 1, overflowY: 'auto' }}>
              {loadingDetail ? (
                <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
                  <CircularProgress size={30} />
                </Box>
              ) : (
                <>
                  {/* TAB 1: TỔNG QUAN */}
                  {detailTab === 'overview' && (
                    <Stack spacing={2}>
                      {/* Thống kê mua hàng */}
                      <Paper elevation={0} sx={{ p: 2, borderRadius: 3, border: '1px solid #E2E8F0', bgcolor: '#FFF' }}>
                        <Typography sx={{ fontWeight: 800, fontSize: 14, color: '#1E293B', mb: 1.5 }}>
                          Thống kê mua hàng & Chi tiêu
                        </Typography>
                        <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 1.5 }}>
                          <Box sx={{ p: 1.5, bgcolor: '#F8FAFC', borderRadius: 2 }}>
                            <Typography sx={{ fontSize: 12, color: 'text.secondary' }}>Tổng số đơn</Typography>
                            <Typography sx={{ fontSize: 18, fontWeight: 800, color: '#1E293B' }}>
                              {detailUser.stats?.total_orders || detailUser.orders?.length || 0} đơn
                            </Typography>
                          </Box>
                          <Box sx={{ p: 1.5, bgcolor: '#F8FAFC', borderRadius: 2 }}>
                            <Typography sx={{ fontSize: 12, color: 'text.secondary' }}>Tổng chi tiêu đã trả</Typography>
                            <Typography sx={{ fontSize: 18, fontWeight: 800, color: '#059669' }}>
                              {formatPrice(detailUser.stats?.total_spent || 0)}
                            </Typography>
                          </Box>
                          <Box sx={{ p: 1.5, bgcolor: '#F8FAFC', borderRadius: 2 }}>
                            <Typography sx={{ fontSize: 12, color: 'text.secondary' }}>Đơn hoàn thành</Typography>
                            <Typography sx={{ fontSize: 16, fontWeight: 800, color: '#16A34A' }}>
                              {detailUser.stats?.completed_orders || 0} đơn
                            </Typography>
                          </Box>
                          <Box sx={{ p: 1.5, bgcolor: '#F8FAFC', borderRadius: 2 }}>
                            <Typography sx={{ fontSize: 12, color: 'text.secondary' }}>Đơn đã hủy</Typography>
                            <Typography sx={{ fontSize: 16, fontWeight: 800, color: '#DC2626' }}>
                              {detailUser.stats?.cancelled_orders || 0} đơn
                            </Typography>
                          </Box>
                        </Box>
                      </Paper>

                      {/* Thông tin cá nhân */}
                      <Paper elevation={0} sx={{ p: 2, borderRadius: 3, border: '1px solid #E2E8F0', bgcolor: '#FFF' }}>
                        <Typography sx={{ fontWeight: 800, fontSize: 14, color: '#1E293B', mb: 1.5 }}>
                          Thông tin cá nhân
                        </Typography>
                        <Stack spacing={1.25}>
                          <Box sx={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                            <Typography sx={{ color: 'text.secondary', fontSize: 13 }}>Họ và tên:</Typography>
                            <Typography sx={{ fontWeight: 700 }}>{detailUser.full_name}</Typography>
                          </Box>
                          <Box sx={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                            <Typography sx={{ color: 'text.secondary', fontSize: 13 }}>Địa chỉ Email:</Typography>
                            <Typography sx={{ fontWeight: 700 }}>{detailUser.email}</Typography>
                          </Box>
                          <Box sx={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                            <Typography sx={{ color: 'text.secondary', fontSize: 13 }}>Số điện thoại:</Typography>
                            <Typography sx={{ fontWeight: 700 }}>{detailUser.phone || 'Chưa cập nhật'}</Typography>
                          </Box>
                          <Box sx={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                            <Typography sx={{ color: 'text.secondary', fontSize: 13 }}>Ngày đăng ký:</Typography>
                            <Typography sx={{ fontWeight: 700 }}>{formatDate(detailUser.created_at)}</Typography>
                          </Box>
                        </Stack>
                      </Paper>

                      {/* Đơn hàng gần nhất */}
                      <Paper elevation={0} sx={{ p: 2, borderRadius: 3, border: '1px solid #E2E8F0', bgcolor: '#FFF' }}>
                        <Typography sx={{ fontWeight: 800, fontSize: 14, color: '#1E293B', mb: 1.5 }}>
                          Đơn hàng gần đây
                        </Typography>
                        {!detailUser.orders || detailUser.orders.length === 0 ? (
                          <Typography sx={{ fontSize: 13, color: 'text.secondary' }}>Chưa có đơn hàng nào.</Typography>
                        ) : (
                          <Stack spacing={1}>
                            {detailUser.orders.slice(0, 3).map((ord) => (
                              <Box key={ord.order_id} sx={{ p: 1.25, bgcolor: '#F8FAFC', borderRadius: 2, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                <Box>
                                  <Typography sx={{ fontWeight: 700, fontSize: 13 }}>#{ord.order_code}</Typography>
                                  <Typography sx={{ fontSize: 11.5, color: 'text.secondary' }}>{formatDate(ord.created_at)}</Typography>
                                </Box>
                                <Box sx={{ textAlign: 'right' }}>
                                  <Typography sx={{ fontWeight: 700, fontSize: 13, color: '#059669' }}>{formatPrice(ord.total_amount)}</Typography>
                                  <Chip label={ord.order_status} size="small" sx={{ height: 18, fontSize: 10, textTransform: 'uppercase' }} />
                                </Box>
                              </Box>
                            ))}
                          </Stack>
                        )}
                      </Paper>
                    </Stack>
                  )}

                  {/* TAB 2: ĐƠN HÀNG */}
                  {detailTab === 'orders' && (
                    <Stack spacing={1.5}>
                      {!detailUser.orders || detailUser.orders.length === 0 ? (
                        <Paper elevation={0} sx={{ p: 3, textAlign: 'center', bgcolor: '#FFF', borderRadius: 3, border: '1px solid #E2E8F0' }}>
                          <Typography sx={{ fontSize: 13, color: 'text.secondary' }}>Khách hàng chưa đặt đơn hàng nào.</Typography>
                        </Paper>
                      ) : (
                        detailUser.orders.map((ord) => (
                          <Paper key={ord.order_id} elevation={0} sx={{ p: 2, bgcolor: '#FFF', borderRadius: 3, border: '1px solid #E2E8F0' }}>
                            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1 }}>
                              <Typography sx={{ fontWeight: 800, fontSize: 14, color: 'primary.main' }}>
                                #{ord.order_code}
                              </Typography>
                              <Chip
                                label={ord.order_status}
                                size="small"
                                sx={{
                                  fontSize: 11,
                                  fontWeight: 700,
                                  textTransform: 'uppercase',
                                  bgcolor: ord.order_status === 'completed' ? '#DCFCE7' : ord.order_status === 'cancelled' ? '#FEE2E2' : '#FEF3C7',
                                  color: ord.order_status === 'completed' ? '#15803D' : ord.order_status === 'cancelled' ? '#DC2626' : '#B45309',
                                }}
                              />
                            </Box>
                            <Typography sx={{ fontSize: 12, color: 'text.secondary', mb: 1 }}>
                              Ngày đặt: {formatDate(ord.created_at)} · Thanh toán: {ord.payment_status === 'paid' ? 'Đã thanh toán' : 'Chưa thanh toán'}
                            </Typography>
                            <Divider sx={{ my: 1 }} />
                            {ord.items?.map((it, idx) => (
                              <Box key={idx} sx={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, py: 0.5 }}>
                                <Typography sx={{ fontSize: 12.5, color: '#334155' }}>
                                  {it.product_name} ({it.variant_name}) x{it.quantity}
                                </Typography>
                                <Typography sx={{ fontWeight: 600, fontSize: 12.5 }}>{formatPrice(it.line_total)}</Typography>
                              </Box>
                            ))}
                            <Divider sx={{ my: 1 }} />
                            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                              <Typography sx={{ fontSize: 13, fontWeight: 700 }}>Tổng thanh toán:</Typography>
                              <Typography sx={{ fontSize: 15, fontWeight: 800, color: '#059669' }}>
                                {formatPrice(ord.total_amount)}
                              </Typography>
                            </Box>
                          </Paper>
                        ))
                      )}
                    </Stack>
                  )}

                  {/* TAB 3: ĐỊA CHỈ */}
                  {detailTab === 'addresses' && (
                    <Stack spacing={1.5}>
                      {!detailUser.addresses || detailUser.addresses.length === 0 ? (
                        <Paper elevation={0} sx={{ p: 3, textAlign: 'center', bgcolor: '#FFF', borderRadius: 3, border: '1px solid #E2E8F0' }}>
                          <Typography sx={{ fontSize: 13, color: 'text.secondary' }}>Khách hàng chưa lưu địa chỉ giao hàng nào.</Typography>
                        </Paper>
                      ) : (
                        detailUser.addresses.map((addr) => (
                          <Paper key={addr.address_id} elevation={0} sx={{ p: 2, bgcolor: '#FFF', borderRadius: 3, border: '1px solid #E2E8F0' }}>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.5 }}>
                              <LocationOnOutlinedIcon sx={{ fontSize: 18, color: 'primary.main' }} />
                              <Typography sx={{ fontWeight: 700, fontSize: 13.5 }}>
                                {addr.recipient_name}
                              </Typography>
                              <Typography sx={{ fontSize: 12.5, color: 'text.secondary' }}>
                                ({addr.recipient_phone})
                              </Typography>
                            </Box>
                            <Typography sx={{ fontSize: 13, color: '#475569', pl: 3.25 }}>
                              {addr.street_address}
                            </Typography>
                          </Paper>
                        ))
                      )}
                    </Stack>
                  )}

                  {/* TAB 4: ĐÁNH GIÁ SẢN PHẨM */}
                  {detailTab === 'reviews' && (
                    <Stack spacing={1.5}>
                      {!detailUser.reviews || detailUser.reviews.length === 0 ? (
                        <Paper elevation={0} sx={{ p: 3, textAlign: 'center', bgcolor: '#FFF', borderRadius: 3, border: '1px solid #E2E8F0' }}>
                          <Typography sx={{ fontSize: 13, color: 'text.secondary' }}>Khách hàng chưa viết đánh giá nào.</Typography>
                        </Paper>
                      ) : (
                        detailUser.reviews.map((rev) => (
                          <Paper key={rev.review_id} elevation={0} sx={{ p: 2, bgcolor: '#FFF', borderRadius: 3, border: '1px solid #E2E8F0' }}>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
                              <Rating value={Number(rev.rating)} readOnly size="small" />
                              <Typography sx={{ fontSize: 12, color: 'text.secondary' }}>
                                {formatDate(rev.created_at)}
                              </Typography>
                            </Box>
                            <Typography sx={{ fontWeight: 700, fontSize: 13, color: '#1E293B', mb: 0.5 }}>
                              {rev.product?.product_name || 'Sản phẩm GearK'}
                            </Typography>
                            <Typography sx={{ fontSize: 13, color: '#475569', fontStyle: (rev.content || rev.comment) ? 'normal' : 'italic' }}>
                              "{rev.content || rev.comment || 'Không có bình luận'}"
                            </Typography>
                          </Paper>
                        ))
                      )}
                    </Stack>
                  )}
                </>
              )}
            </Box>
          </Box>
        )}
      </Drawer>

      {/* Modal: Thêm Nhân Viên Mới */}
      <Dialog open={showAddModal} onClose={() => setShowAddModal(false)} fullScreen={isMobile} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontWeight: 800, fontSize: 17 }}>
          Thêm Nhân Viên Vận Hành (Staff)
          <IconButton size="small" onClick={() => setShowAddModal(false)}><CloseIcon fontSize="small" /></IconButton>
        </DialogTitle>
        <Box component="form" onSubmit={handleCreateStaff}>
          <DialogContent dividers sx={{ display: 'flex', flexDirection: 'column', gap: 1.75 }}>
            <Typography sx={{ fontSize: 12.5, color: 'text.secondary' }}>
              Nhân viên sẽ được cấp quyền xử lý đơn hàng, kho và sản phẩm. Nhân viên không được phép xóa sản phẩm hoặc quản lý nhân sự.
            </Typography>
            <Box>
              <Typography sx={{ fontSize: 13, fontWeight: 700, mb: 0.5 }}>Họ và tên nhân viên *</Typography>
              <TextField fullWidth size="small" required placeholder="Ví dụ: Nguyễn Văn Hỗ Trợ" value={staffName} onChange={(e) => setStaffName(e.target.value)} />
            </Box>
            <Box>
              <Typography sx={{ fontSize: 13, fontWeight: 700, mb: 0.5 }}>Email tài khoản *</Typography>
              <TextField fullWidth size="small" type="email" required placeholder="staff@geark.vn" value={staffEmail} onChange={(e) => setStaffEmail(e.target.value)} />
            </Box>
            <Box>
              <Typography sx={{ fontSize: 13, fontWeight: 700, mb: 0.5 }}>Số điện thoại (tùy chọn)</Typography>
              <TextField
                fullWidth
                size="small"
                placeholder="Ví dụ: 0912345678 (10-11 số)"
                value={staffPhone}
                onChange={(e) => setStaffPhone(e.target.value.replace(/\D/g, '').slice(0, 11))}
                helperText="10-11 số, duy nhất trên toàn hệ thống"
              />
            </Box>
            <Box>
              <Typography sx={{ fontSize: 13, fontWeight: 700, mb: 0.5 }}>Mật khẩu đăng nhập *</Typography>
              <TextField
                fullWidth
                size="small"
                type="password"
                required
                inputProps={{ minLength: 9 }}
                placeholder="Tối thiểu 9 ký tự (gồm hoa, thường, số, ký tự đặc biệt)"
                value={staffPassword}
                onChange={(e) => setStaffPassword(e.target.value)}
                helperText="Tối thiểu 9 ký tự, gồm chữ hoa, thường, số và ký tự đặc biệt"
              />
            </Box>
          </DialogContent>
          <DialogActions sx={{ p: 2 }}>
            <Button variant="outlined" color="inherit" onClick={() => setShowAddModal(false)}>Hủy bỏ</Button>
            <Button type="submit" variant="contained" disabled={submittingStaff}>{submittingStaff ? 'Đang tạo...' : 'Tạo Tài Khoản Staff'}</Button>
          </DialogActions>
        </Box>
      </Dialog>

      {/* Modal: Đổi Vai Trò / Phân Quyền */}
      <Dialog open={Boolean(editingUser)} onClose={() => setEditingUser(null)} fullScreen={isMobile} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontWeight: 800, fontSize: 17 }}>
          Phân Quyền Cho "{editingUser?.full_name}"
          <IconButton size="small" onClick={() => setEditingUser(null)}><CloseIcon fontSize="small" /></IconButton>
        </DialogTitle>
        <Box component="form" onSubmit={handleUpdateRole}>
          <DialogContent dividers>
            <Typography sx={{ fontSize: 13, fontWeight: 700, mb: 1 }}>Chọn vai trò mới:</Typography>
            <Stack spacing={1.25}>
              {ROLE_OPTIONS.map((r) => {
                const selected = selectedRole === r.value;
                return (
                  <Paper
                    key={r.value}
                    elevation={0}
                    onClick={() => setSelectedRole(r.value)}
                    sx={{
                      p: 1.5,
                      borderRadius: 2.5,
                      cursor: 'pointer',
                      border: '1px solid',
                      borderColor: selected ? r.color : '#E2E8F0',
                      bgcolor: selected ? r.bg : '#FFFFFF',
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 1,
                    }}
                  >
                    <Radio checked={selected} size="small" sx={{ p: 0, mt: 0.25 }} />
                    <Box>
                      <Typography sx={{ fontWeight: 700, fontSize: 13.5 }}>{r.title}</Typography>
                      <Typography sx={{ fontSize: 12, color: 'text.secondary' }}>{r.desc}</Typography>
                    </Box>
                  </Paper>
                );
              })}
            </Stack>
          </DialogContent>
          <DialogActions sx={{ p: 2 }}>
            <Button variant="outlined" color="inherit" onClick={() => setEditingUser(null)}>Hủy</Button>
            <Button type="submit" variant="contained" disabled={submittingRole}>{submittingRole ? 'Đang lưu...' : 'Lưu Thay Đổi'}</Button>
          </DialogActions>
        </Box>
      </Dialog>
    </Box>
  );
}
