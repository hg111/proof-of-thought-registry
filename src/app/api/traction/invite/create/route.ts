import { NextRequest, NextResponse } from 'next/server';
import { dbCreateInvite } from '@/lib/db';
import { checkRateLimit, getClientIp, getOwnerToken, verifyOwnerToken } from '@/lib/auth';
import { isProbablyEmail } from '@/lib/safety';
import { randomUUID } from 'crypto';
import nodemailer from 'nodemailer';

export async function POST(req: NextRequest) {
    try {
        const body = await req.json();
        const {
            record_id,
            creator_name,
            role_label,
            custom_title,
            custom_summary,
            recipient_name,
            recipient_email,
            message
        } = body;

        if (!record_id) {
            return NextResponse.json({ error: "Missing record_id" }, { status: 400 });
        }

        const auth = verifyOwnerToken(record_id, getOwnerToken(req, body));
        if (!auth.ok) {
            return NextResponse.json({ error: auth.error }, { status: auth.status });
        }

        const token = randomUUID();
        const now = new Date().toISOString();
        const role = role_label || "Invitee";

        dbCreateInvite(
            token,
            auth.record.id,
            creator_name || "The Creator",
            role,
            now,
            custom_title,
            custom_summary,
            recipient_name
        );

        const baseUrl = process.env.APP_BASE_URL ||
            (process.env.NODE_ENV === 'production' ? 'https://www.proof-of-thought.com' : new URL(req.url).origin);

        const inviteLink = `${baseUrl}/ack/recipient?t=${token}`;

        if (recipient_email) {
            if (!isProbablyEmail(String(recipient_email).trim())) {
                return NextResponse.json({ error: "Invalid recipient_email" }, { status: 400 });
            }
            const rl = checkRateLimit(`email:${getClientIp(req)}`, 10, 60 * 60 * 1000);
            if (!rl.allowed) {
                return NextResponse.json(
                    { error: "Email rate limit exceeded. Please try again later." },
                    { status: 429, headers: { "Retry-After": String(rl.retryAfterSec || 60) } }
                );
            }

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

                const subject = `Invited to acknowledge: "${custom_title || 'Untitled'}"`;
                const text = `Hi ${recipient_name || 'there'},

I wanted to run an idea by you - below is a one-line blurb:

Handle: ${custom_title || 'Untitled'}
Summary: ${custom_summary || '(No summary provided)'}

${message ? `Note: "${message}"\n\n` : ''}I’ve recorded this idea for my own reference in case it becomes relevant later. If you’re open to it, I’d appreciate a quick signal - even just acknowledging you saw it.

You can respond here (takes ~10 seconds):
${inviteLink}`;

                await transporter.sendMail({
                    from: process.env.EMAIL_FROM || '"Proof-of-Thought" <no-reply@proofofthought.io>',
                    to: String(recipient_email).trim(),
                    subject,
                    text,
                });
            } catch (emailErr: any) {
                console.error("Failed to send email:", emailErr);
            }
        }

        return NextResponse.json({
            success: true,
            link: inviteLink,
            token
        });
    } catch (e) {
        console.error("Invite creation failed", e);
        return NextResponse.json({ error: "Internal Error" }, { status: 500 });
    }
}
