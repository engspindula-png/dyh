import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface CloneRepoOptions {
  branch?: string;
  timeoutMs?: number;
  token?: string;
}

export interface ClonedRepoInfo {
  dir: string;
  commit: string;
  branch: string;
  cleanup: () => Promise<void>;
}

const HTTPS_REPO_REGEX = /^https:\/\/[a-zA-Z0-9.-]+(?:\/[^\s'"`]+)+$/;
const GITHUB_SSH_REPO_REGEX = /^git@github\.com:[a-zA-Z0-9._-]+\/[a-zA-Z0-9._-]+(?:\.git)?$/;
const BRANCH_SEGURA_REGEX = /^[a-zA-Z0-9._/-]+$/;

/**
 * Valida a URL do repositório remoto contra argument injection e protocolos perigosos.
 */
export function validarUrlRepositorioRemoto(repoUrl: string): string {
  const limpa = (repoUrl || '').trim();
  if (!limpa || limpa.startsWith('-')) {
    throw new Error('URL de repositório inválida.');
  }
  if (!HTTPS_REPO_REGEX.test(limpa) && !GITHUB_SSH_REPO_REGEX.test(limpa)) {
    throw new Error('Apenas URLs HTTPS válidas ou git@github.com:dono/repo são permitidas.');
  }
  return limpa;
}

/**
 * Valida o nome da branch contra argument injection.
 */
export function validarBranchSegura(branch: string): string {
  const limpa = branch.trim();
  if (!limpa || limpa.startsWith('-') || limpa.includes('..') || !BRANCH_SEGURA_REGEX.test(limpa)) {
    throw new Error('Nome de branch inválido.');
  }
  return limpa;
}

/**
 * Substitui com segurança qualquer ocorrência do token por '***' para impedir vazamento em logs ou erros.
 */
export function mascararToken(texto: string, token?: string): string {
  const t = (token || process.env.GITHUB_TOKEN || '').trim();
  if (!t || !texto) return texto;
  let mascarado = texto.split(t).join('***');
  const b64 = Buffer.from(`x-access-token:${t}`).toString('base64');
  mascarado = mascarado.split(b64).join('***');
  return mascarado;
}

/**
 * Se houver GITHUB_TOKEN (via parâmetro ou variável de ambiente), injeta de forma segura na URL do GitHub.
 */
export function injetarTokenGitHub(
  repoUrl: string,
  token?: string
): { urlClone: string; urlMascarada: string } {
  const gitHubToken = (token || process.env.GITHUB_TOKEN || '').trim();
  if (!gitHubToken) {
    return { urlClone: repoUrl, urlMascarada: repoUrl };
  }

  // Verifica se a URL é do GitHub via HTTPS
  const regexGitHub = /^https?:\/\/(?:[^@:]+(?::[^@]*)?@)?github\.com\/(.+)$/i;
  const match = repoUrl.match(regexGitHub);
  if (match) {
    const caminhoRepo = match[1];
    const urlClone = `https://${gitHubToken}@github.com/${caminhoRepo}`;
    const urlMascarada = `https://***@github.com/${caminhoRepo}`;
    return { urlClone, urlMascarada };
  }

  return { urlClone: repoUrl, urlMascarada: repoUrl };
}

/**
 * Remove diretório de forma segura no Windows e POSIX.
 */
export async function removeDirectory(dirPath: string): Promise<void> {
  // Pausa breve para liberar locks de arquivos no Windows
  await new Promise((resolve) => setTimeout(resolve, 200));
  try {
    await fs.rm(dirPath, {
      recursive: true,
      force: true,
      maxRetries: 3,
      retryDelay: 200,
    });
  } catch (error) {
    console.error(`Falha ao remover pasta temporária ${dirPath}:`, error);
  }
}

/**
 * Clona um repositório Git (público ou privado) de forma rasa (--depth 1) em pasta temporária.
 * Suporta autenticação via GITHUB_TOKEN e mascara rigorosamente tokens em caso de erro.
 * Extrai o hash completo do commit e o nome da branch.
 */
export async function cloneShallowRepo(
  repoUrl: string,
  options: CloneRepoOptions = {}
): Promise<ClonedRepoInfo> {
  const urlValidada = validarUrlRepositorioRemoto(repoUrl);
  const branchValidada = options.branch ? validarBranchSegura(options.branch) : undefined;

  const tempDir = path.join(
    os.tmpdir(),
    `dyh-${crypto.randomUUID()}`
  );

  const tokenEfetivo = (options.token || process.env.GITHUB_TOKEN || '').trim();

  // Bloqueia protocolos perigosos (ext::) e hooks/fsmonitor, habilita caminhos longos no Windows e usa '--' antes da URL
  const cloneArgs = [
    '-c',
    'protocol.ext.allow=never',
    '-c',
    'core.fsmonitor=false',
    '-c',
    'core.longpaths=true',
    'clone',
    '--depth',
    '1',
    '--single-branch',
  ];
  if (branchValidada) {
    cloneArgs.push('--branch', branchValidada);
  }
  cloneArgs.push('--', urlValidada, tempDir);

  // Passa GITHUB_TOKEN via variáveis de ambiente do Git (nunca na linha de comando/lista de processos)
  const cloneEnv: NodeJS.ProcessEnv = { ...process.env, GIT_TERMINAL_PROMPT: '0' };
  if (tokenEfetivo && /^https:\/\/github\.com\//i.test(urlValidada)) {
    const basicAuth = Buffer.from(`x-access-token:${tokenEfetivo}`).toString('base64');
    cloneEnv.GIT_CONFIG_COUNT = '1';
    cloneEnv.GIT_CONFIG_KEY_0 = 'http.https://github.com/.extraheader';
    cloneEnv.GIT_CONFIG_VALUE_0 = `AUTHORIZATION: basic ${basicAuth}`;
  }

  const execOptions = {
    timeout: options.timeoutMs ?? 300_000,
    windowsHide: true,
    env: cloneEnv,
  };

  try {
    // 1. Clone raso
    await execFileAsync('git', cloneArgs, execOptions);

    // 2. Extrai hash completo do commit
    const { stdout: commitStdout } = await execFileAsync(
      'git',
      ['-C', tempDir, 'rev-parse', 'HEAD'],
      execOptions
    );
    const commit = commitStdout.trim();

    // 3. Extrai nome da branch
    let branch = 'main';
    try {
      const { stdout: branchStdout } = await execFileAsync(
        'git',
        ['-C', tempDir, 'rev-parse', '--abbrev-ref', 'HEAD'],
        execOptions
      );
      branch = branchStdout.trim() || 'main';
    } catch {
      branch = branchValidada || 'main';
    }

    const cleanup = async () => {
      await removeDirectory(tempDir);
    };

    return {
      dir: tempDir,
      commit,
      branch,
      cleanup,
    };
  } catch (error: unknown) {
    // Limpeza da pasta temporária se criada
    await removeDirectory(tempDir);

    // REGRA DE SEGURANÇA CRÍTICA (Seção 8.6):
    // Lança um novo Error limpo (sem error.cmd nem stack original) com qualquer credencial mascarada
    const rawMsg = error instanceof Error ? error.message : String(error);
    const stderr =
      error && typeof error === 'object' && 'stderr' in error && typeof (error as any).stderr === 'string'
        ? (error as any).stderr
        : '';
    const detalhe = stderr.trim() || rawMsg;
    const msgMascarada = mascararToken(detalhe, tokenEfetivo);

    throw new Error(`Falha ao clonar repositório remoto: ${msgMascarada}`);
  }
}

/**
 * Executa uma operação com o repositório clonado em pasta temporária
 * e garante que a pasta será apagada no final (mesmo em caso de erro).
 */
export async function withClonedRepo<T>(
  repoUrl: string,
  fn: (repo: { dir: string; commit: string; branch: string }) => Promise<T>,
  options: CloneRepoOptions = {}
): Promise<T> {
  const cloned = await cloneShallowRepo(repoUrl, options);
  try {
    return await fn({
      dir: cloned.dir,
      commit: cloned.commit,
      branch: cloned.branch,
    });
  } finally {
    await cloned.cleanup();
  }
}
