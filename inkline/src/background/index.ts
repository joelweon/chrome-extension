// service worker: 단축키나 툴바 아이콘을 누르면 그 탭에 content script 를 실행한다.
// activeTab 권한은 사용자가 단축키·아이콘을 누른 탭에만 잠깐 접근을 준다.
// 그래서 "모든 사이트의 데이터 읽기·변경" 권한 없이 동작한다.
// 영역 캡처도 같은 activeTab 으로 그 탭의 보이는 화면을 찍는다 (captureVisibleTab). 캡처 기록은 shots.ts.

import { cropBox, thumbSize } from '../ink/capture';
import { t } from '../shared/i18n';
import { lumBytes } from '../ink/shade';
import type { CaptureRequest, ErrorReply, ImageReply, ReplyOf, Request, ShadeReply, ShadeRequest } from '../shared/messages';
import { addShot, clearShots, deleteShot, getShot, listShots } from './shots';

const COMMAND = 'toggle-ink';

async function toggle(tab: chrome.tabs.Tab | undefined): Promise<void> {
  if (tab?.id === undefined) return;
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] });
  } catch (err) {
    // chrome://, 웹 스토어, 새 탭, PDF 뷰어처럼 확장이 들어갈 수 없는 페이지
    console.warn('Inkline: 이 페이지에서는 그릴 수 없습니다', tab.url, err);
    await flashBadge(tab.id);
  }
}

async function flashBadge(tabId: number): Promise<void> {
  await chrome.action.setBadgeBackgroundColor({ tabId, color: '#e5484d' });
  await chrome.action.setBadgeText({ tabId, text: '!' });
  setTimeout(() => void chrome.action.setBadgeText({ tabId, text: '' }).catch(() => {}), 2500);
}

/** 아이콘 툴팁에 실제 단축키와 그리기 화면 키를 보여 준다 (다른 확장과 겹치면 Chrome 이 단축키를 비워 둔다) */
async function updateTitle(): Promise<void> {
  const commands = await chrome.commands.getAll();
  const shortcut = commands.find((c) => c.name === COMMAND)?.shortcut;
  // drawKeys: 그리기 화면에서 쓰는 키 (content/app.ts KEY_TOOLS·KEY_COLORS 와 같다)
  await chrome.action.setTitle({ title: `${t('actionTitle')} (${shortcut || t('noShortcut')}) · ${t('drawKeys')}` });
}

/** 보이는 화면을 찍는다. Chrome 은 초당 2번까지만 받는다: 넘으면(캡처 확대 창을 찍은 바로 뒤 등) 잠깐 기다려 다시 찍는다 */
async function grabTab(windowId: number, options: chrome.extensionTypes.ImageDetails): Promise<string> {
  for (let tries = 1; ; tries++) {
    try {
      return await chrome.tabs.captureVisibleTab(windowId, options);
    } catch (err) {
      if (tries >= 3 || !String(err).includes('MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND')) throw err;
      await new Promise((r) => setTimeout(r, 550));
    }
  }
}

/** 작은 그림 최대 크기 (px). 목록에 96×58 로 보이고 배율 2 화면에서도 선명하게 */
const THUMB = { width: 192, height: 116 };

/** 영역 캡처: 그 탭의 보이는 화면을 찍어(activeTab 이 허락) 고른 사각형만 PNG 로 자르고 캡처 기록에 남긴다 */
async function capture(windowId: number, req: CaptureRequest): Promise<ImageReply | ErrorReply> {
  const shot = await grabTab(windowId, { format: 'png' });
  const image = await createImageBitmap(await (await fetch(shot)).blob());
  let png: Blob;
  let thumb: Blob;
  let box;
  try {
    box = cropBox(req.rect, req.viewW, image.width, image.height);
    if (!box.width || !box.height) return { error: 'empty' };
    const canvas = new OffscreenCanvas(box.width, box.height);
    canvas.getContext('2d')!.drawImage(image, box.x, box.y, box.width, box.height, 0, 0, box.width, box.height);
    png = await canvas.convertToBlob({ type: 'image/png' });
    const size = thumbSize(box.width, box.height, THUMB.width, THUMB.height);
    const small = new OffscreenCanvas(size.width, size.height);
    const g = small.getContext('2d')!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(canvas, 0, 0, size.width, size.height);
    thumb = await small.convertToBlob({ type: 'image/png' });
  } finally {
    image.close();
  }
  // 기록에 못 남겨도(저장소 오류) 캡처는 돌려준다
  await addShot(png, thumb, box.width, box.height).catch((err: unknown) => console.warn('Inkline: 캡처 기록 저장 실패', err));
  return { url: await toDataUrl(png) };
}

/** 밝기 격자 한 칸 (CSS px). 글자 획은 칸 평균에 묻히고 바탕 밝기가 남는다 */
const SHADE_CELL = 8;

/** 보이는 화면을 칸마다 밝기 한 바이트로 줄여 돌려준다 (1920×1080 창이면 240×135 = 약 32KB). 찍은 화면은 바로 버린다.
 *  JPEG 로 찍는다 (PNG 보다 빨리 만든다). Chrome 은 captureVisibleTab 을 초당 2번까지만 받는다: 넘으면 오류로 답한다 */
async function shade(windowId: number, req: ShadeRequest): Promise<ShadeReply | ErrorReply> {
  const shot = await chrome.tabs.captureVisibleTab(windowId, { format: 'jpeg', quality: 60 });
  const image = await createImageBitmap(await (await fetch(shot)).blob());
  try {
    const step = (image.width / req.viewW) * SHADE_CELL; // 칸 하나의 기기 px
    const w = Math.max(1, Math.round(image.width / step));
    const h = Math.max(1, Math.round(image.height / step));
    const g = new OffscreenCanvas(w, h).getContext('2d')!;
    g.imageSmoothingQuality = 'high'; // 크게 줄일 때 칸 안을 고루 평균한다
    g.drawImage(image, 0, 0, w, h);
    const bytes = lumBytes(g.getImageData(0, 0, w, h).data);
    let bin = '';
    for (const b of bytes) bin += String.fromCharCode(b);
    return { cell: req.viewW / w, w, h, lum: btoa(bin) };
  } finally {
    image.close();
  }
}

async function toDataUrl(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  const CHUNK = 0x8000; // String.fromCharCode 인자 수 제한
  for (let i = 0; i < bytes.length; i += CHUNK) bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return `data:${blob.type || 'image/png'};base64,${btoa(bin)}`;
}

async function answer(msg: Request, tab: chrome.tabs.Tab): Promise<ReplyOf<Request>> {
  switch (msg.type) {
    case 'inkline-capture':
      return capture(tab.windowId, msg);
    case 'inkline-snapshot':
      return { url: await grabTab(tab.windowId, { format: 'png' }) };
    case 'inkline-shots':
      return { shots: await listShots(toDataUrl) };
    case 'inkline-shot': {
      const png = await getShot(msg.id);
      return png ? { url: await toDataUrl(png) } : { error: 'gone' };
    }
    case 'inkline-shot-delete':
      await deleteShot(msg.id);
      return { ok: true };
    case 'inkline-shots-clear':
      await clearShots();
      return { ok: true };
    case 'inkline-shade':
      return shade(tab.windowId, msg);
  }
}

const TYPES = new Set<string>(['inkline-capture', 'inkline-snapshot', 'inkline-shots', 'inkline-shot', 'inkline-shot-delete', 'inkline-shots-clear', 'inkline-shade']);

// 우리 content script 에서 온 것만 (탭 안에서 보낸 것). 페이지 스크립트는 이 통로에 닿지 못한다
chrome.runtime.onMessage.addListener((msg: Request, sender, reply: (r: ReplyOf<Request>) => void) => {
  if (!TYPES.has(msg?.type) || sender.id !== chrome.runtime.id || !sender.tab) return;
  answer(msg, sender.tab).then(reply, (err: unknown) => reply({ error: String(err) }));
  return true; // 비동기로 답한다
});

chrome.action.onClicked.addListener((tab) => void toggle(tab));
chrome.commands.onCommand.addListener((command, tab) => {
  if (command === COMMAND) void toggle(tab);
});
chrome.runtime.onInstalled.addListener(() => void updateTitle());
chrome.runtime.onStartup.addListener(() => void updateTitle());
