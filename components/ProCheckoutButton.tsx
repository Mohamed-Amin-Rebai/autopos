"use client";

import { useState } from "react";
import { ArrowRight, Loader2 } from "lucide-react";
import { toast } from "sonner";

export default function ProCheckoutButton() {
  const [loading, setLoading] = useState(false);

  const startCheckout = async () => {
    try {
      setLoading(true);
      const response = await fetch("/api/billing/konnect", {
        method: "POST",
      });

      if (response.status === 401) {
        window.location.assign("/sign-in?redirect_url=%2Fpricing");
        return;
      }

      const result: unknown = await response.json();

      if (
        !response.ok ||
        typeof result !== "object" ||
        result === null ||
        !("payUrl" in result) ||
        typeof result.payUrl !== "string"
      ) {
        const message =
          typeof result === "object" &&
          result !== null &&
          "error" in result &&
          typeof result.error === "string"
            ? result.error
            : "Could not start Pro checkout.";
        toast.error(message);
        return;
      }

      window.location.assign(result.payUrl);
    } catch (error) {
      console.error("Could not start Pro checkout:", error);
      toast.error("Could not start Pro checkout. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <button
      type="button"
      onClick={startCheckout}
      disabled={loading}
      className="w-full inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl font-medium transition-all duration-300 bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-lg shadow-violet-500/30 hover:shadow-violet-500/40 hover:scale-105 disabled:cursor-not-allowed disabled:opacity-70 disabled:hover:scale-100"
    >
      {loading ? (
        <>
          <Loader2 className="w-4 h-4 animate-spin" />
          Starting checkout...
        </>
      ) : (
        <>
          Get Pro
          <ArrowRight className="w-4 h-4" />
        </>
      )}
    </button>
  );
}
