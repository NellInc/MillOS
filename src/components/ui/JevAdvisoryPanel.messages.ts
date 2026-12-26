import { defineMessages } from '../../i18n';

export const jevAdvisoryPanelMessages = defineMessages({
  en: {
    noAdvisory: 'No advisory was returned.',
    regionLabel: 'Jev advisory',
    title: 'Jev incident routing',
    titleGemini: 'Gemini Decision 2 incident routing',
    titleOpenAI: 'OpenAI Decisions incident routing',
    apiKeyLabel: 'Your OpenRouter API key',
    apiKeyLabelGemini: 'Your Gemini or OpenRouter API key',
    apiKeyLabelOpenAI: 'Your OpenAI API key',
    providerLabel: 'Decision model',
    providerGemini: 'Gemini Decision 2 (Recommended) · Gemini or OpenRouter',
    providerJev: 'Jev 1.14 · OpenRouter',
    providerOpenAI: 'GPT-6 Luna · OpenAI',
    providerAnthropic: 'Haiku 5.5 · Anthropic',
    providerLocal: '{model} · on this device',
    titleLocal: 'On-device incident routing',
    sendLocal: 'Ask the on-device model',
    titleAnthropic: 'Haiku incident routing',
    apiKeyLabelAnthropic: 'Your Anthropic API key',
    consentGemini:
      'Allow the text above to be sent to Google Gemini Decisions (AIza... key) or OpenRouter (sk-or-... key) when I select Send to Gemini Decision 2. Requests use my API balance.',
    sendGemini: 'Send to Gemini Decision 2',
    consentAnthropic:
      'Allow the text above to be sent to Anthropic when I select Send to Haiku. Requests use my Anthropic balance.',
    sendAnthropic: 'Send to Haiku',
    consentOpenAI:
      'Allow the text above to be sent to OpenAI when I select Send to OpenAI. Requests use my OpenAI balance.',
    sendOpenAI: 'Send to OpenAI',
    apiKeyHelp:
      'Kept in memory only while this Advisory view is open. Never saved to browser storage.',
    forgetKey: 'Forget key',
    incidentLabel: 'Incident text',
    characterCount: '{count}/{max} characters',
    reviewLatestAlert: 'Review latest alert',
    consent:
      'Allow the text above to be sent to OpenRouter and TypeSafe when I select Send to Jev. Requests use my OpenRouter balance.',
    requesting: 'Requesting advice...',
    send: 'Send to Jev',
    cancelRequest: 'Cancel request',
    sendNote:
      'Only this text is sent. No automatic requests or retries. A cancelled request may still be billed.',
    resultHeading: 'Suggested queue for the submitted text',
    resultCaveat:
      'Review the underlying evidence. This suggestion cannot clear an incident or establish that the mill is safe.',
    resultExpiry: 'Expires after one minute or when the text changes.',
  },
  'pt-BR': {
    noAdvisory: 'Nenhuma recomendação foi retornada.',
    regionLabel: 'Recomendação do Jev',
    title: 'Encaminhamento de ocorrências pelo Jev',
    titleGemini: 'Encaminhamento de ocorrências pelo Gemini Decision 2',
    titleOpenAI: 'Encaminhamento de ocorrências pelo OpenAI Decisions',
    apiKeyLabel: 'Sua chave de API do OpenRouter',
    apiKeyLabelGemini: 'Sua chave de API do Gemini ou OpenRouter',
    apiKeyLabelOpenAI: 'Sua chave de API da OpenAI',
    providerLabel: 'Modelo de decisão',
    providerGemini: 'Gemini Decision 2 (Recomendado) · Gemini ou OpenRouter',
    providerJev: 'Jev 1.14 · OpenRouter',
    providerOpenAI: 'GPT-6 Luna · OpenAI',
    providerAnthropic: 'Haiku 5.5 · Anthropic',
    providerLocal: '{model} · neste dispositivo',
    titleLocal: 'Encaminhamento de ocorrências pelo modelo local',
    sendLocal: 'Perguntar ao modelo no dispositivo',
    titleAnthropic: 'Encaminhamento de ocorrências pelo Haiku',
    apiKeyLabelAnthropic: 'Sua chave de API da Anthropic',
    consentGemini:
      'Permito que o texto acima seja enviado ao Google Gemini Decisions (chave AIza...) ou ao OpenRouter (chave sk-or-...) quando eu selecionar Enviar ao Gemini Decision 2. As requisições usam o meu saldo de API.',
    sendGemini: 'Enviar ao Gemini Decision 2',
    consentAnthropic:
      'Permito que o texto acima seja enviado à Anthropic quando eu selecionar Enviar ao Haiku. As requisições usam o meu saldo na Anthropic.',
    sendAnthropic: 'Enviar ao Haiku',
    consentOpenAI:
      'Permito que o texto acima seja enviado à OpenAI quando eu selecionar Enviar à OpenAI. As requisições usam o meu saldo na OpenAI.',
    sendOpenAI: 'Enviar à OpenAI',
    apiKeyHelp:
      'Mantida apenas na memória enquanto a aba Recomendações estiver aberta. Nunca é salva no armazenamento do navegador.',
    forgetKey: 'Esquecer chave',
    incidentLabel: 'Texto da ocorrência',
    characterCount: '{count}/{max} caracteres',
    reviewLatestAlert: 'Revisar o alerta mais recente',
    consent:
      'Permito que o texto acima seja enviado ao OpenRouter e ao TypeSafe quando eu selecionar Enviar ao Jev. As requisições usam o meu saldo no OpenRouter.',
    requesting: 'Solicitando recomendação...',
    send: 'Enviar ao Jev',
    cancelRequest: 'Cancelar requisição',
    sendNote:
      'Somente este texto é enviado. Sem requisições ou novas tentativas automáticas. Uma requisição cancelada ainda pode ser cobrada.',
    resultHeading: 'Fila sugerida para o texto enviado',
    resultCaveat:
      'Revise as evidências de base. Esta sugestão não pode encerrar uma ocorrência nem confirmar que o moinho está seguro.',
    resultExpiry: 'Expira após um minuto ou quando o texto mudar.',
  },
});
