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
  type SolicitacaoTesteItem,
  type ItemTesteResultado,
} from './tester.js';
import type { Ficha } from '../../../schemas/ficha.js';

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
        let corpoRaw = '';
        for await (const chunk of req) {
          corpoRaw += chunk;
        }

        let payload: { urlOuCaminho?: string; token?: string; timeoutMs?: number } = {};
        try {
          payload = corpoRaw ? JSON.parse(corpoRaw) : {};
        } catch {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ erro: 'JSON inválido no corpo da requisição.' }));
          return;
        }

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
          const msg = err instanceof Error ? err.message : 'Falha ao processar análise do repositório.';
          console.error('[POST /api/analisar] Erro na análise:', msg);
          res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ erro: msg }));
          return;
        }
      }

      // Rota POST /api/testar (Executa testes de conexão conforme Seção 7)
      if (req.method === 'POST' && pathname === '/api/testar') {
        let corpoRaw = '';
        for await (const chunk of req) {
          corpoRaw += chunk;
        }

        let payload: { servicos?: SolicitacaoTesteItem[]; servicoId?: string; nivel?: 1 | 2 | 3; valorChave?: string; chaveFicha?: string } = {};
        try {
          payload = corpoRaw ? JSON.parse(corpoRaw) : {};
        } catch {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ erro: 'JSON inválido no corpo da requisição.' }));
          return;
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
        const chaveRaw = pathname.replace('/api/estado/', '');
        const chave = path.basename(chaveRaw);
        const estado = await lerEstadoLocal(chave);

        if (!estado) {
          res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ erro: `Nenhum estado registrado para a ficha: ${chave}` }));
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
        let segmentoRaw = '';
        try {
          segmentoRaw = decodeURIComponent(matchExportarIa[1]).trim();
        } catch {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ erro: 'Nome de ficha inválido.' }));
          return;
        }

        const comExtensao = segmentoRaw.endsWith('.json') ? segmentoRaw : `${segmentoRaw}.json`;
        // Higienização contra Path Traversal
        const nomeArquivo = path.basename(comExtensao);
        if (!nomeArquivo || nomeArquivo === '.json' || nomeArquivo !== comExtensao) {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ erro: 'O arquivo solicitado deve ser um JSON válido.' }));
          return;
        }

        const caminhoArquivo = path.join(dirFichas, nomeArquivo);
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
        const nomeArquivoRaw = pathname.replace('/api/fichas/', '');
        const nomeArquivo = path.basename(nomeArquivoRaw);
        if (!nomeArquivo.endsWith('.json')) {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ erro: 'O arquivo informado deve ser um JSON válido.' }));
          return;
        }

        const caminhoArquivo = path.join(dirFichas, nomeArquivo);
        try {
          await fs.unlink(caminhoArquivo);
          console.log(`[DELETE /api/fichas] Ficha excluída: ${caminhoArquivo}`);

          // Se houver arquivo de estado correspondente em ~/.stackatlas/estado/, remove também
          const dirEstado = path.join(path.dirname(dirFichas), 'estado');
          const caminhoEstado = path.join(dirEstado, nomeArquivo);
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
        const nomeArquivoRaw = pathname.replace('/api/fichas/', '');
        // Higienização contra Path Traversal
        const nomeArquivo = path.basename(nomeArquivoRaw);
        if (!nomeArquivo.endsWith('.json')) {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ erro: 'O arquivo solicitado deve ser um JSON válido.' }));
          return;
        }

        const caminhoArquivo = path.join(dirFichas, nomeArquivo);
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
      console.error('[Servidor StackAtlas] Erro na requisição:', err);
      res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
      const mensagem = err instanceof Error ? err.message : 'Erro interno do servidor';
      res.end(JSON.stringify({ erro: mensagem }));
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
