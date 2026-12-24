'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { isTractionUIEnabled } from '@/lib/flags';
import TractionComingSoon from '@/components/TractionComingSoon';
import PerformanceTimeline from '@/components/traction/PerformanceTimeline';
import FeatureLock from '@/components/FeatureLock'; // New import
import { getTier, PricingTier, canAccessTraction } from '@/lib/pricing'; // New import
import { config } from '@/lib/config'; // New import
import './traction.css';

// Using a Client Component wrapper to handle the feature flag + DOM safely
export default function TractionReceiptPage() {
    const router = useRouter();
    const readOnly = false;
    const [enabled, setEnabled] = useState<boolean | null>(null);
    const [selectedResponse, setSelectedResponse] = useState<any>(null);
    const [signals, setSignals] = useState<any[]>([]);
    const [logs, setLogs] = useState<any[]>([]);
    const [tokens, setTokens] = useState<any[]>([]);

    const [record, setRecord] = useState<any>(null);
    const [recordId, setRecordId] = useState<string | null>(null);
    const [ownerToken, setOwnerToken] = useState<string>('');
    const [recordTokens, setRecordTokens] = useState<Record<string, string>>({});

    // Tier Gating State
    const [currentTier, setCurrentTier] = useState<PricingTier>(PricingTier.GENESIS);
    const [accessGranted, setAccessGranted] = useState(true);

    // Share State
    const [showShareInput, setShowShareInput] = useState(false);
    const [shareEmail, setShareEmail] = useState('');
    const [shareLoading, setShareLoading] = useState(false);

    // ... (rest of state code) ...

    // Fetch Record Data
    // Fetch Signals & Logs (Polling)
    const fetchSignals = React.useCallback(() => {
        if (!recordId) return;
        const headers: HeadersInit = ownerToken ? { 'x-owner-token': ownerToken } : {};
        fetch(`/api/traction/signals?record_id=${encodeURIComponent(recordId)}`, { headers })
            .then(res => res.json())
            .then(data => {
                if (data.signals) setSignals(data.signals);
                if (data.logs) setLogs(data.logs);
            })
            .catch(err => console.error("Failed to load signals", err));
    }, [recordId, ownerToken]);

    useEffect(() => {
        if (typeof window !== 'undefined') {
            const params = new URLSearchParams(window.location.search);
            const rid = params.get('record_id');
            const urlToken = params.get('t') || '';
            setRecordId(rid);

            let map: Record<string, string> = {};
            try {
                const raw = localStorage.getItem('pot_my_record_tokens');
                if (raw) {
                    const parsed = JSON.parse(raw);
                    if (parsed && typeof parsed === 'object') map = parsed;
                }
            } catch (e) {
                console.error("Failed to read local record tokens", e);
            }
            if (rid && urlToken) {
                map[rid] = urlToken;
                try { localStorage.setItem('pot_my_record_tokens', JSON.stringify(map)); } catch { }
            }
            setRecordTokens(map);
            setOwnerToken(urlToken || (rid ? map[rid] || '' : ''));
        }
    }, []);

    // Fetch Record Data
    // List State
    const [recentRecords, setRecentRecords] = useState<any[]>([]);

    useEffect(() => {
        if (!isTractionUIEnabled()) return;
        if (!recordId) {
            // Load list strictly for records whose owner tokens are stored locally
            const entries = Object.entries(recordTokens).map(([id, t]) => ({ id, t }));
            if (entries.length === 0) {
                setRecentRecords([]);
                return;
            }

            fetch('/api/traction/list', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ entries }),
            })
                .then(res => res.json())
                .then(data => {
                    if (data.records) setRecentRecords(data.records);
                })
                .catch(err => console.error(err));
            return;
        }

        const headers: HeadersInit = ownerToken ? { 'x-owner-token': ownerToken } : {};
        // Fetch Record Details
        fetch(`/api/traction/record?record_id=${encodeURIComponent(recordId)}`, { headers })
            .then(res => res.json())
            .then(data => {
                if (data.record) {
                    setRecord(data.record);

                    // --- Pricing Logic Start ---
                    const tier = getTier(data.record.record_class);
                    setCurrentTier(tier);

                    // If dashboard is requested but user is below tier, LOCK IT
                    if (!canAccessTraction(tier)) {
                        setAccessGranted(false);
                    } else {
                        setAccessGranted(true);
                    }
                }
            })
            .catch(err => console.error("Failed to load record", err));

        // Fetch Signals & Logs (Polling)
        fetchSignals();
        const interval = setInterval(fetchSignals, 5000); // Polling logs every 5s
        return () => clearInterval(interval);
    }, [recordId, ownerToken, recordTokens, fetchSignals]);


    useEffect(() => {
        setEnabled(isTractionUIEnabled());
    }, []);

    // Theme is now isolated to this component tree, preventing leaks to other pages
    const [theme, setTheme] = useState<'dark' | 'light'>('dark');

    useEffect(() => {
        const saved = localStorage.getItem('pot-traction-theme') as 'dark' | 'light';
        if (saved) setTheme(saved);
    }, []);

    useEffect(() => {
        localStorage.setItem('pot-traction-theme', theme);
    }, [theme]);

    if (enabled === null) return null;
    if (!enabled) return <TractionComingSoon />;

    // --- LOCK UI ---
    if (recordId && !accessGranted) {
        return (
            <div className="traction-body" data-theme={theme}>
                <FeatureLock
                    tierRequired={PricingTier.MINTED}
                    currentTier={currentTier}
                    featureName="Traction Dashboard"
                    description="Verified signals, valuation tracking, and timeline analytics."
                />

                {/* Content underneath (blurred dynamically by FeatureLock) */}
                <div className="traction-wrap" style={{ pointerEvents: "none", userSelect: "none" }}>
                    {/* Topbar */}
                    <div className="traction-topbar">
                        <div className="traction-brand">
                            <div className="traction-mark" aria-hidden="true"></div>
                            <div>
                                <h1 className="traction-title" style={{ fontSize: '14px', margin: 0 }}>
                                    Proof-of-Thought <span style={{ opacity: 0.75 }}>/ Traction</span>
                                </h1>
                                <small style={{ color: 'var(--muted)', fontWeight: 500 }}>
                                    What the creator sees after recipients respond.
                                </small>
                            </div>
                        </div>
                        <div className="traction-pillrow">
                            <div className="traction-pill">
                                <span className="traction-dot"></span> Record is sealed
                            </div>
                        </div>
                    </div >

                    <div className="traction-hero" style={{ marginTop: 20 }}>
                        {/* Main Card */}
                        <div className="traction-card">
                            <div className="traction-pad">
                                <div className="traction-kicker">Genesis Record</div>
                                <div className="traction-title">
                                    {record?.registry_no ? `R-${String(record.registry_no).padStart(16, '0')}` : "R-..."} — “{record?.title || "Untitled"}”
                                </div>
                                <p className="traction-sub">
                                    This page aggregates third-party responses as <b>signals</b> attached to the sealed record (without exposing sealed bytes).
                                </p>

                                <div className="traction-row">
                                    <div className="traction-chip"><b>Sealed</b> {record?.created_at ? new Date(record.created_at).toLocaleDateString() : "..."}</div>
                                    <div className="traction-chip"><b>Hash</b> {record?.content_hash ? (record.content_hash.substring(0, 8) + '…' + record.content_hash.substring(record.content_hash.length - 8)) : "..."}</div>
                                    <div className="traction-chip"><b>Disclosure</b> handle-only</div>
                                    <div className="traction-chip"><b>Acks</b> 12</div>
                                    <div className="traction-chip"><b>Valuations</b> 4</div>
                                </div>

                                <div className="traction-ctaRow">
                                    <button className="traction-btn primary">Request acknowledgement</button>
                                    <button className="traction-btn">Export proof bundle</button>
                                    <button className="traction-btn ghost">Copy verifier link</button>
                                    <button className="traction-btn ghost">Public Ledger</button>
                                    <button className="traction-btn ghost">Create Chain PDF</button>
                                </div>

                                {/* Metrics - Mocked for Visual Completeness */}
                                <div className="traction-metrics">
                                    <div className="traction-mBox">
                                        <div className="traction-mLbl">Signal Score (Beta)</div>
                                        <div className="traction-mVal" id="sigScore">
                                            32 <small>/ 100</small>
                                        </div>
                                        <div className="traction-bar" aria-hidden="true">
                                            <i style={{ width: '32%' }}></i>
                                        </div>
                                        <div className="traction-hint">Growth metric. +1/Ack, +5/Valuation.</div>
                                    </div>

                                    <div className="traction-mBox">
                                        <div className="traction-mLbl">Avg. Valuation Estimate</div>
                                        <div className="traction-mVal">
                                            $2.5M <small>(4 signals)</small>
                                        </div>
                                        <div className="traction-bar" aria-hidden="true">
                                            <i style={{ width: '45%' }}></i>
                                        </div>
                                        <div className="traction-hint">Signal only. Not rights. Not ownership. Not an offer.</div>
                                    </div>

                                    <div className="traction-mBox">
                                        <div className="traction-mLbl">Total Responses</div>
                                        <div className="traction-mVal">
                                            16 <small>(All types)</small>
                                        </div>
                                        <div className="traction-bar" aria-hidden="true">
                                            <i style={{ width: '100%' }}></i>
                                        </div>
                                        <div className="traction-hint">V1: A / B / C based on invitee verification + role tag.</div>
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Sidebar */}
                        <div className="traction-card traction-side">
                            <div className="traction-pad">
                                <div className="traction-kicker">Quick context</div>

                                <div className="item">
                                    <h3>What’s recorded</h3>
                                    <p>Append-only entries: timestamp, responder identity (or pseudonym), response type, and optional note.</p>
                                </div>

                                <div className="item">
                                    <h3>Response types</h3>
                                    <div className="traction-tagRow" style={{ marginTop: '8px' }}>
                                        <span className="traction-tag good">Acknowledgement</span>
                                        <span className="traction-tag warn">Valuation</span>
                                        <span className="traction-tag">Feedback (optional)</span>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Timeline - Mocked */}
                    <div className="traction-fullRow">
                        <PerformanceTimeline
                            signals={[
                                { created_at: new Date(Date.now() - 86400000 * 5).toISOString(), type: 'ack', id: '1' },
                                { created_at: new Date(Date.now() - 86400000 * 3).toISOString(), type: 'valuation', val_exact: 1000000, id: '2' },
                                { created_at: new Date(Date.now() - 86400000 * 1).toISOString(), type: 'ack', id: '3' },
                            ]}
                            recordCreated={new Date(Date.now() - 86400000 * 7).toISOString()}
                        />
                    </div>

                    {/* Responses & Activity Log (Mirroring full view structure) */}
                    <div className="traction-grid">
                        <div className="traction-card">
                            <div className="traction-pad">
                                <div className="traction-kicker">Responses</div>
                                <div className="traction-title" style={{ fontSize: '15px' }}>Acknowledgements and valuations attached to this record</div>
                                <div className="traction-sub" style={{ marginBottom: '10px' }}>Click a row to view details.</div>

                                <div style={{ overflow: 'hidden', borderRadius: '14px', border: '1px solid rgba(255,255,255,.08)', background: 'rgba(0,0,0,.14)' }}>
                                    <table className="traction-table" role="table">
                                        <thead>
                                            <tr>
                                                <th style={{ width: '38%' }}>Responder</th>
                                                <th style={{ width: '22%' }}>Signal</th>
                                                <th style={{ width: '18%' }}>When</th>
                                                <th style={{ width: '22%' }}>Notes</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {[1, 2, 3].map((i) => (
                                                <tr key={i}>
                                                    <td>
                                                        <div className="traction-person">
                                                            <div className="traction-avatar" style={{ filter: "blur(4px)" }}>?</div>
                                                            <div>
                                                                <p className="traction-pname" style={{ filter: "blur(4px)" }}>Investor Name</p>
                                                                <div className="traction-pmeta">Invitee</div>
                                                            </div>
                                                        </div>
                                                    </td>
                                                    <td>
                                                        <div className="traction-tagRow">
                                                            <span className={`traction-tag ${i === 2 ? 'warn' : 'good'}`}>
                                                                {i === 2 ? 'Valuation' : 'Acknowledged'}
                                                            </span>
                                                        </div>
                                                    </td>
                                                    <td className="traction-pmeta">Recently</td>
                                                    <td className="traction-pmeta" style={{ filter: "blur(4px)" }}>This is a private note...</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        </div>
                        <div className="traction-card">
                            <div className="traction-pad">
                                <div className="traction-kicker">Activity log</div>
                                <div className="traction-title" style={{ fontSize: '15px' }}>Recent Activity</div>
                                <div className="traction-side" style={{ maxHeight: '400px', overflowY: 'hidden' }}>
                                    <div className="item">
                                        <h3>Viewed by Investor</h3>
                                        <p>IP: 192.168.1.1 (San Francisco, CA)</p>
                                        <p className="traction-pmeta">Just now</p>
                                    </div>
                                    <div className="item">
                                        <h3>Invite sent</h3>
                                        <p>To: angel@example.com (Investor)</p>
                                        <p className="traction-pmeta">2 hours ago</p>
                                    </div>
                                    <div className="item">
                                        <h3>Sealed</h3>
                                        <p>Canonical bytes generated + trusted timestamp bound.</p>
                                        <p className="traction-pmeta">Yesterday</p>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        );
    }

    // Handlers
    // Handlers
    const handleShareLink = async () => {
        if (!shareEmail) return;
        setShareLoading(true);
        // Mock delay
        await new Promise(r => setTimeout(r, 800));
        setShareLoading(false);
        setShowShareInput(false);
        setShareEmail('');
        alert(`Invite sent to ${shareEmail}`);
    };

    const toggleTheme = () => setTheme(t => t === 'dark' ? 'light' : 'dark');

    return (
        <div className="traction-body" data-theme={theme}>
            <div className="traction-wrap">
                {/* Topbar */}
                <div className="traction-topbar">
                    <div className="traction-brand">
                        <div className="traction-mark" aria-hidden="true"></div>
                        <div>
                            <h1 className="traction-title" style={{ fontSize: '14px', margin: 0 }}>
                                Proof-of-Thought <span style={{ opacity: 0.75 }}>/ Traction</span>
                            </h1>
                            <small style={{ color: 'var(--muted)', fontWeight: 500 }}>
                                {currentTier === PricingTier.GENESIS ? "Upgrade to view signals." : "What the creator sees after recipients respond."}
                            </small>
                        </div>
                    </div>
                    <div className="traction-pillrow">
                        <button
                            onClick={toggleTheme}

                            className="traction-btn ghost"
                            style={{ padding: '4px 8px', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '6px' }}
                            title="Toggle Day/Night Mode"
                        >
                            {theme === 'dark' ? '☀️ Day' : '🌙 Night'}
                        </button>
                        <div className="traction-pill">
                            <span className="traction-dot"></span> Record is sealed
                        </div>
                        <div className="traction-pill">
                            <span className="traction-dot warn"></span> Ledger anchor pending
                        </div>
                    </div>
                </div >

                {/* If no record ID, show list */}
                {!recordId && (
                    <div className="traction-card">
                        <div className="traction-pad">
                            <div className="traction-kicker">My Records</div>
                            <div className="traction-title">Recent Proofs</div>
                            <p className="traction-sub">Select a record to view traction signals.</p>

                            <div style={{ marginTop: '20px', display: 'grid', gap: '10px' }}>
                                {recentRecords.map(r => (
                                    <div key={r.id} onClick={() => {
                                        const tok = recordTokens[r.id] || '';
                                        const qs = tok ? `&t=${encodeURIComponent(tok)}` : '';
                                        window.location.href = `/traction?record_id=${encodeURIComponent(r.id)}${qs}`;
                                    }} style={{
                                        padding: '16px',
                                        borderRadius: '8px',
                                        background: 'rgba(255,255,255,0.04)',
                                        cursor: 'pointer',
                                        border: '1px solid transparent',
                                    }}
                                        onMouseOver={e => e.currentTarget.style.borderColor = 'var(--text)'}
                                        onMouseOut={e => e.currentTarget.style.borderColor = 'transparent'}
                                    >
                                        <div style={{ fontWeight: 600, fontSize: '15px' }}>{r.title}</div>
                                        <div className="traction-mono" style={{ fontSize: '12px', opacity: 0.6, marginTop: '4px' }}>
                                            {r.registry_no ? `R-${String(r.registry_no).padStart(16, '0')}` : "R-..."} · {new Date(r.created_at).toLocaleDateString()}
                                        </div>
                                    </div>
                                ))}
                                {recentRecords.length === 0 && <div style={{ opacity: 0.6 }}>No records found.</div>}
                            </div>
                        </div>
                    </div>
                )}

                {recordId && (
                    <>
                        <div className="traction-hero">
                            {/* Main Card */}
                            <div className="traction-card">
                                <div className="traction-pad">
                                    <div className="traction-kicker">Genesis Record</div>
                                    <div className="traction-title">
                                        {record?.registry_no ? `R-${String(record.registry_no).padStart(16, '0')}` : "R-..."} — “{record?.title || "Untitled"}”
                                    </div>
                                    <p className="traction-sub">
                                        This page aggregates third-party responses as <b>signals</b> attached to the sealed record (without exposing sealed bytes).
                                    </p>

                                    <div className="traction-row">
                                        <div className="traction-chip"><b>Sealed</b> {record?.created_at ? new Date(record.created_at).toLocaleString() : "Loading..."}</div>
                                        <div className="traction-chip"><b>Hash</b> {record?.content_hash ? (record.content_hash.substring(0, 8) + '…' + record.content_hash.substring(record.content_hash.length - 8)) : "..."}</div>
                                        <div className="traction-chip"><b>Disclosure</b> handle-only</div>
                                        <div className="traction-chip"><b>Acks</b> {signals.filter(s => s.type === 'ack').length}</div>
                                        <div className="traction-chip"><b>Valuations</b> {signals.filter(s => s.type === 'valuation').length}</div>
                                    </div>

                                    {!readOnly && (
                                        <div className="traction-ctaRow">
                                            <button className="traction-btn primary" onClick={() => router.push(`/ack/invite?record_id=${encodeURIComponent(recordId)}${ownerToken ? `&t=${encodeURIComponent(ownerToken)}` : ''}`)}>Request acknowledgement</button>
                                            <button className="traction-btn" onClick={() => window.open(`/api/download/${encodeURIComponent(recordId)}?t=${encodeURIComponent(ownerToken)}`, '_blank')}>Export proof bundle</button>
                                            <button className="traction-btn ghost" onClick={() => {
                                                const url = `${window.location.origin}/v/${record?.registry_no ? `R-${String(record.registry_no).padStart(16, '0')}` : ""}?d=1`;
                                                navigator.clipboard.writeText(url);
                                                alert("Verifier link copied to clipboard!");
                                            }}>Copy verifier link</button>
                                            {/* Test Reset Button - Hidden for Prod
                                            <button
                                                className="traction-btn ghost"
                                                style={{ color: '#ff4444', fontWeight: 600, border: '1px solid #ff4444' }}
                                                onClick={async () => {
                                                    if (confirm("Confirm: Clear all test signals for this record?")) {
                                                        await fetch(`/api/traction/reset?record_id=${recordId}`, { method: 'DELETE' });
                                                        fetchSignals(); 
                                                    }
                                                }}
                                            >
                                                Reset (Test)
                                            </button>
                                            */}
                                        </div>
                                    )}

                                    {/* Metrics */}
                                    <div className="traction-metrics">
                                        <div className="traction-mBox">
                                            <div className="traction-mLbl">Signal Score (Beta)</div>
                                            <div className="traction-mVal" id="sigScore">
                                                {/* Score: 1 pt per signal + 4 bonus for valuation */}
                                                {Math.min(100, signals.reduce((acc, s) => acc + 1 + (s.type === 'ack_value' ? 4 : 0), 0))} <small>/ 100</small>
                                            </div>
                                            <div className="traction-bar" aria-hidden="true">
                                                <i style={{ width: `${Math.min(100, signals.reduce((acc, s) => acc + 1 + (s.type === 'ack_value' ? 4 : 0), 0))}%` }}></i>
                                            </div>
                                            <div className="traction-hint">Growth metric. +1/Ack, +5/Valuation.</div>
                                        </div>

                                        <div className="traction-mBox">
                                            <div className="traction-mLbl">Avg. Valuation Estimate</div>
                                            <div className="traction-mVal">
                                                {(() => {
                                                    const parseVal = (b: string) => {
                                                        const s = b.toLowerCase().replace(/,/g, '');

                                                        // Handle standard buckets first (fast path)
                                                        if (s === '$0') return 0;
                                                        if (s.includes('$1–$99')) return 50;
                                                        if (s.includes('$100–$999')) return 500;
                                                        if (s.includes('$1k–')) return 5000;
                                                        if (s.includes('$10k–')) return 55000;
                                                        if (s.includes('$100k–')) return 550000;
                                                        if (s.includes('$1m+')) return 1500000;

                                                        // Handle custom inputs (e.g. "3M", "10k-50k")
                                                        // Regex to find all number-suffix pairs
                                                        const matches = [...s.matchAll(/(\d+(?:\.\d+)?)\s*([kmb])?/g)];

                                                        if (matches.length === 0) return 0;

                                                        const values = matches.map(m => {
                                                            let val = parseFloat(m[1]);
                                                            const suffix = m[2];
                                                            if (suffix === 'k') val *= 1_000;
                                                            else if (suffix === 'm') val *= 1_000_000;
                                                            else if (suffix === 'b') val *= 1_000_000_000;
                                                            return val;
                                                        });

                                                        // Average them
                                                        const total = values.reduce((acc, v) => acc + v, 0);
                                                        return Math.round(total / values.length);
                                                    };

                                                    const vals = signals
                                                        .filter(s => s.type === 'ack_value' && (s.val_bucket || s.val_exact))
                                                        .map(s => parseVal(s.val_exact || s.val_bucket)); // No sort needed for average

                                                    if (vals.length === 0) return <>— <small>(No data)</small></>;

                                                    // Calculate Average (Mean) instead of Median
                                                    const total = vals.reduce((acc, v) => acc + v, 0);
                                                    const avg = total / vals.length;

                                                    const formatted = avg >= 1000000
                                                        ? `$${(avg / 1000000).toFixed(1)}M`
                                                        : avg >= 1000
                                                            ? `$${(avg / 1000).toFixed(0)}k`
                                                            : `$${avg.toFixed(0)}`;

                                                    return (
                                                        <>
                                                            {formatted} <small>({vals.length} signals)</small>
                                                        </>
                                                    );
                                                })()}
                                            </div>
                                            <div className="traction-bar" aria-hidden="true">
                                                <i style={{ width: '44%' }}></i>
                                            </div>
                                            <div className="traction-hint">Signal only. Not rights. Not ownership. Not an offer.</div>
                                        </div>

                                        <div className="traction-mBox">
                                            <div className="traction-mLbl">Total Responses</div>
                                            <div className="traction-mVal">
                                                {signals.length} <small>(All types)</small>
                                            </div>
                                            <div className="traction-bar" aria-hidden="true">
                                                <i style={{ width: '100%' }}></i>
                                            </div>
                                            <div className="traction-hint">V1: A / B / C based on invitee verification + role tag.</div>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Sidebar */}
                            <div className="traction-card traction-side">
                                <div className="traction-pad">
                                    <div className="traction-kicker">Quick context</div>

                                    <div className="item">
                                        <h3>What’s recorded</h3>
                                        <p>Append-only entries: timestamp, responder identity (or pseudonym), response type, and optional note.</p>
                                    </div>

                                    <div className="item">
                                        <h3>Response types</h3>
                                        <div className="traction-tagRow" style={{ marginTop: '8px' }}>
                                            <span className="traction-tag good">Acknowledgement</span>
                                            <span className="traction-tag warn">Valuation</span>
                                            <span className="traction-tag">Feedback (optional)</span>
                                        </div>
                                    </div>

                                    <div className="item">
                                        <h3>Public verifier (optional)</h3>
                                        <p>Share a short verifier handle that reveals only what you choose.</p>
                                        <div style={{ marginTop: '8px' }}>
                                            <code style={{ display: 'block', padding: '8px', background: 'rgba(255,255,255,0.05)', borderRadius: '6px', fontSize: '11px', marginBottom: '8px', wordBreak: 'break-all' }}>
                                                {typeof window !== 'undefined'
                                                    ? `${window.location.origin}/v/${record?.registry_no ? `R-${String(record.registry_no).padStart(16, '0')}` : "..."}?d=1`
                                                    : "..."}
                                            </code>

                                            {/* Share Controls */}
                                            {!showShareInput ? (
                                                <div className="traction-ctaRow" style={{ marginTop: '0', gap: '4px' }}>
                                                    <button
                                                        className="traction-btn ghost"
                                                        style={{ fontSize: '11px', padding: '4px 8px' }}
                                                        onClick={() => {
                                                            const url = `${window.location.origin}/v/${record?.registry_no ? `R-${String(record.registry_no).padStart(16, '0')}` : ""}?d=1`;
                                                            window.open(url, '_blank');
                                                        }}
                                                    >
                                                        Preview Public
                                                    </button>
                                                    <button
                                                        className="traction-btn ghost"
                                                        style={{ fontSize: '11px', padding: '4px 8px' }}
                                                        onClick={() => setShowShareInput(true)}
                                                    >
                                                        Email Public
                                                    </button>
                                                    <button
                                                        className="traction-btn ghost"
                                                        style={{ fontSize: '11px', padding: '4px 8px' }}
                                                        onClick={() => router.push(`/traction/access?record_id=${encodeURIComponent(recordId)}${ownerToken ? `&t=${encodeURIComponent(ownerToken)}` : ''}`)}
                                                    >
                                                        Manage Access
                                                    </button>
                                                </div>
                                            ) : (
                                                <div style={{ display: 'flex', gap: '6px', alignItems: 'center', marginTop: '8px' }}>
                                                    <input
                                                        type="email"
                                                        placeholder="Recipient email..."
                                                        value={shareEmail}
                                                        onChange={(e) => setShareEmail(e.target.value)}
                                                        style={{
                                                            background: 'rgba(0,0,0,0.3)',
                                                            border: '1px solid #334155',
                                                            borderRadius: '4px',
                                                            color: '#fff',
                                                            padding: '4px 8px',
                                                            fontSize: '11px',
                                                            flex: 1,
                                                            outline: 'none'
                                                        }}
                                                        onKeyDown={(e) => e.key === 'Enter' && handleShareLink()}
                                                    />
                                                    <button
                                                        className="traction-btn primary"
                                                        disabled={shareLoading}
                                                        onClick={handleShareLink}
                                                        style={{ fontSize: '11px', padding: '4px 10px', height: '26px' }}
                                                    >
                                                        {shareLoading ? '...' : 'Send'}
                                                    </button>
                                                    <button
                                                        className="traction-btn ghost"
                                                        onClick={() => setShowShareInput(false)}
                                                        style={{ fontSize: '16px', padding: '0 6px', height: '26px', border: 'none' }}
                                                    >
                                                        ×
                                                    </button>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Timeline */}
                        <div className="traction-fullRow">
                            <PerformanceTimeline
                                signals={signals}
                                recordCreated={record?.created_at}
                            />
                        </div>

                        {/* Grid: Responses & Log (Simplified for brevity, can be expanded) */}
                        <div className="traction-grid">
                            {/* Responses Table */}
                            <div className="traction-card">
                                <div className="traction-pad">
                                    <div className="traction-kicker">Responses</div>
                                    <div className="traction-title" style={{ fontSize: '15px' }}>Acknowledgements and valuations attached to this record</div>
                                    <div className="traction-sub" style={{ marginBottom: '10px' }}>Click a row to view details.</div>

                                    <div style={{ overflow: 'auto', maxHeight: '400px', borderRadius: '14px', border: '1px solid rgba(255,255,255,.08)', background: 'rgba(0,0,0,.14)' }}>
                                        <table className="traction-table" role="table">
                                            <thead>
                                                <tr>
                                                    <th style={{ width: '38%' }}>Responder</th>
                                                    <th style={{ width: '22%' }}>Signal</th>
                                                    <th style={{ width: '18%' }}>When</th>
                                                    <th style={{ width: '22%' }}>Notes</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {signals.length === 0 && (
                                                    <tr>
                                                        <td colSpan={4} style={{ textAlign: 'center', padding: '20px', color: 'var(--muted)' }}>
                                                            No responses yet. Share the invite link to get feedback.
                                                        </td>
                                                    </tr>
                                                )}
                                                {signals.map((s: any) => {
                                                    // Map types
                                                    let typeLabel = 'Acknowledged';
                                                    let typeClass = 'good';
                                                    if (s.type === 'ack_value') {
                                                        typeLabel = 'Valuation';
                                                        typeClass = 'warn';
                                                    } else if (s.type === 'request_access' || s.type === 'request_more') {
                                                        typeLabel = 'Disclosure Request';
                                                        typeClass = 'cyan';
                                                    }

                                                    return (
                                                        <tr key={s.id} style={{ cursor: 'pointer' }} onClick={() => setSelectedResponse({
                                                            responder: s.responder_name || "Anonymous",
                                                            role: s.responder_role || "Invitee",
                                                            type: typeLabel,
                                                            typeClass: typeClass,
                                                            rawType: s.type, // Pass raw type for button logic
                                                            date: new Date(s.created_at).toLocaleString(),
                                                            valuation: s.type === 'ack_value' ? (s.val_exact || s.val_bucket) : null,
                                                            note: s.note || (s.type === 'request_more' || s.type === 'request_access' ? 'Disclosure Request initiated' : (s.type === 'ack_value' ? (s.val_exact || s.val_bucket) : "No comment")),
                                                            hash: "0x" + s.id.substring(0, 8) + "...",
                                                            sigLevel: "Verified"
                                                        })}>
                                                            <td>
                                                                <div className="traction-person">
                                                                    <div className="traction-avatar">{s.responder_name ? s.responder_name[0] : "?"}</div>
                                                                    <div>
                                                                        <p className="traction-pname">{s.responder_name || "Anonymous"}</p>
                                                                        <div className="traction-pmeta">{s.responder_role || "Invitee"}</div>
                                                                    </div>
                                                                </div>
                                                            </td>
                                                            <td>
                                                                <div className="traction-tagRow">
                                                                    <span className={`traction-tag ${typeClass}`}>
                                                                        {typeLabel}
                                                                    </span>
                                                                </div>
                                                            </td>
                                                            <td className="traction-pmeta">{new Date(s.created_at).toLocaleDateString()}</td>
                                                            <td className="traction-pmeta" style={{ maxWidth: '200px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                                                {
                                                                    // Show note or valuation or request detail
                                                                    s.note ? s.note : (s.type === 'ack_value' ? (s.val_exact || s.val_bucket) : "—")
                                                                }
                                                            </td>
                                                        </tr>
                                                    );
                                                })}
                                            </tbody>
                                        </table>
                                    </div>
                                </div>
                            </div>

                            {/* Right Column (Split Cards) */}
                            {/* Right Column: Activity Log Only */}
                            <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
                                <div className="traction-card" style={{ height: '100%' }}>
                                    <div className="traction-pad">
                                        <div className="traction-kicker">Activity log</div>
                                        <div className="traction-title" style={{ fontSize: '15px' }}>Recent Activity</div>
                                        <div className="traction-side" style={{ maxHeight: '400px', overflowY: 'auto' }}>

                                            {/* Logs (Last 20) */}
                                            {logs.slice(0, 20).map((log: any) => (
                                                <div key={log.id} className="item">
                                                    {log.type === 'invite' ? (
                                                        <>
                                                            <h3>Invite sent</h3>
                                                            <p>
                                                                To: {log.token_label || "Recipient"} ({log.role_label || "Invitee"})
                                                            </p>
                                                        </>
                                                    ) : (
                                                        <>
                                                            <h3>Viewed by {log.token_label || "Unknown"}</h3>
                                                            <p>
                                                                IP: {log.ip_address === "::1" || log.ip_address === "127.0.0.1" ? "Localhost" : log.ip_address}
                                                            </p>
                                                        </>
                                                    )}
                                                    <p className="traction-pmeta">
                                                        {new Date(log.atMs || log.accessed_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                                    </p>
                                                </div>
                                            ))}
                                            {logs.length === 0 && (
                                                <div className="item">
                                                    <p style={{ opacity: 0.6 }}>No verified views yet.</p>
                                                </div>
                                            )}

                                            <div className="item" style={{ borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: '12px', marginTop: '8px' }}>
                                                <h3>Sealed</h3>
                                                <p>Canonical bytes generated + trusted timestamp bound.</p>
                                                <p className="traction-pmeta">
                                                    {record?.created_at ? new Date(record.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : "..."}
                                                </p>
                                            </div>
                                        </div>
                                    </div>
                                </div>

                            </div>
                        </div>
                    </>
                )}
            </div>

            {/* Modal */}
            {selectedResponse && (
                <div className="traction-modal open" onClick={(e) => {
                    if (e.target === e.currentTarget) setSelectedResponse(null);
                }}>
                    <div className="traction-box">
                        <div className="traction-hd">
                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                <div className="traction-dot" style={{ background: selectedResponse?.typeClass === 'good' ? 'var(--good)' : (selectedResponse?.typeClass === 'warn' ? 'var(--warn)' : (selectedResponse?.typeClass === 'cyan' ? 'var(--cyan)' : '#fff')) }}></div>
                                <h2>Response Details</h2>
                            </div>
                            <button className="traction-x" onClick={() => setSelectedResponse(null)}>✕</button>
                        </div>
                        <div className="traction-bd">
                            <div className="traction-kv">
                                <div className="k">Responder</div>
                                <div className="v">{selectedResponse.responder} <span style={{ fontWeight: 400, opacity: 0.6 }}>({selectedResponse.role})</span></div>
                            </div>
                            <div className="traction-kv">
                                <div className="k">Signal Type</div>
                                <div className="v">{selectedResponse.type}</div>
                            </div>
                            {selectedResponse.valuation && (
                                <div className="traction-kv">
                                    <div className="k">Valuation Estimate</div>
                                    <div className="v" style={{ color: 'var(--warn)', fontWeight: 600 }}>{selectedResponse.valuation}</div>
                                </div>
                            )}
                            <div className="traction-kv">
                                <div className="k">Timestamp</div>
                                <div className="v">{selectedResponse.date}</div>
                            </div>
                            <div className="traction-kv">
                                <div className="k">Content Note</div>
                                <div className="v" style={{ fontStyle: 'italic', opacity: 0.9 }}>“{selectedResponse.note}”</div>
                            </div>
                            <div className="traction-kv">
                                <div className="k">Signal Hash</div>
                                <div className="v"><code style={{ background: 'rgba(255,255,255,0.06)', padding: '2px 6px', borderRadius: '4px' }}>{selectedResponse.hash}</code></div>
                            </div>
                            <div className="traction-kv">
                                <div className="k">Credibility</div>
                                <div className="v">{selectedResponse.sigLevel}</div>
                            </div>

                            {/* Grant Access Action */}
                            {(selectedResponse.rawType === 'request_access' || selectedResponse.rawType === 'request_more') && (
                                <div style={{ marginTop: '20px', padding: '16px', background: 'rgba(59, 130, 246, 0.1)', border: '1px solid rgba(59, 130, 246, 0.3)', borderRadius: '8px' }}>
                                    <div style={{ fontSize: '14px', marginBottom: '10px', fontWeight: 600 }}>Action Required</div>
                                    <p style={{ fontSize: '13px', opacity: 0.8, marginBottom: '12px' }}>
                                        This user requested access to view the full proof.
                                    </p>
                                    <button
                                        className="traction-btn primary"
                                        style={{ width: '100%' }}
                                        onClick={() => {
                                            const email = encodeURIComponent(selectedResponse.responder);
                                            router.push(`/traction/access?record_id=${encodeURIComponent(recordId || '')}&grant_to=${email}${ownerToken ? `&t=${encodeURIComponent(ownerToken)}` : ''}`);
                                        }}
                                    >
                                        Grant Access (Open Deal Room)
                                    </button>
                                </div>
                            )}

                            <div className="traction-foot micro">
                                Verifiable via public registry using the Record ID and Signal Hash.
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
