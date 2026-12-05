import dns from 'node:dns/promises';
import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { carregarCatalogo, type EntradaCatalogo } from './matcher.js';
import { resolverDiretorioCatalogo } from './catalogPath.js';
import { resolverArquivoSeguro } from './pathSecurity.js';

export type NivelTeste = 1 | 2 | 3;
export type ResultadoTesteStatus =
  | 'ok'
  | 'chave_invalida'
  | 'sem_permissao'
  | 'limite'
  | 'sem_alcance'
  | 'nao_testado'
  | 'erro';

export interface ItemTesteResultado {
  servicoId: string;
  servicoNome: string;
  nivel: NivelTeste;
  resultado: ResultadoTesteStatus;
  data: string;
  detalhe: string;
}

export interface SolicitacaoTesteItem {
  servicoId: string;
  nivel?: NivelTeste;
  // Chave opcional mantida ESTRITAMENTE em memória
  valorChave?: string;
  variavelPreenchida?: boolean;
}

const MAX_REDIRECIONAMENTOS = 3;

function ehStatusRedirecionamento(status: number): boolean {
  return status === 301 || status === 302 || status === 303 || status === 307 || status === 308;
}

/**
 * Valida se um domínio de destino é permitido pelo catálogo e exige estritamente HTTPS (Seção 7.2).
 */
export function validarDominioPermitido(urlAlvo: string, dominiosPermitidos: string[]): boolean {
  try {
    const parsed = new URL(urlAlvo);
    if (parsed.protocol !== 'https:') {
      return false;
    }
    const hostAlvo = parsed.hostname.toLowerCase();

    return dominiosPermitidos.some((d) => {
      const dLimpo = d.toLowerCase();
      if (dLimpo.startsWith('*.')) {
        const sufixo = dLimpo.slice(2);
        return hostAlvo === sufixo || hostAlvo.endsWith(`.${sufixo}`);
      }
      return hostAlvo === dLimpo || hostAlvo.endsWith(`.${dLimpo}`);
    });
  } catch {
    return false;
  }
}

/**
 * Verifica se um endereço IP (IPv4 ou IPv6) é público e seguro (bloqueia loopback,
 * redes privadas RFC1918, link-local / cloud metadata 169.254.x.x, CGNAT e multicast).
 */
export function ehIpPublicoSeguro(ip: string): boolean {
  const limpo = ip.trim().toLowerCase();
  const versao = net.isIP(limpo);

  if (versao === 4) {
    const partes = limpo.split('.').map(Number);
    if (partes.length !== 4 || partes.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
      return false;
    }
    const [a, b] = partes;
    if (a === 0) return false; // 0.0.0.0/8
    if (a === 10) return false; // 10.0.0.0/8
    if (a === 100 && b >= 64 && b <= 127) return false; // 100.64.0.0/10 (CGNAT)
    if (a === 127) return false; // 127.0.0.0/8 (loopback)
    if (a === 169 && b === 254) return false; // 169.254.0.0/16 (link-local / metadata)
    if (a === 172 && b >= 16 && b <= 31) return false; // 172.16.0.0/12
    if (a === 192 && b === 168) return false; // 192.168.0.0/16
    if (a === 198 && (b === 18 || b === 19)) return false; // 198.18.0.0/15 (benchmark)
    if (a >= 224) return false; // Multicast / reservado
    return true;
  }

  if (versao === 6) {
    if (limpo === '::' || limpo === '::1') return false;
    // IPv4 mapeado em IPv6 (ex: ::ffff:127.0.0.1)
    if (limpo.startsWith('::ffff:')) {
      const ipv4Mapeado = limpo.slice('::ffff:'.length);
      if (net.isIP(ipv4Mapeado) === 4) {
        return ehIpPublicoSeguro(ipv4Mapeado);
      }
      return false;
    }
    // Unique local (fc00::/7 -> fc.. ou fd..), link-local (fe80::/10), multicast (ff00::/8)
    const primeiroGrupo = limpo.split(':')[0] || '';
    if (
      primeiroGrupo.startsWith('fc') ||
      primeiroGrupo.startsWith('fd') ||
      primeiroGrupo.startsWith('fe8') ||
      primeiroGrupo.startsWith('fe9') ||
      primeiroGrupo.startsWith('fea') ||
      primeiroGrupo.startsWith('feb') ||
      primeiroGrupo.startsWith('ff')
    ) {
      return false;
    }
    return true;
  }

  return false;
}

/**
 * Valida protocolo HTTPS, lista de domínios permitidos e resolve DNS para bloquear SSRF em IPs privados.
 */
async function validarDestinoRedeSeguro(
  urlAlvo: string,
  dominiosPermitidos: string[]
): Promise<{ ok: boolean; motivo?: string }> {
  if (!validarDominioPermitido(urlAlvo, dominiosPermitidos)) {
    return { ok: false, motivo: 'Domínio ou protocolo não permitido no catálogo' };
  }

  try {
    const parsed = new URL(urlAlvo);
    if (net.isIP(parsed.hostname)) {
      return ehIpPublicoSeguro(parsed.hostname)
        ? { ok: true }
        : { ok: false, motivo: 'Endereço IP interno ou privado bloqueado' };
    }

    const enderecos = await dns.lookup(parsed.hostname, { all: true });
    if (!enderecos || enderecos.length === 0) {
      return { ok: false, motivo: 'Falha ao resolver DNS do destino' };
    }

    for (const entry of enderecos) {
      if (!ehIpPublicoSeguro(entry.address)) {
        return { ok: false, motivo: 'Destino resolve para endereço IP interno ou privado (bloqueado)' };
      }
    }

    return { ok: true };
  } catch {
    return { ok: false, motivo: 'Falha de rede ou DNS' };
  }
}

/**
 * Executa o Teste de Nível 1 (Existência):
 * Checa se a variável exigida está preenchida (sem enviar nada a ninguém, Seção 7.1).
 */
export function executarTesteNivel1(
  servico: EntradaCatalogo,
  solicitacao: SolicitacaoTesteItem
): ItemTesteResultado {
  const agora = new Date().toISOString();
  const preenchida = Boolean(
    solicitacao.variavelPreenchida || (solicitacao.valorChave && solicitacao.valorChave.trim().length > 0)
  );

  if (preenchida) {
    return {
      servicoId: servico.id,
      servicoNome: servico.nome,
      nivel: 1,
      resultado: 'ok',
      data: agora,
      detalhe: 'Variável de ambiente preenchida em memória',
    };
  }

  return {
    servicoId: servico.id,
    servicoNome: servico.nome,
    nivel: 1,
    resultado: 'erro',
    data: agora,
    detalhe: 'Nenhuma variável configurada para este serviço',
  };
}

/**
 * Executa o Teste de Nível 2 (Alcance):
 * Requisição simples (somente leitura, GET/HEAD) no domínio do serviço com timeout de 10s (Seção 7.1 e 7.2).
 */
export async function executarTesteNivel2(
  servico: EntradaCatalogo
): Promise<ItemTesteResultado> {
  const agora = new Date().toISOString();

  // Determina URL e domínios permitidos a partir do catálogo
  let urlAlvo = servico.site;
  if (!urlAlvo.startsWith('http://') && !urlAlvo.startsWith('https://')) {
    urlAlvo = `https://${urlAlvo}`;
  }

  // Domínios declarados no catálogo
  const dominiosPermitidos: string[] = [];
  try {
    const urlObj = new URL(urlAlvo);
    dominiosPermitidos.push(urlObj.hostname);
  } catch {
    // URL inválida no catálogo
  }

  if (servico.sinais.hosts) {
    dominiosPermitidos.push(...servico.sinais.hosts);
  }

  // Segurança (Seção 7.2): Só domínios HTTPS declarados no catálogo + bloqueio de IPs privados (SSRF)
  const validacaoInicial = await validarDestinoRedeSeguro(urlAlvo, dominiosPermitidos);
  if (!validacaoInicial.ok) {
    return {
      servicoId: servico.id,
      servicoNome: servico.nome,
      nivel: 2,
      resultado: validacaoInicial.motivo === 'Falha de rede ou DNS' ? 'sem_alcance' : 'erro',
      data: agora,
      detalhe: validacaoInicial.motivo || 'Domínio não declarado ou não permitido no catálogo',
    };
  }

  try {
    // Timeout estrito de 10 segundos (Seção 7.2), sem repetição automática
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000);

    try {
      let urlAtual = urlAlvo;
      let response: Response | null = null;

      for (let salto = 0; salto <= MAX_REDIRECIONAMENTOS; salto++) {
        response = await fetch(urlAtual, {
          method: 'GET',
          headers: {
            'User-Agent': 'StackAtlas/0.1.0 (Architecture Mapping)',
          },
          signal: controller.signal,
          redirect: 'manual',
        });

        if (!ehStatusRedirecionamento(response.status)) {
          break;
        }

        const location = response.headers.get('location');
        if (!location) {
          break;
        }

        let proximaUrl: string;
        try {
          proximaUrl = new URL(location, urlAtual).toString();
        } catch {
          return {
            servicoId: servico.id,
            servicoNome: servico.nome,
            nivel: 2,
            resultado: 'erro',
            data: agora,
            detalhe: 'Redirecionamento bloqueado: cabeçalho Location inválido',
          };
        }

        // Segurança (Seção 7.2): Recusar redirecionamento para outro domínio ou IP privado
        const validacaoSalto = await validarDestinoRedeSeguro(proximaUrl, dominiosPermitidos);
        if (!validacaoSalto.ok) {
          return {
            servicoId: servico.id,
            servicoNome: servico.nome,
            nivel: 2,
            resultado: 'erro',
            data: agora,
            detalhe: 'Redirecionamento bloqueado para destino não permitido no catálogo',
          };
        }

        if (salto === MAX_REDIRECIONAMENTOS) {
          return {
            servicoId: servico.id,
            servicoNome: servico.nome,
            nivel: 2,
            resultado: 'erro',
            data: agora,
            detalhe: 'Limite de redirecionamentos excedido',
          };
        }

        urlAtual = proximaUrl;
      }

      // Se o serviço respondeu (alcance DNS e conexão HTTP bem-sucedidos)
      return {
        servicoId: servico.id,
        servicoNome: servico.nome,
        nivel: 2,
        resultado: 'ok',
        data: agora,
        detalhe: `Domínio alcançável (status ${response?.status ?? 200})`,
      };
    } finally {
      clearTimeout(timeoutId);
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    const detalheCurto = msg.includes('abort') ? 'Tempo limite de 10s excedido' : 'Falha de rede ou DNS';

    return {
      servicoId: servico.id,
      servicoNome: servico.nome,
      nivel: 2,
      resultado: 'sem_alcance',
      data: agora,
      detalhe: detalheCurto,
    };
  }
}

/**
 * Motor de testes unificado para Níveis 1 e 2.
 */
export async function testarServico(
  solicitacao: SolicitacaoTesteItem,
  catalogoDir?: string
): Promise<ItemTesteResultado> {
  const dir = catalogoDir || resolverDiretorioCatalogo();
  const catalogo = await carregarCatalogo(dir);
  const entrada = catalogo.find(
    (c) => c.id.toLowerCase() === solicitacao.servicoId.toLowerCase()
  );

  if (!entrada) {
    return {
      servicoId: solicitacao.servicoId,
      servicoNome: solicitacao.servicoId,
      nivel: solicitacao.nivel || 1,
      resultado: 'erro',
      data: new Date().toISOString(),
      detalhe: 'Serviço não catalogado',
    };
  }

  const nivel = solicitacao.nivel || 2;

  if (nivel === 1) {
    return executarTesteNivel1(entrada, solicitacao);
  }

  if (nivel === 2) {
    return await executarTesteNivel2(entrada);
  }

  if (nivel === 3) {
    return await executarTesteNivel3(entrada, solicitacao);
  }

  return {
    servicoId: entrada.id,
    servicoNome: entrada.nome,
    nivel,
    resultado: 'nao_testado',
    data: new Date().toISOString(),
    detalhe: 'Nível de teste não suportado',
  };
}

/**
 * Executa o Teste de Nível 3 (Autenticação leve, somente leitura - Seções 7.2 e 7.3).
 * Implementado especificamente para Anthropic: GET https://api.anthropic.com/v1/models
 */
export async function executarTesteNivel3(
  servico: EntradaCatalogo,
  solicitacao: SolicitacaoTesteItem
): Promise<ItemTesteResultado> {
  const agora = new Date().toISOString();

  // Se não foi fornecida nenhuma chave em memória
  if (!solicitacao.valorChave || solicitacao.valorChave.trim().length === 0) {
    return {
      servicoId: servico.id,
      servicoNome: servico.nome,
      nivel: 3,
      resultado: 'chave_invalida',
      data: agora,
      detalhe: 'Nenhuma chave fornecida em memória para autenticação',
    };
  }

  // Anthropic ✓: GET https://api.anthropic.com/v1/models
  if (servico.id.toLowerCase() === 'anthropic') {
    const urlAlvo = 'https://api.anthropic.com/v1/models';
    const dominiosPermitidos = ['api.anthropic.com'];

    // Segurança (Seção 7.2): Validar domínio HTTPS e IPs públicos (anti-SSRF)
    const validacaoEndpoint = await validarDestinoRedeSeguro(urlAlvo, dominiosPermitidos);
    if (!validacaoEndpoint.ok) {
      return {
        servicoId: servico.id,
        servicoNome: servico.nome,
        nivel: 3,
        resultado: validacaoEndpoint.motivo === 'Falha de rede ou DNS' ? 'sem_alcance' : 'erro',
        data: agora,
        detalhe: validacaoEndpoint.motivo || 'Domínio do endpoint não autorizado pelo catálogo',
      };
    }

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000);

      // Chave em memória apenas nos headers, NUNCA exposta em log ou URL
      const response = await fetch(urlAlvo, {
        method: 'GET',
        headers: {
          'x-api-key': solicitacao.valorChave.trim(),
          'anthropic-version': '2023-06-01',
          'User-Agent': 'StackAtlas/0.1.0',
        },
        signal: controller.signal,
        redirect: 'manual',
      });

      clearTimeout(timeoutId);

      if (ehStatusRedirecionamento(response.status)) {
        const location = response.headers.get('location');
        const destinoValido = location
          ? (() => {
              try {
                return validarDominioPermitido(new URL(location, urlAlvo).toString(), dominiosPermitidos);
              } catch {
                return false;
              }
            })()
          : false;

        return {
          servicoId: servico.id,
          servicoNome: servico.nome,
          nivel: 3,
          resultado: 'erro',
          data: agora,
          detalhe: destinoValido
            ? `Redirecionamento inesperado da API (status ${response.status})`
            : 'Redirecionamento bloqueado para domínio não autorizado pelo catálogo',
        };
      }

      // Mapeamento estrito da Seção 7.2:
      // 200 é ok; 401 é chave inválida; 403 é sem permissão; 429 é limite; falha de rede/DNS é sem alcance
      if (response.status === 200) {
        return {
          servicoId: servico.id,
          servicoNome: servico.nome,
          nivel: 3,
          resultado: 'ok',
          data: agora,
          detalhe: 'Autenticação bem-sucedida (status 200)',
        };
      }

      if (response.status === 401) {
        return {
          servicoId: servico.id,
          servicoNome: servico.nome,
          nivel: 3,
          resultado: 'chave_invalida',
          data: agora,
          detalhe: 'Chave de autenticação inválida (status 401)',
        };
      }

      if (response.status === 403) {
        return {
          servicoId: servico.id,
          servicoNome: servico.nome,
          nivel: 3,
          resultado: 'sem_permissao',
          data: agora,
          detalhe: 'Sem permissão de acesso à API (status 403)',
        };
      }

      if (response.status === 429) {
        return {
          servicoId: servico.id,
          servicoNome: servico.nome,
          nivel: 3,
          resultado: 'limite',
          data: agora,
          detalhe: 'Limite de taxa de requisições excedido (status 429)',
        };
      }

      return {
        servicoId: servico.id,
        servicoNome: servico.nome,
        nivel: 3,
        resultado: 'erro',
        data: agora,
        detalhe: `Resposta inesperada da API (status ${response.status})`,
      };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      const detalheCurto = msg.includes('abort') ? 'Tempo limite de 10s excedido' : 'Falha de conexão com a API';

      return {
        servicoId: servico.id,
        servicoNome: servico.nome,
        nivel: 3,
        resultado: 'sem_alcance',
        data: agora,
        detalhe: detalheCurto,
      };
    }
  }

  // Para outros serviços na v1 sem nível 3 liberado
  return {
    servicoId: servico.id,
    servicoNome: servico.nome,
    nivel: 3,
    resultado: 'nao_testado',
    data: agora,
    detalhe: 'Endpoint de nível 3 não implementado para este serviço',
  };
}

/**
 * Estrutura do arquivo de Estado Local (SPEC.md Seção 5.2):
 * ~/.stackatlas/estado/<mesma chave da ficha>.json
 */
export interface EstadoLocalArquivo {
  schemaVersion: number;
  chaveFicha: string;
  atualizadoEm: string;
  testes: Record<
    string,
    {
      nivel: NivelTeste;
      resultado: ResultadoTesteStatus;
      data: string;
      detalhe: string;
    }
  >;
}

export function obterDiretorioEstadoPadrao(): string {
  return path.join(os.homedir(), '.stackatlas', 'estado');
}

/**
 * Grava o arquivo de estado local, NUNCA gravando chaves ou segredos (Seção 5.2 e 7.2).
 */
export async function gravarEstadoLocal(
  chaveFicha: string,
  novosResultados: ItemTesteResultado[],
  dirEstado?: string
): Promise<{ caminho: string; estado: EstadoLocalArquivo }> {
  const dir = dirEstado || obterDiretorioEstadoPadrao();
  await fs.mkdir(dir, { recursive: true });

  const { nomeArquivo, caminhoCompleto: caminhoArquivo } = resolverArquivoSeguro(
    dir,
    chaveFicha,
    true,
    true
  );
  const chaveLimpa = nomeArquivo.replace(/\.json$/, '');

  // Lê estado existente se houver
  let estadoExistente: EstadoLocalArquivo = {
    schemaVersion: 1,
    chaveFicha: chaveLimpa,
    atualizadoEm: new Date().toISOString(),
    testes: {},
  };

  try {
    const conteudo = await fs.readFile(caminhoArquivo, 'utf-8');
    estadoExistente = JSON.parse(conteudo);
  } catch {
    // Arquivo novo
  }

  // Atualiza com os novos testes
  for (const item of novosResultados) {
    estadoExistente.testes[item.servicoId] = {
      nivel: item.nivel,
      resultado: item.resultado,
      data: item.data,
      detalhe: item.detalhe,
    };
  }

  estadoExistente.atualizadoEm = new Date().toISOString();

  // Teste de segurança: varredura no JSON gerado para garantir ausência de chaves
  const jsonFinal = JSON.stringify(estadoExistente, null, 2);
  const padroesSuspeitos = [
    /eyJ[A-Za-z0-9-_]{10,}\.eyJ[A-Za-z0-9-_]{10,}/,
    /sk_live_[0-9a-zA-Z]{20,}/,
    /sk-ant-[0-9a-zA-Z]{10,}/,
    /sbp_[a-f0-9]{30,}/,
  ];
  for (const p of padroesSuspeitos) {
    if (p.test(jsonFinal)) {
      throw new Error('[SEGURANÇA - Seção 7.2] Tentativa de gravar chave sensível no arquivo de estado!');
    }
  }

  await fs.writeFile(caminhoArquivo, jsonFinal, 'utf-8');

  return {
    caminho: caminhoArquivo,
    estado: estadoExistente,
  };
}

/**
 * Lê o arquivo de estado local para a ficha especificada.
 */
export async function lerEstadoLocal(
  chaveFicha: string,
  dirEstado?: string
): Promise<EstadoLocalArquivo | null> {
  const dir = dirEstado || obterDiretorioEstadoPadrao();
  const { caminhoCompleto: caminhoArquivo } = resolverArquivoSeguro(
    dir,
    chaveFicha,
    true,
    true
  );

  try {
    const conteudo = await fs.readFile(caminhoArquivo, 'utf-8');
    return JSON.parse(conteudo) as EstadoLocalArquivo;
  } catch {
    return null;
  }
}

