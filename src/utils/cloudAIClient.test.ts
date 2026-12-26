import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CloudAIClient, CLOUD_MODELS } from './cloudAIClient';
import { SpendBudget, SpendCapError } from './spendBudget';

const haikuResponse = (text = '{"priorities":["Protect RM-101"]}') => ({
  stop_reason: 'end_turn',
  content: [
    { type: 'thinking', thinking: 'private' },
    { type: 'text', text },
  ],
  usage: { input_tokens: 120, output_tokens: 80 },
});

const lunaResponse = (text = '{"priorities":["Protect RM-101"]}') => ({
  status: 'completed',
  output: [
    { type: 'reasoning', summary: [] },
    { type: 'message', content: [{ type: 'output_text', text }] },
  ],
  usage: { input_tokens: 110, output_tokens: 75 },
});

function ok(data: unknown): Response {
  return new Response(JSON.stringify(data), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

const openRouterResponse = (cost = 0.00042) => ({
  choices: [{ finish_reason: 'stop', message: { content: '{"priorities":["Protect RM-101"]}' } }],
  usage: {
    prompt_tokens: 100,
    completion_tokens: 60,
    cost,
    cost_details: { upstream_inference_cost: 0 },
  },
});

const limitedKeyResponse = () =>
  ok({
    data: {
      limit: 1,
      limit_remaining: 0.9,
      limit_reset: null,
      include_byok_in_limit: true,
      is_management_key: false,
    },
  });

function openRouterFetch(response: unknown = openRouterResponse()) {
  return vi
    .fn()
    .mockImplementation((url: string) =>
      Promise.resolve(url.endsWith('/key') ? limitedKeyResponse() : ok(response))
    );
}

describe('CloudAIClient browser BYOK contract', () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
    sessionStorage.clear();
  });
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ['haiku', haikuResponse(), 'https://api.anthropic.com/v1/messages'],
    ['luna', lunaResponse(), 'https://api.openai.com/v1/responses'],
  ] as const)(
    'sends the selected %s model at high effort and reads only text',
    async (backend, body, endpoint) => {
      const fetchMock = vi.fn().mockResolvedValue(ok(body));
      vi.stubGlobal('fetch', fetchMock);
      const client = new CloudAIClient();
      client.setKey(backend, 'private-key');
      const result = await client.generateContent(backend, 'Plant telemetry');
      expect(result.text).toContain('Protect RM-101');
      expect(result.text).not.toContain('private');
      expect(result.inputTokens).toBe(backend === 'haiku' ? 120 : 110);
      expect(result.outputTokens).toBe(backend === 'haiku' ? 80 : 75);
      const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(url).toBe(endpoint);
      expect(init.credentials).toBe('omit');
      const request = JSON.parse(init.body as string);
      expect(request.model).toBe(backend === 'haiku' ? 'claude-haiku-5-5' : 'gpt-6-luna');
      if (backend === 'haiku') {
        expect(request.output_config).toEqual({ effort: 'high' });
        expect(request.thinking).toEqual({ type: 'adaptive' });
        expect(init.headers).toMatchObject({
          'x-api-key': 'private-key',
          'anthropic-dangerous-direct-browser-access': 'true',
        });
      } else {
        expect(request.reasoning).toEqual({ effort: 'high' });
        expect(request.prompt_cache_options).toEqual({ mode: 'explicit' });
        expect(request.store).toBe(false);
        expect(init.headers).toMatchObject({ Authorization: 'Bearer private-key' });
      }
    }
  );

  it.each([
    ['haiku', { ...haikuResponse(), stop_reason: 'max_tokens' }],
    ['luna', { ...lunaResponse(), status: 'incomplete' }],
    ['haiku', { ...haikuResponse(), content: [{ type: 'thinking', thinking: 'only' }] }],
    ['luna', { ...lunaResponse(), output: [{ type: 'reasoning', summary: [] }] }],
  ] as const)('rejects incomplete or thinking-only %s results', async (backend, body) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(ok(body)));
    const client = new CloudAIClient();
    client.setKey(backend, 'private-key');
    await expect(client.generateContent(backend, 'Plant telemetry')).rejects.toThrow();
  });

  it.each([401, 403, 429, 500])('maps HTTP %i without reflecting provider text', async (status) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('private-key', { status })));
    const client = new CloudAIClient();
    client.setKey('luna', 'private-key');
    await expect(client.generateContent('luna', 'Plant telemetry')).rejects.not.toThrow(
      'private-key'
    );
  });

  it('invalidates an in-flight result after the key changes', async () => {
    let resolve!: (response: Response) => void;
    vi.stubGlobal(
      'fetch',
      vi.fn().mockReturnValue(
        new Promise<Response>((r) => {
          resolve = r;
        })
      )
    );
    const client = new CloudAIClient();
    client.setKey('haiku', 'old-key');
    const stale = client.generateContent('haiku', 'Plant telemetry');
    client.setKey('haiku', 'new-key');
    resolve(ok(haikuResponse()));
    await expect(stale).rejects.toThrow(/cancelled/i);
  });

  it('rejects missing usage rather than displaying a false zero-cost estimate', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(ok({ ...lunaResponse(), usage: undefined })));
    const client = new CloudAIClient();
    client.setKey('luna', 'private-key');
    await expect(client.generateContent('luna', 'Plant telemetry')).rejects.toThrow(/usage data/);
  });

  it('reports network failure without retaining or reflecting the credential', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new TypeError('private-key in internal error'))
    );
    const client = new CloudAIClient();
    client.setKey('haiku', 'private-key');
    await expect(client.generateContent('haiku', 'Plant telemetry')).rejects.toThrow(
      /Cannot reach/
    );
    client.clearKey('haiku');
    expect(client.hasKey('haiku')).toBe(false);
  });

  it.each([
    ['openrouter-haiku', 'anthropic/claude-haiku-5.5'],
    ['openrouter-luna', 'openai/gpt-6-luna'],
  ] as const)('routes %s with high reasoning and billed cost', async (backend, model) => {
    const fetchMock = openRouterFetch();
    vi.stubGlobal('fetch', fetchMock);
    const budget = new SpendBudget();
    budget.setCap(0.01);
    const client = new CloudAIClient(budget);
    client.setKey(backend, 'or-key');
    await client.generateContent(backend, 'Plant telemetry');
    const [preflightUrl, preflightInit] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(preflightUrl).toBe('https://openrouter.ai/api/v1/key');
    expect(preflightInit).toMatchObject({
      method: 'GET',
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
    });
    const [url, init] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(url).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(init.headers).toMatchObject({ Authorization: 'Bearer or-key' });
    const payload = JSON.parse(init.body as string);
    expect(payload).toMatchObject({
      model,
      reasoning: { effort: 'high' },
      provider: { require_parameters: true, max_price: { prompt: 0.1, completion: 0.5 } },
      messages: [{ role: 'user', content: 'Plant telemetry' }],
    });
    if (backend === 'openrouter-luna') {
      expect(payload.prompt_cache_options).toEqual({ mode: 'explicit' });
    }
    expect(budget.getSnapshot().spentUsd).toBe(0.00042);
  });

  it('counts a billable key test, even before connecting a key', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(ok(haikuResponse())));
    const budget = new SpendBudget();
    const client = new CloudAIClient(budget);
    await client.testKey('haiku', 'candidate-key');
    expect(client.hasKey('haiku')).toBe(false);
    expect(budget.getSnapshot().requestCount).toBe(1);
  });

  it('counts OpenRouter account and upstream BYOK charges together', async () => {
    vi.stubGlobal(
      'fetch',
      openRouterFetch({
        ...openRouterResponse(0.00042),
        usage: {
          ...openRouterResponse(0.00042).usage,
          cost_details: { upstream_inference_cost: 0.00031 },
        },
      })
    );
    const budget = new SpendBudget();
    budget.setCap(0.01);
    const client = new CloudAIClient(budget);
    client.setKey('openrouter-haiku', 'or-key');
    await client.generateContent('openrouter-haiku', 'Plant telemetry');
    expect(budget.getSnapshot().spentUsd).toBeCloseTo(0.00073, 10);
  });

  it('accepts an explicit non-BYOK charge without an upstream cost field', async () => {
    const response = openRouterResponse();
    vi.stubGlobal(
      'fetch',
      openRouterFetch({
        ...response,
        usage: { ...response.usage, is_byok: false, cost_details: undefined },
      })
    );
    const budget = new SpendBudget();
    budget.setCap(0.01);
    const client = new CloudAIClient(budget);
    client.setKey('openrouter-haiku', 'or-key');
    await client.generateContent('openrouter-haiku', 'Plant telemetry');
    expect(budget.getSnapshot().spentUsd).toBeCloseTo(0.00042, 10);
    expect(budget.getSnapshot().uncertainUsd).toBe(0);
  });

  it('checks a limited OpenRouter key without a paid inference call', async () => {
    const fetchMock = openRouterFetch();
    vi.stubGlobal('fetch', fetchMock);
    const budget = new SpendBudget();
    budget.setCap(0.01);
    const client = new CloudAIClient(budget);
    await client.testKey('openrouter-haiku', 'or-key');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(budget.getSnapshot().requestCount).toBe(0);
    expect(budget.getSnapshot().spentUsd).toBe(0);
  });

  it('rejects OpenRouter without a cap or a lifetime BYOK-inclusive key before paid fetch', async () => {
    const fetchMock = openRouterFetch();
    vi.stubGlobal('fetch', fetchMock);
    const budget = new SpendBudget();
    const client = new CloudAIClient(budget);
    await expect(client.testKey('openrouter-haiku', 'or-key')).rejects.toThrow(/cap/);
    expect(fetchMock).not.toHaveBeenCalled();
    budget.setCap(0.01);
    fetchMock.mockResolvedValueOnce(
      ok({
        data: { limit: 1, limit_remaining: 1, limit_reset: null, include_byok_in_limit: false },
      })
    );
    await expect(client.testKey('openrouter-haiku', 'or-key')).rejects.toThrow(/BYOK/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('retains a possible OpenRouter charge and blocks the next paid call after HTTP 500', async () => {
    const fetchMock = vi
      .fn()
      .mockImplementation((url: string) =>
        Promise.resolve(
          url.endsWith('/key') ? limitedKeyResponse() : new Response('', { status: 500 })
        )
      );
    vi.stubGlobal('fetch', fetchMock);
    const budget = new SpendBudget();
    budget.setCap(0.01);
    const client = new CloudAIClient(budget);
    client.setKey('openrouter-haiku', 'or-key');
    await expect(client.generateContent('openrouter-haiku', 'Plant telemetry')).rejects.toThrow(
      /500/
    );
    expect(budget.getSnapshot().uncertainUsd).toBeGreaterThan(0);
    await expect(client.generateContent('openrouter-haiku', 'Plant telemetry')).rejects.toThrow(
      /billing is unverified/
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('fails closed when OpenRouter omits an upstream BYOK charge', async () => {
    const response = openRouterResponse();
    const fetchMock = openRouterFetch({
      ...response,
      usage: { ...response.usage, is_byok: true, cost_details: {} },
    });
    vi.stubGlobal('fetch', fetchMock);
    const budget = new SpendBudget();
    budget.setCap(0.01);
    const client = new CloudAIClient(budget);
    client.setKey('openrouter-haiku', 'or-key');
    await expect(client.generateContent('openrouter-haiku', 'Plant telemetry')).rejects.toThrow(
      /verifiable USD charge/
    );
    expect(budget.getSnapshot().uncertainUsd).toBeGreaterThan(0);
    await expect(client.generateContent('openrouter-haiku', 'Plant telemetry')).rejects.toThrow(
      /billing is unverified/
    );
  });

  it('serializes OpenRouter paid calls and rechecks the key before each one', async () => {
    let completeFirst!: (response: Response) => void;
    let paidCalls = 0;
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url.endsWith('/key')) return Promise.resolve(limitedKeyResponse());
      paidCalls += 1;
      return paidCalls === 1
        ? new Promise<Response>((resolve) => {
            completeFirst = resolve;
          })
        : Promise.resolve(ok(openRouterResponse()));
    });
    vi.stubGlobal('fetch', fetchMock);
    const budget = new SpendBudget();
    budget.setCap(0.01);
    const client = new CloudAIClient(budget);
    client.setKey('openrouter-haiku', 'or-key');
    const first = client.generateContent('openrouter-haiku', 'First');
    const second = client.generateContent('openrouter-haiku', 'Second');
    await vi.waitFor(() => expect(paidCalls).toBe(1));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    completeFirst(ok(openRouterResponse()));
    await Promise.all([first, second]);
    expect(paidCalls).toBe(2);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('does not count a known auth rejection as an uncertain charge', async () => {
    const fetchMock = vi
      .fn()
      .mockImplementation((url: string) =>
        Promise.resolve(
          url.endsWith('/key') ? limitedKeyResponse() : new Response('', { status: 401 })
        )
      );
    vi.stubGlobal('fetch', fetchMock);
    const budget = new SpendBudget();
    budget.setCap(0.01);
    const client = new CloudAIClient(budget);
    client.setKey('openrouter-haiku', 'or-key');
    await expect(client.generateContent('openrouter-haiku', 'Plant telemetry')).rejects.toThrow(
      /rejected/
    );
    expect(budget.getSnapshot().uncertainUsd).toBe(0);
    await expect(client.generateContent('openrouter-haiku', 'Plant telemetry')).rejects.toThrow(
      /rejected/
    );
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('keeps direct provider keys out of the public browser', async () => {
    vi.stubGlobal('window', { location: { hostname: 'www.millos.net' } });
    const client = new CloudAIClient(new SpendBudget());
    expect(() => client.setKey('haiku', 'key')).toThrow(/localhost/);
    await expect(client.testKey('luna', 'key')).rejects.toThrow(/localhost/);
  });

  it('blocks before fetch when the cap cannot reserve another request', async () => {
    const fetchMock = vi.fn().mockResolvedValue(ok(lunaResponse()));
    vi.stubGlobal('fetch', fetchMock);
    const budget = new SpendBudget();
    budget.setCap(0.01);
    const holds = Array.from({ length: 4 }, () => budget.reserve('Plant telemetry', 4096));
    const client = new CloudAIClient(budget);
    client.setKey('luna', 'key');
    await expect(client.generateContent('luna', 'Plant telemetry')).rejects.toBeInstanceOf(
      SpendCapError
    );
    expect(fetchMock).not.toHaveBeenCalled();
    holds.forEach((id) => budget.reject(id));
  });

  it('accounts for incomplete responses and holds uncertain usage', async () => {
    const budget = new SpendBudget();
    const client = new CloudAIClient(budget);
    client.setKey('luna', 'key');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(ok({ ...lunaResponse(), status: 'incomplete' }))
    );
    await expect(client.generateContent('luna', 'Plant telemetry')).rejects.toThrow(/complete/);
    expect(budget.getSnapshot().requestCount).toBe(1);
    expect(budget.getSnapshot().spentUsd).toBeGreaterThan(0);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(ok({ ...lunaResponse(), usage: undefined })));
    await expect(client.generateContent('luna', 'Plant telemetry')).rejects.toThrow(/usage/);
    expect(budget.getSnapshot().uncertainUsd).toBeGreaterThan(0);
  });

  it('sends Sol 6.1 through the Responses API and charges it at its own price', async () => {
    const fetchMock = vi.fn().mockResolvedValue(ok(lunaResponse()));
    vi.stubGlobal('fetch', fetchMock);
    const budget = new SpendBudget();
    const client = new CloudAIClient(budget);
    client.setKey('sol', 'private-key');
    await client.generateContent('sol', 'Plant telemetry');
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.openai.com/v1/responses');
    expect(JSON.parse(init.body as string)).toMatchObject({
      model: 'gpt-6.1-sol',
      reasoning: { effort: 'high' },
      store: false,
    });
    // 110 in at $2/M plus 75 out at $10/M, twenty times Luna's rate.
    expect(budget.getSnapshot().spentUsd).toBeCloseTo((110 * 2 + 75 * 10) / 1_000_000, 12);
  });

  it('sends Gemini 3.8 with the key in a header and reads text, not thoughts', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      ok({
        candidates: [
          {
            finishReason: 'STOP',
            content: {
              parts: [
                { text: 'private reasoning', thought: true },
                { text: '{"priorities":["Protect RM-101"]}' },
              ],
            },
          },
        ],
        usageMetadata: { promptTokenCount: 90, candidatesTokenCount: 40, thoughtsTokenCount: 20 },
      })
    );
    vi.stubGlobal('fetch', fetchMock);
    const client = new CloudAIClient();
    client.setKey('gemini', 'private-key');
    const result = await client.generateContent('gemini', 'Plant telemetry');
    expect(result.text).toBe('{"priorities":["Protect RM-101"]}');
    expect(result).toMatchObject({ inputTokens: 90, outputTokens: 60 });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-4-helium:generateContent'
    );
    expect(url).not.toContain('private-key');
    expect(init.headers).toMatchObject({ 'x-goog-api-key': 'private-key' });
    expect(JSON.parse(init.body as string).generationConfig.thinkingConfig).toEqual({
      thinkingLevel: 'xhigh',
    });
  });

  it('rejects an unfinished Gemini answer and names a bad Google key', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        ok({
          candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [{ text: 'half' }] } }],
          usageMetadata: { promptTokenCount: 9, candidatesTokenCount: 4 },
        })
      )
    );
    const client = new CloudAIClient();
    client.setKey('gemini', 'private-key');
    await expect(client.generateContent('gemini', 'Plant telemetry')).rejects.toThrow(/Gemini/);
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          '{"error":{"status":"INVALID_ARGUMENT","details":[{"reason":"API_KEY_INVALID"}]}}',
          {
            status: 400,
          }
        )
      )
    );
    await expect(client.generateContent('gemini', 'Plant telemetry')).rejects.toThrow(/key/i);
  });

  it('caps each OpenRouter model at its own list price', async () => {
    const fetchMock = openRouterFetch();
    vi.stubGlobal('fetch', fetchMock);
    const budget = new SpendBudget();
    budget.setCap(5);
    const client = new CloudAIClient(budget);
    client.setKey('openrouter-sol', 'sk-or-v1-limited');
    await client.generateContent('openrouter-sol', 'Plant telemetry');
    client.setKey('openrouter-gemini', 'sk-or-v1-limited');
    await client.generateContent('openrouter-gemini', 'Plant telemetry');
    const bodies = fetchMock.mock.calls
      .filter(([url]) => (url as string).endsWith('/chat/completions'))
      .map(([, init]) => JSON.parse((init as RequestInit).body as string));
    expect(bodies[0]).toMatchObject({
      model: 'openai/gpt-6.1-sol',
      prompt_cache_options: { mode: 'explicit' },
      provider: { max_price: { prompt: 2, completion: 10 } },
    });
    expect(bodies[1]).toMatchObject({
      model: 'google/gemini-4-helium',
      reasoning: { effort: 'xhigh' },
      provider: { max_price: { prompt: 0.3, completion: 2.5 } },
    });
    expect(bodies[1].prompt_cache_options).toBeUndefined();
  });

  it('recommends Gemini 4 Helium (xhigh backup), Haiku 5.5, and Luna 6, direct and through OpenRouter', () => {
    const recommended = (Object.keys(CLOUD_MODELS) as (keyof typeof CLOUD_MODELS)[]).filter(
      (backend) => CLOUD_MODELS[backend].recommended
    );
    expect(recommended.sort()).toEqual([
      'gemini',
      'haiku',
      'luna',
      'openrouter-gemini',
      'openrouter-haiku',
      'openrouter-luna',
    ]);
  });

  it('aborts an in-flight OpenRouter key-limit check when requests are cancelled', async () => {
    let capturedSignal: AbortSignal | null | undefined;
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: string, init?: RequestInit) =>
          new Promise((_resolve, reject) => {
            capturedSignal = init?.signal;
            init?.signal?.addEventListener('abort', () =>
              reject(new DOMException('Aborted', 'AbortError'))
            );
          })
      )
    );
    const budget = new SpendBudget();
    budget.setCap(5);
    const client = new CloudAIClient(budget);
    const pending = client.testKey('openrouter-haiku', 'sk-or-v1-limited');
    expect(capturedSignal).toBeDefined();
    expect(capturedSignal?.aborted).toBe(false);
    client.cancelRequests();
    expect(capturedSignal?.aborted).toBe(true);
    await expect(pending).rejects.toThrow();
  });

  it('throws a keyed cancelledAfterChange error when cancelRequests aborts an in-flight completion', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: string, init?: RequestInit) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () =>
              reject(new DOMException('Aborted', 'AbortError'))
            );
          })
      )
    );
    const budget = new SpendBudget();
    budget.setCap(5);
    const client = new CloudAIClient(budget);
    client.setKey('haiku', 'sk-ant-test');
    const pending = client.generateContent('haiku', 'Plan the shift.');
    client.cancelRequests();
    await expect(pending).rejects.toMatchObject({
      copy: { catalog: 'cloudAIClient', key: 'cancelledAfterChange' },
    });
  });
});
