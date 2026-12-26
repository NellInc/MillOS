import { afterEach, expect, it } from 'vitest';
import { expectAccessible } from './axe';

afterEach(() => document.body.replaceChildren());

const place = (html: string) => {
  document.body.innerHTML = html;
  return document.body.firstElementChild!;
};

it('names the rule and the element at fault', async () => {
  await expectAccessible(place('<div><button>Answer</button></div>'));
  await expect(
    expectAccessible(place('<div><button data-which="one"></button></div>'))
  ).rejects.toThrow(/button-name: [\s\S]*data-which="one"/);
  await expect(expectAccessible(place('<div role="dialog">Hello</div>'))).rejects.toThrow(
    /aria-dialog-name/
  );
});

it('refuses to pass a surface that is empty or was never shown', async () => {
  await expect(expectAccessible(place('<div></div>'))).rejects.toThrow('nothing to check');
  await expect(expectAccessible(document.createElement('div'))).rejects.toThrow('not on the page');
});
