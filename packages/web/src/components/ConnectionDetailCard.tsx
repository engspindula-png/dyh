import React from 'react';
import type { ConexaoDetalheInfo } from '../types.js';

interface ConnectionDetailCardProps {
  conexao: ConexaoDetalheInfo;
  aoFechar: () => void;
}

/**
 * Camada 4: Card flutuante exibido ao clicar em uma conexão do mapa.
 */
export const ConnectionDetailCard: React.FC<ConnectionDetailCardProps> = ({
  conexao,
  aoFechar,
}) => {
  return (
    <div className="floating-connection-overlay" role="dialog" aria-label="Detalhes da Conexão">
      <button
        className="floating-close-btn"
        onClick={aoFechar}
        aria-label="Fechar detalhes da conexão"
      >
        &times;
      </button>
      <div className="floating-title">
        <span style={{ color: conexao.obsoleto ? '#ef4444' : '#60a5fa' }}>➔</span>
        <span>
          {conexao.de} &rarr; {conexao.para}
        </span>
      </div>
      <p className="floating-desc">&ldquo;{conexao.descricao}&rdquo;</p>
      <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
        <span
          className="floating-meta-badge"
          style={{
            backgroundColor: conexao.obsoleto
              ? 'rgba(239, 68, 68, 0.2)'
              : conexao.confianca === 'certo'
              ? 'rgba(16, 185, 129, 0.2)'
              : 'rgba(245, 158, 11, 0.2)',
            color: conexao.obsoleto
              ? '#ef4444'
              : conexao.confianca === 'certo'
              ? '#10b981'
              : '#f59e0b',
            border: `1px solid ${
              conexao.obsoleto
                ? 'rgba(239, 68, 68, 0.4)'
                : conexao.confianca === 'certo'
                ? 'rgba(16, 185, 129, 0.4)'
                : 'rgba(245, 158, 11, 0.4)'
            }`,
          }}
        >
          {conexao.obsoleto
            ? 'ALERTA: OBSOLETO'
            : `CONFIANÇA: ${conexao.confianca.toUpperCase()}`}
        </span>
      </div>
    </div>
  );
};
