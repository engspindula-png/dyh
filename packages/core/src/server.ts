import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { obterDiretorioFichasPadrao } from './fichaRecorder.js';
import { carregarCatalogo, resolverDiretorioCatalogo } from './matcher.js';
import { executarAnalise } from './cli.js';
import { gerarContextoIa } from './aiExporter.js';
import {
  testarServico,
  gravarEstadoLocal,
  lerEstadoLocal,
  obterDiretorioEstadoPadrao,
  type SolicitacaoTesteItem,
  type ItemTesteResultado,
} from './tester.js';
import { ErroValidacaoSeguranca, resolverArquivoSeguro } from './pathSecurity.js';
import type { Ficha } from '../../../schemas/ficha.js';

const LIMITE_CORPO_BYTES = 1_048_576; // 1 MB

function sanitizarErroPublico(mensagem: string, fallback: string): string {
  if (!mensagem) return fallback;
  // Remove caminhos absolutos do sistema operacional (Windows/POSIX) antes de responder ao cliente
  const semCaminhos = mensagem
    .replace(/[A-Za-z]:\\[^\s'"`,;)]+/g, '<caminho>')
    .replace(/\/(?:Users|home|tmp|var|etc|opt|mnt)\/[^\s'"`,;)]+/g, '<caminho>');
  return semCaminhos.length > 260 ? `${semCaminhos.slice(0, 257)}...` : semCaminhos;
}

async function lerCorpoJson<T>(
  req: http.IncomingMessage,
  limiteBytes = LIMITE_CORPO_BYTES
): Promise<T> {
  const contentType = (req.headers['content-type'] || '').toLowerCase();
  if (!contentType.includes('application/json')) {
    throw new ErroValidacaoSeguranca(
      'Cabeçalho Content-Type deve ser application/json.',
      415
    );
  }

  const chunks: Buffer[] = [];
  let totalBytes = 0;

  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > limiteBytes) {
      throw new ErroValidacaoSeguranca(
        'Corpo da requisição excede o limite permitido de 1 MB.',
        413
      );
    }
    chunks.push(buf);
  }

  const raw = Buffer.concat(chunks).toString('utf-8').trim();
  if (!raw) {
    return {} as T;
  }

  try {
    return JSON.parse(raw) as T;
  } catch {
    throw new ErroValidacaoSeguranca('JSON inválido no corpo da requisição.', 400);
  }
}

export interface ResumoFichaSalva {
  arquivo: string;
  dono: string;
  repo: string;
  commit: string;
  analisadoEm: string;
  servicosQtd: number;
  tecnologiasQtd: number;
  ficha: Ficha;
}

export interface ServidorOptions {
  host?: string;
  porta?: number;
  diretorioFichas?: string;
}

export interface ServidorInstancia {
  server: http.Server;
  host: string;
  porta: number;
  url: string;
  fechar: () => Promise<void>;
}

/**
 * Lê todas as fichas gravadas no diretório local de fichas.
 */
export async function listarFichasSalvas(diretorioFichas?: string): Promise<ResumoFichaSalva[]> {
  const dir = diretorioFichas || obterDiretorioFichasPadrao();
  try {
    await fs.mkdir(dir, { recursive: true });
    const arquivos = await fs.readdir(dir);
    const arquivosJson = arquivos.filter((a) => a.endsWith('.json'));

    const lista: ResumoFichaSalva[] = [];
    for (const arq of arquivosJson) {
      try {
        const conteudo = await fs.readFile(path.join(dir, arq), 'utf-8');
        const ficha = JSON.parse(conteudo) as Ficha;
        const partes = arq.replace('.json', '').split('__');
        const dono = partes[0] || 'desconhecido';
        const repo = partes[1] || 'desconhecido';
        const commit = partes[2] || ficha.repo?.commit?.slice(0, 7) || '0000000';

        lista.push({
          arquivo: arq,
          dono,
          repo,
          commit,
          analisadoEm: ficha.analisadoEm || new Date().toISOString(),
          servicosQtd: ficha.servicos?.length || 0,
          tecnologiasQtd: (ficha.servicos?.length || 0) + (ficha.naoIdentificados?.length || 0),
          ficha,
        });
      } catch (err) {
        console.warn(`[listarFichasSalvas] Erro ao ler ficha ${arq}:`, err);
      }
    }

    // Ordena da mais recente para a mais antiga
    return lista.sort((a, b) => new Date(b.analisadoEm).getTime() - new Date(a.analisadoEm).getTime());
  } catch (err) {
    console.error(`[listarFichasSalvas] Erro ao acessar diretório ${dir}:`, err);
    return [];
  }
}

/**
 * Inicia o servidor HTTP leve, estritamente vinculado a 127.0.0.1 (SPEC.md Seção 8.2).
 */
export async function iniciarServidor(options: ServidorOptions = {}): Promise<ServidorInstancia> {
  // Segurança fundamental (Seção 8.2): o host DEVE ser 127.0.0.1
  const host = options.host || '127.0.0.1';
  if (host !== '127.0.0.1' && host !== 'localhost') {
    throw new Error(`[SEGURANÇA - Seção 8.2] O servidor local deve escutar estritamente em 127.0.0.1! Tentativa: ${host}`);
  }

  const porta = options.porta || 4173;
  const dirFichas = options.diretorioFichas || obterDiretorioFichasPadrao();

  const ORIGEM_LOCAL_REGEX = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i;

  const server = http.createServer(async (req, res) => {
    // Cabeçalhos defensivos padrão em todas as respostas
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Cache-Control', 'no-store');

    // Segurança (Seção 8.2): CORS restrito apenas a origens locais (http://127.0.0.1:* e http://localhost:*)
    const origin = req.headers.origin;
    res.setHeader('Vary', 'Origin');

    if (origin) {
      if (!ORIGEM_LOCAL_REGEX.test(origin)) {
        res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ erro: 'Origem não permitida pelo servidor local do StackAtlas.' }));
        return;
      }
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    }

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const parsedUrl = new URL(req.url || '/', `http://${host}:${porta}`);
    const rawPathname = parsedUrl.pathname;
    const pathname = rawPathname.length > 1 && rawPathname.endsWith('/') ? rawPathname.slice(0, -1) : rawPathname;

    try {
      // Rota POST /api/analisar (Executa análise de repositório sob demanda)
      if (req.method === 'POST' && pathname === '/api/analisar') {
        const payload = await lerCorpoJson<{
          urlOuCaminho?: string;
          token?: string;
          timeoutMs?: number;
        }>(req);

        const urlOuCaminho = (payload.urlOuCaminho || '').trim();
        if (!urlOuCaminho) {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ erro: 'Informe o caminho local ou a URL do GitHub para análise.' }));
          return;
        }

        try {
          console.log(`[POST /api/analisar] Iniciando análise de: ${urlOuCaminho}`);
          const resultado = await executarAnalise(urlOuCaminho, {
            token: payload.token,
            timeoutMs: payload.timeoutMs || 300_000,
          });

          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(
            JSON.stringify(
              {
                sucesso: true,
                mensagem: 'Análise concluída com sucesso.',
                arquivo: resultado.arquivo,
                caminhoFicha: resultado.caminhoFicha,
                dono: resultado.dono,
                nomeRepo: resultado.nomeRepo,
                commit: resultado.commit,
                ficha: resultado.ficha,
              },
              null,
              2
            )
          );
          return;
        } catch (err: unknown) {
          if (err instanceof ErroValidacaoSeguranca) {
            res.writeHead(err.statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ erro: err.message }));
            return;
          }
          const msg = err instanceof Error ? err.message : 'Falha ao processar análise do repositório.';
          console.error('[POST /api/analisar] Erro na análise:', msg);
          res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(
            JSON.stringify({
              erro: sanitizarErroPublico(msg, 'Falha ao processar análise do repositório.'),
            })
          );
          return;
        }
      }

      // Rota POST /api/testar (Executa testes de conexão conforme Seção 7)
      if (req.method === 'POST' && pathname === '/api/testar') {
        const payload = await lerCorpoJson<{
          servicos?: SolicitacaoTesteItem[];
          servicoId?: string;
          nivel?: 1 | 2 | 3;
          valorChave?: string;
          chaveFicha?: string;
        }>(req);

        // Valida chaveFicha ANTES de executar testes ou gravar em disco (anti-Path Traversal)
        if (payload.chaveFicha !== undefined && payload.chaveFicha !== '') {
          resolverArquivoSeguro(obterDiretorioEstadoPadrao(), payload.chaveFicha, true, true);
        }

        // Permite enviar um único serviço ou lista de serviços
        const listaSolicitada: SolicitacaoTesteItem[] = payload.servicos || (payload.servicoId ? [{
          servicoId: payload.servicoId,
          nivel: payload.nivel,
          valorChave: payload.valorChave,
        }] : []);

        const resultados: ItemTesteResultado[] = [];
        console.log(`[POST /api/testar] Processando ${listaSolicitada.length} teste(s) de conexão...`);
        for (const item of listaSolicitada) {
          // Segurança (Seção 7.2): chaves em memória, nunca em log
          const resultado = await testarServico(item);
          resultados.push(resultado);
          console.log(`  - [${resultado.servicoNome}] Nível ${resultado.nivel}: ${resultado.resultado.toUpperCase()} (${resultado.detalhe})`);
        }

        // Se uma chave de ficha foi informada, persiste no arquivo de estado local
        let estadoGravado = null;
        if (payload.chaveFicha) {
          const resEstado = await gravarEstadoLocal(payload.chaveFicha, resultados);
          estadoGravado = resEstado.estado;
          console.log(`  ✓ Estado local atualizado em: ${resEstado.caminho}`);
        }

        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ total: resultados.length, resultados, estado: estadoGravado }, null, 2));
        return;
      }

      // Rota GET /api/estado/:chave (consulta estado salvo dos testes da ficha)
      if (req.method === 'GET' && pathname.startsWith('/api/estado/')) {
        const chaveRaw = pathname.slice('/api/estado/'.length);
        const { nomeArquivo } = resolverArquivoSeguro(
          obterDiretorioEstadoPadrao(),
          chaveRaw,
          true,
          true
        );
        const estado = await lerEstadoLocal(nomeArquivo);

        if (!estado) {
          res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ erro: `Nenhum estado registrado para a ficha: ${nomeArquivo}` }));
          return;
        }

        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify(estado, null, 2));
        return;
      }
      // Rota GET / ou GET /health
      if (pathname === '/' || pathname === '/health') {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(
          JSON.stringify(
            {
              status: 'ok',
              servico: 'StackAtlas Local Server',
              versao: '0.1.0',
              host,
              porta,
              diretorioFichas: dirFichas,
            },
            null,
            2
          )
        );
        return;
      }

      // Rota GET /api/catalogo (lista todas as entradas do catálogo)
      if (pathname === '/api/catalogo') {
        const dirCatalogo = resolverDiretorioCatalogo();
        const catalogo = await carregarCatalogo(dirCatalogo);
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ total: catalogo.length, catalogo }, null, 2));
        return;
      }

      // Rota GET /api/fichas (lista todas as fichas salvas)
      if (pathname === '/api/fichas') {
        const fichas = await listarFichasSalvas(dirFichas);
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(
          JSON.stringify(
            {
              total: fichas.length,
              diretorio: dirFichas,
              fichas,
            },
            null,
            2
          )
        );
        return;
      }

      // Rota GET /api/fichas/:nome/exportar-ia (DEVE vir antes de GET /api/fichas/:nome)
      const matchExportarIa = pathname.match(/^\/api\/fichas\/([^/]+)\/exportar-ia$/);
      if (req.method === 'GET' && matchExportarIa) {
        const { nomeArquivo, caminhoCompleto: caminhoArquivo } = resolverArquivoSeguro(
          dirFichas,
          matchExportarIa[1],
          true,
          true
        );

        try {
          const conteudo = await fs.readFile(caminhoArquivo, 'utf-8');
          const ficha = JSON.parse(conteudo) as Ficha;
          const markdown = gerarContextoIa(ficha);
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ markdown, nomeArquivo: 'CLAUDE.md' }));
          return;
        } catch {
          res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ erro: `Ficha não encontrada: ${nomeArquivo}` }));
          return;
        }
      }

      // Rota DELETE /api/fichas/:nome (apaga uma ficha e seu estado associado)
      if (req.method === 'DELETE' && pathname.startsWith('/api/fichas/')) {
        const nomeArquivoRaw = pathname.slice('/api/fichas/'.length);
        const { nomeArquivo, caminhoCompleto: caminhoArquivo } = resolverArquivoSeguro(
          dirFichas,
          nomeArquivoRaw,
          true,
          false
        );

        try {
          await fs.unlink(caminhoArquivo);
          console.log(`[DELETE /api/fichas] Ficha excluída: ${caminhoArquivo}`);

          // Se houver arquivo de estado correspondente em ~/.stackatlas/estado/, remove também
          const dirEstado = path.join(path.dirname(dirFichas), 'estado');
          const { caminhoCompleto: caminhoEstado } = resolverArquivoSeguro(
            dirEstado,
            nomeArquivo,
            true,
            false
          );
          try {
            await fs.unlink(caminhoEstado);
            console.log(`[DELETE /api/fichas] Estado associado excluído: ${caminhoEstado}`);
          } catch {
            // Ignora se não existir arquivo de estado
          }

          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ sucesso: true, mensagem: `Ficha ${nomeArquivo} excluída com sucesso.` }));
          return;
        } catch {
          res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ erro: `Ficha não encontrada: ${nomeArquivo}` }));
          return;
        }
      }

      // Rota GET /api/fichas/:nome (busca uma ficha específica pelo nome do arquivo)
      if (req.method === 'GET' && pathname.startsWith('/api/fichas/')) {
        const nomeArquivoRaw = pathname.slice('/api/fichas/'.length);
        const { nomeArquivo, caminhoCompleto: caminhoArquivo } = resolverArquivoSeguro(
          dirFichas,
          nomeArquivoRaw,
          true,
          false
        );

        try {
          const conteudo = await fs.readFile(caminhoArquivo, 'utf-8');
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(conteudo);
          return;
        } catch {
          res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ erro: `Ficha não encontrada: ${nomeArquivo}` }));
          return;
        }
      }

      // 404 para outras rotas
      res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(
        JSON.stringify({
          erro: 'Rota não encontrada.',
          rotasDisponiveis: [
            '/health (GET)',
            '/api/fichas (GET)',
            '/api/fichas/:nome (GET, DELETE)',
            '/api/fichas/:nome/exportar-ia (GET)',
            '/api/analisar (POST)',
            '/api/testar (POST)',
            '/api/estado/:chave (GET)',
            '/api/catalogo (GET)',
          ],
        })
      );
    } catch (err: unknown) {
      if (err instanceof ErroValidacaoSeguranca) {
        res.writeHead(err.statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ erro: err.message }));
        return;
      }
      console.error('[Servidor StackAtlas] Erro interno na requisição:', err);
      res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ erro: 'Erro interno ao processar a requisição.' }));
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.listen(porta, host, () => resolve());
    server.once('error', reject);
  });

  const url = `http://${host}:${porta}`;

  return {
    server,
    host,
    porta,
    url,
    fechar: async () => {
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
    },
  };
}
