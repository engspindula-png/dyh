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

  // 1. Alertas gravados na ficha
  const alerta = alertas.find(
    (a) =>
      a.tipo === 'obsoleto' &&
      (a.servico.toLowerCase() === sId || a.servico.toLowerCase() === sNome)
  );
  if (alerta) {
    return { obsoleto: true, mensagem: alerta.mensagem };
  }

  // 2. Sinais de dependência marcados com (obsoleto)
  const sinalObsoleto = servico.sinais.find(
    (s) => s.tipo === 'dependencia' && s.valor.toLowerCase().includes('obsoleto')
  );
  if (sinalObsoleto) {
    return { obsoleto: true, mensagem: `Usa pacote descontinuado: ${sinalObsoleto.valor}` };
  }

  // 3. Cruzamento direto com dependenciasObsoletas do catálogo
  const entradaCat = encontrarEntradaCatalogo(servico, catalogo);
  if (entradaCat?.sinais?.dependenciasObsoletas) {
    for (const itemObs of entradaCat.sinais.dependenciasObsoletas) {
      const nomeObs = typeof itemObs === 'string' ? itemObs : itemObs.nome;
      const dataObs = typeof itemObs === 'object' ? itemObs.data : undefined;
      const motivoObs = typeof itemObs === 'object' ? itemObs.motivo : undefined;

      const sinal = servico.sinais.find((s) => {
        if (s.tipo !== 'dependencia') return false;
        const dep = s.valor.split('@')[0].trim();
        return (
          dep === nomeObs ||
          (nomeObs.endsWith('*') && dep.startsWith(nomeObs.slice(0, -1)))
        );
      });

      if (sinal) {
        return {
          obsoleto: true,
          mensagem: `Pacote obsoleto '${nomeObs}'${dataObs ? ` (descontinuado em ${dataObs})` : ''}${motivoObs ? `: ${motivoObs}` : ''}`,
          dataDescontinuacao: dataObs,
        };
      }
    }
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
