# MillOS pt-BR glossary

One vocabulary for every translated file. Audience: Brazilian cooperative
leaders (WCM'26). Brazilian Portuguese only, never European Portuguese.

## Register and style

- Address the reader as **você**, never _tu_. Avoid _vós_, _contacto_, _ecrã_,
  _utilizador_, _registo_ (European forms). Use _contato_, _tela_, _usuário_,
  _registro_.
- Buttons and actions: imperative, sentence case, short. _Abrir_, _Fechar_,
  _Voltar_, _Avançar_, _Mostrar_, _Confirmar_, _Cancelar_, _Pular_.
- Keep the casing pattern of the English (an UPPERCASE English label stays
  uppercase in Portuguese).
- Keep the tone: plain, concrete, calm, no hype. MillOS copy is careful about
  what is measured versus advised; keep those distinctions exact.
- Gender: use _cooperados_ for members in general, _cada cooperado_ for one.
  Do not write _cooperado(a)_ in running copy.

## Numbers, units and time

- Every number in translated copy goes through `formatFixed(value, digits)`
  (replacement for `value.toFixed(digits)`) or `formatGrouped(value, opts)`
  (replacement for `toLocaleString`). pt-BR reads "6,000 kg" as six kilograms:
  it must render "6.000 kg"; decimals use a comma ("2,5 t/h").
- Units stay as symbols: kg, t, t/h, °C, mm/s, RPM, %, km/h.
- Durations: "3h 43m" becomes "3h 43min"; "minute 30" becomes "minuto 30".
- Clock times stay 24-hour ("14:04").

## Mill and operations

| English                              | pt-BR                                                                  |
| ------------------------------------ | ---------------------------------------------------------------------- |
| mill (the site)                      | moinho                                                                 |
| roller mill                          | moinho de rolos                                                        |
| milling floor, roller floor          | setor de moagem (never "piso", "andar")                                |
| middlings (endosperm)                | semolinas                                                              |
| shorts (id `middlings`)              | farelinho                                                              |
| plansifter                           | plansifter                                                             |
| packer / packing line                | ensacadeira / linha de ensaque                                         |
| silo                                 | silo                                                                   |
| conveyor                             | transportador / esteira                                                |
| forklift                             | empilhadeira                                                           |
| truck                                | caminhão                                                               |
| receiving (dock/truck)               | recebimento (doca/caminhão de recebimento)                             |
| shipping / dispatch                  | expedição                                                              |
| dock                                 | doca                                                                   |
| departure / departed                 | saída / saiu                                                           |
| manifest                             | romaneio                                                               |
| order                                | pedido                                                                 |
| customer                             | cliente                                                                |
| due / deadline                       | prazo                                                                  |
| overdue                              | atrasado                                                               |
| batch / lot                          | lote                                                                   |
| quality control (QC)                 | controle de qualidade (CQ)                                             |
| quality hold                         | retenção de qualidade                                                  |
| release (a batch)                    | liberar / liberação                                                    |
| recipe                               | receita                                                                |
| setpoint                             | setpoint                                                               |
| throughput                           | vazão                                                                  |
| bags/h                               | sacos/h                                                                |
| bag / sack                           | saco                                                                   |
| target                               | meta                                                                   |
| buffer                               | estoque intermediário                                                  |
| bottleneck                           | gargalo                                                                |
| shift                                | turno                                                                  |
| shift review                         | revisão do turno                                                       |
| shift pace                           | ritmo do turno                                                         |
| paused / relaxed / standard          | pausado / tranquilo / padrão                                           |
| maintenance                          | manutenção                                                             |
| service (a unit) / Maintain          | fazer manutenção (never "revisar")                                     |
| test first                           | testar primeiro                                                        |
| breakdown                            | pane                                                                   |
| wear                                 | desgaste                                                               |
| work order                           | ordem de serviço                                                       |
| spare parts                          | peças de reposição                                                     |
| alarm / acknowledge                  | alarme / reconhecer                                                    |
| critical / warning                   | crítico / alerta                                                       |
| safety                               | segurança                                                              |
| emergency stop                       | parada de emergência                                                   |
| fire drill / egress                  | simulado de evacuação / rota de saída                                  |
| near miss                            | quase acidente                                                         |
| incident                             | ocorrência (never "incidente")                                         |
| SCADA, tags, historian               | SCADA, tags, histórico                                                 |
| strong white bread flour             | farinha de trigo forte para pão                                        |
| cornmeal (id `semolina`)             | fubá (D-102)                                                           |
| community flour                      | farinha comunitária                                                    |
| wheat / corn                         | trigo / milho                                                          |
| plant, facility (the site)           | moinho (never "planta"; "Modo planta", the blueprint view, stays)      |
| facility stop                        | parada do moinho                                                       |
| release, clear a stop                | encerrar a parada; liberar as empilhadeiras (never "liberar a parada") |
| fail-safe stop                       | parada de segurança                                                    |
| on the mill floor                    | no moinho ("piso" only for the floor itself)                           |
| walkway (marked on the floor)        | corredor (de pedestres) (never "passarela")                            |
| sifting / sifting floor              | peneiramento / setor de peneiramento                                   |
| rolls / flutes                       | rolos / estrias                                                        |
| dust extraction / duct               | aspiração / duto de aspiração ("extração" is the flour yield)          |
| bearing: temperature, hot / the part | mancal / rolamento                                                     |
| idle (machine or line)               | ociosa                                                                 |
| pack                                 | ensacar / ensaque                                                      |
| quality gate                         | liberação de qualidade                                                 |
| strong white flour, short form       | farinha de trigo forte                                                 |
| qualifying receipts / dispatch       | comprovantes válidos / expedição que conta para o pedido               |
| upkeep (the charge per shift)        | custo de manutenção ("manutenção" where the box is too small)          |
| recover an incident                  | resolver a ocorrência                                                  |
| contractor                           | empreiteira                                                            |
| shift debrief                        | balanço do turno                                                       |
| penalty for a late order             | multa por atraso                                                       |
| windmill                             | moinho de vento                                                        |

## Cooperative and workplace

| English                                    | pt-BR                                                           |
| ------------------------------------------ | --------------------------------------------------------------- |
| cooperative / co-op                        | cooperativa                                                     |
| member                                     | cooperado                                                       |
| member review                              | avaliação dos cooperados                                        |
| surplus                                    | sobras                                                          |
| distribute surplus                         | distribuir as sobras / rateio das sobras                        |
| Reserve Fund                               | Fundo de Reserva                                                |
| Assistance Fund                            | FATES                                                           |
| retain (in cash)                           | reter em caixa                                                  |
| allocate to the community                  | destinar à comunidade                                           |
| ballot / vote                              | votação / voto                                                  |
| meeting / assembly                         | assembleia                                                      |
| chair                                      | presidência                                                     |
| Coordinator (the role)                     | Coordenação                                                     |
| charter                                    | estatuto                                                        |
| working agreement                          | acordo de trabalho                                              |
| role / role holder                         | função / responsável pela função                                |
| handover / handoff                         | passagem de função / passagem de turno                          |
| briefing                                   | briefing                                                        |
| consent                                    | consentimento                                                   |
| pay / wages                                | remuneração                                                     |
| rest / break                               | descanso / pausa                                                |
| recovery time                              | tempo de recuperação                                            |
| objection / challenge                      | objeção / contestação                                           |
| proposal                                   | proposta                                                        |
| decision                                   | decisão                                                         |
| fairness                                   | equidade                                                        |
| take over                                  | assumir                                                         |
| the fund is short                          | o fundo não cobre (a manutenção)                                |
| on a crop year's notice                    | em observação por um ano agrícola                               |
| campaign / season                          | campanha / temporada                                            |
| learning review                            | revisão de aprendizado                                          |
| teach-back                                 | explicação de volta                                             |
| member of the federation (a mill)          | filiado                                                         |
| the valley meeting                         | a reunião do vale ("assembleia" is the members' own)            |
| relationship (with an organisation)        | relação, with feminine levels (próxima, calorosa, fria)         |
| an organisation's warning                  | aviso; "acted on its warning": fez o que avisou                 |
| standing conditions                        | condições em vigor                                              |
| closing charter / closing cash             | estatuto final / caixa final                                    |
| adviser (the AI role)                      | assessor (never "conselheiro", an elected member)               |
| mandate (of the adviser)                   | autorização (never "mandato", a term of office)                 |
| bounded (authority, agreement, work)       | delimitado                                                      |
| policy ballot, policy vote (handoff trial) | voto sobre o plano                                              |
| exercise (a run of the handoff trial)      | rodada; a Mill School exercise stays exercício                  |
| workshop (the trial's mode)                | oficina; "oficina em grupo" where it could mean the repair shop |
| compensation (pay for cover)               | pagamento da cobertura                                          |
| remedy                                     | solução                                                         |
| earned pay                                 | remuneração já ganha                                            |
| recovery delivered                         | tempo de recuperação concedido                                  |
| extra duty                                 | trabalho extra                                                  |

Buyers and institutions take the article in running text: a County School
Meals, a Riverside Bakers' Cooperative, a Valley Haulage. A rank or a brief
whose name begins with an article never follows a bare preposition.

## AI and the interface

| English                                              | pt-BR                                                          |
| ---------------------------------------------------- | -------------------------------------------------------------- |
| Bilateral Autonomy System (BAS)                      | Sistema de Autonomia Bilateral (BAS)                           |
| autonomy                                             | autonomia                                                      |
| AI partner                                           | parceiro de IA                                                 |
| agent                                                | agente                                                         |
| advice / forecast / rehearsal / observed result      | recomendação / previsão / ensaio / resultado observado         |
| Getting started                                      | Primeiros passos                                               |
| Overview / Production / Autonomy / Safety / Settings | Visão geral / Produção / Autonomia / Segurança / Configurações |
| Now playing / playlist                               | Tocando agora / lista de reprodução                            |
| replay (decision, diagnostic, workplace)             | reprodução (never "replay")                                    |
| Notifications                                        | Notificações                                                   |
| graphics quality low / medium / high / ultra         | qualidade gráfica baixa / média / alta / ultra                 |
| Reset Simulation                                     | Reiniciar simulação                                            |
| credits (money)                                      | créditos                                                       |
| first-person view                                    | visão em primeira pessoa                                       |
| seed (of a random scenario)                          | número do cenário; "cenário nº {seed}"                         |
| checkpoint (a saved point)                           | ponto salvo                                                    |
| reload (of the page)                                 | recarga da página / recarregar a página                        |
| the partner's brief                                  | orientação ao parceiro de IA; its name in quotation marks      |
| modeled (minutes, inspection)                        | simulado                                                       |
| online                                               | online                                                         |

## Never translate

SCADA tag IDs and engineering units; machine designations, as the plant
names them in `MillScene.tsx` (R.M. 101, Silo Alpha, Sifter A, Pack Line 1);
proper names of people, places, brands and customers (Riverside Bakers'
Cooperative, Community Polenta Kitchen); soundtrack song titles and lyrics;
painted in-world signage; Datalinks (the library); console, logger and developer-only error strings;
agent-protocol command names, schemas and machine-readable fields; test IDs,
CSS classes, keys and URLs.

The rule for places and people is about the game's own (Meadow, as it is
painted on the bus and the stop). Places and people of the real world have
their Portuguese names: Budapeste, Nova York, Elefantina, Assuã, Vitrúvio,
Guilherme, o Conquistador, Quéfren, Miquerinos.
