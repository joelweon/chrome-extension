// 캡처 이미지 도우미: service worker 에 묻기, data URL → Blob, 파일 저장, 작은 그림 그리기.
// 페이지 CSP(img-src·connect-src)에 막히지 않게 <img>·fetch 를 쓰지 않는다: data URL 은 직접 풀고 그림은 canvas 에 그린다.
import { shotName } from '../ink/capture';
import type { ReplyOf, Request } from '../shared/messages';

/** service worker 에 묻는다. 못 했으면(답 없음·error) 던진다 */
export async function ask<R extends Request>(req: R): Promise<Exclude<ReplyOf<R>, { error: string }>> {
  const res = (await chrome.runtime.sendMessage(req)) as ReplyOf<R> | undefined;
  if (!res || 'error' in res) throw new Error(res && 'error' in res ? res.error : 'no reply');
  return res as Exclude<ReplyOf<R>, { error: string }>;
}

/** data URL → Blob */
export function dataUrlBlob(url: string): Blob {
  const comma = url.indexOf(',');
  const type = url.slice(5, url.indexOf(';')) || 'image/png';
  const bin = atob(url.slice(comma + 1));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type });
}

/** 이미지를 파일로 받는다 (downloads 권한 없이 a[download]). at: 찍은 시각 (파일 이름) */
export function download(blob: Blob, at = new Date()): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = shotName(at);
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

/** 작은 그림(data URL)을 canvas 가운데에 비율을 지켜 그린다 */
export async function drawThumb(canvas: HTMLCanvasElement, url: string): Promise<void> {
  const bmp = await createImageBitmap(dataUrlBlob(url));
  try {
    const s = Math.min(canvas.width / bmp.width, canvas.height / bmp.height, 1);
    const w = bmp.width * s;
    const h = bmp.height * s;
    canvas.getContext('2d')?.drawImage(bmp, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
  } finally {
    bmp.close();
  }
}
