"use client";

import { useEffect, useState } from "react";

export default function Home() {
    const [status, setStatus] = useState("checking…");

    useEffect(() => {
        fetch("/api/health")
            .then((res) => (res.ok ? "ok" : `error ${res.status}`))
            .catch(() => "unreachable")
            .then(setStatus);
    }, []);

    return (
        <main>
            <h1>Dwelly agent</h1>
            <p>Backend: {status}</p>
        </main>
    );
}
