import request from './client';

export const paymentApi = {
  createPaymentUrl: (paymentData) =>
    request('/payment/create-payment', {
      method: 'POST',
      body: JSON.stringify(paymentData),
    }),

  checkTransactionStatus: (txnRef, options = {}) =>
    request(`/payment/vnpay/check-status/${encodeURIComponent(txnRef)}`, options),
};

export default paymentApi;
