import { NextRequest, NextResponse } from 'next/server';
import { dbGetInvite } from '@/lib/db';
import { checkRateLimit, getClientIp, getOwnerToken, verifyOwnerToken } from '@/lib/auth';
import { isProbablyEmail } from '@/lib/safety';
import { config } from '@/lib/config';
import nodemailer from 'nodemailer';

export async function POST(req: NextRequest) {
    try {
        const body = await req.json();
        const { token, recipient_email, message } = body;

        if (!token || !recipient_email) {
            return NextResponse.json({ error: "Missing token or email" }, { status: 400 });
        }

        const email = String(recipient_email).trim();
        if (!isProbablyEmail(email)) {
            return NextResponse.json({ error: "Invalid recipient_email" }, { status: 400 });
        }

        const invite = dbGetInvite(token);
        if (!invite) {
            return NextResponse.json({ error: "Invalid token" }, { status: 404 });
        }

        const auth = verifyOwnerToken(invite.record_id, getOwnerToken(req, body));
        if (!auth.ok) {
            return NextResponse.json({ error: auth.error }, { status: auth.status });
        }

        const rl = checkRateLimit(`email:${getClientIp(req)}`, 10, 60 * 60 * 1000);
        if (!rl.allowed) {
            return NextResponse.json(
                { error: "Email rate limit exceeded. Please try again later." },
                { status: 429, headers: { "Retry-After": String(rl.retryAfterSec || 60) } }
            );
        }

        const inviteLink = `${config.appBaseUrl}/ack/recipient?t=${token}`;

        try {
            const transporter = nodemailer.createTransport({
                host: process.env.EMAIL_HOST || 'smtp.gmail.com',
                port: parseInt(process.env.EMAIL_PORT || '587'),
                secure: false,
                auth: {
                    user: process.env.EMAIL_USER || process.env.GMAIL_USER,
                    pass: process.env.EMAIL_PASS || process.env.GMAIL_APP_PASSWORD,
                },
            });

            const subject = `Invited to acknowledge: "${invite.custom_title || 'Untitled'}"`;
            const text = `Hi ${invite.recipient_name || 'there'},

I wanted to run an idea by you - below is a one-line blurb:

Handle: ${invite.custom_title || 'Untitled'}
Summary: ${invite.custom_summary || '(No summary provided)'}

${message ? `Note: "${message}"\n\n` : ''}I’ve recorded this idea for my own reference in case it becomes relevant later. If you’re open to it, I’d appreciate a quick signal - even just acknowledging you saw it.

You can respond here (takes ~10 seconds):
${inviteLink}`;

            await transporter.sendMail({
                from: process.env.EMAIL_FROM || '"Proof-of-Thought" <no-reply@proofofthought.io>',
                to: email,
                subject,
                text,
            });

            return NextResponse.json({ success: true });
        } catch (emailErr: any) {
            console.error("Failed to send email:", emailErr);
            return NextResponse.json({ error: "Failed to send email" }, { status: 500 });
        }
    } catch (e) {
        console.error("Invite send failed", e);
        return NextResponse.json({ error: "Internal Error" }, { status: 500 });
    }
}
