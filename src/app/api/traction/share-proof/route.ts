import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, getClientIp, getOwnerToken, verifyOwnerToken } from '@/lib/auth';
import { isProbablyEmail } from '@/lib/safety';
import { config } from '@/lib/config';
import nodemailer from 'nodemailer';

export async function POST(req: NextRequest) {
    try {
        const body = await req.json();
        const { record_id, recipient_email, handle_title } = body;

        if (!record_id || !recipient_email) {
            return NextResponse.json({ error: "Missing record_id or recipient_email" }, { status: 400 });
        }

        const email = String(recipient_email).trim();
        if (!isProbablyEmail(email)) {
            return NextResponse.json({ error: "Invalid recipient_email" }, { status: 400 });
        }

        const auth = verifyOwnerToken(record_id, getOwnerToken(req, body));
        if (!auth.ok) {
            return NextResponse.json({ error: auth.error }, { status: auth.status });
        }
        const record = auth.record;

        const rl = checkRateLimit(`email:${getClientIp(req)}`, 10, 60 * 60 * 1000);
        if (!rl.allowed) {
            return NextResponse.json(
                { error: "Email rate limit exceeded. Please try again later." },
                { status: 429, headers: { "Retry-After": String(rl.retryAfterSec || 60) } }
            );
        }

        const proofUrl = `${config.appBaseUrl}/v/${encodeURIComponent(record.verify_slug || record.id)}`;
        const title = handle_title || record.title || 'Untitled Record';

        const transporter = nodemailer.createTransport({
            host: process.env.EMAIL_HOST || 'smtp.gmail.com',
            port: parseInt(process.env.EMAIL_PORT || '587'),
            secure: false,
            auth: {
                user: process.env.EMAIL_USER || process.env.GMAIL_USER,
                pass: process.env.EMAIL_PASS || process.env.GMAIL_APP_PASSWORD,
            },
        });

        const subject = `Proof-of-Thought Link: "${title}"`;
        const text = `Someone shared a Proof-of-Thought public verifier link with you.

Handle: ${title}

You can view the limited public details here:
${proofUrl}

This link allows you to see the timestamp and reduced verification signals without accessing the sealed content.`;

        await transporter.sendMail({
            from: process.env.EMAIL_FROM || '"Proof-of-Thought" <no-reply@proofofthought.io>',
            to: email,
            subject,
            text,
        });

        return NextResponse.json({ success: true });
    } catch (e: any) {
        console.error("Share proof failed", e);
        return NextResponse.json({ error: "Failed to send email" }, { status: 500 });
    }
}
