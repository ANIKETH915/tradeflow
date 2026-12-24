import { request } from './api.js';

export function getAnalytics(token, range, signal) {
    return request(`/portfolio/analytics?range=${encodeURIComponent(range)}`, { token, signal });
}

export function getPerformance(token, range, signal) {
    return request(`/portfolio/performance?range=${encodeURIComponent(range)}`, { token, signal });
}

/** Saves a file through the browser's own download. */
export function saveFile(blob, name) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadAnalytics(token, report, range) {
    const params = new URLSearchParams({ report, range });
    const { blob, truncated } = await request(`/portfolio/analytics/export?${params}`, {
        token,
        csvMeta: true,
    });
    saveFile(blob, `tradeflow-${report}.csv`);
    return { truncated };
}
