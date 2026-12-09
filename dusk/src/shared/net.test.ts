import { describe, expect, it } from 'vitest';
import { cssFetchBlock, isPrivateHost } from './net';

/** URL 파서가 실제로 만드는 hostname (IPv6 는 대괄호·16진수로 바뀐다) */
const hostOf = (url: string) => new URL(url).hostname;

describe('isPrivateHost', () => {
  it.each([
    'http://localhost/',
    'http://app.localhost/',
    'http://printer.local/',
    'http://db.internal/',
    'http://0.0.0.0/',
    'http://127.0.0.1/',
    'http://127.8.9.10/',
    'http://10.0.0.1/',
    'http://172.16.0.1/',
    'http://172.31.255.255/',
    'http://192.168.1.1/',
    'http://169.254.169.254/',
    'http://100.64.0.1/',
    'http://100.101.1.2/',
    'http://100.127.255.255/',
    // 10진수·16진수 IPv4 도 파서가 점 4개 형태로 바꾼다
    'http://2130706433/',
    'http://0x7f.1/',
    'http://[::1]/',
    'http://[::]/',
    'http://[fc00::1]/',
    'http://[fd12:3456::1]/',
    'http://[fe80::1]/',
    // IPv4 를 담은 IPv6
    'http://[::ffff:127.0.0.1]/',
    'http://[::ffff:10.1.2.3]/',
    'http://[::ffff:192.168.0.1]/',
    'http://[::ffff:169.254.169.254]/',
    'http://[0:0:0:0:0:ffff:ac10:1]/',
    'http://[::ffff:0.0.0.0]/',
  ])('%s 는 사설', (url) => expect(isPrivateHost(hostOf(url))).toBe(true));

  it.each([
    'https://example.com/',
    'https://cdn.example.net/',
    'http://8.8.8.8/',
    'http://172.32.0.1/',
    'http://172.15.0.1/',
    'http://100.63.255.255/',
    'http://100.128.0.1/',
    'http://[2001:db8::1]/',
    'http://[::ffff:8.8.8.8]/',
    'http://[::ffff:172.32.0.1]/',
  ])('%s 는 공개', (url) => expect(isPrivateHost(hostOf(url))).toBe(false));

  it('파서가 바꾼 모양을 그대로 받는다', () => {
    expect(hostOf('http://[::ffff:127.0.0.1]/')).toBe('[::ffff:7f00:1]');
    expect(isPrivateHost('[::FFFF:7F00:1]')).toBe(true);
  });
});

describe('cssFetchBlock', () => {
  it('공개 페이지가 공개 CSS 를 읽는 것은 허용', () => {
    expect(cssFetchBlock('https://cdn.example.net/a.css', 'example.com')).toBeNull();
    expect(cssFetchBlock('http://8.8.8.8/a.css', '')).toBeNull();
  });

  it.each([
    'http://127.0.0.1:8080/a.css',
    'http://localhost/a.css',
    'http://192.168.0.1/a.css',
    'http://[::1]/a.css',
    'http://[::]/a.css',
    'http://[::ffff:127.0.0.1]/a.css',
    'http://[::ffff:10.0.0.1]/a.css',
  ])('공개 페이지에서 %s 는 막는다', (url) => {
    expect(cssFetchBlock(url, 'example.com')).toBe('private host');
    expect(cssFetchBlock(url, '')).toBe('private host');
  });

  it('페이지 자신이 사설 주소면 사설 CSS 도 허용', () => {
    expect(cssFetchBlock('http://127.0.0.1:8081/a.css', '127.0.0.1')).toBeNull();
    expect(cssFetchBlock('http://localhost:5173/a.css', 'localhost')).toBeNull();
    expect(cssFetchBlock('http://10.0.0.5/a.css', hostOf('http://[::ffff:192.168.0.1]/'))).toBeNull();
  });

  it.each([
    'file:///etc/passwd',
    'chrome-extension://abc/a.css',
    'data:text/css,a{}',
    'ftp://example.com/a.css',
    'javascript:alert(1)',
  ])('%s 는 프로토콜로 막는다', (url) => {
    expect(cssFetchBlock(url, 'example.com')).toBe('protocol');
    expect(cssFetchBlock(url, 'localhost')).toBe('protocol');
  });

  it('주소가 아니면 막는다', () => {
    expect(cssFetchBlock('', 'example.com')).toBe('bad url');
    expect(cssFetchBlock('/a.css', 'example.com')).toBe('bad url');
  });
});
