// content script ↔ service worker 메시지 (chrome.runtime.sendMessage). JSON 으로만 오가므로 이미지는 data URL 문자열.
import type { Rect } from '../ink/capture';

/** 영역 캡처: 보이는 화면을 찍어 rect(창 기준 CSS px)만 잘라 달라. viewW: 창 너비 (CSS px, 배율 계산용).
 *  자른 이미지는 캡처 기록에도 남긴다 */
export interface CaptureRequest {
  type: 'inkline-capture';
  rect: Rect;
  viewW: number;
}

/** 영역 캡처 확대 창: 보이는 화면 전체 (PNG data URL, 기록에 남기지 않는다) */
export interface SnapshotRequest {
  type: 'inkline-snapshot';
}

/** 캡처 기록 목록 (최근 것부터, 작은 그림만) */
export interface ShotsRequest {
  type: 'inkline-shots';
}

/** 캡처 기록 하나의 원본 이미지 */
export interface ShotRequest {
  type: 'inkline-shot';
  id: number;
}

/** 캡처 기록에서 한 장 지우기 */
export interface DeleteShotRequest {
  type: 'inkline-shot-delete';
  id: number;
}

/** 캡처 기록 모두 지우기 */
export interface ForgetShotsRequest {
  type: 'inkline-shots-clear';
}

/** 보이는 화면을 줄인 밝기 격자. 다른 출처 이미지·캔버스·동영상 위에 형광펜을 그을 때 바탕 밝기를 본다. viewW: 창 너비 (CSS px) */
export interface ShadeRequest {
  type: 'inkline-shade';
  viewW: number;
}

export type Request = CaptureRequest | SnapshotRequest | ShotsRequest | ShotRequest | DeleteShotRequest | ForgetShotsRequest | ShadeRequest;

/** 캡처 기록 한 장: 찍은 시각(ms), 원본 크기(px), 작은 그림 (PNG data URL) */
export interface ShotInfo {
  id: number;
  at: number;
  width: number;
  height: number;
  thumb: string;
}

/** 이미지 (PNG data URL) */
export interface ImageReply {
  url: string;
}
/** 밝기 격자 (ink/shade.ts ShadeGrid). lum 은 칸마다 밝기 바이트의 base64 */
export interface ShadeReply {
  cell: number;
  w: number;
  h: number;
  lum: string;
}
export interface ShotsReply {
  shots: ShotInfo[];
}
export interface ErrorReply {
  error: string;
}

/** 요청마다의 답. 못 했으면 ErrorReply */
export type ReplyOf<R extends Request> = (R extends CaptureRequest | SnapshotRequest | ShotRequest
  ? ImageReply
  : R extends ShotsRequest
    ? ShotsReply
    : R extends ShadeRequest
      ? ShadeReply
      : { ok: true }) | ErrorReply;
