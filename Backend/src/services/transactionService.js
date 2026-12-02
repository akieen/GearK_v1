// Retry only database transactions that Prisma confirms were rolled back.
// Keep email, network calls and cache invalidation outside the callback.
async function runTransaction(prisma, work) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await prisma.$transaction(work, { maxWait: 5000, timeout: 15000 });
    } catch (error) {
      if (error.code !== 'P2034' || attempt >= 2) throw error;
      await new Promise((resolve) => setTimeout(resolve, 25 * (attempt + 1)));
    }
  }
}
module.exports = { runTransaction };
