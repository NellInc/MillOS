import { translate } from '../i18n';
import { chatgptClientMessages } from './chatgptClient.messages';
import { registerAlertCatalog, type KeyedLine } from '../i18n/alertCopy';

const CHATGPT_CLIENT_CATALOG = 'chatgptClient';
registerAlertCatalog(CHATGPT_CLIENT_CATALOG, chatgptClientMessages);

/** Browser bridge for the optional loopback companion. OAuth tokens never enter this module. */
export interface ChatGPTAccount {
  id: string;
  email: string;
  signedIn: boolean;
  model: string | null;
}

export interface ChatGPTStatus {
  available: boolean;
  activeId: string | null;
  accounts: ChatGPTAccount[];
}

export interface ChatGPTModel {
  slug: string;
  name: string;
}

const endpoint = '/api/chatgpt';

/**
 * The message is shown to the person, so it is translated; whether the error
 * means the session is gone is carried separately, because generateContent()
 * cannot recognise a pt-BR message by its English wording.
 */
class ChatGPTClientError extends Error {
  /** The message's key, so a surface that keeps it words it in the language active now. */
  readonly copy: KeyedLine;
  constructor(
    key: keyof (typeof chatgptClientMessages)['en'],
    readonly disconnects: boolean
  ) {
    super(translate(chatgptClientMessages, key));
    this.copy = { catalog: CHATGPT_CLIENT_CATALOG, key };
  }
}

const COMPANION_CONTROL_TIMEOUT_MS = 15_000;

function isTimeoutOrAbortError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const name = (error as { name?: unknown }).name;
  return name === 'TimeoutError' || name === 'AbortError';
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${endpoint}${path}`, {
      credentials: 'same-origin',
      cache: 'no-store',
      signal: init?.signal ?? AbortSignal.timeout(COMPANION_CONTROL_TIMEOUT_MS),
      ...init,
    });
  } catch (error) {
    // The browser's own words ("signal timed out", "Failed to fetch") are
    // English and carry no key; say what happened in the client's own line.
    if (isTimeoutOrAbortError(error)) {
      throw new ChatGPTClientError('timedOut', false);
    }
    throw new ChatGPTClientError('companionNotRunning', true);
  }
  if (!response.headers.get('content-type')?.trim().toLowerCase().startsWith('application/json')) {
    throw new ChatGPTClientError('companionNotRunning', true);
  }
  let data: Record<string, unknown>;
  try {
    const parsed: unknown = await response.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new ChatGPTClientError('requestFailed', false);
    }
    data = parsed as Record<string, unknown>;
  } catch (error) {
    if (error instanceof ChatGPTClientError) throw error;
    if (isTimeoutOrAbortError(error)) throw new ChatGPTClientError('timedOut', false);
    throw new ChatGPTClientError('requestFailed', false);
  }
  if (!response.ok) {
    if (data.error === 'invalid_grant') {
      throw new ChatGPTClientError('sessionExpired', true);
    }
    if (data.error === 'subscription_sharing_usage_limit_exceeded') {
      throw new ChatGPTClientError('usageLimitReached', false);
    }
    if (data.error === 'subscription_sharing_usage_unavailable') {
      throw new ChatGPTClientError('usageUnavailable', false);
    }
    // The companion's own refusals are English; each reaches the player as a keyed line.
    if (response.status === 401) throw new ChatGPTClientError('signInRequired', true);
    if (data.error === 'Select a ChatGPT model first') {
      throw new ChatGPTClientError('selectModel', true);
    }
    if (response.status === 409) throw new ChatGPTClientError('requestConflict', false);
    throw new ChatGPTClientError('requestFailed', false);
  }
  return data as T;
}

let connected = false;

export const chatgptClient = {
  isConnected: () => connected,
  async status(): Promise<ChatGPTStatus> {
    try {
      const status = await api<ChatGPTStatus>('/status');
      const accounts = Array.isArray(status.accounts) ? status.accounts : [];
      const active = accounts.find((account) => account?.id === status.activeId);
      connected = Boolean(active?.signedIn && active.model);
      return { ...status, accounts };
    } catch (error) {
      connected = false;
      throw error;
    }
  },
  async start(id?: string): Promise<string> {
    const result = await api<{ url?: unknown }>('/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(id ? { id } : {}),
    });
    if (typeof result.url !== 'string' || !result.url) {
      throw new ChatGPTClientError('requestFailed', false);
    }
    return result.url;
  },
  async models(): Promise<ChatGPTModel[]> {
    const result = await api<{ models?: ChatGPTModel[] }>('/models');
    return Array.isArray(result.models) ? result.models : [];
  },
  async selectModel(slug: string): Promise<void> {
    await api('/model', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slug }),
    });
  },
  async selectAccount(id: string): Promise<void> {
    await api('/select', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
    });
  },
  async signOut(): Promise<boolean> {
    const result = await api<{ remoteRevocationConfirmed?: boolean }>('/signout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    connected = false;
    return Boolean(result.remoteRevocationConfirmed);
  },
  async generateContent(prompt: string): Promise<string | null> {
    try {
      const result = await api<{ text?: string }>('/infer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt }),
        signal: AbortSignal.timeout(125_000),
      });
      return typeof result.text === 'string' && result.text.length > 0 ? result.text : null;
    } catch (error) {
      if (
        error instanceof ChatGPTClientError
          ? error.disconnects
          : error instanceof Error && /sign in|401|companion is not running/i.test(error.message)
      )
        connected = false;
      throw error;
    }
  },
};
