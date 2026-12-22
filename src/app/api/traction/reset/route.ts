import { NextRequest, NextResponse } from 'next/server';
import Database from "better-sqlite3";
import { config } from "@/lib/config";
import { isAdminAuthorized } from "@/lib/auth";
import path from "path";

export async function DELETE(req: NextRequest) {
    if (!isAdminAuthorized(req)) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const record_id = searchParams.get('record_id');

    if (!record_id) {
        return NextResponse.json({ error: "Missing record_id" }, { status: 400 });
    }

    try {
        const dbPath = path.join(config.dataDir, "registry.sqlite");
        const db = new Database(dbPath);
        db.prepare("DELETE FROM traction_signals WHERE record_id = ?").run(record_id);
        return NextResponse.json({ success: true });
    } catch {
        return NextResponse.json({ error: "Failed to reset" }, { status: 500 });
    }
}
