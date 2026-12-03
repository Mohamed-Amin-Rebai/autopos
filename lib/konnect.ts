type KonnectApiConfig = {
  apiKey: string;
  apiBaseUrl: string;
};

type KonnectCheckoutConfig = KonnectApiConfig & {
  receiverWalletId: string;
  appUrl: string;
};

function getApiBaseUrl(): string | null {
  const value =
    process.env.KONNECT_API_BASE_URL ??
    "https://api.konnect.network/api/v2";

  try {
    const url = new URL(value);
    const allowedHosts = [
      "api.konnect.network",
      "api.sandbox.konnect.network",
    ];

    if (
      url.protocol !== "https:" ||
      !allowedHosts.includes(url.hostname) ||
      url.pathname.replace(/\/+$/, "") !== "/api/v2" ||
      url.search ||
      url.hash
    ) {
      return null;
    }

    return url.toString().replace(/\/+$/, "");
  } catch {
    return null;
  }
}

export function getKonnectApiConfig(): KonnectApiConfig | null {
  const apiKey = process.env.KONNECT_API_KEY?.trim();
  const apiBaseUrl = getApiBaseUrl();

  if (!apiKey || !apiBaseUrl) {
    return null;
  }

  return { apiKey, apiBaseUrl };
}

export function getKonnectCheckoutConfig(): KonnectCheckoutConfig | null {
  const apiConfig = getKonnectApiConfig();
  const receiverWalletId = process.env.KONNECT_RECEIVER_WALLET_ID?.trim();
  const configuredAppUrl = process.env.APP_URL?.trim();

  if (!apiConfig || !receiverWalletId || !configuredAppUrl) {
    return null;
  }

  try {
    const url = new URL(configuredAppUrl);
    const isLocalHttp =
      url.protocol === "http:" &&
      ["localhost", "127.0.0.1"].includes(url.hostname);

    if (
      (url.protocol !== "https:" && !isLocalHttp) ||
      url.pathname !== "/" ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    ) {
      return null;
    }

    return {
      ...apiConfig,
      receiverWalletId,
      appUrl: url.origin,
    };
  } catch {
    return null;
  }
}
