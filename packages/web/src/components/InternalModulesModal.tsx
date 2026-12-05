import React from 'react';
import type { ServicoFicha } from '../types.js';
import type { SubgrupoMonorepo } from '../graph/buildArchitectureGraph.js';

interface InternalModulesModalProps {
  subgruposMonorepo: Record<string, SubgrupoMonorepo>;
  aoFechar: () => void;
  aoSelecionarServico?: (servico: ServicoFicha) => void;
}

/**
 * Camada 3: Modal de expansão de módulos internos e subgrupos de monorepo.
 */
export const InternalModulesModal: React.FC<InternalModulesModalProps> = ({
  subgruposMonorepo,
  aoFechar,
  aoSelecionarServico,
}) => {
  return (
    <div
      className="modal-overlay"
      onClick={aoFechar}
      role="dialog"
      aria-modal="true"
    >
      <div className="modal-content" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title">
            <span>📦</span>
            <span>Camada 3: Expansão de Módulos Internos</span>
          </div>
          <button
            className="floating-close-btn"
            style={{ position: 'static' }}
            onClick={aoFechar}
            aria-label="Fechar modal de módulos internos"
          >
            &times;
          </button>
        </div>

        <div className="modal-body">
          <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
            Detalhamento dos pacotes locais, tecnologias internas e serviços agrupados por pasta ou workspace do repositório:
          </p>

          {Object.entries(subgruposMonorepo).map(([subgrupo, dados], sIdx) => (
            <div key={sIdx} className="subgroup-card">
              <div className="subgroup-title">
                <span>📁 {subgrupo}</span>
                <span style={{ fontSize: '11px', color: 'var(--text-dim)', fontWeight: 400 }}>
                  {dados.servicos.length} serviço(s) &bull; {dados.tecnologias.length} tecnologia(s)
                </span>
              </div>

              {dados.servicos.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <span style={{ fontSize: '11px', color: 'var(--text-dim)', fontWeight: 600 }}>
                    Serviços Externos no Subgrupo:
                  </span>
                  {dados.servicos.map((serv, servIdx) => (
                    <div
                      key={servIdx}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        backgroundColor: 'rgba(0, 0, 0, 0.25)',
                        padding: '8px 12px',
                        borderRadius: '6px',
                        border: '1px solid var(--border-color)',
                      }}
                    >
                      <div>
                        <strong style={{ fontSize: '13px', color: '#fff' }}>{serv.nome}</strong>
                        <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginLeft: '8px' }}>
                          ({serv.categoria})
                        </span>
                      </div>
                      <button
                        onClick={() => {
                          aoFechar();
                          if (aoSelecionarServico) {
                            aoSelecionarServico(serv);
                          }
                        }}
                        style={{
                          backgroundColor: 'rgba(59, 130, 246, 0.2)',
                          color: '#93c5fd',
                          border: '1px solid rgba(59, 130, 246, 0.3)',
                          padding: '4px 8px',
                          borderRadius: '4px',
                          fontSize: '11px',
                          cursor: 'pointer',
                          fontWeight: 600,
                        }}
                      >
                        Ver detalhes ↗
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {dados.tecnologias.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginTop: '4px' }}>
                  <span style={{ fontSize: '11px', color: 'var(--text-dim)', fontWeight: 600 }}>
                    Pacotes e Bibliotecas:
                  </span>
                  <div className="tech-tags-grid">
                    {dados.tecnologias.map((tech, tIdx) => (
                      <span key={tIdx} className="tech-tag">
                        {tech}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
