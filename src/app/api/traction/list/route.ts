import { NextRequest, NextResponse } from 'next/server';
import { verifyOwnerToken } from '@/lib/auth';

export const dynamic = 'force-dynamic';

// Never expose global submissions without verified owner tokens
export async function GET() {
    return NextResponse.json({ records: [] });
}

export async function POST(req: NextRequest) {
    try {
        const body = await req.json();
        const entries: Array<{ id?: string; t?: string }> = Array.isArray(body?.entries)
            ? body.entries.slice(0, 50)
            : [];

        const records: Array<{ id: string; registry_no: number | null; title: string | null; created_at: string }> = [];
        const seen = new Set<string>();

        for (const entry of entries) {
            const id = String(entry?.id || "").trim();
            const t = String(entry?.t || "").trim();
            if (!id || !t || seen.has(id)) continue;

            const check = verifyOwnerToken(id, t);
            if (!check.ok) continue;

            seen.add(id);
            const r = check.record;
            records.push({
                id: r.id,
                registry_no: r.registry_no,
                title: r.title,
                created_at: r.created_at,
            });
        }

        records.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
        return NextResponse.json({ records });
    } catch (e) {
        console.error("Failed to fetch owned records", e);
        return NextResponse.json({ error: "Internal Error" }, { status: 500 });
    }
}
