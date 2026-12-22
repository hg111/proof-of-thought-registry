import { NextRequest, NextResponse } from 'next/server';
import { dbGetSignalsForRecord } from '@/lib/db';
import { getOwnerToken, verifyOwnerToken } from '@/lib/auth';

export async function GET(req: NextRequest) {
    const { searchParams } = new URL(req.url);
    const record_id = searchParams.get('record_id');

    if (!record_id) {
        return NextResponse.json({ error: "Missing record_id" }, { status: 400 });
    }

    const signals = dbGetSignalsForRecord(record_id);
    const ownerCheck = verifyOwnerToken(record_id, getOwnerToken(req));

    if (!ownerCheck.ok) {
        // Non-owners only receive public-safe signals (never access logs, IPs, invite tokens, or access tokens)
        return NextResponse.json({ signals, logs: [], tokens: [] });
    }

    const { dbGetAccessLogs, dbGetAccessTokens, dbGetInvitesForRecord } = await import('@/lib/db');

    const accessLogs = dbGetAccessLogs(record_id);
    const tokens = dbGetAccessTokens(record_id);
    const invites = dbGetInvitesForRecord(record_id);

    const combinedLogs = [
        ...accessLogs.map(l => ({ ...l, type: 'view', atMs: l.accessed_at })),
        ...invites.map(i => ({
            id: `inv-${i.token}`,
            type: 'invite',
            recipient_name: i.recipient_name || 'Recipient',
            role_label: i.role_label,
            accessed_at: new Date(i.created_at).getTime(),
            atMs: new Date(i.created_at).getTime(),
            ip_address: 'Invites sent',
            token_label: i.recipient_name ? `${i.recipient_name}` : `Invited via email`
        }))
    ].sort((a: any, b: any) => b.atMs - a.atMs);

    return NextResponse.json({ signals, logs: combinedLogs, tokens });
}
