import { NextRequest, NextResponse } from 'next/server';
import { dbGetInvite, dbInsertSignal } from '@/lib/db';
import { checkRateLimit, getClientIp } from '@/lib/auth';
import { randomUUID } from 'crypto';

export async function POST(req: NextRequest) {
    try {
        const rl = checkRateLimit(`submit:${getClientIp(req)}`, 20, 60 * 60 * 1000);
        if (!rl.allowed) {
            return NextResponse.json(
                { error: "Too many submissions. Please try again later." },
                { status: 429, headers: { "Retry-After": String(rl.retryAfterSec || 60) } }
            );
        }

        const body = await req.json();
        const { record_id, type, responder_name, responder_role, val_bucket, val_exact, note, invite_token } = body;

        if (!record_id || !type || !invite_token) {
            return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
        }

        const invite = dbGetInvite(String(invite_token));
        if (!invite || invite.record_id !== String(record_id)) {
            return NextResponse.json({ error: "Invalid invite token" }, { status: 403 });
        }

        const newSignal = {
            id: randomUUID(),
            record_id: invite.record_id,
            type,
            responder_name: responder_name || null,
            responder_role: responder_role || null,
            val_bucket: val_bucket || null,
            val_exact: val_exact || null,
            note: note || null,
            created_at: new Date().toISOString()
        };

        dbInsertSignal(newSignal);

        return NextResponse.json({ success: true, id: newSignal.id });
    } catch (e) {
        console.error("Submit Error:", e);
        return NextResponse.json({ error: "Failed to submit signal" }, { status: 500 });
    }
}
