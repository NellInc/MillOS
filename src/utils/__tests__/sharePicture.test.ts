import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { deliverPicture, sharesPictures } from '../sharePicture';

const file = new File(['x'], 'millos-shift.png', { type: 'image/png' });
const share = vi.fn();
const canShare = vi.fn();
let saved: string[];

const offer = () => {
  Object.defineProperty(navigator, 'share', { configurable: true, value: share });
  Object.defineProperty(navigator, 'canShare', { configurable: true, value: canShare });
};

beforeEach(() => {
  saved = [];
  share.mockReset().mockResolvedValue(undefined);
  canShare.mockReset().mockReturnValue(true);
  URL.createObjectURL = vi.fn(() => 'blob:picture');
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement
  ) {
    saved.push(this.download);
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, 'share');
  Reflect.deleteProperty(navigator, 'canShare');
});

it('shares the file itself with its words where the browser can', async () => {
  offer();
  expect(sharesPictures()).toBe(true);
  expect(await deliverPicture(file, 'the words')).toBe('shared');
  expect(canShare).toHaveBeenLastCalledWith({ files: [file] });
  expect(share).toHaveBeenCalledWith({ files: [file], text: 'the words' });
  expect(saved).toEqual([]);
});

it('takes a closed sheet for an answer: nothing is saved', async () => {
  offer();
  share.mockRejectedValue(new DOMException('closed', 'AbortError'));
  expect(await deliverPicture(file, 'the words')).toBe('closed');
  expect(saved).toEqual([]);
});

it('saves the file when a share fails for any other reason', async () => {
  offer();
  share.mockRejectedValue(new DOMException('too late', 'NotAllowedError'));
  expect(await deliverPicture(file, 'the words')).toBe('saved');
  expect(saved).toEqual(['millos-shift.png']);
});

it('saves the file where there is no sharing, or no sharing of files', async () => {
  expect(sharesPictures()).toBe(false);
  expect(await deliverPicture(file, 'the words')).toBe('saved');
  offer();
  canShare.mockReturnValue(false);
  expect(sharesPictures()).toBe(false);
  expect(await deliverPicture(file, 'the words')).toBe('saved');
  expect(share).not.toHaveBeenCalled();
  expect(saved).toHaveLength(2);
});

it('says so when the file cannot be saved either', async () => {
  vi.mocked(URL.createObjectURL).mockImplementation(() => {
    throw new Error('no room');
  });
  expect(await deliverPicture(file, 'the words')).toBe('failed');
});
