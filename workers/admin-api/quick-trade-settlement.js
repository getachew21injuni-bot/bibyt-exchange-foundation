export function calculateQuickTradePnl({ entryPrice, exitPrice, amount, rate, side }) {
  const entry = Number(entryPrice), exit = Number(exitPrice), investment = Number(amount), payoutRate = Number(rate);
  if (!(entry > 0 && exit > 0 && investment > 0 && payoutRate > 0) ||
      ![entry, exit, investment, payoutRate].every(Number.isFinite) ||
      !["buy", "sell"].includes(String(side || "").toLowerCase())) {
    const error = new Error("Trade pricing, amount, rate or direction is invalid.");
    error.status = 400;
    throw error;
  }
  const movement = (exit - entry) / entry;
  const favorable = String(side).toLowerCase() === "buy" ? movement > 0 : movement < 0;
  const rawPnl = movement === 0 ? 0 : investment * payoutRate / 100 * (favorable ? 1 : -1);
  const pnl = Math.max(-investment, Math.round((rawPnl + Number.EPSILON) * 100) / 100);
  return { movement, pnl, result: pnl > 0 ? "win" : pnl < 0 ? "loss" : "even" };
}
