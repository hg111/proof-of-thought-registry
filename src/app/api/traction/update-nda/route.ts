import { NextRequest, NextResponse } from 'next/server';
import { dbUpdateRecordNDA } from '@/lib/db';
import { getOwnerToken, verifyOwnerToken } from '@/lib/auth';

export async function POST(req: NextRequest) {
    try {
        const body = await req.json();
        const { record_id, enabled, text } = body;

        if (!record_id) {
            return NextResponse.json({ error: 'Missing record_id' }, { status: 400 });
        }

        const auth = verifyOwnerToken(record_id, getOwnerToken(req, body));
        if (!auth.ok) {
            return NextResponse.json({ error: auth.error }, { status: auth.status });
        }

        dbUpdateRecordNDA(auth.record.id, !!enabled, text || "");

        return NextResponse.json({ success: true });
    } catch (error) {
        console.error("NDA Update Error:", error);
        return NextResponse.json({ error: 'Internal Error' }, { status: 500 });
    }
}
