import path from 'node:path';

const NOME_ARQUIVO_SEGURO_REGEX = /^[a-zA-Z0-9._-]+$/;
const NOMES_RESERVADOS_WINDOWS_REGEX = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

export class ErroValidacaoSeguranca extends Error {
  readonly statusCode: number;

  constructor(mensagem: string, statusCode = 400) {
    super(mensagem);
    this.name = 'ErroValidacaoSeguranca';
    this.statusCode = statusCode;
  }
}

/**
 * Sanitiza e resolve um nome de arquivo dentro de `baseDir`, bloqueando:
 * - Path Traversal (../, ..\, %2e%2e, separadores de diretório)
 * - Caracteres inválidos fora de [a-zA-Z0-9._-]
 * - Nomes reservados de dispositivos do Windows (CON, PRN, AUX, NUL, COM1-9, LPT1-9)
 * - Escapes do diretório base via verificação final com path.resolve
 */
export function resolverArquivoSeguro(
  baseDir: string,
  rawParam: string,
  exigirJson = true,
  normalizarExtensaoJson = false
): { nomeArquivo: string; caminhoCompleto: string } {
  if (typeof rawParam !== 'string' || !rawParam.trim()) {
    throw new ErroValidacaoSeguranca('Nome de arquivo inválido.', 400);
  }

  let decodificado: string;
  try {
    decodificado = decodeURIComponent(rawParam).trim();
  } catch {
    throw new ErroValidacaoSeguranca('Nome de arquivo com codificação inválida.', 400);
  }

  if (
    !decodificado ||
    decodificado.includes('/') ||
    decodificado.includes('\\') ||
    decodificado.includes('..') ||
    decodificado.includes('\0')
  ) {
    throw new ErroValidacaoSeguranca('Nome de arquivo contém caracteres ou caminho não permitido.', 400);
  }

  let nomeArquivo = decodificado;
  if (exigirJson) {
    if (normalizarExtensaoJson && !nomeArquivo.endsWith('.json')) {
      nomeArquivo = `${nomeArquivo}.json`;
    }
    if (!nomeArquivo.endsWith('.json') || nomeArquivo === '.json') {
      throw new ErroValidacaoSeguranca('O arquivo solicitado deve ser um JSON válido.', 400);
    }
  }

  if (!NOME_ARQUIVO_SEGURO_REGEX.test(nomeArquivo)) {
    throw new ErroValidacaoSeguranca('Nome de arquivo contém caracteres não permitidos.', 400);
  }

  const semExtensao = nomeArquivo.replace(/\.[^.]+$/, '');
  if (!semExtensao || NOMES_RESERVADOS_WINDOWS_REGEX.test(semExtensao)) {
    throw new ErroValidacaoSeguranca('Nome de arquivo reservado ou inválido.', 400);
  }

  if (path.basename(nomeArquivo) !== nomeArquivo) {
    throw new ErroValidacaoSeguranca('Nome de arquivo inválido.', 400);
  }

  const baseResolvida = path.resolve(baseDir);
  const caminhoCompleto = path.resolve(baseResolvida, nomeArquivo);

  if (!caminhoCompleto.startsWith(baseResolvida + path.sep)) {
    throw new ErroValidacaoSeguranca('Acesso fora do diretório permitido bloqueado.', 400);
  }

  return { nomeArquivo, caminhoCompleto };
}
