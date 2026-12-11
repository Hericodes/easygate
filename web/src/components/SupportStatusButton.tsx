"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export default function SupportStatusButton({ id, status }: { id: string; status: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const next = status === "OPEN" ? "CLOSED" : "OPEN";
  return (
    <button
      type="button"
      disabled={loading}
      onClick={async () => {
        setLoading(true);
        await fetch(`/api/admin/support/${id}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: next }),
        });
        setLoading(false);
        router.refresh();
      }}
      className={status === "OPEN" ? "btn-primary h-9 px-3 text-xs" : "btn-ghost h-9 px-3 text-xs"}
    >
      {status === "OPEN" ? "Mark done" : "Reopen"}
    </button>
  );
}
