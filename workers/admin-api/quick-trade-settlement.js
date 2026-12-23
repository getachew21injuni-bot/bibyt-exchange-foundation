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
  const pnl = Math.round((rawPnl + Number.EPSILON) * 100) / 100;
  return { movement, pnl, result: pnl > 0 ? "win" : pnl < 0 ? "loss" : "even" };
}

export function resolveVirtualQuickTradeOutcome({
  globalMode, userMode, globalWinPercent, globalLossPercent, userWinPercent, userLossPercent
}) {
  const global = ["market", "win", "lose"].includes(globalMode) ? globalMode : "market";
  const user = ["inherit", "market", "win", "lose"].includes(userMode) ? userMode : "inherit";
  const mode = global === "win" || global === "lose"
    ? global : (user === "inherit" ? global : user);
  const winPercent = Math.min(100, Math.max(1,
    global === "win" ? (Number(globalWinPercent) || 15) : (Number(userWinPercent) || 15)));
  const lossPercent = Math.min(100, Math.max(1,
    global === "lose" ? (Number(globalLossPercent) || 50) : (Number(userLossPercent) || 50)));
  return { mode, winPercent, lossPercent };
}

export function calculateVirtualQuickTradePnl({
  entryPrice, exitPrice, amount, side, outcomeMode, winPercent = 15, lossPercent = 50
}) {
  const entry = Number(entryPrice), exit = Number(exitPrice), investment = Number(amount);
  const direction = String(side || "").toLowerCase();
  const mode = ["market", "win", "lose"].includes(outcomeMode) ? outcomeMode : "market";
  const win = Number(winPercent), loss = Number(lossPercent);
  if (!(entry > 0 && exit > 0 && investment > 0) ||
      ![entry, exit, investment, win, loss].every(Number.isFinite) ||
      !["buy", "sell"].includes(direction) || win < 1 || win > 100 || loss < 1 || loss > 100) {
    const error = new Error("BIBYT Trade Balance pricing, amount, direction or outcome percentage is invalid.");
    error.status = 400;
    throw error;
  }
  const movement = (exit - entry) / entry;
  const rawPnl = mode === "win" ? investment * win / 100
    : mode === "lose" ? -investment * loss / 100
    : investment * (direction === "buy" ? movement : -movement);
  const pnl = Math.round((rawPnl + Number.EPSILON) * 100) / 100;
  return { movement, pnl, result: pnl > 0 ? "win" : pnl < 0 ? "loss" : "even" };
}

export function calculateTradeBalanceSettlement({ balance, reserved, amount, pnl }) {
  const currentBalance = Number(balance), currentReserved = Number(reserved);
  const stake = Number(amount), profitLoss = Number(pnl);
  if (![currentBalance, currentReserved, stake, profitLoss].every(Number.isFinite) ||
      currentBalance < 0 || currentReserved < 0 || !(stake > 0) ||
      currentReserved + 1e-8 < stake) {
    const error = new Error("BIBYT Trade Balance reservation or settlement amount is invalid.");
    error.status = 409;
    throw error;
  }
  const rawBalanceAfter = Math.round((currentBalance + profitLoss + Number.EPSILON) * 100) / 100;
  const reservedAfter = Math.max(0, Math.round((currentReserved - stake + Number.EPSILON) * 100) / 100);
  if (rawBalanceAfter < -1e-8 || reservedAfter > rawBalanceAfter + 1e-8) {
    const error = new Error("BIBYT Trade Balance cannot cover this settlement and its remaining reservations.");
    error.status = 409;
    throw error;
  }
  const balanceAfter = Math.max(0, rawBalanceAfter);
  return {
    balanceAfter,
    reservedAfter,
    availableAfter: Math.max(0, Math.round((balanceAfter - reservedAfter + Number.EPSILON) * 100) / 100)
  };
}
