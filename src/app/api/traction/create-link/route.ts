import { NextRequest, NextResponse } from 'next/server';
import { dbCreateAccessToken } from '@/lib/db';
import { getOwnerToken, verifyOwnerToken } from '@/lib/auth';

export async function POST(req: NextRequest) {
    try {
        const body = await req.json();
        const { record_id, label, duration_hours, disclosure_type } = body;

        if (!record_id) {
            return NextResponse.json({ error: "Missing record_id" }, { status: 400 });
        }

        const auth = verifyOwnerToken(record_id, getOwnerToken(req, body));
        if (!auth.ok) {
            return NextResponse.json({ error: auth.error }, { status: auth.status });
        }
        const record = auth.record;

        const token = dbCreateAccessToken(record.id, label || "Anonymous", duration_hours || 72, disclosure_type || "full");

        const baseUrl = process.env.APP_BASE_URL ||
            (process.env.NODE_ENV === 'production' ? 'https://www.proof-of-thought.com' : new URL(req.url).origin);

        const link = `${baseUrl}/v/${record.verify_slug || record.id}?access_token=${token}`;

        return NextResponse.json({ success: true, token, link });
    } catch (e) {
        console.error("Link gen error:", e);
        return NextResponse.json({ error: "Internal Error" }, { status: 500 });
    }
}
