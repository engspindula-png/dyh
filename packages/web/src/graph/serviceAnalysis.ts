import type {
  AlertaFicha,
  EntradaCatalogoInfo,
  ServicoFicha,
  VariavelFicha,
} from '../types.js';

export interface StatusObsolescencia {
  obsoleto: boolean;
  mensagem?: string;
  dataDescontinuacao?: string;
  pacoteAntigo?: string;
  pacoteRecomendado?: string;
  promptCorrecaoIa?: string;
}

const PACOTE_RECOMENDADO_POR_OBSOLETO: Record<string, Record<string, string>> = {
  'aws-sdk': {
    'amazon-ses': '@aws-sdk/client-ses',
    'amazon-s3': '@aws-sdk/client-s3',
    default: '@aws-sdk/client-ses',
  },
  '@google/generative-ai': {
    default: '@google/genai',
  },
  'mailgun-js': {
    default: 'mailgun.js',
  },
  'firebase-admin-v8': {
    default: 'firebase-admin',
  },
};

function resolverPacoteRecomendado(
  pacoteAntigo: string | undefined,
  servico: ServicoFicha,
  entradaCat?: EntradaCatalogoInfo
): string {
  const sId = (servico.id || '').toLowerCase();
  const antigoLimpo = (pacoteAntigo || '').toLowerCase().trim();

  if (antigoLimpo && PACOTE_RECOMENDADO_POR_OBSOLETO[antigoLimpo]) {
    const mapa = PACOTE_RECOMENDADO_POR_OBSOLETO[antigoLimpo];
    if (mapa[sId]) return mapa[sId];
    if (mapa.default) return mapa.default;
  }

  const depCatalogo = entradaCat?.sinais?.dependencias?.find((d) => !d.endsWith('*'));
  if (depCatalogo) {
    return depCatalogo;
  }

  return `SDK oficial atual de ${servico.nome}`;
}

function montarPromptCorrecaoIa(
  pacoteAntigo: string | undefined,
  pacoteRecomendado: string,
  servicoNome: string
): string {
  if (pacoteAntigo) {
    return `Neste projeto, substitua o pacote obsoleto \`${pacoteAntigo}\` pelo pacote oficial atual \`${pacoteRecomendado}\`, atualizando os imports e chamadas afetadas sem alterar a lógica de negócio.`;
  }
  return `Neste projeto, atualize a integração obsoleta com ${servicoNome} para utilizar o pacote oficial atual \`${pacoteRecomendado}\`, ajustando imports e chamadas afetadas sem alterar a lógica de negócio.`;
}

/**
 * Converte o nível e status técnico do teste de conexão para linguagem humana.
 */
export function obterRotuloTesteHumano(nivel: number, resultado: string): string {
  const res = resultado.toLowerCase();
  if (res === 'ok') {
    if (nivel === 1) return 'Configuração encontrada';
    if (nivel === 2) return 'Serviço online';
    if (nivel === 3) return 'Chave validada';
    return 'Tudo certo';
  }
  if (res === 'chave_invalida') return 'Chave inválida';
  if (res === 'sem_permissao') return 'Chave sem permissão';
  if (res === 'limite') return 'Limite de uso atingido';
  if (res === 'sem_alcance') return 'Serviço offline ou inacessível';
  if (res === 'nao_testado') return 'Ainda não verificado';
  if (nivel === 1) return 'Configuração ausente';
  return 'Falha na verificação';
}

export function obterNomeNivelHumano(nivel: number): string {
  if (nivel === 1) return 'Configuração';
  if (nivel === 2) return 'Disponibilidade';
  if (nivel === 3) return 'Autenticação';
  return 'Verificação';
}

const DESCRICOES_CONEXAO: Record<string, string> = {
  supabase: 'Conecta ao banco de dados relacional e backend como serviço em nuvem.',
  turso: 'Conecta ao banco de dados SQLite distribuído na borda via LibSQL.',
  anthropic: 'Conecta à API de modelos de inteligência artificial Claude.',
  openai: 'Conecta aos modelos de linguagem GPT e embeddings em nuvem.',
  gemini: 'Conecta aos modelos multimodais de inteligência artificial do Google.',
  openrouter: 'Conecta ao roteador unificado de modelos de IA com tarifação flexível.',
  'vercel-ai-sdk': 'Integra o framework unificado para streaming e modelos de IA da Vercel.',
  huggingface: 'Conecta ao hub de modelos abertos e inferência da Hugging Face.',
  together: 'Conecta à nuvem de inferência rápida para modelos abertos.',
  resend: 'Envia e-mails transacionais modernos a partir da aplicação web.',
  sendgrid: 'Conecta à plataforma de entrega e envio massivo de e-mails.',
  postmark: 'Envia e-mails transacionais rápidos com alta taxa de entrega.',
  mailgun: 'Conecta à API de envio, recebimento e rastreamento de e-mails.',
  'amazon-ses': 'Envia e-mails transacionais e marketing pela infraestrutura da AWS.',
  'smtp-generico': 'Envia mensagens através de servidor de e-mail SMTP padrão.',
  neon: 'Conecta ao banco de dados PostgreSQL serverless com escalonamento automático.',
  'cloudflare-d1': 'Conecta ao banco de dados SQL serverless integrado no Cloudflare Workers.',
  mongodb: 'Conecta ao banco de dados NoSQL de documentos em nuvem.',
  upstash: 'Conecta à camada de cache Redis e filas serverless de baixa latência.',
  convex: 'Conecta ao backend reativo em tempo real para sincronização de dados.',
  firebase: 'Conecta ao backend gerenciado pelo Google com autenticação e banco em nuvem.',
  appwrite: 'Conecta ao backend de código aberto com autenticação e banco.',
  pocketbase: 'Conecta ao backend integrado em arquivo único com SQLite em tempo real.',
  stripe: 'Processa pagamentos, assinaturas e cobranças via API financeira.',
  mercadopago: 'Processa pagamentos, checkout e cobranças via Mercado Pago.',
  paypal: 'Processa pagamentos digitais e checkout internacional via PayPal.',
  auth0: 'Gerencia autenticação, identidade e controle de acesso de usuários.',
  clerk: 'Gerencia autenticação, sessões e gestão de usuários da aplicação.',
  vercel: 'Hospeda e publica a aplicação web e funções serverless na borda.',
  netlify: 'Hospeda sites estáticos, formulários e funções serverless em nuvem.',
  'cloudflare-pages': 'Hospeda a aplicação na rede global de borda da Cloudflare.',
  'amazon-s3': 'Armazena e serve arquivos e objetos estáticos na nuvem da AWS.',
  'cloudflare-r2': 'Armazena objetos e arquivos estáticos sem tarifa de saída na Cloudflare.',
};

/**
 * Localiza a entrada correspondente de um serviço no catálogo carregado.
 */
export function encontrarEntradaCatalogo(
  servico: ServicoFicha,
  catalogo: EntradaCatalogoInfo[] = []
): EntradaCatalogoInfo | undefined {
  const sId = (servico.id || '').toLowerCase();
  const sNome = servico.nome.toLowerCase();

  return catalogo.find(
    (c) =>
      (sId && c.id.toLowerCase() === sId) ||
      c.nome.toLowerCase() === sNome
  );
}

/**
 * Retorna uma descrição em uma frase curta sem código (SPEC.md Seção 9, Camada 4).
 */
export function obterDescricaoConexao(servico: ServicoFicha): string {
  const sId = (servico.id || '').toLowerCase();
  const cat = (servico.categoria || '').toLowerCase();
  const sub = (servico.subcategoria || '').toLowerCase();

  if (DESCRICOES_CONEXAO[sId]) {
    return DESCRICOES_CONEXAO[sId];
  }

  if (cat.includes('banco') || sub.includes('sql') || sub.includes('nosql')) {
    return `Conecta ao banco de dados em nuvem (${servico.nome}).`;
  }
  if (cat.includes('ia') || sub.includes('llm')) {
    return `Conecta aos serviços de inteligência artificial da ${servico.nome}.`;
  }
  if (cat.includes('email')) {
    return `Envia mensagens através do serviço de e-mail ${servico.nome}.`;
  }
  if (cat.includes('backend') || sub.includes('baas')) {
    return `Conecta aos serviços de infraestrutura de backend da ${servico.nome}.`;
  }
  if (cat.includes('pagamento')) {
    return `Processa pagamentos e cobranças através de ${servico.nome}.`;
  }
  if (cat.includes('autentic')) {
    return `Gerencia autenticação e sessão de usuários com ${servico.nome}.`;
  }
  if (cat.includes('armazen')) {
    return `Armazena arquivos e objetos em nuvem com ${servico.nome}.`;
  }
  if (cat.includes('hosped')) {
    return `Hospeda e distribui a aplicação na plataforma ${servico.nome}.`;
  }

  return `Conecta a aplicação ao serviço externo ${servico.nome}.`;
}

/**
 * Verifica se um serviço possui dependências obsoletas catalogadas ou alertas de obsolescência.
 */
export function verificarServicoObsoleto(
  servico: ServicoFicha,
  alertas: AlertaFicha[] = [],
  catalogo: EntradaCatalogoInfo[] = []
): StatusObsolescencia {
  const sId = (servico.id || '').toLowerCase();
  const sNome = servico.nome.toLowerCase();
  const entradaCat = encontrarEntradaCatalogo(servico, catalogo);

  const extrairNomePacoteDoSinal = (valor: string): string => {
    const semTag = valor.replace(/\s*\(obsoleto\)\s*/i, '').trim();
    const matchScoped = semTag.match(/^(@[^/]+\/[^@\s]+)/);
    if (matchScoped) return matchScoped[1];
    return semTag.split('@')[0].trim();
  };

  // 1. Cruzamento direto com dependenciasObsoletas do catálogo (prioritário por trazer data e nome exato)
  if (entradaCat?.sinais?.dependenciasObsoletas) {
    for (const itemObs of entradaCat.sinais.dependenciasObsoletas) {
      const nomeObs = typeof itemObs === 'string' ? itemObs : itemObs.nome;
      const dataObs = typeof itemObs === 'object' ? itemObs.data : undefined;
      const motivoObs = typeof itemObs === 'object' ? itemObs.motivo : undefined;

      const sinal = servico.sinais.find((s) => {
        if (s.tipo !== 'dependencia') return false;
        const dep = extrairNomePacoteDoSinal(s.valor);
        return (
          dep === nomeObs ||
          (nomeObs.endsWith('*') && dep.startsWith(nomeObs.slice(0, -1)))
        );
      });

      if (sinal) {
        const pacoteAntigo = extrairNomePacoteDoSinal(sinal.valor) || nomeObs;
        const pacoteRecomendado = resolverPacoteRecomendado(pacoteAntigo, servico, entradaCat);
        return {
          obsoleto: true,
          mensagem: `Pacote obsoleto '${pacoteAntigo}'${dataObs ? ` (descontinuado em ${dataObs})` : ''}${motivoObs ? `: ${motivoObs}` : ''}`,
          dataDescontinuacao: dataObs,
          pacoteAntigo,
          pacoteRecomendado,
          promptCorrecaoIa: montarPromptCorrecaoIa(pacoteAntigo, pacoteRecomendado, servico.nome),
        };
      }
    }
  }

  // 2. Sinais de dependência marcados com (obsoleto)
  const sinalObsoleto = servico.sinais.find(
    (s) => s.tipo === 'dependencia' && s.valor.toLowerCase().includes('obsoleto')
  );
  if (sinalObsoleto) {
    const pacoteAntigo = extrairNomePacoteDoSinal(sinalObsoleto.valor);
    const pacoteRecomendado = resolverPacoteRecomendado(pacoteAntigo, servico, entradaCat);
    return {
      obsoleto: true,
      mensagem: `Usa pacote descontinuado: ${sinalObsoleto.valor}`,
      pacoteAntigo,
      pacoteRecomendado,
      promptCorrecaoIa: montarPromptCorrecaoIa(pacoteAntigo, pacoteRecomendado, servico.nome),
    };
  }

  // 3. Alertas gravados na ficha
  const alerta = alertas.find(
    (a) =>
      a.tipo === 'obsoleto' &&
      (a.servico.toLowerCase() === sId || a.servico.toLowerCase() === sNome)
  );
  if (alerta) {
    const matchPkg = alerta.mensagem.match(/['`]([^'`]+)['`]/);
    const pacoteAntigo = matchPkg ? matchPkg[1] : undefined;
    const pacoteRecomendado = resolverPacoteRecomendado(pacoteAntigo, servico, entradaCat);
    return {
      obsoleto: true,
      mensagem: alerta.mensagem,
      pacoteAntigo,
      pacoteRecomendado,
      promptCorrecaoIa: montarPromptCorrecaoIa(pacoteAntigo, pacoteRecomendado, servico.nome),
    };
  }

  return { obsoleto: false };
}

/**
 * Filtra as variáveis de ambiente associadas a um serviço de forma dinâmica,
 * combinando idServico da ficha, sinais de variável do próprio serviço e padrões
 * declarados no catálogo (nomes exatos ou prefixos terminados em '_').
 */
export function filtrarVariaveisDoServico(
  servico: ServicoFicha,
  variaveis: VariavelFicha[] = [],
  catalogo: EntradaCatalogoInfo[] = []
): VariavelFicha[] {
  const sId = (servico.id || '').toLowerCase();
  const entradaCat = encontrarEntradaCatalogo(servico, catalogo);
  const padroesCatalogo = entradaCat?.sinais?.variaveis || [];

  // Nomes de variáveis já ligadas diretamente nos sinais do serviço
  const varsNosSinais = new Set(
    servico.sinais
      .filter((s) => s.tipo === 'variavel')
      .map((s) => s.valor.toUpperCase())
  );

  return variaveis.filter((v) => {
    // 1. Associação explícita gerada pelo matcher
    if (v.idServico && sId && v.idServico.toLowerCase() === sId) {
      return true;
    }

    const nomeVarUpper = v.nome.toUpperCase();

    // 2. Variável presente diretamente nos sinais do serviço
    if (varsNosSinais.has(nomeVarUpper)) {
      return true;
    }

    // 3. Padrões dinâmicos definidos no catálogo do serviço
    if (padroesCatalogo.length > 0) {
      const bateCatalogo = padroesCatalogo.some((padrao) => {
        const pUpper = padrao.toUpperCase();
        if (pUpper.endsWith('_')) {
          return nomeVarUpper.startsWith(pUpper) || nomeVarUpper.includes(`_${pUpper}`);
        }
        return nomeVarUpper === pUpper;
      });
      if (bateCatalogo) {
        return true;
      }
    }

    return false;
  });
}
