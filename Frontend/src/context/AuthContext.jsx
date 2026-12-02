import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { authApi } from '../api/authApi';
import { useToast } from './ToastContext';
import { mergeGuestProfileOnLogin } from '../utils/tracker';
import chatbotApi from '../api/chatbotApi';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(() => {
    return null; // Identity and roles are loaded from the server, never trusted from storage.
  });
  const [token, setToken] = useState(() => localStorage.getItem('geark_token') || null);
  const [loading, setLoading] = useState(true);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState('login'); // 'login' | 'register'
  const [demoAccountsEnabled, setDemoAccountsEnabled] = useState(false);
  const toast = useToast();

  const fetchProfile = useCallback(async () => {
    if (!token) {
      setLoading(false);
      return;
    }
    try {
      const res = await authApi.getProfile();
      if (res.success && res.data) {
        setUser(res.data);
        localStorage.setItem('geark_user', JSON.stringify(res.data));
      }
    } catch (err) {
      if (err.status === 401 || err.status === 403) logout();
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    fetchProfile();
  }, [fetchProfile]);

  useEffect(() => {
    chatbotApi.getDemoAccountsStatus()
      .then((res) => setDemoAccountsEnabled(Boolean(res?.data?.enabled)))
      .catch(() => setDemoAccountsEnabled(false));
  }, []);

  const login = async (email, password) => {
    try {
      const res = await authApi.login(email, password);
      if (res.success && res.data) {
        const { user: userData, token: userToken } = res.data;
        setUser(userData);
        setToken(userToken);
        localStorage.setItem('geark_token', userToken);
        localStorage.setItem('geark_user', JSON.stringify(userData));
        mergeGuestProfileOnLogin();
        toast.success(`Chào mừng ${userData.full_name} quay trở lại!`);
        setAuthModalOpen(false);
        return { success: true };
      }
      return { success: false, message: res.message };
    } catch (err) {
      toast.error(err.message || 'Đăng nhập không thành công');
      return { success: false, message: err.message };
    }
  };

  const loginWithGoogle = async (credential) => {
    try {
      const res = await authApi.googleLogin(credential);
      if (res.success && res.data) {
        const { user: userData, token: userToken } = res.data;
        setUser(userData);
        setToken(userToken);
        localStorage.setItem('geark_token', userToken);
        localStorage.setItem('geark_user', JSON.stringify(userData));
        mergeGuestProfileOnLogin();
        toast.success(`Chào mừng ${userData.full_name} đã đăng nhập qua Google!`);
        setAuthModalOpen(false);
        return { success: true };
      }
      return { success: false, message: res.message };
    } catch (err) {
      toast.error(err.message || 'Đăng nhập Google không thành công');
      return { success: false, message: err.message };
    }
  };

  const register = async (full_name, email, password, phone) => {
    try {
      const res = await authApi.register(full_name, email, password, phone);
      if (res.success) {
        toast.info(res.message || 'Mã OTP đã được gửi về email. Vui lòng kiểm tra và nhập mã xác thực!');
        return { success: true, requires_otp: true, email: res.data?.email || email };
      }
      return { success: false, message: res.message };
    } catch (err) {
      toast.error(err.message || 'Đăng ký không thành công');
      return { success: false, message: err.message };
    }
  };

  const verifyOtp = async (email, otp) => {
    try {
      const res = await authApi.verifyOtp(email, otp);
      if (res.success && res.data) {
        const { user: userData, token: userToken } = res.data;
        setUser(userData);
        setToken(userToken);
        localStorage.setItem('geark_token', userToken);
        localStorage.setItem('geark_user', JSON.stringify(userData));
        mergeGuestProfileOnLogin();
        toast.success(`Chúc mừng ${userData.full_name}, tài khoản đã được kích hoạt thành công!`);
        setAuthModalOpen(false);
        return { success: true };
      }
      return { success: false, message: res.message };
    } catch (err) {
      toast.error(err.message || 'Xác thực OTP không thành công');
      return { success: false, message: err.message };
    }
  };

  const resendOtp = async (email) => {
    try {
      const res = await authApi.resendOtp(email);
      if (res.success) {
        toast.success('Đã gửi lại mã OTP mới đến email của bạn!');
        return { success: true };
      }
      return { success: false, message: res.message };
    } catch (err) {
      toast.error(err.message || 'Gửi lại OTP không thành công');
      return { success: false, message: err.message };
    }
  };

  const forgotPassword = async (email) => {
    try {
      const res = await authApi.forgotPassword(email);
      if (res.success) {
        toast.info(res.message || 'Mã OTP đặt lại mật khẩu đã được gửi đến email của bạn.');
        return { success: true, email: res.data?.email || email };
      }
      return { success: false, message: res.message };
    } catch (err) {
      toast.error(err.message || 'Kiểm tra email thất bại');
      return { success: false, message: err.message };
    }
  };

  const verifyResetOtp = async (email, otp) => {
    try {
      const res = await authApi.verifyResetOtp(email, otp);
      if (res.success) {
        return { success: true };
      }
      return { success: false, message: res.message };
    } catch (err) {
      toast.error(err.message || 'Xác thực OTP không thành công');
      return { success: false, message: err.message };
    }
  };

  const resendResetOtp = async (email) => {
    try {
      const res = await authApi.resendResetOtp(email);
      if (res.success) {
        toast.success('Đã gửi lại mã OTP mới đến email của bạn!');
        return { success: true };
      }
      return { success: false, message: res.message };
    } catch (err) {
      toast.error(err.message || 'Gửi lại OTP không thành công');
      return { success: false, message: err.message };
    }
  };

  const resetPassword = async (email, otp, newPassword) => {
    try {
      const res = await authApi.resetPassword(email, otp, newPassword);
      if (res.success) {
        toast.success(res.message || 'Đặt lại mật khẩu thành công! Vui lòng đăng nhập bằng mật khẩu mới.');
        return { success: true };
      }
      return { success: false, message: res.message };
    } catch (err) {
      toast.error(err.message || 'Đặt lại mật khẩu không thành công');
      return { success: false, message: err.message };
    }
  };

  const logout = () => {
    setUser(null);
    setToken(null);
    localStorage.removeItem('geark_token');
    localStorage.removeItem('geark_user');
    toast.info('Bạn đã đăng xuất tài khoản.');
  };

  // Quick 1-click login for grading/demo
  const quickLogin = demoAccountsEnabled ? async (role = 'customer') => {
    const creds = {
      admin: { email: 'admin@geark.vn', pass: 'admin123' },
      staff: { email: 'staff@geark.vn', pass: 'staff123' },
      customer: { email: 'customer@geark.vn', pass: 'customer123' },
    };
    const cred = creds[role] || creds.customer;
    return await login(cred.email, cred.pass);
  } : undefined;

  const openAuthModal = (mode = 'login') => {
    setAuthModalMode(mode);
    setAuthModalOpen(true);
  };

  const closeAuthModal = () => {
    setAuthModalOpen(false);
  };

  const isAdmin = user?.role === 'admin';
  const isStaff = user?.role === 'staff' || user?.role === 'admin';
  const isCustomer = user?.role === 'customer';

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        isAdmin,
        isStaff,
        isCustomer,
        login,
        loginWithGoogle,
        register,
        verifyOtp,
        resendOtp,
        forgotPassword,
        verifyResetOtp,
        resendResetOtp,
        resetPassword,
        logout,
        quickLogin,
        demoAccountsEnabled,
        authModalOpen,
        authModalMode,
        setAuthModalMode,
        openAuthModal,
        closeAuthModal,
        refreshProfile: fetchProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
};
