
import { NextRequest, NextResponse } from 'next/server';
import { dbGetSubmission, dbInsertSignal } from '@/lib/db';
import { checkRateLimit, getClientIp } from '@/lib/auth';
import { isTractionUIEnabled } from '@/lib/flags';
import { isProbablyEmail } from '@/lib/safety';
import nodemailer from 'nodemailer';
import crypto from 'crypto';

const ALLOWED_REQUEST_TYPES = new Set([
    'pitch',
    'summary',
    'full',
    'elevator pitch (1-pager)',
    'executive summary (deck)',
    'full disclosure (data room)',
]);

export async function POST(req: NextRequest) {
    if (!isTractionUIEnabled()) {
        return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    try {
        const body = await req.json();
        const { record_id, requester_email, request_type } = body;

        if (!record_id || !requester_email || !request_type) {
            return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
        }

        const cleanRecordId = String(record_id).trim();
        if (/^(R-)?\d+$/i.test(cleanRecordId)) {
            return NextResponse.json({ error: "Invalid record_id" }, { status: 400 });
        }

        const cleanRequestType = String(request_type).trim();
        if (!ALLOWED_REQUEST_TYPES.has(cleanRequestType.toLowerCase())) {
            return NextResponse.json({ error: "Invalid request_type" }, { status: 400 });
        }

        const email = String(requester_email).trim();
        if (!isProbablyEmail(email)) {
            return NextResponse.json({ error: "Invalid requester_email" }, { status: 400 });
        }

        const clientIp = getClientIp(req);
        const globalRl = checkRateLimit(`disclosure-ip:${clientIp}`, 3, 60 * 60 * 1000);
        if (!globalRl.allowed) {
            return NextResponse.json(
                { error: "Too many disclosure requests. Please try again later." },
                { status: 429, headers: { "Retry-After": String(globalRl.retryAfterSec || 60) } }
            );
        }

        const rl = checkRateLimit(`disclosure:${clientIp}:${cleanRecordId}`, 2, 60 * 60 * 1000);
        if (!rl.allowed) {
            return NextResponse.json(
                { error: "Too many disclosure requests. Please try again later." },
                { status: 429, headers: { "Retry-After": String(rl.retryAfterSec || 60) } }
            );
        }

        // 1. Get Record Owner (only allow requests against issued public records)
        const record = dbGetSubmission(cleanRecordId);
        if (!record || record.status !== "issued" || record.is_public !== 1) {
            return NextResponse.json({ error: "Record not found" }, { status: 404 });
        }

        if (!record.holder_email) {
            console.warn("Disclosure request for record without holder_email:", cleanRecordId);
            return NextResponse.json({ error: "Owner email not found for this record." }, { status: 400 });
        }

        // 2. Store Signal (So owner sees it in dashboard)
        const signalId = crypto.randomUUID();
        dbInsertSignal({
            id: signalId,
            record_id: record.id,
            type: 'request_access',
            responder_name: email, // Using email as name for now
            responder_role: 'Requester',
            val_bucket: null,
            val_exact: null,
            note: `Requested: ${cleanRequestType}`,
            created_at: new Date().toISOString()
        });

        // 3. Email Owner
        console.log(`Sending disclosure request email to owner: ${record.holder_email} from ${email}`);

        const transporter = nodemailer.createTransport({
            host: process.env.EMAIL_HOST || 'smtp.gmail.com',
            port: parseInt(process.env.EMAIL_PORT || '587'),
            secure: false,
            auth: {
                user: process.env.EMAIL_USER || process.env.GMAIL_USER,
                pass: process.env.EMAIL_PASS || process.env.GMAIL_APP_PASSWORD,
            },
        });

        // Determine Base URL (fix for 0.0.0.0 in Docker/Render)
        const baseUrl = process.env.APP_BASE_URL ||
            (process.env.NODE_ENV === 'production' ? 'https://www.proof-of-thought.com' : new URL(req.url).origin);

        const link = `${baseUrl}/traction/access?record_id=${record.id}`;

        const subject = `Access Request: "${record.title || 'Untitled'}"`;
        const text = `You have a new access request for your Proof-of-Thought record.

Record: R-${String(record.registry_no).padStart(16, '0')}
Title: ${record.title || 'Untitled'}

Requester: ${email}
Requested Tier: ${cleanRequestType}

To grant access, click this direct link to open your **Deal Room**:
${link}

1. Go to "Create Access Link"
2. Select "${cleanRequestType}" disclosure
3. Click "Generate Secure Link"

            (This is an automated notification.)`;

        await transporter.sendMail({
            from: process.env.EMAIL_FROM || '"Proof-of-Thought" <no-reply@proofofthought.io>',
            to: record.holder_email,
            replyTo: email, // Allow owner to just hit reply!
            subject: subject,
            text: text,
        });

        return NextResponse.json({ success: true });

    } catch (e: any) {
        console.error("Disclosure request failed", e);
        return NextResponse.json({ error: "Internal Error", details: e.message }, { status: 500 });
    }
}
