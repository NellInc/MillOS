import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setLocale } from '../../i18n';
import type { PictureWords } from '../../utils/pictureWords';
import { drawResultPicture } from '../../utils/resultPicture';
import { deliverPicture, sharesPictures } from '../../utils/sharePicture';
import { usePictureNotice } from '../../utils/takePicture';
import { PictureNotice } from './PictureNotice';
import { ResultPictureButton } from './ResultPictureButton';

vi.mock('../../utils/resultPicture', () => ({ drawResultPicture: vi.fn() }));
vi.mock('../../utils/sharePicture', () => ({ deliverPicture: vi.fn(), sharesPictures: vi.fn() }));

const words: PictureWords = { intro: 'i', headline: 'h', lines: [], deeds: [], site: 's' };
const draw = vi.mocked(drawResultPicture);
const deliver = vi.mocked(deliverPicture);
const mount = () =>
  render(
    <>
      <ResultPictureButton kind="shift" words={() => words} className="" />
      <PictureNotice />
    </>
  );
const said = () => document.querySelector('[data-picture-notice]')!.textContent;
const press = () => act(async () => void fireEvent.click(screen.getByRole('button')));

beforeEach(() => {
  setLocale('en');
  usePictureNotice.setState({ notice: null });
  draw.mockReset().mockResolvedValue({ blob: new Blob(['x']), text: 'the words' });
  deliver.mockReset().mockResolvedValue('shared');
  vi.mocked(sharesPictures).mockReset().mockReturnValue(true);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  setLocale('en');
  window.history.replaceState(null, '', '/');
});

it('begins the picture as the pointer arrives and uses it for the press and the next one', async () => {
  mount();
  const button = screen.getByRole('button', { name: 'Share picture' });
  await act(async () => void fireEvent.pointerEnter(button));
  expect(draw).toHaveBeenCalledOnce();
  expect(deliver).not.toHaveBeenCalled();
  await press();
  await press();
  expect(draw).toHaveBeenCalledOnce();
  expect(deliver).toHaveBeenCalledTimes(2);
  const [file, text] = deliver.mock.calls[0];
  expect(file.name).toMatch(/^millos-shift-\d{4}-\d\d-\d\d-\d{6}\.png$/);
  expect(file.type).toBe('image/png');
  expect(text).toBe('the words');
  // The sheet has spoken for itself.
  expect(said()).toBe('');
});

it('draws again once the scene may have changed', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  mount();
  await press();
  vi.setSystemTime(Date.now() + 60_000);
  await press();
  expect(draw).toHaveBeenCalledTimes(2);
});

it('is one press at a time however often it is pressed', async () => {
  let finish = (_: 'shared') => {};
  deliver.mockReturnValue(new Promise((resolve) => (finish = resolve)));
  mount();
  await press();
  await press();
  expect(deliver).toHaveBeenCalledOnce();
  await act(async () => finish('shared'));
});

it('says Save where it saves, and that the picture was saved, in both languages', async () => {
  vi.mocked(sharesPictures).mockReturnValue(false);
  deliver.mockResolvedValue('saved');
  mount();
  expect(screen.getByRole('button', { name: 'Save picture' })).toBeInTheDocument();
  await press();
  expect(said()).toBe('Picture saved');
  expect(document.querySelector('[data-picture-notice]')).toHaveAttribute('aria-live', 'polite');
  act(() => setLocale('pt-BR'));
  expect(screen.getByRole('button', { name: 'Salvar imagem' })).toBeInTheDocument();
  expect(said()).toBe('Imagem salva');
});

it('says nothing of a closed sheet, and says when no picture could be made', async () => {
  deliver.mockResolvedValue('closed');
  mount();
  await press();
  expect(said()).toBe('');
  draw.mockResolvedValue(null);
  cleanup();
  mount();
  await press();
  expect(said()).toBe('The picture could not be saved');
});

it('is not in a benchmark', () => {
  window.history.replaceState(null, '', '/?benchmark=overview');
  mount();
  expect(screen.queryByRole('button')).toBeNull();
  expect(document.querySelector('[data-picture-notice]')).toBeNull();
});
