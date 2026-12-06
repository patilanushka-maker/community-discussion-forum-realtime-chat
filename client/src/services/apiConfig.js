const DEFAULT_API_URL = 'http://localhost:5000/api';

function resolveApiUrl(rawUrl) {
  const value = (rawUrl || DEFAULT_API_URL).trim();

  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('Protocol must be http or https');
    }
    return value.replace(/\/+$/, '');
  } catch {
    throw new Error(
      `Invalid VITE_API_URL "${value}". Expected a valid http(s) URL such as ${DEFAULT_API_URL}.`
    );
  }
}

const baseUrl = resolveApiUrl(import.meta.env.VITE_API_URL);

export const apiConfig = {
  baseUrl,
  socketUrl: new URL(baseUrl).origin,
};

export { resolveApiUrl };
