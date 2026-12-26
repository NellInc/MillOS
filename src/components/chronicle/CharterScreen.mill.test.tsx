import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { CharterScreen } from './CharterScreen';
import { useChronicleStore } from '../../stores/chronicleStore';
import { setLocale } from '../../i18n';

const sign = () => screen.getByRole('button', { name: /Sign the charter|Assinar o estatuto/ });
const charter = () => useChronicleStore.getState().chronicle.charter;

describe('The charter asks which mill (GW1)', () => {
  afterEach(() => {
    cleanup();
    setLocale('en');
    act(() => useChronicleStore.setState(useChronicleStore.getInitialState(), true));
  });

  it('offers the settled mill chosen, and stores nothing for it', () => {
    render(<CharterScreen />);
    expect(screen.getByRole('radio', { name: /^Settled mill/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /^Unsettled mill/ })).not.toBeChecked();
    fireEvent.click(sign());
    expect(charter()).not.toBeNull();
    expect(charter()).not.toHaveProperty('mill');
  });

  it('signs an unsettled mill, in Brazilian Portuguese too', () => {
    setLocale('pt-BR');
    render(<CharterScreen />);
    fireEvent.click(screen.getByRole('radio', { name: /^Moinho instável/ }));
    fireEvent.click(sign());
    expect(charter()?.mill).toBe('unsettled');
  });
});
