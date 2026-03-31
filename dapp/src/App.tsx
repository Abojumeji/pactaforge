import { useState, useCallback } from 'react';
import pactaforgeLogo from './assets/pactaforge-logo.jpeg';
import { ConnectButton, useCurrentAccount } from '@mysten/dapp-kit';
import { useDeliveryJobs, useBountyContracts, useTradeEscrows } from './hooks/useContracts';
import { ContractCard } from './components/ContractCard';
import { ContractDetailModal } from './components/ContractDetailModal';
import { PostDeliveryModal } from './components/PostDeliveryModal';
import { PostBountyModal } from './components/PostBountyModal';
import { ProposeTradeModal } from './components/ProposeTradeModal';
import type { AnyContract } from './types';

type Tab = 'delivery' | 'bounty' | 'trade';

interface Toast { id: number; message: string; type: 'info' | 'success' | 'error'; }
let toastCounter = 0;

const TAB_META = {
  delivery: {
    icon: '⚡',
    label: 'Delivery Jobs',
    desc: 'Post cargo runs. Payment is locked in escrow — released automatically when the courier delivers the required items on-chain.',
    postLabel: '+ Post Job',
    emptyIcon: '⚡',
    emptyTitle: 'No delivery jobs yet',
    emptyDesc: 'Be the first to post a cargo run.',
  },
  bounty: {
    icon: '🎯',
    label: 'Bounty Board',
    desc: 'Lock a reward on any target. The kill is proven by a game-server signed Killmail — no manual confirmation from the poster.',
    postLabel: '+ Post Bounty',
    emptyIcon: '🎯',
    emptyTitle: 'No bounties posted',
    emptyDesc: 'Post a kill contract and let the hunters come to you.',
  },
  trade: {
    icon: '⇄',
    label: 'Trade Escrow',
    desc: 'Trustless item swaps. Both parties lock assets atomically — neither can rug. Settlement is instant and on-chain.',
    postLabel: '+ Propose Trade',
    emptyIcon: '⇄',
    emptyTitle: 'No trades proposed',
    emptyDesc: 'Propose an atomic swap with any counterparty.',
  },
} as const;

export function App() {
  const account = useCurrentAccount();
  const [tab, setTab] = useState<Tab>('delivery');
  const [detailContract, setDetailContract] = useState<AnyContract | null>(null);
  const [showPostDelivery, setShowPostDelivery] = useState(false);
  const [showPostBounty, setShowPostBounty] = useState(false);
  const [showProposeTrade, setShowProposeTrade] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);

  const deliveryQuery = useDeliveryJobs();
  const bountyQuery = useBountyContracts();
  const tradeQuery = useTradeEscrows();

  function addToast(message: string, type: Toast['type'] = 'success') {
    const id = ++toastCounter;
    setToasts(t => [...t, { id, message, type }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 5000);
  }

  const refetchAll = useCallback(() => {
    deliveryQuery.refetch();
    bountyQuery.refetch();
    tradeQuery.refetch();
  }, [deliveryQuery, bountyQuery, tradeQuery]);

  function onSuccess(msg = 'Transaction confirmed!') {
    addToast(msg);
    refetchAll();
  }

  const deliveries = deliveryQuery.data ?? [];
  const bounties   = bountyQuery.data  ?? [];
  const trades     = tradeQuery.data   ?? [];

  const openDeliveries = deliveries.filter(c => c.status === 0).length;
  const openBounties   = bounties.filter(c => c.status === 0).length;
  const openTrades     = trades.filter(c => c.status === 0).length;
  const totalContracts = deliveries.length + bounties.length + trades.length;

  const currentItems: AnyContract[] =
    tab === 'delivery' ? deliveries : tab === 'bounty' ? bounties : trades;
  const currentQuery =
    tab === 'delivery' ? deliveryQuery : tab === 'bounty' ? bountyQuery : tradeQuery;
  const meta = TAB_META[tab];

  function openPostModal() {
    if (tab === 'delivery') setShowPostDelivery(true);
    else if (tab === 'bounty') setShowPostBounty(true);
    else setShowProposeTrade(true);
  }

  return (
    <>
      {/* ── Header ── */}
      <header className="header">
        <div className="header-inner">
          <div className="logo">
            <img src={pactaforgeLogo} alt="PactaForge" style={{ height: '40px', width: '40px', objectFit: 'cover', borderRadius: '6px' }} />
            <span className="logo-name">PactaForge</span>
            <span className="logo-badge">EVE × SUI</span>
          </div>
          <nav className="nav">
            {(['delivery', 'bounty', 'trade'] as Tab[]).map(t => (
              <button
                key={t}
                className={`nav-tab ${tab === t ? 'active' : ''}`}
                onClick={() => setTab(t)}
              >
                {TAB_META[t].icon} {TAB_META[t].label}
              </button>
            ))}
          </nav>
          <div className="header-right">
            <span className="network-chip">● Stillness</span>
            <ConnectButton />
          </div>
        </div>
      </header>

      <main className="main">
        {/* ── Stats ── */}
        <div className="stats-bar">
          <div className="stat-card" style={{ '--stat-color': 'var(--primary)' } as React.CSSProperties}>
            <div className="stat-label">Open Deliveries</div>
            <div className="stat-value orange">{openDeliveries}</div>
          </div>
          <div className="stat-card" style={{ '--stat-color': 'var(--danger)' } as React.CSSProperties}>
            <div className="stat-label">Open Bounties</div>
            <div className="stat-value" style={{ color: 'var(--danger)' }}>{openBounties}</div>
          </div>
          <div className="stat-card" style={{ '--stat-color': 'var(--blue)' } as React.CSSProperties}>
            <div className="stat-label">Open Trades</div>
            <div className="stat-value blue">{openTrades}</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Total Contracts</div>
            <div className="stat-value">{totalContracts}</div>
          </div>
        </div>

        {/* ── Section header ── */}
        <div className="section-header">
          <div>
            <div className="section-title">{meta.icon} {meta.label}</div>
            <div className="section-desc">{meta.desc}</div>
          </div>
          {account && (
            <button className="btn btn-primary" onClick={openPostModal}>
              {meta.postLabel}
            </button>
          )}
        </div>

        {/* ── Contract grid ── */}
        <div className="contract-grid">
          {currentQuery.isPending && (
            <div className="loading-grid">
              {[1, 2, 3].map(i => <div className="skeleton" key={i} />)}
            </div>
          )}

          {currentQuery.isError && (
            <div className="empty-state">
              <span className="empty-icon">⚠</span>
              <div className="empty-title">Failed to load</div>
              <div className="empty-sub">Check your connection and try refreshing.</div>
            </div>
          )}

          {!currentQuery.isPending && !currentQuery.isError && currentItems.length === 0 && (
            <div className="empty-state">
              <span className="empty-icon">{meta.emptyIcon}</span>
              <div className="empty-title">{meta.emptyTitle}</div>
              <div className="empty-sub">
                {account ? (
                  <>
                    <span className="empty-link" onClick={openPostModal}>
                      {meta.emptyDesc}
                    </span>
                  </>
                ) : (
                  <>{meta.emptyDesc} Connect your wallet to post one.</>
                )}
              </div>
            </div>
          )}

          {currentItems.map(contract => (
            <ContractCard
              key={contract.id}
              contract={contract}
              onClick={() => setDetailContract(contract)}
            />
          ))}
        </div>
      </main>

      {/* ── Modals ── */}
      {detailContract && (
        <ContractDetailModal
          contract={detailContract}
          onClose={() => setDetailContract(null)}
          onRefresh={() => onSuccess('Transaction confirmed!')}
        />
      )}
      {showPostDelivery && (
        <PostDeliveryModal
          onClose={() => setShowPostDelivery(false)}
          onSuccess={() => onSuccess('Delivery job posted!')}
        />
      )}
      {showPostBounty && (
        <PostBountyModal
          onClose={() => setShowPostBounty(false)}
          onSuccess={() => onSuccess('Bounty posted!')}
        />
      )}
      {showProposeTrade && (
        <ProposeTradeModal
          onClose={() => setShowProposeTrade(false)}
          onSuccess={() => onSuccess('Trade proposed!')}
        />
      )}

      {/* ── Toasts ── */}
      <div className="toast-container">
        {toasts.map(t => (
          <div key={t.id} className={`toast toast-${t.type}`}>{t.message}</div>
        ))}
      </div>
    </>
  );
}
