/**
 * 川蜀纪行 · 宠物旅行活动窗口（与 core/src/config/travel-activity-window.ts 保持一致）。
 * 服务端 UTC+8 秒级时间戳：2026-12-11 10:00 ~ 2027-01-09 23:59:59。
 */
export const TRAVEL_ACTIVITY_BEGIN_SEC = 1796954400
export const TRAVEL_ACTIVITY_END_SEC = 1799510399

export function isTravelActivityActive(nowSec = Date.now() / 1000): boolean {
  return nowSec >= TRAVEL_ACTIVITY_BEGIN_SEC && nowSec <= TRAVEL_ACTIVITY_END_SEC
}
