import { NextRequest, NextResponse } from 'next/server';
import { dbGetSubmission } from '@/lib/db';
import { getOwnerToken, sanitizeRecordForClient, verifyOwnerToken } from '@/lib/auth';
import { isTractionUIEnabled } from '@/lib/flags';

export async function GET(req: NextRequest) {
    if (!isTractionUIEnabled()) {
        return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }

    const { searchParams } = new URL(req.url);
    const recordId = searchParams.get('record_id');

    if (!recordId) {
        return NextResponse.json({ error: 'Missing record_id' }, { status: 400 });
    }

    try {
        const record = dbGetSubmission(recordId);

        if (!record) {
            return NextResponse.json({ error: 'Record not found' }, { status: 404 });
        }

        // Strict owner check via constant-time token comparison (never infer from UUID)
        const ownerCheck = verifyOwnerToken(record.id, getOwnerToken(req));
        const isOwner = ownerCheck.ok;

        // Check for Viewer Access Token
        const accessToken = searchParams.get('access_token');
        let revealedContent: string | null = null;
        let disclosureType: 'pitch' | 'summary' | 'full' | undefined = undefined;
        let isAuthorizedViewer = false;
        let ndaRequired = false;
        let ndaAccepted = false;

        if (accessToken) {
            const { dbVerifyAccessToken, dbLogAccess } = await import('@/lib/db');
            const verification = dbVerifyAccessToken(accessToken);

            if (verification.valid && verification.recordId === record.id) {
                isAuthorizedViewer = true;
                const type = verification.disclosureType || 'full';
                disclosureType = type as 'pitch' | 'summary' | 'full';

                let isNDAFulfilled = true;
                if ((record as any).nda_enabled && !verification.ndaAcceptedAt) {
                    isNDAFulfilled = false;
                }

                if (type === 'full' && isNDAFulfilled) {
                    revealedContent = record.canonical_text;
                }

                ndaRequired = !!(record as any).nda_enabled && !isNDAFulfilled;
                ndaAccepted = !!verification.ndaAcceptedAt;

                const ip = req.headers.get('x-forwarded-for') || 'unknown';
                const ua = req.headers.get('user-agent') || 'unknown';
                try {
                    dbLogAccess(record.id, verification.tokenId || null, ip, ua);
                } catch (e) {
                    console.error("Failed to log access", e);
                }
            }
        }

        if (!isOwner && !isAuthorizedViewer) {
            if (
                record.status !== 'issued' ||
                record.is_public !== 1 ||
                /^(R-)?\d+$/i.test(recordId.trim())
            ) {
                return NextResponse.json({ error: 'Access denied' }, { status: 403 });
            }
        }

        const showSummary =
            isOwner ||
            (isAuthorizedViewer && (disclosureType === 'summary' || disclosureType === 'full'));

        return NextResponse.json({
            record: sanitizeRecordForClient(record, {
                showSummary,
                revealedCanonicalText: revealedContent,
            }),
            revealed: !!revealedContent,
            disclosure_type: disclosureType,
            nda_required: ndaRequired,
            nda_accepted: ndaAccepted,
        });
    } catch (error) {
        console.error("Error fetching record:", error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
