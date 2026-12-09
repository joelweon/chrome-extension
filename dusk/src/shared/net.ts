/** 사설망·루프백 주소. 공개 페이지가 이런 주소의 CSS 를 링크해 우리를 통해 내부망을 읽지 못하게 막는다 */
export function isPrivateHost(host: string): boolean {
  const h = host.toLowerCase();
  // IPv4 를 담은 IPv6 (::ffff:a.b.c.d). URL 파서는 [::ffff:7f00:1] 처럼 16진수로 바꿔 두므로 풀어서 IPv4 규칙으로 본다
  const mapped = /^\[::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})\]$/.exec(h);
  if (mapped) {
    const hi = parseInt(mapped[1]!, 16);
    const lo = parseInt(mapped[2]!, 16);
    return isPrivateHost(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
  }
  return (
    h === 'localhost' ||
    h.endsWith('.localhost') ||
    h.endsWith('.local') ||
    h.endsWith('.internal') ||
    h === '0.0.0.0' ||
    h === '[::]' ||
    /^127\./.test(h) ||
    /^10\./.test(h) ||
    /^192\.168\./.test(h) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(h) ||
    /^169\.254\./.test(h) ||
    /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(h) || // CGNAT 100.64.0.0/10 (Tailscale 등)
    /^\[(::1|f[cd]|fe80)/.test(h)
  );
}

/** 확장 권한으로 이 주소의 CSS 를 가져와 읽어도 되는지. 되면 null, 안 되면 까닭.
 *  http(s) 만, 사설 주소는 페이지 자신도 사설 주소일 때만 (로컬 개발 서버끼리는 허용).
 *  가져오기 전 원래 주소와, 리다이렉트를 따라간 뒤 최종 주소(res.url) 양쪽에 쓴다 */
export function cssFetchBlock(url: string, pageHost: string): 'bad url' | 'protocol' | 'private host' | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return 'bad url';
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return 'protocol';
  if (isPrivateHost(u.hostname) && !(pageHost && isPrivateHost(pageHost))) return 'private host';
  return null;
}
