import type {
  ConexaoDetalheInfo,
  EntradaCatalogoInfo,
  Ficha,
  ServicoFicha,
} from '../types.js';
import {
  construirDadosGrafoArquitetura,
  extrairSubgrupoMonorepo,
  type ServicoComStatus,
  type SubgrupoMonorepo,
} from './buildArchitectureGraph.js';
import {
  encontrarEntradaCatalogo,
  filtrarVariaveisDoServico,
  obterDescricaoConexao,
} from './serviceAnalysis.js';

export type NeuralNodeKind = 'tech' | 'tech-more' | 'module' | 'project' | 'category' | 'service';
export type SynapseKind = 'certo' | 'provavel' | 'obsoleto' | 'modulo';

export interface TechNeuron {
  id: string;
  kind: 'tech';
  label: string;
  moduleId: string;
  x: number;
  y: number;
  radius: number;
}

export interface TechMoreNeuron {
  id: string;
  kind: 'tech-more';
  moduleId: string;
  moduleName: string;
  remainingCount: number;
  totalCount: number;
  x: number;
  y: number;
}

export interface ModuleNeuron {
  id: string;
  kind: 'module';
  name: string;
  x: number;
  y: number;
  radius: number;
  techCount: number;
  technologies: string[];
  serviceIds: string[];
  categoryIds: string[];
  hasObsolete: boolean;
  expanded: boolean;
  showingAllTechs: boolean;
}

export interface ProjectNeuron {
  id: string;
  kind: 'project';
  repoNome: string;
  commitCurto: string;
  branch: string;
  x: number;
  y: number;
  radius: number;
  totalServices: number;
  totalModules: number;
}

export interface CategoryNeuron {
  id: string;
  kind: 'category';
  rawKey: string;
  label: string;
  accentColor: string;
  x: number;
  y: number;
  radius: number;
  serviceIds: string[];
  moduleIds: string[];
  hasObsolete: boolean;
  allProvavel: boolean;
}

export interface ServiceNeuron {
  id: string;
  kind: 'service';
  servico: ServicoFicha;
  entradaCatalogo?: EntradaCatalogoInfo;
  obsoleto: boolean;
  mensagemObs?: string;
  categoryId: string;
  moduleIds: string[];
  variaveisCount: number;
  sinaisCount: number;
  peso: number;
  x: number;
  y: number;
  radius: number;
}

export interface NeuralSynapse {
  id: string;
  fromId: string;
  toId: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  kind: SynapseKind;
  weight: number;
  detalhe: ConexaoDetalheInfo;
}

export interface NeuralColumnHeader {
  key: string;
  title: string;
  subtitle: string;
  x: number;
}

export interface NeuralGraphLayout {
  width: number;
  height: number;
  columns: NeuralColumnHeader[];
  techNodes: TechNeuron[];
  techMoreNodes: TechMoreNeuron[];
  moduleNodes: ModuleNeuron[];
  projectNode: ProjectNeuron;
  categoryNodes: CategoryNeuron[];
  serviceNodes: ServiceNeuron[];
  synapses: NeuralSynapse[];
  subgruposMonorepo: Record<string, SubgrupoMonorepo>;
  hasAnyModules: boolean;
  hasExpandedModules: boolean;
}

export const LIMITE_TECHS_INLINE = 16;

interface CategoriaVisualMeta {
  label: string;
  color: string;
}

const CATEGORIA_META: Record<string, CategoriaVisualMeta> = {
  ia: { label: 'IA & LLMs', color: '#38bdf8' },
  bancos: { label: 'Bancos', color: '#10b981' },
  backend: { label: 'Backend / BaaS', color: '#34d399' },
  email: { label: 'E-mail', color: '#f472b6' },
  pagamentos: { label: 'Pagamentos', color: '#fbbf24' },
  hospedagem: { label: 'Hospedagem', color: '#60a5fa' },
  autenticacao: { label: 'Autenticação', color: '#a78bfa' },
  armazenamento: { label: 'Armazenamento', color: '#fb923c' },
};

function formatarCategoria(raw: string): CategoriaVisualMeta {
  const key = (raw || 'outros').toLowerCase().trim();
  if (CATEGORIA_META[key]) {
    return CATEGORIA_META[key];
  }
  const capitalizado = key.charAt(0).toUpperCase() + key.slice(1);
  return { label: capitalizado, color: '#22d3ee' };
}

function distribuirY(count: number, totalHeight: number, topPadding: number, bottomPadding: number): number[] {
  if (count <= 0) return [];
  const usable = Math.max(120, totalHeight - topPadding - bottomPadding);
  if (count === 1) {
    return [topPadding + usable / 2];
  }
  const step = usable / (count - 1);
  return Array.from({ length: count }, (_, idx) => topPadding + idx * step);
}

/**
 * Constrói a topologia Feedforward (Esquerda → Direita) em 4 colunas principais
 * (+ sub-coluna inline de tecnologias quando um módulo é expandido), reutilizando
 * integralmente os módulos de análise e agrupamento da Etapa 1.
 */
export function construirGrafoRedeNeural(
  ficha: Ficha,
  catalogo: EntradaCatalogoInfo[] = [],
  expandedModuleIds: Set<string> = new Set(),
  showAllTechsModuleIds: Set<string> = new Set()
): NeuralGraphLayout {
  const base = construirDadosGrafoArquitetura(ficha, catalogo, Number.MAX_SAFE_INTEGER);
  const todosServicos: ServicoComStatus[] = base.servicosComStatus;

  // 1. Reúne módulos/subgrupos reais: combina subgrupos de tecnologias não catalogadas
  //    com os diretórios de origem dos sinais de cada serviço.
  const mapaModulos = new Map<
    string,
    {
      technologies: Set<string>;
      serviceIds: Set<string>;
      categoryIds: Set<string>;
      hasObsolete: boolean;
    }
  >();

  const garantirModulo = (nome: string) => {
    if (!mapaModulos.has(nome)) {
      mapaModulos.set(nome, {
        technologies: new Set<string>(),
        serviceIds: new Set<string>(),
        categoryIds: new Set<string>(),
        hasObsolete: false,
      });
    }
    return mapaModulos.get(nome)!;
  };

  for (const [subgrupo, dados] of Object.entries(base.subgruposMonorepo)) {
    const entry = garantirModulo(subgrupo);
    for (const tech of dados.tecnologias) {
      entry.technologies.add(tech);
    }
  }

  // Mapeia serviços -> categorias e módulos reais (via campo arquivo dos sinais)
  const servicoToModulos = new Map<string, string[]>();
  const mapaCategorias = new Map<
    string,
    {
      rawKey: string;
      serviceIds: string[];
      moduleIds: Set<string>;
      hasObsolete: boolean;
      allProvavel: boolean;
    }
  >();

  todosServicos.forEach((item, idx) => {
    const s = item.servico;
    const serviceId = `srv:${s.id || s.nome}:${idx}`;
    const catKey = (s.categoria || 'servicos').toLowerCase().trim();
    const categoryId = `cat:${catKey}`;

    if (!mapaCategorias.has(catKey)) {
      mapaCategorias.set(catKey, {
        rawKey: catKey,
        serviceIds: [],
        moduleIds: new Set<string>(),
        hasObsolete: false,
        allProvavel: true,
      });
    }
    const catEntry = mapaCategorias.get(catKey)!;
    catEntry.serviceIds.push(serviceId);
    if (item.obsoleto) catEntry.hasObsolete = true;
    if (s.confianca === 'certo') catEntry.allProvavel = false;

    const origemModulos = new Set<string>();
    for (const sinal of s.sinais) {
      if (sinal.arquivo) {
        origemModulos.add(extrairSubgrupoMonorepo(sinal.arquivo));
      }
    }
    if (origemModulos.size === 0) {
      origemModulos.add('Raiz do Repositório');
    }

    const modIdsDoServico: string[] = [];
    for (const nomeMod of origemModulos) {
      const modId = `mod:${nomeMod}`;
      modIdsDoServico.push(modId);
      catEntry.moduleIds.add(modId);

      const modEntry = garantirModulo(nomeMod);
      modEntry.serviceIds.add(serviceId);
      modEntry.categoryIds.add(categoryId);
      if (item.obsoleto) {
        modEntry.hasObsolete = true;
      }
    }

    servicoToModulos.set(serviceId, modIdsDoServico);
  });

  // Se ainda não houver nenhum módulo (repositório mínimo), cria o nó raiz padrão
  if (mapaModulos.size === 0) {
    garantirModulo('Raiz do Repositório');
  }

  const nomesModulosOrdenados = Array.from(mapaModulos.keys()).sort((a, b) => {
    if (a === 'Raiz do Repositório') return -1;
    if (b === 'Raiz do Repositório') return 1;
    return a.localeCompare(b);
  });

  // Verifica se há módulos expandidos inline com tecnologias para exibir na Coluna 0
  const modulosExpandidos = nomesModulosOrdenados.filter((nome) =>
    expandedModuleIds.has(`mod:${nome}`)
  );

  // Calcula quantos nós de tecnologia inline aparecerão na Coluna 0
  let totalTechSlots = 0;
  const techsPorModuloExpandido = new Map<
    string,
    { exibidas: string[]; restante: number; total: number }
  >();

  for (const nomeMod of modulosExpandidos) {
    const modId = `mod:${nomeMod}`;
    const techs = Array.from(mapaModulos.get(nomeMod)!.technologies);
    const mostrarTodas = showAllTechsModuleIds.has(modId);
    const exibidas = mostrarTodas ? techs : techs.slice(0, LIMITE_TECHS_INLINE);
    const restante = Math.max(0, techs.length - exibidas.length);
    techsPorModuloExpandido.set(modId, {
      exibidas,
      restante,
      total: techs.length,
    });
    totalTechSlots += exibidas.length + (restante > 0 ? 1 : 0);
  }

  const hasExpandedModules = totalTechSlots > 0;

  // Coordenadas horizontais das colunas
  const colTechX = 125;
  const colModX = hasExpandedModules ? 395 : 195;
  const colProjectX = hasExpandedModules ? 675 : 485;
  const colCatX = hasExpandedModules ? 955 : 775;
  const colSrvX = hasExpandedModules ? 1245 : 1075;
  const totalWidth = hasExpandedModules ? 1440 : 1260;

  // Cálculo dinâmico de altura com base na coluna mais densa
  const topPadding = 92;
  const bottomPadding = 74;
  const alturaPorTech = totalTechSlots > 0 ? totalTechSlots * 34 + topPadding + bottomPadding : 0;
  const alturaPorModulos = nomesModulosOrdenados.length * 108 + topPadding + bottomPadding;
  const alturaPorCategorias = mapaCategorias.size * 116 + topPadding + bottomPadding;
  const alturaPorServicos = todosServicos.length * 98 + topPadding + bottomPadding;

  const totalHeight = Math.max(
    580,
    alturaPorTech,
    alturaPorModulos,
    alturaPorCategorias,
    alturaPorServicos
  );

  // 2. Posiciona Coluna 1: Módulos / Pastas Internas
  const modYs = distribuirY(nomesModulosOrdenados.length, totalHeight, topPadding, bottomPadding);
  const moduleNodes: ModuleNeuron[] = nomesModulosOrdenados.map((nome, idx) => {
    const modId = `mod:${nome}`;
    const info = mapaModulos.get(nome)!;
    const technologies = Array.from(info.technologies);
    const pesoMod = technologies.length + info.serviceIds.size * 2;
    const radius = Math.min(28, Math.max(18, 17 + Math.round(Math.sqrt(pesoMod) * 2.2)));

    return {
      id: modId,
      kind: 'module',
      name: nome,
      x: colModX,
      y: modYs[idx],
      radius,
      techCount: technologies.length,
      technologies,
      serviceIds: Array.from(info.serviceIds),
      categoryIds: Array.from(info.categoryIds),
      hasObsolete: info.hasObsolete,
      expanded: expandedModuleIds.has(modId),
      showingAllTechs: showAllTechsModuleIds.has(modId),
    };
  });

  // 3. Posiciona Coluna 0 (Inline): Tecnologias dos módulos expandidos
  const techNodes: TechNeuron[] = [];
  const techMoreNodes: TechMoreNeuron[] = [];

  if (hasExpandedModules) {
    const techYs = distribuirY(totalTechSlots, totalHeight, topPadding - 16, bottomPadding - 12);
    let slotCursor = 0;

    for (const mod of moduleNodes) {
      const pack = techsPorModuloExpandido.get(mod.id);
      if (!pack) continue;

      pack.exibidas.forEach((tech, tIdx) => {
        techNodes.push({
          id: `tech:${mod.id}:${tIdx}`,
          kind: 'tech',
          label: tech,
          moduleId: mod.id,
          x: colTechX,
          y: techYs[slotCursor++],
          radius: 7,
        });
      });

      if (pack.restante > 0) {
        techMoreNodes.push({
          id: `tech-more:${mod.id}`,
          kind: 'tech-more',
          moduleId: mod.id,
          moduleName: mod.name,
          remainingCount: pack.restante,
          totalCount: pack.total,
          x: colTechX,
          y: techYs[slotCursor++],
        });
      }
    }
  }

  // 4. Posiciona Coluna 2: Núcleo do Projeto
  const projectNode: ProjectNeuron = {
    id: 'project:core',
    kind: 'project',
    repoNome: base.repoNome,
    commitCurto: ficha.repo.commit.slice(0, 7),
    branch: ficha.repo.branch,
    x: colProjectX,
    y: totalHeight / 2,
    radius: 46,
    totalServices: todosServicos.length,
    totalModules: moduleNodes.length,
  };

  // 5. Posiciona Coluna 3: Categorias Ativas
  const categoriasOrdenadas = Array.from(mapaCategorias.values()).sort((a, b) =>
    a.rawKey.localeCompare(b.rawKey)
  );
  const catYs = distribuirY(categoriasOrdenadas.length, totalHeight, topPadding, bottomPadding);
  const categoryNodes: CategoryNeuron[] = categoriasOrdenadas.map((cat, idx) => {
    const meta = formatarCategoria(cat.rawKey);
    const radius = Math.min(28, Math.max(19, 17 + cat.serviceIds.length * 2.5));
    return {
      id: `cat:${cat.rawKey}`,
      kind: 'category',
      rawKey: cat.rawKey,
      label: meta.label,
      accentColor: meta.color,
      x: colCatX,
      y: catYs[idx],
      radius,
      serviceIds: cat.serviceIds,
      moduleIds: Array.from(cat.moduleIds),
      hasObsolete: cat.hasObsolete,
      allProvavel: cat.allProvavel,
    };
  });

  // 6. Posiciona Coluna 4: Serviços Externos (ordenados por categoria para reduzir cruzamento de sinapses!)
  const servicosOrdenados: Array<{ item: ServicoComStatus; serviceId: string; catKey: string }> =
    todosServicos
      .map((item, idx) => ({
        item,
        serviceId: `srv:${item.servico.id || item.servico.nome}:${idx}`,
        catKey: (item.servico.categoria || 'servicos').toLowerCase().trim(),
      }))
      .sort((a, b) => {
        const cmpCat = a.catKey.localeCompare(b.catKey);
        if (cmpCat !== 0) return cmpCat;
        if (a.item.obsoleto !== b.item.obsoleto) return a.item.obsoleto ? -1 : 1;
        return a.item.servico.nome.localeCompare(b.item.servico.nome);
      });

  const srvYs = distribuirY(servicosOrdenados.length, totalHeight, topPadding, bottomPadding);
  const serviceNodes: ServiceNeuron[] = servicosOrdenados.map(({ item, serviceId, catKey }, idx) => {
    const s = item.servico;
    const entradaCatalogo = encontrarEntradaCatalogo(s, catalogo);
    const variaveis = filtrarVariaveisDoServico(s, ficha.variaveis, catalogo);
    const sinaisCount = s.sinais.length;
    const peso = sinaisCount + variaveis.length;
    const radius = Math.min(32, Math.max(20, 18 + Math.round(Math.sqrt(Math.max(1, peso)) * 4)));

    return {
      id: serviceId,
      kind: 'service',
      servico: s,
      entradaCatalogo,
      obsoleto: item.obsoleto,
      mensagemObs: item.mensagemObs,
      categoryId: `cat:${catKey}`,
      moduleIds: servicoToModulos.get(serviceId) || ['mod:Raiz do Repositório'],
      variaveisCount: variaveis.length,
      sinaisCount,
      peso,
      x: colSrvX,
      y: srvYs[idx],
      radius,
    };
  });

  // 7. Monta Sinapses (Conexões entre colunas)
  const synapses: NeuralSynapse[] = [];

  // 7.1 Tech (Col 0) -> Module (Col 1)
  const modMapById = new Map(moduleNodes.map((m) => [m.id, m]));
  for (const tech of techNodes) {
    const mod = modMapById.get(tech.moduleId);
    if (!mod) continue;
    synapses.push({
      id: `syn:${tech.id}->${mod.id}`,
      fromId: tech.id,
      toId: mod.id,
      x1: tech.x + 70,
      y1: tech.y,
      x2: mod.x - mod.radius - 4,
      y2: mod.y,
      kind: 'modulo',
      weight: 1.4,
      detalhe: {
        de: tech.label,
        para: mod.name,
        rotulo: 'PACOTE LOCAL',
        descricao: `Pacote ou tecnologia interna "${tech.label}" detectada no módulo "${mod.name}".`,
        confianca: 'certo',
        obsoleto: false,
      },
    });
  }

  for (const more of techMoreNodes) {
    const mod = modMapById.get(more.moduleId);
    if (!mod) continue;
    synapses.push({
      id: `syn:${more.id}->${mod.id}`,
      fromId: more.id,
      toId: mod.id,
      x1: more.x + 70,
      y1: more.y,
      x2: mod.x - mod.radius - 4,
      y2: mod.y,
      kind: 'modulo',
      weight: 1.2,
      detalhe: {
        de: `+${more.remainingCount} tecnologias`,
        para: mod.name,
        rotulo: 'PACOTES',
        descricao: `Existem mais ${more.remainingCount} pacotes internos detectados em "${mod.name}".`,
        confianca: 'certo',
        obsoleto: false,
      },
    });
  }

  // 7.2 Module (Col 1) -> Project Core (Col 2)
  for (const mod of moduleNodes) {
    const kind: SynapseKind = mod.hasObsolete ? 'obsoleto' : 'modulo';
    const weight = Math.min(3.2, 1.6 + Math.sqrt(Math.max(1, mod.serviceIds.length + mod.techCount * 0.25)) * 0.5);
    synapses.push({
      id: `syn:${mod.id}->${projectNode.id}`,
      fromId: mod.id,
      toId: projectNode.id,
      x1: mod.x + mod.radius + 4,
      y1: mod.y,
      x2: projectNode.x - projectNode.radius - 4,
      y2: projectNode.y,
      kind,
      weight,
      detalhe: {
        de: mod.name,
        para: projectNode.repoNome,
        rotulo: mod.hasObsolete ? 'OBSOLETO' : 'MÓDULO',
        descricao: mod.hasObsolete
          ? `O módulo "${mod.name}" possui dependências externas com alerta de obsolescência.`
          : `O módulo "${mod.name}" compõe o projeto com ${mod.techCount} tecnologia(s) e ${mod.serviceIds.length} serviço(s) externo(s).`,
        confianca: 'certo',
        obsoleto: mod.hasObsolete,
      },
    });
  }

  // 7.3 Project Core (Col 2) -> Category (Col 3)
  const catMapById = new Map(categoryNodes.map((c) => [c.id, c]));
  for (const cat of categoryNodes) {
    const kind: SynapseKind = cat.hasObsolete
      ? 'obsoleto'
      : cat.allProvavel
      ? 'provavel'
      : 'certo';
    const weight = Math.min(3.5, 1.8 + cat.serviceIds.length * 0.45);
    synapses.push({
      id: `syn:${projectNode.id}->${cat.id}`,
      fromId: projectNode.id,
      toId: cat.id,
      x1: projectNode.x + projectNode.radius + 4,
      y1: projectNode.y,
      x2: cat.x - cat.radius - 4,
      y2: cat.y,
      kind,
      weight,
      detalhe: {
        de: projectNode.repoNome,
        para: cat.label,
        rotulo: cat.hasObsolete ? 'ALERTA' : cat.label.toUpperCase(),
        descricao: cat.hasObsolete
          ? `A camada de ${cat.label} contém ao menos um serviço usando pacote obsoleto ou descontinuado.`
          : `Agrupa ${cat.serviceIds.length} serviço(s) externo(s) da categoria ${cat.label} integrados ao projeto.`,
        confianca: cat.allProvavel ? 'provavel' : 'certo',
        obsoleto: cat.hasObsolete,
      },
    });
  }

  // 7.4 Category (Col 3) -> Service (Col 4)
  for (const srv of serviceNodes) {
    const cat = catMapById.get(srv.categoryId);
    if (!cat) continue;
    const kind: SynapseKind = srv.obsoleto
      ? 'obsoleto'
      : srv.servico.confianca === 'certo'
      ? 'certo'
      : 'provavel';
    const weight = Math.min(3.6, 1.8 + Math.sqrt(Math.max(1, srv.peso)) * 0.55);

    synapses.push({
      id: `syn:${cat.id}->${srv.id}`,
      fromId: cat.id,
      toId: srv.id,
      x1: cat.x + cat.radius + 4,
      y1: cat.y,
      x2: srv.x - srv.radius - 4,
      y2: srv.y,
      kind,
      weight,
      detalhe: {
        de: projectNode.repoNome,
        para: srv.servico.nome,
        rotulo: srv.obsoleto ? 'OBSOLETO' : (srv.servico.categoria || 'SERVIÇO').toUpperCase(),
        descricao: srv.obsoleto
          ? srv.mensagemObs ||
            `Atenção: A biblioteca utilizada para conexão com ${srv.servico.nome} está obsoleta/descontinuada.`
          : obterDescricaoConexao(srv.servico),
        confianca: srv.servico.confianca,
        obsoleto: srv.obsoleto,
      },
    });
  }

  const columns: NeuralColumnHeader[] = [];
  if (hasExpandedModules) {
    columns.push({
      key: 'techs',
      title: 'PACOTES INTERNOS',
      subtitle: `${techNodes.length} exibidos`,
      x: colTechX,
    });
  }
  columns.push(
    {
      key: 'modules',
      title: 'ENTRADA • MÓDULOS',
      subtitle: `${moduleNodes.length} diretório${moduleNodes.length !== 1 ? 's' : ''}`,
      x: colModX,
    },
    {
      key: 'project',
      title: 'NÚCLEO DO PROJETO',
      subtitle: ficha.repo.commit.slice(0, 7),
      x: colProjectX,
    },
    {
      key: 'categories',
      title: 'CAMADA • CATEGORIAS',
      subtitle: `${categoryNodes.length} ativa${categoryNodes.length !== 1 ? 's' : ''}`,
      x: colCatX,
    },
    {
      key: 'services',
      title: 'SAÍDA • SERVIÇOS',
      subtitle: `${serviceNodes.length} externo${serviceNodes.length !== 1 ? 's' : ''}`,
      x: colSrvX,
    }
  );

  return {
    width: totalWidth,
    height: totalHeight,
    columns,
    techNodes,
    techMoreNodes,
    moduleNodes,
    projectNode,
    categoryNodes,
    serviceNodes,
    synapses,
    subgruposMonorepo: base.subgruposMonorepo,
    hasAnyModules: moduleNodes.some((m) => m.techCount > 0),
    hasExpandedModules,
  };
}

/**
 * Calcula o conjunto de nós e sinapses ativados na propagação de sinal
 * quando o usuário passa o mouse ou seleciona um neurônio.
 */
export function calcularTrilhaAtivacao(
  activeNodeId: string | null,
  layout: NeuralGraphLayout
): { activeNodes: Set<string>; activeSynapses: Set<string> } | null {
  if (!activeNodeId) return null;

  const activeNodes = new Set<string>();
  const activeSynapses = new Set<string>();

  const addSynapseBetween = (a: string, b: string) => {
    for (const syn of layout.synapses) {
      if ((syn.fromId === a && syn.toId === b) || (syn.fromId === b && syn.toId === a)) {
        activeSynapses.add(syn.id);
      }
    }
  };

  // Caso 1: Nó de Serviço (Col 4) -> Categoria -> Núcleo -> Módulos reais de origem
  const srv = layout.serviceNodes.find((s) => s.id === activeNodeId);
  if (srv) {
    activeNodes.add(srv.id);
    activeNodes.add(srv.categoryId);
    activeNodes.add(layout.projectNode.id);
    addSynapseBetween(srv.categoryId, srv.id);
    addSynapseBetween(layout.projectNode.id, srv.categoryId);

    for (const modId of srv.moduleIds) {
      activeNodes.add(modId);
      addSynapseBetween(modId, layout.projectNode.id);
    }
    return { activeNodes, activeSynapses };
  }

  // Caso 2: Nó de Categoria (Col 3) -> Serviços da categoria + Núcleo + Módulos que usam a categoria
  const cat = layout.categoryNodes.find((c) => c.id === activeNodeId);
  if (cat) {
    activeNodes.add(cat.id);
    activeNodes.add(layout.projectNode.id);
    addSynapseBetween(layout.projectNode.id, cat.id);

    for (const srvId of cat.serviceIds) {
      activeNodes.add(srvId);
      addSynapseBetween(cat.id, srvId);
    }
    for (const modId of cat.moduleIds) {
      activeNodes.add(modId);
      addSynapseBetween(modId, layout.projectNode.id);
    }
    return { activeNodes, activeSynapses };
  }

  // Caso 3: Nó de Módulo (Col 1) -> Techs expandidas + Núcleo + Categorias/Serviços usados pelo módulo
  const mod = layout.moduleNodes.find((m) => m.id === activeNodeId);
  if (mod) {
    activeNodes.add(mod.id);
    activeNodes.add(layout.projectNode.id);
    addSynapseBetween(mod.id, layout.projectNode.id);

    for (const tech of layout.techNodes) {
      if (tech.moduleId === mod.id) {
        activeNodes.add(tech.id);
        addSynapseBetween(tech.id, mod.id);
      }
    }
    for (const more of layout.techMoreNodes) {
      if (more.moduleId === mod.id) {
        activeNodes.add(more.id);
        addSynapseBetween(more.id, mod.id);
      }
    }
    for (const catId of mod.categoryIds) {
      activeNodes.add(catId);
      addSynapseBetween(layout.projectNode.id, catId);
    }
    for (const srvId of mod.serviceIds) {
      const sNode = layout.serviceNodes.find((s) => s.id === srvId);
      if (sNode) {
        activeNodes.add(srvId);
        addSynapseBetween(sNode.categoryId, srvId);
      }
    }
    return { activeNodes, activeSynapses };
  }

  // Caso 4: Núcleo do Projeto (Col 2) -> ilumina toda a rede conectada
  if (activeNodeId === layout.projectNode.id) {
    activeNodes.add(layout.projectNode.id);
    for (const m of layout.moduleNodes) activeNodes.add(m.id);
    for (const c of layout.categoryNodes) activeNodes.add(c.id);
    for (const s of layout.serviceNodes) activeNodes.add(s.id);
    for (const t of layout.techNodes) activeNodes.add(t.id);
    for (const more of layout.techMoreNodes) activeNodes.add(more.id);
    for (const syn of layout.synapses) activeSynapses.add(syn.id);
    return { activeNodes, activeSynapses };
  }

  // Caso 5: Sub-nó de Tecnologia (Col 0) -> Módulo pai -> Núcleo
  const tech = layout.techNodes.find((t) => t.id === activeNodeId);
  if (tech) {
    activeNodes.add(tech.id);
    activeNodes.add(tech.moduleId);
    activeNodes.add(layout.projectNode.id);
    addSynapseBetween(tech.id, tech.moduleId);
    addSynapseBetween(tech.moduleId, layout.projectNode.id);
    return { activeNodes, activeSynapses };
  }

  return null;
}

/**
 * Gera o path de curva Bézier cúbica suave horizontal entre dois pontos.
 */
export function criarCurvaBezierHorizontal(
  x1: number,
  y1: number,
  x2: number,
  y2: number
): string {
  const dx = Math.abs(x2 - x1);
  const offset = Math.max(48, dx * 0.48);
  return `M ${x1} ${y1} C ${x1 + offset} ${y1}, ${x2 - offset} ${y2}, ${x2} ${y2}`;
}
