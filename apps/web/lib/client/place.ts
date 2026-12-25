/** What this device is called on the screen: "On this computer". */
export const place = (): string => {
  const { userAgent, maxTouchPoints } = navigator;
  if (/iPad/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)) return "iPad";
  return /iPhone|Android/.test(userAgent) ? "phone" : "computer";
};
