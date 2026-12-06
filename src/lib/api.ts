let memoryToken: string | null = null;

export function setMemoryToken(token: string | null) {
  memoryToken = token;
}

export function getMemoryToken(): string | null {
  return memoryToken;
}

export async function api<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'WheelOfWords',
    ...(options.headers as Record<string, string> || {}),
  };

  if (!(options.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (memoryToken) {
    headers['Authorization'] = `Bearer ${memoryToken}`;
  }

  const res = await fetch(path, {
    ...options,
    headers,
    credentials: 'same-origin',
  });

  const text = await res.text();
  let data: any = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { error: text || 'Unexpected server response' };
  }

  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export async function uploadMediaDataUrl(dataUrl: string, fileName?: string): Promise<{ url: string; mime: string; originalName: string }> {
  return api('/api/upload', {
    method: 'POST',
    body: JSON.stringify({ dataUrl, fileName }),
  });
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

export function timeAgo(iso: string): string {
  if (!iso) return '';
  const diff = Math.max(0, Date.now() - new Date(iso).getTime());
  const sec = Math.floor(diff / 1000);
  if (sec < 45) return 'just now';
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h`;
  const days = Math.floor(hr / 24);
  if (days < 7) return `${days}d`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function formatCompactNumber(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

export const FILTER_CSS: Record<string, string> = {
  none: 'none',
  beauty: 'brightness(1.06) contrast(0.95) saturate(1.12)',
  vintage: 'sepia(0.32) contrast(1.08) brightness(0.96) saturate(0.88)',
  bw: 'grayscale(1) contrast(1.18)',
  cinematic: 'contrast(1.16) saturate(1.12) brightness(0.95)',
  warm: 'sepia(0.18) saturate(1.25) brightness(1.03)',
  cool: 'hue-rotate(12deg) saturate(0.92) contrast(1.05) brightness(1.02)',
  portrait: 'contrast(1.08) brightness(1.04) saturate(1.08)',
  blur: 'blur(2px) brightness(1.02)',
};
