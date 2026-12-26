import { defineMessages } from '../i18n';

type ProviderParams = { provider: string };

const PT_MASCULINE_PROVIDERS = new Set(['OpenRouter', 'Google']);
const ptDeProvider = (provider: string): string =>
  PT_MASCULINE_PROVIDERS.has(provider) ? `do ${provider}` : `da ${provider}`;
const ptAProvider = (provider: string): string =>
  PT_MASCULINE_PROVIDERS.has(provider) ? `ao ${provider}` : `à ${provider}`;

export const aiSettingsModalMessages = defineMessages({
  en: {
    // Visualization toggles
    toggleCascade: 'Cascade Visualization',
    toggleStrategic: 'Strategic Overlay',
    toggleTarget: 'Production Target',
    toggleEnergy: 'Energy Dashboard',
    toggleMultiObjective: 'Multi-Objective',
    toggleCost: 'API Cost Tracker',
    toggleVcl: 'VCL Context',
    overlaysHeading: 'AI Visualization Overlays',

    // Local WebGPU panel
    localCoreTitle: 'Local Neural Core',
    online: 'Online',
    modelInfo: 'Model: {model}',
    backendInfo: 'Backend: WebGPU',
    webgpuUnavailable:
      'WebGPU is unavailable in this browser. Use a WebGPU-capable browser (recent Chrome, Edge, or Safari 17+) or select a cloud BYOK model.',
    compilingShaders: 'Compiling shaders',
    downloadingWeights: 'Downloading weights',
    cancelDownload: 'Cancel download',
    tryAgain: 'Try again',
    loadModel: 'Load model',
    downloadAndLoad: 'Download & load model (~{size} GB)',
    unloadModel: 'Unload model (free GPU memory)',
    deleting: 'Deleting...',
    deleteModel: 'Delete downloaded model',
    deleteModelFailed:
      'The downloaded model could not be deleted. Close other MillOS tabs and try again.',
    lightsOutLabel: 'Lights-out: the on-device AI handles incidents',
    fastLaneLabel: 'Fast routing lane (+{size} GB GPU memory)',
    fastLaneLabelDownload: 'Fast routing lane (+{download} GB download, +{size} GB GPU memory)',
    cachedInBrowser: 'Cached in this browser',
    cachedWithSize: 'Cached in this browser (~{size} used)',
    notDownloaded: 'Not downloaded yet',

    // ChatGPT panel
    modelCatalogUnavailable: 'Model catalog unavailable.',
    chatgptOperationFailed: 'ChatGPT operation failed.',
    chatgptTitle: 'ChatGPT plan login',
    chatgptIntroBefore: 'Available in the local MillOS companion. Run ',
    chatgptIntroAfter: ' and open its 127.0.0.1 address.',
    connectedAs: 'Connected as {account}',
    chatgptAccountFallback: 'ChatGPT account',
    chatgptAccountLabel: 'ChatGPT account',
    planModelLabel: 'ChatGPT plan model',
    selectPlanModel: 'Select a plan model',
    signOutUnconfirmed:
      'Signed out locally; remote revocation was not confirmed. Disconnect MillOS in ChatGPT Settings.',
    signOutLocally: 'Sign out locally',
    addAccount: 'Add another ChatGPT account',
    reconnectAccount: 'Reconnect ChatGPT account',
    continueWithChatGPT: 'Continue with ChatGPT',

    // Key test / save results
    keyVerifiedOpenRouter:
      'OpenRouter key and spending limit verified. Model access is checked on first request.',
    keyVerified: 'Key and model access verified for this session.',
    connectionFailed: 'Connection failed.',
    connectedForSession: 'Connected for this page session.',

    // Dialog
    title: 'AI Settings',
    closeSettings: 'Close settings',
    backendLabel: 'AI Backend',
    chatgptPlan: 'ChatGPT plan',
    recommended: 'Recommended',
    hourlyCeiling: 'Up to about ${amount} an hour',
    localCompanion: 'Local companion',
    localWebGPU: 'Local (WebGPU)',
    onDeviceFree: 'On-device • free',
    localModelLabel: 'Local',

    // Cost cap
    invalidCostCap: 'Invalid cost cap.',
    costCapLabel: 'BYOK session cost cap (USD)',
    costCapPlaceholder: 'Off',
    apply: 'Apply',
    costUsage: (p: { used: string; pending: string }) =>
      `Used $${p.used}; in flight or uncertain $${p.pending}.`,
    noCap: ' No cap set.',
    capSet: (p: { cap: string }) => ` Cap: $${p.cap}.`,
    costNote:
      'OpenRouter needs a cap and a lifetime spend-limited inference key that includes BYOK usage. Its key check is free; direct-provider key tests on localhost are billable. This tab reserves an estimate before paid calls; charges can exceed it. OpenRouter reports its account charge and any upstream BYOK charge. Verify your provider bill.',

    // Current status
    currentMode: 'Current Mode:',
    localOnly: 'Local Only',
    modelOnly: '{model} Only',
    hybridMode: 'Hybrid Mode',
    heuristic: 'Heuristic',
    connectedStatus: 'Connected • {model} • key held in memory',
    localCoreOnline: 'Local neural core online • {model}',

    // Cloud key flow
    apiKeyLabel: (p: ProviderParams) => `${p.provider} API Key`,
    placeholderUpdate: 'Enter new key to update...',
    placeholderEnter: (p: ProviderParams) => `Enter your ${p.provider} API key...`,
    replaceKey: (p: ProviderParams) => `Replace ${p.provider} API key`,
    enterKey: (p: ProviderParams) => `Enter ${p.provider} API key`,
    getKeyFrom: 'Get your API key from',
    providerConsole: (p: ProviderParams) => `${p.provider} Console`,
    openRouterKeyAdvice:
      'Set a session cap above, then use a lifetime spend-limited OpenRouter inference key with BYOK usage included in its limit. MillOS checks that limit before every paid request.',
    openRouterConsent:
      'Send plant telemetry, open orders and the partner’s open cards to OpenRouter and its model provider. My account pays for strategic requests. The app cap is an estimate; my provider bill is authoritative.',
    keyMemoryNote: (p: ProviderParams) =>
      `Your key stays in this page’s memory and is sent directly to ${p.provider} with plant telemetry, open orders and the partner’s open cards. Reloading clears it. MillOS has no server-side key vault; page scripts and browser extensions can access a key while this page is open.`,
    keyCheckFree: 'The key check is free; strategic requests are billable.',
    keyTestsBillable: 'Key tests and strategic requests are billable.',

    // Operating mode
    operatingMode: 'AI Operating Mode',
    hybrid: 'Hybrid',

    // LLM-only confirmation
    considerHybrid: 'Consider Hybrid Mode?',
    hybridExplanation: (p: { seconds: string }) =>
      ` combines fast heuristic decisions (every 6s) with strategic insights when the plant changes (at most every ${p.seconds}s).`,
    llmOnlyExplanation:
      'runs only the strategic LLM layer and pauses the fast rules layer, so the plant responds to changes more slowly.',
    useHybrid: 'Use Hybrid',
    useLocalOnly: 'Use Local Only',
    useModelOnly: 'Use {model} Only',
    cancel: 'Cancel',

    // Footer actions
    disconnectKey: 'Disconnect Key',
    testConnection: 'Test Connection',
    connectForSession: 'Connect for Session',
  },
  'pt-BR': {
    toggleCascade: 'Visualização em cascata',
    toggleStrategic: 'Camada estratégica',
    toggleTarget: 'Meta de produção',
    toggleEnergy: 'Painel de energia',
    toggleMultiObjective: 'Multiobjetivo',
    toggleCost: 'Monitor de custos da API',
    toggleVcl: 'Contexto VCL',
    overlaysHeading: 'Camadas de visualização da IA',

    localCoreTitle: 'Núcleo neural local',
    online: 'Online',
    modelInfo: 'Modelo: {model}',
    backendInfo: 'Backend: WebGPU',
    webgpuUnavailable:
      'O WebGPU não está disponível neste navegador. Use um navegador compatível com WebGPU (Chrome recente, Edge ou Safari 17+) ou selecione um modelo em nuvem BYOK.',
    compilingShaders: 'Compilando shaders',
    downloadingWeights: 'Baixando modelo',
    cancelDownload: 'Cancelar download',
    tryAgain: 'Tentar novamente',
    loadModel: 'Carregar modelo',
    downloadAndLoad: 'Baixar e carregar modelo (~{size} GB)',
    unloadModel: 'Descarregar modelo (liberar memória da GPU)',
    deleting: 'Excluindo...',
    deleteModel: 'Excluir modelo baixado',
    deleteModelFailed:
      'Não foi possível excluir o modelo baixado. Feche as outras abas do MillOS e tente novamente.',
    lightsOutLabel: 'Operação autônoma: a IA no dispositivo trata as ocorrências',
    fastLaneLabel: 'Via rápida de encaminhamento (+{size} GB de memória da GPU)',
    fastLaneLabelDownload:
      'Via rápida de encaminhamento (+{download} GB de download, +{size} GB de memória da GPU)',
    cachedInBrowser: 'Em cache neste navegador',
    cachedWithSize: 'Em cache neste navegador (~{size} em uso)',
    notDownloaded: 'Ainda não baixado',

    modelCatalogUnavailable: 'Catálogo de modelos indisponível.',
    chatgptOperationFailed: 'A operação do ChatGPT falhou.',
    chatgptTitle: 'Login com o plano ChatGPT',
    chatgptIntroBefore: 'Disponível no app auxiliar local do MillOS. Execute ',
    chatgptIntroAfter: ' e abra o endereço 127.0.0.1 que ele indicar.',
    connectedAs: 'Conectado como {account}',
    chatgptAccountFallback: 'conta ChatGPT',
    chatgptAccountLabel: 'Conta ChatGPT',
    planModelLabel: 'Modelo do plano ChatGPT',
    selectPlanModel: 'Selecione um modelo do plano',
    signOutUnconfirmed:
      'Sessão encerrada localmente; a revogação remota não foi confirmada. Desconecte o MillOS nas Configurações do ChatGPT.',
    signOutLocally: 'Sair localmente',
    addAccount: 'Adicionar outra conta ChatGPT',
    reconnectAccount: 'Reconectar conta ChatGPT',
    continueWithChatGPT: 'Continuar com o ChatGPT',

    keyVerifiedOpenRouter:
      'Chave e limite de gastos do OpenRouter verificados. O acesso ao modelo é verificado na primeira solicitação.',
    keyVerified: 'Chave e acesso ao modelo verificados para esta sessão.',
    connectionFailed: 'Falha na conexão.',
    connectedForSession: 'Conectado nesta sessão da página.',

    title: 'Configurações de IA',
    closeSettings: 'Fechar configurações',
    backendLabel: 'Backend de IA',
    chatgptPlan: 'Plano ChatGPT',
    recommended: 'Recomendado',
    hourlyCeiling: 'Até cerca de US$ {amount} por hora',
    localCompanion: 'App auxiliar local',
    localWebGPU: 'Local (WebGPU)',
    onDeviceFree: 'No dispositivo • grátis',
    localModelLabel: 'Local',

    invalidCostCap: 'Limite de custo inválido.',
    costCapLabel: 'Limite de custo da sessão BYOK (USD)',
    costCapPlaceholder: 'Sem limite',
    apply: 'Aplicar',
    costUsage: (p: { used: string; pending: string }) =>
      `Usado: US$ ${p.used}; em andamento ou incerto: US$ ${p.pending}.`,
    noCap: ' Nenhum limite definido.',
    capSet: (p: { cap: string }) => ` Limite: US$ ${p.cap}.`,
    costNote:
      'O OpenRouter exige um limite e uma chave de inferência com limite de gastos vitalício que inclua o uso BYOK. A verificação dessa chave é gratuita; testes de chave feitos diretamente com o provedor no localhost são cobrados. Esta aba reserva uma estimativa antes das chamadas pagas; as cobranças podem ultrapassá-la. O OpenRouter informa a cobrança da sua conta e qualquer cobrança BYOK do provedor de origem. Confira a fatura do seu provedor.',

    currentMode: 'Modo atual:',
    localOnly: 'Somente local',
    modelOnly: 'Somente {model}',
    hybridMode: 'Modo híbrido',
    heuristic: 'Heurístico',
    connectedStatus: 'Conectado • {model} • chave mantida na memória',
    localCoreOnline: 'Núcleo neural local online • {model}',

    apiKeyLabel: (p: ProviderParams) => `Chave de API ${ptDeProvider(p.provider)}`,
    placeholderUpdate: 'Digite uma nova chave para atualizar...',
    placeholderEnter: (p: ProviderParams) =>
      `Digite sua chave de API ${ptDeProvider(p.provider)}...`,
    replaceKey: (p: ProviderParams) => `Substituir chave de API ${ptDeProvider(p.provider)}`,
    enterKey: (p: ProviderParams) => `Inserir chave de API ${ptDeProvider(p.provider)}`,
    getKeyFrom: 'Obtenha sua chave de API no',
    providerConsole: (p: ProviderParams) => `Console ${ptDeProvider(p.provider)}`,
    openRouterKeyAdvice:
      'Defina um limite de sessão acima e depois use uma chave de inferência do OpenRouter com limite de gastos vitalício que inclua o uso BYOK. O MillOS verifica esse limite antes de cada solicitação paga.',
    openRouterConsent:
      'Enviar a telemetria do moinho, os pedidos em aberto e os cartões abertos do parceiro para o OpenRouter e o provedor do modelo. Minha conta paga as solicitações estratégicas. O limite do app é uma estimativa; a fatura do meu provedor é a referência oficial.',
    keyMemoryNote: (p: ProviderParams) =>
      `Sua chave fica na memória desta página e é enviada diretamente ${ptAProvider(p.provider)} com a telemetria do moinho, os pedidos em aberto e os cartões abertos do parceiro. Ao recarregar a página, a chave é apagada. O MillOS não tem cofre de chaves no servidor; scripts da página e extensões do navegador podem acessar uma chave enquanto esta página estiver aberta.`,
    keyCheckFree: 'A verificação da chave é gratuita; as solicitações estratégicas são cobradas.',
    keyTestsBillable: 'Testes de chave e solicitações estratégicas são cobrados.',

    operatingMode: 'Modo de operação da IA',
    hybrid: 'Híbrido',

    considerHybrid: 'Considerar o modo híbrido?',
    hybridExplanation: (p: { seconds: string }) =>
      ` combina decisões heurísticas rápidas (a cada 6 s) com análises estratégicas quando algo muda no moinho (no máximo uma vez a cada ${p.seconds} s).`,
    llmOnlyExplanation:
      'executa apenas a camada estratégica de LLM e pausa a camada de regras rápidas, então o moinho reage mais devagar às mudanças.',
    useHybrid: 'Usar híbrido',
    useLocalOnly: 'Usar somente local',
    useModelOnly: 'Usar somente {model}',
    cancel: 'Cancelar',

    disconnectKey: 'Desconectar chave',
    testConnection: 'Testar conexão',
    connectForSession: 'Conectar nesta sessão',
  },
});
