"use client";

import { useEffect } from "react";

/**
 * Saves the given record ID (and optional owner token) to localStorage
 * so the client can remember records it owns without requiring user accounts.
 */
export default function SessionRecorder({ id, token }: { id: string; token?: string }) {
    useEffect(() => {
        if (!id) return;
        try {
            const key = "pot_my_records";
            const existing = localStorage.getItem(key);
            let list: string[] = [];
            if (existing) {
                const parsed = JSON.parse(existing);
                if (Array.isArray(parsed)) list = parsed;
            }
            if (!list.includes(id)) {
                list.push(id);
                localStorage.setItem(key, JSON.stringify(list));
            }

            if (token) {
                const tokenKey = "pot_my_record_tokens";
                const rawMap = localStorage.getItem(tokenKey);
                let map: Record<string, string> = {};
                if (rawMap) {
                    const parsed = JSON.parse(rawMap);
                    if (parsed && typeof parsed === "object") map = parsed;
                }
                map[id] = token;
                localStorage.setItem(tokenKey, JSON.stringify(map));
            }
        } catch (e) {
            console.error("Failed to save session record", e);
        }
    }, [id, token]);

    return null;
}
