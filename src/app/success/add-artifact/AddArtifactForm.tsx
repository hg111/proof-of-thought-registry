"use client";

import { useState, useRef } from "react";
import { useRouter } from "next/navigation";
import SealingAnimation from "@/components/SealingAnimation";

export default function AddArtifactForm({
    parentId,
    t,
    theme = "light",
    maxFileMb = 2,
    maxFiles = 5,
    existingCount = 0,
    isPaid = false,
    isTeamTest = false,
}: {
    parentId: string;
    t: string;
    theme?: "light" | "dark";
    maxFileMb?: number;
    maxFiles?: number | null;
    existingCount?: number;
    isPaid?: boolean;
    isTeamTest?: boolean;
}) {
    const [file, setFile] = useState<File | null>(null);
    const [preview, setPreview] = useState<string | null>(null);
    const [sealing, setSealing] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [oversized, setOversized] = useState(false);

    const maxFileBytes = maxFileMb * 1024 * 1024;
    const limitReached = maxFiles !== null && existingCount >= maxFiles;

    // Upload State
    const [uploadProgress, setUploadProgress] = useState(0);
    const [uploadComplete, setUploadComplete] = useState(false);
    const [redirectUrl, setRedirectUrl] = useState<string | null>(null);

    const formRef = useRef<HTMLFormElement>(null);
    const xhrRef = useRef<XMLHttpRequest | null>(null);
    const router = useRouter();

    const isDark = theme === "dark";

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const f = e.target.files?.[0] || null;
        setFile(f);
        setError(null);
        setOversized(false);

        if (f) {
            if (f.size > maxFileBytes) {
                setOversized(true);
                setError(
                    isPaid
                        ? `File exceeds maximum allowed size (${maxFileMb} MB per file).`
                        : `File exceeds the Early Access limit (${maxFileMb} MB per file). Compress the file, or upgrade to a paid tier for up to 15 MB per file.`
                );
                setPreview(null);
                return;
            }
            if (f.type.startsWith("image/")) {
                const url = URL.createObjectURL(f);
                setPreview(url);
            } else {
                setPreview(null);
            }
        } else {
            setPreview(null);
        }
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError(null);

        if (!file || oversized || limitReached) return;

        // Start Sealing Visuals
        setSealing(true);
        setUploadProgress(0);
        setUploadComplete(false);

        // Start Actual Upload
        performUpload(file);
    };

    const handleCancelUpload = () => {
        if (xhrRef.current) {
            xhrRef.current.abort();
            xhrRef.current = null;
        }
        setSealing(false);
    };

    const performUpload = (fileToUpload: File) => {
        try {
            const formData = new FormData(formRef.current!);
            const caption = (formData.get("thoughtCaption") as string) || "";

            const xhr = new XMLHttpRequest();
            xhrRef.current = xhr;
            xhr.open("POST", "/api/artifacts", true);
            xhr.timeout = 120_000; // 2-minute safety timeout

            // Headers for Streaming / Raw Upload (ASCII-safe encoding for macOS/Unicode filenames)
            const safeMime =
                (fileToUpload.type || "application/octet-stream").replace(/[^\x20-\x7E]/g, "") ||
                "application/octet-stream";
            xhr.setRequestHeader("x-upload-mode", "raw");
            xhr.setRequestHeader("x-parent-id", parentId);
            xhr.setRequestHeader("x-token", t);
            xhr.setRequestHeader("x-filename", encodeURIComponent(fileToUpload.name));
            xhr.setRequestHeader("x-mimetype", safeMime);
            xhr.setRequestHeader("x-size", String(fileToUpload.size));

            if (caption) {
                xhr.setRequestHeader("x-caption", encodeURIComponent(caption));
            }

            // Progress Handler
            xhr.upload.onprogress = (event) => {
                if (event.lengthComputable) {
                    const percent = (event.loaded / event.total) * 100;
                    setUploadProgress(percent);
                }
            };

            xhr.onload = () => {
                xhrRef.current = null;
                if (xhr.status >= 200 && xhr.status < 300) {
                    try {
                        const data = JSON.parse(xhr.response);
                        setUploadComplete(true);
                        setUploadProgress(100);
                        if (data.redirect) {
                            setRedirectUrl(data.redirect);
                        } else {
                            setRedirectUrl(null);
                        }
                    } catch {
                        setError("Invalid response from server");
                        setSealing(false);
                    }
                } else {
                    try {
                        const data = JSON.parse(xhr.response);
                        setError(data.error || "Upload failed");
                    } catch {
                        setError(`Upload failed: ${xhr.status}`);
                    }
                    setSealing(false);
                }
            };

            xhr.onerror = () => {
                xhrRef.current = null;
                setError("Network Error during upload");
                setSealing(false);
            };

            xhr.ontimeout = () => {
                xhrRef.current = null;
                setError("Upload timed out. Please try again.");
                setSealing(false);
            };

            xhr.onabort = () => {
                xhrRef.current = null;
                setError("Upload canceled.");
                setSealing(false);
            };

            xhr.send(fileToUpload);
        } catch (e: any) {
            xhrRef.current = null;
            setError(e?.message || "Upload failed before sending.");
            setSealing(false);
        }
    };

    const handleAnimationComplete = () => {
        // Called when Sealing Animation finishes nicely (Stamped)
        // At this point, uploadComplete must be true (guaranteed by SealingAnimation logic)

        if (redirectUrl) {
            // Keep theme if we redirect back to success (though success page reads localStorage usually)
            window.location.href = redirectUrl;
        } else {
            router.refresh();
        }
    };

    return (
        <>
            {sealing && (
                <SealingAnimation
                    onComplete={handleAnimationComplete}
                    uploadProgress={uploadProgress}
                    uploadComplete={uploadComplete}
                    onCancel={!uploadComplete ? handleCancelUpload : undefined}
                    theme={theme}
                />
            )}

            {isTeamTest ? (
                <div
                    style={{
                        marginBottom: 16,
                        padding: "12px 14px",
                        borderRadius: 6,
                        border: "1px solid rgba(245, 158, 11, 0.55)",
                        background: isDark ? "rgba(245, 158, 11, 0.15)" : "rgba(245, 158, 11, 0.12)",
                        fontSize: 13,
                        lineHeight: 1.5,
                        color: isDark ? "#fde68a" : "#92400e",
                    }}
                >
                    <strong>Team Test Mode:</strong> unlimited files per chain (up to <strong>{maxFileMb} MB</strong>/file · <strong>{existingCount}</strong> uploaded on this chain).
                </div>
            ) : (
                <div
                    style={{
                        marginBottom: 16,
                        padding: "12px 14px",
                        borderRadius: 6,
                        border: isDark ? "1px solid rgba(106, 166, 255, 0.3)" : "1px solid #bfdbfe",
                        background: isDark ? "rgba(106, 166, 255, 0.08)" : "#eff6ff",
                        fontSize: 13,
                        lineHeight: 1.5,
                        color: isDark ? "#e2e8f0" : "#1e3a8a",
                    }}
                >
                    <strong>{isPaid ? "Custody limit" : "Early Access limit"}:</strong> up to <strong>{maxFileMb} MB</strong> per file · <strong>{existingCount} / {maxFiles}</strong> files used on this chain.
                    {!isPaid && (
                        <span style={{ display: "block", marginTop: 4, fontSize: 12, opacity: 0.85 }}>
                            Need larger files or more pages?{" "}
                            <a href="/contact" style={{ color: isDark ? "#60a5fa" : "#2563eb", textDecoration: "underline" }}>
                                Contact us for paid custody →
                            </a>
                        </span>
                    )}
                </div>
            )}

            {limitReached && (
                <div style={{ padding: 12, background: "#fef3c7", color: "#92400e", marginBottom: 16, fontSize: 13, borderRadius: 6 }}>
                    {isPaid
                        ? `You have reached the limit of ${maxFiles} files on this chain. Contact team.proofofthought@gmail.com for expanded custody.`
                        : `Early Access limit reached (${maxFiles} files per chain). Upgrade to a paid tier or contact us for expanded custody.`}{" "}
                    <a href="/contact" style={{ color: "#92400e", fontWeight: 600, textDecoration: "underline" }}>
                        Get more storage →
                    </a>
                </div>
            )}

            {error && (
                <div style={{ padding: 12, background: "#fee2e2", color: "#991b1b", marginBottom: 16, fontSize: 13 }}>
                    Error: {error}
                </div>
            )}

            <form
                ref={formRef}
                onSubmit={!sealing ? handleSubmit : undefined}
            >
                {/* File Input */}
                <label className="small" style={{ color: isDark ? '#ccc' : undefined }}>Select File (Any Format)</label>
                <input
                    style={{
                        display: "block", marginTop: 8, marginBottom: 16,
                        color: isDark ? '#fff' : undefined
                    }}
                    type="file"
                    name="file"
                    accept=".pdf,.doc,.docx,.txt,.md,.jpg,.jpeg,.png,.webp"
                    required
                    onChange={handleFileChange}
                />

                {file && (
                    <div style={{
                        marginBottom: 20,
                        padding: 16,
                        background: isDark ? "rgba(255,255,255,0.05)" : "#f9fafb",
                        border: isDark ? "1px solid rgba(255,255,255,0.1)" : "1px solid #e5e7eb"
                    }}>
                        <p className="small" style={{ fontWeight: 600, marginBottom: 4, color: isDark ? '#fff' : undefined }}>Selected Evidence:</p>
                        <p className="small" style={{ marginBottom: 4, color: isDark ? '#ccc' : undefined }}>Name: {file.name}</p>
                        <p className="small" style={{ marginBottom: 4, color: isDark ? '#ccc' : undefined }}>Type: {file.type || "Unknown/Binary"}</p>
                        <p className="small" style={{ marginBottom: 8, color: isDark ? '#ccc' : undefined }}>Size: {(file.size / (1024 * 1024)).toFixed(2)} MB</p>

                        {preview && (
                            <div style={{ marginTop: 10 }}>
                                <img
                                    src={preview}
                                    alt="Preview"
                                    style={{ maxWidth: "100%", maxHeight: 200, border: isDark ? "1px solid #444" : "1px solid #ddd" }}
                                />
                            </div>
                        )}

                        {!preview && (
                            <div style={{ marginTop: 10, fontStyle: 'italic', fontSize: 12, color: isDark ? '#888' : '#666' }}>
                                Binary/Document file will be sealed securely.
                            </div>
                        )}
                    </div>
                )}

                <label className="small" style={{ color: isDark ? '#ccc' : undefined }}>Caption / Note (optional)</label>
                <textarea
                    name="thoughtCaption"
                    placeholder="One sentence: why this sealed page exists…"
                    rows={2}
                    maxLength={240}
                    style={{
                        display: "block",
                        width: "100%",
                        marginTop: 8,
                        marginBottom: 16,
                        padding: "10px 12px",
                        border: isDark ? "1px solid #444" : "1px solid #000",
                        background: isDark ? "rgba(0,0,0,0.2)" : "#fff",
                        color: isDark ? "#fff" : "#000",
                        borderRadius: 0,
                        fontSize: 14,
                        fontFamily: "inherit",
                        resize: "vertical",
                    }}
                />

                <button
                    type="submit"
                    disabled={sealing || !file || oversized || limitReached}
                    style={{
                        display: "inline-block",
                        background: isDark ? "#fff" : "#000",
                        color: isDark ? "#000" : "#fff",
                        padding: "10px 14px",
                        borderRadius: 0,
                        border: isDark ? "1px solid #fff" : "1px solid #000",
                        fontSize: 14,
                        cursor: "pointer",
                        opacity: file && !sealing && !oversized && !limitReached ? 1 : 0.5,
                        pointerEvents: file && !sealing && !oversized && !limitReached ? 'auto' : 'none',
                        transition: 'all 0.2s'
                    }}
                >
                    {sealing ? "Sealing..." : "Seal Page"}
                </button>
            </form>
        </>
    );
}
