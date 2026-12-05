import type {
  EntradaCatalogoInfo,
  Ficha,
  ServicoFicha,
} from '../types.js';
import { verificarServicoObsoleto } from './serviceAnalysis.js';

export interface ServicoComStatus {
  servico: ServicoFicha;
  obsoleto: boolean;
  mensagemObs?: string;
  dataDescontinuacao?: string;
}

export interface SubgrupoMonorepo {
  servicos: ServicoFicha[];
  tecnologias: string[];
}

export interface ArchitectureGraphData {
  repoNome: string;
  servicosComStatus: ServicoComStatus[];
  servicosVisiveis: ServicoComStatus[];
  servicosAgrupados: ServicoComStatus[];
  subgruposMonorepo: Record<string, SubgrupoMonorepo>;
  listaSubgrupos: Array<[string, SubgrupoMonorepo]>;
  totalSubgrupos: number;
  temNoAgrupado: boolean;
  alertaModuloInterno: boolean;
}

/**
 * Extrai o subgrupo (workspace/pasta) de um caminho de arquivo em monorepos.
 */
export function extrairSubgrupoMonorepo(arquivo: string): string {
  const limpo = arquivo.replace(/\\/g, '/');
  const partes = limpo.split('/');
  if (
    partes.length > 1 &&
    (partes[0] === 'packages' || partes[0] === 'apps' || partes[0] === 'modules')
  ) {
    return `${partes[0]}/${partes[1]}`;
  }
  return 'Raiz do Repositório';
}

/**
 * Monta os dados estruturados do grafo de arquitetura a partir de uma Ficha e do Catálogo:
 * - Avalia obsolescência de cada serviço
 * - Aplica o limite de nós visíveis da Camada 1 preservando a Regra de Ouro (alertas nunca escondidos)
 * - Agrupa serviços excedentes e tecnologias em subgrupos de monorepo (Camada 3)
 */
export function construirDadosGrafoArquitetura(
  ficha: Ficha,
  catalogo: EntradaCatalogoInfo[] = [],
  limiteMaxNos = 7
): ArchitectureGraphData {
  const servicos = ficha.servicos || [];
  const alertas = ficha.alertas || [];

  // 1. Mapeia serviços avaliando a presença de pacotes obsoletos
  const servicosComStatus: ServicoComStatus[] = servicos.map((s) => {
    const statusObs = verificarServicoObsoleto(s, alertas, catalogo);
    return {
      servico: s,
      obsoleto: statusObs.obsoleto,
      mensagemObs: statusObs.mensagem,
      dataDescontinuacao: statusObs.dataDescontinuacao,
    };
  });

  // 2. Aplicação da REGRA DE OURO da interface:
  // "o alerta nunca pode ser escondido pelo agrupamento"
  let servicosVisiveis: ServicoComStatus[] = [];
  let servicosAgrupados: ServicoComStatus[] = [];

  const precisaAgrupar =
    servicosComStatus.length > limiteMaxNos ||
    (ficha.modulosInternos > 0 && servicosComStatus.length >= limiteMaxNos);

  if (!precisaAgrupar) {
    servicosVisiveis = servicosComStatus;
    servicosAgrupados = [];
  } else {
    const obsoletos = servicosComStatus.filter((s) => s.obsoleto);
    const naoObsoletos = servicosComStatus.filter((s) => !s.obsoleto);

    const certos = naoObsoletos.filter((s) => s.servico.confianca === 'certo');
    const provaveis = naoObsoletos.filter((s) => s.servico.confianca !== 'certo');

    // Reserva 1 nó para "Módulos Internos", sobrando vagas individuais
    const vagasIndividuais = Math.max(1, limiteMaxNos - 1);
    const selecionados = [...obsoletos];

    for (const c of certos) {
      if (selecionados.length < vagasIndividuais) {
        selecionados.push(c);
      } else {
        servicosAgrupados.push(c);
      }
    }

    for (const p of provaveis) {
      if (selecionados.length < vagasIndividuais) {
        selecionados.push(p);
      } else {
        servicosAgrupados.push(p);
      }
    }

    servicosVisiveis = selecionados;
  }

  // 3. Agrupamento para Monorepo na Camada 3
  const subgruposMonorepo: Record<string, SubgrupoMonorepo> = {};

  for (const item of servicosAgrupados) {
    const s = item.servico;
    const arq = s.sinais[0]?.arquivo || 'package.json';
    const subgrupo = extrairSubgrupoMonorepo(arq);
    if (!subgruposMonorepo[subgrupo]) {
      subgruposMonorepo[subgrupo] = { servicos: [], tecnologias: [] };
    }
    subgruposMonorepo[subgrupo].servicos.push(s);
  }

  for (const nc of ficha.naoIdentificados || []) {
    const subgrupo = extrairSubgrupoMonorepo(nc.arquivo || 'package.json');
    if (!subgruposMonorepo[subgrupo]) {
      subgruposMonorepo[subgrupo] = { servicos: [], tecnologias: [] };
    }
    if (!subgruposMonorepo[subgrupo].tecnologias.includes(nc.sinal)) {
      subgruposMonorepo[subgrupo].tecnologias.push(nc.sinal);
    }
  }

  if (Object.keys(subgruposMonorepo).length === 0) {
    subgruposMonorepo['Módulos Internos'] = {
      servicos: [],
      tecnologias: ['Módulos locais detectados pelo analisador de dependências'],
    };
  }

  const listaSubgrupos = Object.entries(subgruposMonorepo);
  const totalSubgrupos = listaSubgrupos.length;

  const temNoAgrupado =
    servicosAgrupados.length > 0 ||
    (Boolean(ficha.modulosInternos) && ficha.modulosInternos > 0) ||
    Boolean(ficha.naoIdentificados && ficha.naoIdentificados.length > 0);

  const alertaModuloInterno = alertas.some(
    (a) =>
      a.tipo === 'obsoleto' &&
      !servicosVisiveis.some((sv) => sv.servico.id === a.servico)
  );

  const repoNome = ficha.repo.url
    .replace(/https?:\/\/github\.com\//, '')
    .replace(/\.git$/, '');

  return {
    repoNome,
    servicosComStatus,
    servicosVisiveis,
    servicosAgrupados,
    subgruposMonorepo,
    listaSubgrupos,
    totalSubgrupos,
    temNoAgrupado,
    alertaModuloInterno,
  };
}
