import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function buscarCatalogoSubindo(diretorioInicial: string, niveisMaximos = 6): string | null {
  let dirAtual = path.resolve(diretorioInicial);
  for (let i = 0; i < niveisMaximos; i++) {
    const candidate = path.join(dirAtual, 'catalog');
    if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
      return candidate;
    }
    const pai = path.dirname(dirAtual);
    if (pai === dirAtual) {
      break;
    }
    dirAtual = pai;
  }
  return null;
}

/**
 * Resolve o diretório raiz 'catalog/' de forma consistente a partir do módulo atual
 * ou do diretório de trabalho (CWD), subindo até 6 níveis.
 */
export function resolverDiretorioCatalogo(startDir?: string): string {
  if (startDir) {
    const encontradoPorParam = buscarCatalogoSubindo(startDir);
    if (encontradoPorParam) return encontradoPorParam;
  }

  const encontradoPorModulo = buscarCatalogoSubindo(__dirname);
  if (encontradoPorModulo) return encontradoPorModulo;

  const encontradoPorCwd = buscarCatalogoSubindo(process.cwd());
  if (encontradoPorCwd) return encontradoPorCwd;

  return path.resolve('catalog');
}
