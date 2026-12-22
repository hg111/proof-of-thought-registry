
"use client";

import { useEffect, useState } from "react";

const HEX_CHARS = "0123456789ABCDEF";

interface SealingAnimationProps {
    onComplete: () => void;
    uploadProgress?: number;
    theme?: "light" | "dark";
    uploadComplete?: boolean;
    onCancel?: () => void;
}

export default function SealingAnimation({
    onComplete,
    uploadProgress,
    theme = "light",
    uploadComplete = true, // Default to true if not controlled (legacy behavior)
    onCancel,
}: SealingAnimationProps) {
    const [phase, setPhase] = useState<"hashing" | "locking" | "stamped">("hashing");
    const [hash, setHash] = useState("");
    const [minTimeElapsed, setMinTimeElapsed] = useState(false);

    const isDark = theme === "dark";
    const bgColor = isDark ? "rgba(5, 6, 8, 0.95)" : "rgba(255,255,255,0.9)";
    const textColor = isDark ? "#e9edf7" : "#111";

    // Phase 1: Hashing (Random Hex Stream)
    // Runs for at least 1.8s, AND until upload is complete
    useEffect(() => {
        if (phase !== "hashing") return;

        const interval = setInterval(() => {
            // Generate random 64-char hex string
            let s = "";
            for (let i = 0; i < 64; i++) s += HEX_CHARS[Math.floor(Math.random() * 16)];
            // Split visually
            setHash(s.match(/.{1,8}/g)?.join(" ") || s);
        }, 50);

        // Ensure minimum duration of 1.8s
        const minTimer = setTimeout(() => {
            setMinTimeElapsed(true);
        }, 1800);

        return () => { clearInterval(interval); clearTimeout(minTimer); };
    }, [phase]);

    // Check if we can advance from Hashing to Locking
    useEffect(() => {
        if (phase === "hashing" && minTimeElapsed && uploadComplete) {
            setPhase("locking");
        }
    }, [phase, minTimeElapsed, uploadComplete]);

    // Phase 2: Locking (Transition to Lock Icon)
    useEffect(() => {
        if (phase !== "locking") return;
        const timer = setTimeout(() => {
            setPhase("stamped");
        }, 600);
        return () => clearTimeout(timer);
    }, [phase]);

    // Phase 3: Stamped (Hold then complete)
    useEffect(() => {
        if (phase !== "stamped") return;
        const timer = setTimeout(() => {
            onComplete();
        }, 800);
        return () => clearTimeout(timer);
    }, [phase]);

    return (
        <div style={{
            position: "fixed", top: 0, left: 0, width: "100%", height: "100%",
            background: bgColor,
            color: textColor,
            backdropFilter: "blur(5px)",
            zIndex: 9999,
            display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center"
        }}>
            {phase === "hashing" && (
                <div style={{ fontFamily: "monospace", fontSize: 24, padding: 20, maxWidth: 600, textAlign: "center", wordBreak: "break-all" }}>
                    {hash}
                    <div style={{ fontSize: 14, marginTop: 20, color: isDark ? "#a6b0c5" : "#666" }}>
                        {!uploadComplete && uploadProgress !== undefined && uploadProgress < 100 ? (
                            <span>UPLOADING EVIDENCE... {Math.round(uploadProgress)}%</span>
                        ) : (
                            <span>CRYPTOGRAPHIC HASHING IN PROGRESS...</span>
                        )}
                    </div>
                    {/* Visual Progress Bar */}
                    {!uploadComplete && uploadProgress !== undefined && (
                        <div style={{ width: 200, height: 4, background: isDark ? "#24304a" : "#eee", margin: "10px auto", borderRadius: 2 }}>
                            <div style={{ width: `${uploadProgress}%`, height: "100%", background: isDark ? "#6aa6ff" : "#000", transition: "width 0.2s" }} />
                        </div>
                    )}
                    {!uploadComplete && onCancel && (
                        <button
                            type="button"
                            onClick={onCancel}
                            style={{
                                marginTop: 18,
                                background: "transparent",
                                border: isDark ? "1px solid rgba(255,255,255,0.25)" : "1px solid rgba(0,0,0,0.25)",
                                color: isDark ? "#e9edf7" : "#333",
                                padding: "6px 14px",
                                fontSize: 12,
                                fontFamily: "sans-serif",
                                cursor: "pointer",
                                borderRadius: 4,
                            }}
                        >
                            Cancel upload
                        </button>
                    )}
                </div>
            )}

            {phase === "locking" && (
                <div style={{ animation: "popIn 0.3s ease-out" }}>
                    <svg width="100" height="100" viewBox="0 0 24 24" fill="none" stroke={textColor} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
                        <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
                    </svg>
                </div>
            )}

            {phase === "stamped" && (
                <div style={{ position: "relative" }}>
                    <div style={{ opacity: 0.3 }}>
                        <svg width="100" height="100" viewBox="0 0 24 24" fill="none" stroke={textColor} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
                            <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
                        </svg>
                    </div>
                    <div style={{
                        position: "absolute", top: "20%", left: "-10%",
                        transform: "rotate(-15deg) scale(1.5)",
                        border: `4px solid ${textColor}`,
                        padding: "4px 12px",
                        fontSize: 24, fontWeight: "900",
                        color: textColor,
                        background: isDark ? "rgba(5, 6, 8, 0.8)" : "rgba(255,255,255,0.8)",
                        animation: "stampslam 0.2s cubic-bezier(0.175, 0.885, 0.32, 1.275) forwards"
                    }}>
                        ISSUED
                    </div>
                </div>
            )}

            <style jsx global>{`
                @keyframes popIn {
                    0% { transform: scale(0.5); opacity: 0; }
                    100% { transform: scale(1); opacity: 1; }
                }
                @keyframes stampslam {
                    0% { transform: rotate(-15deg) scale(3); opacity: 0; }
                    100% { transform: rotate(-15deg) scale(1.5); opacity: 1; }
                }
            `}</style>
        </div>
    );
}
