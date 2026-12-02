const prisma = require('../config/prisma');
const { expireReservations } = require('./vnpayService');
const { invalidateCatalogCache } = require('./productCatalogCache');
function startPaymentReservationWorker() {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try { if (await expireReservations(prisma)) invalidateCatalogCache(); }
    catch { console.error('[payment-reservations] Expiry failed; will retry'); }
    finally { running = false; }
  };
  const timer = setInterval(tick, 60000);
  timer.unref();
  void tick();
  return () => clearInterval(timer);
}
module.exports = { startPaymentReservationWorker };
