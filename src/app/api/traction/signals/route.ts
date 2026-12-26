import { NextRequest, NextResponse } from 'next/server';
import { dbGetSignalsForRecord, dbVerifyAccessToken } from '@/lib/db';
import { getOwnerToken, verifyOwnerToken } from '@/lib/auth';
import { isTractionUIEnabled } from '@/lib/flags';

export async function GET(req: NextRequest) {
    if (!isTractionUIEnabled()) {
        return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const { searchParams } = new URL(req.url);
    const record_id = searchParams.get('record_id');

    if (!record_id) {
        return NextResponse.json({ error: "Missing record_id" }, { status: 400 });
    }

    const ownerCheck = verifyOwnerToken(record_id, getOwnerToken(req));

    if (!ownerCheck.ok) {
        const accessToken = searchParams.get('access_token');
        const verification = accessToken ? dbVerifyAccessToken(accessToken) : null;
        if (!verification || !verification.valid || verification.recordId !== record_id) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        // Valid viewer tokens only receive anonymized aggregate-safe signals (never requester emails or private notes)
        const signals = dbGetSignalsForRecord(record_id)
            .filter(s => s.type !== 'request_access')
            .map(s => ({
                id: s.id,
                record_id: s.record_id,
                type: s.type,
                responder_role: s.responder_role,
                val_bucket: s.val_bucket,
                val_exact: s.val_exact,
                created_at: s.created_at,
            }));
        return NextResponse.json({ signals, logs: [], tokens: [] });
    }

    const signals = dbGetSignalsForRecord(record_id);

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
