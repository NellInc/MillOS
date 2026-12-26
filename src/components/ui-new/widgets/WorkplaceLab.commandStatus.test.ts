import { afterEach, describe, expect, it } from 'vitest';
import { setLocale, translate } from '../../../i18n';
import { workplaceLabMessages } from './WorkplaceLab.messages';

// A Portuguese player who approved an agreement read "Prévia: requires-approval."
describe('the command result line of the workplace lab', () => {
  const previews = ['ready', 'requires-approval', 'denied'];
  const receipts = ['rejected', 'previewed', 'committed', 'verified', 'failed', 'duplicate'];
  afterEach(() => setLocale('en'));

  it('names every status in Portuguese', () => {
    setLocale('pt-BR');
    expect(
      previews.map((status) => translate(workplaceLabMessages, 'previewStatus', { status }))
    ).toEqual(['Prévia: pronta.', 'Prévia: requer aprovação.', 'Prévia: negada.']);
    const lines = receipts.map((status) =>
      translate(workplaceLabMessages, 'executionStatus', { status })
    );
    lines.forEach((line, i) => expect(line).not.toContain(receipts[i]));
    expect(lines).toContain('Execução: verificada.');
  });

  it('keeps the English line as it was', () => {
    expect(translate(workplaceLabMessages, 'previewStatus', { status: 'ready' })).toBe(
      'Preview: ready.'
    );
    expect(translate(workplaceLabMessages, 'executionStatus', { status: 'committed' })).toBe(
      'Execution: committed.'
    );
  });
});
