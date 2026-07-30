// Tiny server-side user-agent classifier — three coarse dimensions for the admin audience
// view. Deliberately not a fingerprinting library: we bucket into a handful of labels and
// throw the raw string away. Order matters (Edge UAs contain "Chrome", iOS Chrome is
// "CriOS", every WebKit browser contains "Safari").

export type UAInfo = { device: string; browser: string; os: string }

export function parseUA(ua: string): UAInfo {
  const device = /iPad|Tablet|(?=.*Android)(?!.*Mobile)/i.test(ua)
    ? 'tablet'
    : /Mobi|iPhone|iPod|Android/i.test(ua)
      ? 'mobile'
      : 'desktop'

  const os = /iPhone|iPad|iPod/i.test(ua)
    ? 'iOS'
    : /Android/i.test(ua)
      ? 'Android'
      : /Windows/i.test(ua)
        ? 'Windows'
        : /Macintosh|Mac OS X/i.test(ua)
          ? 'macOS'
          : /Linux/i.test(ua)
            ? 'Linux'
            : 'Other'

  const browser = /Edg(e|A|iOS)?\//i.test(ua)
    ? 'Edge'
    : /SamsungBrowser/i.test(ua)
      ? 'Samsung Internet'
      : /OPR\/|Opera/i.test(ua)
        ? 'Opera'
        : /Firefox|FxiOS/i.test(ua)
          ? 'Firefox'
          : /Chrome|CriOS/i.test(ua)
            ? 'Chrome'
            : /Safari/i.test(ua)
              ? 'Safari'
              : 'Other'

  return { device, browser, os }
}
